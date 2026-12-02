import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  applyAppearance,
  CACHE_KEY,
  contrastRatio,
  derive,
  DESIGN_OVER_ALPHA,
  DESIGN_WORST,
  effectiveMode,
  extractSeed,
  GLASS_CARD_ALPHA,
  hexToHsl,
  hslToHex,
  over,
  PRESET_SEEDS,
  readCache,
  SCRIM_DARK,
  SCRIM_LIGHT,
  SHELL_VARS,
  STYLES,
  upgradeCache,
  validateImage,
  WORST_BACKDROPS,
  writeCache,
  type Mode,
  type Style,
  type Vars,
} from "./appearance";
import { THEMES, WALLPAPERS } from "./wallpapers";

const EXTREME_SEEDS = ["#ffffff", "#000000", "#ffff00", "#00ff00", "#ff00ff", "#0000ff", "#ff0000", "#808080", "#f0f0f0"];
const SEEDS = [...Object.values(PRESET_SEEDS), ...EXTREME_SEEDS];

const combos: [Style, Mode][] = STYLES.flatMap((s) => [[s, "dark"] as [Style, Mode], [s, "light"] as [Style, Mode]]);
const AA = 4.5;
const FLOORS = { text: 7, muted: 4.6, accent: 4.6 };
const HEX = /^#[0-9a-f]{6}$/;
const STATUS_TEXT = [
  "--foreground",
  "--muted-foreground",
  "--primary",
  "--due-over",
  "--due-today",
  "--due-soon",
  "--destructive",
  "--warning",
  "--info",
  "--success",
];

/** The runner may start in apps/web or at the repo root; these files are read as plain text. */
function readWeb(path: string): string {
  const file = [path, `apps/web/${path}`].map((p) => resolve(process.cwd(), p)).find((p) => existsSync(p));
  if (!file) throw new Error(`${path} not found from ${process.cwd()}`);
  return readFileSync(file, "utf8");
}

/** Reads an emitted token: a hex, or the reference's `hsl(H S% L%)` with an optional alpha. */
function parseColor(value: string): { hex: string; alpha: number } {
  if (HEX.test(value)) return { hex: value, alpha: 1 };
  const m = /^hsl\((\d+) (\d+)% (\d+)%(?: \/ ([\d.]+))?\)$/.exec(value);
  if (!m) throw new Error(`unreadable colour ${value}`);
  return { hex: hslToHex(Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100), alpha: m[4] ? Number(m[4]) : 1 };
}

/**
 * What text can sit on, as the design's derive() checks it: the frame, the card and the second surface, each also at
 * DESIGN_OVER_ALPHA over the design's worst backdrop; and for Glass the card at GLASS_CARD_ALPHA over the app's worst
 * wallpaper (the blend appearance.css paints).
 */
function backdrops(v: Vars, mode: Mode, style: Style): string[] {
  const surfaces = [v["--frame"], v["--card"], v["--secondary"]].map((c) => parseColor(c).hex);
  const composited = surfaces.map((c) => over(c, DESIGN_OVER_ALPHA, DESIGN_WORST[mode]));
  const glass = style === "glass" ? [over(surfaces[1], GLASS_CARD_ALPHA, WORST_BACKDROPS[mode])] : [];
  return [...surfaces, ...composited, ...glass];
}

const worstContrast = (fg: string, backs: string[]) => Math.min(...backs.map((bg) => contrastRatio(fg, bg)));

/** The most contrast any colour can have on all the backdrops: pure white or pure black. */
const ceiling = (backs: string[]) =>
  Math.min(...backs.map((bg) => Math.max(contrastRatio("#ffffff", bg), contrastRatio("#000000", bg))));

function checkAA(seed: string, style: Style, mode: Mode) {
  const v = derive(seed, style, mode);
  const backs = backdrops(v, effectiveMode(style, mode), style);
  for (const bg of backs) {
    for (const name of STATUS_TEXT) {
      expect(contrastRatio(parseColor(v[name]).hex, bg), `${name} on ${bg}`).toBeGreaterThanOrEqual(AA);
    }
  }
  expect(contrastRatio(parseColor(v["--primary-foreground"]).hex, parseColor(v["--primary"]).hex)).toBeGreaterThanOrEqual(AA);
  expect(contrastRatio(v["--chip-foreground"], v["--chip"])).toBeGreaterThanOrEqual(AA);
}

