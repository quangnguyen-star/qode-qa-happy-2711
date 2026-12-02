import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  { id: "s1", name: "Todo", color: "#9ca3af", position: 0, category: "not_started", allowedNext: null },
  { id: "s2", name: "Doing", color: "#222222", position: 1, category: "in_progress", allowedNext: null },
  { id: "s3", name: "Done", color: "#22c55e", position: 2, category: "done", allowedNext: null },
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

const stagePill = (id: string) => screen.findByTestId(`stage-row-${id}`);

async function select(id: string) {
  await userEvent.click(await stagePill(id));
  return screen.findByRole("region", { name: "Edit stage" });
}

// A stage delete asks first: select it, click Delete stage, then answer the dialog.
async function deleteStage(id: string) {
  const edit = await select(id);
  await userEvent.click(within(edit).getByRole("button", { name: "Delete stage" }));
  await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
}

test("shows the heading, the guide line and the stages in order as a track", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  setup();
  const track = await screen.findByRole("list", { name: "Stages in order" });
  expect(screen.getByRole("heading", { level: 1, name: "Workflow" })).toBeTruthy();
  expect(screen.getByText(/How a todo moves from start to finish\. Select a stage to edit it/)).toBeTruthy();
  expect(within(track).getAllByRole("listitem").map((el) => el.textContent)).toEqual(["Todo", "Doing", "Done"]);
  expect(within(track).getByRole("button", { name: "Add a stage between Todo and Doing" })).toBeTruthy();
  expect(within(track).getByRole("button", { name: "Add a stage between Doing and Done" })).toBeTruthy();
  expect(within(track).getByRole("button", { name: "Add a stage at the end" })).toBeTruthy();
  expect(screen.queryByTestId("stage-new-name")).toBeNull();
  expect(screen.queryByRole("region", { name: "Edit stage" })).toBeNull();
});

test("stage dots follow the theme unless the colour is the person's own", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  setup();
  await stagePill("s1");
  expect(screen.getByTestId("stage-dot-s1").style.background).toBe("var(--muted-foreground)");
  expect(screen.getByTestId("stage-dot-s2")).toHaveStyle({ background: "#222222" });
  expect(screen.getByTestId("stage-dot-s3").style.background).toBe("var(--primary)");
});

test("selecting a stage opens its edit section; selecting it again hides it", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  setup();
  const pill = await stagePill("s2");
  expect(pill.getAttribute("aria-pressed")).toBe("false");
  const edit = await select("s2");
  expect(pill.getAttribute("aria-pressed")).toBe("true");
  expect(pill.className).toContain("on");
  expect(within(edit).getByTestId("stage-category-s2").textContent).toBe("In progress");
  expect(within(edit).getByRole("textbox", { name: 'Name of stage "Doing"' })).toHaveAttribute("maxlength", "40");
  // Save shows only once the name changed.
  expect(within(edit).queryByRole("button", { name: "Save" })).toBeNull();
  // Allowed moves are folded away by default.
  const details = within(edit).getByText("Allowed moves").closest("details") as HTMLDetailsElement;
  expect(details.open).toBe(false);
  await userEvent.click(pill);
  expect(screen.queryByRole("region", { name: "Edit stage" })).toBeNull();
});

test("renaming shows Save and sends the trimmed name", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const update = vi.spyOn(api, "updateStage").mockResolvedValue(stages[1]);
  setup();
  const edit = await select("s2");
  const name = within(edit).getByRole("textbox", { name: 'Name of stage "Doing"' });
  await userEvent.clear(name);
  await userEvent.type(name, " Building ");
  await userEvent.click(within(edit).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("s2", { name: "Building" }));
});

