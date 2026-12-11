import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { DueTodo } from "@/lib/api";
import TimelinePage, { agendaOrder, focusDay, fromDay, moveHandle, spanOf, toDay, todayIn, viewFor, windowOf } from "./TimelinePage";

const todo = (over: Partial<DueTodo>): DueTodo => {
  const category = over.done ? "done" : "not_started";
  return {
    id: "a",
    title: "Plan",
    done: false,
    createdAt: "2026-01-01",
    dueDate: null,
    startDate: null,
    stageId: `s-${category}`,
    stage: { id: `s-${category}`, name: over.done ? "Done" : "To do", color: "#111111", category },
    position: 0,
    effortHours: null,
    endDate: null,
    listId: null,
    note: null,
    tags: [],
    priority: "none",
    subtaskCount: 0,
    subtasksDone: 0,
    ...over,
  };
};


const mocks = vi.hoisted(() => ({
  listTodos: vi.fn(),
  setTodoDates: vi.fn(),
  setTodoPriority: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: mocks }));

function setup(todos: DueTodo[]) {
  mocks.listTodos.mockResolvedValue(todos);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TimelinePage />
    </QueryClientProvider>,
  );
}

// jsdom has no PointerEvent, so fireEvent.pointerDown/pointerMove build a plain Event and drop clientX.
// A MouseEvent of the same type carries the position the drag maths reads.
function firePointer(target: Element, type: "pointerdown" | "pointermove" | "pointerup", clientX: number) {
  fireEvent(target, new MouseEvent(type, { bubbles: true, cancelable: true, clientX }));
}

beforeEach(() => {
  vi.resetAllMocks();
});

test("a bar's only controls are its two drag zones; effort and Annotate are not on the timeline", async () => {
  setup([
    todo({ startDate: "2026-11-20", dueDate: "2026-11-30", effortHours: 4 }),
    todo({ id: "b", title: "Loose" }),
  ]);
  const bar = await screen.findByTestId("timeline-bar");
  const controls = within(bar).getAllByRole("button").map((b) => b.getAttribute("aria-label"));
  expect(controls).toEqual(['Start date of "Plan"', 'End date of "Plan"']);
  expect(screen.queryByLabelText(/Annotate/)).toBeNull();
  expect(screen.queryByLabelText(/Planned effort/)).toBeNull();
  expect(screen.queryByTestId("timeline-effort")).toBeNull();
});

test("a name in the names column opens the details and sits outside the bar", async () => {
  setup([todo({ startDate: "2026-11-20", dueDate: "2026-11-30" })]);
  const names = await screen.findByTestId("timeline-names");
  const open = within(names).getByRole("button", { name: 'Open details for "Plan"' });
  expect(open.textContent).toBe("Plan");
  expect(screen.getByTestId("timeline-bar").contains(open)).toBe(false);
});

test("date helpers use whole UTC days", () => {
  expect(fromDay(toDay("2026-03-29") + 1)).toBe("2026-03-30");
  expect(spanOf({ startDate: null, dueDate: "2026-05-02" })).toEqual({
    start: toDay("2026-05-02"),
    end: toDay("2026-05-02"),
  });
  expect(spanOf({ startDate: null, dueDate: null })).toBeNull();
});

test("handles stop at the other end and the window is at least today +-14", () => {
  expect(moveHandle({ start: 10, end: 12 }, "start", 5)).toEqual({ start: 12, end: 12 });
  expect(moveHandle({ start: 10, end: 12 }, "end", -5)).toEqual({ start: 10, end: 10 });
  expect(windowOf([], 100)).toEqual({ start: 86, end: 114 });
});

test("renders bars, today marker and the unscheduled aside", async () => {
  setup([
    todo({ id: "a", startDate: "2026-11-20", dueDate: "2026-11-30" }),
    todo({ id: "b", title: "Loose" }),
  ]);
  expect(await screen.findAllByTestId("timeline-bar")).toHaveLength(1);
  expect(screen.getByTestId("timeline-today")).toBeTruthy();
  expect(screen.getByTestId("timeline-unscheduled").textContent).toContain("Loose");
});

test("overdue label shows for open todos only", async () => {
  setup([
    todo({ id: "a", dueDate: "2000-01-01" }),
    todo({ id: "b", title: "Done one", dueDate: "2000-01-01", done: true }),
  ]);
  await screen.findAllByTestId("timeline-bar");
  expect(screen.getAllByText(/d overdue$/)).toHaveLength(1);
});

