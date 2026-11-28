import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { TodoStats } from "@/lib/api";
import ProgressPage from "./ProgressPage";

const mocks = vi.hoisted(() => ({
  getTodoStats: vi.fn(),
  listTodos: vi.fn(),
  listAnnotations: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: mocks }));

const days = Array.from({ length: 14 }, (_, i) => ({
  date: `2026-11-${String(14 + i).padStart(2, "0")}`,
  count: i === 13 ? 2 : 0,
}));

const stats = (over: Partial<TodoStats> = {}): TodoStats => ({
  counts: { byCategory: { backlog: 1, notStarted: 2, inProgress: 2, done: 5, cancelled: 4 }, total: 10 },
  byStage: [
    { id: "s1", stageId: "s1", name: "Ideas", color: "#111111", category: "backlog", count: 1 },
    { id: "s2", stageId: "s2", name: "Dropped", color: "#222222", category: "cancelled", count: 4 },
  ],
  completionPercent: 50,
  overdue: 1,
  completedPerDay: days,
  effort: { planned: 12.34, done: 4 },
  lateCount: 2,
  ...over,
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProgressPage />
    </QueryClientProvider>,
  );
}

// jsdom has no ResizeObserver, which recharts' ResponsiveContainer needs on mount.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  mocks.listTodos.mockResolvedValue([]);
  mocks.listAnnotations.mockResolvedValue([]);
});

const done = (id: string, createdAt: string) => ({
  id,
  title: `Done ${id}`,
  done: true,
  createdAt,
  dueDate: null,
  startDate: null,
  stageId: "sd",
  stage: { id: "sd", name: "Shipped", color: "#000000", category: "done" },
  position: 0,
});

test("lists the 5 newest completed todos with an Annotate control each", async () => {
  mocks.getTodoStats.mockResolvedValue(stats());
  mocks.listTodos.mockResolvedValue([
    ...Array.from({ length: 6 }, (_, i) => done(String(i), `2026-01-0${i + 1}`)),
    { ...done("open", "2026-02-01"), done: false, stageId: "st", stage: { id: "st", name: "Queued", color: "#000000", category: "not_started" } },
  ]);
  mocks.listAnnotations.mockResolvedValue([
    { id: "n1", todoId: "5", view: "progress", body: "p", createdAt: "x", updatedAt: "x" },
  ]);
  setup();
  const list = await screen.findByTestId("progress-recent");
  expect(within(list).getAllByRole("listitem")).toHaveLength(5);
  expect(within(list).queryByText("Done 0")).toBeNull();
  expect(within(list).queryByText("open")).toBeNull();
  expect(within(list).getByLabelText('Annotate "Done 5"')).toBeTruthy();
  expect(await within(list).findByLabelText('Annotation for "Done 5"')).toBeTruthy();
  expect(mocks.listAnnotations).toHaveBeenCalledWith("progress");
});

test("renders tiles, percent and a readable per-day list", async () => {
  mocks.getTodoStats.mockResolvedValue(stats());
  setup();
  expect((await screen.findByTestId("progress-tile-overdue")).textContent).toContain("1");
  expect(screen.queryByTestId("progress-tile-todo")).toBeNull();
  expect(screen.queryByTestId("progress-tile-in-progress")).toBeNull();
  expect(screen.queryByTestId("progress-tile-done")).toBeNull();
  expect(screen.getByTestId("progress-tile-effort-planned").textContent).toContain("Planned effort (h)");
  expect(screen.getByTestId("progress-tile-effort-done").textContent).toContain("Done effort (h)");
  expect(screen.getByTestId("progress-tile-effort-planned").textContent).toContain("12.3");
  expect(screen.getByTestId("progress-tile-effort-done").textContent).toContain("4");
  expect(screen.getByTestId("progress-tile-late").textContent).toContain("2");
  expect(screen.getByTestId("progress-percent").textContent).toBe("50%");
  expect(screen.getByTestId("progress-chart")).toBeTruthy();
  expect(within(screen.getByLabelText("Completed per day")).getAllByRole("listitem")).toHaveLength(14);
  expect(screen.getByText("2026-11-27: 2")).toBeTruthy();
  expect(screen.getByText("2026-11-14: 0")).toBeTruthy();
});

test("shows the empty state when there are no todos", async () => {
  mocks.getTodoStats.mockResolvedValue(
    stats({ counts: { byCategory: { backlog: 0, notStarted: 0, inProgress: 0, done: 0, cancelled: 0 }, total: 0 }, completionPercent: 0, overdue: 0 }),
  );
  setup();
  expect(await screen.findByText(/No todos yet/)).toBeTruthy();
  expect(screen.queryByTestId("progress-chart")).toBeNull();
});

test("shows zero effort and late tiles when there is no effort", async () => {
  mocks.getTodoStats.mockResolvedValue(stats({ effort: { planned: 0, done: 0 }, lateCount: 0 }));
  setup();
  expect((await screen.findByTestId("progress-tile-effort-planned")).textContent).toContain("0");
  expect(screen.getByTestId("progress-tile-effort-done").textContent).toContain("0");
  expect(screen.getByTestId("progress-tile-late").textContent).toContain("0");
});

test("shows loading, then an alert on failure", async () => {
  mocks.getTodoStats.mockRejectedValue(new Error("boom"));
  setup();
  expect(screen.getByRole("status", { name: /Loading progress/ })).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toContain("could not be loaded");
});

test("shows per-stage counts keyed to stage ids, and cancelled todos stay out of recently completed", async () => {
  mocks.getTodoStats.mockResolvedValue(stats());
  mocks.listTodos.mockResolvedValue([
    done("keep", "2026-01-01"),
    { ...done("gone", "2026-01-02"), stageId: "s2", stage: { id: "s2", name: "Dropped", color: "#222222", category: "cancelled" } },
  ]);
  setup();
  expect((await screen.findByTestId("progress-stage-s1")).textContent).toContain("1");
  expect(screen.getByTestId("progress-stage-s2").textContent).toContain("4");
  const list = await screen.findByTestId("progress-recent");
  expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  expect(within(list).getByText("Done keep")).toBeTruthy();
});
