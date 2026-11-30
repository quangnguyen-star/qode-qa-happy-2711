import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CACHE_KEY, DEFAULT_APPEARANCE, derive, resolveSeed } from "@/lib/appearance";
import { AuthShell } from "./AuthShell";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "../../..");
// The rules without their comments: the comments name the endpoint and the tokens they explain.
const css = readFileSync(resolve(here, "auth.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const root = document.documentElement;
const LIVE = "[aria-live], [role='status'], [role='alert'], [role='log']";

function resetRoot() {
  window.localStorage.removeItem(CACHE_KEY);
  for (const attr of ["style", "class", "data-style", "data-noblur"]) root.removeAttribute(attr);
}

beforeEach(resetRoot);
afterEach(() => {
  resetRoot();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// toHaveTextContent folds every run of whitespace to one space, which includes the narrow no-break space some locales
// put before AM/PM, so the expected text is folded the same way.
const fold = (text: string) => text.replace(/\s+/g, " ");
const timeText = (at: Date) => fold(at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }));
const dateText = (at: Date) => fold(at.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }));

describe("AuthShell form", () => {
  it("is the default state and puts the children in one form region under the clock", () => {
    render(
      <AuthShell>
        <form aria-label="Sign in" />
      </AuthShell>,
    );
    const region = screen.getByTestId("auth-form-region");
    expect(region.tagName).toBe("MAIN");
    expect(region).toContainElement(screen.getByRole("form", { name: "Sign in" }));
    expect(screen.getByTestId("auth-shell")).toHaveAttribute("data-state", "form");
    expect(screen.getByTestId("auth-clock").compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("accepts state=form explicitly", () => {
    render(
      <AuthShell state="form">
        <p>Fields</p>
      </AuthShell>,
    );
    expect(screen.getByTestId("auth-form-region")).toHaveTextContent("Fields");
  });

  it("renders the wallpaper backdrop, hidden from assistive tech", () => {
    render(
      <AuthShell>
        <p>Fields</p>
      </AuthShell>,
    );
    expect(screen.getByTestId("auth-backdrop")).toHaveAttribute("aria-hidden", "true");
  });

  it("shows the time and date in the browser locale, outside every live region", () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 30, 9, 41, 30) });
    render(
      <AuthShell>
        <p>Fields</p>
      </AuthShell>,
    );
    const at = new Date(2026, 10, 30, 9, 41);
    const clock = screen.getByTestId("auth-clock");
    expect(clock).toHaveTextContent(timeText(at));
    expect(clock).toHaveTextContent(dateText(at));
    expect(clock.closest(LIVE)).toBeNull();
    expect(clock.querySelector(LIVE)).toBeNull();
  });

  it("moves on at the minute boundary, not every second, and stops when it unmounts", () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 30, 9, 41, 30) });
    const { unmount } = render(
      <AuthShell>
        <p>Fields</p>
      </AuthShell>,
    );
    const armed = vi.getTimerCount();
    expect(armed).toBeGreaterThan(0);
    act(() => {
      vi.advanceTimersByTime(29_999);
    });
    expect(screen.getByTestId("auth-clock")).toHaveTextContent(timeText(new Date(2026, 10, 30, 9, 41)));
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId("auth-clock")).toHaveTextContent(timeText(new Date(2026, 10, 30, 9, 42)));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId("auth-clock")).toHaveTextContent(timeText(new Date(2026, 10, 30, 9, 43)));
    unmount();
    expect(vi.getTimerCount()).toBeLessThan(armed);
  });
});

