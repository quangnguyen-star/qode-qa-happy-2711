import { useEffect, useMemo, useSyncExternalStore } from "react";

import {
  applyAppearance,
  DEFAULT_APPEARANCE,
  effectiveMode,
  MODES,
  normalizeWallpaper,
  readCache,
  resizeToWebP,
  STYLES,
  writeCache,
  type Appearance,
  type Preset,
  type ModePref,
  type Style,
} from "@/lib/appearance";
import { THEMES } from "@/lib/wallpapers";
import { api, type AppearancePatch } from "@/lib/api";
import { useSaveFailed } from "@/lib/use-save-failed";

const PUT_DEBOUNCE_MS = 400;

/** idle: nothing sent yet; saving: a change is queued or a request is in flight; saved: the last request succeeded; error: it failed. */
export type SaveState = "idle" | "saving" | "saved" | "error";

type ReportFailure = (what: string, retry: () => void, err?: Error) => void;

interface Snapshot {
  appearance: Appearance;
  saveState: SaveState;
}

/** Changes not yet sent: the debounced PUT body, and whether a custom wallpaper has to be deleted first. */
interface Pending {
  patch: AppearancePatch;
  dropCustom: boolean;
}

const NOTHING_PENDING: Pending = { patch: {}, dropCustom: false };

function initial(): Appearance {
  const c = readCache();
  return c
    ? {
        style: c.style,
        wallpaper: c.wallpaper,
        blur: c.blur,
        seed: c.seed,
        customVersion: c.customVersion,
        mode: c.mode,
        theme: c.theme,
      }
    : DEFAULT_APPEARANCE;
}

/** The key of the theme matching this combination, or null for a custom one. */
function matchTheme(a: Pick<Appearance, "wallpaper" | "style" | "mode">): string | null {
  return THEMES.find((t) => t.wall === a.wallpaper && t.style === a.style && t.mode === a.mode)?.key ?? null;
}

function sameAppearance(a: Appearance, b: Appearance): boolean {
  return (
    a.style === b.style &&
    a.wallpaper === b.wallpaper &&
    a.blur === b.blur &&
    a.seed === b.seed &&
    a.customVersion === b.customVersion &&
    a.mode === b.mode &&
    a.theme === b.theme
  );
}

// One store for the whole page: the palette, the Appearance panel and the Blur switch all read and write
// this state, so a change from one place is never overwritten by a stale copy in another, and every
// server write goes through one queue.
let state: Appearance = initial();
let saveState: SaveState = "idle";
let snapshot: Snapshot = { appearance: state, saveState };
let pending: Pending = NOTHING_PENDING;
let timer: number | undefined;
let inFlight = 0;
let tail: Promise<unknown> = Promise.resolve();
let reportFailure: ReportFailure | null = null;
let syncRun = 0;
let stopObservers: (() => void) | null = null;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());
const hasPending = () => pending.dropCustom || Object.keys(pending.patch).length > 0;
const ignore = () => undefined;

function publish() {
  snapshot = { appearance: state, saveState };
  notify();
}

function setSaveState(next: SaveState) {
  if (next === saveState) return;
  saveState = next;
  publish();
}

function commit(next: Appearance) {
  state = next;
  publish();
  writeCache(next, applyAppearance(next));
}

/** Runs one server write after every earlier one has settled, so requests reach the server in the order they were made. */
function send<T>(job: () => Promise<T>): Promise<T> {
  inFlight += 1;
  setSaveState("saving");
  const run = tail.then(job);
  tail = run.then(ignore, ignore);
  return run.then(
    (value) => {
      inFlight -= 1;
      if (inFlight === 0 && timer === undefined && !hasPending()) setSaveState("saved");
      return value;
    },
    (err: unknown) => {
      inFlight -= 1;
      setSaveState("error");
      throw err;
    },
  );
}

function flush() {
  window.clearTimeout(timer);
  timer = undefined;
  if (!hasPending()) return;
  const batch = pending;
  pending = NOTHING_PENDING;
  send(async () => {
    // Deleting the custom image resets the server's wallpaper to the default, so it has to land before the new choice.
    if (batch.dropCustom) await api.deleteWallpaper();
    if (Object.keys(batch.patch).length > 0) await api.putAppearance(batch.patch);
  }).catch((err: Error) => {
    // Nobody is left to retry or to tell: a later user must not inherit this one's unsent changes.
    if (listeners.size === 0) return;
    pending = { patch: { ...batch.patch, ...pending.patch }, dropCustom: batch.dropCustom || pending.dropCustom };
    reportFailure?.("save your appearance", flush, err);
  });
}

function queue(patch: AppearancePatch, dropCustom = false) {
  pending = { patch: { ...pending.patch, ...patch }, dropCustom: pending.dropCustom || dropCustom };
  setSaveState("saving");
  window.clearTimeout(timer);
  timer = window.setTimeout(flush, PUT_DEBOUNCE_MS);
}

function loadFromServer(run: number) {
  api
    .getAppearance()
    .then((server) => {
      // A newer local change wins over an answer that was already on its way.
      if (run !== syncRun || !server || !STYLES.includes(server.style) || hasPending() || inFlight > 0) return;
      const next: Appearance = {
        style: server.style,
        wallpaper: normalizeWallpaper(server.wallpaper) ?? state.wallpaper,
        blur: server.blur,
        seed: server.seed,
        customVersion: server.customVersion,
        mode: MODES.includes(server.mode) ? server.mode : state.mode,
        theme: typeof server.theme === "string" ? server.theme : server.theme === null ? null : state.theme,
      };
      if (!sameAppearance(state, next)) commit(next);
    })
    .catch(() => {
      // Offline or signed out: the cached appearance stays.
    });
}

