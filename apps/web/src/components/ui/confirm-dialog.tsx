import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Modal } from "./modal";
import "./overlays.css";

export const CONFIRM_DELETE_BODY = "You can still undo for a few seconds after deleting.";

export function confirmDeleteTitle(label: string): string {
  return `Delete ${label}?`;
}

export interface ConfirmDialogProps {
  label: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** The delete confirmation: Cancel holds focus, Esc and a scrim press cancel. */
export function ConfirmDialog({ label, onConfirm, onCancel }: ConfirmDialogProps) {
  const titleId = useId();
  const bodyId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      role="alertdialog"
      variant="alert"
      zIndex={50}
      labelledBy={titleId}
      describedBy={bodyId}
      initialFocus={cancelRef}
      onClose={onCancel}
    >
      <div className="dlg-head">
        <span aria-hidden="true" className="dlg-ic">
          <Trash2 size={18} />
        </span>
        <div className="dlg-text">
          <h2 id={titleId} className="dlg-title">
            {confirmDeleteTitle(label)}
          </h2>
          <p id={bodyId} className="dlg-body">
            {CONFIRM_DELETE_BODY}
          </p>
        </div>
      </div>
      <div className="dlg-foot">
        <button ref={cancelRef} type="button" className="btn sec" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn danger" onClick={onConfirm}>
          Delete
        </button>
      </div>
    </Modal>
  );
}

export interface ConfirmDeleteOptions {
  /** What is being deleted, as it should read in "Delete {label}?". */
  label: string;
}

/**
 * Asks before a destructive delete. Resolves with the answer; callers then run
 * `useUndoableDelete` as before. `dialog` must be rendered by the caller.
 */
export function useConfirmDelete(): {
  confirmDelete: (options: ConfirmDeleteOptions) => Promise<boolean>;
  dialog: ReactNode;
} {
  const [label, setLabel] = useState<string | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const answer = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setLabel(null);
  }, []);

  const confirmDelete = useCallback(({ label: what }: ConfirmDeleteOptions) => {
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setLabel(what);
    });
  }, []);

  useEffect(
    () => () => {
      resolver.current?.(false);
      resolver.current = null;
    },
    [],
  );

  const dialog =
    label === null ? null : <ConfirmDialog label={label} onConfirm={() => answer(true)} onCancel={() => answer(false)} />;

  return { confirmDelete, dialog };
}