describe("AuthShell opening", () => {
  it("is a polite status that says Opening workspace…", () => {
    render(<AuthShell state="opening" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Opening workspace…");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(screen.getByTestId("auth-shell")).toHaveAttribute("data-state", "opening");
  });

  it("shows no form region, clock, retry or other sign-in content while the check is pending", () => {
    render(<AuthShell state="opening" />);
    expect(screen.queryByTestId("auth-form-region")).toBeNull();
    expect(screen.queryByTestId("auth-clock")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("AuthShell connection", () => {
  it("offers Retry and calls onRetry", async () => {
    const onRetry = vi.fn();
    render(<AuthShell state="connection" onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("auth-shell")).toHaveAttribute("data-state", "connection");
  });

  it("says the connection failed and never claims the user is signed out", () => {
    render(<AuthShell state="connection" onRetry={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/connection failed/i);
    const page = screen.getByTestId("auth-shell").textContent ?? "";
    expect(page).not.toMatch(/signed out|sign in|log in|session expired/i);
  });

  it("disables Retry while retrying, and not otherwise", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<AuthShell state="connection" onRetry={onRetry} />);
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    rerender(<AuthShell state="connection" onRetry={onRetry} retrying />);
    const retry = screen.getByRole("button", { name: "Retry" });
    expect(retry).toBeDisabled();
    await userEvent.click(retry);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("shows no clock and no form region", () => {
    render(<AuthShell state="connection" onRetry={() => {}} />);
    expect(screen.queryByTestId("auth-clock")).toBeNull();
    expect(screen.queryByTestId("auth-form-region")).toBeNull();
  });
});

describe("AuthShell and a cached custom wallpaper", () => {
  it("requests nothing for it in any state", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    root.classList.add("wp-custom");
    root.style.setProperty("--wallpaper-url", 'url("/api/appearance/wallpaper?v=3")');
    for (const view of [
      <AuthShell key="o" state="opening" />,
      <AuthShell key="c" state="connection" onRetry={() => {}} />,
      <AuthShell key="f">
        <p>Fields</p>
      </AuthShell>,
    ]) {
      const { container, unmount } = render(view);
      expect(container.querySelector("img, picture, video, source")).toBeNull();
      expect(container.innerHTML).not.toContain("appearance/wallpaper");
      unmount();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("auth.css", () => {
  it("never reads the custom wallpaper address and swaps the image for a theme gradient under wp-custom", () => {
    expect(css).not.toContain("--wallpaper-url");
    expect(css).not.toContain("/api/");
    expect(css).toMatch(/:root\.wp-custom \.auth-backdrop\s*{[^}]*background-image: linear-gradient\([^}]*var\(--frame\)[^}]*var\(--accent\)/);
  });

  it("paints the cached look: the wallpaper variable over the frame colour, and no forced wallpaper class", () => {
    expect(css).toMatch(/\.auth-backdrop\s*{[^}]*background-color: var\(--frame\);[^}]*background-image: var\(--wallpaper\);/);
    expect(css).not.toMatch(/\.wp-(dusk|larch|blush|mist|nebula|dunes|neon|alpine)\b/);
    expect(css).toMatch(/\.auth-shell\s*{[^}]*background-color: var\(--frame\);/);
  });

  it("scrims with the frame colour, so the scrim follows the theme and its mode", () => {
    expect(css).toMatch(/\.auth-backdrop::after\s*{[^}]*background: color-mix\(in srgb, var\(--frame\) \d+%, transparent\);/);
  });

  it("adds no palette of its own: tokens and mixes of tokens only", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\(/i);
  });

  it("holds the form to 400px, 360px where there is room", () => {
    expect(css).toMatch(/\.auth-surface\s*{[^}]*min-width: min\(360px, 100%\);[^}]*max-width: 400px;/);
  });

  it("is at least the dynamic viewport tall, honours the safe areas and keeps 20px at the sides", () => {
    expect(css).toMatch(/\.auth-shell\s*{[^}]*min-height: 100vh;\s*min-height: 100dvh;/);
    for (const edge of ["top", "right", "bottom", "left"]) expect(css).toContain(`env(safe-area-inset-${edge})`);
    expect(css).toContain("max(20px, env(safe-area-inset-right))");
    expect(css).toContain("max(20px, env(safe-area-inset-left))");
  });

  it("never locks the page to a fixed height, so the form stays reachable with a keyboard open", () => {
    expect(css).not.toMatch(/(?<![-\w])height:\s*100(d|s|l)?vh/);
    expect(css).not.toMatch(/overflow(-y)?:\s*hidden/);
  });

  it("hides the clock on short windows and respects reduced motion", () => {
    expect(css).toMatch(/@media \(max-height: \d+px\)\s*{\s*\.auth-clock\s*{\s*display: none;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{\s*\.auth-status\s*{\s*animation: none;/);
  });
});

describe("theme-boot.js default look", () => {
  const src = readFileSync(resolve(webRoot, "public/theme-boot.js"), "utf8");
  const run = () => new Function(src)();
  const systemDark = (dark: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: dark }));
  const seed = resolveSeed(DEFAULT_APPEARANCE);

  it("paints the default look when nothing is cached, in the system's dark mode", () => {
    systemDark(true);
    run();
    expect(DEFAULT_APPEARANCE.mode).toBe("auto");
    expect(root.dataset.style).toBe(DEFAULT_APPEARANCE.style);
    expect(root.classList.contains(`wp-${DEFAULT_APPEARANCE.wallpaper}`)).toBe(true);
    expect(root.hasAttribute("data-noblur")).toBe(!DEFAULT_APPEARANCE.blur);
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.style.colorScheme).toBe("dark");
    const want = derive(seed, DEFAULT_APPEARANCE.style, "dark");
    for (const [name, value] of Object.entries(want)) expect(root.style.getPropertyValue(name), name).toBe(value);
  });

  it("paints it in the system's light mode too, with the light surface", () => {
    systemDark(false);
    run();
    expect(root.dataset.style).toBe(DEFAULT_APPEARANCE.style);
    expect(root.classList.contains(`wp-${DEFAULT_APPEARANCE.wallpaper}`)).toBe(true);
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.style.colorScheme).toBe("light");
    const want = derive(seed, DEFAULT_APPEARANCE.style, "light");
    for (const [name, value] of Object.entries(want)) expect(root.style.getPropertyValue(name), name).toBe(value);
  });

  it("carries every variable derive() makes, and no other", () => {
    for (const dark of [true, false]) {
      resetRoot();
      systemDark(dark);
      run();
      const set = Array.from({ length: root.style.length }, (_, i) => root.style.item(i)).filter((n) => n.startsWith("--"));
      expect(set.sort()).toEqual(Object.keys(derive(seed, DEFAULT_APPEARANCE.style, dark ? "dark" : "light")).sort());
    }
  });

  it("requests no wallpaper of the account", () => {
    systemDark(true);
    run();
    expect(root.style.getPropertyValue("--wallpaper-url")).toBe("");
    expect(root.classList.contains("wp-custom")).toBe(false);
  });

  it("applies it for a cache it cannot use, as for none", () => {
    const unusable = ["not json", "{}", JSON.stringify({ style: "neon", wallpaper: "dusk" }), JSON.stringify({ style: "glass", wallpaper: "nowhere" })];
    for (const raw of unusable) {
      resetRoot();
      window.localStorage.setItem(CACHE_KEY, raw);
      systemDark(true);
      run();
      expect(root.dataset.style, raw).toBe(DEFAULT_APPEARANCE.style);
      expect(root.classList.contains("wp-dusk"), raw).toBe(true);
      expect(root.style.getPropertyValue("--frame"), raw).toBe(derive(seed, DEFAULT_APPEARANCE.style, "dark")["--frame"]);
    }
  });

  it("leaves a usable cache alone, whatever the cache's vars", () => {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ style: "glass", wallpaper: "larch", blur: false, mode: "dark", vars: {} }));
    systemDark(false);
    run();
    expect(root.dataset.style).toBe("glass");
    expect(root.classList.contains("wp-larch")).toBe(true);
    expect(root.classList.contains("wp-dusk")).toBe(false);
    expect(root.hasAttribute("data-noblur")).toBe(true);
    expect(root.style.getPropertyValue("--frame")).toBe("");
    expect(root.classList.contains("dark")).toBe(true);
  });

  it("keeps a cached custom wallpaper's own handling: the class and address stay the cache's, not the default's", () => {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ style: "solid", wallpaper: "custom", customVersion: 3, mode: "dark", vars: {} }));
    systemDark(true);
    run();
    expect(root.classList.contains("wp-custom")).toBe(true);
    expect(root.classList.contains("wp-dusk")).toBe(false);
    expect(root.style.getPropertyValue("--wallpaper-url")).toBe('url("/api/appearance/wallpaper?v=3")');
  });

  it("comes after the cache is read and leaves the Terminal forcing as it was", () => {
    expect(src.indexOf('getItem("appearance:v2")')).toBeLessThan(src.indexOf('root.setAttribute("data-style", "solid")'));
    expect(src).toContain('if (c.style === "terminal" || c.mode === "dark") dark = true;');
  });
});
