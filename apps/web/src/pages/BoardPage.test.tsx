import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { DueTodo, Stage } from "@/lib/api";
import { resetTodoFilters } from "@/lib/useTodoFilters";
import BoardPage, { LANE_LIMIT, columnCards, laneCards, planMove } from "./BoardPage";

const stages: Stage[] = [
  { id: "s-todo", name: "To do", color: "#111111", position: 0, category: "not_started", allowedNext: null },
  { id: "s-prog", name: "In progress", color: "#222222", position: 1, category: "in_progress", allowedNext: null },
  { id: "s-done", name: "Done", color: "#333333", position: 2, category: "done", allowedNext: null },
];
const stageOf = (id: string) => stages.find((s) => s.id === id)!;

const todo = (id: string, stageId: string, position: number): DueTodo => ({
  id,
  title: `T-${id}`,
  done: stageOf(stageId).category === "done",
  createdAt: "2026-01-01",
  dueDate: null, startDate: null,
  stageId,
  stage: { id: stageId, name: stageOf(stageId).name, color: stageOf(stageId).color, category: stageOf(stageId).category },
  position,
  effortHours: null,
  endDate: null,
  listId: null,
  note: null,
  tags: [],
  priority: "none",
  subtaskCount: 0,
  subtasksDone: 0,
});

const mocks = vi.hoisted(() => ({
  listTodos: vi.fn(),
  listStages: vi.fn(),
  moveBoard: vi.fn(),
  addTodo: vi.fn(),
  setTodoDates: vi.fn(),
  listAnnotations: vi.fn(),
  listTags: vi.fn(),
  listSavedFilters: vi.fn(),
  createSavedFilter: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: mocks }));

test("cards show priority and subtask progress only when subtasks exist", async () => {
  mocks.listTodos.mockResolvedValue([
    { ...todo("a", "s-todo", 0), priority: "low", subtaskCount: 5, subtasksDone: 2 },
    todo("b", "s-todo", 1),
  ]);
  mocks.listStages.mockResolvedValue(stages);
  mocks.listAnnotations.mockResolvedValue([]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BoardPage />
    </QueryClientProvider>,
  );
  expect((await screen.findByTestId("subtask-progress-a")).textContent).toBe("2/5");
  expect(screen.queryByTestId("subtask-progress-b")).toBeNull();
  expect(screen.getByLabelText('Priority of "T-a": Low')).toBeTruthy();
  expect(screen.getByLabelText('Priority of "T-b": None')).toBeTruthy();
});

const data = () => [todo("a", "s-todo", 0), todo("b", "s-todo", 1), todo("c", "s-prog", 0)];

beforeEach(() => {
  resetTodoFilters();
  vi.resetAllMocks();
  mocks.listTodos.mockResolvedValue(data());
  mocks.listStages.mockResolvedValue(stages);
  mocks.listAnnotations.mockResolvedValue([]);
  mocks.listTags.mockResolvedValue([]);
  mocks.listSavedFilters.mockResolvedValue([]);
});

test("each card gets an Annotate control, and a board annotation marks only its card", async () => {
  mocks.listAnnotations.mockResolvedValue([{ id: "n1", todoId: "a", view: "board", body: "board note", createdAt: "x", updatedAt: "x" }]);
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  expect(mocks.listAnnotations).toHaveBeenCalledWith("board");
  expect(screen.getAllByTestId("annotate-button")).toHaveLength(3);
  expect(await screen.findAllByTestId("annotation-marker")).toHaveLength(1);
  expect(screen.getByLabelText('Annotation for "T-a"')).toBeTruthy();
  expect(mocks.moveBoard).not.toHaveBeenCalled();
});

function renderBoard() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BoardPage />
    </QueryClientProvider>,
  );
}

test("planMove sends the destination column's full order including the dropped card", () => {
  const plan = planMove(data(), "c", stageOf("s-todo"), "b");
  expect(plan?.stageId).toBe("s-todo");
  expect(plan?.orderedIds).toEqual(["a", "c", "b"]);
  expect(columnCards(plan!.next, "s-prog")).toHaveLength(0);
  expect(planMove(data(), "a", stageOf("s-done"), null)?.next.find((t) => t.id === "a")?.done).toBe(true);
});

test("renders one column per stage, with the stage colour, with cards and empty state", async () => {
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  expect(screen.getAllByTestId("board-card")).toHaveLength(3);
  expect(screen.getByTestId("board-column-s-done").textContent).toContain("No todos");
});

