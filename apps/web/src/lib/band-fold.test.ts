import { describe, expect, it } from "vitest";
import { AT_TOP_PX, SCROLLED_PAST_PX, UNDER_PX, canAutoFold, type BandFoldInput } from "./band-fold";

// The band is 300px open and 43px folded, so folding gives 257px back to the page.
const OPEN = 300;
const FOLDED = 43;
const DELTA = OPEN - FOLDED;
const CLIENT = 600;

const fold = (overflow: number, over: Partial<BandFoldInput> = {}) =>
  canAutoFold({ scrollTop: 100, scrollHeight: CLIENT + overflow, clientHeight: CLIENT, openHeight: OPEN, foldedHeight: FOLDED, ...over });

describe("band-fold thresholds", () => {
  it("folds past 48px and opens again at 2px", () => {
    expect(SCROLLED_PAST_PX).toBe(48);
    expect(AT_TOP_PX).toBe(2);
  });

  it("runs the page under the band past 4px", () => {
    expect(UNDER_PX).toBe(4);
  });
});

describe("canAutoFold", () => {
  it("folds a page whose overflow is one above delta + 48", () => {
    expect(fold(DELTA + 48 + 1)).toBe(true);
  });

  it("does not fold at exactly delta + 48: the comparison is strict", () => {
    expect(fold(DELTA + 48)).toBe(false);
  });

  it("does not fold one below delta + 48", () => {
    expect(fold(DELTA + 48 - 1)).toBe(false);
  });

  it("does not fold the page from the logged case, overflow 230 against delta 257", () => {
    expect(fold(230, { scrollTop: 230 })).toBe(false);
  });

  it("does not fold at 48px or less of scroll, however tall the page is", () => {
    expect(fold(2000, { scrollTop: 49 })).toBe(true);
    expect(fold(2000, { scrollTop: 48 })).toBe(false);
    expect(fold(2000, { scrollTop: 0 })).toBe(false);
  });

  it("needs only 48px of overflow when delta is 0: a band already folded or collapsed by preference gives nothing back", () => {
    const folded = { openHeight: FOLDED, foldedHeight: FOLDED };
    expect(fold(49, folded)).toBe(true);
    expect(fold(48, folded)).toBe(false);
  });
});
