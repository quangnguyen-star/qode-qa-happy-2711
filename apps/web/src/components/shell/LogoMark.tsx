import { useId } from "react";

const BACK = "M17.5 19H28.5a5 5 0 0 1 5 5V29a5 5 0 0 1 -5 5H17.5a5 5 0 0 1 -5 -5V24a5 5 0 0 1 5 -5Z";
const MIDDLE = "M15.5 15H30.5a5.5 5.5 0 0 1 5.5 5.5V25.5a5.5 5.5 0 0 1 -5.5 5.5H15.5a5.5 5.5 0 0 1 -5.5 -5.5V20.5a5.5 5.5 0 0 1 5.5 -5.5Z";
const FRONT = "M13.5 10H29.5a6 6 0 0 1 6 6V24.5a6 6 0 0 1 -6 6H13.5a6 6 0 0 1 -6 -6V16a6 6 0 0 1 6 -6Z";

/** The accent and the ink; --logo-bg / --logo-fg override them, else the theme's primary pair. */
const BG = "var(--logo-bg, var(--primary, #d6a07f))";
const FG = "var(--logo-fg, var(--primary-foreground, #2a1810))";

/**
 * The app's mark: three stacked cards, the front one holding two list rows. Its colours follow the theme. The
 * gradient and filter ids are made unique per instance (useId), so several marks on one page never share an id.
 */
export function LogoMark({ size = 30, testId }: { size?: number; testId?: string }) {
  const uid = useId().replace(/:/g, "");
  const id = (name: string) => `logo-${name}-${uid}`;
  const url = (name: string) => `url(#${id(name)})`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="2.25 2.4 39 39"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-testid={testId}
    >
      <defs>
        <filter id={id("s")} x="-40%" y="-40%" width="180%" height="200%">
          <feDropShadow dx="0" dy="1.8" stdDeviation="1.6" floodColor="#000" floodOpacity=".35" />
        </filter>
        <linearGradient id={id("h")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".28" />
          <stop offset=".45" stopColor="#fff" stopOpacity=".04" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id("k")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".7" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".1" />
          <stop offset="1" stopColor="#fff" stopOpacity=".35" />
        </linearGradient>
        <linearGradient id={id("t")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: `color-mix(in srgb,${BG} 45%,#fff)` }} stopOpacity=".95" />
          <stop offset="1" style={{ stopColor: `color-mix(in srgb,${FG} 30%,${BG})` }} stopOpacity=".85" />
        </linearGradient>
        <linearGradient id={id("u")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".6" />
          <stop offset="1" style={{ stopColor: `color-mix(in srgb,${BG} 70%,#fff)` }} stopOpacity=".45" />
        </linearGradient>
      </defs>
      <path d={BACK} transform="translate(0 1.2)" style={{ fill: `color-mix(in srgb,${FG} 35%,${BG})` }} />
      <path d={BACK} fill={url("u")} stroke="#fff" strokeOpacity=".35" strokeWidth=".6" />
      <path d={MIDDLE} transform="translate(0 1.2)" style={{ fill: `color-mix(in srgb,${FG} 55%,${BG})` }} />
      <path d={MIDDLE} fill={url("t")} stroke="#fff" strokeOpacity=".4" strokeWidth=".6" />
      <g filter={url("s")}>
        <path d={FRONT} transform="translate(0 1.4)" style={{ fill: `color-mix(in srgb,${FG} 70%,#000)` }} />
        <path d={FRONT} style={{ fill: FG }} fillOpacity=".86" />
        <path d={FRONT} fill={url("h")} />
        <path d={FRONT} stroke={url("k")} strokeWidth=".7" />
      </g>
      <circle cx="13.2" cy="16.2" r="2.3" style={{ fill: BG }} />
      <rect x="17.4" y="15" width="13.6" height="2.5" rx="1.25" style={{ fill: BG }} />
      <circle cx="13.2" cy="23.2" r="2.3" style={{ fill: BG }} opacity=".55" />
      <rect x="17.4" y="22" width="9.2" height="2.5" rx="1.25" style={{ fill: BG }} opacity=".55" />
    </svg>
  );
}
