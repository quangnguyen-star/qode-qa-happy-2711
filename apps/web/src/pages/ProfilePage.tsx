import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, api, type ProfileUser } from "@/lib/api";
import { ME_KEY } from "@/lib/auth";

const NAME_ERROR = "Enter a display name of 1–50 characters";

export default function ProfilePage({ user }: { user: ProfileUser }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(user.displayName ?? "");
  const [error, setError] = useState<string | null>(null);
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
      setError(err.message);
    },
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 50) {
      setError(NAME_ERROR);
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
          <div className="space-y-1">
            <label htmlFor="display-name" className="text-sm font-medium">
              Display name
            </label>
            <Input
              id="display-name"
              data-testid="profile-display-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-[var(--color-destructive)]">
              {error}
            </p>
          )}
          {saved && !error && (
            <p role="status" data-testid="profile-saved" className="text-sm">
              Profile saved
            </p>
          )}
          <Button type="submit" data-testid="profile-save" disabled={save.isPending}>
            Save
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
