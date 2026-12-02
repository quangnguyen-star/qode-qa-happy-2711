import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { clearDrafts, getDraft, setDraft } from "@/lib/drafts";
import { NewTodoModal, mergeTags, parseTags, TAG_HINT, validateNewTodo } from "./NewTodoModal";

afterEach(() => {
  clearDrafts();
  vi.unstubAllGlobals();
});

function setup(options: { fail?: boolean; listId?: string | null } = {}) {
  const onClose = vi.fn();
  const fetchMock = vi.fn().mockImplementation(async (_path: string, init?: RequestInit) => {
    if (init?.method !== "POST") return new Response("[]", { status: 200 });
    return options.fail
      ? new Response(JSON.stringify({ error: "Server exploded" }), { status: 500 })
      : new Response(JSON.stringify({ id: "n1", title: "x", done: false }), { status: 201 });
  });
  vi.stubGlobal("fetch", fetchMock);
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <NewTodoModal onClose={onClose} listId={options.listId} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
  return { onClose, fetchMock, posts, unmount };
}

const add = () => userEvent.click(screen.getByRole("button", { name: "Add" }));
const title = () => screen.getByTestId("todo-input") as HTMLInputElement;
const tagInput = () => screen.getByTestId("new-todo-tags") as HTMLInputElement;

