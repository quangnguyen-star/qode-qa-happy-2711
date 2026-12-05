import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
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

/** What /api/auth/me answers: a user, null for a 401 (signed out), an HTTP status, or "down" for no answer at all. */
type MeAnswer = typeof ME | null | number | "down";

/**
 * `me` is what /me answers, or one answer per call (the last repeats), so a Retry can be answered differently;
 * `gate` holds the first answer back to simulate a slow reload and `retryGate` holds the later ones;
 * `appearance` is the look the server has saved for the user. Signing in answers with the user.
 */
function boot(
  path: string,
  opts: { me?: MeAnswer | MeAnswer[]; gate?: Promise<void>; retryGate?: Promise<void>; appearance?: Appearance } = {},
) {
  window.history.replaceState({}, "", path);
  const answers = Array.isArray(opts.me) ? opts.me : [opts.me === undefined ? ME : opts.me];
  let meCalls = 0;
  const fetchMock = vi.fn().mockImplementation(async (url: string) => {
    if (url.endsWith("/me")) {
      const answer = answers[Math.min(meCalls, answers.length - 1)];
      const gate = meCalls === 0 ? opts.gate : opts.retryGate;
      meCalls += 1;
      await gate;
      if (answer === "down") throw new TypeError("Failed to fetch");
      if (typeof answer === "number") return new Response("{}", { status: answer });
      return answer ? new Response(JSON.stringify(answer), { status: 200 }) : new Response("{}", { status: 401 });
    }
    if (url.endsWith("/auth/login")) return new Response(JSON.stringify(ME), { status: 200 });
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

const where = () => window.location.pathname + window.location.search;

/** Resolves a gate by hand: the answer to /me stays pending until `release` is called. */
function holdBack() {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { gate, release };
}

/** Records whether an element matching `selector` is ever in the page, however briefly, from now until `stop`. */
function watchFor(selector: string) {
  const state = { seen: false };
  const inspect = (records: MutationRecord[]) => {
    for (const record of records)
      for (const node of record.addedNodes) if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) state.seen = true;
  };
  const observer = new MutationObserver(inspect);
  observer.observe(document.body, { childList: true, subtree: true });
  return {
    state,
    stop: () => {
      inspect(observer.takeRecords());
      observer.disconnect();
    },
  };
}

async function signIn() {
  await userEvent.type(await screen.findByLabelText("Email"), "a@example.com");
  await userEvent.type(screen.getByTestId("password"), "correct-horse-battery");
  await userEvent.click(screen.getByTestId("submit"));
}

it("signing out lands on /login?signedout=1", async () => {
  boot("/settings");
  await userEvent.click(await screen.findByTestId("logout"));
  await waitFor(() => expect(where()).toBe("/login?signedout=1"));
});

it("signing out leaves the sign-in screen with Signed out and no account content in the page", async () => {
  boot("/settings");
  await screen.findByTestId("user-name");
  await userEvent.click(screen.getByTestId("logout"));
  expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  expect(await screen.findByText("Signed out")).toBeInTheDocument();
  expect(screen.getByTestId("auth-card")).toBeInTheDocument();
  for (const testId of ["user-name", "user-email", "breadcrumb", "rail", "logout", "todo-item"]) expect(screen.queryByTestId(testId)).toBeNull();
  expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
  expect(screen.queryByText("Ada")).toBeNull();
  expect(document.body.textContent).not.toContain("a@example.com");
});

it("a session-expired event goes to /login with the current path as next", async () => {
  boot("/board?view=x");
  await screen.findByTestId("logout");
  act(() => {
    window.dispatchEvent(new CustomEvent("session-expired"));
  });
  await waitFor(() => expect(where()).toBe("/login?expired=1&next=%2Fboard%3Fview%3Dx"));
  expect(await screen.findByTestId("session-expired")).toHaveTextContent("Session expired. Log in again.");
  expect(screen.queryByTestId("rail")).toBeNull();
});

it("an expired session ends back on the page it was on once signed in again", async () => {
  boot("/board?view=x");
  await screen.findByTestId("logout");
  act(() => {
    window.dispatchEvent(new CustomEvent("session-expired"));
  });
  await signIn();
  await screen.findByTestId("logout");
  expect(where()).toBe("/board?view=x");
  expect(screen.queryByTestId("auth-card")).toBeNull();
});

it("signed out, the login card sits on the lock screen with the clock and the dock, under a rail with only the logo", async () => {
  boot("/login", { me: null });
  expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveClass("main");
  expect(screen.getByTestId("auth-form-region")).toContainElement(screen.getByTestId("auth-card"));
  expect(screen.getByRole("main")).toContainElement(screen.getByTestId("lock-dock"));
  expect(screen.getByRole("main")).toContainElement(screen.getByTestId("auth-clock"));
  expect(screen.getByTestId("auth-shell")).toHaveAttribute("data-state", "form");
  expect(screen.getByTestId("auth-clock")).toBeInTheDocument();
  expect(document.querySelectorAll("#main")).toHaveLength(1);
  for (const testId of ["rail", "bell", "logout", "user-name", "breadcrumb"]) expect(screen.queryByTestId(testId)).toBeNull();
  expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Skip to main content" })).toBeNull();
});

it("signed in, the page scrolls under the band and the view switcher heads the todo views", async () => {
  boot("/settings");
  await screen.findByTestId("logout");
  expect(screen.getByRole("main")).toHaveClass("main");
  expect(screen.getByRole("main")).not.toHaveClass("auth-card");
  expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
  expect(screen.queryByTestId("view-switcher")).toBeNull();
});

it("signed in, the one #main is the workspace's and the skip link goes to it", async () => {
  boot("/settings");
  await screen.findByTestId("logout");
  expect(document.querySelectorAll("#main")).toHaveLength(1);
  expect(screen.getByRole("main")).toHaveClass("main");
  expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main");
  expect(screen.queryByTestId("auth-shell")).toBeNull();
});

it("puts focus on the workspace's #main on arrival", async () => {
  boot("/settings");
  await screen.findByTestId("logout");
  expect(screen.getByRole("main")).toHaveFocus();
});

it("while the session check is pending, nothing of the sign-in form or the workspace is rendered", async () => {
  const { gate, release } = holdBack();
  const form = watchFor('[data-testid="auth-card"]');
  boot("/", { gate });
  expect(screen.getByTestId("auth-shell")).toHaveAttribute("data-state", "opening");
  expect(screen.getByTestId("auth-opening")).toHaveTextContent("Opening workspace…");
  for (const testId of ["auth-card", "rail", "logout", "auth-connection"]) expect(screen.queryByTestId(testId)).toBeNull();
  expect(screen.queryByLabelText("Email")).toBeNull();
  expect(document.querySelectorAll("#main")).toHaveLength(1);
  release();
  await screen.findByTestId("logout");
  form.stop();
  expect(form.state.seen).toBe(false);
});

it("a valid session never shows the sign-in frame, from the pending check to the workspace", async () => {
  const { gate, release } = holdBack();
  const frame = watchFor('[data-testid="auth-form-region"], [data-testid="auth-card"], [data-testid="auth-connection"]');
  boot("/board", { gate });
  expect(screen.getByTestId("auth-opening")).toBeInTheDocument();
  release();
  await screen.findByTestId("logout");
  frame.stop();
  expect(frame.state.seen).toBe(false);
  expect(screen.queryByTestId("auth-shell")).toBeNull();
  expect(screen.queryByTestId("auth-card")).toBeNull();
  expect(screen.getByRole("link", { name: "Profile, Ada" })).toBeInTheDocument();
  expect(where()).toBe("/board");
});

it("no session: the check shows Opening workspace, then the sign-in form on the same backdrop", async () => {
  const { gate, release } = holdBack();
  boot("/login", { me: null, gate });
  const shell = screen.getByTestId("auth-shell");
  expect(shell).toHaveAttribute("data-state", "opening");
  expect(screen.queryByTestId("auth-card")).toBeNull();
  release();
  expect(await screen.findByTestId("auth-card")).toBeInTheDocument();
  expect(screen.getByTestId("auth-shell")).toBe(shell);
  expect(screen.getByTestId("auth-shell")).toHaveAttribute("data-state", "form");
  expect(screen.queryByTestId("auth-opening")).toBeNull();
});

it("a failed session check shows the connection notice with Retry, not the form, and does not say signed out", async () => {
  boot("/board", { me: "down" });
  const retry = await screen.findByTestId("auth-retry");
  expect(screen.getByTestId("auth-shell")).toHaveAttribute("data-state", "connection");
  expect(retry).toHaveAccessibleName("Retry");
  expect(retry).toBeEnabled();
  for (const testId of ["auth-card", "auth-opening", "rail", "logout"]) expect(screen.queryByTestId(testId)).toBeNull();
  expect(screen.queryByLabelText("Email")).toBeNull();
  expect(document.body.textContent).not.toMatch(/signed out|sign in/i);
  expect(where()).toBe("/board");
});

it("a server error on the session check is the connection notice too, not the sign-in form", async () => {
  boot("/", { me: 503 });
  expect(await screen.findByTestId("auth-connection")).toBeInTheDocument();
  expect(screen.queryByTestId("auth-card")).toBeNull();
  expect(where()).toBe("/");
});

it("Retry checks the session again and keeps the notice, busy, until the answer comes", async () => {
  const { gate: retryGate, release } = holdBack();
  const fetchMock = boot("/board", { me: ["down", ME], retryGate });
  await userEvent.click(await screen.findByTestId("auth-retry"));
  const asked = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/me")).length;
  await waitFor(() => expect(asked()).toBe(2));
  expect(screen.getByTestId("auth-connection")).toHaveAttribute("aria-busy", "true");
  expect(screen.getByTestId("auth-retry")).toBeDisabled();
  expect(screen.queryByTestId("auth-opening")).toBeNull();
  expect(screen.queryByTestId("auth-card")).toBeNull();
  release();
  await screen.findByTestId("logout");
  expect(screen.queryByTestId("auth-shell")).toBeNull();
  expect(where()).toBe("/board");
});

it("Retry that finds no session shows the sign-in form, and one that fails again offers Retry again", async () => {
  boot("/board", { me: ["down", "down", null] });
  await userEvent.click(await screen.findByTestId("auth-retry"));
  await waitFor(() => expect(screen.getByTestId("auth-retry")).toBeEnabled());
  expect(screen.getByTestId("auth-connection")).not.toHaveAttribute("aria-busy");
  expect(screen.queryByTestId("auth-card")).toBeNull();
  await userEvent.click(screen.getByTestId("auth-retry"));
  expect(await screen.findByTestId("auth-card")).toBeInTheDocument();
  expect(where()).toBe("/login?next=%2Fboard");
});

it("signed out, a visit to a deep link goes to sign-in carrying the page as next", async () => {
  boot("/board?view=x", { me: null });
  expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  expect(where()).toBe("/login?next=%2Fboard%3Fview%3Dx");
  expect(screen.queryByTestId("session-expired")).toBeNull();
});

it("signed out, the bare root goes to /login without a next", async () => {
  boot("/", { me: null });
  expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  expect(where()).toBe("/login");
});

it("signed out, an unknown path also goes to sign-in rather than a page not found", async () => {
  boot("/nowhere", { me: null });
  expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  expect(where()).toBe("/login?next=%2Fnowhere");
  expect(screen.queryByText("Page not found")).toBeNull();
});

it("signed out, /signup and /reset-password stay where they are on the auth backdrop", async () => {
  boot("/signup", { me: null });
  expect(await screen.findByRole("heading", { name: "Create your account" })).toBeInTheDocument();
  expect(where()).toBe("/signup");
  cleanup();
  boot("/reset-password?token=abc", { me: null });
  expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
  expect(where()).toBe("/reset-password?token=abc");
  expect(screen.getByTestId("auth-form-region")).toContainElement(screen.getByTestId("auth-card"));
  expect(screen.queryByTestId("rail")).toBeNull();
});

it("a deep link ends on the intended page after signing in", async () => {
  boot("/board?view=x", { me: null });
  await signIn();
  await screen.findByTestId("logout");
  expect(where()).toBe("/board?view=x");
  expect(screen.queryByTestId("auth-card")).toBeNull();
  expect(screen.getByRole("link", { name: "Profile, Ada" })).toBeInTheDocument();
});

it("signed in, /login goes to the next page it was given", async () => {
  boot("/login?next=%2Fboard%3Fview%3Dx");
  await screen.findByTestId("logout");
  expect(where()).toBe("/board?view=x");
  expect(screen.queryByTestId("auth-card")).toBeNull();
});

it("signed in, /login without a usable next goes to the list, and so does /signup", async () => {
  boot("/login?next=https%3A%2F%2Fevil.example%2F");
  await screen.findByTestId("logout");
  expect(where()).toBe("/");
  cleanup();
  boot("/signup");
  await screen.findByTestId("logout");
  expect(where()).toBe("/");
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
