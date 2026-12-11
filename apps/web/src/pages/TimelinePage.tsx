import { DueChip } from "@/components/DueChip";
import { DONE_CLASS } from "@/lib/done";
import { FIELD_LABELS, browserTimeZone, formatDate, safeDateFormat } from "@/lib/format";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PriorityIcon } from "@/components/PriorityIcon";
import { api, type DueTodo, type PlanningPatch } from "@/lib/api";
import { isCancelledTodo, isDoneTodo } from "@/lib/stage";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { markDragged, useTodoPanel } from "@/lib/useTodoPanel";
import "./timeline.css";

export const TIMELINE_KEY = ["todos", "timeline"] as const;

export type Zoom = "day" | "week";
export const DAY_WIDTH: Record<Zoom, number> = { day: 40, week: 14 };

const MS_PER_DAY = 86_400_000;
const PAD_DAYS = 3;
const MIN_SPAN_DAYS = 14;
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

// The header draws a cell per day and the API accepts any calendar date, so one todo dated years out would mean
// hundreds of thousands of nodes and a page that takes seconds to paint. Only the days around the scrolled viewport
// are drawn; the offsets are quantised so a scroll re-renders the page only when it crosses a boundary.
const VIEW_QUANTUM_DAYS = 30;
const VIEW_BUFFER_DAYS = 30;
const VIEW_FALLBACK_PX = 2400;

// Day offsets from the chart's first day: [from, to) is what the header draws.
export type View = { from: number; to: number };

export function viewFor(scrollLeft: number, width: number, dayWidth: number): View {
  const q = VIEW_QUANTUM_DAYS;
  const from = Math.floor((scrollLeft / dayWidth - VIEW_BUFFER_DAYS) / q) * q;
  const to = Math.ceil(((scrollLeft + width) / dayWidth + VIEW_BUFFER_DAYS) / q) * q;
  return { from, to };
}

function Header({ range, dayWidth, zoom, view }: { range: Span; dayWidth: number; zoom: Zoom; view: View }) {
  // Weeks start on a Monday, so begin on one: a week cut off mid-way would be labelled by the wrong day.
  const first = range.start + Math.max(0, view.from);
  const from = Math.max(range.start, first - ((weekday(first) + 6) % 7));
  const last = Math.min(range.end, range.start + view.to);
  const days: number[] = [];
  for (let d = from; d <= last; d++) days.push(d);
  const weeks: { start: number; length: number }[] = [];
  for (const d of days) {
    const prev = weeks[weeks.length - 1];
    if (prev && weekday(d) !== 1) prev.length += 1;
    else weeks.push({ start: d, length: 1 });
  }
  const offset = { paddingLeft: (from - range.start) * dayWidth };
  return (
    <div aria-hidden="true">
      <div className="tl-hrow" style={offset}>
        {weeks.map((w) => (
          <div key={w.start} style={{ width: w.length * dayWidth }} className="tl-wk">
            {w.length * dayWidth >= (zoom === "day" ? 120 : 56) ? weekLabel(w.start, zoom) : ""}
          </div>
        ))}
      </div>
      <div className="tl-hrow" style={offset}>
        {days.map((d) => (
          <div key={d} style={{ width: dayWidth }} className="tl-day">
            {fromDay(d).slice(8)}
          </div>
        ))}
      </div>
    </div>
  );
}

