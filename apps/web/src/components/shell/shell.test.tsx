import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { DueTodo } from "@/lib/api";
import { Drawer, deriveNotifications, type ShellPrefs } from "./Drawer";
import { TodayDashboard, todayStats } from "./TodayDashboard";

const todo = (over: Partial<DueTodo>) => ({ id: "x", title: "T", done: false, dueDate: null, position: 1, ...over }) as DueTodo;
const now = new Date("2026-06-15T12:00:00");

describe("deriveNotifications", () => {
  it("lists overdue before due-today and skips done or later todos", () => {
    const out = deriveNotifications(
      [
        todo({ id: "t", dueDate: "2026-06-15" }),
        todo({ id: "o", dueDate: "2026-06-01" }),
        todo({ id: "d", dueDate: "2026-06-01", done: true }),
        todo({ id: "f", dueDate: "2026-07-01" }),
      ],
      now,
    );
    expect(out.map((n) => n.todoId)).toEqual(["o", "t"]);
  });
});

describe("todayStats", () => {
  it("counts overdue, due today and effort left", () => {
    const s = todayStats(
      [
        todo({ id: "o", dueDate: "2026-06-01", effortHours: 2 }),
        todo({ id: "t", dueDate: "2026-06-15", effortHours: 1 }),
        todo({ id: "d", done: true, effortHours: 5 }),
      ],
      now,
    );
    expect(s).toMatchObject({ overdue: 1, dueToday: 1, effortLeft: 3, done: 1, total: 3 });
  });
});

describe("TodayDashboard", () => {
  it("collapses and expands", async () => {
    render(<TodayDashboard todos={[]} />);
    expect(screen.getByTestId("stat-overdue")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("today-collapse"));
    expect(screen.queryByTestId("stat-overdue")).toBeNull();
  });
});

describe("Drawer", () => {
  const prefs: ShellPrefs = { hideDone: false, focus: false, blur: true, compact: false };
  it("renders the slot, toggles and an empty state", async () => {
    const onTogglePref = vi.fn();
    render(
      <Drawer open onClose={vi.fn()} notifications={[]} onRead={vi.fn()} onClear={vi.fn()} prefs={prefs} onTogglePref={onTogglePref}>
        <p>slot content</p>
      </Drawer>,
    );
    expect(screen.getByText("slot content")).toBeInTheDocument();
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("toggle-compact"));
    expect(onTogglePref).toHaveBeenCalledWith("compact");
  });
});
