import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { DueTodo } from "@/lib/api";
import BoardPage, { columnCards, planMove } from "./BoardPage";

const todo = (id: string, status: DueTodo["status"], position: number, done = false): DueTodo => ({
  id,
  title: `T-${id}`,
  done,
  createdAt: "2026-01-01",
  dueDate: null, startDate: null,
  status,
  position,
});

const mocks = vi.hoisted(() => ({
  listTodos: vi.fn(),
  moveBoard: vi.fn(),
  addTodo: vi.fn(),
  setTodoDates: vi.fn(),
  listAnnotations: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: mocks }));

const data = () => [todo("a", "todo", 0), todo("b", "todo", 1), todo("c", "in_progress", 0)];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.listTodos.mockResolvedValue(data());
  mocks.listAnnotations.mockResolvedValue([]);
});

test("each card gets an Annotate control, and a board annotation marks only its card", async () => {
  mocks.listAnnotations.mockResolvedValue([{ id: "n1", todoId: "a", view: "board", body: "board note", createdAt: "x", updatedAt: "x" }]);
  renderBoard();
  await screen.findByTestId("board-column-todo");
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
  const plan = planMove(data(), "c", "todo", "b");
  expect(plan?.status).toBe("todo");
  expect(plan?.orderedIds).toEqual(["a", "c", "b"]);
  expect(columnCards(plan!.next, "in_progress")).toHaveLength(0);
  expect(planMove(data(), "a", "done", null)?.next.find((t) => t.id === "a")?.done).toBe(true);
});

test("renders three columns with cards and empty state", async () => {
  renderBoard();
  await screen.findByTestId("board-column-todo");
  expect(screen.getAllByTestId("board-card")).toHaveLength(3);
  expect(screen.getByTestId("board-column-done").textContent).toContain("No todos");
});

test("moving a card calls moveBoard, and rolls back with an error on failure", async () => {
  mocks.moveBoard.mockRejectedValue(new Error("boom"));
  renderBoard();
  await userEvent.selectOptions(await screen.findByLabelText('Move "T-a" to'), "done");
  expect((await screen.findByRole("alert")).textContent).toBe("boom");
  expect(mocks.moveBoard).toHaveBeenCalledWith("done", ["a"]);
  await waitFor(() => expect(screen.getByTestId("board-column-todo").textContent).toContain("T-a"));
});

test("add input requires a title, then creates in that column", async () => {
  mocks.addTodo.mockResolvedValue(todo("d", "in_progress", 1));
  renderBoard();
  await screen.findByTestId("board-column-todo");
  await userEvent.click(screen.getByRole("button", { name: "Add to In progress" }));
  expect(screen.getByText("Title is required")).toBeTruthy();
  await userEvent.type(screen.getByLabelText("New todo title in In progress"), "New");
  await userEvent.click(screen.getByRole("button", { name: "Add to In progress" }));
  await waitFor(() =>
    expect(mocks.addTodo).toHaveBeenCalledWith("New", undefined, undefined, undefined, "in_progress"),
  );
});

test("card planning fields patch the todo and a validation error leaves the card in place", async () => {
  mocks.setTodoDates.mockResolvedValue(todo("a", "todo", 0));
  renderBoard();
  const effort = await screen.findByLabelText('Effort hours for "T-a"');
  fireEvent.change(effort, { target: { value: "4" } });
  fireEvent.blur(effort);
  await waitFor(() => expect(mocks.setTodoDates).toHaveBeenCalledWith("a", { effortHours: 4 }));
  fireEvent.change(effort, { target: { value: "1000" } });
  fireEvent.blur(effort);
  expect((await screen.findByRole("alert")).textContent).toBe("Effort must be between 0 and 999 hours");
  expect(mocks.moveBoard).not.toHaveBeenCalled();
  expect(screen.getByTestId("board-column-todo").textContent).toContain("T-a");
});
