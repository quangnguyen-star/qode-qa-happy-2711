import { useEffect, useState } from "react";
import { useLocation } from "wouter";

const STORAGE_KEY = "shortcuts:disabled";
const CHANGE_EVENT = "app:shortcuts-changed";
const FOCUS_RETRY_MS = 150;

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

    const focusField = (testId: string) => {
      const find = () => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
      const el = find();
      if (el) {
        el.focus();
        return;
      }
      navigate("/");
      timer = window.setTimeout(() => find()?.focus(), FOCUS_RETRY_MS);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditable(e.target)) return;
      if (document.querySelector("[role='dialog'], [role='alertdialog']")) return;
      if (e.key === "n") {
        e.preventDefault();
        focusField("todo-input");
      } else if (e.key === "/") {
        e.preventDefault();
        focusField("todo-search");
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
