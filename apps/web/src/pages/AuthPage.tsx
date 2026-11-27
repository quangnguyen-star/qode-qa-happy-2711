import { CredentialsSchema } from "@scaffold/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";
import { ME_KEY } from "@/lib/auth";

type FieldErrors = { email?: string; password?: string };

function failureMessage(err: Error, isLogin: boolean): string {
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
  const isLogin = mode === "login";
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const auth = useMutation({
    mutationFn: isLogin ? api.login : api.signup,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
      navigate("/");
    },
    onError: (err: Error) => setError(failureMessage(err, isLogin)),
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = CredentialsSchema.safeParse({ email, password });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === "email" || key === "password") && !next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }
    setFieldErrors({});
    auth.mutate(parsed.data);
  }

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">{isLogin ? "Log in" : "Sign up"}</h1>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field id="email" label="Email" error={fieldErrors.email}>
            <Input
              data-testid="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field id="password" label="Password" error={fieldErrors.password}>
            <Input
              data-testid="password"
              type="password"
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {error && <ErrorNotice title={isLogin ? "Could not log in" : "Could not sign up"} message={error} />}
          <Button type="submit" variant="primary" data-testid="submit" disabled={auth.isPending}>
            {isLogin ? "Log in" : "Sign up"}
          </Button>
        </form>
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
