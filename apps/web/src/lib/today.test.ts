import { describe, expect, it } from "vitest";
import type { DueTodo, StageCategory } from "./api";
import { focusOrder, isoDay, meterCounts, meterKey, nextUp, scopeTodos, weekRange } from "./today";

// Wednesday 17 June 2026, local time: the week runs Monday 15 to Sunday 21.
const NOW = new Date(2026, 5, 17, 12);

const todo = (over: Partial<DueTodo>) =>
  ({ id: "x", title: "T", done: false, dueDate: null, endDate: null, position: 1, ...over }) as DueTodo;
const staged = (category: StageCategory, over: Partial<DueTodo> = {}) =>
  todo({ done: category === "done", stage: { id: category, name: category, color: "#888888", category }, ...over });
const ids = (list: DueTodo[]) => list.map((t) => t.id);

describe("isoDay", () => {
  it("formats the local calendar date with zero padding", () => {
    expect(isoDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("weekRange", () => {
  it("runs Monday to Sunday around a midweek day", () => {
    expect(weekRange(NOW)).toEqual({ start: "2026-06-15", end: "2026-06-21" });
  });

  it("keeps Monday and Sunday in the same week", () => {
    expect(weekRange(new Date(2026, 5, 15))).toEqual({ start: "2026-06-15", end: "2026-06-21" });
    expect(weekRange(new Date(2026, 5, 21, 23, 30))).toEqual({ start: "2026-06-15", end: "2026-06-21" });
  });

  it("crosses a month boundary", () => {
    expect(weekRange(new Date(2026, 6, 1))).toEqual({ start: "2026-06-29", end: "2026-07-05" });
  });
});

describe("scopeTodos", () => {
  const all = [
    todo({ id: "before", dueDate: "2026-06-14" }),
    todo({ id: "mon", dueDate: "2026-06-15" }),
    todo({ id: "wed", dueDate: "2026-06-17T00:00:00.000Z" }),
    todo({ id: "sun", dueDate: "2026-06-21" }),
    todo({ id: "after", dueDate: "2026-06-22" }),
    todo({ id: "undated" }),
  ];

  it("keeps the whole list for Today", () => {
    expect(scopeTodos(all, "today", NOW)).toBe(all);
  });

  it("keeps only todos due inside this Monday to Sunday for Week", () => {
    expect(ids(scopeTodos(all, "week", NOW))).toEqual(["mon", "wed", "sun"]);
  });

  it("keeps an overdue todo from earlier this week and drops one from last week", () => {
    const week = scopeTodos([todo({ id: "late", dueDate: "2026-06-15" }), todo({ id: "stale", dueDate: "2026-06-12" })], "week", NOW);
    expect(ids(week)).toEqual(["late"]);
  });
});

describe("focusOrder and nextUp", () => {
  it("puts overdue first, then the earliest dueDate", () => {
    const list = [
      todo({ id: "soon", dueDate: "2026-06-18", priority: "urgent" }),
      todo({ id: "today", dueDate: "2026-06-17", priority: "none" }),
      todo({ id: "late-b", dueDate: "2026-06-12", priority: "none" }),
      todo({ id: "late-a", dueDate: "2026-06-10", priority: "low" }),
    ];
    expect(ids(focusOrder(list, NOW))).toEqual(["late-a", "late-b", "today", "soon"]);
  });

  it("breaks a dueDate tie by priority from urgent down to none, then by list order", () => {
    const list = [
      todo({ id: "none", dueDate: "2026-06-19", priority: "none" }),
      todo({ id: "low", dueDate: "2026-06-19", priority: "low" }),
      todo({ id: "unset", dueDate: "2026-06-19" }),
      todo({ id: "urgent", dueDate: "2026-06-19", priority: "urgent" }),
      todo({ id: "medium", dueDate: "2026-06-19", priority: "medium" }),
      todo({ id: "high", dueDate: "2026-06-19", priority: "high" }),
    ];
    expect(ids(focusOrder(list, NOW))).toEqual(["urgent", "high", "medium", "low", "none", "unset"]);
  });

  it("orders overdue by dueDate before priority", () => {
    const list = [todo({ id: "newer-urgent", dueDate: "2026-06-16", priority: "urgent" }), todo({ id: "older-none", dueDate: "2026-06-01" })];
    expect(ids(focusOrder(list, NOW))).toEqual(["older-none", "newer-urgent"]);
  });

  it("skips done, cancelled and undated todos", () => {
    const list = [
      staged("done", { id: "done", dueDate: "2026-06-10" }),
      staged("cancelled", { id: "cancelled", dueDate: "2026-06-10" }),
      todo({ id: "undated" }),
      staged("in_progress", { id: "open", dueDate: "2026-06-20" }),
    ];
    expect(ids(focusOrder(list, NOW))).toEqual(["open"]);
  });

  it("falls back to the done flag when a todo has no stage", () => {
    expect(ids(focusOrder([todo({ id: "flagged", dueDate: "2026-06-10", done: true }), todo({ id: "open", dueDate: "2026-06-11" })], NOW))).toEqual(["open"]);
  });

  it("takes the next up from the front of the order, or null", () => {
    const list = [todo({ id: "later", dueDate: "2026-06-30" }), todo({ id: "first", dueDate: "2026-06-18" })];
    expect(nextUp(list, NOW)?.id).toBe("first");
    expect(nextUp([todo({ id: "undated" })], NOW)).toBeNull();
    expect(nextUp([], NOW)).toBeNull();
  });
});

describe("meterKey and meterCounts", () => {
  it("maps backlog and not started to To do, in progress to Doing, done to Done", () => {
    expect(meterKey(staged("backlog"))).toBe("todo");
    expect(meterKey(staged("not_started"))).toBe("todo");
    expect(meterKey(staged("in_progress"))).toBe("doing");
    expect(meterKey(staged("done"))).toBe("done");
  });

  it("gives cancelled todos no meter", () => {
    expect(meterKey(staged("cancelled"))).toBeNull();
  });

  it("reads the done flag when there is no stage", () => {
    expect(meterKey(todo({}))).toBe("todo");
    expect(meterKey(todo({ done: true }))).toBe("done");
  });

  it("counts each meter and leaves cancelled out of the total", () => {
    const counts = meterCounts([
      staged("backlog"),
      staged("not_started"),
      staged("in_progress"),
      staged("done"),
      staged("done"),
      staged("cancelled"),
    ]);
    expect(counts).toEqual({ todo: 2, doing: 1, done: 2, total: 5 });
  });

  it("is all zeros for an empty list", () => {
    expect(meterCounts([])).toEqual({ todo: 0, doing: 0, done: 0, total: 0 });
  });
});
