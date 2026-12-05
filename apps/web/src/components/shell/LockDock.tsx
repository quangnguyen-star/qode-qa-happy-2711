import { Moon, Pause, Play, Sun, SunMoon, type LucideIcon } from "lucide-react";
import { MODES, STYLES, type Appearance, type ModePref, type Style } from "@/lib/appearance";
import { WALLPAPERS, type ThemeEntry } from "@/lib/wallpapers";
import type { LookPatch } from "./ThemeShowcase";

const STYLE_LABELS: Record<Style, string> = { solid: "Solid", glass: "Glass", material: "Material", terminal: "Terminal" };
const MODE_LABELS: Record<ModePref, string> = { dark: "Dark", light: "Light", auto: "Auto" };
const MODE_ICONS: Record<ModePref, LucideIcon> = { dark: Moon, light: Sun, auto: SunMoon };

export interface LockDockProps {
  look: Appearance;
  /** The theme the tour shows now, or null when it is stopped. While it runs, the dock marks its wallpaper and mode. */
  touring: ThemeEntry | null;
  canTour: boolean;
  onPick: (patch: LookPatch) => void;
  onStop: () => void;
  onResume: () => void;
}

/**
 * The lock screen's dock (Main.dc.html .lk-dock, markup 1004-1012): wallpaper, mode and style before signing in, and the
 * theme tour's play/pause. A pick stops the tour and is kept on this device (ThemeShowcase).
 */
export function LockDock({ look, touring, canTour, onPick, onStop, onResume }: LockDockProps) {
  const wallpaper = touring ? touring.wall : look.wallpaper;
  const mode = touring ? touring.mode : look.mode;
  return (
    <div className="lk-dock" role="toolbar" aria-label="Appearance" data-testid="lock-dock">
      <div className="lk-walls" role="radiogroup" aria-label="Wallpaper">
        {WALLPAPERS.map((w) => (
          <button
            key={w.key}
            type="button"
            role="radio"
            className={`lk-w${wallpaper === w.key ? " on" : ""}`}
            aria-checked={wallpaper === w.key}
            aria-label={w.label}
            title={w.label}
            style={{ backgroundColor: w.seed, backgroundImage: `url(${w.thumb})` }}
            onClick={() => onPick({ wallpaper: w.key })}
          />
        ))}
      </div>
      <i className="lk-sep" aria-hidden="true" />
      <div className="lk-grp" role="radiogroup" aria-label="Mode">
        {MODES.map((m) => {
          const Icon = MODE_ICONS[m];
          return (
            <button
              key={m}
              type="button"
              role="radio"
              className={`lk-ic${mode === m ? " on" : ""}`}
              aria-checked={mode === m}
              aria-label={MODE_LABELS[m]}
              title={MODE_LABELS[m]}
              onClick={() => onPick({ mode: m })}
            >
              <Icon size={18} aria-hidden="true" focusable="false" />
            </button>
          );
        })}
      </div>
      <i className="lk-sep lk-hide-sm" aria-hidden="true" />
      <div className="lk-grp lk-hide-sm" role="radiogroup" aria-label="Style">
        {STYLES.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            className={`lk-st${look.style === s ? " on" : ""}`}
            aria-checked={look.style === s}
            onClick={() => onPick({ style: s })}
          >
            {STYLE_LABELS[s]}
          </button>
        ))}
      </div>
      {canTour && (
        <>
          <i className="lk-sep" aria-hidden="true" />
          <button
            type="button"
            className="lk-ic"
            aria-label={touring ? "Stop the theme tour" : "Play the theme tour"}
            title={touring ? "Stop the theme tour" : "Play the theme tour"}
            onClick={touring ? onStop : onResume}
          >
            {touring ? <Pause size={18} aria-hidden="true" focusable="false" /> : <Play size={18} aria-hidden="true" focusable="false" />}
          </button>
        </>
      )}
    </div>
  );
}
