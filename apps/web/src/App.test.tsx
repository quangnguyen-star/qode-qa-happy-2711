import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import App from "./App";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

const ME = { id: "u1", email: "a@example.com", displayName: "Ada" };

/** `me: null` answers /me with a 401 (signed out); `gate` holds the /me answer back to simulate a slow reload. */
function boot(path: string, opts: { me?: typeof ME | null; gate?: Promise<void> } = {}) {
  window.history.replaceState({}, "", path);
  const me = opts.me === undefined ? ME : opts.me;
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith("/me")) {
        await opts.gate;
        return me ? new Response(JSON.stringify(me), { status: 200 }) : new Response("{}", { status: 401 });
      }
      if (url.includes("logout")) return new Response("{}", { status: 200 });
      return new Response("[]", { status: 200 });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </QueryClientProvider>,
  );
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

it("signed out, the login page sits in the centred card with no rail or band", async () => {
  boot("/login", { me: null });
  expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveClass("auth-card", "frame");
  expect(screen.queryByTestId("rail")).toBeNull();
  expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
  expect(screen.queryByTestId("bell")).toBeNull();
});

it("signed in, the page renders in the attached panel under the band", async () => {
  boot("/settings");
  await screen.findByTestId("logout");
  expect(screen.getByRole("main")).toHaveClass("att-bot");
  expect(screen.getByRole("main")).not.toHaveClass("auth-card");
  expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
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
  release();
  await screen.findByTestId("logout");
  expect(screen.getByRole("main")).not.toHaveClass("auth-card");
});
