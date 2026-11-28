import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { ApiError, api } from "@/lib/api";
import { PASSWORD_MIN, PASSWORD_REQUIRED } from "@/lib/messages";
import { PasswordInput } from "./AuthPage";

// Route: /reset-password?token=... (registered in App.tsx by the route owner).
export default function ResetPasswordPage() {
  const token = new URLSearchParams(useSearch()).get("token") ?? "";
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);

  const reset = useMutation({
    mutationFn: (value: string) => api.resetPassword(token, value),
    onError: (err: Error) =>
      setError(
        err instanceof ApiError && err.status === 400
          ? "This reset link is invalid or has expired. Request a new one from the log in page."
          : "We could not reset your password. Check your connection and try again.",
      ),
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const message = !password ? PASSWORD_REQUIRED : password.length < 8 ? PASSWORD_MIN : undefined;
    setFieldError(message);
    if (message) {
      document.getElementById("password")?.focus();
      return;
    }
    reset.mutate(password);
  }

  return (
    <Card data-testid="auth-card" className="mx-auto w-full max-w-[400px]">
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
        {reset.isSuccess ? (
          <div className="space-y-3">
            <p role="status" data-testid="reset-done" className="text-sm">
              Your password has been reset.
            </p>
            <Link href="/login" className="inline-flex min-h-11 items-center underline">
              Log in
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-3">
            <Field id="password" label="New password" error={fieldError} hint={PASSWORD_MIN}>
              <PasswordInput
                id="password"
                name="password"
                testId="password"
                autoComplete="new-password"
                value={password}
                onChange={setPassword}
              />
            </Field>
            {error && <ErrorNotice title="Could not reset password" message={error} />}
            <Button type="submit" variant="primary" data-testid="submit" disabled={reset.isPending}>
              {reset.isPending ? "Resetting…" : "Reset password"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
