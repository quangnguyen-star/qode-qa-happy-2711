import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import type { ShellPrefs } from "@/components/shell/Drawer";
import { ShellListProvider, useShellList } from "@/components/shell/ShellContext";
import { ToastProvider } from "@/components/ui/toast";
import { clearDrafts, getDraft } from "@/lib/drafts";
import { openNewTodo, resetNewTodoForTests } from "@/lib/newTodo";
import { resetTodoFilters } from "@/lib/useTodoFilters";
import HomePage from "./HomePage";

afterEach(() => {
  resetTodoFilters();
  clearDrafts();
  resetNewTodoForTests();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

const todo = (over: Record<string, unknown>) => ({
  id: "t1",
  title: "Pay rent",
  done: false,
  createdAt: "2026-01-01T00:00:00Z",
  dueDate: null,
  startDate: null,
  ...over,
});

const STAGES = [
  { id: "s-new", name: "Queued", color: "#999999", position: 0, category: "not_started", allowedNext: null },
  { id: "s-fin", name: "Shipped", color: "#00aa00", position: 1, category: "done", allowedNext: null },
];

function stubFetch(todos: unknown[], lists: unknown[] = [], tags: string[] = [], annotations: unknown[] = []) {
  const fetchMock = vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/annotations?view=list") return new Response(JSON.stringify(annotations), { status: 200 });
    if (path.startsWith("/api/annotations/") && init?.method === "PUT") {
      const saved = { id: "n1", todoId: path.split("/")[3], view: "list", body: JSON.parse(String(init.body)).body, createdAt: "x", updatedAt: "x" };
      return new Response(JSON.stringify(saved), { status: 200 });
    }
    if (path === "/api/lists") return new Response(JSON.stringify(lists), { status: 200 });
    if (path === "/api/stages") return new Response(JSON.stringify(STAGES), { status: 200 });
    if (path === "/api/tags") return new Response(JSON.stringify(tags), { status: 200 });
    if (path === "/api/saved-filters") return new Response("[]", { status: 200 });
    if (path === "/api/version") return new Response(JSON.stringify({ version: "1.0.0" }), { status: 200 });
    const body = init?.method === "PATCH" ? todos[0] : init?.method === "POST" ? todo({}) : todos;
    return new Response(JSON.stringify(body), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const HIDE_DONE: ShellPrefs = { hideDone: true, focus: false, compact: false };
const SHOW_DONE: ShellPrefs = { hideDone: false, focus: false, compact: false };

function setup(todos: unknown[], lists: unknown[] = [], tags: string[] = [], prefs?: ShellPrefs, annotations: unknown[] = []) {
  const fetchMock = stubFetch(todos, lists, tags, annotations);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <ShellListProvider prefs={prefs}>
          <HomePage />
        </ShellListProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return fetchMock;
}

const newTodoButton = async () => screen.findByRole("button", { name: "New todo" });
const openModal = async () => {
  await userEvent.click(await newTodoButton());
  return screen.findByRole("dialog", { name: "New todo" });
};
const subtaskTodo = (over: Record<string, unknown> = {}) =>
  todo({ id: "a", title: "Open", stageId: "s-new", stage: { id: "s-new", name: "Queued", color: "#999999", category: "not_started" }, ...over });
const manyTodos = (n: number) => Array.from({ length: n }, (_, i) => todo({ id: `t${i + 1}`, title: `Todo ${i + 1}` }));

test("list rows show priority and the subtask count only when subtasks exist", async () => {
  setup([
    todo({ id: "a", title: "Alpha", priority: "urgent", subtaskCount: 5, subtasksDone: 2 }),
    todo({ id: "b", title: "Beta" }),
  ]);
  expect((await screen.findByTestId("subtask-progress-a")).textContent).toBe("2/5");
  expect(screen.queryByTestId("subtask-progress-b")).toBeNull();
  expect(screen.getByLabelText('Priority of "Alpha": Urgent')).toBeTruthy();
  expect(screen.getByLabelText('Priority of "Beta": None')).toBeTruthy();
});

test("choosing a priority from the menu sends a PATCH with priority", async () => {
  const fetchMock = setup([todo({ id: "a", title: "Alpha" })]);
  await userEvent.click(await screen.findByLabelText('Priority of "Alpha": None'));
  await userEvent.click(screen.getByLabelText('Set priority of "Alpha" to High'));
  await waitFor(() => {
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(call?.[1].body)).toEqual({ priority: "high" });
  });
});

test("an undone todo with a past date is marked overdue", async () => {
  setup([todo({ dueDate: "2000-01-01" })]);
  const chip = await screen.findByTestId("due-chip");
  expect(within(screen.getByTestId("todo-overdue")).getByTestId("due-chip")).toBe(chip);
  expect(chip.textContent).toMatch(/d overdue$/);
  expect(chip).toHaveClass("pill", "k-overdue");
  expect(screen.queryByTestId("todo-row-end-chip")).toBeNull();
});

test("future, undated and done todos are not overdue", async () => {
  setup([
    todo({ id: "a", dueDate: "2999-01-01" }),
    todo({ id: "b" }),
    todo({ id: "c", dueDate: "2000-01-01", done: true }),
  ]);
  expect(await screen.findAllByTestId("todo-item")).toHaveLength(3);
  const chips = screen.getAllByTestId("due-chip");
  expect(chips).toHaveLength(1);
  expect(chips[0].getAttribute("data-due-kind")).toBe("upcoming");
  expect(screen.queryByText(/d overdue$/)).toBeNull();
  expect(screen.queryByTestId("todo-overdue")).toBeNull();
  expect(screen.getByTestId("quick-overdue").textContent).toBe("Overdue (0)");
});

test("a todo is added through the New todo modal, with a date and without one", async () => {
  const fetchMock = setup([]);
  await screen.findByText("No todos yet");
  expect(screen.queryByTestId("todo-input")).toBeNull();
  await openModal();
  await userEvent.type(screen.getByTestId("todo-input"), "A");
  await userEvent.type(screen.getByTestId("new-todo-due-date"), "2030-05-06");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/todos",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "A", dueDate: "2030-05-06" }) }),
    ),
  );
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "New todo" })).toBeNull());
  await openModal();
  await userEvent.type(screen.getByTestId("todo-input"), "B{Enter}");
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/todos",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "B" }) }),
    ),
  );
});

