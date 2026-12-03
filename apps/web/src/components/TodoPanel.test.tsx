import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import type { TodoDetail } from "@/lib/api";
import { markDragged, useTodoPanel } from "@/lib/useTodoPanel";

const detail = (over: Partial<TodoDetail> = {}): TodoDetail =>
  ({
    id: "t1",
    title: "Write report",
    done: false,
    createdAt: "2026-01-01T00:00:00Z",
    dueDate: null,
    startDate: null,
    endDate: null,
    effortHours: null,
    note: "old text",
    notes: [],
    tags: [],
    attachments: [],
    subtasks: [],
    position: 0,
    priority: "none",
    stageId: "s1",
    annotationCount: 2,
    access: "owner",
    ...over,
  }) as TodoDetail;

const stages = [{ id: "s1", name: "Backlog", color: "#000", position: 0, category: "backlog", allowedNext: null }];

// List endpoints a rendered child may call answer with an empty array, the real shape, so no
// component ever receives a detail object where it expects a list.
function listShape(path: string): unknown[] | null {
  if (path === "/api/stages") return stages;
  if (path === "/api/tags" || path.startsWith("/api/todos?")) return [];
  if (path.endsWith("/subtasks") || path.endsWith("/thread")) return [];
  return null;
}

function stubFetch(handler: (path: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
    const list = init?.method && init.method !== "GET" ? null : listShape(path);
    return list ? ok(list) : handler(path, init);
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function Row() {
  const panel = useTodoPanel();
  return (
    <ul>
      <li data-testid="row" {...panel.rowProps("t1")}>
        <OpenTodoButton todoId="t1" title="Write report" />
        <input type="checkbox" aria-label="done" />
      </li>
    </ul>
  );
}

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Row />
      <TodoPanel />
    </QueryClientProvider>,
  );
}

beforeEach(() => window.history.replaceState(null, "", "/?sort=due"));
afterEach(() => vi.unstubAllGlobals());

test("a row click opens the panel and keeps other params; inner controls and drags do not open it", async () => {
  stubFetch((p) => (p === "/api/stages" ? ok(stages) : ok(detail())));
  renderApp();
  await userEvent.click(screen.getByRole("checkbox", { name: "done" }));
  expect(window.location.search).toBe("?sort=due");
  markDragged();
  await userEvent.click(screen.getByTestId("row"));
  expect(window.location.search).toBe("?sort=due");
  await new Promise((r) => setTimeout(r, 350));
  await userEvent.click(screen.getByTestId("row"));
  await waitFor(() => expect(window.location.search).toBe("?sort=due&todo=t1"));
  expect(await screen.findByDisplayValue("Write report")).toBeTruthy();
  await waitFor(() => expect(screen.getByTestId("todo-panel-annotations-t1").textContent).toBe("Annotations: 2"));
  expect(screen.getByTestId("todo-thread-mount")).toBeTruthy();
});

test("Escape closes the panel, drops the param and returns focus to the opener", async () => {
  window.history.replaceState(null, "", "/?sort=due&todo=t1");
  stubFetch((p) => (p === "/api/stages" ? ok(stages) : ok(detail())));
  renderApp();
  await screen.findByDisplayValue("Write report");
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(window.location.search).toBe("?sort=due"));
  expect(screen.queryByTestId("todo-panel")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("open-todo-t1")));
});

test("an unknown id shows Todo not found and the param is dropped on close", async () => {
  window.history.replaceState(null, "", "/?todo=nope");
  stubFetch(() => new Response(JSON.stringify({ error: "Not found" }), { status: 404 }));
  renderApp();
  expect(await screen.findByText("Todo not found")).toBeTruthy();
  await userEvent.click(screen.getByTestId("todo-panel-close"));
  await waitFor(() => expect(window.location.search).toBe(""));
});

