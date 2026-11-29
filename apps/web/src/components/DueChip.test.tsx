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

it("shows Overdue · 1d for an Expected end of yesterday", () => {
  render(<DueChip todo={todo({ dueDate: "2026-11-27" })} />);
  expect(screen.getByTestId("due-chip")).toHaveTextContent("Overdue · 1d");
  expect(screen.getByTestId("due-chip")).toHaveAttribute("data-due-kind", "overdue");
});

it("plain drops the pill but keeps the kind for the List sub-line", () => {
  render(<DueChip plain todo={todo({ dueDate: "2026-11-27" })} />);
  const chip = screen.getByTestId("due-chip");
  expect(chip).toHaveTextContent("Overdue · 1d");
  expect(chip).toHaveAttribute("data-due-kind", "overdue");
  expect(chip.className).not.toContain("border");
});

it("renders nothing without an Expected end", () => {
  render(<DueChip todo={todo({})} />);
  expect(screen.queryByTestId("due-chip")).toBeNull();
});

it("shows done late instead of overdue for a finished todo", () => {
  render(<DueChip todo={todo({ done: true, dueDate: "2026-11-20", endDate: "2026-11-22" })} />);
  expect(screen.getByTestId("due-chip")).toHaveTextContent("Done late · 2d");
});