test("an empty name is refused without calling the api", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const update = vi.spyOn(api, "updateStage");
  setup();
  const edit = await select("s2");
  await userEvent.clear(within(edit).getByRole("textbox", { name: 'Name of stage "Doing"' }));
  await userEvent.click(within(edit).getByRole("button", { name: "Save" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/Enter a stage name of 1–40/);
  expect(update).not.toHaveBeenCalled();
});

test("a theme stage offers to pick a colour; a custom one also offers the theme colour back", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const update = vi.spyOn(api, "updateStage").mockResolvedValue(stages[1]);
  setup();
  let edit = await select("s1");
  expect(within(edit).getByLabelText("Follows the theme. Click to pick your own")).toBeTruthy();
  expect(within(edit).queryByRole("button", { name: /Theme colour/ })).toBeNull();
  edit = await select("s2");
  expect(within(edit).getByLabelText("Custom colour. Click to change")).toHaveValue("#222222");
  await userEvent.click(within(edit).getByRole("button", { name: /Theme colour/ }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("s2", { color: "#9ca3af" }));
});

test("picking a colour draws it at once and saves the last pick", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const update = vi.spyOn(api, "updateStage").mockResolvedValue(stages[0]);
  setup();
  const edit = await select("s1");
  const input = within(edit).getByLabelText("Follows the theme. Click to pick your own");
  fireEvent.change(input, { target: { value: "#aa0000" } });
  fireEvent.change(input, { target: { value: "#00aa00" } });
  expect(screen.getByTestId("stage-dot-s1")).toHaveStyle({ background: "#00aa00" });
  await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  expect(update).toHaveBeenCalledWith("s1", { color: "#00aa00" });
});

test("Move later sends the new order; the first stage cannot move earlier", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const reorder = vi.spyOn(api, "reorderStages").mockResolvedValue(stages);
  setup();
  const edit = await select("s1");
  expect(within(edit).getByRole("button", { name: "Move earlier" })).toBeDisabled();
  await userEvent.click(within(edit).getByRole("button", { name: "Move later" }));
  await waitFor(() => expect(reorder).toHaveBeenCalledWith(["s2", "s1", "s3"]));
});

test("unticking one target stores an explicit list", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const update = vi.spyOn(api, "updateStage").mockResolvedValue(stages[0]);
  setup();
  const edit = await select("s1");
  await userEvent.click(within(edit).getByText("Allowed moves"));
  await userEvent.click(within(edit).getByRole("checkbox", { name: 'Stage "Todo" can move to "Done"' }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("s1", { allowedNext: ["s2"] }));
});