/** Follows the document's own light/dark class and the system scheme while anything is subscribed. */
function observeScheme(): () => void {
  const observer = new MutationObserver(() => {
    const root = document.documentElement;
    const want = state.style === "terminal" ? true : root.classList.contains("dark");
    const have = root.style.getPropertyValue("--scheme") === "dark";
    if (want !== have) writeCache(state, applyAppearance({ ...state, mode: want ? "dark" : "light" }));
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  const query = window.matchMedia?.("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (state.mode !== "auto") return;
    const dark = effectiveMode(state.style, state.mode, query.matches) === "dark";
    if (document.documentElement.classList.contains("dark") !== dark) writeCache(state, applyAppearance(state));
  };
  query?.addEventListener("change", onChange);

  return () => {
    observer.disconnect();
    query?.removeEventListener("change", onChange);
  };
}

function start() {
  // The cache is what the page is showing now; it may have moved on since the last subscriber left.
  // A save that finished while nobody was looking is not news to the next one, so only a live one stays.
  const cached = initial();
  const settled = inFlight === 0 && !hasPending() ? "idle" : saveState;
  if (!sameAppearance(state, cached) || settled !== saveState) {
    state = cached;
    saveState = settled;
    publish();
  }
  // Paint the look now. The pre-paint script may not have run, and the server sync below only
  // re-applies a look that differs from the cache, so an unchanged look would otherwise never be applied.
  writeCache(state, applyAppearance(state));
  syncRun += 1;
  loadFromServer(syncRun);
  stopObservers = observeScheme();
}

function stop() {
  syncRun += 1;
  stopObservers?.();
  stopObservers = null;
  flush();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop();
  };
}

const getSnapshot = () => snapshot;

function setStyle(style: Style) {
  const next = { ...state, style };
  const theme = matchTheme(next);
  commit({ ...next, theme });
  queue({ style, theme });
}

function setWallpaper(preset: Preset) {
  const hadCustom = state.wallpaper === "custom";
  const next = { ...state, wallpaper: preset };
  const theme = matchTheme(next);
  commit({ ...next, theme });
  queue({ wallpaper: preset, theme }, hadCustom);
}

function setMode(mode: ModePref) {
  const next = { ...state, mode };
  const theme = matchTheme(next);
  commit({ ...next, theme });
  queue({ mode, theme });
}

function setTheme(key: string) {
  const t = THEMES.find((x) => x.key === key);
  if (!t) return;
  const hadCustom = state.wallpaper === "custom";
  commit({ ...state, wallpaper: t.wall, style: t.style, mode: t.mode, theme: t.key });
  queue({ wallpaper: t.wall, style: t.style, mode: t.mode, theme: t.key }, hadCustom);
}

function setBlur(blur: boolean) {
  commit({ ...state, blur });
  queue({ blur });
}

async function upload(file: File): Promise<void> {
  let resized: Awaited<ReturnType<typeof resizeToWebP>>;
  try {
    resized = await resizeToWebP(file);
  } catch (err) {
    reportFailure?.("use that image", () => void upload(file), err as Error);
    return;
  }
  const { blob, seed } = resized;
  // Earlier choices reach the server first; the upload then replaces the wallpaper they may have set.
  flush();
  commit({ ...state, wallpaper: "custom", seed, customVersion: Date.now(), theme: null });
  try {
    const server = await send(() => api.putWallpaper(blob, seed));
    commit({
      ...state,
      wallpaper: "custom",
      seed: server?.seed ?? seed,
      customVersion: server?.customVersion ?? state.customVersion,
      theme: null,
    });
  } catch (err) {
    reportFailure?.("upload your wallpaper", () => void upload(file), err as Error);
  }
}

function reset() {
  const hadCustom = state.wallpaper === "custom";
  commit({ ...DEFAULT_APPEARANCE, mode: "dark", theme: "dusk-solid" });
  window.clearTimeout(timer);
  pending = {
    patch: {
      style: DEFAULT_APPEARANCE.style,
      wallpaper: DEFAULT_APPEARANCE.wallpaper,
      blur: DEFAULT_APPEARANCE.blur,
      mode: "dark",
      theme: "dusk-solid",
    },
    dropCustom: hadCustom,
  };
  flush();
}

const actions = { setStyle, setWallpaper, setMode, setTheme, setBlur, upload, reset };

/** Drops queued work and re-reads the cached appearance, so a test starts from a clean store. */
export function resetAppearanceStoreForTests() {
  window.clearTimeout(timer);
  timer = undefined;
  pending = NOTHING_PENDING;
  inFlight = 0;
  tail = Promise.resolve();
  syncRun += 1;
  state = initial();
  saveState = "idle";
  publish();
}

export interface AppearanceControls extends Snapshot {
  setStyle(style: Style): void;
  setWallpaper(preset: Preset): void;
  setMode(mode: ModePref): void;
  setTheme(key: string): void;
  setBlur(blur: boolean): void;
  upload(file: File): Promise<void>;
  reset(): void;
}

/**
 * The current appearance, the state of its last save, and setters. Every caller sees the same store.
 * Changes apply and cache instantly; the server write is debounced, optimistic and queued in order.
 */
export function useAppearance(): AppearanceControls {
  const current = useSyncExternalStore(subscribe, getSnapshot);
  const report = useSaveFailed();
  useEffect(() => {
    reportFailure = report;
    return () => {
      if (reportFailure === report) reportFailure = null;
    };
  }, [report]);
  return useMemo(() => ({ ...current, ...actions }), [current]);
}
