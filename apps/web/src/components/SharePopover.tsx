import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Popover } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { api, type List } from "@/lib/api";
import { useSaveFailed } from "@/lib/use-save-failed";
import { LISTS_KEY } from "@/components/ListsPanel";

/** Share form anchored under its list item (a bottom sheet on small screens); it overlays, so the chip row never reflows. */
export function SharePopover({ list, onClose }: { list: List; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const saveFailed = useSaveFailed();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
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
  }, []);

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
    <Popover
      pad
      role="dialog"
      aria-label={`Share list "${list.name}"`}
      data-testid="share-popover"
      className="lp-share"
      onClose={onClose}
    >
      <form onSubmit={onSubmit} noValidate className="lp-form">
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
        <Button type="submit" data-testid="share-submit" disabled={add.isPending}>
          <Icon name="share" size={16} />
          Share
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Close" title="Close" onClick={onClose}>
          <Icon name="close" size={16} />
        </Button>
      </form>
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" data-testid="share-notice" className="lp-note">
          {notice}
        </p>
      )}
      {recipients.length === 0 ? (
        <p className="lp-note">Not shared with anyone</p>
      ) : (
        recipients.map((r) => (
          <div key={r.id} className="lp-share-row">
            <span>{r.email}</span>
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
          </div>
        ))
      )}
    </Popover>
  );
}
