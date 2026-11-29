import { describe, expect, it } from "vitest";
import type { DueTodo, Stage, StageCategory } from "./api";
import {
  CHART_HEIGHT,
  NO_LIST_NAME,
  OTHER_LIST_NAME,
  byList,
  chartModel,
  completedPerDay,
  dayNumber,
  dueThisWeek,
  dueWhen,
  isoFromDayNumber,
  kpis,
  movingAverage,
  openByPriority,
  pipeline,
  rangeLabel,
  recentlyCompleted,
  roundTenth,
  shortDay,
} from "./progress-stats";

// A Sunday: the design's own "today".
const TODAY = "2026-11-29";

const STAGES: Record<StageCategory, { id: string; name: string; color: string; category: StageCategory }> = {
  backlog: { id: "sb", name: "Ideas", color: "#9ca3af", category: "backlog" },
  not_started: { id: "sn", name: "To do", color: "#9ca3af", category: "not_started" },
  in_progress: { id: "sp", name: "Doing", color: "#3b82f6", category: "in_progress" },
  done: { id: "sd", name: "Shipped", color: "#22c55e", category: "done" },
  cancelled: { id: "sc", name: "Dropped", color: "#ef4444", category: "cancelled" },
};

let seq = 0;
function todo(category: StageCategory, over: Partial<DueTodo> = {}): DueTodo {
  const stage = STAGES[category];
  seq += 1;
  return {
    id: `t${String(seq).padStart(3, "0")}`,
    title: `Todo ${seq}`,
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

const finished = (end: string, over: Partial<DueTodo> = {}) => todo("done", { endDate: end, ...over });

describe("day helpers", () => {
  it("counts days between two calendar days and goes back again", () => {
    expect(dayNumber("2026-11-29") - dayNumber("2026-11-16")).toBe(13);
    expect(dayNumber("2026-12-01") - dayNumber("2026-11-29")).toBe(2);
    expect(isoFromDayNumber(dayNumber("2026-03-01") - 1)).toBe("2026-02-28");
  });

  it("rounds to one decimal", () => {
    expect(roundTenth(12.34)).toBe(12.3);
    expect(roundTenth(0.25)).toBe(0.3);
    expect(roundTenth(4)).toBe(4);
  });

  it("formats the day without its year, and the range the chart covers", () => {
    expect(shortDay("2026-11-16", "en-US")).toBe("Nov 16");
    expect(rangeLabel(TODAY, "en-US")).toBe("Nov 16 – Nov 29");
  });
});

describe("completedPerDay", () => {
  it("returns one zero-filled entry per day, oldest first, ending today", () => {
    const days = completedPerDay([], TODAY, 14);
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ date: "2026-11-16", count: 0, hours: 0 });
    expect(days[13]).toEqual({ date: TODAY, count: 0, hours: 0 });
  });

  it("counts the todos finished each day and sums their effort", () => {
    const days = completedPerDay(
      [
        finished("2026-11-29", { effortHours: 2 }),
        finished("2026-11-29", { effortHours: 1.5 }),
        finished("2026-11-28"),
      ],
      TODAY,
    );
    expect(days[13]).toEqual({ date: TODAY, count: 2, hours: 3.5 });
    expect(days[12]).toEqual({ date: "2026-11-28", count: 1, hours: 0 });
  });

  it("leaves out todos outside the window, open ones, cancelled ones and done ones with no end day", () => {
    const days = completedPerDay(
      [
        finished("2026-11-15"),
        finished("2026-11-30"),
        todo("done", { endDate: null }),
        todo("not_started", { endDate: "2026-11-29" }),
        todo("cancelled", { done: true, endDate: "2026-11-29" }),
      ],
      TODAY,
    );
    expect(days.reduce((sum, d) => sum + d.count, 0)).toBe(0);
  });

  it("reads the day off a timestamp-shaped end date", () => {
    expect(completedPerDay([finished("2026-11-29T23:30:00.000Z")], TODAY)[13].count).toBe(1);
  });
});

