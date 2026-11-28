import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, api, type ProfileUser } from "@/lib/api";
import { ME_KEY } from "@/lib/auth";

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
      </CardContent>
    </Card>
  );
}
