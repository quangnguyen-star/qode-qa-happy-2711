import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Eye, EyeOff, MailCheck, Send, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import { ME_KEY } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import {
  CONFIRM_REQUIRED,
  EMAIL_INVALID,
  EMAIL_REQUIRED,
  FORGOT_CONFIRMATION,
  PASSWORD_MIN,
  PASSWORD_MISMATCH,
  PASSWORD_REQUIRED,
} from "@/lib/messages";
import "./auth-form.css";

type FieldErrors = { email?: string; password?: string; confirm?: string };

/** What a failed submit shows: the notice, and whether Retry makes sense (the request never got a verdict). */
export type Failure = { title: string; message: string; retryable: boolean };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APP_NAME = "qa-happy-2711";

export const CONNECTION_FAILURE: Failure = {
  title: "Connection problem",
  message: "We could not reach the server. Check your connection and try again.",
  retryable: true,
};

function validateEmail(value: string, isLogin: boolean): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return EMAIL_REQUIRED;
  return isLogin || EMAIL_PATTERN.test(trimmed) ? undefined : EMAIL_INVALID;
}

function validatePassword(value: string, isLogin: boolean): string | undefined {
  if (!value) return PASSWORD_REQUIRED;
  return !isLogin && value.length < 8 ? PASSWORD_MIN : undefined;
}

function validateConfirm(value: string, password: string): string | undefined {
  if (!value) return CONFIRM_REQUIRED;
  return value === password ? undefined : PASSWORD_MISMATCH;
}

function authFailure(err: Error, isLogin: boolean): Failure {
  const title = isLogin ? "Could not log in" : "Could not create account";
  if (err instanceof ApiError && err.status === 429) {
    const minutes = Math.max(1, Math.ceil((err.retryAfterSec ?? 60) / 60));
    return { title, message: `Too many attempts, try again in ${minutes} min`, retryable: false };
  }
  if (err instanceof ApiError && err.status === 401) {
    return { title, message: "That email and password do not match. Check them and try again.", retryable: false };
  }
  if (err instanceof ApiError && err.status === 409) {
    return { title, message: "An account with this email already exists. Log in instead.", retryable: false };
  }
  return CONNECTION_FAILURE;
}

/** The login URL, optionally on the reset request, carrying the internal destination through. */
function loginHref(next: string | null, forgot = false): string {
  const query = new URLSearchParams();
  if (forgot) query.set("forgot", "1");
  if (next) query.set("next", next);
  const qs = query.toString();
  return qs ? `/login?${qs}` : "/login";
}

/** The shell sets the tab title from its own table; a signed-out page sets the title of the form it shows. */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = `${title} - ${APP_NAME}`;
  }, [title]);
}

/** Email takes focus on a desktop pointer only, and only when nothing else has it: never opens a phone keyboard. */
function focusEmailWhenIdle() {
  const idle = !document.activeElement || document.activeElement === document.body;
  if (idle && window.matchMedia?.("(pointer: fine)").matches) document.getElementById("email")?.focus();
}

export function PasswordInput({
  id,
  name,
  autoComplete,
  value,
  onChange,
  testId,
  placeholder,
  action,
  shown: shownProp,
  onShownChange,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  id: string;
  name: string;
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
  testId?: string;
  placeholder?: string;
  /** A button inside the field's right edge, after the eye (the login form's arrow). */
  action?: ReactNode;
  /** Set with onShownChange when another field (Confirm password) follows the same eye button. */
  shown?: boolean;
  onShownChange?: (shown: boolean) => void;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const [ownShown, setOwnShown] = useState(false);
  const shown = shownProp ?? ownShown;
  const setShown = onShownChange ?? setOwnShown;
  const Glyph = shown ? EyeOff : Eye;
  return (
    <div className={`af-pw${action ? " go" : ""}`}>
      <Input
        id={id}
        name={name}
        data-testid={testId}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        className="af-eye"
        aria-pressed={shown}
        aria-label={shown ? "Hide password" : "Show password"}
        onClick={() => setShown(!shown)}
      >
        <Glyph aria-hidden="true" focusable="false" size={18} />
      </button>
      {action}
    </div>
  );
}

/** The one compact column every signed-out form sits in, inside the lock screen's card: the heading, then the form. */
export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div data-testid="auth-card" className="auth-form">
      <h1 className="h h1">{title}</h1>
      {children}
    </div>
  );
}

