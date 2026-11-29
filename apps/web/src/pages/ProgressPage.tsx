import { useQuery } from "@tanstack/react-query";
import { AnnotateControl } from "@/components/Annotation";
import { LISTS_KEY } from "@/components/ListsPanel";
import { TodoPanel } from "@/components/TodoPanel";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Icon } from "@/components/ui/icon";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { Tag } from "@/components/ui/tag";
import { api, type DueTodo, type Stage } from "@/lib/api";
import { dayInZone, useDayTick } from "@/lib/due";
import { browserTimeZone, formatDate } from "@/lib/format";
import {
  COLUMN_UNITS,
  NO_LIST_NAME,
  OTHER_LIST_NAME,
  WINDOW_DAYS,
  byList,
  chartModel,
  dueThisWeek,
  dueWhen,
  kpis,
  openByPriority,
  pipeline,
  rangeLabel,
  recentlyCompleted,
  roundTenth,
  shortDay,
  type Kpis,
} from "@/lib/progress-stats";
import { useTodoPanel } from "@/lib/useTodoPanel";
import { cn } from "@/lib/utils";
import "./progress.css";

export const PROGRESS_TODOS_KEY = ["todos", "progress"] as const;

function deltaText(delta: number): string {
  if (delta > 0) return `${delta} more than the ${WINDOW_DAYS} days before`;
  if (delta < 0) return `${-delta} fewer than the ${WINDOW_DAYS} days before`;
  return `Same as the ${WINDOW_DAYS} days before`;
}

function Tiles({ k }: { k: Kpis }) {
  return (
    <div className="pg-kpis">
      <div className="pg-kpi" data-testid="progress-kpi-completed">
        <span className="pg-l">Completed</span>
        <b>{k.completed}</b>
        <span className={cn("pg-d", k.delta > 0 && "up", k.delta < 0 && "down")}>{deltaText(k.delta)}</span>
      </div>
      <div className="pg-kpi" data-testid="progress-kpi-throughput">
        <span className="pg-l">Throughput</span>
        <b>
          {k.perWeek}
          <small>{" / week"}</small>
        </b>
        <span className="pg-d">{k.perDay} per day on average</span>
      </div>
      <div className="pg-kpi" data-testid="progress-kpi-on-time">
        <span className="pg-l">On time</span>
        <b>
          {k.onTimePercent}
          <small>%</small>
        </b>
        <div className="pg-bar">
          <span style={{ width: `${k.onTimePercent}%` }} />
        </div>
        <span className="pg-d">
          {k.onTime} of {k.onTimeOf} finished by their due date
        </span>
      </div>
      <div className="pg-kpi" data-testid="progress-kpi-effort">
        <span className="pg-l">Effort burned</span>
        <b>
          <span data-testid="progress-tile-effort-done">{k.burned}</span>
          <small>
            {" / "}
            <span data-testid="progress-tile-effort-planned">{k.planned}</span>
            {" h"}
          </small>
        </b>
        <div className="pg-bar">
          <span style={{ width: `${k.burnedPercent}%` }} />
        </div>
        <span className="pg-d">{k.left} h left</span>
      </div>
    </div>
  );
}