describe("movingAverage", () => {
  it("averages each value with the six before it", () => {
    const values = [0, 7, 0, 0, 0, 0, 0, 7];
    expect(movingAverage(values)).toEqual([0, 1, 1, 1, 1, 1, 1, 2]);
  });

  it("counts the days before the series as zero", () => {
    expect(movingAverage([7])).toEqual([1]);
    expect(movingAverage([3, 3], 2)).toEqual([1.5, 3]);
  });

  it("is empty for no values", () => {
    expect(movingAverage([])).toEqual([]);
  });
});

describe("chartModel", () => {
  it("lays out 14 bars ending today with the day and weekday of each", () => {
    const chart = chartModel([], TODAY);
    expect(chart.bars).toHaveLength(14);
    expect(chart.bars[0]).toMatchObject({ date: "2026-11-16", dayOfMonth: 16, weekday: "Mo", isToday: false });
    expect(chart.bars[13]).toMatchObject({ date: TODAY, dayOfMonth: 29, weekday: "Su", isToday: true });
    expect(chart.bars.filter((b) => b.isToday)).toHaveLength(1);
  });

  it("keeps the y axis at 2 with nothing finished and draws the average on the floor", () => {
    const chart = chartModel([], TODAY);
    expect(chart.max).toBe(2);
    expect(chart.mid).toBe(1);
    expect(chart.bars.every((b) => b.height === 0)).toBe(true);
    expect(chart.line.startsWith("M5.0 100.0 L15.0 100.0")).toBe(true);
    expect(chart.line.endsWith("L135.0 100.0")).toBe(true);
  });

  it("sizes bars against the tallest and scales the axis to it", () => {
    const todos = [
      finished("2026-11-29"),
      finished("2026-11-29"),
      finished("2026-11-29"),
      finished("2026-11-29"),
      finished("2026-11-29"),
      finished("2026-11-28"),
    ];
    const chart = chartModel(todos, TODAY);
    expect(chart.max).toBe(5);
    expect(chart.mid).toBe(2.5);
    expect(chart.bars[13].height).toBe(CHART_HEIGHT);
    expect(chart.bars[12].height).toBe(Math.round(CHART_HEIGHT / 5));
  });

  it("averages the seven days up to each bar, reaching back before the first bar", () => {
    // The 12th is 4 days before the first bar (16th): it sits in the window ending the 16th and no later one.
    const chart = chartModel([finished("2026-11-12"), finished("2026-11-16")], TODAY);
    expect(chart.average).toHaveLength(14);
    expect(chart.average[0]).toBeCloseTo(2 / 7, 10);
    expect(chart.average[1]).toBeCloseTo(2 / 7, 10);
    // The window ending the 18th covers the 12th to the 18th, the one ending the 19th starts on the 13th.
    expect(chart.average[2]).toBeCloseTo(2 / 7, 10);
    expect(chart.average[3]).toBeCloseTo(1 / 7, 10);
    expect(chart.average[9]).toBeCloseTo(0, 10);
  });

  it("raises the axis to the average line when it sits above every bar", () => {
    // 21 todos on the 12th: no bar (the window starts on the 16th), but the average at the first bars is 21 / 7.
    const before = Array.from({ length: 21 }, () => finished("2026-11-12"));
    const chart = chartModel(before, TODAY);
    expect(chart.bars.every((b) => b.count === 0)).toBe(true);
    expect(chart.average[0]).toBe(3);
    expect(chart.max).toBe(3);
    expect(chart.line.startsWith("M5.0 0.0")).toBe(true);
  });

  it("writes one point per column centre", () => {
    const points = chartModel([finished("2026-11-29")], TODAY).line.split(" ");
    expect(points).toHaveLength(28);
    expect(points[0]).toBe("M5.0");
    expect(points[26]).toBe("L135.0");
  });
});

