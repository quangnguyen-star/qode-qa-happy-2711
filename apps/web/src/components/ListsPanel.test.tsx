import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { ListsPanel } from "./ListsPanel";

afterEach(() => vi.unstubAllGlobals());

const list = { id: "l1", name: "Work", createdAt: "2026-01-01T00:00:00Z", shareCount: 0 };

function setup(handler: (path: string, init?: RequestInit) => Response, onSelect: (id: string | null) => void = () => {}) {
  const fetchMock = vi.fn().mockImplementation(async (p: string, i?: RequestInit) => handler(p, i));
  vi.stubGlobal("fetch", fetchMock);
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <ListsPanel selected={null} onSelect={onSelect} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return Object.assign(fetchMock, { unmount: view.unmount });
}

const openNewList = () => userEvent.click(screen.getByRole("button", { name: "New list" }));

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

test("creating a list POSTs its name, closes the form, selects the new list and says so", async () => {
  const onSelect = vi.fn();
  const fetchMock = setup((_p, i) => ok(i?.method === "POST" ? list : []), onSelect);
  await openNewList();
  await userEvent.type(screen.getByTestId("new-list-name"), "Work");
  await userEvent.click(screen.getByTestId("new-list-submit"));
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/lists",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "Work" }) }),
    ),
  );
  await vi.waitFor(() => expect(screen.queryByTestId("new-list-name")).toBeNull());
  expect(screen.getByRole("button", { name: "New list" })).toBeInTheDocument();
  expect(onSelect).toHaveBeenCalledWith("l1");
  expect(await screen.findByText('List "Work" created')).toBeInTheDocument();
});

test("a name that is already a list is refused client-side, whatever its case", async () => {
  const fetchMock = setup(() => ok([list]));
  await screen.findByText("Work");
  await openNewList();
  await userEvent.type(screen.getByTestId("new-list-name"), " work ");
  await userEvent.click(screen.getByTestId("new-list-submit"));
  expect(await screen.findByText('A list named "work" already exists')).toBeInTheDocument();
  expect(screen.getByTestId("new-list-name")).toHaveAttribute("aria-invalid", "true");
  expect(fetchMock).not.toHaveBeenCalledWith("/api/lists", expect.objectContaining({ method: "POST" }));
});

test("New list is a button that reveals the name field, Create and Cancel", async () => {
  setup(() => ok([]));
  expect(screen.queryByTestId("new-list-name")).toBeNull();
  expect(screen.queryByTestId("new-list-submit")).toBeNull();
  await openNewList();
  const input = screen.getByTestId("new-list-name");
  expect(input).toHaveFocus();
  expect(input).toHaveAccessibleName("New list name");
  expect(input).toHaveAttribute("placeholder", "List name");
  expect(screen.getByTestId("new-list-submit")).toHaveTextContent("Create");
  expect(screen.queryByRole("button", { name: "New list" })).toBeNull();
});

test("Cancel closes the New list form and drops what was typed", async () => {
  setup(() => ok([]));
  await openNewList();
  await userEvent.type(screen.getByTestId("new-list-name"), "Draft");
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByTestId("new-list-name")).toBeNull();
  await openNewList();
  expect(screen.getByTestId("new-list-name")).toHaveValue("");
});

test("Escape closes the New list form and hands focus back to the New list button", async () => {
  setup(() => ok([]));
  await openNewList();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByTestId("new-list-name")).toBeNull();
  expect(screen.getByRole("button", { name: "New list" })).toHaveFocus();
});

test("Create with no name shows the error, sends nothing and keeps the form open", async () => {
  const fetchMock = setup(() => ok([]));
  await openNewList();
  await userEvent.click(screen.getByTestId("new-list-submit"));
  expect(await screen.findByText("List name is required")).toBeInTheDocument();
  expect(screen.getByTestId("new-list-name")).toHaveAttribute("aria-invalid", "true");
  expect(fetchMock).not.toHaveBeenCalledWith("/api/lists", expect.objectContaining({ method: "POST" }));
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
  expect(screen.getByTestId("list-menu")).toHaveClass("pop");
  expect(screen.getByTestId("list-menu-delete")).toHaveClass("mi", "danger");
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

test("the share popover opens inside its list's item and closes on Escape", async () => {
  setup((p) => ok(p === "/api/lists" ? [list] : []));
  await userEvent.click(await screen.findByTestId("list-menu-toggle-l1"));
  await userEvent.click(await screen.findByRole("menuitem", { name: 'Share list "Work"' }));
  const popover = await screen.findByTestId("share-popover");
  expect(popover).toHaveClass("pop", "pad");
  expect(screen.getByTestId("list-item")).toContainElement(popover);
  expect(screen.getByText("Not shared with anyone")).toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByTestId("share-popover")).toBeNull();
});

test("Delete asks first, and Cancel keeps the list and sends nothing", async () => {
  const fetchMock = setup(() => ok([list]));
  await userEvent.click(await screen.findByTestId("list-menu-toggle-l1"));
  await userEvent.click(screen.getByTestId("list-menu-delete"));
  const dialog = await screen.findByRole("alertdialog", { name: 'Delete List "Work"?' });
  expect(dialog).toBeInTheDocument();
  expect(screen.queryByRole("menu")).toBeNull();
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("button", { name: "Work" })).toBeInTheDocument();
  expect(screen.getByTestId("list-menu-toggle-l1")).toHaveFocus();
  fetchMock.unmount();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/lists/l1", expect.objectContaining({ method: "DELETE" }));
});

test("Escape on the delete dialog cancels it", async () => {
  setup(() => ok([list]));
  await userEvent.click(await screen.findByTestId("list-menu-toggle-l1"));
  await userEvent.click(screen.getByTestId("list-menu-delete"));
  await screen.findByRole("alertdialog");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("button", { name: "Work" })).toBeInTheDocument();
});

test("confirming Delete hides the list and deletes it when the Undo window ends", async () => {
  const onSelect = vi.fn();
  const fetchMock = setup(() => ok([list]), onSelect);
  await userEvent.click(await screen.findByTestId("list-menu-toggle-l1"));
  await userEvent.click(screen.getByTestId("list-menu-delete"));
  await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await vi.waitFor(() => expect(screen.queryByTestId("list-item")).toBeNull());
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/lists/l1", expect.objectContaining({ method: "DELETE" }));
  fetchMock.unmount();
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith("/api/lists/l1", expect.objectContaining({ method: "DELETE" })),
  );
});
