import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DueTodo, StageCategory } from "@/lib/api";
import ProgressPage from "./ProgressPage";

const mocks = vi.hoisted(() => ({
  listTodos: vi.fn(),
  listLists: vi.fn(),
  listStages: vi.fn(),
  listAnnotations: vi.fn(),
  getTodoDetail: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: mocks,
}));

const STAGES: Record<StageCategory, { id: string; name: string; color: string; category: StageCategory }> = {
  backlog: { id: "sb", name: "Ideas", color: "#9ca3af", category: "backlog" },
  not_started: { id: "sn", name: "To do", color: "#9ca3af", category: "not_started" },
  in_progress: { id: "sp", name: "Doing", color: "#3b82f6", category: "in_progress" },
  done: { id: "sd", name: "Shipped", color: "#22c55e", category: "done" },
  cancelled: { id: "sc", name: "Dropped", color: "#ef4444", category: "cancelled" },
};

// Every stage of the workflow in order, so the Ideas stage is one no seeded todo is in.
const WORKFLOW = (["backlog", "not_started", "in_progress", "done", "cancelled"] as StageCategory[]).map((category, position) => ({
  ...STAGES[category],
  position,
  allowedNext: null,
}));

function todo(id: string, category: StageCategory, over: Partial<DueTodo> = {}): DueTodo {
  const stage = STAGES[category];
  return {
    id,
    title: `Todo ${id}`,
    done: category === "done",
    createdAt: "2026-11-01T00:00:00.000Z",
    dueDate: null,
    startDate: null,
    stageId: stage.id,
    stage,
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
}

// The design's seeded week, cut down. Today is Sunday 2026-11-29, so the 14-day window is the 16th to the 29th.
const SEED: DueTodo[] = [
  todo("done-a", "done", { title: "Ship the tour", endDate: "2026-11-29", dueDate: "2026-11-29", effortHours: 2, listId: "l1", priority: "medium" }),
  todo("done-b", "done", { title: "Audit tokens", endDate: "2026-11-20", dueDate: "2026-11-18", effortHours: 3, listId: "l1", priority: "high" }),
  todo("done-c", "done", { title: "Renew domain", endDate: "2026-11-16", effortHours: 0.5 }),
  todo("done-d", "done", { title: "Old chore", endDate: "2026-11-10", effortHours: 1 }),
  todo("open-a", "in_progress", { title: "Fix glass blur", dueDate: "2026-11-29", effortHours: 4, listId: "l2", priority: "urgent" }),
  todo("open-b", "not_started", { title: "Call landlord", dueDate: "2026-11-26", effortHours: 0.5, listId: "l2", priority: "low" }),
  todo("drop", "cancelled", { title: "Dropped idea", dueDate: "2026-11-27", effortHours: 8 }),
];

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProgressPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
  window.history.replaceState(null, "", "/");
  mocks.listTodos.mockResolvedValue(SEED);
  mocks.listLists.mockResolvedValue([
    { id: "l1", name: "Work", createdAt: "2026-11-01", shareCount: 0 },
    { id: "l2", name: "Personal", createdAt: "2026-11-01", shareCount: 0 },
  ]);
  mocks.listStages.mockResolvedValue(WORKFLOW);
  mocks.listAnnotations.mockResolvedValue([]);
  mocks.getTodoDetail.mockReturnValue(new Promise(() => {}));
});

afterEach(() => {
  vi.useRealTimers();
});

test("asks for every todo with no filter", async () => {
  setup();
  await screen.findByTestId("progress-kpi-completed");
  expect(mocks.listTodos).toHaveBeenCalledWith({});
});

test("shows the four tiles worked out from the todo list", async () => {
  setup();
  const completed = await screen.findByTestId("progress-kpi-completed");
  expect(within(completed).getByText("Completed")).toBeTruthy();
  expect(within(completed).getByText("3")).toBeTruthy();
  expect(within(completed).getByText("2 more than the 14 days before")).toBeTruthy();

  const throughput = screen.getByTestId("progress-kpi-throughput");
  expect(within(throughput).getByText("1.5")).toBeTruthy();
  expect(within(throughput).getByText("0.2 per day on average")).toBeTruthy();

  const onTime = screen.getByTestId("progress-kpi-on-time");
  expect(within(onTime).getByText("50")).toBeTruthy();
  expect(within(onTime).getByText("1 of 2 finished by their due date")).toBeTruthy();

  const effort = screen.getByTestId("progress-kpi-effort");
  expect(within(effort).getByTestId("progress-tile-effort-done").textContent).toBe("6.5");
  expect(within(effort).getByTestId("progress-tile-effort-planned").textContent).toBe("11");
  expect(within(effort).getByText("4.5 h left")).toBeTruthy();
});

