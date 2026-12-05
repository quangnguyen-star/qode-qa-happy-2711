import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  applyAppearance,
  DEFAULT_APPEARANCE,
  PRESET_SEEDS,
  readCache,
  smoothly,
  writeCache,
  type Appearance,
  type ModePref,
  type Style,
} from "@/lib/appearance";
import { THEMES, type ThemeEntry, type WallpaperKey } from "@/lib/wallpapers";

/**
 * The signed-out look (Main.dc.html 1362-1406, 1611-1612). While nobody is signed in and the visitor has not picked
 * anything, the screen tours the eight themes: one every 9 seconds, skipped while the tab is hidden, the wallpaper
 * crossfading between two layers over 1.4s. The tour only paints; it never writes the cache, so it is never the
 * visitor's saved look. A pick in the lock screen's dock stops the tour and is kept on this device only: there is no
 * session, so nothing is sent to the server. The dock's play button stops and restarts the tour.
 */

export const SHOWCASE_INTERVAL_MS = 9_000;
/** The idle layer loads the next wallpaper once the crossfade (1.4s) has finished. */
const PRELOAD_DELAY_MS = 1_700;
/** On <html> while the tour runs: auth.css transitions the colour tokens under it. */
export const SHOWCASE_CLASS = "auth-showcase";

export interface LookPatch {
  style?: Style;
  wallpaper?: WallpaperKey;
  mode?: ModePref;
}

interface Tour {
  idx: number;
  on: "a" | "b";
  a: WallpaperKey;
  b: WallpaperKey;
}

const FIRST_TOUR: Tour = { idx: 0, on: "a", a: THEMES[0].wall, b: THEMES[1 % THEMES.length].wall };

function cachedLook(): Appearance {
  const c = readCache();
  if (!c) return DEFAULT_APPEARANCE;
  const { vars: _vars, ...look } = c;
  return look;
}

function matchTheme(a: { wallpaper: string; style: Style; mode: ModePref }): string | null {
  return THEMES.find((t) => t.wall === a.wallpaper && t.style === a.style && t.mode === a.mode)?.key ?? null;
}

/** What the tour paints for one theme: its wallpaper and mode, in the visitor's own style (as the design derives it). */
function tourLook(look: Appearance, theme: ThemeEntry): Appearance {
  return { ...look, wallpaper: theme.wall, seed: PRESET_SEEDS[theme.wall], mode: theme.mode, theme: theme.key };
}

function useReducedMotion(): boolean {
  const [calm, setCalm] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query?.addEventListener) return;
    const onChange = () => setCalm(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return calm;
}

export interface SignedOutLook {
  /** The visitor's own look: the cache, or the default. */
  look: Appearance;
  /** The theme on screen while the tour runs, null once it is paused or under reduced motion. */
  touring: ThemeEntry | null;
  tour: Tour;
  paused: boolean;
  /** False under reduced motion: the tour never runs, so the dock offers no play button. */
  canTour: boolean;
  pick(patch: LookPatch): void;
  stop(): void;
  resume(): void;
}

export function useSignedOutLook(): SignedOutLook {
  const [look, setLook] = useState<Appearance>(cachedLook);
  const [paused, setPaused] = useState(false);
  const [tour, setTour] = useState<Tour>(FIRST_TOUR);
  const calm = useReducedMotion();
  const active = !calm && !paused;
  const touring = active ? THEMES[tour.idx % THEMES.length] : null;

  useEffect(() => {
    if (!active) return;
    const preloads: number[] = [];
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setTour((t) => {
        const idx = t.idx + 1;
        const on = t.on === "b" ? "a" : "b";
        const idle = on === "a" ? "b" : "a";
        preloads.push(window.setTimeout(() => setTour((u) => ({ ...u, [idle]: THEMES[(idx + 1) % THEMES.length].wall })), PRELOAD_DELAY_MS));
        return { ...t, idx, on };
      });
    }, SHOWCASE_INTERVAL_MS);
    return () => {
      window.clearInterval(id);
      preloads.forEach((p) => window.clearTimeout(p));
    };
  }, [active]);

  // Paint the toured theme; when the tour stops or the screen goes, put the visitor's own look back.
  const lookRef = useRef(look);
  lookRef.current = look;
  useLayoutEffect(() => {
    if (!touring) return;
    const root = document.documentElement;
    root.classList.add(SHOWCASE_CLASS);
    applyAppearance(tourLook(lookRef.current, touring));
    return () => {
      root.classList.remove(SHOWCASE_CLASS);
      applyAppearance(lookRef.current);
    };
  }, [touring]);

  const pick = useCallback(
    (patch: LookPatch) => {
      const base = touring ? tourLook(look, touring) : look;
      const merged = { ...base, ...patch };
      const next: Appearance = {
        ...merged,
        seed: merged.wallpaper === "custom" ? merged.seed : PRESET_SEEDS[merged.wallpaper],
        theme: matchTheme(merged),
      };
      lookRef.current = next;
      // flushSync: the tour's layers and its look leave inside the crossfade, not after it.
      smoothly(() =>
        flushSync(() => {
          setLook(next);
          setPaused(true);
          writeCache(next, applyAppearance(next));
        }),
      );
    },
    [look, touring],
  );

  const stop = useCallback(() => smoothly(() => flushSync(() => setPaused(true))), []);
  const resume = useCallback(() => smoothly(() => flushSync(() => setPaused(false))), []);

  return { look, touring, tour, paused, canTour: !calm, pick, stop, resume };
}

/** The two wallpaper layers the tour crossfades between; the visible one carries `on`. */
export function ShowcaseLayers({ tour }: { tour: Tour }) {
  return (
    <>
      <div className={`sc-wp wp-${tour.a}${tour.on === "a" ? " on" : ""}`} data-testid="showcase-layer" aria-hidden="true" />
      <div className={`sc-wp wp-${tour.b}${tour.on === "b" ? " on" : ""}`} data-testid="showcase-layer" aria-hidden="true" />
    </>
  );
}
