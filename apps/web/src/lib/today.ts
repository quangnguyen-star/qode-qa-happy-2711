import type { DueTodo, StageCategory, TodoStage } from "./api";
import { dueState } from "./due";
import { isCancelledTodo, isDoneTodo } from "./stage";

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date of an instant as YYYY-MM-DD, the shape `dueDate` is stored in. */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** An open todo is neither done nor cancelled, whatever its stage is called. */
export const isOpenTodo = (t: DueTodo): boolean => !isDoneTodo(t) && !isCancelledTodo(t);

/** Day of the month -> whether an open todo due that day is overdue, for the days of `now`'s month that have one. */
export function dueDots(todos: DueTodo[], now: Date): Map<number, boolean> {
  const dots = new Map<number, boolean>();
  for (const t of todos) {
    if (!t.dueDate || !/^\d{4}-\d{2}-\d{2}/.test(t.dueDate) || !isOpenTodo(t)) continue;
    const [y, m, d] = t.dueDate.slice(0, 10).split("-").map(Number);
    if (y !== now.getFullYear() || m - 1 !== now.getMonth()) continue;
    dots.set(d, (dots.get(d) ?? false) || dueState(t, now).kind === "overdue");
  }
  return dots;
}

export interface StageSegment {
  id: string;
  name: string;
  category: StageCategory;
  /** A CSS colour: the stage's own, or the theme tone of its category. */
  tone: string;
  count: number;
  /** Share of the todos that have a stage, 0 to 100, to two decimals. */
  percent: number;
}

// The colours the workflow seeds new stages with. A stage still carrying one has not been coloured by its owner, so it
// takes the theme tone of its category instead and follows the look.
const SEEDED_STAGE_HEX = new Set(["#9ca3af", "#3b82f6", "#22c55e"]);

const CATEGORY_TONE: Record<StageCategory, string> = {
  backlog: "color-mix(in srgb, var(--muted-foreground) 45%, var(--muted))",
  not_started: "var(--muted-foreground)",
  in_progress: "color-mix(in srgb, var(--primary) 55%, var(--muted))",
  done: "var(--primary)",
  cancelled: "color-mix(in srgb, var(--due-over) 55%, var(--muted))",
};

export function stageTone(stage: Pick<TodoStage, "color" | "category">): string {
  const own = stage.color?.trim();
  return own && !SEEDED_STAGE_HEX.has(own.toLowerCase()) ? own : (CATEGORY_TONE[stage.category] ?? "var(--muted-foreground)");
}

// Workflow order is not on the todo, so stages are laid out by the category they belong to, then by first appearance.
const CATEGORY_ORDER: StageCategory[] = ["backlog", "not_started", "in_progress", "done", "cancelled"];

/** One segment per stage that holds a todo, cancelled ones included, in workflow order. Todos without a stage are not part of the bar. */
export function stageSegments(todos: DueTodo[]): StageSegment[] {
  const byStage = new Map<string, StageSegment>();
  let staged = 0;
  for (const t of todos) {
    if (!t.stage) continue;
    staged++;
    const seen = byStage.get(t.stage.id);
    if (seen) seen.count++;
    else byStage.set(t.stage.id, { id: t.stage.id, name: t.stage.name, category: t.stage.category, tone: stageTone(t.stage), count: 1, percent: 0 });
  }
  return [...byStage.values()]
    .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category))
    .map((s) => ({ ...s, percent: Math.round((s.count / staged) * 10_000) / 100 }));
}

/** The two page groups the band remembers its own open state for: the todo views, and every other page. */
export type BandGroup = "todos" | "other";
export type BandPrefs = Partial<Record<BandGroup, boolean>>;

/** What the band remembers (`prefs`, per group) and what only lasts until the page scrolls back to the top (`pinned`). */
export interface BandState {
  prefs: BandPrefs;
  pinned: boolean;
}

/** The band is open on the todo views and collapsed on every other page until the person says otherwise. */
export const bandDefaultOpen = (group: BandGroup): boolean => group === "todos";

/** `autoCollapsed` is a band that wants to be open but yields to a scrolled page, unless it was pinned open. */
export function bandView(state: BandState, group: BandGroup, scrolled: boolean): { open: boolean; autoCollapsed: boolean } {
  const wanted = state.prefs[group] ?? bandDefaultOpen(group);
  const autoCollapsed = wanted && scrolled && !state.pinned;
  return { open: wanted && !autoCollapsed, autoCollapsed };
}

/**
 * The Collapse / Expand button. Collapse and an Expand of a band the person collapsed are remembered for the group.
 * Expand of an auto-collapsed band only pins it open for this scroll and remembers nothing; so does an Expand while
 * scrolled, or the next render would collapse it again.
 */
export function toggleBand(state: BandState, group: BandGroup, scrolled: boolean): BandState {
  const view = bandView(state, group, scrolled);
  if (view.open) return { prefs: { ...state.prefs, [group]: false }, pinned: false };
  if (view.autoCollapsed) return { prefs: state.prefs, pinned: true };
  return { prefs: { ...state.prefs, [group]: true }, pinned: scrolled };
}

/** Scrolling back to the top lets go of the pin, so the next scroll down collapses the band again. */
export function releaseBandPin(state: BandState, scrolled: boolean): BandState {
  return scrolled || !state.pinned ? state : { ...state, pinned: false };
}