/** "Back to log in" under a form that is not the login form. */
export function BackToLogin({ href }: { href: string }) {
  return (
    <Link href={href} className="af-link auth-back">
      <ArrowLeft size={16} aria-hidden="true" focusable="false" />
      Back to log in
    </Link>
  );
}

export function FormNotice({ failure, onRetry }: { failure: Failure; onRetry?: () => void }) {
  return (
    <div role="alert" className="notice af-notice">
      <p className="af-notice-title">{failure.title}</p>
      <p>{failure.message}</p>
      {onRetry && (
        <Button type="button" variant="secondary" size="sm" className="af-retry" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/** Same box pending or not: the spinner replaces nothing and the button keeps its width and height. */
export function SubmitButton({ pending, label, pendingLabel }: { pending: boolean; label: string; pendingLabel: string }) {
  return (
    <>
      <Button type="submit" variant="primary" size="tall" className="af-submit" data-testid="submit" disabled={pending}>
        {pending && <span className="af-spin" aria-hidden="true" />}
        {pending ? pendingLabel : label}
      </Button>
      <p role="status" className="sr-only">
        {pending ? pendingLabel : ""}
      </p>
    </>
  );
}

/** The round arrow inside the last field (log in, reset request). It submits; its label is for screen readers. */
function GoButton({ pending, label, pendingLabel, icon: Glyph }: { pending: boolean; label: string; pendingLabel: string; icon: LucideIcon }) {
  return (
    <>
      <button type="submit" className="af-go" data-testid="submit" title={label} disabled={pending}>
        {pending ? <span className="af-spin" aria-hidden="true" /> : <Glyph size={20} aria-hidden="true" focusable="false" />}
        <span className="sr-only">{pending ? pendingLabel : label}</span>
      </button>
      <p role="status" className="sr-only">
        {pending ? pendingLabel : ""}
      </p>
    </>
  );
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
  const forgot = isLogin && params.get("forgot") === "1";
  const expired = isLogin && !forgot && params.get("expired") === "1";
  const notified = useRef(false);
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [shown, setShown] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useDocumentTitle(forgot ? "Reset your password" : isLogin ? "Log in" : "Create account");

  useEffect(focusEmailWhenIdle, [forgot]);

  useEffect(() => {
    if (!isLogin || notified.current) return;
    if (new URLSearchParams(search).get("signedout") === "1") {
      notified.current = true;
      toast.show({ message: "Signed out", tone: "info" });
    }
  }, [isLogin, search, toast]);

  const auth = useMutation({
    mutationFn: isLogin ? api.login : api.signup,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
      navigate(next ?? "/");
    },
    onError: (err: Error) => setFailure(authFailure(err, isLogin)),
  });

  function submit() {
    if (auth.isPending) return;
    setFailure(null);
    const passwordError = validatePassword(password, isLogin);
    const found: FieldErrors = {
      email: validateEmail(email, isLogin),
      password: passwordError,
      confirm: isLogin || passwordError ? undefined : validateConfirm(confirm, password),
    };
    setFieldErrors(found);
    const firstInvalid = found.email ? "email" : found.password ? "password" : found.confirm ? "confirm-password" : null;
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    auth.mutate({ email: email.trim(), password });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  if (forgot) return <ForgotForm backHref={loginHref(next)} />;

  const passwordHint = isLogin ? undefined : "password-hint";
  const passwordError = fieldErrors.password ? "password-error" : undefined;

  return (
    <AuthCard title={isLogin ? "Welcome back" : "Create your account"}>
      {expired && !failure && (
        <p role="status" className="af-note" data-testid="session-expired">
          Session expired. Log in again.
        </p>
      )}
      <form onSubmit={onSubmit} noValidate aria-busy={auth.isPending}>
        <Field id="email" label="Email" error={fieldErrors.email} hideLabel>
          <Input
            data-testid="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="Email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email && !validateEmail(e.target.value, isLogin)) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
          />
        </Field>
        <div className="fld">
          <label htmlFor="password" className="sr-only">
            Password
          </label>
          <PasswordInput
            id="password"
            name="password"
            testId="password"
            autoComplete={isLogin ? "current-password" : "new-password"}
            placeholder={isLogin ? "Password" : "Password, 8+ characters"}
            action={
              isLogin ? <GoButton pending={auth.isPending} label="Log in" pendingLabel="Logging in…" icon={ArrowRight} /> : undefined
            }
            shown={shown}
            onShownChange={setShown}
            aria-describedby={[passwordHint, passwordError].filter(Boolean).join(" ") || undefined}
            aria-invalid={fieldErrors.password ? true : undefined}
            value={password}
            onChange={(value) => {
              setPassword(value);
              if (fieldErrors.password && !validatePassword(value, isLogin)) {
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }
            }}
          />
          {passwordHint && (
            <p id={passwordHint} className="sr-only">
              {PASSWORD_MIN}
            </p>
          )}
          {fieldErrors.password && (
            <p id={passwordError} className="err">
              {fieldErrors.password}
            </p>
          )}
        </div>
        {!isLogin && (
          <Field id="confirm-password" label="Confirm password" error={fieldErrors.confirm} hideLabel>
            <Input
              data-testid="confirm-password"
              name="confirm-password"
              type={shown ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Confirm password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                if (fieldErrors.confirm && !validateConfirm(e.target.value, password)) {
                  setFieldErrors((prev) => ({ ...prev, confirm: undefined }));
                }
              }}
            />
          </Field>
        )}
        {failure && <FormNotice failure={failure} onRetry={failure.retryable ? submit : undefined} />}
        {!isLogin && <SubmitButton pending={auth.isPending} label="Create account" pendingLabel="Creating account…" />}
        <div className="af-links">
          {isLogin && (
            <Link href={loginHref(next, true)} className="af-link">
              Forgot password?
            </Link>
          )}
          <span className="af-swap">
            <span>{isLogin ? "No account yet?" : "Already have an account?"}</span>
            <Link href={isLogin ? "/signup" : "/login"} className="af-link strong">
              {isLogin ? "Sign up" : "Log in"}
            </Link>
          </span>
        </div>
      </form>
    </AuthCard>
  );
}

function ForgotForm({ backHref }: { backHref: string }) {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [sent, setSent] = useState(false);

  const forgot = useMutation({
    mutationFn: api.forgotPassword,
    // The reply is identical whether or not the account exists, and so is the UI.
    onSettled: () => setSent(true),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (forgot.isPending) return;
    const err = validateEmail(email, false);
    setEmailError(err);
    if (err) {
      document.getElementById("email")?.focus();
      return;
    }
    forgot.mutate(email.trim());
  }

  return (
    <AuthCard title="Reset your password">
      {sent ? (
        <p role="status" className="auth-sent" data-testid="forgot-sent">
          <MailCheck size={20} aria-hidden="true" focusable="false" />
          <span>{FORGOT_CONFIRMATION}</span>
        </p>
      ) : (
        <form onSubmit={onSubmit} noValidate aria-busy={forgot.isPending}>
          <div className="fld">
            <label htmlFor="email" className="sr-only">
              Email
            </label>
            <div className="af-pw go-only">
              <Input
                id="email"
                data-testid="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="Your account email"
                aria-describedby={emailError ? "email-error" : undefined}
                aria-invalid={emailError ? true : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <GoButton pending={forgot.isPending} label="Send reset link" pendingLabel="Sending…" icon={Send} />
            </div>
            {emailError && (
              <p id="email-error" className="err">
                {emailError}
              </p>
            )}
          </div>
        </form>
      )}
      <div className="af-links">
        <BackToLogin href={backHref} />
      </div>
    </AuthCard>
  );
}