test("keyboard on the end handle patches dueDate; failure shows an alert", async () => {
  mocks.setTodoDates.mockRejectedValue(new Error("Start date must not be after Expected end"));
  setup([todo({ startDate: "2026-11-20", dueDate: "2026-11-30" })]);
  const handle = await screen.findByTestId("timeline-handle-end");
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  await waitFor(() => expect(mocks.setTodoDates).toHaveBeenCalledWith("a", { dueDate: "2026-12-01" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Start date must not be after");
});

test("clicking a handle focuses it without saving, then a key press patches once", async () => {
  mocks.setTodoDates.mockResolvedValue(todo({}));
  setup([todo({ startDate: "2026-11-20", dueDate: "2026-12-10" })]);
  const handle = await screen.findByTestId("timeline-handle-end");
  fireEvent.pointerDown(handle, { pointerId: 1, clientX: 100 });
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: 100 });
  expect(document.activeElement).toBe(handle);
  expect(mocks.setTodoDates).not.toHaveBeenCalled();
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  await waitFor(() => expect(mocks.setTodoDates).toHaveBeenCalledTimes(1));
  expect(mocks.setTodoDates).toHaveBeenCalledWith("a", { dueDate: "2026-12-11" });
});

test("dragging the end zone two days patches dueDate once, on release", async () => {
  mocks.setTodoDates.mockResolvedValue(todo({}));
  setup([todo({ startDate: "2026-11-20", dueDate: "2026-11-30" })]);
  const handle = await screen.findByTestId("timeline-handle-end");
  firePointer(handle, "pointerdown", 100);
  firePointer(handle, "pointermove", 180);
  expect(mocks.setTodoDates).not.toHaveBeenCalled();
  firePointer(handle, "pointerup", 180);
  await waitFor(() => expect(mocks.setTodoDates).toHaveBeenCalledTimes(1));
  expect(mocks.setTodoDates).toHaveBeenCalledWith("a", { dueDate: "2026-12-02" });
});

test("a pointer move with no readable position leaves the bar alone and saves nothing", async () => {
  setup([todo({ startDate: "2026-11-20", dueDate: "2026-11-30" })]);
  const handle = await screen.findByTestId("timeline-handle-end");
  firePointer(handle, "pointerdown", 100);
  fireEvent(handle, new Event("pointermove", { bubbles: true }));
  firePointer(handle, "pointerup", 100);
  expect(screen.getByTestId("timeline-bar")).toBeTruthy();
  expect(mocks.setTodoDates).not.toHaveBeenCalled();
});

test("scheduling an undated todo sends its date", async () => {
  mocks.setTodoDates.mockResolvedValue(todo({}));
  setup([todo({ title: "Loose" })]);
  const input = await screen.findByLabelText('Expected end for "Loose"');
  fireEvent.change(input, { target: { value: "2026-12-05" } });
  await waitFor(() => expect(mocks.setTodoDates).toHaveBeenCalledWith("a", { dueDate: "2026-12-05" }));
});

test("a done todo shows its actual end, styled late only when after the expected end", async () => {
  setup([
    todo({ id: "a", title: "Late one", startDate: "2026-11-20", dueDate: "2026-11-25", done: true, endDate: "2026-11-28" }),
    todo({ id: "b", title: "On time", startDate: "2026-11-20", dueDate: "2026-11-25", done: true, endDate: "2026-11-24" }),
    todo({ id: "c", title: "Open", startDate: "2026-11-20", dueDate: "2026-11-25", endDate: null }),
  ]);
  expect(await screen.findAllByTestId("timeline-actual-end")).toHaveLength(2);
  expect(screen.getByLabelText("Finished late: Late one")).toBeTruthy();
  expect(screen.queryByLabelText("Finished late: On time")).toBeNull();
});

test("a bar shows a priority icon named with the title and level and sets priority from its menu", async () => {
  mocks.setTodoPriority.mockResolvedValue({});
  setup([todo({ priority: "high", startDate: "2026-11-20", dueDate: "2026-11-30" })]);
  fireEvent.click(await screen.findByLabelText('Priority of "Plan": High'));
  fireEvent.click(screen.getByLabelText('Set priority of "Plan" to Urgent'));
  await waitFor(() => expect(mocks.setTodoPriority).toHaveBeenCalledWith("a", "urgent"));
});

test("an undated todo's card offers the two dates and no effort field", async () => {
  setup([todo({ title: "Loose", effortHours: 3 })]);
  const aside = await screen.findByTestId("timeline-unscheduled");
  expect(within(aside).getByLabelText('Start date for "Loose"')).toBeTruthy();
  expect(within(aside).getByLabelText('Expected end for "Loose"')).toBeTruthy();
  expect(within(aside).queryByLabelText(/Planned effort/)).toBeNull();
});

test("todayIn reads the calendar date in the given zone", () => {
  const now = new Date("2026-11-28T23:30:00Z");
  expect(todayIn("UTC", now)).toBe("2026-11-28");
  expect(todayIn("Pacific/Auckland", now)).toBe("2026-11-29");
  expect(todayIn("America/Los_Angeles", now)).toBe("2026-11-28");
});

test("focusDay picks today, else the nearest dated todo, else today", () => {
  const today = toDay("2026-11-28");
  expect(focusDay([], today)).toBe(today);
  expect(focusDay([todo({ startDate: "2026-11-25", dueDate: "2026-11-30" })], today)).toBe(today);
  expect(focusDay([todo({ dueDate: "2026-12-30" }), todo({ id: "b", dueDate: "2026-10-01" })], today)).toBe(toDay("2026-12-30"));
  expect(focusDay([todo({ startDate: "2026-01-01", dueDate: "2026-01-10" })], today)).toBe(toDay("2026-01-10"));
});

test("Previous and Next scroll the chart by one visible page; names sit outside the scroller", async () => {
  setup([todo({ startDate: "2026-11-20", dueDate: "2026-11-30" })]);
  const chart = await screen.findByTestId("timeline-chart");
  Object.defineProperty(chart, "clientWidth", { value: 300, configurable: true });
  chart.scrollLeft = 500;
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(chart.scrollLeft).toBe(800);
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(chart.scrollLeft).toBe(500);
  expect(screen.getByRole("button", { name: "Today" })).toBeTruthy();
  expect(chart.contains(screen.getByTestId("timeline-names"))).toBe(false);
});

test("renders with an invalid navigator.language", async () => {
  vi.stubGlobal("navigator", { ...navigator, language: "zz-invalid-@@" });
  try {
    setup([todo({ startDate: "2026-11-20", dueDate: "2026-11-30" })]);
    expect(await screen.findByTestId("timeline-bar")).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("bars carry their title and the dates are edited in the drawer, not inline", async () => {
  setup([todo({ startDate: "2026-11-20", dueDate: "2026-11-30" })]);
  expect((await screen.findByTestId("timeline-bar-label")).textContent).toBe("Plan");
  expect(screen.queryByTestId("timeline-start-date")).toBeNull();
  expect(screen.queryByTestId("timeline-expected-end")).toBeNull();
});

test("the due pill sits inside the bar and Day/Week report which zoom is on", async () => {
  setup([todo({ dueDate: "2000-01-01" })]);
  const bar = await screen.findByTestId("timeline-bar");
  expect(within(bar).getByTestId("due-chip").textContent).toMatch(/d overdue$/);
  expect(screen.getByRole("button", { name: "Day" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Week" }));
  expect(screen.getByRole("button", { name: "Week" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "Day" }).getAttribute("aria-pressed")).toBe("false");
});

test("agendaOrder lists scheduled todos by start date and the agenda renders them", async () => {
  const a = todo({ id: "a", title: "Later", startDate: "2026-12-10", dueDate: "2026-12-12" });
  const b = todo({ id: "b", title: "Sooner", dueDate: "2026-11-02" });
  const c = todo({ id: "c", title: "Loose" });
  expect(agendaOrder([a, b, c]).map((t) => t.id)).toEqual(["b", "a"]);
  setup([a, b, c]);
  await screen.findByTestId("timeline-agenda");
  expect(screen.getByTestId("timeline-agenda-a")).toBeTruthy();
  expect(screen.queryByTestId("timeline-agenda-c")).toBeNull();
});

test("viewFor draws the days around the viewport, moving only in whole quanta", () => {
  expect(viewFor(0, 2400, 40)).toEqual({ from: -30, to: 90 });
  expect(viewFor(4000, 1000, 40)).toEqual({ from: 60, to: 180 });
  expect(viewFor(4040, 1000, 40)).toEqual({ from: 60, to: 180 });
});

test("a todo dated centuries out does not give the header a cell for every day, and scrolling moves the window", async () => {
  setup([todo({ startDate: "2026-12-01", dueDate: "2999-12-31" })]);
  const chart = await screen.findByTestId("timeline-chart");
  const days = () => document.querySelectorAll(".tl-day").length;
  const offset = () => (document.querySelector(".tl-hrow") as HTMLElement).style.paddingLeft;
  expect(days()).toBeGreaterThan(0);
  expect(days()).toBeLessThan(400);

  chart.scrollLeft = 40 * 20_000;
  fireEvent.scroll(chart);
  expect(days()).toBeLessThan(400);
  expect(parseInt(offset(), 10)).toBeGreaterThan(40 * 19_000);
});
