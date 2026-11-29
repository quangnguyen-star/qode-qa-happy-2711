import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import "./overlays.css";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open modals, innermost last: Esc closes only the top one. */
const openModals: object[] = [];

export interface ModalProps {
  /** Called on Esc and on a press that starts on the scrim. The owner unmounts the modal. */
  onClose: () => void;
  role?: "dialog" | "alertdialog";
  /** The card: `form` is the New todo size, `alert` the narrow confirm size, `palette` the card-coloured list dialog. */
  variant?: "form" | "alert" | "palette";
  /** `center` fills the viewport centre; `top` sits 15vh down (default for `palette`). */
  placement?: "center" | "top";
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  /** Where focus lands on open. Defaults to a control that already holds it, else the first control, else the card. */
  initialFocus?: RefObject<HTMLElement | null>;
  zIndex?: number;
  className?: string;
  children: ReactNode;
}

/**
 * A modal dialog in a portal over a `.scrim`. Mount it while it is open: focus
 * moves in on mount and returns to the previously focused element on unmount.
 */
export function Modal({
  onClose,
  role = "dialog",
  variant = "form",
  placement = variant === "palette" ? "top" : "center",
  label,
  labelledBy,
  describedBy,
  initialFocus,
  zIndex,
  className,
  children,
}: ModalProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [previous] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const close = useRef(onClose);
  close.current = onClose;
  const initial = useRef(initialFocus);
  initial.current = initialFocus;

  useEffect(() => {
    const card = cardRef.current;
    const holder = document.activeElement;
    // `previous` was read during render. When its element left the page in the same commit (the palette running New
    // todo), that element has already handed focus back, so what holds it now is the opener to return to.
    const opener =
      previous?.isConnected
        ? previous
        : holder instanceof HTMLElement && holder !== document.body && !card?.contains(holder)
          ? holder
          : null;
    if (card && !card.contains(holder)) {
      (initial.current?.current ?? card.querySelector<HTMLElement>(FOCUSABLE) ?? card).focus();
    }
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, [previous]);

  useEffect(() => {
    const me = {};
    openModals.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || openModals[openModals.length - 1] !== me) return;
      e.preventDefault();
      close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      openModals.splice(openModals.indexOf(me), 1);
    };
  }, []);

  function keepFocusInside(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Tab") return;
    const card = e.currentTarget;
    const controls = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = controls[0];
    const last = controls[controls.length - 1];
    const active = document.activeElement;
    if (!first || !last) {
      e.preventDefault();
    } else if (e.shiftKey && (active === first || active === card)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return createPortal(
    <div
      data-testid="modal-scrim"
      className={cn("scrim", placement === "center" && "center")}
      style={zIndex === undefined ? undefined : { zIndex }}
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        // Without this the press clears focus after onClose has handed it back to the opener.
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={cardRef}
        role={role}
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={keepFocusInside}
        className={cn("modal", variant !== "form" && variant, className)}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
