import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { resetAppearanceStoreForTests } from "@/hooks/useAppearance";
import { applyAppearance, PRESET_SEEDS, readCache, writeCache, type Appearance } from "@/lib/appearance";
import App from "./App";

const root = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  resetAppearanceStoreForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
  localStorage.clear();
  for (const attr of ["class", "style", "data-style", "data-noblur"]) root.removeAttribute(attr);
  root.style.colorScheme = "";
});

const ME = { id: "u1", email: "a@example.com", displayName: "Ada" };

/**
 * `me: null` answers /me with a 401 (signed out); `gate` holds the /me answer back to simulate a slow reload;
 * `appearance` is the look the server has saved for the user.
 */
function boot(path: string, opts: { me?: typeof ME | null; gate?: Promise<void>; appearance?: Appearance } = {}) {
  window.history.replaceState({}, "", path);
  const me = opts.me === undefined ? ME : opts.me;
  const fetchMock = vi.fn().mockImplementation(async (url: string) => {
    if (url.endsWith("/me")) {
      await opts.gate;
      return me ? new Response(JSON.stringify(me), { status: 200 }) : new Response("{}", { status: 401 });
    }
    if (url.includes("logout")) return new Response("{}", { status: 200 });
    if (url.endsWith("/api/appearance") && opts.appearance) return new Response(JSON.stringify(opts.appearance), { status: 200 });
    return new Response("[]", { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return fetchMock;
}

it("signing out lands on /login?signedout=1", async () => {
  boot("/settings");
  await userEvent.click(await screen.findByTestId("logout"));
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/login?signedout=1"));
});

it("a session-expired event goes to /login with the current path as next", async () => {
  boot("/board?view=x");
  await screen.findByTestId("logout");
  act(() => {
    window.dispatchEvent(new CustomEvent("session-expired"));
  });
  await waitFor(() =>
    expect(window.location.pathname + window.location.search).toBe("/login?expired=1&next=%2Fboard%3Fview%3Dx"),
  );
});

it("signed out, the login page sits in a top-aligned card beside a logo-only rail, with no band", async () => {
  boot("/login", { me: null });
  expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveClass("card", "auth-card");
  expect(screen.getByTestId("rail")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "qa-happy-2711" })).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
  expect(screen.queryByTestId("bell")).toBeNull();
  expect(screen.queryByTestId("logout")).toBeNull();
});

it("signed in, the page scrolls under the band and the view switcher heads the todo views", async () => {
  boot("/settings");
  await screen.findByTestId("logout");
  expect(screen.getByRole("main")).toHaveClass("main");
  expect(screen.getByRole("main")).not.toHaveClass("auth-card");
  expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
  expect(screen.queryByTestId("view-switcher")).toBeNull();
});

it("a signed-in reload never shows the signed-out card while the account loads", async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  boot("/", { gate });
  expect(screen.getByRole("status", { name: "Loading your account" })).toBeInTheDocument();
  expect(screen.getByRole("main")).not.toHaveClass("auth-card");
  expect(screen.getByTestId("rail")).toBeInTheDocument();
  expect(screen.queryByTestId("logout")).toBeNull();
  release();
  await screen.findByTestId("logout");
  expect(screen.getByRole("main")).not.toHaveClass("auth-card");
  expect(screen.getByRole("link", { name: "Profile, Ada" })).toBeInTheDocument();
});

const DUNES_LIGHT: Appearance = {
  style: "solid",
  wallpaper: "dunes",
  blur: true,
  seed: PRESET_SEEDS.dunes,
  customVersion: null,
  mode: "light",
  theme: "dunes-light",
};

/** What this device cached on an earlier visit, painted on the page as it was then. */
function cacheLook(look: Appearance) {
  writeCache(look, applyAppearance(look));
}

/** The sync answers nobody: wait until it asked, then let its answer settle. */
async function syncSettled(fetchMock: ReturnType<typeof boot>) {
  await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === "/api/appearance")).toBe(true));
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

it("applies and caches the mode and theme the server saved while the right column is closed", async () => {
  boot("/settings", { appearance: DUNES_LIGHT });
  await screen.findByTestId("logout");
  expect(screen.queryByTestId("drawer")).toBeNull();
  await waitFor(() => expect(readCache()?.theme).toBe("dunes-light"));
  expect(readCache()).toMatchObject({ style: "solid", wallpaper: "dunes", mode: "light", theme: "dunes-light" });
  expect(root.style.colorScheme).toBe("light");
  expect(root).toHaveClass("wp-dunes");
});

it("a mode and theme changed on another device replace the cached ones when the rest of the look is the same", async () => {
  cacheLook(DUNES_LIGHT);
  expect(root).not.toHaveClass("dark");
  boot("/settings", { appearance: { ...DUNES_LIGHT, mode: "dark", theme: null } });
  await screen.findByTestId("logout");
  await waitFor(() => expect(readCache()?.mode).toBe("dark"));
  expect(readCache()?.theme).toBeNull();
  expect(root).toHaveClass("dark");
  expect(root.style.colorScheme).toBe("dark");
});

it("a saved Light is not reset to Auto when the server look differs from the cache", async () => {
  cacheLook({ ...DUNES_LIGHT, wallpaper: "dusk", seed: PRESET_SEEDS.dusk, mode: "dark", theme: null });
  boot("/settings", { appearance: DUNES_LIGHT });
  await screen.findByTestId("logout");
  await waitFor(() => expect(readCache()?.wallpaper).toBe("dunes"));
  expect(readCache()).toMatchObject({ mode: "light", theme: "dunes-light" });
});

it("a look that has not changed is still painted from the cache on sign-in", async () => {
  cacheLook(DUNES_LIGHT);
  // As on the deployed app, where the CSP once blocked the pre-paint script: the document starts unpainted.
  root.style.setProperty("--accent", "unpainted");
  const fetchMock = boot("/settings", { appearance: DUNES_LIGHT });
  await screen.findByTestId("logout");
  await syncSettled(fetchMock);
  expect(root.style.getPropertyValue("--accent")).not.toBe("unpainted");
  expect(root).toHaveAttribute("data-style", "solid");
  expect(readCache()).toMatchObject({ mode: "light", theme: "dunes-light" });
});