describe("kpis", () => {
  const todos = [
    finished("2026-11-29", { dueDate: "2026-11-29", effortHours: 2 }),
    finished("2026-11-20", { dueDate: "2026-11-18", effortHours: 3 }),
    finished("2026-11-16", { effortHours: 0.5 }),
    finished("2026-11-15", { effortHours: 1 }),
    finished("2026-11-10", { effortHours: 1 }),
    todo("done", { endDate: null, effortHours: 2 }),
    todo("in_progress", { effortHours: 4 }),
    todo("cancelled", { effortHours: 10 }),
  ];

  it("counts what was finished in the last 14 days against the 14 before", () => {
    const k = kpis(todos, TODAY);
    expect(k.completed).toBe(3);
    expect(k.previous).toBe(2);
    expect(k.delta).toBe(1);
  });

  it("reads the 14-day window from the 16th to today, and the one before from the 2nd to the 15th", () => {
    const edge = kpis([finished("2026-11-16"), finished("2026-11-15"), finished("2026-11-02"), finished("2026-11-01")], TODAY);
    expect(edge.completed).toBe(1);
    expect(edge.previous).toBe(2);
  });

  it("gives throughput per week and per day to one decimal", () => {
    const k = kpis(todos, TODAY);
    expect(k.perWeek).toBe(1.5);
    expect(k.perDay).toBe(0.2);
  });

  it("scores on time only over the todos finished in the window that had an expected end", () => {
    const k = kpis(todos, TODAY);
    expect(k.onTimeOf).toBe(2);
    expect(k.onTime).toBe(1);
    expect(k.onTimePercent).toBe(50);
  });

  it("burns done effort against the planned effort of everything not cancelled", () => {
    const k = kpis(todos, TODAY);
    expect(k.planned).toBe(13.5);
    expect(k.burned).toBe(9.5);
    expect(k.left).toBe(4);
    expect(k.burnedPercent).toBeCloseTo((9.5 / 13.5) * 100, 10);
  });

  it("reports fewer than before as a negative delta", () => {
    const k = kpis([finished("2026-11-10"), finished("2026-11-11"), finished("2026-11-29")], TODAY);
    expect(k.delta).toBe(-1);
  });

  it("is all zeros, never NaN, with no todos", () => {
    expect(kpis([], TODAY)).toEqual({
      completed: 0,
      previous: 0,
      delta: 0,
      perWeek: 0,
      perDay: 0,
      onTime: 0,
      onTimeOf: 0,
      onTimePercent: 0,
      burned: 0,
      planned: 0,
      left: 0,
      burnedPercent: 0,
    });
  });
});

describe("pipeline", () => {
  it("lists the stages that hold todos in workflow order with their count, effort and share", () => {
    const rows = pipeline([
      finished("2026-11-29", { effortHours: 3 }),
      todo("in_progress", { effortHours: 1.5 }),
      todo("in_progress", { effortHours: 1 }),
      todo("not_started"),
      todo("not_started", { effortHours: 2 }),
    ]);
    expect(rows.map((r) => r.name)).toEqual(["To do", "Doing", "Shipped"]);
    expect(rows.map((r) => r.count)).toEqual([2, 2, 1]);
    expect(rows.map((r) => r.hours)).toEqual([2, 2.5, 3]);
    expect(rows.map((r) => r.percent)).toEqual([40, 40, 20]);
  });

  it("gives a stage still on its seeded colour the theme tone of its category", () => {
    const [row] = pipeline([todo("in_progress")]);
    expect(row.tone).toContain("var(--primary)");
  });

  it("is empty with no todos", () => {
    expect(pipeline([])).toEqual([]);
  });

  describe("with the stage list", () => {
    const WORKFLOW: Stage[] = (["backlog", "not_started", "in_progress", "done", "cancelled"] as StageCategory[]).map(
      (category, position) => ({ ...STAGES[category], position, allowedNext: null }),
    );

    it("lists every stage, the empty ones with 0, counting from the todos", () => {
      const rows = pipeline(
        [finished("2026-11-29", { effortHours: 3 }), todo("in_progress", { effortHours: 1.5 }), todo("in_progress", { effortHours: 1 })],
        WORKFLOW,
      );
      expect(rows.map((r) => r.name)).toEqual(["Ideas", "To do", "Doing", "Shipped", "Dropped"]);
      expect(rows.map((r) => r.count)).toEqual([0, 0, 2, 1, 0]);
      expect(rows.map((r) => r.hours)).toEqual([0, 0, 2.5, 3, 0]);
      expect(rows.map((r) => r.percent)).toEqual([0, 0, 66.67, 33.33, 0]);
    });

    it("lists every stage with 0 when there are no todos", () => {
      const rows = pipeline([], WORKFLOW);
      expect(rows.map((r) => r.count)).toEqual([0, 0, 0, 0, 0]);
      expect(rows.map((r) => r.hours)).toEqual([0, 0, 0, 0, 0]);
    });

    it("follows the stages' position, not their category", () => {
      const reversed = WORKFLOW.map((stage, i) => ({ ...stage, position: WORKFLOW.length - i }));
      expect(pipeline([todo("done")], reversed).map((r) => r.name)).toEqual(["Dropped", "Shipped", "Doing", "To do", "Ideas"]);
    });

    it("gives an empty stage still on its seeded colour the theme tone of its category", () => {
      const row = pipeline([], WORKFLOW).find((r) => r.id === STAGES.in_progress.id);
      expect(row?.tone).toContain("var(--primary)");
    });

    it("keeps the row of a stage a todo holds that the list lacks, after the listed ones", () => {
      const rows = pipeline([todo("cancelled"), todo("not_started")], WORKFLOW.filter((s) => s.category !== "cancelled"));
      expect(rows.map((r) => r.name)).toEqual(["Ideas", "To do", "Doing", "Shipped", "Dropped"]);
      expect(rows.map((r) => r.count)).toEqual([0, 1, 0, 0, 1]);
    });
  });
});

