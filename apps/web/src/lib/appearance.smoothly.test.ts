import { afterEach, describe, expect, it, vi } from "vitest";
import { smoothly } from "./appearance";

/** jsdom has no View Transitions; the tests add and remove the method by hand. */
const doc = document as unknown as { startViewTransition?: unknown };

function stubMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  delete doc.startViewTransition;
  vi.unstubAllGlobals();
});

describe("smoothly", () => {
  it("runs the update at once where the browser has no View Transitions", () => {
    stubMotion(false);
    const update = vi.fn();
    smoothly(update);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("hands the update to a view transition when the browser has one", () => {
    stubMotion(false);
    const start = vi.fn((update: () => void) => update());
    doc.startViewTransition = start;
    const update = vi.fn();
    smoothly(update);
    expect(start).toHaveBeenCalledWith(update);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("skips the crossfade under reduced motion", () => {
    stubMotion(true);
    const start = vi.fn();
    doc.startViewTransition = start;
    const update = vi.fn();
    smoothly(update);
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);
  });
});