test("+ on an arrow inserts a theme-coloured stage there, selects it and says so", async () => {
  const created: Stage = { id: "s4", name: "In review", color: "#9ca3af", position: 3, category: "in_progress", allowedNext: null };
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const create = vi.spyOn(api, "createStage").mockResolvedValue(created);
  const reorder = vi.spyOn(api, "reorderStages").mockResolvedValue(stages);
  setup();
  await userEvent.click(await screen.findByRole("button", { name: "Add a stage between Doing and Done" }));
  const dialog = await screen.findByRole("dialog", { name: "New stage between Doing and Done" });
  const name = within(dialog).getByRole("textbox", { name: "Stage name" });
  expect(name).toHaveAttribute("placeholder", "Stage name, e.g. In review");
  expect(within(dialog).getByRole("combobox", { name: "Stage category" })).toHaveValue("in_progress");
  expect(within(dialog).getByText("Colour follows the theme. You can change it after adding.")).toBeTruthy();
  await userEvent.type(name, "In review");
  await userEvent.click(within(dialog).getByRole("button", { name: "Add stage" }));
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith({ name: "In review", color: "#9ca3af", category: "in_progress" }),
  );
  await waitFor(() => expect(reorder).toHaveBeenCalledWith(["s1", "s2", "s4", "s3"]));
  expect(await screen.findByText('Stage "In review" added')).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("the end + titles the dialog after the last stage and does not reorder", async () => {
  const created: Stage = { id: "s4", name: "Shipped", color: "#9ca3af", position: 3, category: "done", allowedNext: null };
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const create = vi.spyOn(api, "createStage").mockResolvedValue(created);
  const reorder = vi.spyOn(api, "reorderStages");
  setup();
  await userEvent.click(await screen.findByRole("button", { name: "Add a stage at the end" }));
  const dialog = await screen.findByRole("dialog", { name: "New stage after Done" });
  await userEvent.type(within(dialog).getByRole("textbox", { name: "Stage name" }), "Shipped");
  await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Stage category" }), "done");
  await userEvent.click(within(dialog).getByRole("button", { name: "Add stage" }));
  await waitFor(() => expect(create).toHaveBeenCalledWith({ name: "Shipped", color: "#9ca3af", category: "done" }));
  expect(reorder).not.toHaveBeenCalled();
});

test("the insert dialog refuses an empty name; Cancel closes it", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const create = vi.spyOn(api, "createStage");
  setup();
  await userEvent.click(await screen.findByRole("button", { name: "Add a stage at the end" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "Add stage" }));
  expect(within(dialog).getByText(/Enter a stage name of 1–40/)).toBeTruthy();
  expect(within(dialog).getByRole("textbox", { name: "Stage name" })).toHaveAttribute("aria-invalid", "true");
  expect(create).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("deleting a stage asks first, names the stage, and hides nothing until the answer", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi.spyOn(api, "deleteStage").mockResolvedValue(undefined);
  setup();
  const edit = await select("s2");
  await userEvent.click(within(edit).getByRole("button", { name: "Delete stage" }));
  const dialog = await screen.findByRole("alertdialog", { name: 'Delete stage "Doing"?' });
  expect(dialog).toHaveAccessibleDescription("You can still undo for a few seconds after deleting.");
  expect(screen.getByTestId("stage-row-s2")).toBeTruthy();
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await waitFor(() => expect(screen.queryByTestId("stage-row-s2")).toBeNull());
  expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
  flushPendingDeletes();
  await waitFor(() => expect(del).toHaveBeenCalledWith("s2", undefined));
});

test("cancelling the delete dialog keeps the stage and never calls the api", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi.spyOn(api, "deleteStage").mockResolvedValue(undefined);
  setup();
  const edit = await select("s2");
  await userEvent.click(within(edit).getByRole("button", { name: "Delete stage" }));
  await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
  expect(screen.getByTestId("stage-row-s2")).toBeTruthy();
  flushPendingDeletes();
  expect(del).not.toHaveBeenCalled();
});

test("undo restores a deleted stage without calling the api", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi.spyOn(api, "deleteStage").mockResolvedValue(undefined);
  setup();
  await deleteStage("s2");
  await waitFor(() => expect(screen.queryByTestId("stage-row-s2")).toBeNull());
  await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
  expect(await stagePill("s2")).toBeTruthy();
  flushPendingDeletes();
  expect(del).not.toHaveBeenCalled();
});

test("deleting a stage with todos asks where to move them", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  const del = vi
    .spyOn(api, "deleteStage")
    .mockRejectedValueOnce(new ApiError(409, "Stage has todos", 4))
    .mockResolvedValueOnce(undefined);
  setup();
  await deleteStage("s2");
  flushPendingDeletes();
  const panel = await screen.findByTestId("stage-delete-panel");
  expect(panel.textContent).toContain('Stage "Doing" has 4 todos');
  await userEvent.click(within(panel).getByTestId("stage-delete-confirm"));
  await waitFor(() => expect(screen.queryByTestId("stage-row-s2")).toBeNull());
  flushPendingDeletes();
  await waitFor(() => expect(del).toHaveBeenLastCalledWith("s2", "s1"));
});

test("a last-of-category refusal shows inline", async () => {
  vi.spyOn(api, "listStages").mockResolvedValue(stages);
  vi.spyOn(api, "deleteStage").mockRejectedValue(new ApiError(409, "Cannot delete the last Done stage"));
  setup();
  await deleteStage("s3");
  flushPendingDeletes();
  expect((await screen.findByRole("alert")).textContent).toContain("last Done");
});
