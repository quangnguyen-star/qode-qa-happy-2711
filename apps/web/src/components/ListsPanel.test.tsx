import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ListsPanel } from "./ListsPanel";

afterEach(() => vi.unstubAllGlobals());

const list = { id: "l1", name: "Work", createdAt: "2026-01-01T00:00:00Z", shareCount: 0 };

function setup(handler: (path: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn().mockImplementation(async (p: string, i?: RequestInit) => handler(p, i));
  vi.stubGlobal("fetch", fetchMock);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ListsPanel selected={null} onSelect={() => {}} />
    </QueryClientProvider>,
  );
  return fetchMock;
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

test("creating a list POSTs its name", async () => {
  const fetchMock = setup((_p, i) => ok(i?.method === "POST" ? list : []));
  await userEvent.type(screen.getByTestId("new-list-name"), "Work");
  await userEvent.click(screen.getByTestId("new-list-submit"));
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/lists",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "Work" }) }),
    ),
  );
});

test("each list is shown as a list-item", async () => {
  setup(() => ok([list]));
  expect(await screen.findAllByTestId("list-item")).toHaveLength(1);
});

test("a successful share shows the single generic message", async () => {
  setup((p, i) => {
    if (p === "/api/lists/l1/shares" && i?.method === "POST") {
      return ok({ message: "If this person has an account, they'll see the list" });
    }
    return ok(p === "/api/lists" ? [list] : []);
  });
  await userEvent.click(await screen.findByTestId("list-menu-toggle-l1"));
  await userEvent.click(await screen.findByRole("menuitem", { name: 'Share list "Work"' }));
  await userEvent.type(screen.getByTestId("share-email"), "nobody@test.dev");
  await userEvent.click(screen.getByTestId("share-submit"));
  expect((await screen.findByTestId("share-notice")).textContent).toBe("If this person has an account, they'll see the list");
});

test("Stop sharing sends DELETE for the recipient", async () => {
  const fetchMock = setup((p) =>
    ok(p === "/api/lists" ? [list] : p === "/api/lists/l1/shares" ? [{ id: "u2", email: "b@test.dev" }] : null),
  );
  await userEvent.click(await screen.findByTestId("list-menu-toggle-l1"));
  await userEvent.click(await screen.findByRole("menuitem", { name: 'Share list "Work"' }));
  await userEvent.click(await screen.findByTestId("share-remove"));
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/lists/l1/shares/u2",
      expect.objectContaining({ method: "DELETE" }),
    ),
  );
});

test("the selected list chip is pressed and marked, and Delete lives in the list menu", async () => {
  setup(() => ok([list]));
  expect((await screen.findByTestId("list-chip-selected")).textContent).toBe("All");
  expect(screen.queryByTestId("list-menu")).toBeNull();
  await userEvent.click(await screen.findByTestId("list-menu-toggle-l1"));
  expect(screen.getByTestId("list-menu")).toBeTruthy();
  expect(screen.getByTestId("list-menu-delete").className).toContain("bg-[var(--color-destructive)]");
});

test("the list menu is keyboard driven, closes on Escape and returns focus", async () => {
  setup(() => ok([list]));
  const toggle = await screen.findByTestId("list-menu-toggle-l1");
  await userEvent.click(toggle);
  const items = await screen.findAllByRole("menuitem");
  expect(items).toHaveLength(3);
  await vi.waitFor(() => expect(items[0]).toHaveFocus());
  await userEvent.keyboard("{ArrowDown}");
  expect(items[1]).toHaveFocus();
  await userEvent.keyboard("{ArrowUp}{ArrowUp}");
  expect(items[2]).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(toggle).toHaveFocus();
});

test("the share popover overlays the chip row and closes on Escape", async () => {
  setup((p) => ok(p === "/api/lists" ? [list] : []));
  await userEvent.click(await screen.findByTestId("list-menu-toggle-l1"));
  await userEvent.click(await screen.findByRole("menuitem", { name: 'Share list "Work"' }));
  const popover = await screen.findByTestId("share-popover");
  expect(popover.className).toContain("absolute");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByTestId("share-popover")).toBeNull();
});
