import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DueTodo, StageCategory } from "@/lib/api";
import { BAND_KEY, TodayDashboard, todayStats, type TodayDashboardProps } from "./TodayDashboard";

// Wednesday 17 June 2026, 09:05 local.
const NOW = new Date(2026, 5, 17, 9, 5);

const STAGE_NAMES: Record<StageCategory, string> = { backlog: "Backlog", not_started: "To do", in_progress: "Doing", done: "Done", cancelled: "Cancelled" };

const todo = (over: Partial<DueTodo>) =>
  ({ id: "x", title: "T", done: false, dueDate: null, endDate: null, position: 1, ...over }) as DueTodo;
const staged = (category: StageCategory, over: Partial<DueTodo>) =>
  todo({ done: category === "done", stage: { id: category, name: STAGE_NAMES[category], color: "#888888", category }, ...over });

const TODOS: DueTodo[] = [
  todo({ id: "stale", title: "Old report", dueDate: "2026-06-10" }),
  staged("not_started", { id: "late", title: "Pay rent", dueDate: "2026-06-15", effortHours: 2 }),
  staged("in_progress", { id: "now", title: "Ship toast", dueDate: "2026-06-17", effortHours: 1 }),
  staged("backlog", { id: "soon", title: "Plan trip", dueDate: "2026-06-19", effortHours: 3 }),
  staged("backlog", { id: "far", title: "Quarter review", dueDate: "2026-06-30", effortHours: 4 }),
  staged("done", { id: "fin", title: "Old chore", dueDate: "2026-06-11", effortHours: 9 }),
  staged("cancelled", { id: "gone", title: "Dropped idea", effortHours: 5 }),
];

// Read as plain text: a ?raw import of a stylesheet comes back empty under this test setup.
const bandCss = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "band.css"), "utf8");

function renderBand(props: Partial<TodayDashboardProps> = {}, todos: DueTodo[] = TODOS) {
  return render(<TodayDashboard todos={todos} {...props} />);
}

const stat = (id: "stat-overdue" | "stat-today" | "stat-effort") => screen.getByTestId(id).textContent;

describe("todayStats", () => {
  it("leaves cancelled todos out of the total and the effort left, so the ring can reach 100%", () => {
    const stats = todayStats(
      [staged("done", { id: "d" }), staged("cancelled", { id: "c", effortHours: 5 }), staged("in_progress", { id: "o", effortHours: 2 })],
      NOW,
    );
    expect(stats).toMatchObject({ done: 1, total: 2, effortLeft: 2, planned: 2, pct: 50 });
  });

  it("still counts overdue and due today like the rail badge", () => {
    const stats = todayStats([todo({ id: "o", dueDate: "2026-06-16" }), todo({ id: "t", dueDate: "2026-06-17" })], NOW);
    expect(stats).toMatchObject({ overdue: 1, dueToday: 1 });
  });

  it("splits planned effort into what is left and what is done, ignoring a todo with none", () => {
    const stats = todayStats([todo({ id: "a", effortHours: 3 }), staged("done", { id: "b", effortHours: 4.5 }), todo({ id: "c" })], NOW);
    expect(stats).toMatchObject({ effortLeft: 3, planned: 7.5, total: 3, done: 1, pct: 33 });
  });

  it("rounds the effort to one decimal so float sums do not leak", () => {
    const stats = todayStats([todo({ id: "a", effortHours: 0.1 }), todo({ id: "b", effortHours: 0.2 })], NOW);
    expect(stats.effortLeft).toBe(0.3);
    expect(stats.planned).toBe(0.3);
  });

  it("has nothing to divide by without todos", () => {
    expect(todayStats([], NOW)).toEqual({ overdue: 0, dueToday: 0, effortLeft: 0, planned: 0, done: 0, total: 0, pct: 0 });
  });
});

