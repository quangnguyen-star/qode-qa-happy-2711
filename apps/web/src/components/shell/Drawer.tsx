import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import "@/components/shell/column.css";
import type { DrawerTab } from "@/components/shell/Rail";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { DueTodo } from "@/lib/api";
import { dueState } from "@/lib/due";
import { useTodoPanel } from "@/lib/useTodoPanel";

export interface Notification {
  id: string;
  kind: "overdue" | "today";
  todoId: string;
  title: string;
  /** Whole days past the due date; 0 when due today. */
  days: number;
  /** The title plus what is wrong with it: "Pay rent is overdue". */
  text: string;
}

/** What follows the title in a notification: "is overdue" or "is due today". */
export function notificationPhrase(kind: Notification["kind"]): string {
  return kind === "today" ? "is due today" : "is overdue";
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
      text: `${t.title} ${notificationPhrase(kind)}`,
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
  /** "notes" shows Notifications and Quick toggles; "appearance" shows only the children. */
  tab?: DrawerTab;
  /** Mount point for the Appearance panel. */
  children?: ReactNode;
}

const DrawerCloseContext = createContext<(() => void) | null>(null);

/** The close handler of the drawer a card sits in, or null when the card is rendered on its own. */
export const useDrawerClose = () => useContext(DrawerCloseContext);

/** Both contain "settings", so a locator on that word finds the drawer on either tab. */
const DRAWER_LABELS: Record<DrawerTab, string> = {
  notes: "Notifications and quick settings",
  appearance: "Appearance settings",
};

/** The Appearance card's heading: the drawer puts focus here when that tab opens. */
export const APPEARANCE_HEADING_ID = "appearance-heading";

interface QuickToggleProps {
  label: string;
  testId: string;
  on: boolean;
  onToggle: () => void;
}

function QuickToggle({ label, testId, on, onToggle }: QuickToggleProps) {
  return (
    <button type="button" className="side-toggle" aria-pressed={on} data-testid={testId} onClick={onToggle}>
      {label}
    </button>
  );
}

const bellButton = () => document.querySelector<HTMLElement>('[aria-controls="shell-drawer"]');

type ColumnProps = Omit<DrawerProps, "open">;

function Column({ tab = "notes", onClose, notifications, onRead, onClear, prefs, onTogglePref, children }: ColumnProps) {
  const ref = useRef<HTMLDivElement>(null);
  const panel = useTodoPanel();
  const panelRef = useRef(panel);
  panelRef.current = panel;

  useEffect(() => {
    const node = ref.current;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    // On window, after every document listener: a modal opened later has already taken Esc and set
    // defaultPrevented, so one press never closes both it and the drawer.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // Focus goes back to the bell, unless the user has already moved it somewhere else on purpose.
      const active = document.activeElement;
      if (!active || active === document.body || node?.contains(active)) (opener ?? bellButton())?.focus();
    };
  }, [onClose]);

  // Each time a tab opens: the Todo details panel makes room, and focus moves into the column. This runs after the
  // effect above, so the opener it remembers is still the element that had focus before the move.
  useEffect(() => {
    const node = ref.current;
    const focusColumn = () => {
      const heading = tab === "appearance" ? node?.querySelector<HTMLElement>(`#${APPEARANCE_HEADING_ID}`) : null;
      (heading ?? node)?.focus();
    };
    const hadPanel = Boolean(panelRef.current.openId);
    if (hadPanel) panelRef.current.close();
    focusColumn();
    if (!hadPanel) return;
    // Closing the panel hands focus back to its todo on the next frame; the column was opened on purpose and keeps it.
    const frame = requestAnimationFrame(focusColumn);
    return () => cancelAnimationFrame(frame);
  }, [tab]);

  return (
    <DrawerCloseContext.Provider value={onClose}>
      <div ref={ref} id="shell-drawer" role="dialog" aria-modal="false" aria-label={DRAWER_LABELS[tab]} tabIndex={-1} data-testid="drawer" className="side">
        {tab === "notes" ? (
          <>
            <div className="dsec">
              <div className="side-head">
                <h2 className="h side-h">Notifications</h2>
                <div className="side-head-actions">
                  <Button variant="outline" size="sm" data-testid="notifications-clear" disabled={notifications.length === 0} onClick={onClear}>
                    Clear
                  </Button>
                  <Button variant="outline" size="tall" className="side-close" aria-label="Close drawer" onClick={onClose}>
                    <Icon name="close" size={16} />
                  </Button>
                </div>
              </div>
              <section aria-label="Notifications">
                {notifications.length === 0 ? (
                  <p className="side-empty">You are all caught up. Overdue and due-today tasks show up here.</p>
                ) : (
                  <ul className="side-notes" data-testid="notifications">
                    {notifications.map((n) => (
                      <li key={n.id}>
                        <Link href="/" className="side-note" data-testid={`notification-${n.id}`} onClick={() => onRead(n.id)}>
                          {n.text}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            <div className="dsec side-toggles" role="group" aria-label="Quick toggles">
              <QuickToggle label="Hide done" testId="toggle-hideDone" on={prefs.hideDone} onToggle={() => onTogglePref("hideDone")} />
              <QuickToggle label="Focus" testId="toggle-focus" on={prefs.focus} onToggle={() => onTogglePref("focus")} />
              <QuickToggle label="Compact" testId="toggle-compact" on={prefs.compact} onToggle={() => onTogglePref("compact")} />
            </div>
          </>
        ) : (
          children
        )}
      </div>
    </DrawerCloseContext.Provider>
  );
}

/** The right column. It exists only while open, so it costs nothing (and loads no appearance) when closed. */
export function Drawer({ open, ...column }: DrawerProps) {
  return open ? <Column {...column} /> : null;
}
