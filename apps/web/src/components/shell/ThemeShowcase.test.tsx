import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CACHE_KEY, readCache } from "@/lib/appearance";
import { AuthShell } from "./AuthShell";
import { SHOWCASE_CLASS, SHOWCASE_INTERVAL_MS } from "./ThemeShowcase";

const root = document.documentElement;

function resetRoot() {
  window.localStorage.removeItem(CACHE_KEY);
  for (const attr of ["style", "class", "data-style", "data-noblur"]) root.removeAttribute(attr);
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
}

function reducedMotion() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const shell = () => (
  <AuthShell>
    <p>Fields</p>
  </AuthShell>
);
const caption = () => screen.queryByTestId("showcase-caption")?.textContent ?? null;
const visibleLayer = () => document.querySelector(".sc-wp.on");

beforeEach(resetRoot);
afterEach(() => {
  resetRoot();
  setHidden(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("theme tour", () => {
  it("starts on the first theme and paints it without saving it", () => {
    render(shell());
    expect(caption()).toBe("Theme preview: Dusk, dark");
    expect(root).toHaveClass(SHOWCASE_CLASS, "wp-dusk", "dark");
    expect(visibleLayer()).toHaveClass("wp-dusk");
    expect(window.localStorage.getItem(CACHE_KEY)).toBeNull();
  });

  it("moves to the next theme every 9 seconds and crossfades to the other layer", () => {
    vi.useFakeTimers();
    render(shell());
    act(() => {
      vi.advanceTimersByTime(SHOWCASE_INTERVAL_MS);
    });
    expect(caption()).toBe("Theme preview: Autumn Glass, dark");
    expect(visibleLayer()).toHaveClass("wp-larch");
    expect(root).toHaveClass("wp-larch");
    act(() => {
      vi.advanceTimersByTime(SHOWCASE_INTERVAL_MS * 4);
    });
    expect(caption()).toBe("Theme preview: Blush, light");
    expect(root).not.toHaveClass("dark");
    expect(window.localStorage.getItem(CACHE_KEY)).toBeNull();
  });

  it("does not move while the tab is hidden", () => {
    vi.useFakeTimers();
    render(shell());
    setHidden(true);
    act(() => {
      vi.advanceTimersByTime(SHOWCASE_INTERVAL_MS * 3);
    });
    expect(caption()).toBe("Theme preview: Dusk, dark");
  });

  it("does not run under reduced motion", () => {
    reducedMotion();
    render(shell());
    expect(caption()).toBeNull();
    expect(document.querySelector(".sc-wp")).toBeNull();
    expect(root).not.toHaveClass(SHOWCASE_CLASS);
  });

  it("is not part of the opening or connection states", () => {
    render(<AuthShell state="opening" />);
    expect(caption()).toBeNull();
    expect(root).not.toHaveClass(SHOWCASE_CLASS);
  });

  it("puts the visitor's own look back when the signed-out screen goes", () => {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ style: "glass", wallpaper: "neon", blur: true, mode: "dark", vars: {} }));
    const { unmount } = render(shell());
    expect(root).toHaveClass("wp-dusk");
    unmount();
    expect(root).not.toHaveClass(SHOWCASE_CLASS);
    expect(root).toHaveClass("wp-neon");
    expect(root.dataset.style).toBe("glass");
  });
});

describe("Make it yours", () => {
  it("offers the eight wallpapers, the modes, the styles and three demo todos", () => {
    render(shell());
    expect(screen.getAllByRole("radio", { name: /./ }).length).toBeGreaterThanOrEqual(8 + 3 + 4);
    expect(screen.getByRole("radiogroup", { name: "Wallpaper" }).children).toHaveLength(8);
    expect(screen.getByRole("radiogroup", { name: "Mode" }).children).toHaveLength(3);
    expect(screen.getByRole("radiogroup", { name: "Style" }).children).toHaveLength(4);
    const todos = screen.getAllByRole("checkbox");
    expect(todos).toHaveLength(3);
    expect(todos[2]).toBeChecked();
    fireEvent.click(todos[0]);
    expect(todos[0]).toBeChecked();
    expect(screen.queryByRole("button", { name: "Go back to the theme tour" })).toBeNull();
  });

  it("a pick stops the tour, applies the look on top of the toured theme and keeps it on this device only", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(shell());
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(caption()).toBeNull();
    expect(root).not.toHaveClass(SHOWCASE_CLASS);
    expect(root).not.toHaveClass("dark");
    expect(readCache()).toMatchObject({ wallpaper: "dusk", mode: "light", style: "solid", theme: null });
    expect(screen.getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Dunes" }));
    expect(readCache()).toMatchObject({ wallpaper: "dunes", mode: "light", style: "solid", theme: "dunes-light" });
    expect(root).toHaveClass("wp-dunes");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("Go back to the theme tour resumes it", () => {
    render(shell());
    fireEvent.click(screen.getByRole("radio", { name: "Glass" }));
    expect(caption()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Go back to the theme tour" }));
    expect(caption()).toMatch(/^Theme preview: /);
    expect(root).toHaveClass(SHOWCASE_CLASS);
    expect(readCache()?.style).toBe("glass");
  });
});
