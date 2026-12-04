import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, type ProfileUser } from "@/lib/api";
import { ME_KEY } from "@/lib/auth";
import {
  PASSWORD_CONFIRM_REQUIRED,
  PASSWORD_MIN,
  PASSWORD_MISMATCH,
  PASSWORD_REQUIRED,
  PASSWORD_SAME,
} from "@/lib/messages";
import "./account.css";

const NAME_ERROR = "Enter a display name of 1–50 characters";

function isValidName(value: string): boolean {
  const len = value.trim().length;
  return len >= 1 && len <= 50;
}

export default function ProfilePage({ user }: { user: ProfileUser }) {
  // The shell names the person the same way: the display name, else the email.
  const heading = user.displayName?.trim() || user.email;
  return (
    <div className="plain pf">
      <section className="pf-hero">
        <span className="pf-av" aria-hidden="true">
          {heading.charAt(0).toUpperCase()}
        </span>
        <div className="pf-id">
          <h1 className="h h1">{heading}</h1>
          {heading !== user.email && <p className="small">{user.email}</p>}
        </div>
      </section>
      <div className="pf-2">
        <AccountForm user={user} />
        <ChangePasswordForm />
      </div>
      <DeleteAccountZone email={user.email} />
    </div>
  );
}

function AccountForm({ user }: { user: ProfileUser }) {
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
    if (!isValidName(trimmed)) {
      setNameError(NAME_ERROR);
      document.getElementById("display-name")?.focus();
      return;
    }
    save.mutate(trimmed);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="pf-box">
      <div className="pf-bh">
        <span className="pf-ic">
          <Icon name="person" size={18} />
        </span>
        <div>
          <h2>Account</h2>
          <p className="small">How you appear in shared lists.</p>
        </div>
      </div>
      <Field id="display-name" label="Display name" error={nameError ?? undefined}>
        <Input
          data-testid="profile-display-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
            if (nameError && isValidName(e.target.value)) setNameError(null);
          }}
        />
      </Field>
      <div className="fld">
        <span>Email</span>
        <div className="pf-ro">
          <Icon name="lock" size={14} />
          <span data-testid="profile-email">{user.email}</span>
        </div>
        <p className="hint">This email identifies your account. Contact support to change it.</p>
      </div>
      {error && <ErrorNotice title="Could not save" message={error} />}
      <div className="pf-act">
        {saved && !error && (
          <span role="status" data-testid="profile-saved" className="pf-ok">
            <Icon name="check" size={14} />
            Saved
          </span>
        )}
        <Button type="submit" variant="primary" data-testid="profile-save" disabled={save.isPending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

type PasswordValues = { current: string; next: string; confirm: string };
type PasswordErrors = Partial<Record<keyof PasswordValues, string>>;

// The match check is client side only: the API takes the current and the new password and nothing else.
function validatePasswordChange({ current, next, confirm }: PasswordValues): PasswordErrors {
  return {
    current: current ? undefined : PASSWORD_REQUIRED,
    next: !next
      ? PASSWORD_REQUIRED
      : next.length < 8
        ? PASSWORD_MIN
        : current && next === current
          ? PASSWORD_SAME
          : undefined,
    confirm: !confirm ? PASSWORD_CONFIRM_REQUIRED : confirm !== next ? PASSWORD_MISMATCH : undefined,
  };
}

const FIELD_IDS: Record<keyof PasswordValues, string> = {
  current: "current-password",
  next: "new-password",
  confirm: "confirm-password",
};

function ChangePasswordForm() {
  const [values, setValues] = useState<PasswordValues>({ current: "", next: "", confirm: "" });
  const [shown, setShown] = useState(false);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const toast = useToast();

  const change = useMutation({
    mutationFn: () => api.changePassword(values.current, values.next),
    onSuccess: () => {
      setValues({ current: "", next: "", confirm: "" });
      setDone(true);
      toast.show({ message: "Password changed", tone: "success" });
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

  function update(field: keyof PasswordValues, value: string) {
    const updated = { ...values, [field]: value };
    setValues(updated);
    setDone(false);
    // An error goes as soon as its rule holds again, whichever field was edited: changing the new password can
    // satisfy the confirm field too.
    const still = validatePasswordChange(updated);
    setErrors((prev) => ({
      current: still.current && prev.current,
      next: still.next && prev.next,
      confirm: still.confirm && prev.confirm,
    }));
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    const found = validatePasswordChange(values);
    setErrors(found);
    const firstInvalid = (["current", "next", "confirm"] as const).find((field) => found[field]);
    if (firstInvalid) {
      document.getElementById(FIELD_IDS[firstInvalid])?.focus();
      return;
    }
    change.mutate();
  }

  const type = shown ? "text" : "password";
  const ToggleGlyph = shown ? EyeOff : Eye;

  return (
    <form onSubmit={onSubmit} noValidate className="pf-box">
      <div className="pf-bh">
        <span className="pf-ic">
          <Icon name="shield" size={18} />
        </span>
        <div>
          <h2>Password</h2>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="password-toggle"
          aria-pressed={shown}
          aria-label={shown ? "Hide passwords" : "Show passwords"}
          onClick={() => setShown((v) => !v)}
        >
          <ToggleGlyph aria-hidden="true" focusable="false" size={18} />
          {shown ? "Hide" : "Show"}
        </Button>
      </div>
      <Field id={FIELD_IDS.current} label="Current password" error={errors.current}>
        <Input
          name="current-password"
          data-testid="current-password"
          type={type}
          autoComplete="current-password"
          value={values.current}
          onChange={(e) => update("current", e.target.value)}
        />
      </Field>
      <div className="pf-pw">
        <Field id={FIELD_IDS.next} label="New password" error={errors.next} hint={PASSWORD_MIN}>
          <Input
            name="new-password"
            data-testid="new-password"
            type={type}
            autoComplete="new-password"
            value={values.next}
            onChange={(e) => update("next", e.target.value)}
          />
        </Field>
        <Field id={FIELD_IDS.confirm} label="Confirm new password" error={errors.confirm}>
          <Input
            name="confirm-password"
            data-testid="confirm-password"
            type={type}
            autoComplete="new-password"
            value={values.confirm}
            onChange={(e) => update("confirm", e.target.value)}
          />
        </Field>
      </div>
      {error && <ErrorNotice title="Could not change password" message={error} />}
      <div className="pf-act">
        {done && !error && (
          <span role="status" data-testid="password-changed" className="pf-ok">
            <Icon name="check" size={14} />
            Password changed
          </span>
        )}
        <Button type="submit" variant="primary" data-testid="password-save" disabled={change.isPending}>
          {change.isPending ? "Changing…" : "Change password"}
        </Button>
      </div>
    </form>
  );
}

function DeleteAccountZone({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  useEffect(() => {
    if (open) document.getElementById("delete-confirm")?.focus();
  }, [open]);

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

  function toggle() {
    setOpen((was) => !was);
    setTyped("");
    setError(null);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (matches) remove.mutate();
  }

  return (
    <section data-testid="danger-zone" className="pf-danger" aria-labelledby="delete-account-heading">
      <div className="pf-dh">
        <span className="pf-ic dz">
          <Icon name="warning" size={18} />
        </span>
        <div>
          <h2 id="delete-account-heading">Delete account</h2>
          <p className="small">Permanently removes your account and all of your todos.</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="delete-toggle"
          aria-expanded={open}
          aria-controls="delete-account-form"
          onClick={toggle}
        >
          {open ? "Cancel" : "Delete account…"}
        </Button>
      </div>
      {open && (
        <form id="delete-account-form" onSubmit={onSubmit} noValidate className="pf-delf">
          <div className="pf-delc">
            <Field id="delete-confirm" label={`Type ${email} to confirm`}>
              <Input
                name="confirm-email"
                data-testid="delete-confirm"
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" variant="danger" data-testid="delete-account" disabled={!matches || remove.isPending}>
            <Icon name="delete" size={16} />
            {remove.isPending ? "Deleting…" : "Delete my account"}
          </Button>
        </form>
      )}
      {error && <ErrorNotice title="Could not delete account" message={error} />}
    </section>
  );
}
