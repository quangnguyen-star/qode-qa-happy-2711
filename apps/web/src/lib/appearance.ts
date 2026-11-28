import { THEMES, WALLPAPERS, type WallpaperKey } from "./wallpapers";

export type Style = "solid" | "glass" | "material" | "terminal";
export type Wallpaper = WallpaperKey | "custom";
export type Mode = "dark" | "light";
export type ModePref = Mode | "auto";
export type Vars = Record<string, string>;

export interface Appearance {
  style: Style;
  wallpaper: Wallpaper;
  blur: boolean;
  seed: string | null;
  customVersion: number | null;
  mode: ModePref;
  theme: string | null;
}

export interface AppearanceCache extends Appearance {
  vars: Vars;
}

export const STYLES: readonly Style[] = ["solid", "glass", "material", "terminal"];
export const MODES: readonly ModePref[] = ["dark", "light", "auto"];
export const PRESETS: readonly WallpaperKey[] = WALLPAPERS.map((w) => w.key);
export type Preset = WallpaperKey;

export const PRESET_SEEDS = Object.fromEntries(WALLPAPERS.map((w) => [w.key, w.seed])) as Record<Preset, string>;

const FALLBACK_SEED = PRESET_SEEDS.dusk;

export const DEFAULT_APPEARANCE: Appearance = {
  style: "solid",
  wallpaper: "dusk",
  blur: true,
  seed: PRESET_SEEDS.dusk,
  customVersion: null,
  mode: "auto",
  theme: null,
};

/** The appearance a named theme stands for, or null for an unknown key. */
export function themeAppearance(key: string): Appearance | null {
  const t = THEMES.find((x) => x.key === key);
  if (!t) return null;
  return { ...DEFAULT_APPEARANCE, style: t.style, wallpaper: t.wall, seed: PRESET_SEEDS[t.wall], mode: t.mode, theme: t.key };
}

/** Legacy wallpaper keys from earlier caches and server rows. */
export function normalizeWallpaper(value: unknown): Wallpaper | null {
  if (value === "forest") return "mist";
  if (value === "custom") return "custom";
  return PRESETS.includes(value as Preset) ? (value as Preset) : null;
}

export const CACHE_KEY = "appearance:v2";
export const THEME_STORAGE_KEY = "theme";
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_LONG_EDGE = 1920;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Scrim over the wallpaper: dark mode is rgba(6,6,10,.30), light mode is rgba(255,255,255,.22). */
export const SCRIM_DARK = 0.3;
export const SCRIM_LIGHT = 0.22;
/** Opacity of glass panels over the wallpaper. */
export const GLASS_ALPHA = 0.78;

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function isHex(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const part = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

export function rgbToHsl(r: number, g: number, b: number): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHsl(r, g, b);
}

