import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { Subtasks } from "./Subtasks";

const mocks = vi.hoisted(() => ({
  listSubtasks: vi.fn(),
  addSubtask: vi.fn(),
  updateSubtask: vi.fn(),
  deleteSubtask: vi.fn(),
  setTodoDone: vi.fn(),
  setTodoStage: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: mocks }));

const subs = [
  { id: "s1", title: "One", done: false, position: 0 },
  { id: "s2", title: "Two", done: true, position: 1 },
];

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <Subtasks todoId="t1" todoTitle="Plan" />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.listSubtasks.mockResolvedValue(subs);
  mocks.addSubtask.mockResolvedValue({});
  mocks.updateSubtask.mockResolvedValue({});
  mocks.deleteSubtask.mockResolvedValue(undefined);
});

test("shows progress and ticks a subtask", async () => {
  const state = subs.map((s) => ({ ...s }));
  mocks.listSubtasks.mockImplementation(async () => state.map((s) => ({ ...s })));
  mocks.updateSubtask.mockImplementation(async (_t: string, id: string, patch: { done?: boolean }) => {
    const target = state.find((s) => s.id === id);
    if (target && patch.done !== undefined) target.done = patch.done;
    return {};
  });
  setup();
  await waitFor(() => expect(screen.getByTestId("subtasks-progress-t1").textContent).toBe("1 of 2 done"));
  fireEvent.click(screen.getByLabelText('Mark subtask "One" of "Plan" as done'));
  await waitFor(() => expect(mocks.updateSubtask).toHaveBeenCalledWith("t1", "s1", { done: true }));
  await waitFor(() => expect(screen.getByTestId("subtasks-progress-t1").textContent).toBe("2 of 2 done"));
});

test("adds, renames, reorders and deletes", async () => {
  setup();
  await screen.findByLabelText('Rename subtask "One" of "Plan"');
  fireEvent.change(screen.getByLabelText('New subtask for "Plan"'), { target: { value: "Three" } });
  fireEvent.click(screen.getByLabelText('Add subtask to "Plan"'));
  await waitFor(() => expect(mocks.addSubtask).toHaveBeenCalledWith("t1", "Three"));

  fireEvent.click(screen.getByLabelText('Rename subtask "One" of "Plan"'));
  const input = screen.getByLabelText('Subtask title for "One" of "Plan"');
  fireEvent.change(input, { target: { value: "Uno" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(mocks.updateSubtask).toHaveBeenCalledWith("t1", "s1", { title: "Uno" }));

  fireEvent.click(screen.getByLabelText('Move subtask "Two" of "Plan" up'));
  await waitFor(() => expect(mocks.updateSubtask).toHaveBeenCalledWith("t1", "s2", { position: 0 }));

  fireEvent.click(screen.getByLabelText('Delete subtask "Two" of "Plan"'));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(mocks.deleteSubtask).not.toHaveBeenCalled();
  act(() => void window.dispatchEvent(new Event("pagehide")));
  await waitFor(() => expect(mocks.deleteSubtask).toHaveBeenCalledWith("t1", "s2"));
});

test("undo brings a deleted subtask back without a server call", async () => {
  setup();
  fireEvent.click(await screen.findByLabelText('Delete subtask "Two" of "Plan"'));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.getByTestId("subtasks-progress-t1").textContent).toBe("0 of 1 done"));
  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  await waitFor(() => expect(screen.getByTestId("subtasks-progress-t1").textContent).toBe("1 of 2 done"));
  act(() => void window.dispatchEvent(new Event("pagehide")));
  expect(mocks.deleteSubtask).not.toHaveBeenCalled();
});

test("shows one empty state with a single primary action when there are no subtasks", async () => {
  mocks.listSubtasks.mockResolvedValue([]);
  setup();
  expect(await screen.findByText("No subtasks yet")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add a subtask" })).toBeTruthy();
});

test("ticking the last open subtask never completes the todo", async () => {
  setup();
  await waitFor(() => expect(screen.getByTestId("subtasks-progress-t1").textContent).toBe("1 of 2 done"));
  fireEvent.click(screen.getByLabelText('Mark subtask "One" of "Plan" as done'));
  await waitFor(() => expect(mocks.updateSubtask).toHaveBeenCalledWith("t1", "s1", { done: true }));
  expect(mocks.setTodoDone).not.toHaveBeenCalled();
  expect(mocks.setTodoStage).not.toHaveBeenCalled();
});
