import { useEffect, useState } from "react";
import { useLocation } from "wouter";

const STORAGE_KEY = "shortcuts:disabled";
const CHANGE_EVENT = "app:shortcuts-changed";
const FOCUS_RETRY_MS = 150;
export const PALETTE_EVENT = "app:command-palette";

// A query handed to openCommandPalette waits here until the palette consumes it. The palette mounts lazily on the
// first open event, so the event that carries the query fires before its listener exists, and the shell then
// re-fires a bare open event once it has mounted. Holding the query at module level lets it survive both.
let pendingQuery: string | undefined;

/** Opens the command palette. `query` is the prefilled input verbatim: pass a leading ">" for command mode. */
export function openCommandPalette(query?: string): void {
  if (query !== undefined) pendingQuery = query;
  window.dispatchEvent(new Event(PALETTE_EVENT));
}

/** Returns the query waiting for the palette ("" when none) and clears it. */
export function takePendingPaletteQuery(): string {
  const query = pendingQuery ?? "";
  pendingQuery = undefined;
  return query;
}

// Focuses a field by testid, going to the list page first when it is not on screen.
export function focusField(testId: string, navigate: (to: string) => void): number | undefined {
  const find = () => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const el = find();
  if (el) {
    el.focus();
    return undefined;
  }
  navigate("/");
  return window.setTimeout(() => find()?.focus(), FOCUS_RETRY_MS);
}

export function shortcutsEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "1";
  } catch {
    return true;
  }
}

export function setShortcutsEnabled(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Storage unavailable: the preference lasts until the page reloads.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useShortcutsEnabled(): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabled] = useState(shortcutsEnabled);
  useEffect(() => {
    const sync = () => setEnabled(shortcutsEnabled());
    window.addEventListener(CHANGE_EVENT, sync);
    return () => window.removeEventListener(CHANGE_EVENT, sync);
  }, []);
  return [enabled, setShortcutsEnabled];
}

// A dialog that takes the page over. The right column is a non-modal dialog (aria-modal="false") and leaves the keys alone.
const MODAL_DIALOG = "[role='dialog']:not([aria-modal='false']), [role='alertdialog']";

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.closest("input, textarea, select, [contenteditable='true'], [role='textbox'], [role='combobox']") !== null;
}

// Single-key shortcuts: n focuses the new todo field, / the search field, ? opens Help.
export function useShortcuts(active: boolean): void {
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!active) return;
    let timer: number | undefined;

    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommandPalette();
        return;
      }
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditable(e.target)) return;
      if (document.querySelector(MODAL_DIALOG)) return;
      if (e.key === "n") {
        e.preventDefault();
        timer = focusField("todo-input", navigate);
      } else if (e.key === "/") {
        e.preventDefault();
        timer = focusField("todo-search", navigate);
      } else if (e.key === "?") {
        e.preventDefault();
        navigate("/help");
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, [active, navigate]);
}
