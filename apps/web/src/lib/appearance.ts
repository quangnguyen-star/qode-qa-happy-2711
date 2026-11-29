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

/** Scrim over the wallpaper inside the screen: dark mode is rgba(0,0,0,.12), light mode is rgba(255,255,255,.08). */
export const SCRIM_DARK = 0.12;
export const SCRIM_LIGHT = 0.08;
/** Opacity of a Glass content box over the blurred wallpaper; appearance.css paints the same 72% with color-mix. */
export const GLASS_CARD_ALPHA = 0.72;
/** A seed under this saturation is read as grey: its hue says nothing, so every tone is nearly neutral. */
export const GREY_SATURATION = 0.12;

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
  dark: rgbToHex(255 * (1 - SCRIM_DARK), 255 * (1 - SCRIM_DARK), 255 * (1 - SCRIM_DARK)),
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

/**
 * The opaque surface the unmigrated pages still read as `--muted` and `--secondary`, the chip derived from it, and the
 * design's opaque border: lightness `border` at the saturation `min(seed saturation * satK, satMax)`.
 */
interface Palette {
  surface2: number;
  border: number;
  satK: number;
  satMax: number;
}

const DARK_PALETTES: Record<Style, Palette> = {
  solid: { surface2: 0.19, border: 0.27, satK: 0.3, satMax: 0.28 },
  glass: { surface2: 0.17, border: 0.3, satK: 0.3, satMax: 0.28 },
  material: { surface2: 0.23, border: 0.3, satK: 0.3, satMax: 0.28 },
  terminal: { surface2: 0.12, border: 0.22, satK: 0.5, satMax: 0.35 },
};
const LIGHT_PALETTES: Record<Exclude<Style, "terminal">, Palette> = {
  solid: { surface2: 0.93, border: 0.85, satK: 0.3, satMax: 0.28 },
  glass: { surface2: 0.94, border: 0.8, satK: 0.3, satMax: 0.28 },
  material: { surface2: 0.91, border: 0.82, satK: 0.35, satMax: 0.3 },
};

/** Terminal is dark-only: whatever the preference, it resolves to dark. */
export function effectiveMode(style: Style, mode: ModePref, systemIsDark: boolean = systemDark()): Mode {
  if (style === "terminal") return "dark";
  if (mode === "auto") return systemIsDark ? "dark" : "light";
  return mode;
}

/** A design colour as the reference writes it: whole degrees and whole percents, so what is checked is what renders. */
interface Tone {
  h: number;
  s: number;
  l: number;
  a: number;
}

function tone(h: number, s: number, l: number, a = 1): Tone {
  return { h: Math.round(h), s: Math.round(s * 100) / 100, l: Math.round(l * 100) / 100, a };
}

function toneCss(t: Tone): string {
  const body = `${t.h} ${Math.round(t.s * 100)}% ${Math.round(t.l * 100)}%`;
  return t.a === 1 ? `hsl(${body})` : `hsl(${body} / ${t.a})`;
}

function toneHex(t: Tone): string {
  return hslToHex(t.h, t.s, t.l);
}

/** The colour a tone leaves when painted over an opaque backdrop. */
function toneOver(t: Tone, bg: string): string {
  return over(toneHex(t), t.a, bg);
}

interface Fit {
  css: string;
  hex: string;
}

/**
 * Keeps the design tone when it already meets `min` against every backdrop; otherwise moves its lightness in `dir`
 * (as `ensure` does) until it does, which turns it into a hex.
 */
function fit(t: Tone, bgs: string[], min: number, dir: 1 | -1): Fit {
  const hex = toneHex(t);
  if (bgs.every((bg) => contrastRatio(hex, bg) >= min)) return { css: toneCss(t), hex };
  const moved = ensure(t.h, t.s, t.l, bgs, min, dir);
  return { css: moved, hex: moved };
}

interface Tones {
  accent: Tone;
  ink: Tone | null;
  text: Tone;
  muted: Tone;
  line: Tone;
  frameSolid: Tone;
  frame: Tone;
  card: Tone;
}

/** The design's colour formulas for one seed hue and saturation `s` (spec section 3). */
function designTones(h: number, s: number, grey: boolean, style: Style, light: boolean): Tones {
  if (light) {
    const frameSolid = tone(h, s * 0.25, 0.95);
    const shared = {
      accent: tone(h, grey ? 0.15 : clamp(s, 0.45, 0.8), 0.38),
      ink: null,
      text: tone(h, 0.25, 0.13),
      muted: tone(h, 0.12, 0.38),
      line: tone(h, 0.3, 0.2, 0.1),
      frameSolid,
    };
    if (style === "material") return { ...shared, frame: tone(h, s * 0.5, 0.93), card: tone(h, s * 0.6, 0.86) };
    return { ...shared, frame: frameSolid, card: tone(h, s * 0.3, 0.9) };
  }
  const frameSolid = tone(h, s * 0.3, 0.085);
  const shared = {
    accent: tone(h, grey ? 0.14 : clamp(s * 1.05, 0.45, 0.85), 0.76),
    ink: tone(h, 0.45, 0.11),
    text: tone(h, 0.18, 0.93),
    muted: tone(h, 0.12, 0.7),
    line: tone(h, 0.3, 0.9, 0.09),
    frameSolid,
  };
  if (style === "material") return { ...shared, frame: tone(h, s * 0.5, 0.1), card: tone(h, s * 0.6, 0.16) };
  if (style === "terminal") return { ...shared, frame: tone(h, s * 0.4, 0.04), card: tone(h, 0.4, 0.6, 0.04) };
  return { ...shared, frame: frameSolid, card: tone(h, s * 0.28, 0.135) };
}

