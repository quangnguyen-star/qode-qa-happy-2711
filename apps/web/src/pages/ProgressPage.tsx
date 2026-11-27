import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";

export const STATS_KEY = ["todos", "stats"] as const;

const TILES = [
  { testId: "progress-tile-todo", label: "To do" },
  { testId: "progress-tile-in-progress", label: "In progress" },
  { testId: "progress-tile-done", label: "Done" },
  { testId: "progress-tile-overdue", label: "Overdue" },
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

  if (stats.isLoading) {
    return <p className="text-sm text-[var(--color-muted-foreground)]">Loading progress…</p>;
  }
  if (stats.isError || !stats.data) {
    return (
      <p role="alert" className="text-sm text-[var(--color-destructive)]">
        {stats.error?.message ?? "Could not load progress"}
      </p>
    );
  }

  const { counts, completionPercent, overdue, completedPerDay } = stats.data;
  const values = [counts.todo, counts.inProgress, counts.done, overdue];
  const percent = Math.max(0, Math.min(100, Math.round(completionPercent)));

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Progress</h1>
      {counts.total === 0 ? (
        <p data-testid="progress-empty" className="text-sm text-[var(--color-muted-foreground)]">
          No todos yet. Add a todo on the List page and your progress shows up here.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {TILES.map((tile, i) => (
              <div key={tile.testId} data-testid={tile.testId} className="rounded-md border p-3">
                <div className="text-xs text-[var(--color-muted-foreground)]">{tile.label}</div>
                <div className="text-2xl font-semibold">{values[i]}</div>
              </div>
            ))}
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
                  <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} fontSize={11} />
                  <YAxis allowDecimals={false} width={28} fontSize={11} />
                  <Tooltip />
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
        </>
      )}
    </section>
  );
}
