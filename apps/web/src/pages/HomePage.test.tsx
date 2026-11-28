import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import HomePage from "./HomePage";

afterEach(() => vi.unstubAllGlobals());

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

function setup(todos: unknown[], lists: unknown[] = [], tags: string[] = []) {
  const fetchMock = vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/lists") return new Response(JSON.stringify(lists), { status: 200 });
    if (path === "/api/stages") return new Response(JSON.stringify(STAGES), { status: 200 });
    if (path === "/api/tags") return new Response(JSON.stringify(tags), { status: 200 });
    if (path === "/api/saved-filters") return new Response("[]", { status: 200 });
    const body = init?.method === "PATCH" ? todos[0] : init?.method === "POST" ? todo({}) : todos;
    return new Response(JSON.stringify(body), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <HomePage />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return fetchMock;
}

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
  expect(await screen.findByTestId("todo-overdue")).toBeTruthy();
  expect((screen.getByTestId("todo-due-date") as HTMLInputElement).value).toBe("2000-01-01");
});

test("future, undated and done todos are not overdue", async () => {
  setup([
    todo({ id: "a", dueDate: "2999-01-01" }),
    todo({ id: "b" }),
    todo({ id: "c", dueDate: "2000-01-01", done: true }),
  ]);
  expect(await screen.findAllByTestId("todo-item")).toHaveLength(3);
  expect(screen.queryByTestId("todo-overdue")).toBeNull();
});

test("changing the date sends a PATCH with dueDate", async () => {
  const fetchMock = setup([todo({})]);
  const input = await screen.findByTestId("todo-due-date");
  await userEvent.type(input, "2030-05-06");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/todos/t1",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ dueDate: "2030-05-06" }) }),
  );
});

test("Clear sends dueDate null", async () => {
  const fetchMock = setup([todo({ dueDate: "2030-05-06" })]);
  await userEvent.click(await screen.findByTestId("todo-due-clear"));
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/todos/t1",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ dueDate: null }) }),
  );
});

test("the add form sends the date, and works without one", async () => {
  const fetchMock = setup([]);
  await screen.findByText("No todos yet");
  await userEvent.type(screen.getByTestId("todo-input"), "A");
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

test("a note renders as Markdown", async () => {
  setup([todo({ note: "**bold**" })]);
  expect((await screen.findByText("bold")).tagName).toBe("STRONG");
  expect(screen.getByTestId("todo-note")).toBeTruthy();
});

test("editing and saving a note PATCHes it; Clear sends null", async () => {
  const fetchMock = setup([todo({ note: "old" })]);
  await userEvent.click(await screen.findByTestId("todo-note-edit"));
  const input = screen.getByTestId("todo-note-input");
  await userEvent.clear(input);
  await userEvent.type(input, "new");
  await userEvent.click(screen.getByTestId("todo-note-save"));
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/todos/t1",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ note: "new" }) }),
  );
  await userEvent.click(await screen.findByTestId("todo-note-clear"));
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/todos/t1",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ note: null }) }),
  );
});

test("the add form sends the note when given", async () => {
  const fetchMock = setup([]);
  await screen.findByText("No todos yet");
  await userEvent.type(screen.getByTestId("todo-input"), "A");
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

test("rows are labelled Expected end and carry an effort input that PATCHes effortHours", async () => {
  const fetchMock = setup([todo({ effortHours: 2 })]);
  expect(await screen.findByLabelText('Expected end for "Pay rent"')).toBeTruthy();
  const effort = screen.getByLabelText('Effort (hours) for "Pay rent"') as HTMLInputElement;
  expect(effort.value).toBe("2");
  await userEvent.clear(effort);
  await userEvent.type(effort, "3.5");
  await userEvent.tab();
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/todos/t1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ effortHours: 3.5 }) }),
    ),
  );
});

test("the add form validates effort client-side", async () => {
  const fetchMock = setup([]);
  await userEvent.type(await screen.findByLabelText("New todo"), "X");
  await userEvent.type(screen.getByLabelText("Effort (hours)"), "1000");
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
  expect((await screen.findByRole("alert")).textContent).toContain("is not allowed");
});

test("the add form shows every error at once, focuses the first invalid field and clears as fixed", async () => {
  const fetchMock = setup([]);
  await userEvent.type(await screen.findByLabelText("Start date"), "2026-05-10");
  await userEvent.type(screen.getByLabelText("Due date"), "2026-05-01");
  await userEvent.type(screen.getByLabelText("Effort (hours)"), "1000");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(await screen.findByText("Title is required")).toBeTruthy();
  expect(screen.getByText("Start date must not be after due date")).toBeTruthy();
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
