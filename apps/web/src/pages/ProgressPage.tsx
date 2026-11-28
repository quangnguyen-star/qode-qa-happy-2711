import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link } from "wouter";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { AnnotateControl } from "@/components/Annotation";
import { api, type DueTodo } from "@/lib/api";
import { isCancelledTodo, isDoneTodo } from "@/lib/stage";

export const STATS_KEY = ["todos", "stats"] as const;
export const PROGRESS_TODOS_KEY = ["todos", "progress"] as const;

const RECENT_COUNT = 5;

// Todos carry no completion timestamp, so the newest done todos stand in for the latest completed.
export function recentlyCompleted(todos: DueTodo[]): DueTodo[] {
  return todos
    .filter((t) => isDoneTodo(t) && !isCancelledTodo(t))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, RECENT_COUNT);
}

const formatHours = (h: number) => String(Math.round(h * 10) / 10);

const TILES = [
  { testId: "progress-tile-overdue", label: "Overdue" },
  { testId: "progress-tile-effort-planned", label: "Planned Effort (hours)" },
  { testId: "progress-tile-effort-done", label: "Effort (hours) done" },
  { testId: "progress-tile-late", label: "Finished late" },
] as const;

export default function ProgressPage() {
  const stats = useQuery({
    queryKey: STATS_KEY,
    queryFn: () => api.getTodoStats(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: 15_000,
  });

  const todos = useQuery({ queryKey: PROGRESS_TODOS_KEY, queryFn: () => api.listTodos() });
  const recent = recentlyCompleted(todos.data ?? []);

  if (stats.isLoading) {
    return (
      <section className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Progress</h1>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-4">
          {TILES.map((tile) => (
            <Skeleton key={tile.testId} className="h-16 w-full" />
          ))}
        </div>
        <ListSkeleton rows={2} label="Loading progress" />
      </section>
    );
  }
  if (stats.isError || !stats.data) {
    return (
      <section className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Progress</h1>
        <ErrorNotice
          message="Your progress could not be loaded. Check your connection and try again."
          retry={() => void stats.refetch()}
        />
      </section>
    );
  }

  const { counts, completionPercent, overdue, completedPerDay, effort, lateCount, byStage } = stats.data;
  const values = [
    overdue,
    formatHours(effort?.planned ?? 0),
    formatHours(effort?.done ?? 0),
    lateCount ?? 0,
  ];
  const percent = Math.max(0, Math.min(100, Math.round(completionPercent)));

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Progress</h1>
      {counts.total === 0 ? (
        <div data-testid="progress-empty">
          <EmptyState
            title="No todos yet"
            body="Add a todo and your progress shows up here."
            action={{ label: "Add a todo", href: "/" }}
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-4">
            {TILES.map((tile, i) => (
              <div key={tile.testId} data-testid={tile.testId} className="min-w-0 rounded-md border border-[var(--color-input)] p-3">
                <div className="text-xs text-[var(--color-muted-foreground)]">{tile.label}</div>
                <div className="text-2xl font-semibold">
                  {tile.testId === "progress-tile-overdue" ? (
                    <Link href="/?due=overdue" className="underline-offset-4 hover:underline">
                      {values[i]}
                    </Link>
                  ) : (
                    values[i]
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-medium">Todos per stage</h2>
            <ul aria-label="Todos per stage" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(byStage ?? []).map((st) => (
                <li
                  key={st.stageId}
                  data-testid={`progress-stage-${st.stageId}`}
                  className="min-w-0 rounded-md border border-[var(--color-input)] border-t-4 p-3"
                  style={{ borderTopColor: st.color }}
                >
                  <div className="text-xs text-[var(--color-muted-foreground)]">{st.name}</div>
                  <div className="text-2xl font-semibold">{st.count}</div>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-sm">
              <span>Completion</span>
              <span data-testid="progress-percent" className="font-medium">
                {percent}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Completion"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-2 overflow-hidden rounded bg-[var(--color-muted)]"
            >
              <div className="h-full bg-[var(--color-primary)]" style={{ width: `${percent}%` }} />
            </div>
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-medium">Completed per day, last 14 days</h2>
            <div
              data-testid="progress-chart"
              role="img"
              aria-label="Todos completed per day, last 14 days"
              className="h-56"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={completedPerDay}>
                  <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} fontSize={11} tick={{ fill: "var(--color-muted-foreground)" }} stroke="var(--color-input)" />
                  <YAxis allowDecimals={false} domain={[0, (max: number) => Math.max(1, max)]} width={28} fontSize={11} tick={{ fill: "var(--color-muted-foreground)" }} stroke="var(--color-input)" />
                  <Tooltip
                    contentStyle={{
                      background: "var(--color-card)",
                      color: "var(--color-card-foreground)",
                      border: "1px solid var(--color-input)",
                    }}
                  />
                  <Bar dataKey="count" name="Completed" fill="var(--color-primary)" isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <ul className="sr-only" aria-label="Completed per day">
              {completedPerDay.map((d) => (
                <li key={d.date}>
                  {`${d.date}: ${d.count}`}
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-medium">Recently completed</h2>
            {recent.length === 0 ? (
              <p className="text-sm text-[var(--color-muted-foreground)]">No completed todos yet.</p>
            ) : (
              <ul data-testid="progress-recent" aria-label="Recently completed" className="space-y-2">
                {recent.map((t) => (
                  <li
                    key={t.id}
                    aria-label={`Recently completed: ${t.title}`}
                    className="flex flex-wrap items-center gap-3 text-sm"
                  >
                    <span className="flex-1">{t.title}</span>
                    <AnnotateControl todoId={t.id} todoTitle={t.title} view="progress" />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
