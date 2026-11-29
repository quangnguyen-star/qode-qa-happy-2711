import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DueTodo, StageCategory } from "@/lib/api";
import { ShellListProvider, useShellList } from "./ShellContext";
import { TodayDashboard, todayStats } from "./TodayDashboard";

// Wednesday 17 June 2026, 09:05 local: the week runs Monday 15 to Sunday 21.
const NOW = new Date(2026, 5, 17, 9, 5);

const todo = (over: Partial<DueTodo>) =>
  ({ id: "x", title: "T", done: false, dueDate: null, endDate: null, position: 1, ...over }) as DueTodo;
const staged = (category: StageCategory, over: Partial<DueTodo>) =>
  todo({ done: category === "done", stage: { id: category, name: category, color: "#888888", category }, ...over });

const TODOS: DueTodo[] = [
  todo({ id: "stale", title: "Old report", dueDate: "2026-06-10" }),
  staged("not_started", { id: "late", title: "Pay rent", dueDate: "2026-06-15", effortHours: 2 }),
  staged("in_progress", { id: "now", title: "Ship toast", dueDate: "2026-06-17", effortHours: 1 }),
  staged("backlog", { id: "soon", title: "Plan trip", dueDate: "2026-06-19", effortHours: 3 }),
  staged("backlog", { id: "far", title: "Quarter review", dueDate: "2026-06-30", effortHours: 4 }),
  staged("done", { id: "fin", title: "Old chore", dueDate: "2026-06-11", effortHours: 9 }),
  staged("cancelled", { id: "gone", title: "Dropped idea", effortHours: 5 }),
];

function PickList() {
  const { select } = useShellList();
  return (
    <button type="button" onClick={() => select({ id: "l1", name: "Work" })}>
      pick list
    </button>
  );
}

function renderBand(todos: DueTodo[] = TODOS, pageTitle = "List") {
  const loc = memoryLocation({ path: "/", record: true });
  render(
    <Router hook={loc.hook}>
      <ShellListProvider>
        <PickList />
        <TodayDashboard todos={todos} pageTitle={pageTitle} />
      </ShellListProvider>
    </Router>,
  );
  return loc;
}

const stat = (id: "stat-overdue" | "stat-today" | "stat-effort") => screen.getByTestId(id).textContent;

describe("todayStats", () => {
  it("leaves cancelled todos out of the total and the effort left, so the ring can reach 100%", () => {
    const stats = todayStats(
      [staged("done", { id: "d" }), staged("cancelled", { id: "c", effortHours: 5 }), staged("in_progress", { id: "o", effortHours: 2 })],
      NOW,
    );
    expect(stats).toMatchObject({ done: 1, total: 2, effortLeft: 2 });
  });

  it("still counts overdue and due today like the rail badge", () => {
    const stats = todayStats([todo({ id: "o", dueDate: "2026-06-16" }), todo({ id: "t", dueDate: "2026-06-17" })], NOW);
    expect(stats).toMatchObject({ overdue: 1, dueToday: 1 });
  });
});