describe("TodayDashboard", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("head row and what the design dropped", () => {
    it("is the Today region with a Today heading and the clock", () => {
      renderBand();
      expect(screen.getByRole("region", { name: "Today" })).toHaveAttribute("data-testid", "today-dashboard");
      expect(screen.getByRole("heading", { level: 2, name: "Today" })).toBeInTheDocument();
      const clock = screen.getByRole("img", { name: /^09:05, .+ 17 .+$/ });
      expect(clock).toHaveTextContent(/^09:05.*17/);
    });

    it("has no Today/Week tabs, Next up, Summary, Focus card, date stack or meters", () => {
      renderBand();
      expect(screen.queryByRole("tablist")).toBeNull();
      expect(screen.queryByRole("tab")).toBeNull();
      for (const id of ["band-next", "band-summary", "band-focus", "today-meters", "meter-todo"]) expect(screen.queryByTestId(id)).toBeNull();
      expect(screen.queryByRole("button", { name: /Previous todo|Following todo|Open focus todo/ })).toBeNull();
    });
  });

  describe("stat tiles", () => {
    it("shows Overdue, Due today and Effort left with their figures on the testids", () => {
      renderBand();
      const body = document.getElementById("today-body") as HTMLElement;
      for (const label of ["Overdue", "Due today", "Effort left"]) expect(within(body).getByText(label)).toBeInTheDocument();
      expect(stat("stat-overdue")).toBe("2");
      expect(stat("stat-today")).toBe("1");
      expect(stat("stat-effort")).toBe("10h");
    });

    it("says how much effort was planned and explains the figure on hover", () => {
      renderBand();
      expect(screen.getByText("of 19 h planned")).toBeInTheDocument();
      expect(screen.getByTitle("Sum of Planned effort (h) on todos that are not done")).toContainElement(screen.getByTestId("stat-effort"));
    });

    it("keeps a fractional effort and zero figures for a list with nothing to do", () => {
      renderBand({}, [todo({ id: "a", effortHours: 27.5 })]);
      expect(stat("stat-effort")).toBe("27.5h");
      expect(screen.getByText("of 27.5 h planned")).toBeInTheDocument();
    });

    it("reads zero everywhere for no todos", () => {
      renderBand({}, []);
      expect(stat("stat-overdue")).toBe("0");
      expect(stat("stat-today")).toBe("0");
      expect(stat("stat-effort")).toBe("0h");
      expect(screen.getByText("of 0 h planned")).toBeInTheDocument();
    });
  });

  describe("progress ring", () => {
    it("names the percentage and the counts, and draws the progress arc", () => {
      renderBand();
      const ring = screen.getByTestId("progress-ring");
      expect(ring).toHaveAttribute("role", "img");
      expect(ring).toHaveAttribute("aria-label", "17% done, 1 of 6 todos");
      expect(ring.querySelectorAll("circle")).toHaveLength(2);
      expect(screen.getByText("17%")).toBeInTheDocument();
      expect(screen.getByText("1 of 6 done")).toBeInTheDocument();
    });

    it("draws only the track at 0% and a full arc at 100%", () => {
      const { unmount } = renderBand({}, [todo({ id: "a" })]);
      expect(screen.getByTestId("progress-ring")).toHaveAttribute("aria-label", "0% done, 0 of 1 todos");
      expect(screen.getByTestId("progress-ring").querySelectorAll("circle")).toHaveLength(1);
      unmount();
      renderBand({}, [staged("done", { id: "a" })]);
      const arc = screen.getByTestId("progress-ring").querySelectorAll("circle")[1];
      expect(arc.getAttribute("stroke-dashoffset")).toBe("0.00");
    });
  });

  describe("stage bar", () => {
    it("draws one segment per stage, cancelled included, sized by its share of the staged todos", () => {
      renderBand();
      const bar = screen.getByTestId("stage-bar");
      expect(bar).toHaveAttribute("role", "img");
      expect(bar).toHaveAttribute("aria-label", "Backlog 2, To do 1, Doing 1, Done 1, Cancelled 1");
      expect(bar.children).toHaveLength(5);
      expect(screen.getByTestId("stage-seg-backlog")).toHaveStyle({ width: "33.33%" });
      expect(screen.getByTestId("stage-seg-done")).toHaveStyle({ width: "16.67%" });
      expect(screen.getByTestId("stage-seg-cancelled")).toHaveStyle({ width: "16.67%" });
    });

    it("tones each segment by the stage's category unless its colour is the owner's own", () => {
      renderBand({}, [
        staged("done", { id: "a" }),
        staged("in_progress", { id: "b", stage: { id: "review", name: "Review", color: "#abcdef", category: "in_progress" } }),
      ]);
      const tone = (id: string) => screen.getByTestId(`stage-seg-${id}`).style.getPropertyValue("--tone");
      expect(tone("done")).toBe("#888888");
      expect(tone("review")).toBe("#abcdef");
    });

    it("uses the theme tone of the category for a seeded colour", () => {
      renderBand({}, [staged("done", { id: "a", stage: { id: "done", name: "Done", color: "#22c55e", category: "done" } })]);
      expect(screen.getByTestId("stage-seg-done").style.getPropertyValue("--tone")).toBe("var(--primary)");
    });

    it("lists every stage in the legend with its count", () => {
      renderBand();
      const legend = screen.getByTestId("stage-bar").nextElementSibling as HTMLElement;
      expect(legend).toHaveTextContent("Backlog 2");
      expect(legend).toHaveTextContent("To do 1");
      expect(legend).toHaveTextContent("Cancelled 1");
    });

    it("names an empty bar instead of leaving it silent", () => {
      renderBand({}, []);
      expect(screen.getByTestId("stage-bar")).toHaveAttribute("aria-label", "No todos yet");
      expect(screen.getByTestId("stage-bar").children).toHaveLength(0);
    });
  });

  describe("calendar", () => {
    it("is a Calendar group titled with the month and starting the week on Monday", () => {
      renderBand();
      const calendar = screen.getByRole("group", { name: "Calendar" });
      expect(calendar).toHaveAttribute("data-testid", "today-calendar");
      expect(within(calendar).getByText(/2026/)).toBeInTheDocument();
      const heads = within(calendar).getAllByText(/^(Mo|Tu|We|Th|Fr|Sa|Su)$/);
      expect(heads.map((h) => h.textContent)).toEqual(["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]);
    });

    it("marks today and nothing else", () => {
      renderBand();
      expect(screen.getByTestId("cal-day-2026-06-17")).toHaveAttribute("aria-current", "date");
      expect(screen.getByTestId("cal-day-2026-06-18")).not.toHaveAttribute("aria-current");
      expect(document.querySelectorAll('[aria-current="date"]')).toHaveLength(1);
    });

    it("pads the first row so the 1st falls on its weekday: November 2026 starts on a Sunday", () => {
      vi.setSystemTime(new Date(2026, 10, 29, 11, 6));
      renderBand({}, []);
      const calendar = screen.getByTestId("today-calendar");
      expect(calendar.querySelectorAll(".band-day")).toHaveLength(6 + 30);
      expect(screen.getByRole("img", { name: /^11:06, .+ 29 .+$/ })).toBeInTheDocument();
      expect(screen.getByTestId("cal-day-2026-11-29")).toHaveAttribute("aria-current", "date");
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
  });

  describe("open and collapse", () => {
    const button = (name: "Collapse" | "Expand") => screen.getByRole("button", { name });

    it("is open on the todo views, with the button wired to the body", () => {
      renderBand({ group: "todos" });
      const collapse = button("Collapse");
      expect(collapse).toHaveAttribute("data-testid", "today-collapse");
      expect(collapse).toHaveAttribute("aria-expanded", "true");
      expect(collapse).toHaveAttribute("aria-controls", "today-body");
      expect(document.getElementById("today-body")).not.toBeNull();
    });

    it("is open when no group is given", () => {
      renderBand();
      expect(button("Collapse")).toBeInTheDocument();
    });

    it("is collapsed by default on every other page and keeps only the head row", () => {
      renderBand({ group: "other" });
      const expand = button("Expand");
      expect(expand).toHaveAttribute("aria-expanded", "false");
      expect(expand).not.toHaveAttribute("aria-controls");
      expect(document.getElementById("today-body")).toBeNull();
      for (const id of ["stat-overdue", "stat-today", "stat-effort", "progress-ring", "today-calendar"]) expect(screen.queryByTestId(id)).toBeNull();
      expect(screen.getByRole("heading", { name: "Today" })).toBeInTheDocument();
    });

    it("collapses and expands, renaming the button", async () => {
      renderBand();
      await userEvent.click(button("Collapse"));
      expect(screen.queryByTestId("stat-overdue")).toBeNull();
      expect(button("Expand")).toHaveAttribute("aria-expanded", "false");
      await userEvent.click(button("Expand"));
      expect(screen.getByTestId("stat-overdue")).toBeInTheDocument();
      expect(button("Collapse")).toHaveAttribute("aria-expanded", "true");
    });

    it("remembers a collapse for its group across a reload and leaves the other group on its default", async () => {
      const first = renderBand({ group: "todos" });
      await userEvent.click(button("Collapse"));
      expect(JSON.parse(localStorage.getItem(BAND_KEY) as string)).toEqual({ todos: false });
      first.unmount();
      const second = renderBand({ group: "todos" });
      expect(button("Expand")).toBeInTheDocument();
      second.unmount();
      renderBand({ group: "other" });
      expect(button("Expand")).toBeInTheDocument();
    });

    it("remembers an expand on other pages without opening the todo views' own choice", async () => {
      localStorage.setItem(BAND_KEY, JSON.stringify({ todos: false }));
      const first = renderBand({ group: "other" });
      await userEvent.click(button("Expand"));
      expect(JSON.parse(localStorage.getItem(BAND_KEY) as string)).toEqual({ todos: false, other: true });
      first.unmount();
      renderBand({ group: "other" });
      expect(button("Collapse")).toBeInTheDocument();
    });

    it("switches to the new group's choice when the page group changes", () => {
      localStorage.setItem(BAND_KEY, JSON.stringify({ todos: true, other: false }));
      const view = renderBand({ group: "todos" });
      expect(button("Collapse")).toBeInTheDocument();
      view.rerender(<TodayDashboard todos={TODOS} group="other" />);
      expect(button("Expand")).toBeInTheDocument();
      view.rerender(<TodayDashboard todos={TODOS} group="todos" />);
      expect(button("Collapse")).toBeInTheDocument();
    });

    it("ignores stored values that are not a boolean or not JSON", () => {
      localStorage.setItem(BAND_KEY, JSON.stringify({ todos: "no", other: 1 }));
      const view = renderBand({ group: "todos" });
      expect(button("Collapse")).toBeInTheDocument();
      view.unmount();
      localStorage.setItem(BAND_KEY, "{not json");
      renderBand({ group: "other" });
      expect(button("Expand")).toBeInTheDocument();
    });
  });

  describe("scrolled page", () => {
    const button = (name: "Collapse" | "Expand") => screen.getByRole("button", { name });
    const again = (view: ReturnType<typeof renderBand>, props: Partial<TodayDashboardProps>) => view.rerender(<TodayDashboard todos={TODOS} {...props} />);

    it("folds an open band up when the page scrolls and reopens it at the top, remembering nothing", () => {
      const view = renderBand({ scrolled: false });
      expect(button("Collapse")).toBeInTheDocument();
      again(view, { scrolled: true });
      expect(button("Expand")).toHaveAttribute("aria-expanded", "false");
      expect(document.getElementById("today-body")).toBeNull();
      again(view, { scrolled: false });
      expect(button("Collapse")).toBeInTheDocument();
      expect(localStorage.getItem(BAND_KEY)).toBeNull();
    });

    it("starts folded up when it mounts on a scrolled page", () => {
      renderBand({ scrolled: true });
      expect(button("Expand")).toBeInTheDocument();
    });

    it("pins open on Expand, without remembering it, until the page is back at the top", async () => {
      const view = renderBand({ scrolled: true });
      await userEvent.click(button("Expand"));
      expect(button("Collapse")).toBeInTheDocument();
      expect(localStorage.getItem(BAND_KEY)).toBeNull();
      again(view, { scrolled: true });
      expect(button("Collapse")).toBeInTheDocument();
      again(view, { scrolled: false });
      expect(button("Collapse")).toBeInTheDocument();
      again(view, { scrolled: true });
      expect(button("Expand")).toBeInTheDocument();
    });

    it("remembers a Collapse pressed on a pinned band", async () => {
      const view = renderBand({ scrolled: true });
      await userEvent.click(button("Expand"));
      await userEvent.click(button("Collapse"));
      expect(JSON.parse(localStorage.getItem(BAND_KEY) as string)).toEqual({ todos: false });
      again(view, { scrolled: false });
      expect(button("Expand")).toBeInTheDocument();
    });

    it("leaves a band the person collapsed alone, and Expand on a scrolled page stays open", async () => {
      const view = renderBand({ group: "other", scrolled: true });
      expect(button("Expand")).toBeInTheDocument();
      await userEvent.click(button("Expand"));
      expect(button("Collapse")).toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem(BAND_KEY) as string)).toEqual({ other: true });
      again(view, { group: "other", scrolled: true });
      expect(button("Collapse")).toBeInTheDocument();
    });
  });

  describe("page under the band", () => {
    it("adds the under class only while the page runs under the band", () => {
      const view = renderBand();
      expect(screen.getByTestId("today-dashboard")).not.toHaveClass("under");
      view.rerender(<TodayDashboard todos={TODOS} under />);
      expect(screen.getByTestId("today-dashboard")).toHaveClass("band", "under");
    });

    it("turns translucent and blurred under the page, and stays solid in Terminal", () => {
      expect(bandCss).toMatch(/\.band\.under\s*{[^}]*color-mix\(in srgb, var\(--background\) 40%, transparent\) 34px\)/);
      expect(bandCss).toMatch(/\.band\.under\s*{[^}]*backdrop-filter: blur\(18px\) saturate\(150%\);/);
      expect(bandCss).toMatch(/\.band\.under\s*{[^}]*filter: drop-shadow\(0 6px 14px rgb\(0 0 0 \/ 0\.26\)\) drop-shadow\(0 1px 2px rgb\(0 0 0 \/ 0\.16\)\);/);
      expect(bandCss).toMatch(/\.band-frame\.under::before,\s*\.band-frame\.under::after\s*{\s*-webkit-backdrop-filter: none;\s*backdrop-filter: none;/);
      expect(bandCss).toMatch(
        /:root\[data-style="terminal"\] \.band\.under,[^{]*{[^}]*backdrop-filter: none;[^}]*background: var\(--background\);[^}]*filter: none;/,
      );
    });
  });

  describe("focus mode", () => {
    it("hides the band through the root data-focus attribute", () => {
      expect(bandCss).toMatch(/:root\[data-focus\] \.band-frame\s*{\s*display: none;/);
    });
  });
});
