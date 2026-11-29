import type { DueTodo, Priority, Stage } from "./api";
import { safeDateFormat } from "./format";
import { isCancelledTodo, isDoneTodo } from "./stage";
import { isOpenTodo, stageSegments, stageTone, type StageSegment } from "./today";

/** Days the chart, the Completed figure and the throughput cover, ending today. */
export const WINDOW_DAYS = 14;
/** Days each point of the average line looks back over, itself included. */
export const AVERAGE_DAYS = 7;
/** Rows the Due this week and Recently completed boxes list. */
export const LIST_LIMIT = 6;
/** Days ahead the Due this week box looks; whatever is already overdue is always in it. */
export const UPCOMING_DAYS = 7;
/** Plot height in px the bars are sized against: the design's 170. */
export const CHART_HEIGHT = 170;
/** Width of one chart column in the SVG line's coordinate space; the line's viewBox is WINDOW_DAYS of them wide. */
export const COLUMN_UNITS = 10;

export const NO_LIST_NAME = "No list";
export const OTHER_LIST_NAME = "Another list";

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

/** The calendar day of a stored date, or null when there is none. */
const dayKey = (iso: string | null | undefined): string | null => (iso && ISO_DAY.test(iso) ? iso.slice(0, 10) : null);

/** Days since the epoch of a YYYY-MM-DD day, so two days subtract to a day count whatever the timezone. */
export function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export const isoFromDayNumber = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** One decimal place, the precision every hours figure on the page is shown at. */
export const roundTenth = (n: number): number => Math.round(n * 10) / 10;

const clampPercent = (n: number): number => Math.max(0, Math.min(100, n));
const effortOf = (t: DueTodo): number => t.effortHours ?? 0;
const sumEffort = (todos: DueTodo[]): number => todos.reduce((sum, t) => sum + effortOf(t), 0);

function formatDay(iso: string, options: Intl.DateTimeFormatOptions, locale?: string): string {
  return safeDateFormat({ ...options, timeZone: "UTC" }, locale).format(new Date(dayNumber(iso) * DAY_MS));
}

/** "Nov 16": the day without its year, the way the page head and the recent list show dates. */
export const shortDay = (iso: string, locale?: string): string => formatDay(iso, { month: "short", day: "numeric" }, locale);

/** The span the chart and the Completed figure cover, "Nov 16 – Nov 29" for today = Nov 29. */
export function rangeLabel(today: string, locale?: string): string {
  const from = isoFromDayNumber(dayNumber(today) - (WINDOW_DAYS - 1));
  return `${shortDay(from, locale)} – ${shortDay(today, locale)}`;
}

interface Finished {
  todo: DueTodo;
  /** The day it was actually finished (its `endDate`). */
  end: string;
}

/** Done todos that carry an actual end day. A todo marked done with no end day cannot be placed on a day, so it is left out. */
function finished(todos: DueTodo[]): Finished[] {
  const out: Finished[] = [];
  for (const todo of todos) {
    const end = dayKey(todo.endDate);
    if (end && isDoneTodo(todo)) out.push({ todo, end });
  }
  return out;
}

/** Whole days a todo was finished after its expected end, 0 when it was on time or has no expected end. */
function lateDays(todo: DueTodo, end: string): number {
  const due = dayKey(todo.dueDate);
  return due && end > due ? dayNumber(end) - dayNumber(due) : 0;
}

export interface DayTotal {
  date: string;
  count: number;
  /** Planned effort of the todos finished that day. */
  hours: number;
}

/** One entry per day for the `days` days ending `today` (YYYY-MM-DD), oldest first and zero-filled: what was finished that day. */
export function completedPerDay(todos: DueTodo[], today: string, days = WINDOW_DAYS): DayTotal[] {
  const last = dayNumber(today);
  const byDate = new Map<string, DayTotal>();
  const series = Array.from({ length: days }, (_, i) => {
    const date = isoFromDayNumber(last - (days - 1 - i));
    const total = { date, count: 0, hours: 0 };
    byDate.set(date, total);
    return total;
  });
  for (const { todo, end } of finished(todos)) {
    const total = byDate.get(end);
    if (!total) continue;
    total.count += 1;
    total.hours += effortOf(todo);
  }
  return series;
}

/** For each value, the mean of it and the `span - 1` values before it. Days before the series count as zero. */
export function movingAverage(values: number[], span = AVERAGE_DAYS): number[] {
  return values.map((_, i) => {
    let sum = 0;
    for (let j = Math.max(0, i - span + 1); j <= i; j++) sum += values[j];
    return sum / span;
  });
}

export interface ChartBar extends DayTotal {
  /** Bar height in px against CHART_HEIGHT. */
  height: number;
  dayOfMonth: number;
  /** Two letters, "Mo". */
  weekday: string;
  isToday: boolean;
}

