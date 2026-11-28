import { describe, expect, it } from "vitest";
import { DONE_CLASS } from "./done";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// The runner may start in apps/web or at the repo root; index.css is read as plain text because
// CSS imports are processed away under this setup.
const cssPath = ["src/index.css", "apps/web/src/index.css"]
  .map((p) => resolve(process.cwd(), p))
  .find((p) => existsSync(p));
if (!cssPath) throw new Error("index.css not found from " + process.cwd());
const css = readFileSync(cssPath, "utf8");

// The tokens are neutral oklch greys, whose relative luminance is L cubed.
function luminance(block: string, name: string): number {
  const m = new RegExp(`${name}:\\s*oklch\\(([\\d.]+) 0 0\\)`).exec(block);
  if (!m) throw new Error(`missing ${name}`);
  return Number(m[1]) ** 3;
}

function contrast(a: number, b: number): number {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const light = css.slice(css.indexOf(":root"), css.indexOf(".dark {"));
const dark = css.slice(css.indexOf(".dark {"), css.indexOf("@theme"));

describe("Done styling", () => {
  it("uses a class that strikes through without fading the row", () => {
    expect(DONE_CLASS).toBe("todo-done");
    const rule = css.slice(css.indexOf(".todo-done"));
    expect(rule).toContain("line-through");
    expect(rule).not.toContain("opacity");
  });

  for (const [name, block] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    it(`has at least 4.5:1 contrast on every surface in the ${name} theme`, () => {
      const fg = luminance(block, "--done-foreground");
      for (const bg of ["--background", "--card", "--muted"]) {
        expect(contrast(fg, luminance(block, bg))).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
