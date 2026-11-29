import { expect, test } from "vitest";
import type { Stage } from "./api";
import { filtersDone } from "./useTodoFilters";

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
