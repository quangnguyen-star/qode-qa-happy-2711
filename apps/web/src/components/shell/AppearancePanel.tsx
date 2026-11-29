import { Plus } from "lucide-react";
import { useRef } from "react";
import { useAppearance, type SaveState } from "@/hooks/useAppearance";
import { ACCEPTED_TYPES, MODES, PRESETS, resolveSeed, STYLES, type ModePref, type Style } from "@/lib/appearance";
import { THEMES, WALLPAPERS } from "@/lib/wallpapers";

const STYLE_LABELS: Record<Style, string> = {
  solid: "Solid",
  glass: "Glass",
  material: "Material",
  terminal: "Terminal",
};

const MODE_LABELS: Record<ModePref, string> = { dark: "Dark", light: "Light", auto: "Auto" };

/** Idle shows nothing: only a change that was made, or its outcome, is worth the header's room. */
const SAVE_LABELS: Record<SaveState, string> = { idle: "", saving: "Saving…", saved: "Saved", error: "Not saved" };

const UPLOAD_HINT = "Upload your own image (JPG, PNG or WebP, up to 5 MB)";

const seedOf = (key: string) => WALLPAPERS.find((w) => w.key === key)?.seed;
const thumbOf = (key: string) => WALLPAPERS.find((w) => w.key === key)?.thumb;
/** "Autumn Glass" and "Blush (light)" read as "Autumn" and "Blush" on the tile; the full name stays its accessible name. */
const shortName = (name: string) => name.split(/[ (]/)[0];

const PRESET_LABELS = Object.fromEntries(WALLPAPERS.map((w) => [w.key, w.label])) as Record<(typeof PRESETS)[number], string>;

export function AppearancePanel() {
  const { appearance, saveState, setStyle, setWallpaper, setMode, setTheme, upload, reset } = useAppearance();
  const fileInput = useRef<HTMLInputElement>(null);
  const seed = resolveSeed(appearance);
  const active = WALLPAPERS.find((w) => w.key === appearance.wallpaper);
  const terminalHidesLight = appearance.style === "terminal" && appearance.mode === "light";

  return (
    <section className="side-card" role="group" aria-label="Appearance" data-testid="appearance-panel">
      <div className="side-head">
        <h2 className="side-h">Appearance</h2>
        <span className="side-status" role="status" data-testid="appearance-save-state">
          {SAVE_LABELS[saveState]}
        </span>
      </div>

      <p className="side-lbl">Themes</p>
      <div className="side-themes">
        {THEMES.map((t) => (
          <button
            key={t.key}
            type="button"
            className="side-theme"
            aria-pressed={appearance.theme === t.key}
            aria-label={t.name}
            data-testid={`appearance-theme-${t.key}`}
            onClick={() => setTheme(t.key)}
          >
            <img src={thumbOf(t.wall)} alt="" loading="lazy" />
            <span>{shortName(t.name)}</span>
          </button>
        ))}
      </div>

      <p className="side-lbl" id="appearance-mode-label">
        Mode
      </p>
      <div role="radiogroup" aria-labelledby="appearance-mode-label" className="side-seg">
        {MODES.map((m) => {
          const blocked = m === "light" && appearance.style === "terminal";
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={appearance.mode === m}
              disabled={blocked}
              title={blocked ? "Terminal is dark-only" : undefined}
              data-testid={`appearance-mode-${m}`}
              onClick={() => setMode(m)}
            >
              {MODE_LABELS[m]}
            </button>
          );
        })}
      </div>
      {terminalHidesLight && (
        <p className="side-note-line">Terminal is dark-only. Your Light choice comes back when you pick another style.</p>
      )}

      <p className="side-lbl" id="appearance-style-label">
        Style
      </p>
      <div role="radiogroup" aria-labelledby="appearance-style-label" className="side-seg">
        {STYLES.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={appearance.style === s}
            data-testid={`appearance-style-${s}`}
            onClick={() => setStyle(s)}
          >
            {STYLE_LABELS[s]}
          </button>
        ))}
      </div>

      <p className="side-lbl" id="appearance-wallpaper-label">
        Wallpaper
      </p>
      <div role="radiogroup" aria-labelledby="appearance-wallpaper-label" className="side-walls">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            className="side-swatch"
            aria-checked={appearance.wallpaper === p}
            aria-label={PRESET_LABELS[p]}
            data-testid={`appearance-wallpaper-${p}`}
            style={{ backgroundColor: seedOf(p), backgroundImage: `url(${thumbOf(p)})` }}
            onClick={() => setWallpaper(p)}
          />
        ))}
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
        <button
          type="button"
          className="side-swatch side-swatch-add"
          aria-label="Upload wallpaper"
          title={UPLOAD_HINT}
          data-current={appearance.wallpaper === "custom"}
          data-testid="appearance-upload"
          onClick={() => fileInput.current?.click()}
        >
          <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>

      <div className="side-seed" data-testid="appearance-seed">
        <span aria-hidden="true" className="side-seed-dot" style={{ backgroundColor: seed }} />
        <span className="side-seed-name">Seed</span>
        <code className="side-seed-hex" data-testid="appearance-seed-hex">
          {seed}
        </code>
        <button type="button" className="side-text-btn side-seed-reset" data-testid="appearance-reset" onClick={reset}>
          Reset to Dusk
        </button>
      </div>

      <p className="side-credit" data-testid="appearance-credit">
        {active ? (
          <>
            Photo:{" "}
            <a href={active.page} target="_blank" rel="noopener noreferrer">
              {active.label}
            </a>{" "}
            by {active.by} on Unsplash
          </>
        ) : (
          "Your image"
        )}
      </p>
      <details className="side-credits" data-testid="appearance-credits">
        <summary>Photo credits</summary>
        <ul aria-label="Photo credits">
          {WALLPAPERS.map((w) => (
            <li key={w.key}>
              {w.label}:{" "}
              <a href={w.page} target="_blank" rel="noopener noreferrer" data-testid={`appearance-credit-${w.key}`}>
                {w.by}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
