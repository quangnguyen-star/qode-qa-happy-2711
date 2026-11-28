import { describe, expect, it } from "vitest";

import {
  applyAppearance,
  CACHE_KEY,
  contrastRatio,
  derive,
  extractSeed,
  GLASS_ALPHA,
  hexToHsl,
  hslToHex,
  over,
  PRESET_SEEDS,
  readCache,
  STYLES,
  validateImage,
  WORST_BACKDROP,
  writeCache,
  type Mode,
  type Style,
} from "./appearance";

const EXTREME_SEEDS = ["#ffffff", "#000000", "#ffff00", "#00ff00", "#ff00ff", "#0000ff", "#ff0000", "#808080", "#f0f0f0"];
const SEEDS = [...Object.values(PRESET_SEEDS), ...EXTREME_SEEDS];

const combos: [Style, Mode][] = [...STYLES.map((s): [Style, Mode] => [s, "dark"]), ["solid", "light"]];

describe("derive AA matrix", () => {
  for (const seed of SEEDS) {
    for (const [style, mode] of combos) {
      it(`${seed} ${style} ${mode}`, () => {
        const v = derive(seed, style, mode);
        const backs = [v["--background"], v["--card"], v["--secondary"]];
        if (style === "glass") {
          backs.push(over(v["--card"], GLASS_ALPHA, WORST_BACKDROP), over(v["--secondary"], GLASS_ALPHA, WORST_BACKDROP));
        }
        for (const bg of backs) {
          expect(contrastRatio(v["--foreground"], bg)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(v["--muted-foreground"], bg)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(v["--primary"], bg)).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(v["--primary-foreground"], v["--primary"])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(v["--chip-foreground"], v["--chip"])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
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
    expect(extractSeed([255, 0, 0, 0])).toBe(PRESET_SEEDS.forest);
  });
});

describe("applyAppearance and cache", () => {
  it("sets attributes and vars, and caches them", () => {
    const a = { style: "glass" as const, wallpaper: "dusk" as const, blur: false, seed: null, customVersion: null };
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
