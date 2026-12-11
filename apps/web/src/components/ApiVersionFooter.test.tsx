import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApiVersionFooter } from "./ApiVersionFooter";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiVersionFooter />
    </QueryClientProvider>,
  );
}

test("shows the version the API reports", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ version: "1.0.0" }), { status: 200 }));
  setup(fetchMock);
  expect((await screen.findByTestId("api-version")).textContent).toBe("API version 1.0.0");
  expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/version");
});

test("shows nothing while the request is in flight", () => {
  setup(vi.fn().mockReturnValue(new Promise(() => undefined)));
  expect(screen.queryByTestId("api-version")).toBeNull();
});

test("says so plainly when the request fails", async () => {
  setup(vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "boom" }), { status: 500 })));
  expect((await screen.findByTestId("api-version")).textContent).toBe("API version unavailable");
});

test("says so plainly when the server cannot be reached", async () => {
  setup(vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
  expect((await screen.findByTestId("api-version")).textContent).toBe("API version unavailable");
});

test("does not show a made-up version when the body is not the contract", async () => {
  setup(vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200 })));
  expect((await screen.findByTestId("api-version")).textContent).toBe("API version unavailable");
});