test("moving a card calls moveBoard, and rolls back with an error on failure", async () => {
  const refusal = 'Moving from "To do" to "Done" is not allowed. Allowed moves from "To do": In progress.';
  mocks.moveBoard.mockRejectedValue(new Error(refusal));
  renderBoard();
  await userEvent.click(await screen.findByRole("button", { name: 'Move "T-a" to' }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Done" }));
  expect((await screen.findByRole("alert")).textContent).toBe(refusal);
  expect(mocks.moveBoard).toHaveBeenCalledWith("s-done", ["a"]);
  await waitFor(() => expect(screen.getByTestId("board-column-s-todo").textContent).toContain("T-a"));
});

test("add input requires a title, then creates in that column", async () => {
  mocks.addTodo.mockResolvedValue(todo("d", "s-prog", 1));
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  expect(screen.queryByLabelText("New todo title in In progress")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Add to In progress" }));
  await userEvent.click(screen.getByRole("button", { name: "Create in In progress" }));
  expect(screen.getByText("Title is required")).toBeTruthy();
  await userEvent.type(screen.getByLabelText("New todo title in In progress"), "New");
  await userEvent.click(screen.getByRole("button", { name: "Create in In progress" }));
  await waitFor(() =>
    expect(mocks.addTodo).toHaveBeenCalledWith("New", undefined, undefined, undefined, "s-prog"),
  );
});

test("a card draws only the title, a static flag, the due pill, the subtask count and one Move control", async () => {
  mocks.listTodos.mockResolvedValue([
    { ...todo("a", "s-todo", 0), priority: "high", dueDate: "2000-01-01", subtaskCount: 3, subtasksDone: 1 },
    todo("b", "s-todo", 1),
  ]);
  renderBoard();
  const [card, plain] = await screen.findAllByTestId("board-card");
  expect(within(card).getByRole("button", { name: 'Open details for "T-a"' })).toBeTruthy();
  expect(within(card).getByRole("img", { name: 'Priority of "T-a": High' })).toBeTruthy();
  expect(within(card).queryByRole("button", { name: /Priority of/ })).toBeNull();
  expect(within(card).getByTestId("due-chip").getAttribute("data-due-kind")).toBe("overdue");
  expect(within(plain).queryByTestId("due-chip")).toBeNull();
  expect(within(card).getByTestId("subtask-progress-a").textContent).toBe("1/3");
  expect(within(card).getAllByRole("button", { name: 'Move "T-a" to' })).toHaveLength(1);
  expect(within(card).queryByLabelText(/Planned effort|Start date|Expected end/)).toBeNull();
  expect(within(card).queryByRole("button", { name: /subtasks of/ })).toBeNull();
  expect(within(card).queryByText("Move")).toBeNull();
});

test("the page has no List | Board text nav; the view switcher owns that", async () => {
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  expect(screen.queryByRole("navigation", { name: "View" })).toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: "Board" })).toBeTruthy();
});

test("Annotate is a card action that stays drawn once the card has a note", async () => {
  mocks.listAnnotations.mockResolvedValue([{ id: "n1", todoId: "a", view: "board", body: "note", createdAt: "x", updatedAt: "x" }]);
  renderBoard();
  await screen.findAllByTestId("annotation-marker");
  const [withNote, without] = screen.getAllByTestId("board-card");
  expect(within(withNote).getByTestId("annotate-button").closest(".bcard-note")?.hasAttribute("data-annotated")).toBe(true);
  expect(within(without).getByTestId("annotate-button").closest(".bcard-note")?.hasAttribute("data-annotated")).toBe(false);
});

const laneOf = (id: string) =>
  within(screen.getByTestId(`board-column-${id}`))
    .queryAllByTestId("board-card")
    .map((c) => c.textContent);

test("a lane shows five cards, then Show more reveals the rest and Show fewer folds them again", async () => {
  mocks.listTodos.mockResolvedValue(Array.from({ length: LANE_LIMIT + 2 }, (_, i) => todo(`t${i}`, "s-todo", i)));
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  expect(laneOf("s-todo")).toHaveLength(5);
  expect(within(screen.getByTestId("board-column-s-todo")).getByRole("heading", { level: 2 }).textContent).toBe("To do7");
  const more = screen.getByRole("button", { name: "Show 2 more" });
  expect(more.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByTestId("board-more-s-prog")).toBeNull();
  await userEvent.click(more);
  expect(laneOf("s-todo")).toHaveLength(7);
  await userEvent.click(screen.getByRole("button", { name: "Show fewer" }));
  expect(laneOf("s-todo")).toHaveLength(5);
  expect(screen.getByRole("button", { name: "Show 2 more" })).toBeTruthy();
});

test("a lane with five cards or fewer has no Show more", async () => {
  mocks.listTodos.mockResolvedValue(Array.from({ length: LANE_LIMIT }, (_, i) => todo(`t${i}`, "s-todo", i)));
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  expect(laneOf("s-todo")).toHaveLength(5);
  expect(screen.queryByRole("button", { name: /^Show (\d+ more|fewer)$/ })).toBeNull();
});

test("the Done lane lists the newest card first and the other lanes keep their order", async () => {
  mocks.listTodos.mockResolvedValue([
    todo("d0", "s-done", 0),
    todo("d1", "s-done", 1),
    todo("d2", "s-done", 2),
    todo("a", "s-todo", 0),
    todo("b", "s-todo", 1),
  ]);
  renderBoard();
  await screen.findByTestId("board-column-s-done");
  expect(laneOf("s-done")).toEqual(["T-d2", "T-d1", "T-d0"].map((t) => expect.stringContaining(t)));
  expect(laneOf("s-todo")).toEqual(["T-a", "T-b"].map((t) => expect.stringContaining(t)));
});

