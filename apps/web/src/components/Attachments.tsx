import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api, attachmentUrl, type Attachment } from "@/lib/api";

const MAX_IMAGES = 3;
const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPTED = ["image/png", "image/jpeg"];

export function Attachments({
  todoId,
  attachments,
  onChange,
  scope,
}: {
  todoId: string;
  attachments: Attachment[];
  onChange: () => void;
  scope?: string;
}) {
  const sfx = scope ? ` in ${scope}` : "";
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setError(null);
    if (!ACCEPTED.includes(file.type)) {
      setError("Only PNG or JPEG images are allowed");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Image must be 2 MB or smaller");
      return;
    }
    setBusy(true);
    try {
      await api.uploadAttachment(todoId, file);
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(attId: string) {
    setError(null);
    try {
      await api.deleteAttachment(todoId, attId);
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {attachments.slice(0, MAX_IMAGES).map((a) => (
          <div key={a.id} className="relative">
            <button type="button" aria-label={`View full-size image${sfx}`} onClick={() => setOpen(a.id)}>
              <img
                data-testid="attachment-thumb"
                src={attachmentUrl(todoId, a.id)}
                alt="Attachment"
                className="h-16 w-16 rounded-md object-cover"
              />
            </button>
            <button
              type="button"
              data-testid="attachment-delete"
              aria-label={`Delete image${sfx}`}
              className="absolute right-0 top-0 rounded-full bg-[var(--color-background)] px-1.5 text-xs"
              onClick={() => onDelete(a.id)}
            >
              ×
            </button>
          </div>
        ))}
        {attachments.length < MAX_IMAGES && (
          <label className="text-sm">
            Add image
            <input
              type="file"
              accept="image/png,image/jpeg"
              data-testid="attachment-add"
              className="ml-2 text-sm"
              disabled={busy}
              onChange={onPick}
            />
          </label>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full-size image${sfx}`}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/70 p-4"
        >
          <img
            data-testid="attachment-full"
            src={attachmentUrl(todoId, open)}
            alt="Full-size attachment"
            className="max-h-[85vh] max-w-full object-contain"
          />
          <Button type="button" data-testid="attachment-close" onClick={() => setOpen(null)}>
            Close
          </Button>
        </div>
      )}
    </div>
  );
}
