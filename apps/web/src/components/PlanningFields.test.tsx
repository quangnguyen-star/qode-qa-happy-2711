import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { DueTodo } from "@/lib/api";
import { PlanningFields, parseEffort } from "./PlanningFields";

const planned: DueTodo = {
  id: "a",
  title: "Plan",
  done: false,
  createdAt: "2026-01-01",
  startDate: "2026-11-10",
  dueDate: "2026-11-20",
  effortHours: 2,
  stageId: "s-todo",
  stage: { id: "s-todo", name: "To do", color: "#111111", category: "not_started" },
  position: 0,
  endDate: null,
  listId: null,
  note: null,
  tags: [],
  priority: "none",
  subtaskCount: 0,
  subtasksDone: 0,
};

test("parseEffort accepts 0-999 with one decimal", () => {
  expect(parseEffort("")).toBeNull();
  expect(parseEffort("0")).toBe(0);
  expect(parseEffort("12.5")).toBe(12.5);
  expect(parseEffort("1000")).toBeUndefined();
  expect(parseEffort("-1")).toBeUndefined();
  expect(parseEffort("1.25")).toBeUndefined();
});

test("fields carry exact accessible names and save changes", async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<PlanningFields todo={planned} onSave={onSave} />);
  fireEvent.change(screen.getByLabelText('Expected end for "Plan"'), { target: { value: "2026-11-25" } });
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ dueDate: "2026-11-25" }));
  const effort = screen.getByLabelText('Planned effort (h) for "Plan"');
  fireEvent.change(effort, { target: { value: "3.5" } });
  fireEvent.blur(effort);
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ effortHours: 3.5 }));
  expect(screen.getByLabelText('Start date for "Plan"')).toBeTruthy();
});

test("client validation shows the server messages and does not save", async () => {
  const onSave = vi.fn();
  render(<PlanningFields todo={planned} onSave={onSave} />);
  fireEvent.change(screen.getByLabelText('Expected end for "Plan"'), { target: { value: "2026-11-01" } });
  expect((await screen.findByRole("alert")).textContent).toBe("Start date must not be after Expected end");
  const effort = screen.getByLabelText('Planned effort (h) for "Plan"');
  fireEvent.change(effort, { target: { value: "1000" } });
  fireEvent.blur(effort);
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("Effort must be between 0 and 999 hours"),
  );
  expect(onSave).not.toHaveBeenCalled();
});

test("a rejected save shows the server error inline", async () => {
  render(<PlanningFields todo={planned} onSave={() => Promise.reject(new Error("nope"))} />);
  fireEvent.change(screen.getByLabelText('Start date for "Plan"'), { target: { value: "2026-11-11" } });
  expect((await screen.findByRole("alert")).textContent).toBe("nope");
});

test("a drag starting in the controls does not reach the card", () => {
  const onDragStart = vi.fn();
  render(
    <div onDragStart={onDragStart}>
      <PlanningFields todo={planned} onSave={vi.fn()} />
    </div>,
  );
  fireEvent.dragStart(screen.getByTestId("planning-fields"));
  expect(onDragStart).not.toHaveBeenCalled();
});

test("fields are compact design inputs and the effort field does not repeat its label", () => {
  render(<PlanningFields todo={planned} onSave={vi.fn()} />);
  for (const name of ['Start date for "Plan"', 'Expected end for "Plan"', 'Planned effort (h) for "Plan"']) {
    expect(screen.getByLabelText(name)).toHaveClass("inp", "sm");
  }
  expect(screen.getByLabelText('Planned effort (h) for "Plan"')).not.toHaveAttribute("placeholder");
  expect(screen.queryByText("0 to 999")).toBeNull();
});
