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

const pad = (n: number) => String(n).padStart(2, "0");

describe("AuthShell form", () => {
  it("is the default state: a lock screen with the children in the card, under the app's mark", () => {
    render(
      <AuthShell>
        <form aria-label="Log in" />
      </AuthShell>,
    );
    const card = screen.getByTestId("auth-form-region");
    expect(card).toHaveClass("lk-card");
    expect(card).toContainElement(screen.getByRole("form", { name: "Log in" }));
    expect(card.firstElementChild).toHaveClass("lk-avatar");
    expect(card.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("main")).toHaveClass("main", "lock");
    expect(screen.getByRole("main")).toContainElement(screen.getByTestId("lock-dock"));
    expect(screen.getByTestId("auth-shell")).toHaveAttribute("data-state", "form");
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

  it("keeps the frame: a rail with only the logo, its clock moved to the lock screen, and the wallpaper screen", () => {
    render(
      <AuthShell>
        <p>Fields</p>
      </AuthShell>,
    );
    const rail = screen.getByTestId("auth-rail");
    expect(rail).toHaveClass("rail");
    expect(rail.querySelectorAll("a, button")).toHaveLength(0);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(rail).not.toContainElement(screen.getByTestId("auth-clock"));
    expect(screen.getByTestId("auth-backdrop")).toHaveClass("screen");
    expect(screen.getByTestId("auth-shell")).toHaveClass("desk");
  });

  it("shows the hours and minutes large on the lock screen, and the date, outside every live region", () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 30, 9, 41, 30) });
    render(
      <AuthShell>
        <p>Fields</p>
      </AuthShell>,
    );
    const clock = screen.getByTestId("auth-clock");
    expect(clock).toHaveClass("lk-time");
    expect(clock).toHaveAttribute("aria-label", "09:41");
    expect(clock).toHaveTextContent("09:41");
    expect(screen.getByTestId("lock-date")).toHaveTextContent("Monday, November 30");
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
    expect(screen.getByTestId("auth-clock")).toHaveAttribute("aria-label", `${pad(9)}:41`);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId("auth-clock")).toHaveAttribute("aria-label", "09:42");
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

  it("shows no form region, dock, retry or other sign-in content while the check is pending", () => {
    render(<AuthShell state="opening" />);
    expect(screen.queryByTestId("auth-form-region")).toBeNull();
    expect(screen.queryByTestId("lock-dock")).toBeNull();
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

  it("shows no form region and no dock, and keeps the clock in the rail", () => {
    render(<AuthShell state="connection" onRetry={() => {}} />);
    expect(screen.queryByTestId("auth-form-region")).toBeNull();
    expect(screen.queryByTestId("lock-dock")).toBeNull();
    expect(screen.getByTestId("auth-rail")).toContainElement(screen.getByTestId("auth-clock"));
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
    expect(css).toMatch(/:root\.wp-custom \.auth-screen\s*{[^}]*background-image: linear-gradient\([^}]*var\(--frame\)[^}]*var\(--accent\)/);
  });

  it("paints no wallpaper class of its own: the tour layers carry theirs in the markup", () => {
    expect(css).not.toMatch(/\.wp-(dusk|larch|blush|mist|nebula|dunes|neon|alpine)\b/);
  });

  it("gives the card the design's solid surface: 400px, 28px padding, 22px gap, no border, the drop shadow", () => {
    const card = css.match(/\.auth-card\s*{([^}]*)}/)?.[1] ?? "";
    expect(card).toContain("width: min(400px, 100%);");
    expect(card).toContain("padding: 28px;");
    expect(card).toContain("gap: 22px;");
    expect(card).toContain("background: var(--background);");
    expect(card).not.toContain("border:");
    expect(card).toMatch(/box-shadow: 0 18px 40px -16px/);
  });

  it("gives the lock card and the dock the design's frosted surface, the dock at the bottom of the screen", () => {
    expect(css).toMatch(/\.lk-card\s*{[^}]*width: min\(372px, 100%\);[^}]*border-radius: 30px;[^}]*color-mix\(in srgb, var\(--background\) 86%, transparent\);[^}]*blur\(22px\)/);
    expect(css).toMatch(/\.lk-dock\s*{[^}]*position: absolute;[^}]*bottom: 24px;[^}]*blur\(22px\)/);
    expect(css).toMatch(/@media \(max-width: 899px\)\s*{\s*\.lk-hide-sm\s*{\s*display: none;/);
  });

  it("crossfades the tour layers over 1.4s and eases the colour tokens while the tour runs", () => {
    expect(css).toMatch(/\.sc-wp\s*{[^}]*transition: opacity 1\.4s ease;/);
    expect(css).toMatch(/:root\.auth-showcase\s*{[^}]*--background 1\.4s ease/);
  });

  it("respects reduced motion", () => {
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

  it("comes after the cache is read and lets Terminal follow the saved mode", () => {
    expect(src.indexOf('getItem("appearance:v2")')).toBeLessThan(src.indexOf('root.setAttribute("data-style", "solid")'));
    expect(src).toContain('if (c.mode === "dark") dark = true;');
    expect(src).not.toContain('c.style === "terminal"');
  });
});
