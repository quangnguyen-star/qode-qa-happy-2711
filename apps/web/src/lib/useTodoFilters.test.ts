import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Stage } from "./api";
import { filtersDone, resetTodoFilters, useTodoFilters } from "./useTodoFilters";

afterEach(() => {
  vi.useRealTimers();
  resetTodoFilters();
});

const stage = (id: string, category: Stage["category"]): Stage => ({
  id,
  name: id,
  color: "#000000",
  position: 0,
  category,
  allowedNext: null,
});
const STAGES = [stage("queued", "not_started"), stage("shipped", "done"), stage("dropped", "cancelled")];

test("filtersDone is true only while a Done stage or the done category is asked for", () => {
  expect(filtersDone([], [], STAGES)).toBe(false);
  expect(filtersDone(["queued"], [], STAGES)).toBe(false);
  expect(filtersDone(["dropped"], ["not_started"], STAGES)).toBe(false);
  expect(filtersDone(["shipped"], [], STAGES)).toBe(true);
  expect(filtersDone(["queued", "shipped"], [], STAGES)).toBe(true);
  expect(filtersDone([], ["done"], STAGES)).toBe(true);
});

test("filtersDone ignores a stage id it does not know", () => {
  expect(filtersDone(["gone"], [], STAGES)).toBe(false);
  expect(filtersDone(["shipped"], [], [])).toBe(false);
});

test("search, filters and sort carry over when one view unmounts and another mounts", () => {
  vi.useFakeTimers();
  const list = renderHook(() => useTodoFilters());
  act(() => {
    list.result.current.setSearchInput("  milk ");
    list.result.current.togglePriority("high");
    list.result.current.toggleDue("overdue");
    list.result.current.setSort("dueDate", "desc");
  });
  act(() => void vi.advanceTimersByTime(300));
  list.unmount();

  const board = renderHook(() => useTodoFilters());
  expect(board.result.current.searchInput).toBe("  milk ");
  expect(board.result.current.filters).toEqual({
    tags: [],
    q: "milk",
    priority: ["high"],
    stageCategory: [],
    sortBy: "dueDate",
    sortDir: "desc",
  });
  expect(board.result.current.due).toBe("overdue");
  expect(board.result.current.active).toBe(true);
});

test("two mounted views see each other's changes, and clear empties both", () => {
  const a = renderHook(() => useTodoFilters());
  const b = renderHook(() => useTodoFilters());
  act(() => a.result.current.toggleTag("home"));
  expect(b.result.current.selectedTags).toEqual(["home"]);
  act(() => b.result.current.clear());
  expect(a.result.current.selectedTags).toEqual([]);
  expect(a.result.current.active).toBe(false);
});