test("the move select PATCHes listId, and No list sends null", async () => {
  const fetchMock = setup([todo({})], [{ id: "l1", name: "Work", createdAt: "x", shareCount: 0 }]);
  const select = await screen.findByTestId("todo-move");
  await screen.findAllByRole("option", { name: "Work" });
  await userEvent.selectOptions(select, "l1");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/todos/t1",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ listId: "l1" }) }),
  );
  await userEvent.selectOptions(select, "");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/todos/t1",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ listId: null }) }),
  );
});

test("selecting a list fetches only its todos", async () => {
  const fetchMock = setup([todo({})], [{ id: "l1", name: "Work", createdAt: "x", shareCount: 0 }]);
  await userEvent.click(await screen.findByRole("button", { name: "Work" }));
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/todos?listId=l1", expect.anything()));
});

test("a todo with no note shows no note block", async () => {
  setup([todo({})]);
  await screen.findByTestId("todo-item");
  expect(screen.queryByTestId("todo-note")).toBeNull();
});

test("the modal sends the note and the tags when given", async () => {
  const fetchMock = setup([]);
  await screen.findByText("No todos yet");
  await openModal();
  await userEvent.type(screen.getByTestId("todo-input"), "A");
  await userEvent.type(screen.getByTestId("new-todo-note"), "hello");
  await userEvent.type(screen.getByTestId("new-todo-tags"), "Home,work{Enter}");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/todos",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ title: "A", note: "hello", tags: ["home", "work"] }),
      }),
    ),
  );
});

test("no todos with no filters shows the plain empty state", async () => {
  setup([]);
  expect(await screen.findByText("No todos yet")).toBeTruthy();
});

