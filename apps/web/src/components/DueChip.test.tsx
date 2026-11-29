import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DueTodo } from "@/lib/api";
import { DueChip } from "./DueChip";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 28, 12, 0, 0));
});
afterEach(() => vi.useRealTimers());

const todo = (over: Partial<DueTodo>) => ({ done: false, dueDate: null, endDate: null, ...over }) as DueTodo;

it("shows {n}d overdue for an Expected end of yesterday", () => {
  render(<DueChip todo={todo({ dueDate: "2026-11-27" })} />);
  const chip = screen.getByTestId("due-chip");
  expect(chip).toHaveTextContent("1d overdue");
  expect(chip).toHaveAttribute("data-due-kind", "overdue");
  expect(chip).toHaveClass("pill", "k-overdue");
});

it.each([
  ["2026-11-28", "Due today", "today"],
  ["2026-11-30", "Due in 2d", "soon"],
  ["2026-12-10", "Due Dec 10, 2026", "upcoming"],
])("labels an Expected end of %s as %s", (dueDate, label, kind) => {
  render(<DueChip todo={todo({ dueDate })} />);
  const chip = screen.getByTestId("due-chip");
  expect(chip).toHaveTextContent(label);
  expect(chip).toHaveAttribute("data-due-kind", kind);
  expect(chip).toHaveClass("pill", `k-${kind}`);
});

it("plain drops the pill but keeps the kind for the List sub-line", () => {
  render(<DueChip plain todo={todo({ dueDate: "2026-11-27" })} />);
  const chip = screen.getByTestId("due-chip");
  expect(chip).toHaveTextContent("1d overdue");
  expect(chip).toHaveAttribute("data-due-kind", "overdue");
  expect(chip).not.toHaveClass("pill");
});

it("renders nothing without an Expected end", () => {
  render(<DueChip todo={todo({})} />);
  expect(screen.queryByTestId("due-chip")).toBeNull();
});

it("shows Done {n}d late instead of overdue for a finished todo", () => {
  render(<DueChip todo={todo({ done: true, dueDate: "2026-11-20", endDate: "2026-11-22" })} />);
  const chip = screen.getByTestId("due-chip");
  expect(chip).toHaveTextContent("Done 2d late");
  expect(chip).toHaveClass("pill", "k-doneLate");
});
