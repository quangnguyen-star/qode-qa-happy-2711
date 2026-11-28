import { describe, expect, it } from "vitest";
import type { DueTodo } from "./api";
import { dueState } from "./due";

const NOW = new Date("2026-11-28T12:00:00Z");
const todo = (over: Partial<DueTodo>) => ({ done: false, dueDate: null, endDate: null, ...over }) as DueTodo;

describe("dueState", () => {
  it("is none without an Expected end", () => {
    expect(dueState(todo({}), NOW, "UTC").kind).toBe("none");
  });

  it("labels yesterday as overdue by one day", () => {
    expect(dueState(todo({ dueDate: "2026-11-27" }), NOW, "UTC")).toEqual({ kind: "overdue", days: 1, label: "Overdue · 1d" });
  });

  it("classifies today, soon and upcoming", () => {
    expect(dueState(todo({ dueDate: "2026-11-28" }), NOW, "UTC").kind).toBe("today");
    expect(dueState(todo({ dueDate: "2026-12-01" }), NOW, "UTC")).toMatchObject({ kind: "soon", days: 3 });
    expect(dueState(todo({ dueDate: "2026-12-02" }), NOW, "UTC").kind).toBe("upcoming");
  });

  it("uses the given time zone for today", () => {
    const late = new Date("2026-11-28T23:30:00Z");
    expect(dueState(todo({ dueDate: "2026-11-28" }), late, "UTC").kind).toBe("today");
    expect(dueState(todo({ dueDate: "2026-11-28" }), late, "Pacific/Auckland").kind).toBe("overdue");
  });

  it("done-late takes precedence over overdue", () => {
    const s = dueState(todo({ done: true, dueDate: "2026-11-20", endDate: "2026-11-23" }), NOW, "UTC");
    expect(s).toEqual({ kind: "doneLate", days: 3, label: "Done late · 3d" });
  });

  it("shows nothing for a todo finished on time", () => {
    expect(dueState(todo({ done: true, dueDate: "2026-11-20", endDate: "2026-11-20" }), NOW, "UTC").kind).toBe("none");
  });
});