test("an empty filtered result shows No todos match and Clear filters resets", async () => {
  const fetchMock = setup([], [], ["home"]);
  await userEvent.click(await screen.findByTestId("filters-popover-toggle"));
  await userEvent.click(await screen.findByTestId("tag-filter"));
  expect(await screen.findByText("No todos match")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/todos?tags=home", expect.anything());
  await userEvent.click(screen.getByTestId("filters-clear"));
  expect(await screen.findByText("No todos yet")).toBeTruthy();
  expect(screen.queryByTestId("filters-clear")).toBeNull();
  expect(screen.getByTestId("tag-filter").getAttribute("aria-pressed")).toBe("false");
});

test("search is debounced into the request", async () => {
  const fetchMock = setup([]);
  await userEvent.type(await screen.findByTestId("todo-search"), "milk");
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/todos?q=milk", expect.anything()));
});

test("the checkbox is ticked only for Done-category stages and ticking moves to the first Done stage", async () => {
  const stage = (id: string, name: string, category: string) => ({ id, name, color: "#000000", category });
  const fetchMock = setup([
    todo({ id: "a", title: "Open", stageId: "s-new", stage: stage("s-new", "Queued", "not_started") }),
    todo({ id: "b", title: "Closed", stageId: "s-fin", stage: stage("s-fin", "Shipped", "done"), done: true }),
    todo({ id: "c", title: "Dropped", stageId: "s-x", stage: stage("s-x", "Done", "cancelled") }),
  ]);
  const open = (await screen.findByLabelText('Mark "Open" as done')) as HTMLInputElement;
  expect(open.checked).toBe(false);
  expect((screen.getByLabelText('Mark "Closed" as done') as HTMLInputElement).checked).toBe(true);
  expect((screen.getByLabelText('Mark "Dropped" as done') as HTMLInputElement).checked).toBe(false);
  await userEvent.click(open);
  await waitFor(() => {
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(patch?.[1].body as string)).toEqual({ stageId: "s-fin" });
  });
});

test("a refused tick shows the server message", async () => {
  const fetchMock = setup([todo({ id: "a", title: "Open" })]);
  const base = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (path: string, init?: RequestInit) =>
    init?.method === "PATCH"
      ? new Response(JSON.stringify({ error: 'Moving from "Queued" to "Shipped" is not allowed. Allowed moves from "Queued": none.' }), { status: 409 })
      : base(path, init),
  );
  await userEvent.click(await screen.findByLabelText('Mark "Open" as done'));
  expect((await screen.findByRole("alert")).textContent).toContain("is not allowed");
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.queryByText('Marked "Open" done')).toBeNull();
});

test("ticking done with open subtasks asks once and Cancel leaves the todo unchanged", async () => {
  const fetchMock = setup([subtaskTodo({ subtaskCount: 3, subtasksDone: 1 })]);
  const box = (await screen.findByLabelText('Mark "Open" as done')) as HTMLInputElement;
  await userEvent.click(box);
  expect(await screen.findByText("2 subtasks are still open. Mark done anyway?")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(box.checked).toBe(false);
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
});

test("confirming done with one open subtask moves the todo to Done", async () => {
  const fetchMock = setup([subtaskTodo({ subtaskCount: 2, subtasksDone: 1 })]);
  await userEvent.click(await screen.findByLabelText('Mark "Open" as done'));
  expect(await screen.findByText("1 subtask is still open. Mark done anyway?")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Mark done" }));
  await waitFor(() => {
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(patch?.[1].body as string)).toEqual({ stageId: "s-fin" });
  });
});

test("deleting a todo asks first, then hides it with an Undo toast", async () => {
  setup([todo({ id: "a", title: "Gone" })]);
  await userEvent.click(await screen.findByRole("button", { name: 'Delete "Gone"' }));
  const ask = await screen.findByRole("alertdialog");
  expect(within(ask).getByText('Delete "Gone"?')).toBeTruthy();
  await userEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByTestId("todo-item")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: 'Delete "Gone"' }));
  await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByTestId("todo-item")).toBeNull());
  expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
});

test("a row shows checkbox, flag, title, due pill, tags without a hash, progress, move and delete", async () => {
  setup([
    todo({ id: "a", title: "Alpha", priority: "high", dueDate: "2030-05-06", tags: ["home", "work"], subtaskCount: 5, subtasksDone: 2 }),
  ]);
  const row = await screen.findByTestId("todo-row");
  const order = Array.from(row.children).map((el) =>
    el.matches('[data-testid="todo-done"]')
      ? "checkbox"
      : el.querySelector('[data-testid="priority-icon-a"]')
        ? "flag"
        : el.matches('[data-testid="todo-row-open"]')
          ? "body"
          : el.querySelector('[data-testid="annotate-button"]')
            ? "annotate"
            : el.matches('[data-testid="todo-move"]')
              ? "move"
              : el.matches('[data-testid="todo-delete"]')
                ? "delete"
                : "other",
  );
  expect(order).toEqual(["checkbox", "flag", "body", "annotate", "move", "delete"]);
  expect(within(row).getByLabelText('Mark "Alpha" as done')).toHaveClass("ck");
  expect(within(row).getByLabelText('Priority of "Alpha": High')).toHaveClass("flag", "p-high");
  expect(within(row).getByTestId("open-todo-a").className).toContain("lh-ttl");
  expect(within(row).getByTestId("due-chip").textContent).toBe("Due May 6, 2030");
  expect(within(row).getByTestId("todo-row-tag-a-home").textContent).toBe("home");
  expect(within(row).getByTestId("todo-row-tag-a-work")).toHaveClass("tag");
  expect(within(row).getByTestId("todo-row-progress").textContent).toBe("2/5");
  expect(within(row).getByRole("button", { name: 'Delete "Alpha"' })).toHaveAttribute("title", "Delete");
  expect(screen.queryByTestId("todo-due-date")).toBeNull();
  expect(screen.queryByTestId("todo-start-date")).toBeNull();
  expect(screen.queryByLabelText('Planned effort (h) for "Alpha"')).toBeNull();
});