export interface Chart {
  bars: ChartBar[];
  /** Seven-day average at each bar, same order. */
  average: number[];
  /** Top of the y axis: at least 2, and never below the tallest bar or the average line. */
  max: number;
  mid: number;
  /** SVG path of the average line in a `0 0 (WINDOW_DAYS * COLUMN_UNITS) 100` viewBox, one point per column centre. */
  line: string;
}

/** The last WINDOW_DAYS days as bars plus the seven-day average line over them. */
export function chartModel(todos: DueTodo[], today: string): Chart {
  const series = completedPerDay(todos, today, WINDOW_DAYS + AVERAGE_DAYS - 1);
  const average = movingAverage(series.map((d) => d.count)).slice(-WINDOW_DAYS);
  const days = series.slice(-WINDOW_DAYS);
  const max = Math.max(2, Math.ceil(Math.max(...days.map((d) => d.count), ...average)));
  const bars = days.map((d, i) => {
    const at = new Date(dayNumber(d.date) * DAY_MS);
    return {
      ...d,
      height: Math.round((d.count / max) * CHART_HEIGHT),
      dayOfMonth: at.getUTCDate(),
      weekday: WEEKDAYS[at.getUTCDay()],
      isToday: i === days.length - 1,
    };
  });
  const line = average
    .map((a, i) => `${i ? "L" : "M"}${((i + 0.5) * COLUMN_UNITS).toFixed(1)} ${(100 - (a / max) * 100).toFixed(1)}`)
    .join(" ");
  return { bars, average, max, mid: roundTenth(max / 2), line };
}

export interface Kpis {
  /** Finished in the last WINDOW_DAYS days. */
  completed: number;
  /** Finished in the WINDOW_DAYS days before those. */
  previous: number;
  delta: number;
  perWeek: number;
  perDay: number;
  /** Of the `onTimeOf` todos finished in the window that had an expected end, how many were finished by it. */
  onTime: number;
  onTimeOf: number;
  onTimePercent: number;
  /** Planned effort of the done todos against that of every todo that was not cancelled. */
  burned: number;
  planned: number;
  left: number;
  burnedPercent: number;
}

/** The four tiles above the chart. Cancelled todos are no part of the plan, so they add no planned effort. */
export function kpis(todos: DueTodo[], today: string): Kpis {
  const to = dayNumber(today);
  const done = finished(todos);
  const between = (end: string, daysBack: number, daysUntil: number) => {
    const d = dayNumber(end);
    return d > to - daysBack && d <= to - daysUntil;
  };
  const last = done.filter((f) => between(f.end, WINDOW_DAYS, 0));
  const previous = done.filter((f) => between(f.end, 2 * WINDOW_DAYS, WINDOW_DAYS));
  const dated = last.filter(({ todo }) => dayKey(todo.dueDate) !== null);
  const onTime = dated.filter(({ todo, end }) => lateDays(todo, end) === 0).length;

  const planning = todos.filter((t) => !isCancelledTodo(t));
  const planned = sumEffort(planning);
  const burned = sumEffort(planning.filter(isDoneTodo));

  return {
    completed: last.length,
    previous: previous.length,
    delta: last.length - previous.length,
    perWeek: roundTenth(last.length / (WINDOW_DAYS / 7)),
    perDay: roundTenth(last.length / WINDOW_DAYS),
    onTime,
    onTimeOf: dated.length,
    onTimePercent: dated.length ? Math.round((onTime / dated.length) * 100) : 0,
    burned: roundTenth(burned),
    planned: roundTenth(planned),
    left: roundTenth(planned - burned),
    burnedPercent: planned > 0 ? clampPercent((burned / planned) * 100) : 0,
  };
}

export interface PipelineRow extends StageSegment {
  /** Planned effort of the todos in the stage. */
  hours: number;
}

/**
 * One row per stage, in workflow order (the stages' own `position`): its share of the todos, its count and its
 * planned effort. Counts come from the todos, so a stage with none is a 0 row. Without the stage list the rows are
 * the stages that hold a todo, ordered by category. A stage a todo holds that the list lacks keeps its row last, so
 * the counts still add up.
 */
export function pipeline(todos: DueTodo[], stages: readonly Stage[] = []): PipelineRow[] {
  const held = stageSegments(todos);
  const heldById = new Map(held.map((s) => [s.id, s] as const));
  const listed: StageSegment[] = [...stages]
    .sort((a, b) => a.position - b.position)
    .map((stage) => ({
      id: stage.id,
      name: stage.name,
      category: stage.category,
      tone: stageTone(stage),
      count: heldById.get(stage.id)?.count ?? 0,
      percent: heldById.get(stage.id)?.percent ?? 0,
    }));
  const known = new Set(listed.map((s) => s.id));
  const segments = stages.length ? [...listed, ...held.filter((s) => !known.has(s.id))] : held;
  return segments.map((segment) => ({
    ...segment,
    hours: roundTenth(sumEffort(todos.filter((t) => t.stage?.id === segment.id))),
  }));
}

