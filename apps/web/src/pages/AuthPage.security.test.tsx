import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import AuthPage from "./AuthPage";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

function setup(mode: "login" | "signup", path = "/login") {
  window.history.replaceState({}, "", path);
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <AuthPage mode={mode} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

test.each(["login", "signup"] as const)("%s: show/hide password swaps type, name and aria-pressed", async (mode) => {
  setup(mode, `/${mode}`);
  const input = screen.getByTestId("password");
  const show = screen.getByRole("button", { name: "Show password" });
  expect(show.getAttribute("aria-pressed")).toBe("false");
  expect(input.getAttribute("type")).toBe("password");
  await userEvent.click(show);
  const hide = screen.getByRole("button", { name: "Hide password" });
  expect(hide.getAttribute("aria-pressed")).toBe("true");
  expect(input.getAttribute("type")).toBe("text");
  await userEvent.click(hide);
  expect(input.getAttribute("type")).toBe("password");
});

test("email is focused on load and inputs carry name attributes", () => {
  setup("login");
  expect(document.activeElement).toBe(screen.getByTestId("email"));
  expect(screen.getByTestId("email").getAttribute("name")).toBe("email");
  expect(screen.getByTestId("password").getAttribute("name")).toBe("password");
});

test("forgot password always shows the generic confirmation, even when the request fails", async () => {
  stubFetch(500, { error: "boom" });
  setup("login");
  await userEvent.click(screen.getByRole("button", { name: "Forgot password" }));
  await userEvent.type(screen.getByTestId("email"), "qa+nobody@example.com");
  await userEvent.click(screen.getByTestId("submit"));
  expect((await screen.findByTestId("forgot-sent")).textContent).toBe(
    "If that email has an account, we sent a link",
  );
});

test("a 429 shows the retry time in minutes", async () => {
  stubFetch(429, { error: "Rate limited", retryAfterSec: 600 });
  setup("login");
  await userEvent.type(screen.getByTestId("email"), "qa+a@example.com");
  await userEvent.type(screen.getByTestId("password"), "whatever");
  await userEvent.click(screen.getByTestId("submit"));
  expect(await screen.findByText("Too many attempts, try again in 10 min")).toBeTruthy();
});

test("pending submit shows progress text and is disabled", async () => {
  vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => undefined)));
  setup("login");
  await userEvent.type(screen.getByTestId("email"), "qa+a@example.com");
  await userEvent.type(screen.getByTestId("password"), "whatever");
  await userEvent.click(screen.getByTestId("submit"));
  const submit = await screen.findByRole("button", { name: "Logging in…" });
  expect((submit as HTMLButtonElement).disabled).toBe(true);
});

test("?signedout=1 shows the Signed out toast", () => {
  setup("login", "/login?signedout=1");
  expect(screen.getByTestId("toast").textContent).toContain("Signed out");
});

test("?expired=1 shows the session expired toast", () => {
  setup("login", "/login?expired=1");
  expect(screen.getByTestId("toast").textContent).toContain("Session expired, log in again");
});
