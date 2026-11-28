import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, api, type ProfileUser } from "@/lib/api";
import { ME_KEY } from "@/lib/auth";
import { PASSWORD_MIN, PASSWORD_REQUIRED } from "@/lib/messages";
import { PasswordInput } from "./AuthPage";

const NAME_ERROR = "Enter a display name of 1–50 characters";

function isValidName(value: string): boolean {
  const len = value.trim().length;
  return len >= 1 && len <= 50;
}

export default function ProfilePage({ user }: { user: ProfileUser }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(user.displayName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const save = useMutation({
    mutationFn: api.updateProfile,
    onSuccess: (updated) => {
      queryClient.setQueryData(ME_KEY, updated);
      setSaved(true);
    },
    onError: (err: Error) => {
      if (err instanceof ApiError && err.status === 401) {
        queryClient.setQueryData(ME_KEY, null);
        return;
      }
      setError("We could not save your profile. Check your connection and try again.");
    },
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNameError(null);
    setSaved(false);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 50) {
      setNameError(NAME_ERROR);
      document.getElementById("display-name")?.focus();
      return;
    }
    save.mutate(trimmed);
  }

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="text-sm">
          Email: <span data-testid="profile-email">{user.email}</span>
        </p>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field id="display-name" label="Display name" error={nameError ?? undefined}>
            <Input
              data-testid="profile-display-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError && isValidName(e.target.value)) setNameError(null);
              }}
            />
          </Field>
          {error && <ErrorNotice title="Could not save" message={error} />}
          {saved && !error && (
            <p role="status" data-testid="profile-saved" className="text-sm text-[var(--color-success)]">
              Profile saved
            </p>
          )}
          <Button type="submit" variant="primary" data-testid="profile-save" disabled={save.isPending}>
            Save
          </Button>
        </form>
        <ChangePasswordForm />
        <DeleteAccountZone email={user.email} />
      </CardContent>
    </Card>
  );
}

function ChangePasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const change = useMutation({
    mutationFn: () => api.changePassword(current, next),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setDone(true);
    },
    onError: (err: Error) => {
      if (err instanceof ApiError && err.status === 401) return;
      setError(
        err instanceof ApiError && (err.status === 400 || err.status === 403)
          ? "Your current password is not correct."
          : "We could not change your password. Check your connection and try again.",
      );
    },
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    const found = {
      current: current ? undefined : PASSWORD_REQUIRED,
      next: !next ? PASSWORD_REQUIRED : next.length < 8 ? PASSWORD_MIN : undefined,
    };
    setErrors(found);
    const firstInvalid = found.current ? "current-password" : found.next ? "new-password" : null;
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    change.mutate();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 border-t border-[var(--color-border)] pt-4">
      <h2 className="text-lg font-semibold">Change password</h2>
      <Field id="current-password" label="Current password" error={errors.current}>
        <PasswordInput
          id="current-password"
          name="current-password"
          testId="current-password"
          autoComplete="current-password"
          value={current}
          onChange={setCurrent}
        />
      </Field>
      <Field id="new-password" label="New password" error={errors.next} hint={PASSWORD_MIN}>
        <PasswordInput
          id="new-password"
          name="new-password"
          testId="new-password"
          autoComplete="new-password"
          value={next}
          onChange={setNext}
        />
      </Field>
      {error && <ErrorNotice title="Could not change password" message={error} />}
      {done && !error && (
        <p role="status" data-testid="password-changed" className="text-sm text-[var(--color-success)]">
          Password changed
        </p>
      )}
      <Button type="submit" variant="primary" data-testid="password-save" disabled={change.isPending}>
        {change.isPending ? "Changing…" : "Change password"}
      </Button>
    </form>
  );
}

function DeleteAccountZone({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  const remove = useMutation({
    mutationFn: () => api.deleteAccount(email),
    onSuccess: () => {
      queryClient.clear();
      window.location.assign("/login");
    },
    onError: (err: Error) => {
      if (err instanceof ApiError && err.status === 401) return;
      setError("We could not delete your account. Check your connection and try again.");
    },
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (matches) remove.mutate();
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      data-testid="danger-zone"
      className="space-y-3 rounded-lg border border-[var(--color-destructive)] p-4"
    >
      <h2 className="text-lg font-semibold text-[var(--color-destructive)]">Delete account</h2>
      <p className="text-sm">
        This permanently deletes your account and all of your todos. To confirm, type your email address
        ({email}) below.
      </p>
      <Field id="delete-confirm" label="Confirm your email">
        <Input
          name="confirm-email"
          data-testid="delete-confirm"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </Field>
      {error && <ErrorNotice title="Could not delete account" message={error} />}
      <Button type="submit" variant="danger" data-testid="delete-account" disabled={!matches || remove.isPending}>
        {remove.isPending ? "Deleting…" : "Delete my account"}
      </Button>
    </form>
  );
}