/**
 * Derives the full token set from one seed colour. Terminal is dark-only; the other styles have light variants.
 *
 * The shell tokens (`--accent --ink --text --line --frame --frame-solid --card`) follow the design formulas. The frame
 * is opaque in every style and so is the Glass card: Glass translucency comes from appearance.css, which paints the
 * content boxes at `GLASS_CARD_ALPHA` over a blur, so the contrast floors are checked against that blend too.
 * `--border` is the design's opaque border colour; `--line` stays the translucent hairline.
 * The tokens the pages already read keep their names: `--primary` and `--ring` take the accent, `--foreground` the
 * text, `--muted-foreground` the design's muted text, and `--muted`, `--secondary` and `--chip` stay opaque surfaces.
 * The status colours follow the look: `--destructive` is `--due-over`, `--warning` is `--due-today`, and `--info`,
 * `--success` and `--due-soon` are the accent.
 */
export function derive(seed: string, style: Style, mode: Mode = "dark"): Vars {
  const base = hexToHsl(isHex(seed) ? seed : FALLBACK_SEED);
  const light = style !== "terminal" && mode === "light";
  const p = light ? LIGHT_PALETTES[style as Exclude<Style, "terminal">] : DARK_PALETTES[style];
  const grey = base.s < GREY_SATURATION;
  const s = grey ? 0.06 : clamp(base.s, 0.35, 0.85);
  const h = base.h;
  const design = designTones(h, s, grey, style, light);

  const sat = Math.min(base.s * p.satK, p.satMax);
  const surface2 = hslToHex(h, sat, p.surface2);
  const border = hslToHex(h, sat, p.border);

  const worst = WORST_BACKDROPS[light ? "light" : "dark"];
  const frameSolid = toneHex(design.frameSolid);
  const frames = [frameSolid, toneOver(design.frame, worst)];
  const glassBlend = style === "glass" ? [over(toneHex(design.card), GLASS_CARD_ALPHA, worst)] : [];
  const backs = [...frames, ...frames.map((f) => toneOver(design.card, f)), ...glassBlend, surface2];
  const dir = light ? -1 : 1;

  const text = fit(design.text, backs, 7, dir);
  const muted = fit(design.muted, backs, 4.6, dir);
  const accent = fit(design.accent, backs, light ? 4.7 : 4.6, dir);
  const designInk = design.ink ? { css: toneCss(design.ink), hex: toneHex(design.ink) } : { css: "#ffffff", hex: "#ffffff" };
  const darkInk = hslToHex(h, 0.3, 0.08);
  let ink = designInk.css;
  if (contrastRatio(designInk.hex, accent.hex) < 4.5) {
    ink = contrastRatio(darkInk, accent.hex) >= contrastRatio("#ffffff", accent.hex) ? darkInk : "#ffffff";
  }

  const chip = light
    ? hslToHex(h, Math.min(base.s, 0.5), 0.9)
    : hslToHex(h, Math.min(base.s * 0.5, 0.4), p.surface2 + 0.06);
  const chipForeground = ensure(h, Math.min(base.s, 0.3), light ? 0.15 : 0.92, [chip], 7, dir);

  const due = (hue: number, sOk: number) =>
    light ? ensure(hue, sOk, 0.34, backs, 4.6, -1) : ensure(hue, sOk, 0.7, backs, 4.6, 1);
  const dueOver = due(0, 0.8);
  const dueToday = due(38, 0.9);

  return {
    "--background": toneCss(design.frameSolid),
    "--card": toneCss(design.card),
    "--card-foreground": text.css,
    "--foreground": text.css,
    "--muted-foreground": muted.css,
    "--done-foreground": muted.css,
    "--primary": accent.css,
    "--primary-foreground": ink,
    "--border": border,
    "--secondary": surface2,
    "--secondary-foreground": text.css,
    "--muted": surface2,
    "--ring": accent.css,
    "--chip": chip,
    "--chip-foreground": chipForeground,
    "--due-over": dueOver,
    "--due-today": dueToday,
    "--due-soon": accent.css,
    "--destructive": dueOver,
    "--warning": dueToday,
    "--info": accent.css,
    "--success": accent.css,
    "--accent": accent.css,
    "--ink": ink,
    "--text": text.css,
    "--line": toneCss(design.line),
    "--frame": toneCss(design.frame),
    "--frame-solid": toneCss(design.frameSolid),
    "--c-over": dueOver,
    "--c-today": dueToday,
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

/** The vars a cache written by the current engine carries and one written before the shell redesign lacks. */
export const SHELL_VARS = [
  "--accent",
  "--ink",
  "--text",
  "--line",
  "--frame",
  "--frame-solid",
  "--c-over",
  "--c-today",
  "--destructive",
  "--warning",
  "--info",
  "--success",
];

/**
 * Re-derives a cache written before the shell or status tokens existed. The server sync only re-applies a look that
 * changed, so without this an unchanged look would keep painting from the old vars (a transparent `--border`, a
 * see-through Glass card) until the user picked another one.
 */
export function upgradeCache(): void {
  const c = readCache();
  if (!c || SHELL_VARS.every((name) => typeof c.vars[name] === "string")) return;
  const look: Appearance = {
    style: c.style,
    wallpaper: c.wallpaper,
    blur: c.blur,
    seed: c.seed,
    customVersion: c.customVersion,
    mode: c.mode,
    theme: c.theme,
  };
  writeCache(look, applyAppearance(look));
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