describe("TodayDashboard", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    window.matchMedia = originalMatchMedia;
  });

  describe("tabs and collapse", () => {
    it("offers Today and Week as tabs and a real Collapse button in the same strip", () => {
      renderBand();
      const strip = screen.getByRole("tablist");
      const today = within(strip).getByRole("tab", { name: "Today" });
      const week = within(strip).getByRole("tab", { name: "Week" });
      expect(today).toHaveAttribute("aria-selected", "true");
      expect(week).toHaveAttribute("aria-selected", "false");
      const collapse = within(strip).getByRole("button", { name: "Collapse" });
      expect(collapse).toHaveAttribute("data-testid", "today-collapse");
      expect(collapse).toHaveAttribute("aria-expanded", "true");
      expect(collapse).toHaveAttribute("aria-controls", "today-body");
      expect(document.getElementById("today-body")).not.toBeNull();
    });

    it("collapses and expands, renaming the button", async () => {
      renderBand();
      await userEvent.click(screen.getByRole("button", { name: "Collapse" }));
      expect(screen.queryByTestId("stat-overdue")).toBeNull();
      expect(document.getElementById("today-body")).toBeNull();
      const expand = screen.getByRole("button", { name: "Expand" });
      expect(expand).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByRole("tab", { name: "Week" })).toBeInTheDocument();
      await userEvent.click(expand);
      expect(screen.getByTestId("stat-overdue")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Collapse" })).toHaveAttribute("aria-expanded", "true");
    });

    it("starts collapsed under 900px and a tab click opens it", async () => {
      window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
      renderBand();
      expect(screen.getByRole("button", { name: "Expand" })).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByTestId("stat-overdue")).toBeNull();
      await userEvent.click(screen.getByRole("tab", { name: "Week" }));
      expect(screen.getByTestId("stat-overdue")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Collapse" })).toBeInTheDocument();
    });

    it("moves between the tabs with the arrow keys and rolls the tab stop", () => {
      renderBand();
      const today = screen.getByRole("tab", { name: "Today" });
      const week = screen.getByRole("tab", { name: "Week" });
      expect(today).toHaveAttribute("tabindex", "0");
      expect(week).toHaveAttribute("tabindex", "-1");
      fireEvent.keyDown(today, { key: "ArrowRight" });
      expect(week).toHaveAttribute("aria-selected", "true");
      expect(week).toHaveAttribute("tabindex", "0");
      expect(today).toHaveAttribute("tabindex", "-1");
      expect(week).toHaveFocus();
      fireEvent.keyDown(week, { key: "ArrowLeft" });
      expect(today).toHaveAttribute("aria-selected", "true");
      expect(today).toHaveFocus();
    });
  });

  describe("summary", () => {
    it("words the counts in lowercase and keeps the stat testids", () => {
      renderBand();
      const summary = screen.getByTestId("band-summary");
      expect(summary).toHaveTextContent("2 overdue · 1 due today");
      expect(summary).toHaveTextContent("10h effort left");
      expect(stat("stat-overdue")).toBe("2");
      expect(stat("stat-today")).toBe("1");
      expect(stat("stat-effort")).toBe("10h");
    });

    it("names the page and the selected list, or All lists", async () => {
      renderBand();
      expect(screen.getByTestId("band-summary-title")).toHaveTextContent("List · All lists");
      await userEvent.click(screen.getByRole("button", { name: "pick list" }));
      expect(screen.getByTestId("band-summary-title")).toHaveTextContent("List · Work");
    });

    it("shows the current page title", () => {
      renderBand(TODOS, "Board");
      expect(screen.getByTestId("band-summary-title")).toHaveTextContent("Board · All lists");
    });

    it("scopes every count to this week on the Week tab", async () => {
      renderBand();
      await userEvent.click(screen.getByRole("tab", { name: "Week" }));
      expect(screen.getByRole("tab", { name: "Week" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByTestId("band-summary")).toHaveTextContent("1 overdue · 1 due today");
      expect(stat("stat-effort")).toBe("6h");
      await userEvent.click(screen.getByRole("tab", { name: "Today" }));
      expect(stat("stat-overdue")).toBe("2");
      expect(stat("stat-effort")).toBe("10h");
    });
  });

  describe("next up", () => {
    it("shows the due label and title of the first open dated todo and opens its details", async () => {
      const loc = renderBand();
      const next = screen.getByTestId("band-next");
      expect(within(next).getByText("Overdue · 7d")).toBeInTheDocument();
      expect(within(next).getByText("Old report")).toBeInTheDocument();
      await userEvent.click(within(next).getByRole("button", { name: "Open Old report" }));
      expect(loc.history?.at(-1)).toMatch(/todo=stale/);
    });

    it("says nothing is due when no open todo has a due date", () => {
      renderBand([todo({ id: "a", title: "No date" }), staged("done", { id: "b", title: "Finished", dueDate: "2026-06-01" })]);
      const next = screen.getByTestId("band-next");
      expect(within(next).getByText("Nothing due")).toBeInTheDocument();
      expect(within(next).getByText("Add a due date to see it here")).toBeInTheDocument();
      expect(within(next).queryByRole("button")).toBeNull();
    });

    it("follows the Week scope", async () => {
      renderBand();
      await userEvent.click(screen.getByRole("tab", { name: "Week" }));
      const next = screen.getByTestId("band-next");
      expect(within(next).getByText("Pay rent")).toBeInTheDocument();
      expect(within(next).getByText("Overdue · 2d")).toBeInTheDocument();
    });
  });

  describe("focus", () => {
    it("shows the ring, the focus todo and its due label", () => {
      renderBand();
      const ring = screen.getByTestId("progress-ring");
      expect(ring).toHaveAttribute("role", "img");
      expect(ring).toHaveAttribute("aria-label", "17% done");
      const focus = screen.getByTestId("band-focus");
      expect(focus).toHaveTextContent("1 of 6 done");
      expect(within(focus).getByText("Old report")).toBeInTheDocument();
      expect(focus).toHaveTextContent("Focus · Overdue · 7d");
    });

    it("walks the same order as next up with Previous and Following, wrapping at both ends", async () => {
      renderBand();
      const focus = screen.getByTestId("band-focus");
      const following = within(focus).getByRole("button", { name: "Following todo" });
      const previous = within(focus).getByRole("button", { name: "Previous todo" });
      await userEvent.click(following);
      expect(within(focus).getByText("Pay rent")).toBeInTheDocument();
      expect(focus).toHaveTextContent("Focus · Overdue · 2d");
      await userEvent.click(previous);
      await userEvent.click(previous);
      expect(within(focus).getByText("Quarter review")).toBeInTheDocument();
      await userEvent.click(following);
      expect(within(focus).getByText("Old report")).toBeInTheDocument();
    });

    it("opens the details of the focus todo from the play control", async () => {
      const loc = renderBand();
      const focus = screen.getByTestId("band-focus");
      await userEvent.click(within(focus).getByRole("button", { name: "Following todo" }));
      await userEvent.click(within(focus).getByRole("button", { name: "Open focus todo" }));
      expect(loc.history?.at(-1)).toMatch(/todo=late/);
    });

    it("disables the cursor with fewer than two todos and the play control with none", () => {
      renderBand([todo({ id: "only", title: "Only one", dueDate: "2026-06-18" })]);
      expect(screen.getByRole("button", { name: "Previous todo" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Following todo" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Open focus todo" })).toBeEnabled();
    });

    it("has an empty state when there is nothing to focus on", () => {
      renderBand([]);
      const focus = screen.getByTestId("band-focus");
      expect(within(focus).getByText("Nothing to focus on")).toBeInTheDocument();
      expect(within(focus).getByRole("button", { name: "Open focus todo" })).toBeDisabled();
      expect(screen.getByTestId("progress-ring")).toHaveAttribute("aria-label", "0% done");
    });
  });

  describe("meters", () => {
    it("counts To do, Doing and Done and leaves cancelled out", () => {
      renderBand();
      expect(screen.getByTestId("meter-todo")).toHaveAttribute("aria-label", "To do 4");
      expect(screen.getByTestId("meter-doing")).toHaveAttribute("aria-label", "Doing 1");
      expect(screen.getByTestId("meter-done")).toHaveAttribute("aria-label", "Done 1");
      expect(screen.getByTestId("meter-todo").querySelector("b")).toHaveStyle({ height: "67%" });
      expect(screen.getByTestId("meter-done").querySelector("b")).toHaveStyle({ height: "17%" });
    });

    it("labels the three bars and scopes them to the week", async () => {
      renderBand();
      const meters = screen.getByTestId("today-meters");
      for (const label of ["To do", "Doing", "Done"]) expect(within(meters).getByText(label)).toBeInTheDocument();
      await userEvent.click(screen.getByRole("tab", { name: "Week" }));
      expect(screen.getByTestId("meter-todo")).toHaveAttribute("aria-label", "To do 2");
      expect(screen.getByTestId("meter-doing")).toHaveAttribute("aria-label", "Doing 1");
      expect(screen.getByTestId("meter-done")).toHaveAttribute("aria-label", "Done 0");
    });

    it("draws empty bars when there are no todos", () => {
      renderBand([]);
      expect(screen.getByTestId("meter-todo").querySelector("b")).toHaveStyle({ height: "0%" });
    });
  });

  describe("date stack and calendar", () => {
    it("shows the hour, the minute and the weekday with the day", () => {
      renderBand();
      expect(screen.getByRole("img", { name: /, 17, 09:05$/ })).toBeInTheDocument();
      expect(screen.getByText("09")).toBeInTheDocument();
      expect(screen.getByText("05")).toBeInTheDocument();
    });

    it("starts the week on Monday and marks today", () => {
      renderBand();
      const calendar = screen.getByTestId("today-calendar");
      const heads = within(calendar).getAllByText(/^(Mo|Tu|We|Th|Fr|Sa|Su)$/);
      expect(heads.map((h) => h.textContent)).toEqual(["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]);
      expect(screen.getByTestId("cal-day-2026-06-17")).toHaveAttribute("aria-current", "date");
      expect(screen.getByTestId("cal-day-2026-06-18")).not.toHaveAttribute("aria-current");
    });

    it("dots the days with open todos due and marks overdue ones", () => {
      renderBand();
      const soon = screen.getByTestId("cal-day-2026-06-19");
      expect(soon).toHaveAttribute("aria-label", "19, has tasks due");
      expect(within(soon).getByTestId("due-dot")).toBeInTheDocument();
      const late = screen.getByTestId("cal-day-2026-06-15");
      expect(late).toHaveAttribute("aria-label", "15, overdue");
      expect(within(late).getByTestId("due-dot-overdue")).toBeInTheDocument();
      const done = screen.getByTestId("cal-day-2026-06-11");
      expect(done).not.toHaveAttribute("aria-label");
      expect(within(done).queryByTestId("due-dot")).toBeNull();
    });

    it("highlights this week's row on the Week tab only", async () => {
      renderBand();
      const calendar = screen.getByTestId("today-calendar");
      expect(calendar.querySelectorAll('[data-week="true"]')).toHaveLength(0);
      await userEvent.click(screen.getByRole("tab", { name: "Week" }));
      const marked = Array.from(calendar.querySelectorAll('[data-week="true"]')).map((el) => el.getAttribute("data-testid"));
      expect(marked).toEqual(["15", "16", "17", "18", "19", "20", "21"].map((d) => `cal-day-2026-06-${d}`));
    });
  });
});
