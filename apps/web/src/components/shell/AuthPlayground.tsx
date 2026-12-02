import { Flag, PlayCircle } from "lucide-react";
import { useState } from "react";
import { MODES, STYLES, type Appearance, type ModePref, type Style } from "@/lib/appearance";
import { WALLPAPERS } from "@/lib/wallpapers";
import type { LookPatch } from "./ThemeShowcase";

const STYLE_LABELS: Record<Style, string> = { solid: "Solid", glass: "Glass", material: "Material", terminal: "Terminal" };
const MODE_LABELS: Record<ModePref, string> = { dark: "Dark", light: "Light", auto: "Auto" };

const DEMO_TODOS = [
  { title: "Pick a wallpaper you like", prio: "urgent" },
  { title: "Try Light and Dark", prio: "high" },
  { title: "Tick this one off", prio: "medium" },
] as const;

export interface AuthPlaygroundProps {
  look: Appearance;
  /** The visitor picked something, so the theme tour is stopped and can be resumed. */
  paused: boolean;
  onPick: (patch: LookPatch) => void;
  onResume: () => void;
}

/** "Make it yours" beside the sign-in card (Main.dc.html 930-939): try a wallpaper, mode and style before signing in. */
export function AuthPlayground({ look, paused, onPick, onResume }: AuthPlaygroundProps) {
  const [done, setDone] = useState<Record<number, boolean>>({ 2: true });
  return (
    <aside className="pg-play" aria-label="Try the look" data-testid="auth-playground">
      <div>
        <h2 className="h pg-title">Make it yours</h2>
        <p className="pg-sub">Try a look now. It stays when you sign in.</p>
      </div>
      <div role="radiogroup" aria-label="Wallpaper" className="pg-walls">
        {WALLPAPERS.map((w) => (
          <button
            key={w.key}
            type="button"
            role="radio"
            className={`pg-wall${look.wallpaper === w.key ? " on" : ""}`}
            aria-checked={look.wallpaper === w.key}
            aria-label={w.label}
            style={{ backgroundColor: w.seed, backgroundImage: `url(${w.thumb})` }}
            onClick={() => onPick({ wallpaper: w.key })}
          />
        ))}
      </div>
      <div role="radiogroup" aria-label="Mode" className="pg-seg">
        {MODES.map((m) => (
          <button key={m} type="button" role="radio" className={`radio${look.mode === m ? " on" : ""}`} aria-checked={look.mode === m} onClick={() => onPick({ mode: m })}>
            {MODE_LABELS[m]}
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Style" className="pg-seg">
        {STYLES.map((s) => (
          <button key={s} type="button" role="radio" className={`radio${look.style === s ? " on" : ""}`} aria-checked={look.style === s} onClick={() => onPick({ style: s })}>
            {STYLE_LABELS[s]}
          </button>
        ))}
      </div>
      <ul className="pg-demo" aria-label="Preview">
        {DEMO_TODOS.map((t, i) => (
          <li key={t.title} className={`item${done[i] ? " done" : ""}`}>
            <div className="rowx">
              <input
                type="checkbox"
                className="ck"
                checked={!!done[i]}
                aria-label={`Mark ${t.title}`}
                onChange={() => setDone((d) => ({ ...d, [i]: !d[i] }))}
              />
              <span className={`flag p-${t.prio}`} aria-hidden="true">
                <Flag size={16} fill="currentColor" aria-hidden="true" focusable="false" />
              </span>
              <span className={`tt${done[i] ? " done" : ""}`}>{t.title}</span>
            </div>
          </li>
        ))}
      </ul>
      {paused && (
        <button type="button" className="link pg-resume" onClick={onResume}>
          <PlayCircle size={16} aria-hidden="true" focusable="false" />
          Go back to the theme tour
        </button>
      )}
    </aside>
  );
}
