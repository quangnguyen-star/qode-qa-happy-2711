import { useCallback, useEffect, useRef } from "react";
import { deleted, deleteFailed, TOAST_UNDO } from "@/lib/messages";
import { TOAST_DEFAULT_MS, useToast } from "./toast";

export interface UndoableDeleteOptions {
  label: string;
  commit: () => Promise<void>;
  onHide: () => void;
  onRestore: () => void;
}

/**
 * Deferred delete: hide now, show an Undo toast, and fire the real delete when
 * the toast expires, the page is hidden/unloaded, or the owner unmounts.
 */
export function useUndoableDelete(options: UndoableDeleteOptions): { remove: () => void } {
  const toast = useToast();
  const latest = useRef(options);
  latest.current = options;
  const pending = useRef(new Set<() => void>());

  const remove = useCallback(() => {
    const { label, commit, onHide, onRestore } = latest.current;
    onHide();

    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let toastId = 0;

    const finish = (): boolean => {
      if (done) return false;
      done = true;
      clearTimeout(timer);
      pending.current.delete(settle);
      return true;
    };
    const settle = () => {
      if (!finish()) return;
      toast.dismiss(toastId);
      commit().catch(() => {
        onRestore();
        toast.show({ message: deleteFailed(label), tone: "error" });
      });
    };
    const undo = () => {
      if (finish()) onRestore();
    };

    timer = setTimeout(settle, TOAST_DEFAULT_MS);
    toastId = toast.show({
      message: deleted(label),
      tone: "success",
      durationMs: TOAST_DEFAULT_MS,
      action: { label: TOAST_UNDO, onClick: undo },
    });
    pending.current.add(settle);
  }, [toast]);

  useEffect(() => {
    const flush = () => {
      for (const settle of [...pending.current]) settle();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, []);

  return { remove };
}
