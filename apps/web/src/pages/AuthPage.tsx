import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import { ME_KEY } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { EMAIL_INVALID, EMAIL_REQUIRED, PASSWORD_MIN, PASSWORD_REQUIRED } from "@/lib/messages";

type FieldErrors = { email?: string; password?: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateEmail(value: string, isLogin: boolean): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return EMAIL_REQUIRED;
  return isLogin || EMAIL_PATTERN.test(trimmed) ? undefined : EMAIL_INVALID;
}

function validatePassword(value: string, isLogin: boolean): string | undefined {
  if (!value) return PASSWORD_REQUIRED;
  return !isLogin && value.length < 8 ? PASSWORD_MIN : undefined;
}

export const FORGOT_CONFIRMATION = "If that email has an account, we sent a link";

export function PasswordInput({
  id,
  name,
  autoComplete,
  value,
  onChange,
  testId,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  id: string;
  name: string;
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
  testId?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        name={name}
        data-testid={testId}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <Button
        type="button"
        variant="secondary"
        aria-pressed={shown}
        aria-label={shown ? "Hide password" : "Show password"}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? "Hide" : "Show"}
      </Button>
    </div>
  );
}

function failureMessage(err: Error, isLogin: boolean): string {
  if (err instanceof ApiError && err.status === 429) {
    const minutes = Math.max(1, Math.ceil((err.retryAfterSec ?? 60) / 60));
    return `Too many attempts, try again in ${minutes} min`;
  }
  if (err instanceof ApiError && err.status === 401) {
    return "That email and password do not match. Check them and try again.";
  }
  if (err instanceof ApiError && err.status === 409) {
    return "An account with this email already exists. Log in instead.";
  }
  return isLogin
    ? "We could not log you in. Check your connection and try again."
    : "We could not create your account. Check your connection and try again.";
}

export default function AuthPage({ mode }: { mode: "login" | "signup" }) {
  return <AuthForm key={mode} mode={mode} />;
}

function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const isLogin = mode === "login";
  const search = useSearch();
  const toast = useToast();
  const params = new URLSearchParams(search);
  const next = safeNext(params.get("next"));
  const notified = useRef(false);
  const [forgot, setForgot] = useState(false);
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useEffect(() => {
    document.getElementById("email")?.focus();
  }, [forgot]);

  useEffect(() => {
    if (!isLogin || notified.current) return;
    const q = new URLSearchParams(search);
    if (q.get("signedout") === "1") {
      notified.current = true;
      toast.show({ message: "Signed out", tone: "info" });
    } else if (q.get("expired") === "1") {
      notified.current = true;
      toast.show({ message: "Session expired, log in again", tone: "error" });
    }
  }, [isLogin, search, toast]);

  const auth = useMutation({
    mutationFn: isLogin ? api.login : api.signup,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
      navigate(next ?? "/");
    },
    onError: (err: Error) => setError(failureMessage(err, isLogin)),
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const next: FieldErrors = {
      email: validateEmail(email, isLogin),
      password: validatePassword(password, isLogin),
    };
    setFieldErrors(next);
    const firstInvalid = next.email ? "email" : next.password ? "password" : null;
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    auth.mutate({ email: email.trim(), password });
  }

  if (isLogin && forgot) return <ForgotForm onBack={() => setForgot(false)} />;

  return (
    <Card data-testid="auth-card" className="mx-auto w-full max-w-[400px]">
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">{isLogin ? "Log in" : "Sign up"}</h1>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field id="email" label="Email" error={fieldErrors.email}>
            <Input
              data-testid="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email && !validateEmail(e.target.value, isLogin)) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
            />
          </Field>
          <Field id="password" label="Password" error={fieldErrors.password} hint={isLogin ? undefined : PASSWORD_MIN}>
            <PasswordInput
              id="password"
              name="password"
              testId="password"
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={password}
              onChange={(value) => {
                setPassword(value);
                if (fieldErrors.password && !validatePassword(value, isLogin)) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
            />
          </Field>
          {error && <ErrorNotice title={isLogin ? "Could not log in" : "Could not sign up"} message={error} />}
          <Button type="submit" variant="primary" data-testid="submit" disabled={auth.isPending}>
            {auth.isPending ? (isLogin ? "Logging in…" : "Creating account…") : isLogin ? "Log in" : "Sign up"}
          </Button>
        </form>
        {isLogin && (
          <button type="button" className="min-h-11 text-sm underline" onClick={() => setForgot(true)}>
            Forgot password
          </button>
        )}
        <p className="text-sm text-[var(--color-muted-foreground)]">
          {isLogin ? "No account yet? " : "Already have an account? "}
          <Link href={isLogin ? "/signup" : "/login"} className="inline-flex min-h-11 items-center underline">
            {isLogin ? "Sign up" : "Log in"}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

function ForgotForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [sent, setSent] = useState(false);

  const forgot = useMutation({
    mutationFn: api.forgotPassword,
    // The reply is identical whether or not the account exists, and so is the UI.
    onSettled: () => setSent(true),
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const err = validateEmail(email, false);
    setEmailError(err);
    if (err) {
      document.getElementById("email")?.focus();
      return;
    }
    forgot.mutate(email.trim());
  }

  return (
    <Card data-testid="auth-card" className="mx-auto w-full max-w-[400px]">
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
        {sent ? (
          <p role="status" data-testid="forgot-sent" className="text-sm">
            {FORGOT_CONFIRMATION}
          </p>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-3">
            <Field id="email" label="Email" error={emailError}>
              <Input
                data-testid="email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Button type="submit" variant="primary" data-testid="submit" disabled={forgot.isPending}>
              {forgot.isPending ? "Sending…" : "Send reset link"}
            </Button>
          </form>
        )}
        <button type="button" className="min-h-11 text-sm underline" onClick={onBack}>
          Back to log in
        </button>
      </CardContent>
    </Card>
  );
}