describe("byList", () => {
  const names = new Map([
    ["l1", "Work"],
    ["l2", "Personal"],
  ]);

  it("rolls up done, total and effort left per list: lists in order, then the unknown, then No list", () => {
    const rows = byList(
      [
        todo("not_started", { listId: null, effortHours: 1 }),
        finished("2026-11-29", { listId: "l1", effortHours: 1 }),
        todo("in_progress", { listId: "l1", effortHours: 2.5 }),
        todo("in_progress", { listId: "gone", effortHours: 0.5 }),
      ],
      names,
    );
    expect(rows.map((r) => r.name)).toEqual(["Work", OTHER_LIST_NAME, NO_LIST_NAME]);
    expect(rows[0]).toEqual({ id: "l1", name: "Work", total: 2, done: 1, left: 2.5, percent: 50 });
    expect(rows[1]).toMatchObject({ id: "gone", total: 1, done: 0, left: 0.5, percent: 0 });
    expect(rows[2]).toMatchObject({ id: null, total: 1, done: 0, left: 1 });
  });

  it("drops a list with no todos and keeps cancelled todos out of the counts", () => {
    const rows = byList([todo("cancelled", { listId: "l2", effortHours: 3 }), todo("not_started", { listId: "l1" })], names);
    expect(rows.map((r) => r.name)).toEqual(["Work"]);
    expect(rows[0].total).toBe(1);
  });

  it("is empty with no todos", () => {
    expect(byList([], names)).toEqual([]);
  });
});

