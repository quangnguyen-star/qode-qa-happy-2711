import { useRef } from "react";
import { APPEARANCE_HEADING_ID, useDrawerClose } from "@/components/shell/Drawer";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Radio, RadioGroup } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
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

const UPLOAD_HINT = "JPG, PNG or WebP, up to 5 MB.";

const BLUR_HINT_GLASS = "Frosts cards over the wallpaper";
const BLUR_HINT_OTHER = "Only applies to the Glass style";

const seedOf = (key: string) => WALLPAPERS.find((w) => w.key === key)?.seed;
const thumbOf = (key: string) => WALLPAPERS.find((w) => w.key === key)?.thumb;

const PRESET_LABELS = Object.fromEntries(WALLPAPERS.map((w) => [w.key, w.label])) as Record<(typeof PRESETS)[number], string>;

export function AppearancePanel() {
  const { appearance, saveState, setStyle, setWallpaper, setMode, setTheme, setBlur, upload, reset } = useAppearance();
  const closeDrawer = useDrawerClose();
  const fileInput = useRef<HTMLInputElement>(null);
  const seed = resolveSeed(appearance);
  const active = WALLPAPERS.find((w) => w.key === appearance.wallpaper);
  const glass = appearance.style === "glass";

  return (
    <section className="dsec side-appearance" role="group" aria-labelledby={APPEARANCE_HEADING_ID} data-testid="appearance-panel">
      <div className="side-head">
        <h2 id={APPEARANCE_HEADING_ID} className="h side-h" tabIndex={-1}>
          Appearance
        </h2>
        <div className="side-head-actions">
          <span className="side-status" role="status" data-testid="appearance-save-state">
            {SAVE_LABELS[saveState]}
          </span>
          {closeDrawer && (
            <Button variant="ghost" size="icon" aria-label="Close appearance" title="Close" onClick={closeDrawer}>
              <Icon name="close" size={18} />
            </Button>
          )}
        </div>
      </div>

      <section className="side-sec">
        <h3 className="h">Themes</h3>
        <div className="side-themes">
          {THEMES.map((t) => (
            <button key={t.key} type="button" className="side-theme" aria-pressed={appearance.theme === t.key} data-testid={`appearance-theme-${t.key}`} onClick={() => setTheme(t.key)}>
              <img src={thumbOf(t.wall)} alt="" loading="lazy" />
              {t.name}
            </button>
          ))}
        </div>
      </section>

      <section className="side-sec">
        <h3 className="h">Mode</h3>
        <RadioGroup label="Mode" columns={3}>
          {MODES.map((m) => {
            const blocked = m === "light" && appearance.style === "terminal";
            return (
              <Radio key={m} on={appearance.mode === m} disabled={blocked} title={blocked ? "Terminal is dark-only" : undefined} data-testid={`appearance-mode-${m}`} onClick={() => setMode(m)}>
                {MODE_LABELS[m]}
              </Radio>
            );
          })}
        </RadioGroup>
      </section>

      <section className="side-sec">
        <h3 className="h">Style</h3>
        <RadioGroup label="Style" columns={4}>
          {STYLES.map((s) => (
            <Radio key={s} on={appearance.style === s} data-testid={`appearance-style-${s}`} onClick={() => setStyle(s)}>
              {STYLE_LABELS[s]}
            </Radio>
          ))}
        </RadioGroup>
      </section>

      <section className="side-sec">
        <h3 className="h">Wallpaper</h3>
        <RadioGroup label="Wallpaper" columns={4} style={{ gap: "8px" }}>
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              className="side-wall"
              aria-checked={appearance.wallpaper === p}
              aria-label={PRESET_LABELS[p]}
              data-testid={`appearance-wallpaper-${p}`}
              style={{ backgroundColor: seedOf(p), backgroundImage: `url(${thumbOf(p)})` }}
              onClick={() => setWallpaper(p)}
            />
          ))}
        </RadioGroup>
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
        <Button variant="outline" size="sm" selected={appearance.wallpaper === "custom"} data-testid="appearance-upload" onClick={() => fileInput.current?.click()}>
          <Icon name="upload" size={14} />
          Upload wallpaper
        </Button>
        <p className="side-small">{UPLOAD_HINT}</p>
        <p className="side-small" data-testid="appearance-credit">
          {active ? (
            <>
              Photo by{" "}
              <a href={active.page} target="_blank" rel="noopener noreferrer">
                {active.by}
              </a>{" "}
              on Unsplash
            </>
          ) : (
            "Your image"
          )}
        </p>
        <details className="side-small side-credits" data-testid="appearance-credits">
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

      <div className="side-row" data-testid="appearance-seed">
        <span className="side-row-label">Accent colour</span>
        <span className="side-seed">
          <span aria-hidden="true" className="side-seed-dot" style={{ backgroundColor: seed }} />
          <code data-testid="appearance-seed-hex">{seed}</code>
        </span>
      </div>

      <div className="side-row">
        <span className="side-row-text">
          <label htmlFor="appearance-blur" className="side-row-label">
            Glass blur
          </label>
          <span id="appearance-blur-hint" className="side-small">
            {glass ? BLUR_HINT_GLASS : BLUR_HINT_OTHER}
          </span>
        </span>
        <Switch id="appearance-blur" data-testid="toggle-blur" aria-describedby="appearance-blur-hint" checked={appearance.blur} disabled={!glass} onChange={(e) => setBlur(e.target.checked)} />
      </div>

      <Button variant="outline" size="sm" data-testid="appearance-reset" onClick={reset}>
        Reset to Dusk
      </Button>
    </section>
  );
}
