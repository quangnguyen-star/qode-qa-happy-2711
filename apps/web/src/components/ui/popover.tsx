import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";
import "./overlays.css";

export interface PopoverProps extends ComponentPropsWithoutRef<"div"> {
  /** Called on Esc and on a press outside the anchor. Leave it out when the owner dismisses the popover itself. */
  onClose?: () => void;
  /** A form-sized popover (padding 12, gap 12) instead of a menu list. */
  pad?: boolean;
}

/**
 * The `.pop` surface. It is absolutely positioned, so render it inside the
 * `relative` element that holds its toggle: a press on that element (the toggle
 * included) is not "outside", which keeps the toggle in charge of closing.
 */
export function Popover({ onClose, pad = false, className, ...rest }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const dismissable = onClose !== undefined;

  useEffect(() => {
    if (!dismissable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Capture phase: the innermost overlay takes the key, so a modal around it stays open.
      e.stopPropagation();
      close.current?.();
    };
    const onDown = (e: MouseEvent) => {
      const anchor = ref.current?.parentElement ?? ref.current;
      if (anchor && !anchor.contains(e.target as Node)) close.current?.();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown);
    };
  }, [dismissable]);

  return <div ref={ref} className={cn("pop", pad && "pad", className)} {...rest} />;
}

export interface MenuItemProps extends ComponentPropsWithoutRef<"button"> {
  /** Highlighted as the current or keyboard-active item. */
  on?: boolean;
  /** Destructive action, drawn in the destructive colour. */
  danger?: boolean;
}

/** One `.mi` row of a popover or palette list. */
export function MenuItem({ on = false, danger = false, className, type = "button", ...rest }: MenuItemProps) {
  return <button type={type} className={cn("mi", on && "on", danger && "danger", className)} {...rest} />;
}
