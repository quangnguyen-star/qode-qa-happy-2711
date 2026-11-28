import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { useLocation, useSearch } from "wouter";

export const TODO_PARAM = "todo";
const DRAG_GRACE_MS = 300;
const INNER_CONTROL = "button, input, select, textarea, a, label, summary, [role='menu'], [data-no-panel]";

let opener: HTMLElement | null = null;
let lastDragAt = 0;

// A drag ends with a pointer release that some browsers still report as a click; call this
// when a drag starts or ends so that click does not open the panel.
export function markDragged() {
  lastDragAt = Date.now();
}

function findOpener(root: ParentNode, id: string): HTMLElement | null {
  const all = root.querySelectorAll<HTMLElement>("[data-open-todo]");
  return Array.from(all).find((el) => el.dataset.openTodo === id) ?? null;
}

function openerFor(id: string): HTMLElement | null {
  if (opener?.isConnected) return opener;
  return findOpener(document, id);
}

// URL state for the todo side panel: ?todo=<id>, other params untouched.
export function useTodoPanel() {
  const [location, navigate] = useLocation();
  const search = useSearch();
  const openId = new URLSearchParams(search).get(TODO_PARAM);

  const go = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(window.location.search);
      if (id) params.set(TODO_PARAM, id);
      else params.delete(TODO_PARAM);
      const qs = params.toString();
      navigate(qs ? `${location}?${qs}` : location);
    },
    [location, navigate],
  );

  const open = useCallback(
    (id: string, from?: HTMLElement | null) => {
      opener = from ?? null;
      go(id);
    },
    [go],
  );

  const close = useCallback(() => {
    const id = openId;
    go(null);
    if (id) {
      const el = openerFor(id);
      opener = null;
      requestAnimationFrame(() => el?.focus());
    }
  }, [go, openId]);

  // Click handler for a row, card or bar. Clicks on inner controls and drags are ignored.
  const rowProps = useCallback(
    (id: string) => ({
      "data-todo-id": id,
      onClick: (e: MouseEvent<HTMLElement>) => {
        if (Date.now() - lastDragAt < DRAG_GRACE_MS) return;
        const target = e.target as HTMLElement;
        if (target.closest(INNER_CONTROL)) return;
        open(id, findOpener(e.currentTarget, id));
      },
    }),
    [open],
  );

  return { openId, open, close, rowProps };
}

export const AUTOSAVE_IDLE_MS = 800;

export type SaveStatus = "idle" | "saving" | "saved" | "error";
type Flush = () => Promise<boolean>;
type Register = (flush: Flush) => () => void;

// Fields inside the panel register a flush here so Esc and Close can wait for their pending edits.
const PanelSaveContext = createContext<Register | null>(null);
export const PanelSaveProvider = PanelSaveContext.Provider;

// Tracks every save the panel makes: what is in flight, what failed (keyed, so a retry re-runs
// exactly the failed calls) and the status line shown beside the title.
export function useSaveTracker() {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const pending = useRef(new Set<Promise<unknown>>());
  const failed = useRef(new Map<string, () => Promise<unknown>>());
  const flushers = useRef(new Set<Flush>());

  const settle = useCallback(() => {
    if (pending.current.size > 0) return;
    if (failed.current.size > 0) {
      setStatus("error");
    } else {
      setMessage(null);
      setStatus("saved");
    }
  }, []);

  const track = useCallback(
    <T>(key: string, call: () => Promise<T>): Promise<T> => {
      const run = (async () => {
        try {
          const result = await call();
          failed.current.delete(key);
          return result;
        } catch (err) {
          failed.current.set(key, call);
          setMessage(err instanceof Error ? err.message : "Request failed");
          throw err;
        }
      })();
      pending.current.add(run);
      setStatus("saving");
      const done = () => {
        pending.current.delete(run);
        settle();
      };
      run.then(done, done);
      return run;
    },
    [settle],
  );

  const retry = useCallback(async () => {
    const calls = [...failed.current.entries()];
    failed.current.clear();
    await Promise.allSettled(calls.map(([key, call]) => track(key, call)));
  }, [track]);

  const register = useCallback<Register>((flush) => {
    flushers.current.add(flush);
    return () => {
      flushers.current.delete(flush);
    };
  }, []);

  // Commits every field's pending edit, waits for in-flight saves; true when nothing is left unsaved.
  const flushAll = useCallback(async () => {
    const results = await Promise.all([...flushers.current].map((flush) => flush()));
    await Promise.allSettled([...pending.current]);
    return results.every(Boolean) && failed.current.size === 0;
  }, []);

  useEffect(() => {
    if (status !== "saving") return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  return { status, message, track, retry, register, flushAll };
}

// Commit-on-blur / after-idle for one field. `commit` returns true when the field has nothing unsaved
// (or saved fine). `touch` (call on every edit) schedules the idle commit; `flush` commits now.
export function useAutoCommit(commit: () => Promise<boolean> | boolean, { idle = true } = {}) {
  const register = useContext(PanelSaveContext);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clear = useCallback(() => {
    if (timer.current === undefined) return false;
    clearTimeout(timer.current);
    timer.current = undefined;
    return true;
  }, []);

  const flush = useCallback(async () => {
    clear();
    return commitRef.current();
  }, [clear]);

  const touch = useCallback(() => {
    if (!idle) return;
    clear();
    timer.current = setTimeout(() => {
      timer.current = undefined;
      void commitRef.current();
    }, AUTOSAVE_IDLE_MS);
  }, [clear, idle]);

  useEffect(() => {
    const unregister = register?.(flush);
    return () => {
      unregister?.();
      if (clear()) void commitRef.current();
    };
  }, [register, flush, clear]);

  return { touch, flush };
}
