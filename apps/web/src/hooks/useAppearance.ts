import { useCallback, useEffect, useRef, useState } from "react";

import {
  applyAppearance,
  DEFAULT_APPEARANCE,
  effectiveMode,
  MODES,
  normalizeWallpaper,
  readCache,
  resizeToWebP,
  writeCache,
  type Appearance,
  type Preset,
  type Style,
} from "@/lib/appearance";
import { api, type AppearancePatch } from "@/lib/api";
import { useSaveFailed } from "@/lib/use-save-failed";

const PUT_DEBOUNCE_MS = 400;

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

export interface AppearanceControls {
  appearance: Appearance;
  setStyle(style: Style): void;
  setWallpaper(preset: Preset): void;
  setBlur(blur: boolean): void;
  upload(file: File): Promise<void>;
  reset(): void;
}

/** Current appearance plus setters. Changes apply and cache instantly; the server PUT is debounced and optimistic. */
export function useAppearance(): AppearanceControls {
  const [appearance, setAppearance] = useState<Appearance>(initial);
  const current = useRef(appearance);
  const pending = useRef<AppearancePatch>({});
  const timer = useRef<number | undefined>(undefined);
  const reportFailure = useSaveFailed();

  const commit = useCallback((next: Appearance) => {
    current.current = next;
    setAppearance(next);
    writeCache(next, applyAppearance(next));
  }, []);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length === 0) return;
    api.putAppearance(patch).catch((err: Error) => {
      pending.current = { ...patch, ...pending.current };
      reportFailure("save your appearance", flush, err);
    });
  }, [reportFailure]);

  const queue = useCallback(
    (patch: AppearancePatch) => {
      pending.current = { ...pending.current, ...patch };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, PUT_DEBOUNCE_MS);
    },
    [flush],
  );

  useEffect(() => {
    let cancelled = false;
    api
      .getAppearance()
      .then((server) => {
        if (cancelled) return;
        const next: Appearance = {
          style: server.style,
          wallpaper: normalizeWallpaper(server.wallpaper) ?? current.current.wallpaper,
          blur: server.blur,
          seed: server.seed,
          customVersion: server.customVersion,
          mode: MODES.includes(server.mode) ? server.mode : current.current.mode,
          theme: typeof server.theme === "string" ? server.theme : server.theme === null ? null : current.current.theme,
        };
        if (!sameAppearance(current.current, next)) commit(next);
      })
      .catch(() => {
        // Offline or signed out: the cached appearance stays.
      });
    return () => {
      cancelled = true;
    };
  }, [commit]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const root = document.documentElement;
      const want = current.current.style === "terminal" ? true : root.classList.contains("dark");
      const have = root.style.getPropertyValue("--scheme") === "dark";
      if (want !== have) {
        const next = current.current;
        writeCache(next, applyAppearance({ ...next, mode: want ? "dark" : "light" }));
      }
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => {
      observer.disconnect();
      flush();
    };
  }, [flush]);

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!query) return;
    const onChange = () => {
      const now = current.current;
      if (now.mode !== "auto") return;
      const dark = effectiveMode(now.style, now.mode, query.matches) === "dark";
      if (document.documentElement.classList.contains("dark") !== dark) writeCache(now, applyAppearance(now));
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const setStyle = useCallback(
    (style: Style) => {
      commit({ ...current.current, style });
      queue({ style });
    },
    [commit, queue],
  );

  const setWallpaper = useCallback(
    (preset: Preset) => {
      const hadCustom = current.current.wallpaper === "custom";
      commit({ ...current.current, wallpaper: preset });
      queue({ wallpaper: preset });
      if (hadCustom) {
        flush();
        api.deleteWallpaper().catch((err: Error) => reportFailure("remove your wallpaper", () => void api.deleteWallpaper(), err));
      }
    },
    [commit, queue, flush, reportFailure],
  );

  const setBlur = useCallback(
    (blur: boolean) => {
      commit({ ...current.current, blur });
      queue({ blur });
    },
    [commit, queue],
  );

  const upload = useCallback(
    async (file: File) => {
      const previous = current.current;
      let resized: Awaited<ReturnType<typeof resizeToWebP>>;
      try {
        resized = await resizeToWebP(file);
      } catch (err) {
        reportFailure("use that image", () => void upload(file), err as Error);
        return;
      }
      const { blob, seed } = resized;
      commit({ ...previous, wallpaper: "custom", seed, customVersion: Date.now() });
      try {
        const server = await api.putWallpaper(blob, seed);
        const version = server?.customVersion ?? current.current.customVersion;
        commit({ ...current.current, wallpaper: "custom", seed: server?.seed ?? seed, customVersion: version });
      } catch (err) {
        reportFailure("upload your wallpaper", () => void upload(file), err as Error);
      }
    },
    [commit, reportFailure],
  );

  const reset = useCallback(() => {
    const hadCustom = current.current.wallpaper === "custom";
    commit(DEFAULT_APPEARANCE);
    pending.current = {};
    window.clearTimeout(timer.current);
    const defaults: AppearancePatch = {
      style: DEFAULT_APPEARANCE.style,
      wallpaper: DEFAULT_APPEARANCE.wallpaper,
      blur: DEFAULT_APPEARANCE.blur,
    };
    const run = async () => {
      if (hadCustom) await api.deleteWallpaper();
      await api.putAppearance(defaults);
    };
    run().catch((err: Error) => reportFailure("reset your appearance", () => void run(), err));
  }, [commit, reportFailure]);

  return { appearance, setStyle, setWallpaper, setBlur, upload, reset };
}