test("each row has an Annotate control that stays in the DOM, and a list note marks only its row", async () => {
  const fetchMock = setup(
    [todo({ id: "a", title: "Alpha" }), todo({ id: "b", title: "Beta" })],
    [],
    [],
    undefined,
    [{ id: "n1", todoId: "a", view: "list", body: "list note", createdAt: "x", updatedAt: "x" }],
  );
  const alpha = await screen.findByRole("button", { name: 'Annotate "Alpha"' });
  const beta = screen.getByRole("button", { name: 'Annotate "Beta"' });
  expect(screen.getAllByTestId("annotate-button")).toHaveLength(2);
  expect(fetchMock.mock.calls.some(([path]) => path === "/api/annotations?view=list")).toBe(true);
  expect(await screen.findAllByTestId("annotation-marker")).toHaveLength(1);
  expect(screen.getByLabelText('Annotation for "Alpha"')).toBeTruthy();
  expect(alpha.closest("[data-no-panel]")).toHaveAttribute("data-annotated");
  expect(beta.closest("[data-no-panel]")).not.toHaveAttribute("data-annotated");
});

test("Annotate on a row saves a list annotation and does not open the panel", async () => {
  const fetchMock = setup([todo({ id: "a", title: "Alpha" })]);
  await userEvent.click(await screen.findByRole("button", { name: 'Annotate "Alpha"' }));
  await userEvent.type(screen.getByLabelText('Annotation text for "Alpha"'), "first thought");
  await userEvent.click(screen.getByRole("button", { name: 'Save annotation for "Alpha"' }));
  await waitFor(() => {
    const put = fetchMock.mock.calls.find(([path, init]) => path === "/api/annotations/a/list" && init?.method === "PUT");
    expect(JSON.parse(put?.[1].body)).toEqual({ body: "first thought" });
  });
  expect(await screen.findByLabelText('Annotation for "Alpha"')).toBeTruthy();
  expect(window.location.search).not.toContain("todo=");
});

test("a done row dims and strikes its title, and an open one does not", async () => {
  setup([
    todo({ id: "a", title: "Late", dueDate: "2000-01-01" }),
    todo({ id: "b", title: "Finished", done: true }),
  ]);
  await screen.findAllByTestId("todo-row");
  const items = screen.getAllByTestId("todo-item");
  const byId = (id: string) => items.find((li) => li.querySelector(`[data-row-id="${id}"]`))!;
  expect(byId("b")).toHaveClass("item", "done");
  expect(byId("a")).not.toHaveClass("done");
  expect(within(byId("b")).getByTestId("open-todo-b").className).toContain("todo-done");
  expect(within(byId("a")).getByTestId("open-todo-a").className).not.toContain("todo-done");
  expect(within(byId("a")).getByTestId("todo-overdue")).toBeTruthy();
});

test("clicking the row opens the panel but clicking the checkbox does not", async () => {
  const fetchMock = setup([todo({ id: "a", title: "Alpha" })]);
  const base = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (path: string, init?: RequestInit) =>
    path === "/api/todos/a" && !init?.method
      ? new Response(JSON.stringify({ error: "Not found" }), { status: 404 })
      : base(path, init),
  );
  await userEvent.click(await screen.findByLabelText('Mark "Alpha" as done'));
  expect(window.location.search).not.toContain("todo=a");
  await userEvent.click(screen.getByTestId("todo-row-open"));
  await waitFor(() => expect(window.location.search).toContain("todo=a"));
});

