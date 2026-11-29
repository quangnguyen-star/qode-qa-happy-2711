import { describe, expect, it } from "vitest";

// The frame, rail, band, column and launcher are styled by separate files that each assume the others agree with
// them. These pin what they have to share.
const sheets = import.meta.glob<string>(["./*.css", "../../pages/launcher.css", "../../appearance.css"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const files = Object.entries(sheets);

describe("shell stylesheets", () => {
  it("covers the shell, rail, band, column, launcher and appearance files", () => {
    expect(files.map(([name]) => name.split("/").pop()).sort()).toEqual([
      "appearance.css",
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

  it("lets the rail's own 44px hit areas stand in for the base touch floor, so it fits at 390px", () => {
    expect(sheets["./rail.css"]).toMatch(/\.rail \.rail-home,\s*\.rail \.rail-pill-btn,\s*\.rail \.rail-ctl\s*{\s*min-width: 0;\s*min-height: 0;/);
  });

  it("hides a done item whole under Hide done, not just the row inside it", () => {
    expect(sheets["../../pages/launcher.css"]).toMatch(/:root\[data-hide-done\] \.lh-item:has\(\[data-done="true"\]\)\s*{\s*display: none;/);
  });
});