test("a title saves on blur and a failed save shows the error and keeps the draft", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  const fetchFn = stubFetch((p, init) => {
    if (p === "/api/stages") return ok(stages);
    if (init?.method === "PATCH") return new Response(JSON.stringify({ error: "Title too long" }), { status: 400 });
    return ok(detail());
  });
  renderApp();
  const input = await screen.findByLabelText("Title in details");
  await userEvent.clear(input);
  await userEvent.type(input, "Renamed");
  await userEvent.tab();
  expect(await screen.findByTestId("todo-panel-save-error")).toHaveProperty("textContent", expect.stringContaining("Title too long"));
  expect(screen.getByTestId("todo-panel-save-retry")).toBeTruthy();
  expect((screen.getByLabelText("Title in details") as HTMLInputElement).value).toBe("Renamed");
  const patch = fetchFn.mock.calls.find(([, init]) => init?.method === "PATCH");
  expect(JSON.parse(patch?.[1].body)).toEqual({ title: "Renamed" });
});

test("a title edit auto-saves after 800ms idle, showing Saving then Saved", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const fetchFn = stubFetch(async (_p, init) => {
    if (init?.method === "PATCH") {
      await gate;
      return ok(detail({ title: "Idle saved" }));
    }
    return ok(detail());
  });
  renderApp();
  const input = await screen.findByLabelText("Title in details");
  expect(screen.getByTestId("todo-panel-save-status").textContent).toBe("Changes save automatically");
  fireEvent.change(input, { target: { value: "Idle saved" } });
  expect(fetchFn.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  await waitFor(() => expect(screen.getByTestId("todo-panel-save-status").textContent).toBe("Saving…"), { timeout: 2000 });
  release();
  await waitFor(() => expect(screen.getByTestId("todo-panel-save-status").textContent).toBe("Saved"));
});

test("Escape flushes a pending title edit before the panel closes", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  const fetchFn = stubFetch((_p, init) => ok(detail(init?.method === "PATCH" ? { title: "Flushed" } : {})));
  renderApp();
  const input = await screen.findByLabelText("Title in details");
  fireEvent.change(input, { target: { value: "Flushed" } });
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByTestId("todo-panel")).toBeNull());
  const patch = fetchFn.mock.calls.find(([, init]) => init?.method === "PATCH");
  expect(JSON.parse(patch?.[1].body)).toEqual({ title: "Flushed" });
});

test("a failed save keeps the panel open on Escape, offers Retry and keeps the edit", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  let fail = true;
  const fetchFn = stubFetch((_p, init) => {
    if (init?.method === "PATCH") {
      return fail ? new Response(JSON.stringify({ error: "Server down" }), { status: 500 }) : ok(detail({ title: "Kept" }));
    }
    return ok(detail());
  });
  renderApp();
  const input = await screen.findByLabelText("Title in details");
  fireEvent.change(input, { target: { value: "Kept" } });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(await screen.findByTestId("todo-panel-save-error")).toBeTruthy();
  expect(screen.getByTestId("todo-panel")).toBeTruthy();
  expect((screen.getByLabelText("Title in details") as HTMLInputElement).value).toBe("Kept");
  fail = false;
  await userEvent.click(screen.getByTestId("todo-panel-save-retry"));
  await waitFor(() => expect(screen.queryByTestId("todo-panel-save-error")).toBeNull());
  expect(fetchFn.mock.calls.filter(([, init]) => init?.method === "PATCH").length).toBe(2);
});

test("beforeunload warns only while a save is in flight", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  stubFetch(async (_p, init) => {
    if (init?.method === "PATCH") await gate;
    return ok(detail());
  });
  renderApp();
  const input = await screen.findByLabelText("Title in details");
  const fire = () => {
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };
  expect(fire()).toBe(false);
  fireEvent.change(input, { target: { value: "Slow" } });
  fireEvent.blur(input);
  await waitFor(() => expect(fire()).toBe(true));
  release();
  await waitFor(() => expect(fire()).toBe(false));
});

test("a description saves on blur and the detail refreshes", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  let note = "old text";
  stubFetch((p, init) => {
    if (p === "/api/stages") return ok(stages);
    if (init?.method === "PATCH") {
      note = JSON.parse(init.body as string).note;
    }
    return ok(detail({ note }));
  });
  renderApp();
  // A saved description reads as formatted text; Edit opens the Markdown source.
  expect((await screen.findByTestId("todo-note-view-details")).textContent).toBe("old text");
  await userEvent.click(screen.getByRole("button", { name: 'Edit description for "Write report" in details' }));
  const area = screen.getByLabelText('Description for "Write report" in details');
  expect(area).toHaveFocus();
  await userEvent.clear(area);
  await userEvent.type(area, "new **text**");
  await userEvent.tab();
  await waitFor(() => expect(note).toBe("new **text**"));
  await waitFor(() => expect(screen.getByTestId("todo-note-view-details").querySelector("strong")?.textContent).toBe("text"));
  expect(screen.queryByLabelText('Description for "Write report" in details')).toBeNull();
});