test("active filters show as chips and Clear all removes them", async () => {
  const fetchMock = setup([], [], ["home"]);
  await userEvent.click(await screen.findByTestId("filters-popover-toggle"));
  await userEvent.click(await screen.findByTestId("tag-filter"));
  await userEvent.click(screen.getByTestId("priority-filter-high"));
  const chips = await screen.findAllByTestId("filter-chip");
  expect(chips.map((c) => c.dataset.filterKey).sort()).toEqual(["priority:high", "tag:home"]);
  await userEvent.click(chips.find((c) => c.dataset.filterKey === "tag:home")!);
  expect(screen.getAllByTestId("filter-chip")).toHaveLength(1);
  await userEvent.click(screen.getByTestId("filters-clear-all"));
  expect(screen.queryByTestId("filter-chip")).toBeNull();
  expect(screen.queryByTestId("filters-clear-all")).toBeNull();
  await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/todos", expect.anything()));
});

test("the stage filter lists the real stages grouped by category", async () => {
  setup([]);
  await userEvent.click(await screen.findByTestId("filters-popover-toggle"));
  const select = await screen.findByTestId("stage-filter");
  await screen.findByRole("option", { name: "Queued" });
  const groups = Array.from(select.querySelectorAll("optgroup")).map((g) => g.label);
  expect(groups).toEqual(["Not started", "Done"]);
  await userEvent.selectOptions(select, "s-fin");
  expect((await screen.findByTestId("filter-chip")).textContent).toContain("Shipped");
});

test("the saved filter name input appears only after Save current filters", async () => {
  setup([]);
  await userEvent.click(await screen.findByTestId("saved-menu-toggle"));
  expect(screen.queryByTestId("saved-filter-name")).toBeNull();
  await userEvent.click(screen.getByTestId("saved-filter-start-save"));
  expect(screen.getByTestId("saved-filter-name")).toBeTruthy();
});

test("the Overdue chip counts overdue rows and toggles a filter on them", async () => {
  setup([
    todo({ id: "a", title: "Late", dueDate: "2000-01-01" }),
    todo({ id: "b", title: "Later", dueDate: "2999-01-01" }),
  ]);
  const chip = await screen.findByTestId("quick-overdue");
  await screen.findAllByTestId("todo-item");
  expect(chip.textContent).toBe("Overdue (1)");
  expect(chip).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(chip);
  expect(chip).toHaveAttribute("aria-pressed", "true");
  expect(screen.getAllByTestId("todo-item")).toHaveLength(1);
  expect(screen.getByLabelText('Mark "Late" as done')).toBeTruthy();
});

test("the page has no input pill, command handoff, More options card or Ctrl K chip", async () => {
  setup([todo({})]);
  await screen.findByTestId("todo-item");
  expect(screen.queryByTestId("todo-input")).toBeNull();
  expect(screen.queryByRole("button", { name: "More options" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Ctrl K/ })).toBeNull();
  expect(screen.queryByPlaceholderText(/commands/)).toBeNull();
  expect(screen.getByText("Press N or use New todo to add one.")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Todos" })).toBeTruthy();
});

test("the New todo button carries the tour anchor and opens the modal with the title focused", async () => {
  setup([]);
  const button = await newTodoButton();
  expect(button).toHaveAttribute("data-tour", "add-todo");
  expect(button).toHaveAttribute("aria-haspopup", "dialog");
  const dialog = await openModal();
  expect(dialog).toHaveAttribute("aria-modal", "true");
  const input = screen.getByTestId("todo-input");
  expect(input.id).toBe("todo-input");
  expect(input).toHaveFocus();
});

test("openNewTodo() opens the modal, also when it was requested before the page mounted", async () => {
  openNewTodo();
  setup([]);
  expect(await screen.findByRole("dialog", { name: "New todo" })).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "New todo" })).toBeNull();
  act(() => openNewTodo());
  expect(await screen.findByRole("dialog", { name: "New todo" })).toBeTruthy();
});

test("Esc closes the modal and focus goes back to the button; what was typed is kept as a draft", async () => {
  setup([]);
  const button = await newTodoButton();
  await openModal();
  await userEvent.type(screen.getByTestId("todo-input"), "Half typed");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "New todo" })).toBeNull();
  expect(button).toHaveFocus();
  expect(getDraft("add-todo:title")).toBe("Half typed");
  await openModal();
  expect((screen.getByTestId("todo-input") as HTMLInputElement).value).toBe("Half typed");
});

test("the empty state's Add a todo button opens the modal", async () => {
  setup([]);
  await userEvent.click(await screen.findByRole("button", { name: "Add a todo" }));
  expect(await screen.findByRole("dialog", { name: "New todo" })).toBeTruthy();
});

