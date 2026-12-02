import { CircleAlert, CircleCheck, Info, X, type LucideIcon } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  OFFLINE_BANNER,
  OFFLINE_PENDING,
  OFFLINE_RETRY_FAILED,
  TOAST_DISMISS,
  TOAST_UNDO,
} from "@/lib/messages";
import { cn } from "@/lib/utils";
import "./overlays.css";

export type ToastTone = "success" | "error" | "info";

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  action?: { label: string; onClick: () => void };
  durationMs?: number;
  persistent?: boolean;
}

interface ToastItem extends ToastOptions {
  id: number;
  /** Dismissed and playing its leave animation; it is removed TOAST_LEAVE_MS later. */
  leaving?: boolean;
}

interface ToastApi {
  show(options: ToastOptions): number;
  dismiss(id: number): void;
  /** Run an edit now, or keep it and retry once the browser is back online. */
  retainEdit(run: () => Promise<void>): Promise<void>;
}

const noop: ToastApi = {
  show: () => 0,
  dismiss: () => undefined,
  retainEdit: (run) => run(),
};
const ToastContext = createContext<ToastApi>(noop);

export const TOAST_DEFAULT_MS = 5000;
export const TOAST_ACTION_MS = 8000;
export const TOAST_MAX = 3;
export const TOAST_NAME_MAX_CH = 40;
/** How long a dismissed toast plays its leave animation (overlays.css `.toast.leaving`) before it is removed. */
export const TOAST_LEAVE_MS = 180;

/**
 * Whether a dismissed toast goes at once instead of animating out: under reduced motion, and where the browser cannot
 * say (no matchMedia, as in jsdom), so nothing waits on an animation that may not run.
 */
function leavesAtOnce(): boolean {
  try {
    return typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

const toneIcon: Record<ToastTone, LucideIcon> = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
};

/** Errors stay until dismissed; toasts with an action get longer to be reached; the rest use the default. */
export function toastDuration(t: ToastOptions): number | null {
  if (t.persistent || (t.tone === "error" && t.durationMs === undefined)) return null;
  return t.durationMs ?? (t.action ? TOAST_ACTION_MS : TOAST_DEFAULT_MS);
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

function ToastView({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const remaining = useRef(toastDuration(toast));
  const [paused, setPaused] = useState(false);
  const isError = toast.tone === "error";
  const Icon = toneIcon[toast.tone ?? "info"];

  useEffect(() => {
    if (toast.leaving || paused || remaining.current === null) return;
    const startedAt = Date.now();
    const timer = setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      clearTimeout(timer);
      if (remaining.current !== null) {
        remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
      }
    };
  }, [toast.leaving, paused, toast.id, onDismiss]);

  return (
    <div
      data-testid="toast"
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false);
      }}
      className={cn("toast", isError && "error", toast.leaving && "leaving")}
    >
      <Icon className="toast-ic" aria-hidden="true" />
      <span
        className="toast-msg"
        style={{ maxWidth: `${TOAST_NAME_MAX_CH}ch` }}
        title={toast.message}
        data-testid="toast-message"
      >
        {toast.message}
      </span>
      {toast.action && (
        <button
          type="button"
          className="toast-act"
          onClick={() => {
            if (toast.leaving) return;
            toast.action?.onClick();
            onDismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        className="btn sm ghost ib"
        aria-label={TOAST_DISMISS}
        title="Dismiss"
        onClick={() => onDismiss(toast.id)}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastsRef = useRef<ToastItem[]>([]);
  toastsRef.current = toasts;
  const nextId = useRef(1);
  const [online, setOnline] = useState(isOnline);
  const [pending, setPending] = useState(0);
  const queue = useRef<Array<() => Promise<void>>>([]);
  const flushing = useRef(false);

  const leaveTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const remove = useCallback((id: number) => {
    leaveTimers.current.delete(id);
    setToasts((all) => all.filter((t) => t.id !== id));
  }, []);

  // A dismissed toast plays its leave animation, then goes; under reduced motion it goes at once.
  const dismiss = useCallback(
    (id: number) => {
      if (leaveTimers.current.has(id)) return;
      if (leavesAtOnce()) {
        remove(id);
        return;
      }
      setToasts((all) => all.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
      leaveTimers.current.set(
        id,
        setTimeout(() => remove(id), TOAST_LEAVE_MS),
      );
    },
    [remove],
  );

  useEffect(() => {
    const timers = leaveTimers.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const show = useCallback((options: ToastOptions) => {
    const id = nextId.current++;
    setToasts((all) => [{ ...options, id }, ...all].slice(0, TOAST_MAX));
    return id;
  }, []);

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    let failed = false;
    while (queue.current.length > 0) {
      try {
        await queue.current[0]();
        queue.current.shift();
      } catch {
        failed = true;
        break;
      }
      setPending(queue.current.length);
    }
    setPending(queue.current.length);
    flushing.current = false;
    if (failed) show({ message: OFFLINE_RETRY_FAILED, tone: "error" });
  }, [show]);

  const retainEdit = useCallback(async (run: () => Promise<void>) => {
    if (isOnline() && queue.current.length === 0) {
      try {
        await run();
        return;
      } catch (err) {
        if (isOnline()) throw err;
      }
    }
    queue.current.push(run);
    setPending(queue.current.length);
  }, []);

  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      void flush();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [flush]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "z" || e.shiftKey || e.altKey || !(e.ctrlKey || e.metaKey)) return;
      if (isEditable(e.target)) return;
      const latest = toastsRef.current.find((t) => !t.leaving && t.action?.label === TOAST_UNDO);
      if (!latest?.action) return;
      e.preventDefault();
      latest.action.onClick();
      dismiss(latest.id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dismiss]);

  const api = useMemo(() => ({ show, dismiss, retainEdit }), [show, dismiss, retainEdit]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {!online && (
        <div
          role="alert"
          data-testid="offline-banner"
          className="fixed inset-x-0 top-0 z-50 bg-[var(--color-destructive)] px-4 py-2 text-center text-sm text-white"
        >
          {pending > 0 ? OFFLINE_PENDING(pending) : OFFLINE_BANNER}
        </div>
      )}
      <div className="toasts">
        {toasts.map((t) => (
          <ToastView key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}