describe("openByPriority", () => {
  it("lists every priority, most urgent first, counting open todos only", () => {
    const rows = openByPriority([
      todo("not_started", { priority: "urgent", effortHours: 1 }),
      todo("in_progress", { priority: "urgent", effortHours: 0.5 }),
      todo("not_started", { priority: "low" }),
      todo("backlog", { priority: undefined }),
      finished("2026-11-29", { priority: "high" }),
      todo("cancelled", { priority: "medium" }),
    ]);
    expect(rows.map((r) => r.label)).toEqual(["Urgent", "High", "Medium", "Low", "No priority"]);
    expect(rows.map((r) => r.count)).toEqual([2, 0, 0, 1, 1]);
    expect(rows[0].hours).toBe(1.5);
  });

  it("sizes each bar against the busiest priority", () => {
    const rows = openByPriority([
      todo("not_started", { priority: "urgent" }),
      todo("not_started", { priority: "urgent" }),
      todo("not_started", { priority: "low" }),
    ]);
    expect(rows.map((r) => r.percent)).toEqual([100, 0, 0, 50, 0]);
  });

  it("keeps every bar at zero with no open todos", () => {
    expect(openByPriority([]).map((r) => r.percent)).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("dueThisWeek", () => {
  it("lists open todos overdue or due within 7 days, earliest first", () => {
    const rows = dueThisWeek(
      [
        todo("not_started", { title: "later", dueDate: "2026-12-06" }),
        todo("not_started", { title: "too far", dueDate: "2026-12-07" }),
        todo("not_started", { title: "today", dueDate: TODAY }),
        todo("in_progress", { title: "overdue", dueDate: "2026-11-25" }),
        todo("not_started", { title: "no date" }),
        finished("2026-11-29", { title: "done", dueDate: "2026-11-30" }),
        todo("cancelled", { title: "dropped", dueDate: "2026-11-30" }),
      ],
      TODAY,
    );
    expect(rows.map((r) => r.todo.title)).toEqual(["overdue", "today", "later"]);
    expect(rows.map((r) => r.days)).toEqual([-4, 0, 7]);
  });

  it("stops at the limit, keeping the earliest", () => {
    const many = Array.from({ length: 8 }, (_, i) => todo("not_started", { dueDate: `2026-11-${String(10 + i)}` }));
    const rows = dueThisWeek(many, TODAY);
    expect(rows).toHaveLength(6);
    expect(rows[0].due).toBe("2026-11-10");
    expect(rows[5].due).toBe("2026-11-15");
    expect(dueThisWeek(many, TODAY, 2)).toHaveLength(2);
  });
});

describe("dueWhen", () => {
  const row = (due: string) => ({ due, days: dayNumber(due) - dayNumber(TODAY) });

  it("says how overdue, today, tomorrow, then the weekday and date", () => {
    expect(dueWhen(row("2026-11-25"), "en-US")).toEqual({ text: "4d overdue", tone: "overdue" });
    expect(dueWhen(row(TODAY), "en-US")).toEqual({ text: "Today", tone: "today" });
    expect(dueWhen(row("2026-11-30"), "en-US")).toEqual({ text: "Tomorrow", tone: "later" });
    expect(dueWhen(row("2026-12-02"), "en-US")).toEqual({ text: "Wed, Dec 2", tone: "later" });
  });
});

describe("recentlyCompleted", () => {
  it("lists the newest finished first and says how late each was", () => {
    const rows = recentlyCompleted([
      finished("2026-11-20", { title: "older", dueDate: "2026-11-20" }),
      finished("2026-11-28", { title: "late", dueDate: "2026-11-25" }),
      finished("2026-11-26", { title: "early", dueDate: "2026-11-30" }),
      finished("2026-11-27", { title: "undated" }),
    ]);
    expect(rows.map((r) => r.todo.title)).toEqual(["late", "undated", "early", "older"]);
    expect(rows.map((r) => r.lateDays)).toEqual([3, 0, 0, 0]);
    expect(rows[0].end).toBe("2026-11-28");
  });

  it("puts the newest created first among todos finished on the same day", () => {
    const rows = recentlyCompleted([
      finished("2026-11-28", { title: "first", createdAt: "2026-11-01T00:00:00.000Z" }),
      finished("2026-11-28", { title: "second", createdAt: "2026-11-02T00:00:00.000Z" }),
    ]);
    expect(rows.map((r) => r.todo.title)).toEqual(["second", "first"]);
  });

  it("leaves out open, cancelled and end-less todos and stops at the limit", () => {
    const rows = recentlyCompleted([
      todo("not_started"),
      todo("cancelled", { done: true, endDate: "2026-11-29" }),
      todo("done", { endDate: null }),
      ...Array.from({ length: 8 }, (_, i) => finished(`2026-11-0${i + 1}`)),
    ]);
    expect(rows).toHaveLength(6);
    expect(rows[0].end).toBe("2026-11-08");
    expect(recentlyCompleted([], 6)).toEqual([]);
  });
});
