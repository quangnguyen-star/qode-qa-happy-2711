import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useAppearance } from "@/hooks/useAppearance";
import { ACCEPTED_TYPES, MODES, PRESETS, resolveSeed, STYLES, type ModePref, type Style } from "@/lib/appearance";
import { THEMES, WALLPAPERS } from "@/lib/wallpapers";

const STYLE_LABELS: Record<Style, string> = {
  solid: "Solid",
  glass: "Glass",
  material: "Material",
  terminal: "Terminal",
};

const MODE_LABELS: Record<ModePref, string> = { dark: "Dark", light: "Light", auto: "Auto" };

const seedOf = (key: string) => WALLPAPERS.find((w) => w.key === key)?.seed;
const thumbOf = (key: string) => WALLPAPERS.find((w) => w.key === key)?.thumb;

const PRESET_LABELS = Object.fromEntries(WALLPAPERS.map((w) => [w.key, w.label])) as Record<(typeof PRESETS)[number], string>;

export function AppearancePanel() {
  const { appearance, setStyle, setWallpaper, setMode, setTheme, setBlur, upload, reset } = useAppearance();
  const fileInput = useRef<HTMLInputElement>(null);
  const seed = resolveSeed(appearance);
  const active = WALLPAPERS.find((w) => w.key === appearance.wallpaper);

  return (
    <div className="flex flex-col gap-5" data-testid="appearance-panel">
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Themes</h3>
        <div className="grid grid-cols-2 gap-2">
          {THEMES.map((t) => {
            const wall = WALLPAPERS.find((w) => w.key === t.wall);
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={appearance.theme === t.key}
                data-testid={`appearance-theme-${t.key}`}
                className="flex min-h-11 flex-col gap-1 rounded-md border-2 border-border p-1 text-left text-xs aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-ring"
                onClick={() => setTheme(t.key)}
              >
                <img src={wall?.thumb} alt="" className="h-12 w-full rounded object-cover" loading="lazy" />
                <span className="font-medium">{t.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Mode</h3>
        <div role="radiogroup" aria-label="Mode" className="grid grid-cols-3 gap-1">
          {MODES.map((m) => {
            const blocked = m === "light" && appearance.style === "terminal";
            return (
              <Button
                key={m}
                type="button"
                role="radio"
                size="sm"
                variant={appearance.mode === m ? "default" : "outline"}
                aria-checked={appearance.mode === m}
                disabled={blocked}
                title={blocked ? "Terminal is dark-only" : undefined}
                data-testid={`appearance-mode-${m}`}
                onClick={() => setMode(m)}
              >
                {MODE_LABELS[m]}
              </Button>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Style</h3>
        <div role="radiogroup" aria-label="Style" className="grid grid-cols-4 gap-1">
          {STYLES.map((s) => (
            <Button
              key={s}
              type="button"
              role="radio"
              size="sm"
              variant={appearance.style === s ? "default" : "outline"}
              aria-checked={appearance.style === s}
              data-testid={`appearance-style-${s}`}
              onClick={() => setStyle(s)}
            >
              {STYLE_LABELS[s]}
            </Button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Wallpaper</h3>
        <div role="radiogroup" aria-label="Wallpaper" className="grid grid-cols-4 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={appearance.wallpaper === p}
              aria-label={PRESET_LABELS[p]}
              data-testid={`appearance-wallpaper-${p}`}
              className="h-10 overflow-hidden rounded-md border-2 border-border bg-cover bg-center aria-checked:border-primary aria-checked:ring-2 aria-checked:ring-ring"
              style={{ backgroundColor: seedOf(p), backgroundImage: `url(${thumbOf(p)})` }}
              onClick={() => setWallpaper(p)}
            />
          ))}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPTED_TYPES.join(",")}
          className="hidden"
          aria-label="Wallpaper file"
          data-testid="appearance-upload-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="appearance-upload"
          onClick={() => fileInput.current?.click()}
        >
          Upload wallpaper
        </Button>
        <p className="text-xs text-muted-foreground">JPG, PNG or WebP, up to 5 MB.</p>
        {active && (
          <p className="text-xs text-muted-foreground" data-testid="appearance-credit">
            Photo by{" "}
            <a href={active.page} target="_blank" rel="noopener noreferrer" className="underline">
              {active.by}
            </a>{" "}
            on Unsplash
          </p>
        )}
        <details className="text-xs text-muted-foreground" data-testid="appearance-credits">
          <summary className="min-h-11 cursor-pointer py-3">Photo credits</summary>
          <ul aria-label="Photo credits" className="flex flex-col gap-1">
            {WALLPAPERS.map((w) => (
              <li key={w.key}>
                {w.label}:{" "}
                <a href={w.page} target="_blank" rel="noopener noreferrer" className="underline" data-testid={`appearance-credit-${w.key}`}>
                  {w.by}
                </a>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">Accent colour</span>
        <span className="flex items-center gap-2" data-testid="appearance-seed">
          <span
            aria-hidden="true"
            className="size-5 rounded-full border border-border"
            style={{ backgroundColor: seed }}
          />
          <code className="text-xs" data-testid="appearance-seed-hex">
            {seed}
          </code>
        </span>
      </section>

      <section className="flex items-center justify-between gap-2">
        <label htmlFor="appearance-blur" className="text-sm font-medium">
          Blur
        </label>
        <input
          id="appearance-blur"
          type="checkbox"
          role="switch"
          checked={appearance.blur}
          data-testid="appearance-blur"
          onChange={(e) => setBlur(e.target.checked)}
        />
      </section>
    <Button type="button" variant="outline" size="sm" data-testid="appearance-reset" onClick={reset}>
        Reset to Dusk
      </Button>
    </div>
  );
}