test("it is a labelled modal dialog with the title focused and every design field", () => {
  setup();
  const dialog = screen.getByRole("dialog", { name: "New todo" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(title()).toHaveFocus();
  expect(title().id).toBe("todo-input");
  expect(within(dialog).getByRole("textbox", { name: "Title" })).toBe(title());
  expect(title().placeholder).toBe("What needs doing?");
  expect(within(dialog).getByLabelText("Start date")).toHaveAttribute("type", "date");
  expect(within(dialog).getByLabelText("Expected end")).toHaveAttribute("type", "date");
  expect(within(dialog).getByLabelText("Planned effort (h)")).toHaveAttribute("type", "number");
  expect(within(dialog).getByTestId("new-todo-note")).toHaveAttribute("placeholder", "Description (Markdown supported)");
  expect(tagInput().placeholder).toBe("Type a tag, press Enter");
  expect(within(dialog).getByText(TAG_HINT)).toBeTruthy();
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeTruthy();
  expect(within(dialog).getByRole("button", { name: "Close" })).toBeTruthy();
  expect(within(dialog).getByRole("button", { name: "Add" })).toHaveAttribute("type", "submit");
});

test("Esc, Cancel, Close and a press on the scrim each ask to close; a press inside does not", async () => {
  const { onClose } = setup();
  await userEvent.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onClose).toHaveBeenCalledTimes(2);
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalledTimes(3);
  fireEvent.mouseDown(screen.getByTestId("modal-scrim"));
  expect(onClose).toHaveBeenCalledTimes(4);
  fireEvent.mouseDown(screen.getByRole("dialog"));
  expect(onClose).toHaveBeenCalledTimes(4);
});

test("an empty form shows every error at once, focuses the title and clears an error as it is fixed", async () => {
  const { posts } = setup();
  await userEvent.type(screen.getByLabelText("Start date"), "2026-05-10");
  await userEvent.type(screen.getByLabelText("New todo expected end"), "2026-05-01");
  await userEvent.type(screen.getByLabelText("Planned effort (h)"), "1000");
  await add();
  expect(await screen.findByText("Title is required")).toBeTruthy();
  expect(screen.getByText("Start date must not be after Expected end")).toBeTruthy();
  expect(screen.getByText("Effort must be between 0 and 999 hours")).toBeTruthy();
  expect(document.activeElement?.id).toBe("todo-input");
  expect(title().getAttribute("aria-invalid")).toBe("true");
  await userEvent.type(title(), "X");
  expect(screen.queryByText("Title is required")).toBeNull();
  expect(screen.getByText("Start date must not be after Expected end")).toBeTruthy();
  expect(posts()).toHaveLength(0);
});

test("an out-of-range effort is refused client-side and focuses the effort field", async () => {
  const { posts } = setup();
  await userEvent.type(title(), "X");
  await userEvent.type(screen.getByLabelText("Planned effort (h)"), "1000");
  await add();
  expect((await screen.findByText("Effort must be between 0 and 999 hours")).id).toBe("new-todo-effort-error");
  expect(document.activeElement?.id).toBe("new-todo-effort");
  expect(posts()).toHaveLength(0);
});

test("a start date after the expected end is refused and focuses the start date", async () => {
  const { posts } = setup();
  await userEvent.type(title(), "X");
  await userEvent.type(screen.getByLabelText("Start date"), "2026-05-10");
  await userEvent.type(screen.getByLabelText("New todo expected end"), "2026-05-01");
  await add();
  expect(await screen.findByText("Start date must not be after Expected end")).toBeTruthy();
  expect(document.activeElement?.id).toBe("new-todo-start");
  expect(posts()).toHaveLength(0);
});

test("Add sends every field once, then clears the drafts and closes", async () => {
  const { onClose, posts } = setup();
  await userEvent.type(title(), "  Pay rent  ");
  await userEvent.type(screen.getByLabelText("Start date"), "2030-05-01");
  await userEvent.type(screen.getByLabelText("New todo expected end"), "2030-05-06");
  await userEvent.type(screen.getByLabelText("Planned effort (h)"), "3");
  await userEvent.type(screen.getByTestId("new-todo-note"), "the note");
  await userEvent.type(tagInput(), "Home{Enter}");
  await add();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(posts()).toHaveLength(1);
  expect(posts()[0]![1].body).toBe(
    JSON.stringify({
      title: "Pay rent",
      startDate: "2030-05-01",
      effortHours: 3,
      dueDate: "2030-05-06",
      note: "the note",
      tags: ["home"],
    }),
  );
  for (const key of ["title", "due", "start", "effort", "note", "tags"]) expect(getDraft(`add-todo:${key}`)).toBe("");
});

test("Enter in the title adds the todo with the title alone", async () => {
  const { onClose, posts } = setup();
  await userEvent.type(title(), "Quick one{Enter}");
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(posts()[0]![1].body).toBe(JSON.stringify({ title: "Quick one" }));
});

test("with a list selected the todo is created in that list", async () => {
  const { onClose, posts } = setup({ listId: "l1" });
  await userEvent.type(title(), "Groceries{Enter}");
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(posts()[0]![1].body).toBe(JSON.stringify({ title: "Groceries", listId: "l1" }));
});

test("what is typed is kept as a draft and comes back when the modal is opened again", async () => {
  const first = setup();
  await userEvent.type(title(), "Unfinished");
  await userEvent.type(screen.getByLabelText("New todo expected end"), "2030-05-06");
  await userEvent.type(screen.getByTestId("new-todo-note"), "later");
  await userEvent.type(tagInput(), "home{Enter}");
  expect(getDraft("add-todo:title")).toBe("Unfinished");
  expect(getDraft("add-todo:due")).toBe("2030-05-06");
  expect(getDraft("add-todo:note")).toBe("later");
  expect(getDraft("add-todo:tags")).toBe("home");
  expect(first.onClose).not.toHaveBeenCalled();
  first.unmount();

  setup();
  expect(title().value).toBe("Unfinished");
  expect((screen.getByLabelText("New todo expected end") as HTMLInputElement).value).toBe("2030-05-06");
  expect((screen.getByTestId("new-todo-note") as HTMLTextAreaElement).value).toBe("later");
  expect(screen.getByTestId("new-todo-tag-home")).toBeTruthy();
});

test("a draft saved with comma-separated tags shows them as chips", () => {
  setDraft("add-todo:tags", "Home, work,home");
  setup();
  expect(screen.getByTestId("new-todo-tag-home")).toBeTruthy();
  expect(screen.getByTestId("new-todo-tag-work")).toBeTruthy();
  expect(tagInput().placeholder).toBe("Add another tag");
});

test("a failed add keeps the dialog open and the draft, and says why", async () => {
  const { onClose, posts } = setup({ fail: true });
  await userEvent.type(title(), "Will fail{Enter}");
  expect(await screen.findByText("Server exploded")).toBeTruthy();
  expect(posts()).toHaveLength(1);
  expect(onClose).not.toHaveBeenCalled();
  expect(getDraft("add-todo:title")).toBe("Will fail");
});

test("Enter or a comma turns what is typed into a tag chip, normalised and without repeats", async () => {
  const { posts } = setup();
  await userEvent.type(tagInput(), "  Home  {Enter}");
  expect(screen.getByTestId("new-todo-tag-home").textContent).toContain("home");
  expect(tagInput().value).toBe("");
  await userEvent.type(tagInput(), "work,home,errands");
  expect(screen.getByTestId("new-todo-tag-work")).toBeTruthy();
  expect(screen.getAllByTestId(/^new-todo-tag-/)).toHaveLength(2);
  expect(tagInput().value).toBe("errands");
  expect(posts()).toHaveLength(0);
});

test("Enter in the tag field never submits the form", async () => {
  const { posts } = setup();
  await userEvent.type(title(), "Has a title");
  await userEvent.type(tagInput(), "a{Enter}");
  expect(posts()).toHaveLength(0);
  expect(screen.getByRole("dialog", { name: "New todo" })).toBeTruthy();
});

test("Backspace on an empty tag field removes the last chip, and a chip's button removes that chip", async () => {
  setup();
  await userEvent.type(tagInput(), "one,two,three,");
  expect(getDraft("add-todo:tags")).toBe("one,two,three");
  await userEvent.type(tagInput(), "{Backspace}");
  expect(screen.queryByTestId("new-todo-tag-three")).toBeNull();
  expect(screen.getByTestId("new-todo-tag-two")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Remove tag one" }));
  expect(screen.queryByTestId("new-todo-tag-one")).toBeNull();
  expect(getDraft("add-todo:tags")).toBe("two");
  await userEvent.type(tagInput(), "x");
  await userEvent.type(tagInput(), "{Backspace}");
  expect(screen.getByTestId("new-todo-tag-two")).toBeTruthy();
});

test("text left in the tag field is added as a tag when the form is submitted", async () => {
  const { posts } = setup();
  await userEvent.type(title(), "T");
  await userEvent.type(tagInput(), "pending");
  await add();
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(posts()[0]![1].body).toBe(JSON.stringify({ title: "T", tags: ["pending"] }));
});

test("a tag over 30 characters is refused with a message and nothing is added", async () => {
  const { posts } = setup();
  await userEvent.type(title(), "T");
  await userEvent.type(tagInput(), `${"x".repeat(31)}{Enter}`);
  expect(await screen.findByText("Tags can be at most 30 characters")).toBeTruthy();
  expect(tagInput()).toHaveAttribute("aria-invalid", "true");
  await add();
  expect(posts()).toHaveLength(0);
  expect(document.activeElement).toBe(tagInput());
});

test("validateNewTodo reports a missing title, a start after the end and a bad effort", () => {
  expect(validateNewTodo("a", "", "", "")).toEqual({});
  expect(validateNewTodo("  ", "", "", "")).toEqual({ title: "Title is required" });
  expect(validateNewTodo("a", "2030-02-01", "2030-01-01", "")).toEqual({
    start: "Start date must not be after Expected end",
  });
  expect(validateNewTodo("a", "2030-01-01", "2030-01-01", "")).toEqual({});
  expect(validateNewTodo("a", "", "", "1000")).toEqual({ effort: "Effort must be between 0 and 999 hours" });
  expect(validateNewTodo("a", "", "", "2.5")).toEqual({});
  expect(validateNewTodo("a", "", "", "invalid").effort).toBeTruthy();
});

test("parseTags and mergeTags normalise, drop blanks and repeats, and enforce the limits", () => {
  expect(parseTags("")).toEqual([]);
  expect(parseTags(" Home,, work ,home")).toEqual(["home", "work"]);
  expect(mergeTags(["a"], ["B", "a", " "])).toEqual({ tags: ["a", "b"] });
  expect(mergeTags([], ["x".repeat(31)])).toEqual({ tags: [], error: "Tags can be at most 30 characters" });
  const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
  expect(mergeTags(ten, ["t3"])).toEqual({ tags: ten });
  expect(mergeTags(ten, ["extra"])).toEqual({ tags: ten, error: "A todo can have at most 10 tags" });
});
