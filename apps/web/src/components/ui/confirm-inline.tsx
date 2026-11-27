import { useEffect, useRef, type KeyboardEvent } from "react";
import { Button } from "./button";

export interface ConfirmInlineProps {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmInline({
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmInlineProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    confirmRef.current?.focus();
    return () => {
      if (previous && previous.isConnected) previous.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onCancel();
    }
  }

  return (
    <div
      role="group"
      aria-label="Confirm action"
      onKeyDown={onKeyDown}
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <span>{message}</span>
      <Button ref={confirmRef} type="button" variant="danger" size="sm" onClick={onConfirm}>
        {confirmLabel}
      </Button>
      <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
        {cancelLabel}
      </Button>
    </div>
  );
}