export interface ListRow {
  /** Null for the todos that are in no list. */
  id: string | null;
  name: string;
  total: number;
  done: number;
  /** Planned effort of the todos that are not done yet. */
  left: number;
  percent: number;
}

/** One row per list that holds a todo that is not cancelled: the lists in the order given, then "No list". */
export function byList(todos: DueTodo[], listNames: ReadonlyMap<string, string>): ListRow[] {
  const groups = new Map<string | null, DueTodo[]>();
  for (const todo of todos) {
    if (isCancelledTodo(todo)) continue;
    const id = todo.listId ?? null;
    const group = groups.get(id);
    if (group) group.push(todo);
    else groups.set(id, [todo]);
  }
  const unnamed = [...groups.keys()].filter((id): id is string => id !== null && !listNames.has(id));
  const order: (string | null)[] = [...listNames.keys(), ...unnamed, null];
  return order.flatMap((id) => {
    const group = groups.get(id);
    if (!group) return [];
    const done = group.filter(isDoneTodo).length;
    const name = id === null ? NO_LIST_NAME : (listNames.get(id) ?? OTHER_LIST_NAME);
    const left = sumEffort(group.filter((t) => !isDoneTodo(t)));
    return [{ id, name, total: group.length, done, left: roundTenth(left), percent: Math.round((done / group.length) * 100) }];
  });
}

export interface PriorityRow {
  priority: Priority;
  label: string;
  count: number;
  hours: number;
  /** Bar length, 0 to 100, against the busiest priority. */
  percent: number;
}

const PRIORITY_ROWS: readonly [Priority, string][] = [
  ["urgent", "Urgent"],
  ["high", "High"],
  ["medium", "Medium"],
  ["low", "Low"],
  ["none", "No priority"],
];

/** The open todos (not done, not cancelled) per priority, every priority listed, most urgent first. */
export function openByPriority(todos: DueTodo[]): PriorityRow[] {
  const open = todos.filter(isOpenTodo);
  const groups = PRIORITY_ROWS.map(([priority, label]) => ({
    priority,
    label,
    todos: open.filter((t) => (t.priority ?? "none") === priority),
  }));
  const widest = Math.max(1, ...groups.map((g) => g.todos.length));
  return groups.map((g) => ({
    priority: g.priority,
    label: g.label,
    count: g.todos.length,
    hours: roundTenth(sumEffort(g.todos)),
    percent: (g.todos.length / widest) * 100,
  }));
}

export interface DueRow {
  todo: DueTodo;
  /** Its expected end, YYYY-MM-DD. */
  due: string;
  /** Days from today to `due`; negative once it is overdue. */
  days: number;
}

/** Open todos that are overdue or due within UPCOMING_DAYS, the earliest first, at most `limit`. */
export function dueThisWeek(todos: DueTodo[], today: string, limit = LIST_LIMIT): DueRow[] {
  const now = dayNumber(today);
  return todos
    .filter(isOpenTodo)
    .flatMap((todo) => {
      const due = dayKey(todo.dueDate);
      return due && dayNumber(due) <= now + UPCOMING_DAYS ? [{ todo, due, days: dayNumber(due) - now }] : [];
    })
    .sort((a, b) => a.days - b.days)
    .slice(0, limit);
}

export interface DueWhen {
  text: string;
  tone: "overdue" | "today" | "later";
}

/** When a Due this week row falls: "3d overdue", "Today", "Tomorrow", then the weekday and date, "Wed, Dec 2". */
export function dueWhen({ due, days }: Pick<DueRow, "due" | "days">, locale?: string): DueWhen {
  if (days < 0) return { text: `${-days}d overdue`, tone: "overdue" };
  if (days === 0) return { text: "Today", tone: "today" };
  if (days === 1) return { text: "Tomorrow", tone: "later" };
  return { text: formatDay(due, { weekday: "short", month: "short", day: "numeric" }, locale), tone: "later" };
}

export interface DoneRow {
  todo: DueTodo;
  /** The day it was finished, YYYY-MM-DD. */
  end: string;
  /** Days past its expected end it was finished; 0 when on time. */
  lateDays: number;
}

/** The todos finished most recently, newest day first (a day's ties newest created first), at most `limit`. */
export function recentlyCompleted(todos: DueTodo[], limit = LIST_LIMIT): DoneRow[] {
  return finished(todos)
    .sort(
      (a, b) =>
        b.end.localeCompare(a.end) || b.todo.createdAt.localeCompare(a.todo.createdAt) || b.todo.id.localeCompare(a.todo.id),
    )
    .slice(0, limit)
    .map(({ todo, end }) => ({ todo, end, lateDays: lateDays(todo, end) }));
}
