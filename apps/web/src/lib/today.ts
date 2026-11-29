import type { DueTodo, Priority } from "./api";
import { dueState } from "./due";
import { isCancelledTodo, isDoneTodo } from "./stage";

/** The band's two ranges: everything, or only todos due in the current Monday to Sunday. */
export type BandScope = "today" | "week";

export type MeterKey = "todo" | "doing" | "done";

export interface MeterCounts {
  todo: number;
  doing: number;
  done: number;
  total: number;
}

const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date of an instant as YYYY-MM-DD, the shape `dueDate` is stored in. */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** First and last day (YYYY-MM-DD, inclusive) of the Monday-first week that contains `now`. */
export function weekRange(now: Date): { start: string; end: string } {
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  return {
    start: isoDay(new Date(now.getFullYear(), now.getMonth(), monday)),
    end: isoDay(new Date(now.getFullYear(), now.getMonth(), monday + 6)),
  };
}

const hasDueDay = (t: DueTodo): boolean => /^\d{4}-\d{2}-\d{2}/.test(t.dueDate ?? "");

/** Week keeps the todos whose dueDate falls inside this Monday to Sunday; Today keeps the whole list. */
export function scopeTodos(todos: DueTodo[], scope: BandScope, now: Date): DueTodo[] {
  if (scope === "today") return todos;
  const { start, end } = weekRange(now);
  return todos.filter((t) => {
    if (!hasDueDay(t)) return false;
    const day = (t.dueDate as string).slice(0, 10);
    return day >= start && day <= end;
  });
}

/** An open todo is neither done nor cancelled, whatever its stage is called. */
export const isOpenTodo = (t: DueTodo): boolean => !isDoneTodo(t) && !isCancelledTodo(t);

/**
 * Open todos that have a due date, in the order the band walks them: overdue first, then the earliest
 * dueDate, then the most urgent priority. Ties keep the order the list came in.
 */
export function focusOrder(todos: DueTodo[], now: Date): DueTodo[] {
  return todos
    .map((t, index) => ({ t, index }))
    .filter(({ t }) => isOpenTodo(t) && hasDueDay(t))
    .map((entry) => ({
      ...entry,
      overdue: dueState(entry.t, now).kind === "overdue" ? 0 : 1,
      day: (entry.t.dueDate as string).slice(0, 10),
      rank: PRIORITY_RANK[entry.t.priority ?? "none"],
    }))
    .sort((a, b) => a.overdue - b.overdue || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) || a.rank - b.rank || a.index - b.index)
    .map(({ t }) => t);
}

/** The first todo of the focus order, or null when nothing open has a due date. */
export function nextUp(todos: DueTodo[], now: Date): DueTodo | null {
  return focusOrder(todos, now)[0] ?? null;
}

/** To do is backlog and not started, Doing is in progress, Done is done; cancelled belongs to no meter. */
export function meterKey(t: DueTodo): MeterKey | null {
  switch (t.stage?.category) {
    case "backlog":
    case "not_started":
      return "todo";
    case "in_progress":
      return "doing";
    case "done":
      return "done";
    case "cancelled":
      return null;
    default:
      return t.done ? "done" : "todo";
  }
}

export function meterCounts(todos: DueTodo[]): MeterCounts {
  const counts: MeterCounts = { todo: 0, doing: 0, done: 0, total: 0 };
  for (const t of todos) {
    const key = meterKey(t);
    if (!key) continue;
    counts[key]++;
    counts.total++;
  }
  return counts;
}
