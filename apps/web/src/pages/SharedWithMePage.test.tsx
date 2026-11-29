import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import SharedWithMePage from "./SharedWithMePage";

afterEach(() => vi.unstubAllGlobals());

const todo = { createdAt: "x", dueDate: null, startDate: null };

function stubShared(
  lists: { id: string; name: string; ownerEmail: string }[],
  todosByList: Record<string, unknown[]>,
) {
  const fetch = vi.fn().mockImplementation(async (p: string) => {
    if (p === "/api/shared-lists") return new Response(JSON.stringify(lists), { status: 200 });
    const id = /^\/api\/shared-lists\/([^/]+)\/todos$/.exec(p)?.[1] ?? "";
    return new Response(JSON.stringify(todosByList[id] ?? []), { status: 200 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SharedWithMePage />
    </QueryClientProvider>,
  );
}

test("lists shared lists with owner email and opens one read-only", async () => {
  stubShared([{ id: "s1", name: "Groceries", ownerEmail: "owner@test.dev" }], {
    s1: [{ id: "t1", title: "Milk", done: false, ...todo }],
  });
  renderPage();
  const item = await screen.findByTestId("shared-list-item");
  expect(item.textContent).toContain("Shared by owner@test.dev");
  await userEvent.click(screen.getByRole("button", { name: /^Groceries/ }));
  expect(await screen.findByText("Milk")).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByTestId("todo-delete")).toBeNull();
  expect(screen.queryByTestId("todo-move")).toBeNull();
  expect(screen.queryByTestId("todo-due-date")).toBeNull();
});

test("a row is an accordion button with the todo count, and the todos open inline under it", async () => {
  stubShared([{ id: "s1", name: "Groceries", ownerEmail: "owner@test.dev" }], {
    s1: [
      { id: "t1", title: "Milk", done: false, ...todo },
      { id: "t2", title: "Eggs", done: true, ...todo },
    ],
  });
  renderPage();
  const row = await screen.findByRole("button", { name: /^Groceries/ });
  expect(await within(row).findByText("2 todos")).toBeTruthy();
  expect(row.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("region", { name: "Todos in Groceries" })).toBeNull();

  await userEvent.click(row);
  expect(row.getAttribute("aria-expanded")).toBe("true");
  const section = screen.getByRole("region", { name: "Todos in Groceries" });
  expect(row.getAttribute("aria-controls")).toBe(section.id);
  expect(screen.getByTestId("shared-list-item").contains(section)).toBe(true);
  expect(within(section).getAllByTestId("shared-todo-item")).toHaveLength(2);
  expect(within(section).getByText("Done")).toBeTruthy();

  await userEvent.click(row);
  expect(row.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("region", { name: "Todos in Groceries" })).toBeNull();
});

test("a count of one is singular and opening a row asks for its todos only once", async () => {
  const fetch = stubShared([{ id: "s1", name: "Groceries", ownerEmail: "owner@test.dev" }], {
    s1: [{ id: "t1", title: "Milk", done: false, ...todo }],
  });
  renderPage();
  const row = await screen.findByRole("button", { name: /^Groceries/ });
  expect(await within(row).findByText("1 todo")).toBeTruthy();
  await userEvent.click(row);
  await screen.findByText("Milk");
  const asked = fetch.mock.calls.filter(([p]) => p === "/api/shared-lists/s1/todos");
  expect(asked).toHaveLength(1);
});

test("opening one row closes the other", async () => {
  stubShared(
    [
      { id: "s1", name: "Groceries", ownerEmail: "owner@test.dev" },
      { id: "s2", name: "Chores", ownerEmail: "other@test.dev" },
    ],
    {
      s1: [{ id: "t1", title: "Milk", done: false, ...todo }],
      s2: [{ id: "t2", title: "Vacuum", done: false, ...todo }],
    },
  );
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: /^Groceries/ }));
  await screen.findByText("Milk");
  await userEvent.click(screen.getByRole("button", { name: /^Chores/ }));
  expect(await screen.findByText("Vacuum")).toBeTruthy();
  expect(screen.queryByText("Milk")).toBeNull();
  expect(screen.getByRole("button", { name: /^Groceries/ }).getAttribute("aria-expanded")).toBe("false");
});

test("shows an empty state when nothing is shared", async () => {
  stubShared([], {});
  renderPage();
  expect(await screen.findByText("Nothing has been shared with you yet")).toBeTruthy();
  expect(screen.queryByTestId("shared-list-item")).toBeNull();
});

test("shows a shared todo's note rendered and read-only", async () => {
  stubShared([{ id: "s1", name: "Groceries", ownerEmail: "owner@test.dev" }], {
    s1: [
      { id: "t1", title: "Milk", done: false, ...todo, note: "**fresh**" },
      { id: "t2", title: "Eggs", done: false, ...todo, note: null },
    ],
  });
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: /^Groceries/ }));
  await screen.findByText("Milk");
  expect(screen.getAllByTestId("todo-note")).toHaveLength(1);
  expect(screen.getByText("fresh").tagName).toBe("STRONG");
  expect(screen.queryByTestId("todo-note-edit")).toBeNull();
  expect(screen.queryByTestId("todo-note-input")).toBeNull();
});
