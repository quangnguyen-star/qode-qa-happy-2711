import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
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
});

test("a 400 shows the invalid-link message", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "bad" }), { status: 400 })));
  setup();
  await userEvent.type(screen.getByTestId("password"), "longenough1");
  await userEvent.click(screen.getByTestId("submit"));
  expect(await screen.findByText(/invalid or has expired/)).toBeTruthy();
});
