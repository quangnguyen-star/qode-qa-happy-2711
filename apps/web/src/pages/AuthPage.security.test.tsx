import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import AuthPage from "./AuthPage";

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "matchMedia");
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
  const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function stubPointer(kind: "fine" | "coarse") {
  window.matchMedia = ((query: string) => ({
    matches: query === `(pointer: ${kind})`,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

async function fillAndSubmit(email = "qa+a@example.com", typed = "whatever") {
  await userEvent.type(screen.getByTestId("email"), email);
  await userEvent.type(screen.getByTestId("password"), typed);
  const confirm = screen.queryByTestId("confirm-password");
  if (confirm) await userEvent.type(confirm, typed);
  await userEvent.click(screen.getByTestId("submit"));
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

test("the eye button sits inside the password field, is not a submit, and never clears or submits the value", async () => {
  const fetchMock = stubFetch(200, {});
  setup("login");
  const input = screen.getByTestId("password") as HTMLInputElement;
  const eye = screen.getByRole("button", { name: "Show password" });
  expect(eye.getAttribute("type")).toBe("button");
  expect(input.parentElement?.contains(eye)).toBe(true);
  await userEvent.click(eye);
  expect(screen.queryByText("Password is required")).toBeNull();
  await userEvent.type(input, "secret-value");
  await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(input.value).toBe("secret-value");
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.queryByText("Email is required")).toBeNull();
});

test("Enter in a field submits the form, and a pasted value is sent as is", async () => {
  const fetchMock = stubFetch(401, { error: "no" });
  const pasted = "pasted-value-1";
  setup("login");
  await userEvent.click(screen.getByTestId("email"));
  await userEvent.paste("qa+paste@example.com");
  await userEvent.click(screen.getByTestId("password"));
  await userEvent.paste(pasted);
  await userEvent.keyboard("{Enter}");
  expect(await screen.findByText("That email and password do not match. Check them and try again.")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(sent.email).toBe("qa+paste@example.com");
  expect(sent.password).toBe(pasted);
});

test("email takes focus on load for a fine pointer when nothing else has focus", () => {
  stubPointer("fine");
  setup("login");
  expect(document.activeElement).toBe(screen.getByTestId("email"));
  expect(screen.getByTestId("email").getAttribute("name")).toBe("email");
  expect(screen.getByTestId("password").getAttribute("name")).toBe("password");
});

test("email does not take focus on a coarse pointer, nor when something else already has it", () => {
  stubPointer("coarse");
  const { unmount } = setup("login");
  expect(document.activeElement).toBe(document.body);
  unmount();

  stubPointer("fine");
  const other = document.createElement("button");
  document.body.append(other);
  other.focus();
  setup("login");
  expect(document.activeElement).toBe(other);
  other.remove();
});

test("forgot password always shows the generic confirmation, even when the request fails", async () => {
  stubFetch(500, { error: "boom" });
  setup("login");
  await userEvent.click(screen.getByRole("link", { name: "Forgot password?" }));
  await userEvent.type(screen.getByTestId("email"), "qa+nobody@example.com");
  await userEvent.click(screen.getByTestId("submit"));
  const sent = await screen.findByTestId("forgot-sent");
  expect(sent.textContent).toBe("If that email has an account, a reset link is on its way.");
  expect(sent.classList.contains("auth-sent")).toBe(true);
  expect(screen.queryByTestId("email")).toBeNull();
});

test("a 429 shows the retry time in minutes, without a Retry button", async () => {
  stubFetch(429, { error: "Rate limited", retryAfterSec: 600 });
  setup("login");
  await fillAndSubmit();
  expect(await screen.findByText("Too many attempts, try again in 10 min")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
});

test("a 401 shows the generic credentials message near the form and keeps the email", async () => {
  stubFetch(401, { error: "Invalid email or password" });
  setup("login");
  await fillAndSubmit();
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("That email and password do not match. Check them and try again.");
  expect(alert.textContent).not.toContain("connection");
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  expect((screen.getByTestId("email") as HTMLInputElement).value).toBe("qa+a@example.com");
  expect(alert.closest("form")).not.toBeNull();
});

test("a 409 on sign up keeps its message", async () => {
  stubFetch(409, { error: "exists" });
  setup("signup", "/signup");
  await fillAndSubmit("qa+a@example.com", "longenough1");
  expect(await screen.findByText("An account with this email already exists. Log in instead.")).toBeTruthy();
});

test("a network error shows a distinct connection message, and Retry resubmits the same credentials", async () => {
  const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockReturnValue(new Promise(() => undefined));
  vi.stubGlobal("fetch", fetchMock);
  setup("login");
  await fillAndSubmit();
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Connection problem");
  expect(alert.textContent).not.toContain("do not match");
  expect((screen.getByTestId("email") as HTMLInputElement).value).toBe("qa+a@example.com");
  await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual(JSON.parse(fetchMock.mock.calls[0][1].body));
  expect(await screen.findByRole("button", { name: "Logging in…" })).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a 5xx is the connection message too", async () => {
  stubFetch(503, { error: "down" });
  setup("login");
  await fillAndSubmit();
  expect((await screen.findByRole("alert")).textContent).toContain("Connection problem");
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
});

test("pending submit shows a spinner and progress text, keeps one button, and ignores a second submit", async () => {
  const fetchMock = vi.fn().mockReturnValue(new Promise(() => undefined));
  vi.stubGlobal("fetch", fetchMock);
  setup("login");
  const submit = screen.getByTestId("submit") as HTMLButtonElement;
  expect(submit.querySelector(".af-spin")).toBeNull();
  await fillAndSubmit();
  const pending = await screen.findByRole("button", { name: "Logging in…" });
  expect(pending).toBe(submit);
  expect((pending as HTMLButtonElement).disabled).toBe(true);
  expect(pending.querySelector(".af-spin")?.getAttribute("aria-hidden")).toBe("true");
  expect(pending.classList.contains("af-submit")).toBe(true);
  const form = pending.closest("form") as HTMLFormElement;
  expect(within(form).getByRole("status").textContent).toBe("Logging in…");
  fireEvent.submit(form);
  await userEvent.click(pending);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("sign up pending reads Creating account…", async () => {
  vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => undefined)));
  setup("signup", "/signup");
  await fillAndSubmit("qa+a@example.com", "longenough1");
  expect(await screen.findByRole("button", { name: "Creating account…" })).toBeTruthy();
});

test("?signedout=1 shows the Signed out toast", () => {
  setup("login", "/login?signedout=1");
  expect(screen.getByTestId("toast").textContent).toContain("Signed out");
  expect(screen.queryByTestId("session-expired")).toBeNull();
});

test("?expired=1 shows the inline notice in the form, not a toast", () => {
  setup("login", "/login?expired=1");
  const notice = within(screen.getByTestId("auth-card")).getByText("Session expired. Log in again.");
  expect(notice.getAttribute("role")).toBe("status");
  expect(notice.closest("form")).toBeNull();
  expect(screen.getByTestId("auth-card").contains(notice)).toBe(true);
  expect(screen.queryByTestId("toast")).toBeNull();
});

test("no expiry notice on a plain login, on sign up, or once a failure replaces it", async () => {
  const view = setup("login", "/login");
  expect(screen.queryByText("Session expired. Log in again.")).toBeNull();
  view.unmount();

  setup("signup", "/signup?expired=1");
  expect(screen.queryByText("Session expired. Log in again.")).toBeNull();
});

test("the expiry notice gives way to the failure message after a rejected log in", async () => {
  stubFetch(401, { error: "no" });
  setup("login", "/login?expired=1&next=%2Fboard");
  expect(screen.getByText("Session expired. Log in again.")).toBeTruthy();
  await fillAndSubmit();
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("Session expired. Log in again.")).toBeNull();
});

test("the tab title follows the form shown", async () => {
  const view = setup("login");
  expect(document.title).toBe("Log in - qa-happy-2711");
  view.unmount();
  setup("signup", "/signup");
  expect(document.title).toBe("Create account - qa-happy-2711");
});
