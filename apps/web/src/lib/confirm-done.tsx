import { useCallback, useRef, useState, type ReactNode } from "react";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { useToast } from "@/components/ui/toast";
import { TOAST_UNDO } from "@/lib/messages";

export interface OpenSubtasks {
  subtaskCount?: number;
  subtasksDone?: number;
}

const subtasks = (n: number) => (n === 1 ? "1 subtask is" : `${n} subtasks are`);

export function confirmDoneMessage(open: number): string {
  return `${subtasks(open)} still open. Mark done anyway?`;
}

export function markedDoneMessage(open: number): string {
  return `Marked done with ${open === 1 ? "1 open subtask" : `${open} open subtasks`}`;
}

/** The toast after ticking a todo done; the title is shortened by the toast's own CSS, never here. */
export function markedTitleDoneMessage(title: string): string {
  return `Marked "${title}" done`;
}

export function reopenedMessage(title: string): string {
  return `Reopened "${title}"`;
}

/**
 * Guards moving a todo into a done-category stage. Resolves true straight away
 * when no subtask is open; otherwise shows one inline prompt and resolves with
 * the answer. When `onUndo` is given, a confirmed answer also raises a toast
 * with an Undo action. `dialog` must be rendered by the caller.
 */
export function useConfirmDone(): {
  confirmDone: (todo: OpenSubtasks, onUndo?: () => void) => Promise<boolean>;
  dialog: ReactNode;
} {
  const [open, setOpen] = useState<number | null>(null);
  const toast = useToast();
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const undo = useRef<(() => void) | undefined>(undefined);

  const answer = useCallback(
    (ok: boolean) => {
      const count = open;
      resolver.current?.(ok);
      resolver.current = null;
      setOpen(null);
      const onUndo = undo.current;
      if (ok && onUndo && count !== null) {
        toast.show({ message: markedDoneMessage(count), action: { label: TOAST_UNDO, onClick: onUndo } });
      }
    },
    [open, toast],
  );

  const confirmDone = useCallback((todo: OpenSubtasks, onUndo?: () => void) => {
    undo.current = onUndo;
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
