import { useCallback, useRef, useState, type ReactNode } from "react";
import { ConfirmInline } from "@/components/ui/confirm-inline";

export interface OpenSubtasks {
  subtaskCount?: number;
  subtasksDone?: number;
}

export function confirmDoneMessage(open: number): string {
  return open === 1 ? "1 subtask is still open. Mark done anyway?" : `${open} subtasks are still open. Mark done anyway?`;
}

/**
 * Guards moving a todo into a done-category stage. Resolves true straight away
 * when no subtask is open; otherwise shows one inline prompt and resolves with
 * the answer. `dialog` must be rendered by the caller.
 */
export function useConfirmDone(): {
  confirmDone: (todo: OpenSubtasks) => Promise<boolean>;
  dialog: ReactNode;
} {
  const [open, setOpen] = useState<number | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const answer = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(null);
  }, []);

  const confirmDone = useCallback((todo: OpenSubtasks) => {
    const openCount = (todo.subtaskCount ?? 0) - (todo.subtasksDone ?? 0);
    if (openCount <= 0) return Promise.resolve(true);
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setOpen(openCount);
    });
  }, []);

  const dialog =
    open === null ? null : (
      <ConfirmInline
        message={confirmDoneMessage(open)}
        confirmLabel="Mark done"
        onConfirm={() => answer(true)}
        onCancel={() => answer(false)}
      />
    );

  return { confirmDone, dialog };
}