test("the description toolbar formats the selection and Escape leaves the editor without closing the panel", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  let note: string | null = null;
  stubFetch((p, init) => {
    if (p === "/api/stages") return ok(stages);
    if (init?.method === "PATCH") note = JSON.parse(init.body as string).note;
    return ok(detail({ note }));
  });
  renderApp();
  const area = (await screen.findByLabelText('Description for "Write report" in details')) as HTMLTextAreaElement;
  await userEvent.type(area, "ship it");
  area.setSelectionRange(5, 7);
  await userEvent.click(screen.getByRole("button", { name: "Bold" }));
  expect(area.value).toBe("ship **it**");
  expect(area).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(note).toBe("ship **it**"));
  expect(screen.getByTestId("todo-panel")).toBeTruthy();
});

// Controls inside the read-only fieldset are disabled through the fieldset, so the element's own
// `disabled` property stays false; `:disabled` is what the browser and users actually see.
const inert = (el: HTMLElement) => el.matches(":disabled");

test("a shared todo opens read-only: every field is disabled", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  stubFetch((p) => (p === "/api/stages" ? ok(stages) : ok(detail({ access: "shared" }))));
  renderApp();
  expect(await screen.findByTestId("todo-panel-readonly")).toBeTruthy();
  const t = '"Write report" in details';
  await waitFor(() => expect(screen.getByLabelText("Stage in details")).toBeTruthy());
  const fields = [
    screen.getByLabelText("Title in details"),
    screen.getByRole("button", { name: `Edit description for ${t}` }),
    screen.getByLabelText("Stage in details"),
    screen.getByRole("button", { name: `Priority of "Write report" in details: None` }),
    screen.getByLabelText(`Add tag to ${t}`),
    screen.getByLabelText(`Start date for ${t}`),
    screen.getByLabelText(`Expected end for ${t}`),
    screen.getByLabelText(`Planned effort (h) for ${t}`),
    screen.getByTestId("attachment-add"),
  ];
  for (const el of fields) expect(inert(el)).toBe(true);
  expect(screen.queryByLabelText(`New subtask for ${t}`)).toBeNull();
});

test("an owner's fields are enabled", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  stubFetch((p) => (p === "/api/stages" ? ok(stages) : ok(detail())));
  renderApp();
  const title = await screen.findByLabelText("Title in details");
  expect(inert(title)).toBe(false);
  expect(inert(screen.getByRole("button", { name: 'Edit description for "Write report" in details' }))).toBe(false);
  expect(screen.queryByTestId("todo-panel-readonly")).toBeNull();
});

test("Tab wraps inside the open panel and the panel is modal", async () => {
  window.history.replaceState(null, "", "/?sort=due&todo=t1");
  stubFetch((p) => (p === "/api/stages" ? ok(stages) : ok(detail())));
  renderApp();
  await screen.findByDisplayValue("Write report");
  const panel = screen.getByTestId("todo-panel");
  expect(panel.getAttribute("aria-modal")).toBe("true");
  const focusable = Array.from(
    panel.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])"),
  ).filter((el) => !el.closest("[hidden]"));
  const last = focusable[focusable.length - 1];
  last.focus();
  fireEvent.keyDown(last, { key: "Tab" });
  expect(document.activeElement).toBe(focusable[0]);
  fireEvent.keyDown(focusable[0], { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(last);
});

