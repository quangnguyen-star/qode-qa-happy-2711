import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { DueTodo } from "@/lib/api";
import { dueState } from "@/lib/due";
import { isDoneTodo } from "@/lib/stage";

export const MOBILE_QUERY = "(max-width: 899px)";

export function isMobile(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(MOBILE_QUERY).matches;
}

export interface TodayStats {
  overdue: number;
  dueToday: number;
  effortLeft: number;
  done: number;
  total: number;
}

export function todayStats(todos: DueTodo[], now: Date = new Date()): TodayStats {
  const stats: TodayStats = { overdue: 0, dueToday: 0, effortLeft: 0, done: 0, total: 0 };
  for (const t of todos) {
    const kind = dueState(t, now).kind;
    if (kind === "overdue") stats.overdue++;
    if (kind === "today") stats.dueToday++;
    stats.total++;
    if (isDoneTodo(t)) stats.done++;
    else stats.effortLeft += t.effortHours ?? 0;
  }
  return stats;
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function Calendar({ todos, now }: { todos: DueTodo[]; now: Date }) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const today = now.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  const dots = new Map<number, boolean>();
  for (const t of todos) {
    if (!t.dueDate || isDoneTodo(t)) continue;
    const [y, m, d] = t.dueDate.slice(0, 10).split("-").map(Number);
    if (y !== year || m - 1 !== month) continue;
    const overdue = dueState(t, now).kind === "overdue";
    dots.set(d, (dots.get(d) ?? false) || overdue);
  }
  return (
    <div className="today-cal" role="group" aria-label="Calendar" data-testid="today-calendar">
      <div className="today-cal-title">{first.toLocaleString(undefined, { month: "long", year: "numeric" })}</div>
      {WEEKDAYS.map((w) => (
        <span key={w} aria-hidden="true" className="text-[var(--color-muted-foreground)]">
          {w}
        </span>
      ))}
      {Array.from({ length: lead }, (_, i) => (
        <span key={`pad-${i}`} />
      ))}
      {Array.from({ length: days }, (_, i) => {
        const d = i + 1;
        const has = dots.has(d);
        const overdue = dots.get(d) === true;
        return (
          <span
            key={d}
            className="today-day"
            aria-current={d === today ? "date" : undefined}
            data-testid={`cal-day-${year}-${pad(month + 1)}-${pad(d)}`}
            aria-label={has ? `${d}, ${overdue ? "overdue" : "has tasks due"}` : undefined}
          >
            {d}
            {has && (
              <span className="today-dots" aria-hidden="true">
                <span className="today-dot" data-overdue={overdue} data-testid={overdue ? "due-dot-overdue" : "due-dot"} />
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  const r = 28;
  const c = 2 * Math.PI * r;
  return (
    <svg className="today-ring" width="72" height="72" viewBox="0 0 72 72" role="img" aria-label={`${pct}% done`} data-testid="progress-ring">
      <circle cx="36" cy="36" r={r} fill="none" stroke="var(--muted)" strokeWidth="7" />
      <circle
        cx="36"
        cy="36"
        r={r}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct / 100)}
        transform="rotate(-90 36 36)"
      />
      <text x="36" y="41" textAnchor="middle" fontSize="14" fill="currentColor">
        {pct}%
      </text>
    </svg>
  );
}

export function TodayDashboard({ todos }: { todos: DueTodo[]; pageTitle?: string }) {
  const [collapsed, setCollapsed] = useState(isMobile);
  const now = new Date();
  const stats = todayStats(todos, now);
  return (
    <section className="today" aria-label="Today" data-testid="today-dashboard">
      <div className="today-head">
        <h2 className="text-sm font-semibold">Today</h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          data-testid="today-collapse"
          aria-expanded={!collapsed}
          aria-controls="today-body"
          onClick={() => setCollapsed((c) => !c)}
        >
          {collapsed ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
          {collapsed ? "Expand" : "Collapse"}
        </Button>
      </div>
      {!collapsed && (
        <div id="today-body" className="today-body">
          <Calendar todos={todos} now={now} />
          <Ring done={stats.done} total={stats.total} />
          <dl className="today-stats">
            <div>
              <dt style={{ color: "var(--due-over, var(--muted-foreground))" }}>Overdue</dt>
              <dd data-testid="stat-overdue">{stats.overdue}</dd>
            </div>
            <div>
              <dt style={{ color: "var(--due-today, var(--muted-foreground))" }}>Due today</dt>
              <dd data-testid="stat-today">{stats.dueToday}</dd>
            </div>
            <div>
              <dt>Effort left</dt>
              <dd data-testid="stat-effort">{stats.effortLeft}h</dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  );
}
