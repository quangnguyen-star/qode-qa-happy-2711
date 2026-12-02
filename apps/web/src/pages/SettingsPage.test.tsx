import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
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
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <SettingsPage />
      </ToastProvider>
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
  expect(screen.getByText(/1–60/).textContent).toContain("Enter a key name");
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

test("empty list says how to create a key and offers no button of its own", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValue([]);
  setup();
  const empty = await screen.findByTestId("api-keys-empty");
  expect(within(empty).getByRole("heading", { name: "No API keys yet" })).toBeTruthy();
  expect(empty.textContent).toContain("Name a key above and choose Create key to connect an MCP client.");
  expect(within(empty).queryByRole("button")).toBeNull();
  expect(screen.queryByRole("button", { name: "Create a key" })).toBeNull();
});

test("the API keys and Workflow sections share one card under the page heading", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValue([row]);
  const { container } = setup();
  await screen.findByTestId("api-key-row-k1");
  const cards = container.querySelectorAll(".card");
  expect(cards).toHaveLength(1);
  const card = cards[0] as HTMLElement;
  expect(within(card).getByRole("heading", { level: 1, name: "Settings" })).toBeTruthy();
  expect(within(card).getByRole("heading", { level: 2, name: "API keys" })).toBeTruthy();
  expect(within(card).getByRole("heading", { level: 2, name: "Workflow" })).toBeTruthy();
  expect(within(card).getByTestId("workflow-link").getAttribute("href")).toBe("/workflow");
});

test("a new key is copied from the created-key box with a copy glyph on the button", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  vi.spyOn(api, "listApiKeys").mockResolvedValue([]);
  vi.spyOn(api, "createApiKey").mockResolvedValue({ ...row, key: "tdk_secretvalue" });
  setup();
  await userEvent.type(await screen.findByTestId("api-key-name"), "laptop");
  await userEvent.click(screen.getByTestId("api-key-create"));
  const copy = await screen.findByTestId("api-key-copy");
  expect(copy.querySelector('[data-icon="content_copy"]')).not.toBeNull();
  await userEvent.click(copy);
  expect(writeText).toHaveBeenCalledWith("tdk_secretvalue");
  expect((await screen.findByTestId("api-key-copied")).textContent).toBe("Copied");
});

test("revoke asks in the destructive confirm dialog, then deletes at once with no Undo", async () => {
  const list = vi.spyOn(api, "listApiKeys").mockResolvedValue([row]);
  const del = vi.spyOn(api, "deleteApiKey").mockImplementation(async () => {
    list.mockResolvedValue([]);
  });
  setup();
  await userEvent.click(await screen.findByTestId("api-key-revoke-k1"));
  expect(del).not.toHaveBeenCalled();
  const dialog = await screen.findByRole("alertdialog", { name: 'Revoke key "laptop"?' });
  expect(dialog).toHaveAccessibleDescription("Anything using this key will stop working. This cannot be undone.");
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
  await userEvent.click(within(dialog).getByRole("button", { name: "Revoke" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await waitFor(() => expect(del).toHaveBeenCalledWith("k1"));
  await waitFor(() => expect(screen.queryByTestId("api-key-row-k1")).toBeNull());
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

test("cancelling the revoke dialog keeps the key", async () => {
  vi.spyOn(api, "listApiKeys").mockResolvedValue([row]);
  const del = vi.spyOn(api, "deleteApiKey").mockResolvedValue(undefined);
  setup();
  await userEvent.click(await screen.findByTestId("api-key-revoke-k1"));
  await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByTestId("api-key-row-k1")).toBeTruthy();
  expect(del).not.toHaveBeenCalled();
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
  await waitFor(() => expect(screen.getByTestId("mcp-tools-error").textContent).toContain("Could not load tools"));
});

test("shows the Connect Claude guide without a key and copies the exact URL", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  vi.spyOn(api, "listApiKeys").mockResolvedValue([]);
  setup();
  const guide = await screen.findByTestId("connect-claude");
  expect(guide.querySelectorAll("ol > li")).toHaveLength(3);
  expect(screen.getByTestId("mcp-auth-hint").textContent).toBe("Authorization: Bearer <key>");
  expect(screen.getByTestId("connect-claude-help").getAttribute("href")).toBe("/help#help-api-keys");
  await userEvent.click(screen.getByTestId("copy-mcp-url"));
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/mcp`);
  expect(screen.getByTestId("copy-mcp-url-status").textContent).toBe("Copied");
});
