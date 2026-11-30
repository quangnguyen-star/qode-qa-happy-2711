import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useSearch } from "wouter";
import { Field } from "@/components/ui/field";
import { ApiError, api } from "@/lib/api";
import { PASSWORD_MIN, PASSWORD_REQUIRED } from "@/lib/messages";
import { AuthCard, CONNECTION_FAILURE, FormNotice, PasswordInput, SubmitButton, useDocumentTitle, type Failure } from "./AuthPage";

const LINK_INVALID: Failure = {
  title: "Could not reset password",
  message: "This reset link is invalid or has expired. Request a new one from the log in page.",
  retryable: false,
};

// Route: /reset-password?token=... (registered in App.tsx by the route owner).
export default function ResetPasswordPage() {
  const token = new URLSearchParams(useSearch()).get("token") ?? "";
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [failure, setFailure] = useState<Failure | null>(null);

  useDocumentTitle("Choose a new password");

  const reset = useMutation({
    mutationFn: (value: string) => api.resetPassword(token, value),
    onError: (err: Error) => setFailure(err instanceof ApiError && err.status === 400 ? LINK_INVALID : CONNECTION_FAILURE),
  });

  function submit() {
    if (reset.isPending) return;
    setFailure(null);
    const message = !password ? PASSWORD_REQUIRED : password.length < 8 ? PASSWORD_MIN : undefined;
    setFieldError(message);
    if (message) {
      document.getElementById("password")?.focus();
      return;
    }
    reset.mutate(password);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  return (
    <AuthCard title="Choose a new password">
      {reset.isSuccess ? (
        <p role="status" data-testid="reset-done">
          Your password has been reset.
        </p>
      ) : (
        <form onSubmit={onSubmit} noValidate aria-busy={reset.isPending}>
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
          {failure && <FormNotice failure={failure} onRetry={failure.retryable ? submit : undefined} />}
          <SubmitButton pending={reset.isPending} label="Reset password" pendingLabel="Resetting…" />
        </form>
      )}
      <Link href="/login" className="link af-back">
        Back to sign in
      </Link>
    </AuthCard>
  );
}