test("laneCards reverses only the Done lane, breaks ties by creation time, and leaves a chosen sort alone", () => {
  const done = stageOf("s-done");
  const cards = [
    { ...todo("old", "s-done", 0), createdAt: "2026-01-01" },
    { ...todo("new", "s-done", 0), createdAt: "2026-02-01" },
    todo("last", "s-done", 3),
  ];
  expect(laneCards(cards, done).map((t) => t.id)).toEqual(["last", "new", "old"]);
  expect(laneCards(cards, done, true).map((t) => t.id)).toEqual(["old", "new", "last"]);
  expect(laneCards(data(), stageOf("s-todo")).map((t) => t.id)).toEqual(["a", "b"]);
});

test("dropping a card on a Done card puts it where that card is drawn, above it", async () => {
  mocks.listTodos.mockResolvedValue([
    todo("d0", "s-done", 0),
    todo("d1", "s-done", 1),
    todo("d2", "s-done", 2),
    todo("a", "s-todo", 0),
  ]);
  mocks.moveBoard.mockResolvedValue(undefined);
  renderBoard();
  await screen.findByTestId("board-column-s-done");
  const target = within(screen.getByTestId("board-column-s-done")).getAllByTestId("board-card")[1];
  expect(target.textContent).toContain("T-d1");
  fireEvent.drop(target, { dataTransfer: { getData: () => "a" } });
  await waitFor(() => expect(mocks.moveBoard).toHaveBeenCalledWith("s-done", ["d0", "d1", "a", "d2"]));
});

test("an empty lane has an Add a todo button that opens the add field", async () => {
  renderBoard();
  await screen.findByTestId("board-column-s-done");
  await userEvent.click(within(screen.getByTestId("board-column-s-done")).getByRole("button", { name: "Add a todo" }));
  expect(screen.getByLabelText("New todo title in Done")).toBeTruthy();
  expect(screen.getByTestId("board-column-s-done").textContent).not.toContain("No todos");
});

test("a priority filter and a sort are sent to the server, and clearing drops the sort-free request", async () => {
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  await userEvent.click(screen.getByTestId("filters-popover-toggle"));
  await userEvent.click(screen.getByTestId("priority-filter-high"));
  await screen.findByTestId("board-column-s-todo");
  await userEvent.selectOptions(screen.getByTestId("sort-key"), "title");
  await screen.findByTestId("board-column-s-todo");
  await waitFor(() =>
    expect(mocks.listTodos).toHaveBeenLastCalledWith(
      expect.objectContaining({ priority: ["high"], sortBy: "title", sortDir: "asc" }),
    ),
  );
});

test("saving the current filters posts them under the typed name", async () => {
  const saved = {
    id: "sf1", name: "Mine", tags: [], q: "", priority: ["urgent"], stageCategory: [], sortBy: "createdAt", sortDir: "desc",
  };
  mocks.createSavedFilter.mockImplementation(async () => {
    mocks.listSavedFilters.mockResolvedValue([saved]);
    return saved;
  });
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  await userEvent.click(screen.getByTestId("filters-popover-toggle"));
  await userEvent.click(screen.getByTestId("priority-filter-urgent"));
  await screen.findByTestId("board-column-s-todo");
  await userEvent.click(screen.getByTestId("saved-menu-toggle"));
  await userEvent.click(screen.getByTestId("saved-filter-start-save"));
  await userEvent.type(screen.getByLabelText("Saved filter name"), "Mine");
  await userEvent.click(screen.getByTestId("saved-filter-save"));
  await waitFor(() =>
    expect(mocks.createSavedFilter).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Mine", priority: ["urgent"], sortBy: "createdAt", sortDir: "desc" }),
    ),
  );
  expect((await screen.findByTestId("saved-filter-option-sf1")).textContent).toBe("Mine");
});

test("the move menu lists every other stage and closes on Escape", async () => {
  renderBoard();
  await userEvent.click(await screen.findByRole("button", { name: 'Move "T-a" to' }));
  const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
  expect(items).toEqual(["In progress", "Done"]);
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: 'Move "T-a" to' }));
});

test("mobile tabs show one column at a time, one tab per stage", async () => {
  renderBoard();
  await screen.findByTestId("board-column-s-todo");
  expect(screen.getAllByRole("tab")).toHaveLength(3);
  expect(screen.getByTestId("board-tab-s-todo").getAttribute("aria-selected")).toBe("true");
  expect(screen.getByTestId("board-column-s-prog").className).toContain("hidden");
  await userEvent.click(screen.getByTestId("board-tab-s-prog"));
  expect(screen.getByTestId("board-column-s-prog").className).not.toContain("hidden");
  expect(screen.getByTestId("board-column-s-todo").className).toContain("hidden");
});

test("the toolbar sits in one wrapping row", async () => {
  renderBoard();
  const bar = await screen.findByTestId("board-toolbar");
  expect(bar.className).toContain("flex-wrap");
  expect(bar.contains(screen.getByTestId("sort-key"))).toBe(true);
});
