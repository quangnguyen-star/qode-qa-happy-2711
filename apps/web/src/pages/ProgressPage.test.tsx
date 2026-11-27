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
  counts: { todo: 3, inProgress: 2, done: 5, total: 10 },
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
  status: "done",
  position: 0,
});

test("lists the 5 newest completed todos with an Annotate control each", async () => {
  mocks.getTodoStats.mockResolvedValue(stats());
  mocks.listTodos.mockResolvedValue([
    ...Array.from({ length: 6 }, (_, i) => done(String(i), `2026-01-0${i + 1}`)),
    { ...done("open", "2026-02-01"), done: false, status: "todo" },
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
  expect((await screen.findByTestId("progress-tile-todo")).textContent).toContain("3");
  expect(screen.getByTestId("progress-tile-in-progress").textContent).toContain("2");
  expect(screen.getByTestId("progress-tile-done").textContent).toContain("5");
  expect(screen.getByTestId("progress-tile-overdue").textContent).toContain("1");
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
    stats({ counts: { todo: 0, inProgress: 0, done: 0, total: 0 }, completionPercent: 0, overdue: 0 }),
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
  expect(screen.getByText(/Loading progress/)).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toContain("boom");
});
