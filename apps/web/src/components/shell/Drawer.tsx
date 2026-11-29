import { AlignJustify, Droplet, EyeOff, Target, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import "@/components/shell/column.css";
import { useAppearance } from "@/hooks/useAppearance";
import type { DueTodo } from "@/lib/api";
import { dueState } from "@/lib/due";

export interface Notification {
  id: string;
  kind: "overdue" | "today";
  todoId: string;
  title: string;
  /** Whole days past the due date; 0 when due today. */
  days: number;
  /** The title plus what is wrong with it: "Pay rent is 2 days overdue". */
  text: string;
}

/** What follows the title in a notification: "is 2 days overdue", "is 1 day overdue" or "is due today". */
export function notificationPhrase(kind: Notification["kind"], days: number): string {
  if (kind === "today") return "is due today";
  return `is ${days} ${days === 1 ? "day" : "days"} overdue`;
}

/** The short right-hand marker of a notification row: "2d" or "Today". */
export function notificationMeta(n: Pick<Notification, "kind" | "days">): string {
  return n.kind === "today" ? "Today" : `${n.days}d`;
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
    const { kind, days } = dueState(t, now);
    if (kind !== "overdue" && kind !== "today") continue;
    out.push({
      id: `${kind}:${t.id}:${t.dueDate?.slice(0, 10)}`,
      kind,
      todoId: t.id,
      title: t.title,
      days,
      text: `${t.title} ${notificationPhrase(kind, days)}`,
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
  compact: boolean;
}

export const PREFS_KEY = "shell:prefs:v1";
/** Done todos start hidden: a user with no stored choice gets that, a stored choice either way is kept. */
const DEFAULT_PREFS: ShellPrefs = { hideDone: true, focus: false, compact: false };

/** Reads only the keys this version owns: a stale `blur` from before Blur moved to the server is ignored. */
function loadPrefs(): ShellPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    return { hideDone: typeof raw.hideDone === "boolean" ? raw.hideDone : DEFAULT_PREFS.hideDone, focus: raw.focus === true, compact: raw.compact === true };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function useShellPrefs() {
  const [prefs, setPrefs] = useState<ShellPrefs>(loadPrefs);
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-focus", prefs.focus);
    root.toggleAttribute("data-compact", prefs.compact);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* preference stays in memory only */
    }
  }, [prefs]);
  const toggle = useCallback((key: keyof ShellPrefs) => setPrefs((p) => ({ ...p, [key]: !p[key] })), []);
  return { prefs, toggle };
}

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: Notification[];
  onRead: (id: string) => void;
  onClear: () => void;
  prefs: ShellPrefs;
  onTogglePref: (key: keyof ShellPrefs) => void;
  tab?: "notes" | "appearance";
  /** Mount point for the Appearance panel. */
  children?: ReactNode;
}

interface QuickToggleProps {
  label: string;
  Icon: LucideIcon;
  testId: string;
  on: boolean;
  /** A two-state setting rather than a pressed filter: exposed as a switch. */
  isSwitch?: boolean;
  onToggle: () => void;
}

function QuickToggle({ label, Icon, testId, on, isSwitch = false, onToggle }: QuickToggleProps) {
  return (
    <button
      type="button"
      className="side-toggle"
      role={isSwitch ? "switch" : undefined}
      aria-checked={isSwitch ? on : undefined}
      aria-pressed={isSwitch ? undefined : on}
      aria-label={label}
      title={label}
      data-testid={testId}
      onClick={onToggle}
    >
      <Icon size={18} strokeWidth={2.2} aria-hidden="true" />
    </button>
  );
}

const bellButton = () => document.querySelector<HTMLElement>('[aria-controls="shell-drawer"]');

type ColumnProps = Omit<DrawerProps, "open">;

function Column({ onClose, notifications, onRead, onClear, prefs, onTogglePref, children }: ColumnProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { appearance, setBlur } = useAppearance();

  useEffect(() => {
    const node = ref.current;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    node?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      // Focus goes back to the bell, unless the user has already moved it somewhere else on purpose.
      const active = document.activeElement;
      if (!active || active === document.body || node?.contains(active)) (opener ?? bellButton())?.focus();
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      id="shell-drawer"
      role="dialog"
      aria-modal="false"
      aria-label="Notifications and settings"
      tabIndex={-1}
      data-testid="drawer"
      className="side frame"
    >
      <section aria-label="Notifications" className="side-card">
        <div className="side-head">
          <h2 className="side-h">Notifications</h2>
          <div className="side-head-actions">
            <button type="button" className="side-text-btn" data-testid="notifications-clear" disabled={notifications.length === 0} onClick={onClear}>
              Clear
            </button>
            <button type="button" className="side-close" aria-label="Close drawer" onClick={onClose}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        {notifications.length === 0 ? (
          <p className="side-empty">You are all caught up. Overdue and due-today tasks show up here.</p>
        ) : (
          <ul className="side-notes" data-testid="notifications">
            {notifications.map((n) => (
              <li key={n.id}>
                <Link href="/" className="side-note" data-testid={`notification-${n.id}`} onClick={() => onRead(n.id)}>
                  <span className="side-flag" data-kind={n.kind} aria-hidden="true" />
                  <span className="side-note-text">
                    <strong>{n.title}</strong> {notificationPhrase(n.kind, n.days)}
                  </span>
                  <span className="side-note-meta" aria-hidden="true">
                    {notificationMeta(n)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="side-card" role="group" aria-label="Quick toggles">
        <h2 className="side-h">Quick toggles</h2>
        <div className="side-toggles">
          <QuickToggle label="Hide done" Icon={EyeOff} testId="toggle-hideDone" on={prefs.hideDone} onToggle={() => onTogglePref("hideDone")} />
          <QuickToggle label="Focus mode" Icon={Target} testId="toggle-focus" on={prefs.focus} onToggle={() => onTogglePref("focus")} />
          <QuickToggle label="Blur" Icon={Droplet} testId="toggle-blur" on={appearance.blur} isSwitch onToggle={() => setBlur(!appearance.blur)} />
          <QuickToggle label="Compact" Icon={AlignJustify} testId="toggle-compact" on={prefs.compact} onToggle={() => onTogglePref("compact")} />
        </div>
      </section>
      {children}
    </div>
  );
}

/** The right column. It exists only while open, so it costs nothing (and loads no appearance) when closed. */
export function Drawer({ open, ...column }: DrawerProps) {
  return open ? <Column {...column} /> : null;
}
