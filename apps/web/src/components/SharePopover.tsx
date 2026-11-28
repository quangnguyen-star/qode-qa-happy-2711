import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, type List } from "@/lib/api";
import { useSaveFailed } from "@/lib/use-save-failed";
import { LISTS_KEY } from "@/components/ListsPanel";

/** Share form anchored under its list chip (a bottom sheet on small screens); it overlays, so the chip row never reflows. */
export function SharePopover({ list, onClose }: { list: List; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const saveFailed = useSaveFailed();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const sharesKey = ["list-shares", list.id] as const;

  const shares = useQuery({ queryKey: sharesKey, queryFn: () => api.listShares(list.id) });
  const recipients = Array.isArray(shares.data) ? shares.data : [];
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: sharesKey });
    return queryClient.invalidateQueries({ queryKey: LISTS_KEY });
  };

  const add = useMutation({
    mutationFn: (e: string) => api.shareList(list.id, e),
    onSuccess: (res) => {
      setEmail("");
      setNotice(res.message);
      toast.show({ message: res.message, tone: "success" });
      return refresh();
    },
    onError: (err: Error, e) => {
      setError(err.message);
      saveFailed("share the list", () => add.mutate(e));
    },
  });
  const unshare = useMutation({
    mutationFn: (shareId: string) => api.unshareList(list.id, shareId),
    onSuccess: refresh,
    onError: (err: Error, shareId) => {
      setError(err.message);
      saveFailed("remove the share", () => unshare.mutate(shareId));
    },
  });

  useEffect(() => {
    emailRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || ref.current?.parentElement?.contains(target)) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError("Email is required");
      emailRef.current?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError("Enter a valid email address");
      emailRef.current?.focus();
      return;
    }
    setEmailError(null);
    add.mutate(trimmed);
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Share list "${list.name}"`}
      data-testid="share-popover"
      className="absolute left-0 top-full z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] space-y-2 rounded-md border border-[var(--color-input)] bg-[var(--color-background)] p-3 shadow-md max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:mt-0 max-sm:w-auto max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-6"
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-2">
        <Field id={`share-email-${list.id}`} label="Email address" error={emailError ?? undefined}>
          <Input
            ref={emailRef}
            type="email"
            data-testid="share-email"
            aria-label="Share with email"
            placeholder="Email address"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.target.value.trim())) setEmailError(null);
            }}
          />
        </Field>
        <Button type="submit" size="sm" data-testid="share-submit" disabled={add.isPending}>
          Share
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" data-testid="share-notice" className="text-sm text-[var(--color-muted-foreground)]">
          {notice}
        </p>
      )}
      {recipients.length === 0 ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">Not shared with anyone</p>
      ) : (
        <ul className="space-y-1">
          {recipients.map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">{r.email}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="share-remove"
                aria-label={`Stop sharing with ${r.email}`}
                onClick={() => unshare.mutate(r.id)}
              >
                Stop sharing
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