describe("derive AA matrix", () => {
  for (const seed of SEEDS) {
    for (const [style, mode] of combos) {
      it(`${seed} ${style} ${mode}`, () => checkAA(seed, style, mode));
    }
  }
});

describe("derive contrast floors", () => {
  it("reaches 7:1 text and 4.6:1 muted and accent on the worst backdrops wherever any colour can", () => {
    const unreachable = new Set<string>();
    for (const seed of SEEDS) {
      for (const [style, mode] of combos) {
        const v = derive(seed, style, mode);
        const m = effectiveMode(style, mode);
        const backs = backdrops(v, m, style);
        const best = ceiling(backs);
        const tokens = { text: v["--text"], muted: v["--muted-foreground"], accent: v["--accent"] };
        for (const [name, floor] of Object.entries(FLOORS)) {
          const got = worstContrast(parseColor(tokens[name as keyof typeof tokens]).hex, backs);
          expect(got, `${seed} ${style} ${m} ${name}`).toBeGreaterThanOrEqual(Math.min(floor, best));
          if (best < floor) unreachable.add(`${style}/${m} ${name}`);
        }
      }
    }
    // The design's own contrast set: Material's lighter dark surface composited over the worst backdrop caps text
    // below 7:1 for the brightest seeds, as Glass's card over a white wallpaper does.
    expect([...unreachable].sort()).toEqual(["glass/dark text", "material/dark text"]);
  });

  it("falls back to pure white text only where Glass dark cannot reach 7:1", () => {
    const short: string[] = [];
    for (const seed of SEEDS) {
      const v = derive(seed, "glass", "dark");
      const backs = backdrops(v, "dark", "glass");
      if (worstContrast("#ffffff", backs) < FLOORS.text) {
        short.push(seed);
        expect(v["--text"], seed).toBe("#ffffff");
      } else {
        expect(worstContrast(parseColor(v["--text"]).hex, backs), seed).toBeGreaterThanOrEqual(FLOORS.text);
      }
    }
    expect(short).toEqual(["#ffff00"]);
  });

  it("uses the new scrims and glass card opacity for the worst-case backdrops", () => {
    expect([SCRIM_DARK, SCRIM_LIGHT, GLASS_CARD_ALPHA]).toEqual([0.12, 0.08, 0.72]);
    expect(WORST_BACKDROPS).toEqual({ dark: "#e0e0e0", light: "#141414" });
    expect(DESIGN_WORST).toEqual({ dark: "#b4b4b6", light: "#383838" });
    expect(DESIGN_OVER_ALPHA).toBe(0.78);
  });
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

  it("resolves auto from the system for every style, Terminal included", () => {
    expect(effectiveMode("terminal", "light")).toBe("light");
    expect(effectiveMode("terminal", "auto", false)).toBe("light");
    expect(effectiveMode("solid", "auto", true)).toBe("dark");
    expect(effectiveMode("glass", "auto", false)).toBe("light");
    expect(derive("#c37b53", "terminal", "light")["--scheme"]).toBe("light");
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

const SHELL_TOKENS = ["--accent", "--ink", "--text", "--muted-foreground", "--line", "--background", "--frame", "--card", "--border"];

function pick(v: Vars, names: string[]): Vars {
  return Object.fromEntries(names.map((n) => [n, v[n]]));
}

describe("derive design tokens", () => {
  it("equals the design's derive() for Dusk, Solid, Dark", () => {
    expect(pick(derive(PRESET_SEEDS.dusk, "solid", "dark"), SHELL_TOKENS)).toEqual({
      "--accent": "#dfb9a4",
      "--ink": "#1b130e",
      "--text": "#f3efed",
      "--muted-foreground": "#c9bdb6",
      "--line": "hsl(21 30% 90% / 0.09)",
      "--background": "#1d1816",
      "--frame": "#1d1816",
      "--card": "#29221f",
      "--border": "#4f423b",
    });
  });

  it("equals the design's derive() for Blush, Material, Light", () => {
    const v = derive(PRESET_SEEDS.blush, "material", "light");
    expect(pick(v, ["--ink", "--text", "--line", "--background", "--frame", "--card", "--border"])).toEqual({
      "--ink": "#ffffff",
      "--text": "#1f1714",
      "--line": "hsl(13 30% 20% / 0.1)",
      "--background": "#f3eeec",
      "--frame": "#f3eeec",
      "--card": "#fcfbfa",
      "--border": "#dccbc6",
    });
    expect(v["--accent"]).toBe("#853019");
    expect(v["--muted-foreground"]).toBe("#5b4843");
  });

  it("gives each theme the design's text, muted, accent and ink", () => {
    const kept = (key: string) => {
      const t = THEMES.find((x) => x.key === key)!;
      return pick(derive(PRESET_SEEDS[t.wall], t.style, t.mode), ["--text", "--muted-foreground", "--accent", "--ink"]);
    };
    expect(kept("mist-material")).toEqual({
      "--text": "#fafafa",
      "--muted-foreground": "#cdcfd0",
      "--accent": "#cccfd0",
      "--ink": "#0e161b",
    });
    expect(kept("nebula-terminal")).toEqual({
      "--text": "#edf1f3",
      "--muted-foreground": "#adbbc2",
      "--accent": "#54b8e8",
      "--ink": "#0e161b",
    });
    expect(kept("dunes-light")).toEqual({
      "--text": "#1f1814",
      "--muted-foreground": "#5e4e45",
      "--accent": "#6b4733",
      "--ink": "#ffffff",
    });
  });

  it("keeps the Glass frame and card opaque, at the design's Glass lightness, even where text, muted and accent move", () => {
    expect(pick(derive(PRESET_SEEDS.dusk, "glass", "dark"), ["--background", "--frame", "--card", "--line"])).toEqual({
      "--background": "#171411",
      "--frame": "#171411",
      "--card": "#231d1a",
      "--line": "hsl(21 30% 90% / 0.09)",
    });
    expect(pick(derive(PRESET_SEEDS.alpine, "glass", "light"), ["--background", "--frame", "--card", "--line"])).toEqual({
      "--background": "#f7f7f8",
      "--frame": "#f7f7f8",
      "--card": "#fcfcfd",
      "--line": "hsl(212 30% 20% / 0.1)",
    });
  });

  it("keeps a grey seed nearly neutral", () => {
    const mist = derive(PRESET_SEEDS.mist, "solid", "dark");
    expect(mist["--accent"]).toBe("#bfc2c4");
    expect(mist["--background"]).toBe("#191a1a");
    expect(mist["--card"]).toBe("#232424");
    const grey = derive("#808080", "solid", "light");
    expect(grey["--accent"]).toBe("#4f4f4f");
    expect(grey["--background"]).toBe("#f5f5f5");
    expect(grey["--card"]).toBe("#fefefe");
    expect(derive("#808080", "material", "dark")["--card"]).toBe("#2b2b2b");
  });

  it("keeps a dull seed's own saturation for the accent", () => {
    const v = derive("#b09090", "solid", "dark");
    expect(v["--accent"]).toBe("#cebaba");
  });

  it("derives Terminal dark and light from the seed, each with its opaque border", () => {
    const dark = derive(PRESET_SEEDS.nebula, "terminal", "dark");
    expect(dark["--scheme"]).toBe("dark");
    expect(dark["--border"]).toBe("#243f4c");
    expect(dark["--frame"]).toBe("#080e11");
    expect(dark["--card"]).toBe("#0d171c");
    const light = derive(PRESET_SEEDS.nebula, "terminal", "light");
    expect(pick(light, ["--scheme", "--frame", "--card", "--muted", "--border", "--text", "--accent", "--ink"])).toEqual({
      "--scheme": "light",
      "--frame": "#f5f8fa",
      "--card": "#ffffff",
      "--muted": "#e7eff3",
      "--border": "#98bccd",
      "--text": "#141b1f",
      "--accent": "#105577",
      "--ink": "#ffffff",
    });
  });

  it("maps the design tokens onto the names the pages already read", () => {
    for (const seed of SEEDS) {
      for (const [style, mode] of combos) {
        const v = derive(seed, style, mode);
        expect(v["--primary"]).toBe(v["--accent"]);
        expect(v["--ring"]).toBe(v["--accent"]);
        expect(v["--primary-foreground"]).toBe(v["--ink"]);
        for (const name of ["--foreground", "--card-foreground", "--secondary-foreground"]) expect(v[name]).toBe(v["--text"]);
        expect(v["--done-foreground"]).toBe(v["--muted-foreground"]);
        expect(v["--background"]).toBe(v["--frame"]);
        expect(v["--c-over"]).toBe(v["--due-over"]);
        expect(v["--c-today"]).toBe(v["--due-today"]);
        expect(v["--destructive"]).toBe(v["--due-over"]);
        expect(v["--warning"]).toBe(v["--due-today"]);
        for (const name of ["--info", "--success", "--due-soon"]) expect(v[name]).toBe(v["--accent"]);
        for (const name of SHELL_VARS) expect(typeof v[name]).toBe("string");
      }
    }
  });

  it("leaves --muted, --secondary and --chip as opaque surfaces, apart from the muted text", () => {
    for (const seed of SEEDS) {
      for (const [style, mode] of combos) {
        const v = derive(seed, style, mode);
        expect(v["--muted"]).toMatch(HEX);
        expect(v["--secondary"]).toBe(v["--muted"]);
        expect(v["--chip"]).toMatch(HEX);
        expect(v["--muted"]).not.toBe(v["--muted-foreground"]);
      }
    }
  });
});

const NEW_VARS = ["--border", "--destructive", "--warning", "--info", "--success", "--due-soon", "--card", "--frame"];

/** The border the design's own derive() gives each theme's seed. */
const THEME_BORDERS: Record<string, string> = {
  "dusk-solid": "#4f423b",
  "autumn-glass": "#585041",
  "mist-material": "#4c4d4d",
  "nebula-terminal": "#243f4c",
  "neon-glass": "#385c61",
  "blush-light": "#dccbc6",
  "dunes-light": "#ddd8d5",
  "alpine-light": "#c9cccf",
};

describe("derive border and status tokens", () => {
  it("emits the design's opaque border for each of the 8 themes", () => {
    for (const t of THEMES) {
      const seed = WALLPAPERS.find((w) => w.key === t.wall)!.seed;
      expect(derive(seed, t.style, t.mode)["--border"], t.key).toBe(THEME_BORDERS[t.key]);
    }
  });

  it("emits every new var for each seed, style and mode, with the frame and Glass card opaque and --line translucent", () => {
    for (const seed of SEEDS) {
      for (const [style, mode] of combos) {
        const v = derive(seed, style, mode);
        const label = `${seed} ${style} ${mode}`;
        for (const name of NEW_VARS) expect(v[name], `${label} ${name}`).toEqual(expect.any(String));
        expect(v["--border"], label).toMatch(HEX);
        expect(parseColor(v["--frame"]).alpha, label).toBe(1);
        if (style === "glass") expect(parseColor(v["--card"]).alpha, label).toBe(1);
        expect(parseColor(v["--line"]).alpha, label).toBeLessThan(1);
      }
    }
  });

  it("derives the status colours from the look instead of static greys", () => {
    const dusk = derive(PRESET_SEEDS.dusk, "solid", "dark");
    expect(pick(dusk, ["--destructive", "--warning", "--info", "--success", "--due-soon"])).toEqual({
      "--destructive": "#f6acac",
      "--warning": "#f7c56e",
      "--info": "#dfb9a4",
      "--success": "#dfb9a4",
      "--due-soon": "#dfb9a4",
    });
    expect(derive(PRESET_SEEDS.dusk, "solid", "light")["--destructive"]).not.toBe(dusk["--destructive"]);
    expect(derive(PRESET_SEEDS.nebula, "solid", "dark")["--info"]).not.toBe(dusk["--info"]);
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

describe("a cache written before the shell tokens", () => {
  const OLD_VARS = {
    "--background": "#1a1613",
    "--card": "#231d19",
    "--primary": "#e0a07a",
    "--primary-foreground": "#140d0a",
    "--border": "#40342d",
    "--scheme": "dark",
  };
  const oldCache = {
    style: "glass",
    wallpaper: "dusk",
    blur: true,
    seed: null,
    customVersion: null,
    mode: "dark",
    theme: null,
    vars: OLD_VARS,
  };

  afterEach(() => {
    window.localStorage.removeItem(CACHE_KEY);
    document.documentElement.removeAttribute("style");
  });

  it("still reads, with the vars it had", () => {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(oldCache));
    const c = readCache();
    expect(c?.style).toBe("glass");
    expect(c?.vars).toEqual(OLD_VARS);
  });

  it("is re-derived and rewritten so the shell tokens exist", () => {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(oldCache));
    upgradeCache();
    const root = document.documentElement;
    const fresh = readCache()!;
    for (const name of SHELL_VARS) {
      expect(fresh.vars[name], name).toEqual(expect.any(String));
      expect(root.style.getPropertyValue(name), name).toBe(fresh.vars[name]);
    }
    expect(fresh.vars["--frame"]).toBe(derive(PRESET_SEEDS.dusk, "glass", "dark")["--frame"]);
    expect(fresh.vars["--card"]).not.toBe(OLD_VARS["--card"]);
    expect(fresh.style).toBe("glass");
    expect(fresh.mode).toBe("dark");
    expect(root.dataset.style).toBe("glass");
  });

  it("leaves a current cache alone", () => {
    document.documentElement.removeAttribute("style");
    const a = { style: "solid" as const, wallpaper: "dusk" as const, blur: true, seed: null, customVersion: null, mode: "dark" as const, theme: null };
    writeCache(a, derive(PRESET_SEEDS.dusk, "solid", "dark"));
    const before = window.localStorage.getItem(CACHE_KEY);
    upgradeCache();
    expect(window.localStorage.getItem(CACHE_KEY)).toBe(before);
    expect(document.documentElement.style.getPropertyValue("--frame")).toBe("");
  });

  it("re-derives a cache whose frame is still the old hsl() tone", () => {
    const a = { style: "solid" as const, wallpaper: "dusk" as const, blur: true, seed: null, customVersion: null, mode: "dark" as const, theme: null };
    writeCache(a, { ...derive(PRESET_SEEDS.dusk, "solid", "dark"), "--frame": "hsl(21 14% 9%)", "--card": "hsl(21 14% 14%)" });
    upgradeCache();
    const fresh = readCache()!;
    expect(fresh.vars["--frame"]).toBe("#1d1816");
    expect(fresh.vars["--card"]).toBe("#29221f");
  });

  it("does nothing without a cache", () => {
    upgradeCache();
    expect(window.localStorage.getItem(CACHE_KEY)).toBeNull();
  });
});

describe("a cache written before the border and status tokens", () => {
  /** What the engine before this change cached for Dusk, Glass, Dark: a transparent border and a see-through card. */
  const PRE_CHANGE_VARS: Vars = {
    "--background": "hsl(21 14% 9%)",
    "--card": "hsl(21 40% 90% / 0.07)",
    "--card-foreground": "#ffffff",
    "--foreground": "#ffffff",
    "--muted-foreground": "#f4f2f1",
    "--done-foreground": "#f4f2f1",
    "--primary": "#faf3f0",
    "--primary-foreground": "hsl(21 45% 11%)",
    "--border": "transparent",
    "--secondary": "#322a25",
    "--secondary-foreground": "#ffffff",
    "--muted": "#322a25",
    "--ring": "#faf3f0",
    "--chip": "#49372c",
    "--chip-foreground": "#f1e9e4",
    "--due-over": "#fdf1f1",
    "--due-today": "#fdf1dd",
    "--due-soon": "#e9f5fc",
    "--accent": "#faf3f0",
    "--ink": "hsl(21 45% 11%)",
    "--text": "#ffffff",
    "--line": "hsl(21 30% 90% / 0.09)",
    "--frame": "hsl(21 19% 7% / 0.6)",
    "--frame-solid": "hsl(21 14% 9%)",
    "--c-over": "#fdf1f1",
    "--c-today": "#fdf1dd",
    "--scheme": "dark",
  };
  const preChange = {
    style: "glass",
    wallpaper: "dusk",
    blur: true,
    seed: null,
    customVersion: null,
    mode: "dark",
    theme: null,
    vars: PRE_CHANGE_VARS,
  };
  const root = document.documentElement;
  const runPrePaintScript = () => new Function(readWeb("public/theme-boot.js"))();
  const resetRoot = () => {
    window.localStorage.removeItem(CACHE_KEY);
    for (const attr of ["style", "class", "data-style", "data-noblur"]) root.removeAttribute(attr);
  };

  beforeEach(resetRoot);
  afterEach(resetRoot);

  it("is painted as cached by the pre-paint script, before the app runs", () => {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(preChange));
    runPrePaintScript();
    expect(root.dataset.style).toBe("glass");
    expect(root.classList.contains("wp-dusk")).toBe(true);
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.style.getPropertyValue("--frame")).toBe(PRE_CHANGE_VARS["--frame"]);
    expect(root.style.getPropertyValue("--card")).toBe(PRE_CHANGE_VARS["--card"]);
    expect(root.style.getPropertyValue("--destructive")).toBe("");
  });

  it("is re-derived on start: opaque border and Glass card, status colours from the look", () => {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(preChange));
    runPrePaintScript();
    upgradeCache();
    const want = derive(PRESET_SEEDS.dusk, "glass", "dark");
    const fresh = readCache()!;
    for (const name of ["--border", "--card", "--frame", "--destructive", "--warning", "--info", "--success", "--due-soon"]) {
      expect(fresh.vars[name], name).toBe(want[name]);
      expect(root.style.getPropertyValue(name), name).toBe(want[name]);
    }
    expect(fresh.vars["--border"]).toMatch(HEX);
    expect(parseColor(fresh.vars["--card"]).alpha).toBe(1);
    expect(root.dataset.style).toBe("glass");
  });

  it("keeps the saved look from the first frame once it has been re-derived", () => {
    const look = { style: "glass" as const, wallpaper: "dusk" as const, blur: false, seed: null, customVersion: null, mode: "dark" as const, theme: null };
    writeCache(look, derive(PRESET_SEEDS.dusk, "glass", "dark"));
    runPrePaintScript();
    expect(root.dataset.style).toBe("glass");
    expect(root.dataset.noblur).toBe("");
    expect(root.style.getPropertyValue("--destructive")).toBe(derive(PRESET_SEEDS.dusk, "glass", "dark")["--destructive"]);
    expect(root.style.getPropertyValue("--border")).toMatch(HEX);
  });
});

describe("appearance.css", () => {
  const css = readWeb("src/appearance.css");

  it("sets --R to 20px for every style but Terminal and derives --r-card from it", () => {
    expect(css).toMatch(/:root {[^}]*--R: 20px;[^}]*--r-card: calc\(var\(--R\) - 4px\);/);
    expect(css).toMatch(/:root\[data-style="terminal"\] {[^}]*--R: 3px;/);
    expect(css).not.toMatch(/:root\[data-style="material"\] {[^}]*--R:/);
    expect(css).not.toMatch(/--r-card: \d/);
  });

  it("blurs Glass content boxes while blur is on, and leaves the frame alone", () => {
    expect(css).toMatch(
      /:root\[data-style="glass"\]:not\(\[data-noblur\]\) :is\(\.plain, \.card, \.col, \.dsec\) {[^}]*color-mix\(in srgb, var\(--card\) 72%, transparent\);[^}]*backdrop-filter: blur\(18px\) saturate\(140%\);/,
    );
    expect(css).not.toContain(".desk");
    expect(css).not.toMatch(/--fx: blur/);
  });

  it("brackets Terminal headings on .h only and never lowercases them", () => {
    expect(css).toMatch(/:root\[data-style="terminal"\] \.h::before {\s*content: "\[ ";/);
    expect(css).toMatch(/:root\[data-style="terminal"\] \.h::after {\s*content: " \]";/);
    expect(css).not.toContain("text-transform");
    expect(css).not.toMatch(/\bh[123]\b/);
  });

  it("sets 14px base text and the ui-monospace stack for Terminal", () => {
    expect(css).toMatch(/body {[^}]*font-size: 14px;/);
    expect(css).toContain('--font: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;');
    expect(css).not.toContain("JetBrains");
  });
});

describe("index.html", () => {
  const html = readWeb("index.html");

  it("runs the pre-paint script before the font stylesheet can block rendering", () => {
    expect(html).toContain('<script src="/theme-boot.js"></script>');
    expect(html.indexOf("/theme-boot.js")).toBeLessThan(html.indexOf("fonts.googleapis.com"));
  });

  it("loads Rubik from Google Fonts and ships no font package", () => {
    expect(html).toContain('href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700&display=swap" rel="stylesheet"');
    expect(readWeb("package.json")).not.toContain("fontsource");
  });
});

describe("validateImage", () => {
  it("accepts jpg/png/webp up to 5 MB only", () => {
    expect(() => validateImage({ type: "image/png", size: 1000 })).not.toThrow();
    expect(() => validateImage({ type: "image/gif", size: 1000 })).toThrow();
    expect(() => validateImage({ type: "image/webp", size: 5 * 1024 * 1024 + 1 })).toThrow();
  });
});