test("names the 14-day range and the two series in the head", async () => {
  setup();
  // The range is in the head from the first render; the legend names the chart's series, so it appears with the chart once the todos load.
  expect(await screen.findByText("7-day average")).toBeTruthy();
  expect(screen.getByText("Nov 16 – Nov 29")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Progress" })).toBeTruthy();
  expect(screen.getByText("Completed", { selector: ".pg-legend span" })).toBeTruthy();
});

test("draws 14 bars with the average line, and lists the days for a screen reader", async () => {
  setup();
  const chart = await screen.findByTestId("progress-chart");
  expect(chart.getAttribute("role")).toBe("img");
  expect(chart.getAttribute("aria-label")).toBe("Todos completed per day over the last 14 days");
  expect(chart.querySelector(".pg-y")?.textContent).toBe("210");

  const columns = chart.querySelectorAll(".pg-col");
  expect(columns).toHaveLength(14);
  const today = chart.querySelectorAll(".pg-col.on");
  expect(today).toHaveLength(1);
  expect(today[0]).toBe(columns[13]);
  expect(today[0].getAttribute("title")).toBe("Nov 29, 2026: 1 done, 2 h");
  expect(today[0].querySelector(".pg-n")?.textContent).toBe("1");
  expect(columns[1].querySelector(".pg-n")?.textContent).toBe("");

  expect(chart.querySelector(".pg-line path")?.getAttribute("d")?.startsWith("M5.0 ")).toBe(true);

  const days = within(screen.getByLabelText("Completed per day")).getAllByRole("listitem");
  expect(days).toHaveLength(14);
  expect(screen.getByText("2026-11-29: 1")).toBeTruthy();
  expect(screen.getByText("2026-11-20: 1")).toBeTruthy();
  expect(screen.getByText("2026-11-17: 0")).toBeTruthy();
});

test("shows the pipeline per stage, with the cancelled stage in it", async () => {
  setup();
  const done = await screen.findByTestId("progress-stage-sd");
  expect(within(done).getByText("Shipped")).toBeTruthy();
  expect(within(done).getByText("6.5 h")).toBeTruthy();
  expect(within(done).getByText("4")).toBeTruthy();
  expect(within(screen.getByTestId("progress-stage-sc")).getByText("Dropped")).toBeTruthy();
  expect(within(screen.getByTestId("progress-stage-sn")).getByText("0.5 h")).toBeTruthy();
  expect(
    screen.getByRole("img", { name: "Ideas 0, To do 1, Doing 1, Shipped 4, Dropped 1" }),
  ).toBeTruthy();
});

test("lists every stage in the pipeline, the ones holding no todo as 0, and draws only the filled ones in the bar", async () => {
  setup();
  const ideas = await screen.findByTestId("progress-stage-sb");
  expect(within(ideas).getByText("Ideas")).toBeTruthy();
  expect(within(ideas).getByText("0 h")).toBeTruthy();
  expect(within(ideas).getByText("0")).toBeTruthy();
  const rows = Array.from(document.querySelectorAll("[data-testid^='progress-stage-']"));
  expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual([
    "progress-stage-sb",
    "progress-stage-sn",
    "progress-stage-sp",
    "progress-stage-sd",
    "progress-stage-sc",
  ]);
  const bar = screen.getByRole("img", { name: /^Ideas 0, / });
  expect(bar.querySelectorAll("span")).toHaveLength(4);
});

test("lists the stages of an account whose todos are all in one stage", async () => {
  mocks.listTodos.mockResolvedValue([todo("only", "not_started")]);
  setup();
  expect(await screen.findByTestId("progress-stage-sn")).toBeTruthy();
  for (const id of ["sb", "sp", "sd", "sc"]) {
    expect(within(screen.getByTestId(`progress-stage-${id}`)).getByText("0")).toBeTruthy();
  }
});

test("falls back to the stages that hold a todo, and says so, when the stages cannot be loaded", async () => {
  mocks.listStages.mockRejectedValue(new Error("nope"));
  setup();
  expect(await screen.findByText("Stages with no todos could not be listed.")).toBeTruthy();
  expect(screen.getByTestId("progress-stage-sd")).toBeTruthy();
  expect(screen.queryByTestId("progress-stage-sb")).toBeNull();
  expect(screen.getByTestId("progress-kpi-completed")).toBeTruthy();
});

test("rolls todos up per list, with No list last, once the lists have loaded", async () => {
  setup();
  const work = await screen.findByTestId("progress-list-l1");
  expect(within(work).getByText("Work")).toBeTruthy();
  expect(within(work).getByText("0 h left")).toBeTruthy();
  expect(within(work).getByText("2/2")).toBeTruthy();
  const personal = screen.getByTestId("progress-list-l2");
  expect(within(personal).getByText("4.5 h left")).toBeTruthy();
  expect(within(personal).getByText("0/2")).toBeTruthy();
  const none = screen.getByTestId("progress-list-none");
  expect(within(none).getByText("No list")).toBeTruthy();
  expect(within(none).getByText("2/2")).toBeTruthy();
});

test("counts open todos per priority and leaves done and cancelled ones out", async () => {
  setup();
  const urgent = await screen.findByTestId("progress-priority-urgent");
  expect(within(urgent).getByText("Urgent")).toBeTruthy();
  expect(within(urgent).getByText("1")).toBeTruthy();
  expect(within(screen.getByTestId("progress-priority-high")).getByText("0")).toBeTruthy();
  expect(within(screen.getByTestId("progress-priority-low")).getByText("1")).toBeTruthy();
  expect(within(screen.getByTestId("progress-priority-none")).getByText("No priority")).toBeTruthy();
});

test("lists what is overdue or due this week, earliest first, with its list and when", async () => {
  setup();
  const list = await screen.findByTestId("progress-upcoming");
  const rows = within(list).getAllByRole("listitem");
  expect(rows).toHaveLength(2);
  expect(rows[0].textContent).toContain("Call landlord");
  expect(rows[0].textContent).toContain("3d overdue");
  expect(rows[1].textContent).toContain("Fix glass blur");
  expect(rows[1].textContent).toContain("Today");
  await waitFor(() => expect(within(rows[0]).getByText("Personal")).toBeTruthy());
});

test("opens a todo in the side panel from a Due this week row", async () => {
  setup();
  const list = await screen.findByTestId("progress-upcoming");
  await userEvent.click(within(list).getByRole("button", { name: 'Open details for "Fix glass blur"' }));
  expect(await screen.findByRole("dialog", { name: "Todo details" })).toBeTruthy();
  expect(window.location.search).toBe("?todo=open-a");
});

test("lists the newest completed first with how on time each was, and an Annotate control each", async () => {
  mocks.listAnnotations.mockResolvedValue([
    { id: "n1", todoId: "done-b", view: "progress", body: "p", createdAt: "x", updatedAt: "x" },
  ]);
  setup();
  const list = await screen.findByTestId("progress-recent");
  const rows = within(list).getAllByRole("listitem");
  expect(rows.map((r) => within(r).getByText(/^(On time|Late \d+d)$/).textContent)).toEqual([
    "On time",
    "Late 2d",
    "On time",
    "On time",
  ]);
  expect(rows[0].textContent).toContain("Ship the tour");
  expect(rows[0].textContent).toContain("Nov 29");
  expect(rows[1].textContent).toContain("Audit tokens");
  expect(rows[1].textContent).toContain("Nov 20");
  expect(within(list).getByLabelText('Annotate "Ship the tour"')).toBeTruthy();
  expect(within(list).getByLabelText('Annotate "Audit tokens"')).toBeTruthy();
  expect(await within(list).findByLabelText('Annotation for "Audit tokens"')).toBeTruthy();
  expect(mocks.listAnnotations).toHaveBeenCalledWith("progress");
});

test("shows at most 6 recently completed todos and never a cancelled one", async () => {
  mocks.listTodos.mockResolvedValue([
    ...Array.from({ length: 8 }, (_, i) => todo(`d${i}`, "done", { title: `Finished ${i}`, endDate: `2026-11-0${i + 1}` })),
    todo("gone", "cancelled", { title: "Never", done: true, endDate: "2026-11-29" }),
  ]);
  setup();
  const list = await screen.findByTestId("progress-recent");
  expect(within(list).getAllByRole("listitem")).toHaveLength(6);
  expect(within(list).getByText("Finished 7")).toBeTruthy();
  expect(within(list).queryByText("Finished 1")).toBeNull();
  expect(within(list).queryByText("Never")).toBeNull();
});

test("says so in the two lists when nothing is due and nothing is done", async () => {
  mocks.listTodos.mockResolvedValue([todo("only", "not_started")]);
  setup();
  expect(await screen.findByText("Nothing due in the next 7 days.")).toBeTruthy();
  expect(screen.getByText("No completed todos yet.")).toBeTruthy();
  expect(screen.queryByTestId("progress-recent")).toBeNull();
  expect(screen.getByTestId("progress-chart")).toBeTruthy();
});

test("shows the empty state when there are no todos", async () => {
  mocks.listTodos.mockResolvedValue([]);
  setup();
  expect(await screen.findByText(/No todos yet/)).toBeTruthy();
  expect(screen.queryByTestId("progress-chart")).toBeNull();
  expect(screen.queryByTestId("progress-kpi-completed")).toBeNull();
});

test("shows loading, then an alert on failure, and loads on Try again", async () => {
  mocks.listTodos.mockRejectedValueOnce(new Error("boom")).mockResolvedValue(SEED);
  setup();
  expect(screen.getByRole("status", { name: /Loading progress/ })).toBeTruthy();
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("could not be loaded");
  await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  expect(await screen.findByTestId("progress-kpi-completed")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("keeps the page up when the lists cannot be loaded, and says so under By list", async () => {
  mocks.listLists.mockRejectedValue(new Error("nope"));
  setup();
  expect(await screen.findByText("Your lists could not be loaded.")).toBeTruthy();
  expect(screen.queryByTestId("progress-list-l1")).toBeNull();
  expect(screen.getByTestId("progress-kpi-completed")).toBeTruthy();
  const rows = within(screen.getByTestId("progress-upcoming")).getAllByRole("listitem");
  expect(rows[0].textContent).not.toContain("Personal");
});
