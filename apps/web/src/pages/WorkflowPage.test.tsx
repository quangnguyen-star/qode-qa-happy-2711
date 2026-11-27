import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { api, ApiError, type Stage } from "@/lib/api";
import WorkflowPage from "./WorkflowPage";

afterEach(() => vi.restoreAllMocks());

// The delete fires when the 5 s undo window ends, on pagehide or on navigation.
const flushPendingDeletes = () => act(() => void window.dispatchEvent(new Event("pagehide")));

const stages: Stage[] = [
  { id: "s1", name: "Todo", color: "#111111", position: 0, category: "not_started", allowedNext: null },
  { id: "s2", name: "Doing", color: "#222222", position: 1, category: "in_progress", allowedNext: null },
  { id: "s3", name: "Done", color: "#333333", position: 2, category: "done", allowedNext: null },
];

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <WorkflowPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

test("lists stages in order with their category", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  setup();
  expect((await screen.findByTestId("stage-category-s2")).textContent).toBe("In progress");
  expect(screen.getByTestId("stage-row-s1")).toBeTruthy();
});

test("rejects an empty name without calling the api", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const create = vi.spyOn(api, "createStage");
  setup();
  await userEvent.click(await screen.findByTestId("stage-add"));
  expect(screen.getByRole("alert").textContent).toContain("1–40");
  expect(create).not.toHaveBeenCalled();
});

test("moving a stage down sends the new order", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const reorder = vi.spyOn(api, "reorderStages").mockResolvedValue(stages);
  setup();
  await userEvent.click(await screen.findByRole("button", { name: 'Move stage "Todo" down' }));
  await waitFor(() => expect(reorder).toHaveBeenCalledWith(["s2", "s1", "s3"]));
});

test("unticking one target stores an explicit list", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const update = vi.spyOn(api, "updateStage").mockResolvedValue(stages[0]);
  setup();
  await userEvent.click(await screen.findByRole("checkbox", { name: 'Stage "Todo" can move to "Done"' }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("s1", { allowedNext: ["s2"] }));
});

test("deleting a stage with todos asks where to move them", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi
    .spyOn(api, "deleteStage")
    .mockRejectedValueOnce(new ApiError(409, "Stage has todos", 4))
    .mockResolvedValueOnce(undefined);
  setup();
  await userEvent.click(await screen.findByRole("button", { name: 'Delete stage "Doing"' }));
  await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
  expect(screen.queryByTestId("stage-row-s2")).toBeNull();
  flushPendingDeletes();
  await userEvent.click(await screen.findByTestId("stage-delete-confirm"));
  expect(screen.queryByTestId("stage-row-s2")).toBeNull();
  flushPendingDeletes();
  await waitFor(() => expect(del).toHaveBeenLastCalledWith("s2", "s1"));
});

test("a last-of-category refusal shows inline", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  vi.spyOn(api, "deleteStage").mockRejectedValue(new ApiError(409, "Cannot delete the last Done stage"));
  setup();
  await userEvent.click(await screen.findByRole("button", { name: 'Delete stage "Done"' }));
  await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
  flushPendingDeletes();
  expect((await screen.findByRole("alert")).textContent).toContain("last Done");
});

test("undo restores a deleted stage without calling the api", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi.spyOn(api, "deleteStage").mockResolvedValue(undefined);
  setup();
  await userEvent.click(await screen.findByRole("button", { name: 'Delete stage "Doing"' }));
  await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
  expect(screen.queryByTestId("stage-row-s2")).toBeNull();
  await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
  expect(screen.getByTestId("stage-row-s2")).toBeTruthy();
  flushPendingDeletes();
  expect(del).not.toHaveBeenCalled();
});