function PerDayChart({ todos, today }: { todos: DueTodo[]; today: string }) {
  const chart = chartModel(todos, today);
  return (
    <section className="pg-box">
      <div className="pg-sh">
        <h2>Completed per day</h2>
      </div>
      <div
        className="pg-chart"
        data-testid="progress-chart"
        role="img"
        aria-label={`Todos completed per day over the last ${WINDOW_DAYS} days`}
      >
        <div className="pg-y">
          <span>{chart.max}</span>
          <span>{chart.mid}</span>
          <span>0</span>
        </div>
        <div className="pg-plot">
          <div className="pg-grid">
            <i />
            <i />
            <i />
          </div>
          <div className="pg-cols">
            {chart.bars.map((bar) => (
              <div
                key={bar.date}
                className={cn("pg-col", bar.isToday && "on")}
                title={`${formatDate(bar.date)}: ${bar.count} done, ${roundTenth(bar.hours)} h`}
              >
                <span className="pg-n">{bar.count > 0 ? bar.count : ""}</span>
                <div className="pg-b" style={{ height: bar.height }} />
              </div>
            ))}
          </div>
          <svg
            className="pg-line"
            viewBox={`0 0 ${WINDOW_DAYS * COLUMN_UNITS} 100`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d={chart.line}
              fill="none"
              stroke="var(--foreground)"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="4 4"
              opacity={0.55}
            />
          </svg>
        </div>
      </div>
      <div className="pg-x" aria-hidden="true">
        {chart.bars.map((bar) => (
          <span key={bar.date} className={bar.isToday ? "on" : undefined}>
            <b>{bar.dayOfMonth}</b>
            {bar.weekday}
          </span>
        ))}
      </div>
      <ul className="sr-only" aria-label="Completed per day">
        {chart.bars.map((bar) => (
          <li key={bar.date}>{`${bar.date}: ${bar.count}`}</li>
        ))}
      </ul>
    </section>
  );
}

interface BodyProps {
  todos: DueTodo[];
  today: string;
  /** Names of the user's lists in their order; null while they load or when they could not be loaded. */
  listNames: ReadonlyMap<string, string> | null;
  listsFailed: boolean;
  /** The user's stages; null while they load or when they could not be loaded. */
  stages: readonly Stage[] | null;
  stagesFailed: boolean;
  onOpen: (todo: DueTodo, from: HTMLElement) => void;
}

function Body({ todos, today, listNames, listsFailed, stages, stagesFailed, onOpen }: BodyProps) {
  const k = kpis(todos, today);
  const stageRows = pipeline(todos, stages ?? []);
  const lists = listNames ? byList(todos, listNames) : [];
  const priorities = openByPriority(todos);
  const upcoming = dueThisWeek(todos, today);
  const recent = recentlyCompleted(todos);

  // A list's name is only known once the lists have loaded; until then a row simply shows no list tag.
  const listTag = (todo: DueTodo): string | null => {
    if (!todo.listId) return NO_LIST_NAME;
    return listNames ? (listNames.get(todo.listId) ?? OTHER_LIST_NAME) : null;
  };

  return (
    <>
      <Tiles k={k} />
      <PerDayChart todos={todos} today={today} />
      <div className="pg-3">
        <section className="pg-box">
          <div className="pg-sh">
            <h2>Pipeline</h2>
          </div>
          {stagesFailed && <p className="pg-note">Stages with no todos could not be listed.</p>}
          {!stages && !stagesFailed && <Skeleton className="h-16 w-full" />}
          {(stages || stagesFailed) && (
            <>
              <div className="pg-seg" role="img" aria-label={stageRows.map((s) => `${s.name} ${s.count}`).join(", ")}>
                {stageRows
                  .filter((s) => s.count > 0)
                  .map((s) => (
                    <span key={s.id} style={{ width: `${s.percent}%`, background: s.tone }} />
                  ))}
              </div>
              <div className="pg-rows">
                {stageRows.map((s) => (
                  <div key={s.id} className="pg-row" data-testid={`progress-stage-${s.id}`}>
                    <i className="dot2" style={{ background: s.tone }} />
                    <span className="pg-name">{s.name}</span>
                    <span className="muted">{s.hours} h</span>
                    <b>{s.count}</b>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
        <section className="pg-box">
          <div className="pg-sh">
            <h2>By list</h2>
          </div>
          {listsFailed && <p className="pg-note">Your lists could not be loaded.</p>}
          {!listsFailed && !listNames && <Skeleton className="h-16 w-full" />}
          <div className="pg-rows">
            {lists.map((l) => (
              <div key={l.id ?? "none"} className="pg-lst" data-testid={`progress-list-${l.id ?? "none"}`}>
                <div className="pg-row">
                  <span className="pg-name">{l.name}</span>
                  <span className="muted">{l.left} h left</span>
                  <b>
                    {l.done}/{l.total}
                  </b>
                </div>
                <div className="pg-bar">
                  <span style={{ width: `${l.percent}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="pg-box">
          <div className="pg-sh">
            <h2>Open by priority</h2>
          </div>
          <div className="pg-rows">
            {priorities.map((p) => (
              <div key={p.priority} className="pg-row" data-testid={`progress-priority-${p.priority}`}>
                <span className={cn("pg-fl", `p-${p.priority}`)}>
                  <Icon name="flag" size={14} filled={p.priority !== "none"} />
                </span>
                <span className="pg-name">{p.label}</span>
                <span className="pg-mini">
                  <span className={`p-${p.priority}`} style={{ width: `${p.percent}%` }} />
                </span>
                <b>{p.count}</b>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="pg-2">
        <section className="pg-box">
          <div className="pg-sh">
            <h2>Due this week</h2>
          </div>
          {upcoming.length === 0 ? (
            <p className="pg-note">Nothing due in the next 7 days.</p>
          ) : (
            <ul data-testid="progress-upcoming" aria-label="Due this week" className="pg-list">
              {upcoming.map((row) => {
                const when = dueWhen(row);
                const priority = row.todo.priority ?? "none";
                const tag = listTag(row.todo);
                return (
                  <li key={row.todo.id}>
                    <button
                      type="button"
                      className="pg-item"
                      data-open-todo={row.todo.id}
                      aria-label={`Open details for "${row.todo.title}"`}
                      onClick={(e) => onOpen(row.todo, e.currentTarget)}
                    >
                      <span className={cn("pg-fl", `p-${priority}`)}>
                        <Icon name="flag" size={14} filled={priority !== "none"} />
                      </span>
                      <span className="pg-t">{row.todo.title}</span>
                      {tag && <Tag>{tag}</Tag>}
                      <span
                        className={cn("pg-when", when.tone === "overdue" && "w-over", when.tone === "today" && "w-today")}
                      >
                        {when.text}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="pg-box">
          <div className="pg-sh">
            <h2>Recently completed</h2>
          </div>
          {recent.length === 0 ? (
            <p className="pg-note">No completed todos yet.</p>
          ) : (
            <ul data-testid="progress-recent" aria-label="Recently completed" className="pg-list">
              {recent.map((row) => (
                <li key={row.todo.id} className="pg-line-item">
                  <button
                    type="button"
                    className="pg-item"
                    data-open-todo={row.todo.id}
                    aria-label={`Open details for "${row.todo.title}"`}
                    onClick={(e) => onOpen(row.todo, e.currentTarget)}
                  >
                    <span className="pg-ck">
                      <Icon name="check_circle" size={20} filled />
                    </span>
                    <span className="pg-t">{row.todo.title}</span>
                    <span className={cn("pg-st", row.lateDays > 0 ? "s-late" : "s-ok")}>
                      {row.lateDays > 0 ? `Late ${row.lateDays}d` : "On time"}
                    </span>
                    <span className="pg-when">{shortDay(row.end)}</span>
                  </button>
                  <AnnotateControl todoId={row.todo.id} todoTitle={row.todo.title} view="progress" />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

export default function ProgressPage() {
  const tick = useDayTick();
  const todos = useQuery({
    queryKey: PROGRESS_TODOS_KEY,
    queryFn: () => api.listTodos({}),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: 15_000,
  });
  const lists = useQuery({ queryKey: LISTS_KEY, queryFn: api.listLists });
  const stages = useQuery({ queryKey: ["stages"], queryFn: () => api.listStages() });
  const panel = useTodoPanel();

  // The figures are relative to today, so they recompute when the day turns over.
  void tick;
  const today = dayInZone(new Date(), browserTimeZone());
  const listNames = lists.data ? new Map(lists.data.map((l) => [l.id, l.name] as const)) : null;
  const loaded = todos.data !== undefined && todos.data.length > 0;

  return (
    <>
      <section className="plain pg">
        <div className="pg-head">
          <div>
            <h1 className="h pg-title">Progress</h1>
            <p className="pg-range">{rangeLabel(today)}</p>
          </div>
          {loaded && (
            <div className="pg-legend">
              <span>
                <i className="sw bar" />
                Completed
              </span>
              <span>
                <i className="sw ln" />
                7-day average
              </span>
            </div>
          )}
        </div>
        {todos.isPending && (
          <>
            <div className="pg-kpis">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-[98px] w-full" />
              ))}
            </div>
            <ListSkeleton rows={2} label="Loading progress" />
          </>
        )}
        {todos.isError && !todos.data && (
          <ErrorNotice
            message="Your progress could not be loaded. Check your connection and try again."
            retry={() => void todos.refetch()}
          />
        )}
        {todos.data && todos.data.length === 0 && (
          <div data-testid="progress-empty">
            <EmptyState
              title="No todos yet"
              body="Add a todo and your progress shows up here."
              action={{ label: "Add a todo", href: "/" }}
            />
          </div>
        )}
        {loaded && todos.data && (
          <Body
            todos={todos.data}
            today={today}
            listNames={listNames}
            listsFailed={lists.isError}
            stages={stages.data ?? null}
            stagesFailed={stages.isError && !stages.data}
            onOpen={(todo, from) => panel.open(todo.id, from)}
          />
        )}
      </section>
      <TodoPanel />
    </>
  );
}
