import { describe, expect, it } from "vitest";
import type { DueTodo, StageCategory } from "./api";
import { bandDefaultOpen, bandView, dueDots, isoDay, isOpenTodo, releaseBandPin, stageSegments, stageTone, toggleBand, type BandState } from "./today";

// Wednesday 17 June 2026, local time.
const NOW = new Date(2026, 5, 17, 12);

const todo = (over: Partial<DueTodo>) =>
  ({ id: "x", title: "T", done: false, dueDate: null, endDate: null, position: 1, ...over }) as DueTodo;
const staged = (category: StageCategory, over: Partial<DueTodo> = {}, stage: Partial<NonNullable<DueTodo["stage"]>> = {}) =>
  todo({ done: category === "done", stage: { id: category, name: category, color: "#888888", category, ...stage }, ...over });

describe("isoDay", () => {
  it("formats the local calendar date with zero padding", () => {
    expect(isoDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("isOpenTodo", () => {
  it("is false for a done or a cancelled todo whatever the stage is called", () => {
    expect(isOpenTodo(staged("done", {}, { name: "Shipped" }))).toBe(false);
    expect(isOpenTodo(staged("cancelled", {}, { name: "Active" }))).toBe(false);
    expect(isOpenTodo(staged("in_progress"))).toBe(true);
    expect(isOpenTodo(todo({}))).toBe(true);
  });
});

describe("dueDots", () => {
  it("marks the days of this month that have an open todo due, overdue when any of them is", () => {
    const dots = dueDots(
      [
        todo({ id: "a", dueDate: "2026-06-19" }),
        todo({ id: "b", dueDate: "2026-06-15" }),
        todo({ id: "c", dueDate: "2026-06-15T00:00:00.000Z" }),
        todo({ id: "d", dueDate: "2026-06-19T00:00:00.000Z" }),
      ],
      NOW,
    );
    expect([...dots]).toEqual([
      [19, false],
      [15, true],
    ]);
  });

  it("skips done and cancelled todos, other months and undated or malformed dates", () => {
    const dots = dueDots(
      [
        staged("done", { dueDate: "2026-06-11" }),
        staged("cancelled", { dueDate: "2026-06-12" }),
        todo({ dueDate: "2026-07-01" }),
        todo({ dueDate: "2025-06-20" }),
        todo({ dueDate: null }),
        todo({ dueDate: "soon" }),
      ],
      NOW,
    );
    expect(dots.size).toBe(0);
  });
});

describe("stageTone", () => {
  it("keeps a colour the stage's owner chose", () => {
    expect(stageTone({ color: "#ff00aa", category: "done" })).toBe("#ff00aa");
  });

  it("takes the theme tone of the category for each seeded default colour, whatever its case", () => {
    expect(stageTone({ color: "#9ca3af", category: "not_started" })).toBe("var(--muted-foreground)");
    expect(stageTone({ color: "#3B82F6", category: "in_progress" })).toBe("color-mix(in srgb, var(--primary) 55%, var(--muted))");
    expect(stageTone({ color: "#22c55e", category: "done" })).toBe("var(--primary)");
  });

  it("falls back to the category tone for an empty colour, and has one for backlog and cancelled", () => {
    expect(stageTone({ color: "", category: "done" })).toBe("var(--primary)");
    expect(stageTone({ color: "#9ca3af", category: "backlog" })).toBe("color-mix(in srgb, var(--muted-foreground) 45%, var(--muted))");
    expect(stageTone({ color: "#9ca3af", category: "cancelled" })).toBe("color-mix(in srgb, var(--due-over) 55%, var(--muted))");
  });
});

describe("stageSegments", () => {
  it("has no segment without todos or when none of them has a stage", () => {
    expect(stageSegments([])).toEqual([]);
    expect(stageSegments([todo({ id: "bare" })])).toEqual([]);
  });

  it("makes one segment per stage with its count and its share of the staged todos", () => {
    const segments = stageSegments([
      staged("not_started", { id: "a" }),
      staged("not_started", { id: "b" }),
      staged("in_progress", { id: "c" }),
      staged("done", { id: "d" }),
    ]);
    expect(segments.map((s) => [s.id, s.count, s.percent])).toEqual([
      ["not_started", 2, 50],
      ["in_progress", 1, 25],
      ["done", 1, 25],
    ]);
  });

  it("counts cancelled todos as their own segment, unlike the ring", () => {
    const segments = stageSegments([staged("done", { id: "a" }), staged("cancelled", { id: "b" })]);
    expect(segments.map((s) => [s.category, s.percent])).toEqual([
      ["done", 50],
      ["cancelled", 50],
    ]);
  });

  it("orders by category then first appearance and rounds the share to two decimals", () => {
    const segments = stageSegments([
      staged("done", { id: "1" }),
      staged("in_progress", { id: "2" }, { id: "review", name: "Review" }),
      staged("in_progress", { id: "3" }),
      staged("backlog", { id: "4" }),
    ]);
    expect(segments.map((s) => s.id)).toEqual(["backlog", "review", "in_progress", "done"]);
    expect(stageSegments([staged("done", { id: "a" }), staged("backlog", { id: "b" }), staged("cancelled", { id: "c" })]).map((s) => s.percent)).toEqual([33.33, 33.33, 33.33]);
  });

  it("tones each segment by its stage and keeps the stage's own name", () => {
    const segments = stageSegments([
      staged("done", { id: "a" }, { name: "Shipped", color: "#22c55e" }),
      staged("in_progress", { id: "b" }, { name: "Review", color: "#abcdef" }),
    ]);
    expect(segments.find((s) => s.name === "Review")).toMatchObject({ category: "in_progress", tone: "#abcdef" });
    expect(segments.find((s) => s.name === "Shipped")).toMatchObject({ category: "done", tone: "var(--primary)" });
  });
});

describe("band open and collapse rules", () => {
  const fresh: BandState = { prefs: {}, pinned: false };

  it("opens by default on the todo views and collapsed on every other page", () => {
    expect(bandDefaultOpen("todos")).toBe(true);
    expect(bandDefaultOpen("other")).toBe(false);
    expect(bandView(fresh, "todos", false)).toEqual({ open: true, autoCollapsed: false });
    expect(bandView(fresh, "other", false)).toEqual({ open: false, autoCollapsed: false });
  });

  it("lets what was remembered for a group win over its default", () => {
    const state: BandState = { prefs: { todos: false, other: true }, pinned: false };
    expect(bandView(state, "todos", false).open).toBe(false);
    expect(bandView(state, "other", false).open).toBe(true);
  });

  it("folds an open band up while the page is scrolled and reopens it at the top", () => {
    expect(bandView(fresh, "todos", true)).toEqual({ open: false, autoCollapsed: true });
    expect(bandView(fresh, "todos", false).open).toBe(true);
  });

  it("does not auto-collapse a band that was collapsed already", () => {
    expect(bandView(fresh, "other", true)).toEqual({ open: false, autoCollapsed: false });
  });

  it("remembers Collapse for the group it was pressed in and leaves the other alone", () => {
    const next = toggleBand(fresh, "todos", false);
    expect(next).toEqual({ prefs: { todos: false }, pinned: false });
    expect(bandView(next, "other", false).open).toBe(false);
    expect(bandView(next, "todos", false).open).toBe(false);
  });

  it("remembers Expand of a collapsed group", () => {
    expect(toggleBand(fresh, "other", false)).toEqual({ prefs: { other: true }, pinned: false });
  });

  it("pins an auto-collapsed band open without remembering anything", () => {
    const next = toggleBand(fresh, "todos", true);
    expect(next.prefs).toBe(fresh.prefs);
    expect(next.pinned).toBe(true);
    expect(bandView(next, "todos", true)).toEqual({ open: true, autoCollapsed: false });
  });

  it("collapses a pinned band for good and drops the pin", () => {
    const next = toggleBand({ prefs: {}, pinned: true }, "todos", true);
    expect(next).toEqual({ prefs: { todos: false }, pinned: false });
    expect(bandView(next, "todos", true).open).toBe(false);
  });

  it("pins a band expanded while the page is scrolled, so the next render keeps it open", () => {
    const next = toggleBand(fresh, "other", true);
    expect(next).toEqual({ prefs: { other: true }, pinned: true });
    expect(bandView(next, "other", true).open).toBe(true);
  });

  it("lets go of the pin only once the page is back at the top", () => {
    const pinned: BandState = { prefs: {}, pinned: true };
    expect(releaseBandPin(pinned, true)).toBe(pinned);
    expect(releaseBandPin(pinned, false)).toEqual({ prefs: {}, pinned: false });
    expect(releaseBandPin(fresh, false)).toBe(fresh);
  });
});
