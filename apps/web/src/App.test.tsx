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

function boot(path: string) {
  window.history.replaceState({}, "", path);
  const me = { id: "u1", email: "a@example.com", displayName: "Ada" };
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith("/me")) return new Response(JSON.stringify(me), { status: 200 });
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
