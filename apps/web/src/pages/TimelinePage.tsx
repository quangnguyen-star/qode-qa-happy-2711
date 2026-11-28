import { DueChip } from "@/components/DueChip";
import { FIELD_LABELS, browserTimeZone, formatDate, safeDateFormat } from "@/lib/format";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AnnotateControl } from "@/components/Annotation";
import { PriorityIcon } from "@/components/PriorityIcon";
import { EffortField } from "@/components/PlanningFields";
import { api, type DueTodo, type PlanningPatch } from "@/lib/api";
import { isCancelledTodo, isDoneTodo } from "@/lib/stage";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { markDragged, useTodoPanel } from "@/lib/useTodoPanel";

export const TIMELINE_KEY = ["todos", "timeline"] as const;

export type Zoom = "day" | "week";
export const DAY_WIDTH: Record<Zoom, number> = { day: 40, week: 14 };

const MS_PER_DAY = 86_400_000;
const PAD_DAYS = 3;
const MIN_SPAN_DAYS = 14;
const ROW_HEIGHT = 36;
const HEADER_ROW_HEIGHT = 24;
const NEAR_TODAY_DAYS = 7;

// Dates are whole UTC days since the epoch, so arithmetic never crosses a DST boundary.
export function toDay(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY);
}

export function fromDay(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

export function browserZone(): string | undefined {
  return browserTimeZone();
}

// Today's calendar date (YYYY-MM-DD) in the given IANA zone.
export function todayIn(zone: string | undefined, now: Date = new Date()): string {
  const format = (timeZone: string | undefined) =>
    safeDateFormat({ timeZone, year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA");
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(zone).formatToParts(now);
  } catch {
    // An unknown zone name must not take the whole page down; fall back to the browser's own zone.
    parts = format(undefined).formatToParts(now);
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export type Span = { start: number; end: number };

// A todo with a single date is a one-day bar on that date.
export function spanOf(t: Pick<DueTodo, "startDate" | "dueDate">): Span | null {
  const a = t.startDate ?? t.dueDate;
  const b = t.dueDate ?? t.startDate;
  if (!a || !b) return null;
  return { start: toDay(a), end: toDay(b) };
}

export function isUnscheduled(t: Pick<DueTodo, "startDate" | "dueDate">): boolean {
  return !t.startDate && !t.dueDate;
}

// The day the chart opens on: today, unless no todo is on or near it, then the nearest dated todo.
export function focusDay(todos: DueTodo[], today: number): number {
  let best: number | null = null;
  let bestDistance = Infinity;
  for (const t of todos) {
    const s = spanOf(t);
    if (!s) continue;
    const distance = today < s.start ? s.start - today : today > s.end ? today - s.end : 0;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = distance === 0 ? today : today < s.start ? s.start : s.end;
    }
  }
  return best === null || bestDistance <= NEAR_TODAY_DAYS ? today : best;
}

// Earliest start to latest due, padded, never narrower than today +-14 days.
export function windowOf(todos: DueTodo[], today: number): Span {
  let start = today - MIN_SPAN_DAYS;
  let end = today + MIN_SPAN_DAYS;
  for (const t of todos) {
    const s = spanOf(t);
    if (!s) continue;
    start = Math.min(start, s.start - PAD_DAYS);
    end = Math.max(end, s.end + PAD_DAYS);
    if (isDoneTodo(t) && t.endDate) end = Math.max(end, toDay(t.endDate) + PAD_DAYS);
  }
  return { start, end };
}

export type Handle = "start" | "end";

// Move one end by `delta` whole days; it stops at the other end.
export function moveHandle(span: Span, handle: Handle, delta: number): Span {
  if (handle === "start") return { ...span, start: Math.min(span.start + delta, span.end) };
  return { ...span, end: Math.max(span.end + delta, span.start) };
}

function patchFor(handle: Handle, next: Span): PlanningPatch {
  return handle === "start" ? { startDate: fromDay(next.start) } : { dueDate: fromDay(next.end) };
}

type DragState = { id: string; handle: Handle; origin: Span; startX: number; next: Span };

function weekday(day: number): number {
  return new Date(day * MS_PER_DAY).getUTCDay();
}

// Day zoom has room for the full date; week zoom gets a short month and day.
function weekLabel(day: number, zoom: Zoom): string {
  if (zoom === "day") return `Week of ${formatDate(fromDay(day))}`;
  const [, month, d] = fromDay(day).split("-").map(Number);
  return safeDateFormat({ month: "short", day: "numeric" }).format(new Date(2000, month - 1, d));
}

function Header({ range, dayWidth, zoom }: { range: Span; dayWidth: number; zoom: Zoom }) {
  const days: number[] = [];
  for (let d = range.start; d <= range.end; d++) days.push(d);
  const weeks: { start: number; length: number }[] = [];
  for (const d of days) {
    const last = weeks[weeks.length - 1];
    if (last && weekday(d) !== 1) last.length += 1;
    else weeks.push({ start: d, length: 1 });
  }
  return (
    <div aria-hidden="true" className="sticky top-0 z-10 bg-[var(--color-background)] text-xs">
      <div className="flex border-b border-[var(--color-input)]">
        {weeks.map((w) => (
          <div
            key={w.start}
            style={{ width: w.length * dayWidth, height: HEADER_ROW_HEIGHT }}
            className="overflow-hidden whitespace-nowrap border-l border-[var(--color-input)] px-1 leading-6"
          >
            {w.length * dayWidth >= (zoom === "day" ? 120 : 56) ? weekLabel(w.start, zoom) : ""}
          </div>
        ))}
      </div>
      <div className="flex border-b border-[var(--color-input)] text-[var(--color-muted-foreground)]">
        {days.map((d) => (
          <div
            key={d}
            style={{ width: dayWidth, height: HEADER_ROW_HEIGHT }}
            className="overflow-hidden border-l border-[var(--color-input)] text-center leading-6"
          >
            {fromDay(d).slice(8)}
          </div>
        ))}
      </div>
    </div>
  );
}

function barClass(overdue: boolean, done: boolean): string {
  if (overdue) return "bg-[var(--color-destructive)] text-[var(--color-destructive-foreground)]";
  if (done) return "bg-[var(--color-muted)] text-[var(--color-muted-foreground)] line-through";
  return "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]";
}

// Phone layout: the chart is too wide to read, so scheduled todos list by start date instead.
export function agendaOrder(todos: DueTodo[]): DueTodo[] {
  return todos
    .filter((t) => spanOf(t))
    .sort((a, b) => (spanOf(a) as Span).start - (spanOf(b) as Span).start || a.title.localeCompare(b.title));
}

function Agenda({ todos }: { todos: DueTodo[] }) {
  const panel = useTodoPanel();
  return (
    <ul data-testid="timeline-agenda" aria-label="Agenda" className="space-y-2 md:hidden">
      {agendaOrder(todos).map((t) => {
        const s = spanOf(t) as Span;
        return (
          <li
            key={t.id}
            data-testid={`timeline-agenda-${t.id}`}
            className="flex items-center justify-between gap-2 rounded-md border border-[var(--color-input)] p-2 text-sm"
            {...panel.rowProps(t.id)}
          >
            <OpenTodoButton
              todoId={t.id}
              title={t.title}
              className={isDoneTodo(t) ? "line-through text-[var(--color-muted-foreground)]" : ""}
            />
            <span className="shrink-0 text-xs text-[var(--color-muted-foreground)]">
              {s.start === s.end
                ? formatDate(fromDay(s.start))
                : `${formatDate(fromDay(s.start))} to ${formatDate(fromDay(s.end))}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function TimelinePage() {
  const queryClient = useQueryClient();
  const panel = useTodoPanel();
  const [zoom, setZoom] = useState<Zoom>("day");
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const todos = useQuery({ queryKey: TIMELINE_KEY, queryFn: () => api.listTodos() });

  const save = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: PlanningPatch }) => api.setTodoDates(id, patch),
    onMutate: async ({ id, patch }) => {
      setError(null);
      await queryClient.cancelQueries({ queryKey: TIMELINE_KEY });
      const previous = queryClient.getQueryData<DueTodo[]>(TIMELINE_KEY);
      queryClient.setQueryData<DueTodo[]>(TIMELINE_KEY, (old) =>
        old?.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      );
      return { previous };
    },
    onError: (err: Error, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(TIMELINE_KEY, ctx.previous);
      setError(err.message);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["todos"] }),
  });

  const today = todayIn(browserZone());
  const todayDay = toDay(today);
  const all = (todos.data ?? []).filter((t) => !isCancelledTodo(t));
  const scheduled = all.filter((t) => !isUnscheduled(t));
  const unscheduled = all.filter(isUnscheduled);
  const range = windowOf(all, todayDay);
  const dayWidth = DAY_WIDTH[zoom];
  const chartWidth = (range.end - range.start + 1) * dayWidth;
  const chartRef = useRef<HTMLDivElement | null>(null);
  const opened = useRef(false);

  function scrollToDay(day: number, smooth: boolean) {
    const el = chartRef.current;
    if (!el) return;
    const left = (day - range.start) * dayWidth + dayWidth / 2 - el.clientWidth / 2;
    if (smooth && el.scrollTo) el.scrollTo({ left, behavior: "smooth" });
    else el.scrollLeft = left;
  }

  function scrollPage(direction: -1 | 1) {
    const el = chartRef.current;
    if (!el) return;
    const left = el.scrollLeft + direction * el.clientWidth;
    if (el.scrollTo) el.scrollTo({ left, behavior: "smooth" });
    else el.scrollLeft = left;
  }

  const savedScroll = useRef(0);
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      const el = chartRef.current;
      if (el) el.scrollLeft = savedScroll.current;
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (opened.current || !todos.data) return;
    opened.current = true;
    scrollToDay(focusDay(all, todayDay), false);
  });

  function commit(todo: DueTodo, handle: Handle, origin: Span, next: Span) {
    if (next.start === origin.start && next.end === origin.end) return;
    save.mutate({ id: todo.id, patch: patchFor(handle, next) });
  }

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>, t: DueTodo, handle: Handle, origin: Span) {
    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const state = { id: t.id, handle, origin, startX: e.clientX, next: origin };
    dragRef.current = state;
    setDrag(state);
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const cur = dragRef.current;
    if (!cur) return;
    const delta = Math.round((e.clientX - cur.startX) / dayWidth);
    const next = moveHandle(cur.origin, cur.handle, delta);
    if (next.start === cur.next.start && next.end === cur.next.end) return;
    markDragged();
    const updated = { ...cur, next };
    dragRef.current = updated;
    setDrag(updated);
  }

  function endDrag(t: DueTodo, cancelled: boolean) {
    const cur = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (cur) markDragged();
    if (cur && !cancelled) commit(t, cur.handle, cur.origin, cur.next);
  }

  function onKeyDown(e: React.KeyboardEvent, t: DueTodo, handle: Handle, origin: Span) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    commit(t, handle, origin, moveHandle(origin, handle, e.key === "ArrowLeft" ? -1 : 1));
  }

  function setDate(t: DueTodo, key: "startDate" | "dueDate", value: string) {
    if (value) save.mutate({ id: t.id, patch: { [key]: value } });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Timeline</h1>
        <div className="flex items-center gap-4 text-sm">
          <div role="group" aria-label="Scroll" className="flex gap-1">
            <Button type="button" size="sm" variant="secondary" onClick={() => scrollPage(-1)}>
              Previous
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => scrollToDay(todayDay, true)}>
              Today
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => scrollPage(1)}>
              Next
            </Button>
          </div>
          <div role="group" aria-label="Zoom" className="flex gap-1">
            {(["day", "week"] as const).map((z) => (
              <Button
                key={z}
                type="button"
                size="sm"
                variant="secondary"
                aria-pressed={zoom === z}
                onClick={() => setZoom(z)}
                className={zoom === z ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] hover:bg-[var(--color-primary)]" : ""}
              >
                {z === "day" ? "Day" : "Week"}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}

      {todos.isLoading ? (
        <div role="status" aria-busy="true" aria-label="Loading timeline" className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : todos.isError ? (
        <ErrorNotice
          message="Your timeline could not be loaded. Check your connection and try again."
          retry={() => void todos.refetch()}
        />
      ) : (
        <>
        {scheduled.length === 0 && (
          <EmptyState
            title="Nothing scheduled yet"
            body="Give a todo a Start date or Expected end from the Unscheduled list and it shows up here as a bar."
            action={{ label: "Add a todo", href: "/" }}
          />
        )}
        <div className="flex flex-col gap-4 md:flex-row">
          <div className="hidden min-w-0 flex-1 rounded-md border border-[var(--color-input)] md:flex">
          <div data-testid="timeline-names" className="w-44 shrink-0 border-r border-[var(--color-input)]">
            <div style={{ height: HEADER_ROW_HEIGHT * 2 }} className="border-b border-[var(--color-input)]" />
            {scheduled.map((t) => (
              <div key={t.id} className="flex items-center gap-1 px-2 text-sm" style={{ height: ROW_HEIGHT }}>
                <PriorityIcon todoId={t.id} title={t.title} priority={t.priority} />
                <OpenTodoButton
                  todoId={t.id}
                  title={t.title}
                  className={`truncate ${isDoneTodo(t) ? "line-through text-[var(--color-muted-foreground)]" : ""}`}
                />
              </div>
            ))}
          </div>
          <div
            ref={chartRef}
            data-testid="timeline-chart"
            onScroll={(e) => {
              savedScroll.current = e.currentTarget.scrollLeft;
            }}
            className="min-w-0 flex-1 overflow-x-auto">
            <div className="relative" style={{ width: chartWidth }}>
              <Header range={range} dayWidth={dayWidth} zoom={zoom} />
              <div
                data-testid="timeline-today"
                role="presentation"
                title={`Today, ${formatDate(today)}`}
                className="pointer-events-none absolute bottom-0 z-20 w-0.5 bg-[var(--color-destructive)]"
                style={{ top: HEADER_ROW_HEIGHT * 2, left: (todayDay - range.start) * dayWidth + dayWidth / 2 }}
              />
              {scheduled.map((t) => {
                const base = spanOf(t) as Span;
                const span = drag?.id === t.id ? drag.next : base;
                const overdue = !isDoneTodo(t) && !!t.dueDate && t.dueDate < today;
                const actualEnd = isDoneTodo(t) && t.endDate ? toDay(t.endDate) : null;
                const late = actualEnd !== null && !!t.dueDate && t.endDate! > t.dueDate;
                return (
                  <div key={t.id} className="relative" style={{ height: ROW_HEIGHT }}>
                    {overdue && todayDay > span.end && (
                      <div
                        data-testid="timeline-overdue-extension"
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1 h-7 rounded-r-md border border-l-0 border-[var(--color-destructive)]"
                        style={{
                          left: (span.end + 1 - range.start) * dayWidth,
                          width: (todayDay - span.end) * dayWidth,
                          backgroundImage:
                            "repeating-linear-gradient(45deg, var(--color-destructive) 0 2px, transparent 2px 6px)",
                          opacity: 0.45,
                        }}
                      />
                    )}
                    <div
                      data-testid="timeline-bar"
                      {...panel.rowProps(t.id)}
                      className={`absolute top-1 flex h-7 items-center rounded-md px-3 text-sm ${barClass(overdue, isDoneTodo(t))}`}
                      style={{
                        left: (span.start - range.start) * dayWidth,
                        width: (span.end - span.start + 1) * dayWidth,
                      }}
                    >
                      <span data-testid="timeline-bar-label" className="ml-3 mr-3 min-w-0 truncate text-xs font-medium">
                        {t.title}
                      </span>
                                      <DueChip todo={t} />
                      {(["start", "end"] as const).map((handle) => (
                        <button
                          key={handle}
                          type="button"
                          data-testid={`timeline-handle-${handle}`}
                          data-hit-area=""
                          aria-label={`${handle === "start" ? "Start" : "End"} date of "${t.title}"`}
                          title={`${formatDate(fromDay(span.start))} to ${formatDate(fromDay(span.end))}`}
                          className={`absolute top-0 h-full w-2 cursor-ew-resize touch-none bg-black/30 after:absolute after:-inset-x-2 after:inset-y-0 after:content-[''] focus-visible:outline focus-visible:outline-2 [@media(pointer:coarse)]:after:-inset-x-5 [@media(pointer:coarse)]:after:-inset-y-2 ${
                            handle === "start" ? "left-0 rounded-l-md" : "right-0 rounded-r-md"
                          }`}
                          onPointerDown={(e) => onPointerDown(e, t, handle, base)}
                          onPointerMove={onPointerMove}
                          onPointerUp={() => endDrag(t, false)}
                          onPointerCancel={() => endDrag(t, true)}
                          onKeyDown={(e) => onKeyDown(e, t, handle, base)}
                        />
                      ))}
                    </div>
                    {actualEnd !== null && (
                      <div
                        data-testid="timeline-actual-end"
                        role="img"
                        aria-label={late ? `Finished late: ${t.title}` : `Finished: ${t.title}`}
                        title={`Finished ${formatDate(t.endDate)}`}
                        className={`pointer-events-none absolute top-2 z-10 h-5 w-5 rotate-45 rounded-sm border-2 border-[var(--color-background)] ${
                          late ? "bg-[var(--color-destructive)]" : "bg-[var(--color-foreground)]"
                        }`}
                        style={{ left: (actualEnd - range.start) * dayWidth + dayWidth / 2 - 10 }}
                      />
                    )}
                    <div
                      className="absolute top-1 z-10 flex h-7 items-center gap-2"
                      style={{ left: (Math.max(span.end, actualEnd ?? span.end) - range.start + 1) * dayWidth + 4 }}
                    >
                      <EffortField
                        todo={t}
                        testId="timeline-effort"
                        onSave={(patch) => save.mutate({ id: t.id, patch })}
                      />
                      <AnnotateControl todoId={t.id} todoTitle={t.title} view="timeline" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          </div>

          <Agenda todos={scheduled} />

          <aside
            data-testid="timeline-unscheduled"
            aria-label="Unscheduled"
            className="w-full space-y-3 rounded-md border border-[var(--color-input)] p-3 md:w-64"
          >
            <h2 className="font-medium">Unscheduled</h2>
            {unscheduled.length === 0 ? (
              <p className="text-sm text-[var(--color-muted-foreground)]">Every todo has a date.</p>
            ) : (
              <ul className="space-y-3">
                {unscheduled.map((t) => (
                  <li key={t.id} className="space-y-1 text-sm" {...panel.rowProps(t.id)}>
                    <OpenTodoButton
                      todoId={t.id}
                      title={t.title}
                      className={t.done ? "line-through text-[var(--color-muted-foreground)]" : ""}
                    />
                    <Field id={`unscheduled-start-${t.id}`} label="Start date">
                      <Input
                        type="date"
                        aria-label={`Start date for "${t.title}"`}
                        onChange={(e) => setDate(t, "startDate", e.target.value)}
                      />
                    </Field>
                    <Field id={`unscheduled-due-${t.id}`} label={FIELD_LABELS.dueDate}>
                      <Input
                        type="date"
                        aria-label={`Expected end for "${t.title}"`}
                        onChange={(e) => setDate(t, "dueDate", e.target.value)}
                      />
                    </Field>
                    <EffortField
                      todo={t}
                      testId="timeline-effort"
                      onSave={(patch) => save.mutate({ id: t.id, patch })}
                    />
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
        </>
      )}
      <TodoPanel />
    </div>
  );
}
