import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import ResetPasswordPage from "./ResetPasswordPage";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

function setup() {
  window.history.replaceState({}, "", "/reset-password?token=abc123");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ResetPasswordPage />
    </QueryClientProvider>,
  );
}

test("submits the token from the URL with the new password", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  setup();
  await userEvent.type(screen.getByTestId("password"), "longenough1");
  await userEvent.click(screen.getByTestId("submit"));
  expect(await screen.findByTestId("reset-done")).toBeTruthy();
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/auth/reset");
  const sent = JSON.parse(init.body);
  expect(sent.token).toBe("abc123");
  expect(sent.password).toBe("longenough1");
  expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe("/login");
});

test("the form has a visible label, new-password autocomplete, the hint and the eye button", async () => {
  setup();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Choose a new password");
  expect(document.title).toBe("Choose a new password - qa-happy-2711");
  const input = screen.getByLabelText("New password");
  expect(input).toBe(screen.getByTestId("password"));
  expect(input.getAttribute("autocomplete")).toBe("new-password");
  expect(screen.getByText("At least 8 characters")).toBeTruthy();
  await userEvent.type(input, "longenough1");
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(input.getAttribute("type")).toBe("text");
  expect((input as HTMLInputElement).value).toBe("longenough1");
  expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe("/login");
});

test("a short password is flagged under the field and takes focus without calling the API", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  setup();
  await userEvent.type(screen.getByTestId("password"), "short");
  await userEvent.click(screen.getByTestId("submit"));
  expect(screen.getByText("At least 8 characters", { selector: ".err" })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByTestId("password"));
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a 400 shows the invalid-link message in the form, without a Retry button", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "bad" }), { status: 400 })));
  setup();
  await userEvent.type(screen.getByTestId("password"), "longenough1");
  await userEvent.click(screen.getByTestId("submit"));
  expect(await screen.findByText(/invalid or has expired/)).toBeTruthy();
  expect(screen.getByTestId("auth-card").contains(screen.getByRole("alert"))).toBe(true);
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
});

test("a network error shows the connection message and Retry sends the reset again", async () => {
  const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  setup();
  await userEvent.type(screen.getByTestId("password"), "longenough1");
  await userEvent.click(screen.getByTestId("submit"));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Connection problem");
  await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
  expect(await screen.findByTestId("reset-done")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const sent = JSON.parse(fetchMock.mock.calls[1][1].body);
  expect(sent.token).toBe("abc123");
  expect(sent.password).toBe("longenough1");
});

test("pending shows a spinner and Resetting…, disabled", async () => {
  vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => undefined)));
  setup();
  await userEvent.type(screen.getByTestId("password"), "longenough1");
  await userEvent.click(screen.getByTestId("submit"));
  const pending = (await screen.findByRole("button", { name: "Resetting…" })) as HTMLButtonElement;
  expect(pending.disabled).toBe(true);
  expect(pending.querySelector(".af-spin")).not.toBeNull();
});
