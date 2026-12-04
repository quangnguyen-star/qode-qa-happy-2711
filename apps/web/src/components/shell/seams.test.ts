import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The frame, rail, band, column and launcher are styled by separate files that each assume the others agree with
// them. These pin what they have to share. The sheets are read as plain text: a ?raw import is processed away under
// this test setup, which left every assertion on their content failing.
const here = dirname(fileURLToPath(import.meta.url));
const paths = [...readdirSync(here).filter((f) => f.endsWith(".css")).map((f) => `./${f}`), "../../pages/launcher.css", "../../appearance.css"];
const sheets: Record<string, string> = Object.fromEntries(paths.map((path) => [path, readFileSync(resolve(here, path), "utf8")]));
const files = Object.entries(sheets);
const indexCss = readFileSync(resolve(here, "../../index.css"), "utf8");

describe("shell stylesheets", () => {
  it("covers the shell, auth, rail, band, column, launcher and appearance files", () => {
    expect(files.map(([name]) => name.split("/").pop()).sort()).toEqual([
      "appearance.css",
      "auth.css",
      "band.css",
      "column.css",
      "launcher.css",
      "rail.css",
      "shell.css",
    ]);
  });

  it("switch layout at one breakpoint: under 900px", () => {
    for (const [name, css] of files) {
      const widths = [...css.matchAll(/@media \(max-width: (\d+)px\)/g)].map((m) => m[1]);
      expect(
        widths.filter((w) => w !== "899"),
        name,
      ).toEqual([]);
    }
  });

  it("key the looks off :root[data-style], which no desk class carries", () => {
    for (const [name, css] of files) expect(css, name).not.toMatch(/\.s-(solid|glass|material|terminal)\b/);
  });

  it("let the rail's controls keep the base 44px touch floor instead of opting out of it", () => {
    expect(sheets["./rail.css"]).not.toMatch(/\.rail-(home|pill-btn|ctl|avatar)\b[^{}]*{[^}]*min-(width|height): 0\b/);
  });

  it("lay the frame out as a scrolling page with the sticky band inside it, no edge fade and no attached panels", () => {
    const shell = sheets["./shell.css"];
    expect(shell).not.toMatch(/\.att\b|\.att-|--band-h|data-panel/);
    expect(shell).not.toMatch(/\.screen::before|\.desk-auth|\.auth-card/);
    expect(shell).toMatch(/\.screen\s*{[^}]*display: flex;[^}]*flex-direction: column;[^}]*margin: 10px 10px 10px 0;/);
    expect(shell).toMatch(/\.main\s*{[^}]*overflow-y: auto;[^}]*overscroll-behavior: none;[^}]*padding: 0 max\(20px, calc\(\(100% - 1024px\) \/ 2\)\) 32px;/);
    expect(shell).not.toMatch(/mask-image/);
    expect(shell).toMatch(/\.main\s*{\s*position: relative;/);
    expect(sheets["./band.css"]).toMatch(
      /\.band-frame\s*{[^}]*position: sticky;[^}]*top: 0;[^}]*z-index: 4;[^}]*width: calc\(min\(880px, 100%\) \+ 2 \* var\(--R\)\);[^}]*margin: 0 0 16px calc\(\(100% - min\(880px, 100%\)\) \/ 2 - var\(--R\)\);/,
    );
  });

  it("fit the desk to the window on desktop and let the page scroll with the window under 900px", () => {
    const shell = sheets["./shell.css"];
    const media = shell.slice(shell.indexOf("@media (max-width: 899px)"));
    expect(shell.slice(0, shell.indexOf("@media (max-width: 899px)"))).toMatch(/\.desk\s*{[^}]*height: 100dvh;[^}]*overflow: hidden;/);
    expect(media).toMatch(/\.desk\s*{\s*flex-direction: column;\s*height: auto;/);
    expect(media).toMatch(/\.desk > \.screen\s*{[^}]*margin: 0 8px 8px;[^}]*overflow: clip;/);
    expect(media).toMatch(/\.main\s*{[^}]*overflow: visible;[^}]*padding: 12px 12px 32px;/);
  });

  it("fade the desk in over 150 to 200ms without filling, and not at all under reduced motion", () => {
    const shell = sheets["./shell.css"];
    const enter = shell.match(/\.desk-enter\s*{\s*animation: desk-enter (\d+)ms ease-out;\s*}/);
    expect(enter).not.toBeNull();
    expect(Number(enter?.[1])).toBeGreaterThanOrEqual(150);
    expect(Number(enter?.[1])).toBeLessThanOrEqual(200);
    expect(shell).toMatch(/@keyframes desk-enter\s*{\s*from\s*{\s*opacity: 0;\s*}\s*to\s*{\s*opacity: 1;\s*}\s*}/);
    expect(shell).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{\s*\.desk-enter\s*{\s*animation: none;\s*}\s*}/);
  });

  it("leave Hide done to the list, which hides done todos in script from the shell preferences", () => {
    for (const name of ["./shell.css", "./rail.css", "./band.css", "./column.css"]) expect(sheets[name], name).not.toMatch(/data-hide-done/);
  });

  it("take a closed <details> out of layout so its hidden content has no box below the end of the page", () => {
    expect(indexCss).toMatch(/\ndetails:not\(\[open\]\) > :not\(summary\)\s*{\s*display: none;\s*}/);
  });
});
