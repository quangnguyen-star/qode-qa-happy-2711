import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "@/lib/api";
import SettingsPage from "./SettingsPage";

afterEach(() => vi.restoreAllMocks());

const row = { id: "k1", name: "laptop", prefix: "tdk_ab12", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null };

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SettingsPage />
    </QueryClientProvider>,
  );
}

test("lists keys with prefix and Never for unused keys, plus the MCP URL", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValue([row]);
  setup();
  expect((await screen.findByTestId("api-key-prefix-k1")).textContent).toBe("tdk_ab12");
  expect(screen.getByTestId("api-key-last-used-k1").textContent).toContain("Never");
  expect(screen.getByTestId("mcp-url").textContent).toBe(`${window.location.origin}/mcp`);
});

test("rejects an empty name without calling the api", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValue([]);
  const create = vi.spyOn(api, "createApiKey");
  setup();
  await userEvent.click(await screen.findByTestId("api-key-create"));
  expect(screen.getByRole("alert").textContent).toContain("1–60");
  expect(create).not.toHaveBeenCalled();
});

test("creating a key shows it once with the notice", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValue([]);
  vi.spyOn(api, "createApiKey").mockResolvedValue({ ...row, key: "tdk_secretvalue" });
  setup();
  await userEvent.type(await screen.findByTestId("api-key-name"), "laptop");
  await userEvent.click(screen.getByTestId("api-key-create"));
  expect((await screen.findByTestId("api-key-value")).textContent).toBe("tdk_secretvalue");
  expect(screen.getByTestId("api-key-notice").textContent).toContain("won't be shown again");
});

test("revoke asks for confirmation and calls the api only when confirmed", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValueOnce([row]).mockResolvedValue([]);
  const del = vi.spyOn(api, "deleteApiKey").mockResolvedValue(undefined);
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  setup();
  const button = await screen.findByTestId("api-key-revoke-k1");
  await userEvent.click(button);
  expect(del).not.toHaveBeenCalled();
  await userEvent.click(button);
  await waitFor(() => expect(del).toHaveBeenCalledWith("k1"));
  await waitFor(() => expect(screen.queryByTestId("api-key-row-k1")).toBeNull());
  expect(confirm).toHaveBeenCalledTimes(2);
});
