export type WallpaperKey = "larch" | "dusk" | "blush" | "mist" | "nebula" | "dunes" | "neon" | "alpine";
export type ThemeStyle = "solid" | "glass" | "material" | "terminal";

export interface WallpaperEntry {
  key: WallpaperKey;
  label: string;
  seed: string;
  by: string;
  page: string;
  full: string;
  thumb: string;
}

export interface ThemeEntry {
  key: string;
  name: string;
  wall: WallpaperKey;
  style: ThemeStyle;
  mode: "dark" | "light";
  isDefault?: boolean;
}

function wallpaper(key: WallpaperKey, label: string, seed: string, by: string, page: string): WallpaperEntry {
  return { key, label, seed, by, page, full: `/wallpapers/${key}.webp`, thumb: `/wallpapers/${key}-thumb.webp` };
}

const U = "https://unsplash.com/photos/";

export const WALLPAPERS: WallpaperEntry[] = [
  wallpaper("larch", "Larch valley", "#654e22", "Ruslan Mingazhov", `${U}autumn-valley-with-mountains-and-golden-trees-YeQfJ5YJH48`),
  wallpaper("dusk", "Dusk ridge", "#c37b53", "John-Paul Dörf", `${U}silhouette-of-trees-during-sunset-l1YWhRjub4M`),
  wallpaper("blush", "Blush peaks", "#eeb4a4", "Diego PH", `${U}snowy-mountain-peaks-under-pink-sky-VmRxRz0gD_s`),
  wallpaper("mist", "Misty forest", "#92979a", "Dejan Zakic", `${U}misty-evergreen-forest-with-tall-trees-shrouded-in-fog-rr2EF3J5F2Y`),
  wallpaper("nebula", "Nebula", "#1882b6", "Aldebaran S", `${U}blue-and-black-galaxy-digital-wallpaper-qtRF_RxCAo0`),
  wallpaper("dunes", "Dunes", "#ae7555", "Wolfgang Hasselmann", `${U}rolling-sand-dunes-in-desert-landscape-pVr6wvUneMk`),
  wallpaper("neon", "Neon city", "#066d7c", "Irina Iriser", `${U}high-rise-buildings-at-nighttime-rhRlzHJcv5w`),
  wallpaper("alpine", "Alpine snow", "#7a8ea5", "Tino Rischawy", `${U}a-mountain-range-covered-in-snow-under-a-blue-sky-tf9hUaGGzMQ`),
];

export const THEMES: ThemeEntry[] = [
  { key: "dusk-solid", name: "Dusk", wall: "dusk", style: "solid", mode: "dark", isDefault: true },
  { key: "autumn-glass", name: "Autumn Glass", wall: "larch", style: "glass", mode: "dark" },
  { key: "mist-material", name: "Mist", wall: "mist", style: "material", mode: "dark" },
  { key: "nebula-terminal", name: "Nebula Term", wall: "nebula", style: "terminal", mode: "dark" },
  { key: "neon-glass", name: "Neon Glass", wall: "neon", style: "glass", mode: "dark" },
  { key: "blush-light", name: "Blush (light)", wall: "blush", style: "material", mode: "light" },
  { key: "dunes-light", name: "Dunes (light)", wall: "dunes", style: "solid", mode: "light" },
  { key: "alpine-light", name: "Alpine (light)", wall: "alpine", style: "glass", mode: "light" },
];