function barClass(overdue: boolean, done: boolean): string {
  if (overdue) return "tl-bar is-over";
  if (done) return "tl-bar is-done";
  return "tl-bar";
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
    <ul data-testid="timeline-agenda" aria-label="Agenda" className="tl-agenda">
      {agendaOrder(todos).map((t) => {
        const s = spanOf(t) as Span;
        return (
          <li
            key={t.id}
            data-testid={`timeline-agenda-${t.id}`}
            className="item tl-agenda-item"
            {...panel.rowProps(t.id)}
          >
            <OpenTodoButton
              todoId={t.id}
              title={t.title}
              className={`tl-ttl ${isDoneTodo(t) ? DONE_CLASS : ""}`}
            />
            <span className="tl-agenda-dates">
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
  const [view, setView] = useState<View>(() => viewFor(0, VIEW_FALLBACK_PX, DAY_WIDTH.day));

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
  // Rows run by start date (the due date when there is no start), as the design lists them; ties keep the server's order.
  const scheduled = all.filter((t) => !isUnscheduled(t)).sort((a, b) => (spanOf(a) as Span).start - (spanOf(b) as Span).start);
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

  // Re-reads which days the header should draw from the chart's scroll position and width.
  function syncView() {
    const el = chartRef.current;
    if (!el) return;
    const next = viewFor(el.scrollLeft, el.clientWidth || VIEW_FALLBACK_PX, dayWidth);
    setView((prev) => (prev.from === next.from && prev.to === next.to ? prev : next));
  }

  const syncViewRef = useRef(syncView);
  syncViewRef.current = syncView;
  useEffect(() => {
    const onResize = () => syncViewRef.current();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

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
    if (!opened.current && todos.data) {
      opened.current = true;
      scrollToDay(focusDay(all, todayDay), false);
    }
    // After the opening scroll and after a zoom change, before paint, so the header is never drawn for the wrong days.
    syncView();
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
    // A move with no readable position must not poison the span: fromDay throws on a non-finite day during render.
    if (!Number.isFinite(delta)) return;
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
    <div className="plain tl">
      <div className="tl-head">
        <h1 className="h tl-title">Timeline</h1>
        <div className="tl-controls">
          <div role="group" aria-label="Scroll" className="tl-group">
            <Button
              type="button"
              size="icon-sm"
              variant="secondary"
              aria-label="Previous"
              title="Previous"
              onClick={() => scrollPage(-1)}
            >
              <Icon name="chevron_left" size={16} />
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => scrollToDay(todayDay, true)}>
              Today
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="secondary"
              aria-label="Next"
              title="Next"
              onClick={() => scrollPage(1)}
            >
              <Icon name="chevron_right" size={16} />
            </Button>
          </div>
          <div role="group" aria-label="Zoom" className="tl-group">
            {(["day", "week"] as const).map((z) => (
              <Button
                key={z}
                type="button"
                size="sm"
                variant={zoom === z ? "primary" : "secondary"}
                aria-pressed={zoom === z}
                onClick={() => setZoom(z)}
              >
                {z === "day" ? "Day" : "Week"}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="err">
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
          <div className="tl-body">
            <div className="tl-box">
              <div data-testid="timeline-names" className="tl-names">
                <div className="tl-names-head" />
                {scheduled.map((t) => (
                  <div key={t.id} className="tl-name-row">
                    <PriorityIcon todoId={t.id} title={t.title} priority={t.priority} />
                    <OpenTodoButton
                      todoId={t.id}
                      title={t.title}
                      className={`tl-ttl ${isDoneTodo(t) ? DONE_CLASS : ""}`}
                    />
                  </div>
                ))}
              </div>
              <div
                ref={chartRef}
                data-testid="timeline-chart"
                onScroll={(e) => {
                  savedScroll.current = e.currentTarget.scrollLeft;
                  syncView();
                }}
                className="tl-scroll"
              >
                <div className="tl-canvas" style={{ width: chartWidth }}>
                  <Header range={range} dayWidth={dayWidth} zoom={zoom} view={view} />
                  <div
                    data-testid="timeline-today"
                    role="presentation"
                    title={`Today, ${formatDate(today)}`}
                    className="tl-today"
                    style={{ left: (todayDay - range.start) * dayWidth + dayWidth / 2 - 1 }}
                  />
                  {scheduled.map((t) => {
                    const base = spanOf(t) as Span;
                    const span = drag?.id === t.id ? drag.next : base;
                    const done = isDoneTodo(t);
                    const overdue = !done && !!t.dueDate && t.dueDate < today;
                    const actualEnd = done && t.endDate ? toDay(t.endDate) : null;
                    const late = actualEnd !== null && !!t.dueDate && t.endDate! > t.dueDate;
                    return (
                      <div key={t.id} className="tl-row">
                        {overdue && todayDay > span.end && (
                          <div
                            data-testid="timeline-overdue-extension"
                            aria-hidden="true"
                            className="tl-over"
                            style={{
                              left: (span.end + 1 - range.start) * dayWidth,
                              width: (todayDay - span.end) * dayWidth,
                            }}
                          />
                        )}
                        <div
                          data-testid="timeline-bar"
                          {...panel.rowProps(t.id)}
                          title={`${formatDate(fromDay(span.start))} to ${formatDate(fromDay(span.end))}`}
                          className={barClass(overdue, done)}
                          style={{
                            left: (span.start - range.start) * dayWidth,
                            width: Math.max(dayWidth, (span.end - span.start + 1) * dayWidth),
                          }}
                        >
                          <div className="tl-bar-body">
                            <span
                              data-testid="timeline-bar-label"
                              className={`tl-bar-label ${done ? DONE_CLASS : ""}`}
                            >
                              {t.title}
                            </span>
                            <DueChip todo={t} />
                          </div>
                          {(["start", "end"] as const).map((handle) => (
                            <button
                              key={handle}
                              type="button"
                              data-testid={`timeline-handle-${handle}`}
                              data-hit-area=""
                              aria-label={`${handle === "start" ? "Start" : "End"} date of "${t.title}"`}
                              className={`tl-hit tl-hit-${handle}`}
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
                            className="tl-end"
                            style={{
                              left: (actualEnd - range.start) * dayWidth + dayWidth / 2 - 10,
                              background: late ? "var(--destructive)" : "var(--foreground)",
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <Agenda todos={scheduled} />

            <aside data-testid="timeline-unscheduled" aria-label="Unscheduled" className="tl-aside">
              <h2 className="h tl-aside-h">Unscheduled</h2>
              {unscheduled.length === 0 ? (
                <p className="tl-note">Every todo has a date.</p>
              ) : (
                <ul className="tl-list">
                  {unscheduled.map((t) => (
                    <li key={t.id} className="tl-item" {...panel.rowProps(t.id)}>
                      <OpenTodoButton
                        todoId={t.id}
                        title={t.title}
                        className={`tl-ttl ${t.done ? DONE_CLASS : ""}`}
                      />
                      <Field id={`unscheduled-start-${t.id}`} label="Start date">
                        <Input
                          sm
                          type="date"
                          aria-label={`Start date for "${t.title}"`}
                          onChange={(e) => setDate(t, "startDate", e.target.value)}
                        />
                      </Field>
                      <Field id={`unscheduled-due-${t.id}`} label={FIELD_LABELS.dueDate}>
                        <Input
                          sm
                          type="date"
                          aria-label={`Expected end for "${t.title}"`}
                          onChange={(e) => setDate(t, "dueDate", e.target.value)}
                        />
                      </Field>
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