export function hslToHex(h: number, s: number, l: number): string {
  const sat = clamp(s, 0, 1);
  const light = clamp(l, 0, 1);
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

function channelLum(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLum(r) + 0.7152 * channelLum(g) + 0.0722 * channelLum(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Composites a colour at the given opacity over an opaque backdrop. */
export function over(fg: string, alpha: number, bg: string): string {
  const [fr, fgc, fb] = hexToRgb(fg);
  const [br, bgc, bb] = hexToRgb(bg);
  return rgbToHex(fr * alpha + br * (1 - alpha), fgc * alpha + bgc * (1 - alpha), fb * alpha + bb * (1 - alpha));
}

/**
 * The worst backdrop the wallpaper can leave under a panel. Dark mode: a white image under the dark scrim.
 * Light mode: a black image under the white scrim.
 */
export const WORST_BACKDROPS: Record<Mode, string> = {
  dark: rgbToHex(6 * SCRIM_DARK + 255 * (1 - SCRIM_DARK), 6 * SCRIM_DARK + 255 * (1 - SCRIM_DARK), 10 * SCRIM_DARK + 255 * (1 - SCRIM_DARK)),
  light: rgbToHex(255 * SCRIM_LIGHT, 255 * SCRIM_LIGHT, 255 * SCRIM_LIGHT),
};
export const WORST_BACKDROP = WORST_BACKDROPS.dark;

/** Moves lightness in `dir` until the colour reaches `min` contrast against every backdrop. */
function ensure(h: number, s: number, l: number, bgs: string[], min: number, dir: 1 | -1): string {
  let light = l;
  for (let i = 0; i < 100; i++) {
    const hex = hslToHex(h, s, light);
    if (bgs.every((bg) => contrastRatio(hex, bg) >= min)) return hex;
    const next = light + dir * 0.01;
    if (next < 0 || next > 1) break;
    light = next;
  }
  return dir === 1 ? "#ffffff" : "#000000";
}

interface Palette {
  frame: number;
  surface: number;
  surface2: number;
  line: number;
  satK: number;
  satMax: number;
}

const DARK_PALETTES: Record<Style, Palette> = {
  solid: { frame: 0.1, surface: 0.14, surface2: 0.19, line: 0.27, satK: 0.3, satMax: 0.28 },
  glass: { frame: 0.08, surface: 0.12, surface2: 0.17, line: 0.3, satK: 0.3, satMax: 0.28 },
  material: { frame: 0.11, surface: 0.17, surface2: 0.23, line: 0.3, satK: 0.3, satMax: 0.28 },
  terminal: { frame: 0.05, surface: 0.08, surface2: 0.12, line: 0.22, satK: 0.5, satMax: 0.35 },
};
const LIGHT_PALETTES: Record<Exclude<Style, "terminal">, Palette> = {
  solid: { frame: 0.96, surface: 0.995, surface2: 0.93, line: 0.85, satK: 0.3, satMax: 0.28 },
  glass: { frame: 0.97, surface: 0.99, surface2: 0.94, line: 0.8, satK: 0.3, satMax: 0.28 },
  material: { frame: 0.94, surface: 0.985, surface2: 0.91, line: 0.82, satK: 0.35, satMax: 0.3 },
};

/** Terminal is dark-only: whatever the preference, it resolves to dark. */
export function effectiveMode(style: Style, mode: ModePref, systemIsDark: boolean = systemDark()): Mode {
  if (style === "terminal") return "dark";
  if (mode === "auto") return systemIsDark ? "dark" : "light";
  return mode;
}

/** Derives the full token set from one seed colour. Terminal is dark-only; the other styles have light variants. */
export function derive(seed: string, style: Style, mode: Mode = "dark"): Vars {
  const base = hexToHsl(isHex(seed) ? seed : FALLBACK_SEED);
  const light = style !== "terminal" && mode === "light";
  const p = light ? LIGHT_PALETTES[style as Exclude<Style, "terminal">] : DARK_PALETTES[style];
  const sat = Math.min(base.s * p.satK, p.satMax);
  const h = base.h;

  const frame = hslToHex(h, sat, p.frame);
  const surface = hslToHex(h, sat, p.surface);
  const surface2 = hslToHex(h, sat, p.surface2);
  const line = hslToHex(h, sat, p.line);

  const worst = WORST_BACKDROPS[light ? "light" : "dark"];
  const backs = [frame, surface, surface2];
  for (const layer of [frame, surface, surface2]) backs.push(over(layer, GLASS_ALPHA, worst));
  const dir = light ? -1 : 1;

  const text = ensure(h, Math.min(base.s, 0.2), light ? 0.1 : 0.94, backs, 7, dir);
  const muted = ensure(h, Math.min(base.s, 0.15), light ? 0.36 : 0.72, backs, 4.6, dir);
  const accent = light
    ? ensure(h, base.s, clamp(base.l, 0.28, 0.42), backs, 4.7, -1)
    : ensure(h, base.s, clamp(base.l, 0.55, 0.75), backs, 4.6, 1);
  const darkInk = hslToHex(h, 0.3, 0.08);
  const ink = contrastRatio(darkInk, accent) >= contrastRatio("#ffffff", accent) ? darkInk : "#ffffff";

  const chip = light
    ? hslToHex(h, Math.min(base.s, 0.5), 0.9)
    : hslToHex(h, Math.min(base.s * 0.5, 0.4), p.surface2 + 0.06);
  const chipForeground = ensure(h, Math.min(base.s, 0.3), light ? 0.15 : 0.92, [chip], 7, dir);

  const due = (hue: number, sOk: number) =>
    light ? ensure(hue, sOk, 0.34, backs, 4.6, -1) : ensure(hue, sOk, 0.7, backs, 4.6, 1);

  return {
    "--background": frame,
    "--card": surface,
    "--card-foreground": text,
    "--foreground": text,
    "--muted-foreground": muted,
    "--done-foreground": muted,
    "--primary": accent,
    "--primary-foreground": ink,
    "--border": line,
    "--secondary": surface2,
    "--secondary-foreground": text,
    "--muted": surface2,
    "--ring": accent,
    "--chip": chip,
    "--chip-foreground": chipForeground,
    "--due-over": due(0, 0.8),
    "--due-today": due(38, 0.9),
    "--due-soon": due(200, 0.75),
    "--scheme": light ? "light" : "dark",
  };
}

/** Picks the dominant vivid colour of an RGBA pixel buffer; falls back to the average for greyscale images. */
export function extractSeed(rgba: ArrayLike<number>): string {
  const buckets = Array.from({ length: 12 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  let n = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    n++;
    sr += r;
    sg += g;
    sb += b;
    const { h, s, l } = rgbToHsl(r, g, b);
    const weight = s * (1 - Math.abs(2 * l - 1)) ** 2;
    if (weight < 0.02) continue;
    const bucket = buckets[Math.floor(h / 30) % 12];
    bucket.weight += weight;
    bucket.r += r * weight;
    bucket.g += g * weight;
    bucket.b += b * weight;
  }
  if (n === 0) return FALLBACK_SEED;
  const best = buckets.reduce((a, b) => (b.weight > a.weight ? b : a));
  if (best.weight < 0.5) return rgbToHex(sr / n, sg / n, sb / n);
  return rgbToHex(best.r / best.weight, best.g / best.weight, best.b / best.weight);
}

export function wallpaperUrl(customVersion: number | null): string {
  return `/api/appearance/wallpaper?v=${customVersion ?? 0}`;
}

export function resolveSeed(a: Pick<Appearance, "wallpaper" | "seed">): string {
  if (a.wallpaper !== "custom") return PRESET_SEEDS[a.wallpaper] ?? FALLBACK_SEED;
  return isHex(a.seed) ? a.seed : FALLBACK_SEED;
}

function systemDark(): boolean {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export interface ApplyInput {
  style: Style;
  wallpaper: Wallpaper;
  blur: boolean;
  seed: string | null;
  customVersion?: number | null;
  mode?: ModePref;
  theme?: string | null;
}

/** Applies the appearance to the document and returns the derived vars for caching. */
export function applyAppearance(input: ApplyInput): Vars {
  const root = document.documentElement;
  const mode = effectiveMode(input.style, input.mode ?? "auto");
  const dark = mode === "dark";
  root.classList.toggle("dark", dark);
  root.style.colorScheme = mode;
  root.dataset.style = input.style;
  if (input.blur) delete root.dataset.noblur;
  else root.dataset.noblur = "";
  for (const name of [...PRESETS, "custom"]) root.classList.remove(`wp-${name}`);
  root.classList.remove("wp-forest");
  root.classList.add(`wp-${input.wallpaper}`);
  if (input.wallpaper === "custom") {
    root.style.setProperty("--wallpaper-url", `url("${wallpaperUrl(input.customVersion ?? null)}")`);
  } else {
    root.style.removeProperty("--wallpaper-url");
  }
  const vars = derive(resolveSeed(input), input.style, mode);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  return vars;
}

export function readCache(): AppearanceCache | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Partial<AppearanceCache> | null;
    if (!c || !STYLES.includes(c.style as Style)) return null;
    const wallpaper = normalizeWallpaper(c.wallpaper);
    if (!wallpaper) return null;
    return {
      style: c.style as Style,
      wallpaper,
      blur: c.blur !== false,
      seed: isHex(c.seed) ? c.seed : null,
      customVersion: typeof c.customVersion === "number" ? c.customVersion : null,
      mode: MODES.includes(c.mode as ModePref) ? (c.mode as ModePref) : "auto",
      theme: typeof c.theme === "string" ? c.theme : null,
      vars: c.vars && typeof c.vars === "object" ? c.vars : {},
    };
  } catch {
    return null;
  }
}

export function writeCache(a: Appearance, vars: Vars): void {
  try {
    const cache: AppearanceCache = { ...a, vars };
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Blocked storage: the appearance still applies for this session.
  }
}

export function validateImage(file: Pick<File, "type" | "size">): void {
  if (!ACCEPTED_TYPES.includes(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("That image is larger than 5 MB.");
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not process that image."))),
      "image/webp",
      0.85,
    );
  });
}

/** Validates, downsizes to <=1920px on the long edge and re-encodes as WebP; the seed comes from a 48x48 downscale. */
export async function resizeToWebP(file: File): Promise<{ blob: Blob; seed: string }> {
  validateImage(file);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Could not read that image.");
  }
  try {
    const scale = Math.min(1, MAX_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not process that image.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas);

    const small = document.createElement("canvas");
    small.width = 48;
    small.height = 48;
    const sctx = small.getContext("2d");
    if (!sctx) throw new Error("Could not process that image.");
    sctx.drawImage(bitmap, 0, 0, 48, 48);
    const seed = extractSeed(sctx.getImageData(0, 0, 48, 48).data);
    return { blob, seed };
  } finally {
    bitmap.close();
  }
}
