import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { ShellListProvider, useShellList } from "@/components/shell/ShellContext";
import { ToastProvider } from "@/components/ui/toast";
import { clearDrafts, setDraft } from "@/lib/drafts";
import { PALETTE_EVENT, takePendingPaletteQuery } from "@/lib/useShortcuts";
import HomePage from "./HomePage";

afterEach(() => {
  clearDrafts();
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

function stubFetch(todos: unknown[], lists: unknown[] = [], tags: string[] = []) {
  const fetchMock = vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/lists") return new Response(JSON.stringify(lists), { status: 200 });
    if (path === "/api/stages") return new Response(JSON.stringify(STAGES), { status: 200 });
    if (path === "/api/tags") return new Response(JSON.stringify(tags), { status: 200 });
    if (path === "/api/saved-filters") return new Response("[]", { status: 200 });
    const body = init?.method === "PATCH" ? todos[0] : init?.method === "POST" ? todo({}) : todos;
    return new Response(JSON.stringify(body), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function setup(todos: unknown[], lists: unknown[] = [], tags: string[] = []) {
  const fetchMock = stubFetch(todos, lists, tags);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <HomePage />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return fetchMock;
}

const openMore = async () => userEvent.click(await screen.findByRole("button", { name: "More options" }));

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
  expect(await screen.findByTestId("due-chip")).toBeTruthy();
  expect(within(screen.getByTestId("todo-overdue")).getByTestId("due-chip").textContent).toMatch(/^Overdue ·/);
  expect(screen.getByTestId("todo-row-end-chip").textContent).toContain("Expected end");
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
  expect(screen.queryByText(/^Overdue ·/)).toBeNull();
  expect(screen.queryByTestId("todo-overdue")).toBeNull();
  expect(screen.getByTestId("quick-overdue").textContent).toBe("Overdue 0");
});

test("the add form sends the date, and works without one", async () => {
  const fetchMock = setup([]);
  await screen.findByText("No todos yet");
  await userEvent.type(screen.getByTestId("todo-input"), "A");
  await openMore();
  await userEvent.type(screen.getByTestId("new-todo-due-date"), "2030-05-06");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/todos",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "A", dueDate: "2030-05-06" }) }),
    ),
  );
  await userEvent.type(screen.getByTestId("todo-input"), "B");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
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

test("the add form sends the note when given", async () => {
  const fetchMock = setup([]);
  await screen.findByText("No todos yet");
  await userEvent.type(screen.getByTestId("todo-input"), "A");
  await openMore();
  await userEvent.type(screen.getByTestId("new-todo-note"), "hello");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/todos",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "A", note: "hello" }) }),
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

test("the add form validates effort client-side", async () => {
  const fetchMock = setup([]);
  await userEvent.type(await screen.findByLabelText("New todo"), "X");
  await openMore();
  await userEvent.type(screen.getByLabelText("Planned effort (h)"), "1000");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect((await screen.findByText("Effort must be between 0 and 999 hours")).id).toBe("new-todo-effort-error");
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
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
  expect((await screen.findByTestId("toast-message")).textContent).toContain("is not allowed");
  expect(screen.getAllByRole("alert")).toHaveLength(1);
});

test("the add form shows every error at once, focuses the first invalid field and clears as fixed", async () => {
  const fetchMock = setup([]);
  await openMore();
  await userEvent.type(await screen.findByLabelText("Start date"), "2026-05-10");
  await userEvent.type(screen.getByLabelText("New todo expected end"), "2026-05-01");
  await userEvent.type(screen.getByLabelText("Planned effort (h)"), "1000");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(await screen.findByText("Title is required")).toBeTruthy();
  expect(screen.getByText("Start date must not be after Expected end")).toBeTruthy();
  expect(screen.getByText("Effort must be between 0 and 999 hours")).toBeTruthy();
  expect(document.activeElement?.id).toBe("new-todo-title");
  expect(screen.getByTestId("todo-input").getAttribute("aria-invalid")).toBe("true");
  await userEvent.type(screen.getByTestId("todo-input"), "X");
  expect(screen.queryByText("Title is required")).toBeNull();
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

const subtaskTodo = (over: Record<string, unknown> = {}) =>
  todo({ id: "a", title: "Open", stageId: "s-new", stage: { id: "s-new", name: "Queued", color: "#999999", category: "not_started" }, ...over });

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

test("deleting a todo hides it with only the Undo toast, no confirm step", async () => {
  setup([todo({ id: "a", title: "Gone" })]);
  await userEvent.click(await screen.findByRole("button", { name: 'Delete "Gone"' }));
  expect(screen.queryByRole("group", { name: "Confirm action" })).toBeNull();
  await waitFor(() => expect(screen.queryByTestId("todo-item")).toBeNull());
  expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
});

test("a row shows checkbox, priority, title, end chip, tag chips and progress, with no inline editors", async () => {
  setup([
    todo({ id: "a", title: "Alpha", priority: "high", dueDate: "2030-05-06", tags: ["home", "work"], subtaskCount: 5, subtasksDone: 2 }),
  ]);
  const row = await screen.findByTestId("todo-row");
  expect(within(row).getByLabelText('Mark "Alpha" as done')).toBeTruthy();
  expect(within(row).getByLabelText('Priority of "Alpha": High')).toBeTruthy();
  expect(within(row).getByTestId("open-todo-a").className).toContain("lh-ttl");
  expect(within(row).getByTestId("todo-row-end-chip").textContent).toContain("May 6, 2030");
  expect(within(row).getByTestId("todo-row-tag-a-home")).toBeTruthy();
  expect(within(row).getByTestId("todo-row-tag-a-work")).toBeTruthy();
  expect(within(row).getByTestId("todo-row-progress").textContent).toBe("2/5");
  expect(screen.queryByTestId("todo-due-date")).toBeNull();
  expect(screen.queryByTestId("todo-start-date")).toBeNull();
  expect(screen.queryByLabelText('Planned effort (h) for "Alpha"')).toBeNull();
});

test("an overdue end chip is marked overdue and a done row gets the done styling on its title", async () => {
  setup([
    todo({ id: "a", title: "Late", dueDate: "2000-01-01" }),
    todo({ id: "b", title: "Finished", done: true }),
  ]);
  expect((await screen.findByTestId("todo-row-end-chip")).className).toContain("lh-over");
  const rows = screen.getAllByTestId("todo-row");
  expect(within(rows.find((r) => r.dataset.rowId === "b")!).getByTestId("open-todo-b").className).toContain("todo-done");
  expect(within(rows.find((r) => r.dataset.rowId === "a")!).getByTestId("open-todo-a").className).not.toContain("todo-done");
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

test("the empty state button focuses the existing add field and renders no second form", async () => {
  setup([]);
  await userEvent.click(await screen.findByRole("button", { name: "Add a todo" }));
  expect(document.activeElement?.id).toBe("new-todo-title");
  expect(document.querySelectorAll("form[data-tour='add-todo']")).toHaveLength(1);
});

test("the mobile actions toggle reveals Move and Delete for its row only", async () => {
  setup([todo({ id: "t1", title: "One" }), todo({ id: "t2", title: "Two" })]);
  const items = await screen.findAllByTestId("todo-item");
  const first = within(items[0]!);
  const toggle = first.getByRole("button", { name: 'Actions for "One"' });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(first.getByTestId("todo-actions")).toHaveClass("hidden");
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(first.getByTestId("todo-actions")).toHaveClass("flex");
  expect(within(items[1]!).getByTestId("todo-actions")).toHaveClass("hidden");
});

test("typing in the input pill narrows the rows by title, ignoring case, without a server search", async () => {
  const fetchMock = setup([todo({ id: "a", title: "Pay rent" }), todo({ id: "b", title: "Buy milk" })]);
  expect(await screen.findAllByTestId("todo-item")).toHaveLength(2);
  await userEvent.type(screen.getByTestId("todo-input"), "MILK");
  expect(screen.getAllByTestId("todo-item")).toHaveLength(1);
  expect(screen.getByLabelText('Mark "Buy milk" as done')).toBeTruthy();
  expect(screen.queryByLabelText('Mark "Pay rent" as done')).toBeNull();
  await userEvent.clear(screen.getByTestId("todo-input"));
  expect(screen.getAllByTestId("todo-item")).toHaveLength(2);
  expect(fetchMock.mock.calls.some(([path]) => String(path).includes("q="))).toBe(false);
});

test("a title that matches nothing shows No todos match, and Clear filters empties the pill", async () => {
  setup([todo({ id: "a", title: "Pay rent" })]);
  const input = (await screen.findByTestId("todo-input")) as HTMLInputElement;
  await userEvent.type(input, "zzz");
  expect(await screen.findByText("No todos match")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(input.value).toBe("");
  expect(await screen.findByLabelText('Mark "Pay rent" as done')).toBeTruthy();
});

test("Enter adds the todo and clears the pill along with the filter", async () => {
  const fetchMock = setup([todo({ id: "a", title: "Pay rent" })]);
  const input = (await screen.findByTestId("todo-input")) as HTMLInputElement;
  await userEvent.type(input, "Brand new{Enter}");
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/todos",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "Brand new" }) }),
    ),
  );
  await waitFor(() => expect(input.value).toBe(""));
  expect(await screen.findByLabelText('Mark "Pay rent" as done')).toBeTruthy();
});

test("a leading > hands the whole text to the command palette and empties the pill", async () => {
  setup([]);
  const opened = vi.fn();
  window.addEventListener(PALETTE_EVENT, opened);
  const input = (await screen.findByTestId("todo-input")) as HTMLInputElement;
  expect(input.placeholder).toBe('Add a todo, search, or type ">" for commands');
  await userEvent.type(input, "a>b");
  expect(opened).not.toHaveBeenCalled();
  await userEvent.clear(input);
  await userEvent.paste(">theme");
  expect(opened).toHaveBeenCalledTimes(1);
  expect(takePendingPaletteQuery()).toBe(">theme");
  expect(input.value).toBe("");
  window.removeEventListener(PALETTE_EVENT, opened);
});

test("the Ctrl K button opens the palette with no query", async () => {
  setup([]);
  const opened = vi.fn();
  window.addEventListener(PALETTE_EVENT, opened);
  await userEvent.click(await screen.findByRole("button", { name: "Open command palette (Ctrl K)" }));
  expect(opened).toHaveBeenCalledTimes(1);
  expect(takePendingPaletteQuery()).toBe("");
  window.removeEventListener(PALETTE_EVENT, opened);
});

test("More options toggles the planning fields", async () => {
  setup([]);
  await screen.findByText("No todos yet");
  expect(screen.queryByTestId("new-todo-due-date")).toBeNull();
  const more = screen.getByRole("button", { name: "More options" });
  expect(more).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(more);
  expect(more).toHaveAttribute("aria-expanded", "true");
  for (const id of ["new-todo-start-date", "new-todo-due-date", "new-todo-effort", "new-todo-note", "new-todo-tags"]) {
    expect(screen.getByTestId(id)).toBeTruthy();
  }
});

test("a draft planning field opens More options on load", async () => {
  setDraft("add-todo:due", "2030-01-01");
  setup([]);
  expect(((await screen.findByTestId("new-todo-due-date")) as HTMLInputElement).value).toBe("2030-01-01");
  expect(screen.getByRole("button", { name: "More options" })).toHaveAttribute("aria-expanded", "true");
});

test("the Overdue chip counts overdue rows and toggles a filter on them", async () => {
  setup([
    todo({ id: "a", title: "Late", dueDate: "2000-01-01" }),
    todo({ id: "b", title: "Later", dueDate: "2999-01-01" }),
  ]);
  const chip = await screen.findByTestId("quick-overdue");
  await screen.findAllByTestId("todo-item");
  expect(chip.textContent).toBe("Overdue 1");
  expect(chip).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(chip);
  expect(chip).toHaveAttribute("aria-pressed", "true");
  expect(screen.getAllByTestId("todo-item")).toHaveLength(1);
  expect(screen.getByLabelText('Mark "Late" as done')).toBeTruthy();
});

test("the todo-search box sits in the Filters popover and opens it when focused", async () => {
  setup([]);
  const search = await screen.findByTestId("todo-search");
  expect(screen.queryByTestId("filters-popover")).toBeNull();
  await userEvent.click(search);
  expect(await screen.findByTestId("filters-popover")).toContainElement(search);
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
