import { describe, expect, it } from "vitest";

import {
  applyAppearance,
  CACHE_KEY,
  contrastRatio,
  derive,
  effectiveMode,
  extractSeed,
  GLASS_ALPHA,
  hexToHsl,
  hslToHex,
  over,
  PRESET_SEEDS,
  readCache,
  STYLES,
  validateImage,
  WORST_BACKDROPS,
  writeCache,
  type Mode,
  type Style,
} from "./appearance";
import { THEMES, WALLPAPERS } from "./wallpapers";

const EXTREME_SEEDS = ["#ffffff", "#000000", "#ffff00", "#00ff00", "#ff00ff", "#0000ff", "#ff0000", "#808080", "#f0f0f0"];
const SEEDS = [...Object.values(PRESET_SEEDS), ...EXTREME_SEEDS];

const combos: [Style, Mode][] = STYLES.flatMap((s) => [[s, "dark"] as [Style, Mode], [s, "light"] as [Style, Mode]]);
const AA = 4.5;

function checkAA(seed: string, style: Style, mode: Mode) {
  const v = derive(seed, style, mode);
  const worst = WORST_BACKDROPS[effectiveMode(style, mode)];
  const backs = [v["--background"], v["--card"], v["--secondary"]];
  for (const layer of [v["--background"], v["--card"], v["--secondary"]]) backs.push(over(layer, GLASS_ALPHA, worst));
  for (const bg of backs) {
    for (const name of ["--foreground", "--muted-foreground", "--primary", "--due-over", "--due-today", "--due-soon"]) {
      expect(contrastRatio(v[name], bg), `${name} on ${bg}`).toBeGreaterThanOrEqual(AA);
    }
  }
  expect(contrastRatio(v["--primary-foreground"], v["--primary"])).toBeGreaterThanOrEqual(AA);
  expect(contrastRatio(v["--chip-foreground"], v["--chip"])).toBeGreaterThanOrEqual(AA);
}

describe("derive AA matrix", () => {
  for (const seed of SEEDS) {
    for (const [style, mode] of combos) {
      it(`${seed} ${style} ${mode}`, () => checkAA(seed, style, mode));
    }
  }
});

describe("registry", () => {
  it("has 8 themes mapped to wallpapers, with one default and both modes", () => {
    expect(THEMES).toHaveLength(8);
    expect(THEMES.filter((t) => t.isDefault).map((t) => t.key)).toEqual(["dusk-solid"]);
    expect(THEMES.find((t) => t.style === "terminal")?.mode).toBe("dark");
    expect(new Set(THEMES.map((t) => t.mode))).toEqual(new Set(["dark", "light"]));
    for (const t of THEMES) expect(WALLPAPERS.some((w) => w.key === t.wall)).toBe(true);
  });

  for (const t of THEMES) {
    it(`${t.key} meets AA with its own seed`, () => {
      const seed = WALLPAPERS.find((w) => w.key === t.wall)!.seed;
      checkAA(seed, t.style, t.mode);
    });
  }

  it("resolves terminal + light to dark and auto from the system", () => {
    expect(effectiveMode("terminal", "light")).toBe("dark");
    expect(effectiveMode("solid", "auto", true)).toBe("dark");
    expect(effectiveMode("glass", "auto", false)).toBe("light");
    expect(derive("#c37b53", "terminal", "light")["--scheme"]).toBe("dark");
  });

  it("maps legacy forest to mist in readCache", () => {
    window.localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ style: "solid", wallpaper: "forest", blur: true, seed: null, customVersion: null, vars: {} }),
    );
    expect(readCache()?.wallpaper).toBe("mist");
    window.localStorage.removeItem(CACHE_KEY);
  });
});

describe("colour helpers", () => {
  it("round-trips hex through hsl", () => {
    for (const hex of Object.values(PRESET_SEEDS)) {
      const { h, s, l } = hexToHsl(hex);
      expect(hslToHex(h, s, l)).toBe(hex);
    }
  });

  it("extracts the vivid colour over a grey majority", () => {
    const px: number[] = [];
    for (let i = 0; i < 100; i++) px.push(128, 128, 128, 255);
    for (let i = 0; i < 20; i++) px.push(224, 120, 74, 255);
    const hsl = hexToHsl(extractSeed(px));
    expect(hsl.h).toBeGreaterThan(10);
    expect(hsl.h).toBeLessThan(30);
  });

  it("falls back to the average for greyscale and ignores transparent pixels", () => {
    expect(extractSeed([100, 100, 100, 255, 100, 100, 100, 255])).toBe("#646464");
    expect(extractSeed([255, 0, 0, 0])).toBe(PRESET_SEEDS.dusk);
  });
});

describe("applyAppearance and cache", () => {
  it("sets attributes and vars, and caches them", () => {
    const a = { style: "glass" as const, wallpaper: "dusk" as const, blur: false, seed: null, customVersion: null, mode: "dark" as const, theme: null };
    const vars = applyAppearance(a);
    const root = document.documentElement;
    expect(root.dataset.style).toBe("glass");
    expect(root.dataset.noblur).toBe("");
    expect(root.classList.contains("wp-dusk")).toBe(true);
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.style.getPropertyValue("--primary")).toBe(vars["--primary"]);
    writeCache(a, vars);
    expect(readCache()?.vars["--primary"]).toBe(vars["--primary"]);
    window.localStorage.removeItem(CACHE_KEY);
  });

  it("rejects a corrupt cache", () => {
    window.localStorage.setItem(CACHE_KEY, "{not json");
    expect(readCache()).toBeNull();
    window.localStorage.removeItem(CACHE_KEY);
  });
});

describe("validateImage", () => {
  it("accepts jpg/png/webp up to 5 MB only", () => {
    expect(() => validateImage({ type: "image/png", size: 1000 })).not.toThrow();
    expect(() => validateImage({ type: "image/gif", size: 1000 })).toThrow();
    expect(() => validateImage({ type: "image/webp", size: 5 * 1024 * 1024 + 1 })).toThrow();
  });
});