test("the panel follows the design: icon-only close, the section headings in order, Progress on one line", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  stubFetch((p) => (p === "/api/stages" ? ok(stages) : ok(detail({ dueDate: "2020-01-01" }))));
  renderApp();
  await screen.findByDisplayValue("Write report");
  const panel = screen.getByTestId("todo-panel");
  expect(panel).toHaveClass("todo-panel");
  const close = screen.getByRole("button", { name: "Close details" });
  expect(close.textContent).toBe("");
  expect(close).toHaveAttribute("title", "Close");
  expect(Array.from(panel.querySelectorAll("h3")).map((h) => h.textContent)).toEqual([
    "Priority",
    "Tags",
    "Schedule and effort",
    "Subtasks",
    "Attachments",
    "Progress",
    "Thread",
  ]);
  const chip = screen.getByTestId("due-chip");
  expect(chip).toHaveClass("pill", "k-overdue");
  const row = chip.parentElement as HTMLElement;
  expect(row).toContainElement(screen.getByTestId("todo-panel-actual-end-t1"));
  expect(row).toContainElement(screen.getByTestId("todo-panel-annotations-t1"));
});

test("full screen splits content and settings into two columns, keeps an edit, and is remembered", async () => {
  window.localStorage.removeItem("todo-panel:full");
  window.history.replaceState(null, "", "/?todo=t1");
  stubFetch((p) => (p === "/api/stages" ? ok(stages) : ok(detail())));
  const first = renderApp();
  await screen.findByDisplayValue("Write report");
  const toggle = screen.getByRole("button", { name: "Full screen" });
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(toggle);
  const panel = screen.getByTestId("todo-panel");
  expect(panel).toHaveClass("is-full");
  expect(toggle).toHaveAttribute("aria-pressed", "true");
  const [content, settings] = Array.from(panel.querySelectorAll(".tp-col"));
  const headings = (el: Element) => Array.from(el.querySelectorAll("h3")).map((h) => h.textContent);
  expect(headings(content)).toEqual(["Subtasks", "Attachments", "Thread"]);
  expect(headings(settings)).toEqual(["Priority", "Tags", "Schedule and effort", "Progress"]);
  expect(content).toContainElement(screen.getByLabelText("Title in details"));
  expect(settings).toContainElement(screen.getByLabelText("Stage in details"));
  expect(window.localStorage.getItem("todo-panel:full")).toBe("1");
  first.unmount();

  renderApp();
  await screen.findByDisplayValue("Write report");
  expect(screen.getByTestId("todo-panel")).toHaveClass("is-full");
  await userEvent.click(screen.getByRole("button", { name: "Full screen" }));
  expect(screen.getByTestId("todo-panel")).not.toHaveClass("is-full");
  expect(window.localStorage.getItem("todo-panel:full")).toBeNull();
});

test("deleting a comment asks first; Escape answers the dialog and leaves the panel open", async () => {
  window.history.replaceState(null, "", "/?todo=t1");
  const comment = {
    type: "comment",
    id: "c1",
    body: "Looks good",
    source: "user",
    createdAt: "2026-01-01T00:00:00Z",
    editedAt: null,
  };
  const fetchFn = vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "DELETE") return new Response(null, { status: 204 });
    if (path === "/api/stages") return ok(stages);
    if (path.endsWith("/thread")) return ok([comment]);
    if (path === "/api/tags" || path.endsWith("/subtasks")) return ok([]);
    return ok(detail());
  });
  vi.stubGlobal("fetch", fetchFn);
  const deletes = () => fetchFn.mock.calls.filter(([, init]) => init?.method === "DELETE");
  renderApp();
  const remove = await screen.findByTestId("thread-comment-delete-c1");

  await userEvent.click(remove);
  expect(await screen.findByRole("alertdialog", { name: "Delete Comment?" })).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.getByTestId("todo-panel")).toBeTruthy();
  expect(window.location.search).toBe("?todo=t1");
  expect(screen.getByTestId("thread-comment-c1").hidden).toBe(false);

  await userEvent.click(remove);
  const dialog = await screen.findByRole("alertdialog", { name: "Delete Comment?" });
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.getByTestId("thread-comment-c1").hidden).toBe(true));
  expect(deletes()).toHaveLength(0);
  act(() => void window.dispatchEvent(new Event("pagehide")));
  await waitFor(() => expect(deletes()).toHaveLength(1));
  expect(deletes()[0][0]).toBe("/api/todos/t1/comments/c1");
});
