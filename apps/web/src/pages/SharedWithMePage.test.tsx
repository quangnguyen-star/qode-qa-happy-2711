import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import SharedWithMePage from "./SharedWithMePage";

afterEach(() => vi.unstubAllGlobals());

test("lists shared lists with owner email and opens one read-only", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (p: string) => {
      const body =
        p === "/api/shared-lists"
          ? [{ id: "s1", name: "Groceries", ownerEmail: "owner@test.dev" }]
          : [{ id: "t1", title: "Milk", done: false, createdAt: "x", dueDate: null, startDate: null }];
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SharedWithMePage />
    </QueryClientProvider>,
  );
  const item = await screen.findByTestId("shared-list-item");
  expect(item.textContent).toContain("owner@test.dev");
  await userEvent.click(screen.getByRole("button", { name: "Groceries" }));
  expect(await screen.findByText("Milk")).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByTestId("todo-delete")).toBeNull();
  expect(screen.queryByTestId("todo-move")).toBeNull();
  expect(screen.queryByTestId("todo-due-date")).toBeNull();
});

test("shows a shared todo's note rendered and read-only", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (p: string) => {
      const body =
        p === "/api/shared-lists"
          ? [{ id: "s1", name: "Groceries", ownerEmail: "owner@test.dev" }]
          : [
              { id: "t1", title: "Milk", done: false, createdAt: "x", dueDate: null, startDate: null, note: "**fresh**" },
              { id: "t2", title: "Eggs", done: false, createdAt: "x", dueDate: null, startDate: null, note: null },
            ];
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SharedWithMePage />
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Groceries" }));
  await screen.findByText("Milk");
  expect(screen.getAllByTestId("todo-note")).toHaveLength(1);
  expect(screen.getByText("fresh").tagName).toBe("STRONG");
  expect(screen.queryByTestId("todo-note-edit")).toBeNull();
  expect(screen.queryByTestId("todo-note-input")).toBeNull();
});
