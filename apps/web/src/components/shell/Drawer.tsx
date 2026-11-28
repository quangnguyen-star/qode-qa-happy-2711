import { X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import type { DueTodo } from "@/lib/api";
import { dueState } from "@/lib/due";

export interface Notification {
  id: string;
  kind: "overdue" | "today";
  todoId: string;
  text: string;
}

interface NotificationState {
  read: string[];
  cleared: string[];
}

export const NOTIFICATIONS_KEY = "shell:notifications:v1";

function loadState(): NotificationState {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTIFICATIONS_KEY) ?? "null");
    if (raw && Array.isArray(raw.read) && Array.isArray(raw.cleared)) return raw;
  } catch {
    /* unreadable storage means no saved state */
  }
  return { read: [], cleared: [] };
}

export function deriveNotifications(todos: DueTodo[], now: Date = new Date()): Notification[] {
  const out: Notification[] = [];
  for (const t of todos) {
    const kind = dueState(t, now).kind;
    if (kind !== "overdue" && kind !== "today") continue;
    out.push({
      id: `${kind}:${t.id}:${t.dueDate?.slice(0, 10)}`,
      kind,
      todoId: t.id,
      text: kind === "overdue" ? `${t.title} is overdue` : `${t.title} is due today`,
    });
  }
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "overdue" ? -1 : 1));
}

export function useNotifications(todos: DueTodo[]) {
  const [state, setState] = useState<NotificationState>(loadState);
  const all = useMemo(() => deriveNotifications(todos), [todos]);
  const visible = useMemo(() => all.filter((n) => !state.cleared.includes(n.id)), [all, state.cleared]);
  const unread = visible.filter((n) => !state.read.includes(n.id)).length;

  const persist = useCallback((next: NotificationState) => {
    setState(next);
    try {
      localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(next));
    } catch {
      /* storage full or blocked: state stays in memory for this session */
    }
  }, []);

  const markRead = (id: string) => {
    if (!state.read.includes(id)) persist({ ...state, read: [...state.read, id] });
  };
  const clear = () => persist({ read: state.read, cleared: [...new Set([...state.cleared, ...all.map((n) => n.id)])] });
  return { notifications: visible, unread, markRead, clear };
}

export interface ShellPrefs {
  hideDone: boolean;
  focus: boolean;
  blur: boolean;
  compact: boolean;
}

export const PREFS_KEY = "shell:prefs:v1";
const DEFAULT_PREFS: ShellPrefs = { hideDone: false, focus: false, blur: true, compact: false };

export function useShellPrefs() {
  const [prefs, setPrefs] = useState<ShellPrefs>(() => {
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") };
    } catch {
      return DEFAULT_PREFS;
    }
  });
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-hide-done", prefs.hideDone);
    root.toggleAttribute("data-focus", prefs.focus);
    root.toggleAttribute("data-compact", prefs.compact);
    root.toggleAttribute("data-noblur", !prefs.blur);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* preference stays in memory only */
    }
  }, [prefs]);
  const toggle = (key: keyof ShellPrefs) => setPrefs((p) => ({ ...p, [key]: !p[key] }));
  return { prefs, toggle };
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';

const TOGGLES: { key: keyof ShellPrefs; label: string }[] = [
  { key: "hideDone", label: "Hide done" },
  { key: "focus", label: "Focus" },
  { key: "blur", label: "Blur" },
  { key: "compact", label: "Compact" },
];

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: Notification[];
  onRead: (id: string) => void;
  onClear: () => void;
  prefs: ShellPrefs;
  onTogglePref: (key: keyof ShellPrefs) => void;
  /** Mount point for the Appearance panel. */
  children?: ReactNode;
}

export function Drawer({ open, onClose, notifications, onRead, onClear, prefs, onTogglePref, children }: DrawerProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const returnTo = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return e.preventDefault();
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === ref.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      returnTo?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      ref={ref}
      id="shell-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications and settings"
      tabIndex={-1}
      data-testid="drawer"
      className="drawer"
    >
      <div className="drawer-head">
        <h2 className="text-base font-semibold">Notifications</h2>
        <div className="flex gap-1">
          <Button type="button" variant="outline" size="sm" data-testid="notifications-clear" disabled={notifications.length === 0} onClick={onClear}>
            Clear
          </Button>
          <Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label="Close drawer" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        </div>
      </div>
      <section aria-label="Notifications" className="flex flex-col gap-2">
      {notifications.length === 0 ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">You are all caught up. Overdue and due-today tasks show up here.</p>
      ) : (
        <ul className="drawer-list" data-testid="notifications">
          {notifications.map((n) => (
            <li key={n.id}>
              <Link href="/" className="drawer-item" data-testid={`notification-${n.id}`} onClick={() => onRead(n.id)}>
                {n.text}
              </Link>
            </li>
          ))}
        </ul>
      )}
      </section>
      <div className="drawer-toggles" role="group" aria-label="Quick toggles">
        {TOGGLES.map((t) => (
          <button
            key={t.key}
            type="button"
            className="drawer-toggle"
            aria-pressed={prefs[t.key]}
            data-testid={`toggle-${t.key}`}
            onClick={() => onTogglePref(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div data-testid="appearance-slot" role="group" aria-label="Appearance">
        {children}
      </div>
    </div>
  );
}
