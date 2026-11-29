import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { api, ApiError, type Stage } from "@/lib/api";
import WorkflowPage from "./WorkflowPage";

afterEach(() => vi.restoreAllMocks());

// The delete fires when the 5 s undo window ends, on pagehide or on navigation.
const flushPendingDeletes = () => act(() => void window.dispatchEvent(new Event("pagehide")));

// A stage delete asks first: click its Delete control, then answer the dialog.
async function deleteStage(name: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Delete stage "${name}"` }));
  await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
}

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
  expect((await screen.findByText(/Enter a stage name of 1–40/)).id).toBe("stage-new-name-error");
  expect(screen.getByTestId("stage-new-name").getAttribute("aria-invalid")).toBe("true");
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
  await deleteStage("Doing");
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
  await deleteStage("Done");
  flushPendingDeletes();
  expect((await screen.findByRole("alert")).textContent).toContain("last Done");
});

test("undo restores a deleted stage without calling the api", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi.spyOn(api, "deleteStage").mockResolvedValue(undefined);
  setup();
  await deleteStage("Doing");
  expect(screen.queryByTestId("stage-row-s2")).toBeNull();
  await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
  expect(screen.getByTestId("stage-row-s2")).toBeTruthy();
  flushPendingDeletes();
  expect(del).not.toHaveBeenCalled();
});

test("deleting a stage asks first, names the stage, and hides nothing until the answer", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi.spyOn(api, "deleteStage").mockResolvedValue(undefined);
  setup();
  await userEvent.click(await screen.findByRole("button", { name: 'Delete stage "Doing"' }));
  const dialog = await screen.findByRole("alertdialog", { name: 'Delete stage "Doing"?' });
  expect(dialog).toHaveAccessibleDescription("You can still undo for a few seconds after deleting.");
  expect(screen.getByTestId("stage-row-s2")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.queryByTestId("stage-row-s2")).toBeNull();
  expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
  flushPendingDeletes();
  await waitFor(() => expect(del).toHaveBeenCalledWith("s2", undefined));
});

test("cancelling the delete dialog keeps the stage and never calls the api", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi.spyOn(api, "deleteStage").mockResolvedValue(undefined);
  setup();
  await userEvent.click(await screen.findByRole("button", { name: 'Delete stage "Doing"' }));
  await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByTestId("stage-row-s2")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  flushPendingDeletes();
  expect(del).not.toHaveBeenCalled();
});

test("Escape closes the delete dialog without deleting", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi.spyOn(api, "deleteStage").mockResolvedValue(undefined);
  setup();
  await userEvent.click(await screen.findByRole("button", { name: 'Delete stage "Doing"' }));
  await screen.findByRole("alertdialog");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByTestId("stage-row-s2")).toBeTruthy();
  flushPendingDeletes();
  expect(del).not.toHaveBeenCalled();
});

test("each stage row shows a dot in its colour and icon controls that keep their specific names", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  setup();
  const row = await screen.findByTestId("stage-row-s2");
  expect(within(row).getByTestId("stage-swatch-s2")).toHaveStyle({ backgroundColor: "#222222" });
  for (const name of ['Move stage "Doing" up', 'Move stage "Doing" down', 'Delete stage "Doing"']) {
    const button = within(row).getByRole("button", { name });
    expect(button.textContent).toBe("");
    expect(button.querySelector("svg")).not.toBeNull();
  }
  expect(within(row).getByRole("button", { name: 'Save stage "Doing"' }).textContent).toBe("Save");
  expect(screen.getByRole("button", { name: 'Move stage "Todo" up' })).toBeDisabled();
  expect(screen.getByRole("button", { name: 'Move stage "Done" down' })).toBeDisabled();
});

test("the stages and the add form sit in one card under the page heading", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  setup();
  await screen.findByTestId("stage-row-s1");
  const card = screen.getByRole("heading", { level: 1, name: "Workflow" }).parentElement as HTMLElement;
  expect(card.className).toContain("card");
  expect(within(card).getByTestId("stage-add")).toBeTruthy();
  expect(within(card).getByTestId("stage-row-s3")).toBeTruthy();
});
