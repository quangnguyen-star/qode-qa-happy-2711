import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { useSaveFailed } from "@/lib/use-save-failed";
import { api, attachmentUrl, type Attachment } from "@/lib/api";

const MAX_IMAGES = 3;
const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPTED = ["image/png", "image/jpeg"];

// One thumbnail with its delete: it hides at once and the delete waits out the undo window.
function AttachmentThumb({
  todoId,
  attachment,
  sfx,
  onOpen,
  onHidden,
  onDeleted,
}: {
  todoId: string;
  attachment: Attachment;
  sfx: string;
  onOpen: () => void;
  onHidden: (id: string, hidden: boolean) => void;
  onDeleted: () => void;
}) {
  const [hidden, setHidden] = useState(false);
  const { remove } = useUndoableDelete({
    label: "Image",
    onHide: () => {
      setHidden(true);
      onHidden(attachment.id, true);
    },
    onRestore: () => {
      setHidden(false);
      onHidden(attachment.id, false);
    },
    commit: async () => {
      await api.deleteAttachment(todoId, attachment.id);
      onDeleted();
    },
  });

  return (
    <div hidden={hidden} className="relative flex flex-col gap-1">
      <button
        type="button"
        aria-label={`View full-size image${sfx}`}
        className="rounded-xl pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        onClick={onOpen}
      >
        <img
          data-testid="attachment-thumb"
          src={attachmentUrl(todoId, attachment.id)}
          alt="Attachment"
          className="h-16 w-16 rounded-xl object-cover"
        />
      </button>
      <button
        type="button"
        data-testid="attachment-delete"
        aria-label={`Delete image${sfx}`}
        title="Delete"
        className="absolute right-0 top-0 flex size-6 items-center justify-center rounded-full bg-[var(--color-background)] text-[var(--color-foreground)] shadow pointer-coarse:size-11"
        onClick={remove}
      >
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}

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
  const saveFailed = useSaveFailed();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const fileInput = useRef<HTMLInputElement>(null);
  const visibleCount = attachments.filter((a) => !hidden.has(a.id)).length;
  const setThumbHidden = (id: string, isHidden: boolean) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (isHidden) next.add(id);
      else next.delete(id);
      return next;
    });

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
    const upload = async () => {
      await api.uploadAttachment(todoId, file);
      onChange();
    };
    try {
      await upload();
    } catch (err) {
      saveFailed("upload the image", () => void upload().catch(() => undefined), err instanceof Error ? err : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {attachments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {attachments.slice(0, MAX_IMAGES).map((a) => (
            <AttachmentThumb
              key={a.id}
              todoId={todoId}
              attachment={a}
              sfx={sfx}
              onOpen={() => setOpen(a.id)}
              onHidden={setThumbHidden}
              onDeleted={onChange}
            />
          ))}
        </div>
      )}
      {visibleCount === 0 && (
        <EmptyState
          title="No images yet"
          body="Attach a PNG or JPEG up to 2 MB."
        />
      )}
      {visibleCount < MAX_IMAGES && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          data-testid="image-picker-button"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          <Icon name="image" size={14} />
          Add image
        </Button>
      )}
      {visibleCount < MAX_IMAGES && (
        <input
          ref={fileInput}
          type="file"
          hidden
          tabIndex={-1}
          aria-hidden="true"
          accept="image/png,image/jpeg"
          data-testid="attachment-add"
          disabled={busy}
          onChange={onPick}
        />
      )}
      {error && (
        <p role="alert" className="err">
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