test("Move and Delete are always visible on every row, with no actions toggle", async () => {
  setup([todo({ id: "t1", title: "One" }), todo({ id: "t2", title: "Two" })]);
  const items = await screen.findAllByTestId("todo-item");
  for (const [i, title] of ["One", "Two"].entries()) {
    expect(within(items[i]!).getByLabelText(`Move to list for "${title}"`)).toBeVisible();
    expect(within(items[i]!).getByRole("button", { name: `Delete "${title}"` })).toBeVisible();
  }
  expect(screen.queryByRole("button", { name: /^Actions for/ })).toBeNull();
});

test("done todos are hidden in the list when Hide done is on, and shown when it is off", async () => {
  setup([todo({ id: "a", title: "Open" }), todo({ id: "b", title: "Closed", done: true })], [], [], HIDE_DONE);
  expect(await screen.findByLabelText('Mark "Open" as done')).toBeTruthy();
  expect(screen.queryByLabelText('Mark "Closed" as done')).toBeNull();
  expect(screen.getAllByTestId("todo-item")).toHaveLength(1);
});

test("with Hide done off every todo shows", async () => {
  setup([todo({ id: "a", title: "Open" }), todo({ id: "b", title: "Closed", done: true })], [], [], SHOW_DONE);
  expect(await screen.findAllByTestId("todo-item")).toHaveLength(2);
  expect(screen.getByLabelText('Mark "Closed" as done')).toBeTruthy();
});

test("the Show done chip flips the shared Hide done preference and the done count rides on it", async () => {
  stubFetch([todo({ id: "a", title: "Open" }), todo({ id: "b", title: "Closed", done: true })]);
  function Harness() {
    const [prefs, setPrefs] = useState<ShellPrefs>(HIDE_DONE);
    return (
      <ShellListProvider prefs={prefs} onTogglePref={(key) => setPrefs((cur) => ({ ...cur, [key]: !cur[key] }))}>
        <HomePage />
      </ShellListProvider>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <Harness />
      </ToastProvider>
    </QueryClientProvider>,
  );
  const chip = await screen.findByRole("button", { name: "Show done (1)" });
  expect(chip).toHaveAttribute("aria-pressed", "false");
  expect(screen.queryByLabelText('Mark "Closed" as done')).toBeNull();
  await userEvent.click(chip);
  expect(await screen.findByLabelText('Mark "Closed" as done')).toBeTruthy();
  expect(screen.getByRole("button", { name: "Hide done" })).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(screen.getByRole("button", { name: "Hide done" }));
  await waitFor(() => expect(screen.queryByLabelText('Mark "Closed" as done')).toBeNull());
  expect(screen.getByRole("button", { name: "Show done (1)" })).toBeTruthy();
});

test("filtering for a Done stage shows done todos even while Hide done is on", async () => {
  const stage = { id: "s-fin", name: "Shipped", color: "#000000", category: "done" };
  setup([todo({ id: "b", title: "Closed", stageId: "s-fin", stage, done: true })], [], [], HIDE_DONE);
  expect(await screen.findByText("All caught up")).toBeTruthy();
  await userEvent.click(await screen.findByTestId("filters-popover-toggle"));
  await screen.findByRole("option", { name: "Shipped" });
  await userEvent.selectOptions(screen.getByTestId("stage-filter"), "s-fin");
  expect(await screen.findByLabelText('Mark "Closed" as done')).toBeTruthy();
});

test("a list with no todos and no filters says No todos yet", async () => {
  setup([]);
  expect(await screen.findByText("No todos yet")).toBeTruthy();
  expect(screen.getByText("Add your first todo to start planning.")).toBeTruthy();
});

test("All caught up names how many done todos are hidden and offers Add a todo", async () => {
  setup([todo({ id: "a", done: true }), todo({ id: "b", done: true })], [], [], HIDE_DONE);
  expect(await screen.findByRole("heading", { name: "All caught up" })).toBeTruthy();
  expect(screen.getByText("2 done todos are hidden. Use Show done to see them.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Add a todo" }));
  expect(await screen.findByRole("dialog", { name: "New todo" })).toBeTruthy();
  expect(screen.queryByRole("navigation", { name: "Todo pages" })).toBeNull();
});

test("All caught up uses a singular for one hidden done todo", async () => {
  setup([todo({ id: "a", done: true })], [], [], HIDE_DONE);
  expect(await screen.findByText("1 done todo is hidden. Use Show done to see it.")).toBeTruthy();
});

