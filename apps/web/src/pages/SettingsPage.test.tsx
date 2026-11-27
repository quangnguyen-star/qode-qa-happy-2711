import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "@/lib/api";
import SettingsPage from "./SettingsPage";

afterEach(() => vi.restoreAllMocks());

const row = { id: "k1", name: "laptop", prefix: "tdk_ab12", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null };

const tool = {
  name: "add_comment",
  description: "Add a comment to a todo.",
  parameters: { type: "object", properties: { todoId: { type: "string" }, body: { type: "string" } }, required: ["todoId"] },
};

function setup() {
  if (!vi.isMockFunction(api.listMcpTools)) vi.spyOn(api, "listMcpTools").mockResolvedValue([]);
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

test("Tools section lists each tool with description and parameters", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValue([]);
  vi.spyOn(api, "listMcpTools").mockResolvedValue([tool]);
  setup();
  expect((await screen.findByTestId("mcp-tool-name-add_comment")).textContent).toBe("add_comment");
  expect(screen.getByTestId("mcp-tool-description-add_comment").textContent).toBe("Add a comment to a todo.");
  expect(screen.getByTestId("mcp-tool-param-add_comment-todoId").textContent).toContain("string (required)");
  expect(screen.getByTestId("mcp-tool-param-add_comment-body").textContent).toContain("string (optional)");
});

test("Tools section shows empty and error states", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValue([]);
  const spy = vi.spyOn(api, "listMcpTools").mockResolvedValue([]);
  setup();
  expect((await screen.findByTestId("mcp-tools-empty")).textContent).toContain("No tools");
  spy.mockRejectedValue(new Error("boom"));
  cleanup();
  setup();
  await waitFor(() => expect(screen.getByTestId("mcp-tools-error").textContent).toContain("boom"));
});