test("the pager shows the first ten of 25, pages forward and back, and resizes", async () => {
  setup(manyTodos(25));
  await screen.findByText("Todo 1");
  const pager = screen.getByRole("navigation", { name: "Todo pages" });
  expect(within(pager).getByText("1\u201310 of 25")).toBeTruthy();
  expect(screen.getAllByTestId("todo-item")).toHaveLength(10);
  expect(within(pager).getByRole("button", { name: "Previous page" })).toBeDisabled();
  expect(within(pager).getByRole("button", { name: "1" })).toHaveAttribute("aria-current", "page");
  await userEvent.click(within(pager).getByRole("button", { name: "Next page" }));
  expect(within(pager).getByText("11\u201320 of 25")).toBeTruthy();
  expect(screen.getByText("Todo 11")).toBeTruthy();
  expect(screen.queryByText("Todo 1")).toBeNull();
  expect(within(pager).getByRole("button", { name: "2" })).toHaveAttribute("aria-current", "page");
  await userEvent.click(within(pager).getByRole("button", { name: "3" }));
  expect(within(pager).getByText("21\u201325 of 25")).toBeTruthy();
  expect(screen.getAllByTestId("todo-item")).toHaveLength(5);
  expect(within(pager).getByRole("button", { name: "Next page" })).toBeDisabled();
  await userEvent.selectOptions(within(pager).getByLabelText("Todos per page"), "50");
  expect(within(pager).getByText("1\u201325 of 25")).toBeTruthy();
  expect(screen.getAllByTestId("todo-item")).toHaveLength(25);
  expect(within(pager).queryByRole("button", { name: "Next page" })).toBeNull();
});

test("the pager offers 10, 20 and 50 per page, starting at 10", async () => {
  setup(manyTodos(3));
  await screen.findByText("Todo 1");
  const select = screen.getByLabelText("Todos per page") as HTMLSelectElement;
  expect(select.value).toBe("10");
  expect(Array.from(select.options).map((o) => o.value)).toEqual(["10", "20", "50"]);
  expect(screen.getByText("1\u20133 of 3")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
});

test("the pager counts only the visible todos and says how many done ones are hidden", async () => {
  setup(
    [todo({ id: "a", title: "Open" }), todo({ id: "b", done: true }), todo({ id: "c", done: true })],
    [],
    [],
    HIDE_DONE,
  );
  await screen.findByText("Open");
  expect(within(screen.getByRole("navigation", { name: "Todo pages" })).getByText("1\u20131 of 1, 2 done hidden")).toBeTruthy();
});

test("changing a filter returns to the first page", async () => {
  setup(manyTodos(25));
  await screen.findByText("Todo 1");
  await userEvent.click(screen.getByRole("button", { name: "Next page" }));
  expect(await screen.findByText("Todo 11")).toBeTruthy();
  await userEvent.click(screen.getByTestId("quick-overdue"));
  expect(await screen.findByText("No todos match")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(await screen.findByText("Todo 1")).toBeTruthy();
  expect(screen.getByText("1\u201310 of 25")).toBeTruthy();
});

test("ticking a todo done toasts Marked done with Undo; unticking toasts Reopened", async () => {
  const fetchMock = setup([todo({ id: "a", title: "Open" }), todo({ id: "b", title: "Closed", done: true })]);
  await userEvent.click(await screen.findByLabelText('Mark "Open" as done'));
  expect(await screen.findByText('Marked "Open" done')).toBeTruthy();
  const undo = screen.getByRole("button", { name: "Undo" });
  await userEvent.click(undo);
  await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH").length).toBeGreaterThanOrEqual(2));
  await userEvent.click(screen.getByLabelText('Mark "Closed" as done'));
  expect(await screen.findByText('Reopened "Closed"')).toBeTruthy();
});

test("a ticked todo stays in a Hide done list while it settles, then leaves it", async () => {
  const stage = (id: string, name: string, category: string) => ({ id, name, color: "#000000", category });
  // setup() renders and the page fetches before this test can swap the mock, so the open todo must be in the first answer.
  const fetchMock = setup([subtaskTodo()], [], [], HIDE_DONE);
  const base = fetchMock.getMockImplementation()!;
  const shipped = todo({ id: "a", title: "Open", done: true, stageId: "s-fin", stage: stage("s-fin", "Shipped", "done") });
  let ticked = false;
  fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") {
      ticked = true;
      return new Response(JSON.stringify(shipped), { status: 200 });
    }
    if (ticked && path.startsWith("/api/todos")) return new Response(JSON.stringify([shipped]), { status: 200 });
    return base(path, init);
  });
  await userEvent.click(await screen.findByLabelText('Mark "Open" as done'));
  await waitFor(() => expect(ticked).toBe(true));
  expect(screen.getByTestId("todo-item")).toHaveClass("just");
  await waitFor(() => expect(screen.queryByTestId("todo-item")).toBeNull(), { timeout: 3000 });
  expect(await screen.findByText("All caught up")).toBeTruthy();
});

function ShellProbe() {
  const { selected } = useShellList();
  return <p data-testid="shell-list">{selected?.name ?? "none"}</p>;
}

test("the selected list is told to the shell and forgotten when the page unmounts", async () => {
  stubFetch([todo({})], [{ id: "l1", name: "Work", createdAt: "x", shareCount: 0 }]);
  function Harness() {
    const [shown, setShown] = useState(true);
    return (
      <>
        {shown && <HomePage />}
        <button type="button" onClick={() => setShown(false)}>
          Leave
        </button>
        <ShellProbe />
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <ShellListProvider>
          <Harness />
        </ShellListProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  expect(screen.getByTestId("shell-list").textContent).toBe("none");
  await userEvent.click(await screen.findByRole("button", { name: "Work" }));
  await waitFor(() => expect(screen.getByTestId("shell-list").textContent).toBe("Work"));
  await userEvent.click(screen.getByRole("button", { name: "Leave" }));
  expect(screen.getByTestId("shell-list").textContent).toBe("none");
});

test("Overdue (n) counts every live todo, not only the ones the search leaves", async () => {
  const fetchMock = setup([
    todo({ id: "a", title: "Late", dueDate: "2000-01-01" }),
    todo({ id: "b", title: "Later", dueDate: "2999-01-01" }),
  ]);
  const all = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (path: string, init?: RequestInit) =>
    path.includes("q=") ? new Response("[]", { status: 200 }) : all(path, init),
  );
  await screen.findAllByTestId("todo-item");
  await userEvent.type(screen.getByTestId("todo-search"), "zzz");
  await waitFor(() => expect(screen.queryAllByTestId("todo-item")).toHaveLength(0));
  expect(screen.getByTestId("quick-overdue").textContent).toBe("Overdue (1)");
});

test("Expected end today leaves out todos that are already done", async () => {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  setup(
    [
      todo({ id: "a", title: "Open today", dueDate: today }),
      todo({ id: "b", title: "Done today", dueDate: today, done: true }),
      todo({ id: "c", title: "Tomorrow", dueDate: "2999-01-01" }),
    ],
    [],
    [],
    SHOW_DONE,
  );
  await screen.findAllByTestId("todo-item");
  await userEvent.click(screen.getByTestId("filters-popover-toggle"));
  await userEvent.click(await screen.findByTestId("due-filter-today"));
  await waitFor(() => expect(screen.getAllByTestId("todo-item")).toHaveLength(1));
  expect(screen.getByText("Open today")).toBeTruthy();
});

test("New todo adds to the selected list", async () => {
  const fetchMock = setup([], [{ id: "l1", name: "Work", createdAt: "2026-01-01T00:00:00Z", shareCount: 0 }]);
  await userEvent.click(await screen.findByRole("button", { name: "Work" }));
  const dialog = await openModal();
  await userEvent.type(within(dialog).getByTestId("todo-input"), "Draft plan{Enter}");
  await waitFor(() => {
    const call = fetchMock.mock.calls.find(([path, init]) => path === "/api/todos" && init?.method === "POST");
    expect(JSON.parse(String(call?.[1].body))).toEqual({ title: "Draft plan", listId: "l1" });
  });
});

test("search and filters are still set after leaving the list and coming back", async () => {
  setup([todo({})]);
  await userEvent.type(await screen.findByTestId("todo-search"), "rent");
  await userEvent.click(screen.getByTestId("quick-overdue"));
  cleanup();
  setup([todo({})]);
  expect(await screen.findByTestId("todo-search")).toHaveValue("rent");
  expect(screen.getByTestId("quick-overdue")).toHaveAttribute("aria-pressed", "true");
});

test("the home page ends with the API version footer", async () => {
  setup([]);
  expect((await screen.findByTestId("api-version")).textContent).toBe("API version 1.0.0");
});
