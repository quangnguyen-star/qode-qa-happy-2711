import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import type { DueTodo } from "@/lib/api";
import { dueState } from "@/lib/due";
import { isCancelledTodo, isDoneTodo } from "@/lib/stage";
import { focusOrder, isOpenTodo, meterCounts, scopeTodos, weekRange, type BandScope, type MeterCounts, type MeterKey } from "@/lib/today";
import { useTodoPanel } from "@/lib/useTodoPanel";
import { useShellList } from "./ShellContext";
import "./band.css";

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

/** Overdue and due-today follow dueState like the rail badge; a cancelled todo is no work left and not part of the total. */
export function todayStats(todos: DueTodo[], now: Date = new Date()): TodayStats {
  const stats: TodayStats = { overdue: 0, dueToday: 0, effortLeft: 0, done: 0, total: 0 };
  for (const t of todos) {
    const kind = dueState(t, now).kind;
    if (kind === "overdue") stats.overdue++;
    if (kind === "today") stats.dueToday++;
    if (isCancelledTodo(t)) continue;
    stats.total++;
    if (isDoneTodo(t)) stats.done++;
    else stats.effortLeft += t.effortHours ?? 0;
  }
  return stats;
}

const CLOCK_TICK_MS = 30_000;
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const METERS: { key: MeterKey; label: string }[] = [
  { key: "todo", label: "To do" },
  { key: "doing", label: "Doing" },
  { key: "done", label: "Done" },
];
const TABS: { key: BandScope; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "Week" },
];

const pad = (n: number) => String(n).padStart(2, "0");

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

const Icon = ({ size, stroke = 2.2, children }: { size: number; stroke?: number; children: ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

function Calendar({ todos, now, week }: { todos: DueTodo[]; now: Date; week: boolean }) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const today = now.getDate();
  const range = weekRange(now);
  const monthStart = `${year}-${pad(month + 1)}-01`;
  const dots = new Map<number, boolean>();
  for (const t of todos) {
    if (!t.dueDate || !isOpenTodo(t)) continue;
    const [y, m, d] = t.dueDate.slice(0, 10).split("-").map(Number);
    if (y !== year || m - 1 !== month) continue;
    const overdue = dueState(t, now).kind === "overdue";
    dots.set(d, (dots.get(d) ?? false) || overdue);
  }
  return (
    <div
      className="band-card band-cal"
      role="group"
      aria-label={`Calendar, ${first.toLocaleString(undefined, { month: "long", year: "numeric" })}`}
      data-testid="today-calendar"
    >
      <div className="band-cal-grid band-cal-head" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="band-cal-grid">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`pad-${i}`} className="band-day" data-week={week && range.start < monthStart ? "true" : undefined} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1;
          const day = `${year}-${pad(month + 1)}-${pad(d)}`;
          const has = dots.has(d);
          const overdue = dots.get(d) === true;
          return (
            <span
              key={d}
              className="band-day"
              aria-current={d === today ? "date" : undefined}
              data-week={week && day >= range.start && day <= range.end ? "true" : undefined}
              data-testid={`cal-day-${day}`}
              aria-label={has ? `${d}, ${overdue ? "overdue" : "has tasks due"}` : undefined}
            >
              {d}
              {has && <span className="band-dot" data-overdue={overdue} data-testid={overdue ? "due-dot-overdue" : "due-dot"} aria-hidden="true" />}
            </span>
          );
        })}
      </div>
    </div>
  );
}

const RING_R = 44;
const RING_C = 2 * Math.PI * RING_R;

function Ring({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div className="band-ring">
      <svg width="104" height="104" viewBox="0 0 104 104" role="img" aria-label={`${pct}% done`} data-testid="progress-ring">
        <circle cx="52" cy="52" r={RING_R} fill="none" stroke="var(--line)" strokeWidth="6" />
        <circle
          cx="52"
          cy="52"
          r={RING_R}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${((RING_C * pct) / 100).toFixed(1)} ${RING_C.toFixed(1)}`}
          transform="rotate(-90 52 52)"
        />
      </svg>
      <div className="band-ring-text" aria-hidden="true">
        <span className="band-ring-pct">{pct}%</span>
        <span className="band-ring-sub">
          {done} of {total} done
        </span>
      </div>
    </div>
  );
}

function Meters({ counts }: { counts: MeterCounts }) {
  return (
    <div className="band-card band-meters" data-testid="today-meters">
      {METERS.map(({ key, label }) => {
        const n = counts[key];
        const height = counts.total === 0 ? 0 : Math.round((n / counts.total) * 100);
        return (
          <div key={key} className="band-meter-col">
            <div className="band-meter" role="img" aria-label={`${label} ${n}`} data-testid={`meter-${key}`}>
              <b style={{ height: `${height}%` }} />
            </div>
            <span className="band-meter-n">{n}</span>
            <span className="band-meter-label">{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function TodayDashboard({ todos, pageTitle }: { todos: DueTodo[]; pageTitle: string }) {
  const [collapsed, setCollapsed] = useState(isMobile);
  const [scope, setScope] = useState<BandScope>("today");
  const [focusId, setFocusId] = useState<string | null>(null);
  const now = useNow();
  const { selected } = useShellList();
  const panel = useTodoPanel();

  const scoped = scopeTodos(todos, scope, now);
  const stats = todayStats(scoped, now);
  const counts = meterCounts(scoped);
  const order = focusOrder(scoped, now);
  const next = order[0] ?? null;
  const focusIndex = Math.max(0, order.findIndex((t) => t.id === focusId));
  const focus = order[focusIndex] ?? null;
  const step = (by: number) => setFocusId(order[(focusIndex + by + order.length) % order.length].id);

  const dueLabel = (t: DueTodo) => dueState(t, now).label;
  const weekday = now.toLocaleDateString([], { weekday: "short" });
  const summaryTitle = [pageTitle, selected?.name ?? "All lists"].filter(Boolean).join(" · ");

  const pickScope = (key: BandScope) => {
    setScope(key);
    setCollapsed(false);
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const at = TABS.findIndex((t) => t.key === scope);
    const to = TABS[(at + by + TABS.length) % TABS.length].key;
    pickScope(to);
    document.getElementById(`band-tab-${to}`)?.focus();
  };

  return (
    <section className="band" aria-label="Today" data-testid="today-dashboard">
      <div className="band-tabs" role="tablist" aria-label="Band range">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`band-tab-${key}`}
            className="band-tab"
            aria-selected={scope === key}
            aria-controls={collapsed ? undefined : "today-body"}
            tabIndex={scope === key ? 0 : -1}
            onClick={() => pickScope(key)}
            onKeyDown={onTabKey}
          >
            {key === "today" ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="3" y="3" width="8" height="8" rx="2" />
                <rect x="13" y="3" width="8" height="8" rx="2" />
                <rect x="3" y="13" width="8" height="8" rx="2" />
                <rect x="13" y="13" width="8" height="8" rx="2" />
              </svg>
            ) : (
              <Icon size={16}>
                <rect x="4" y="5" width="16" height="15" rx="3" />
                <path d="M4 10h16" />
              </Icon>
            )}
            {label}
          </button>
        ))}
        <button
          type="button"
          className="band-tab"
          data-testid="today-collapse"
          aria-expanded={!collapsed}
          aria-controls="today-body"
          onClick={() => setCollapsed((c) => !c)}
        >
          <Icon size={16}>
            <path d="M5 20V12M12 20V5M19 20v-6" />
          </Icon>
          {collapsed ? "Expand" : "Collapse"}
        </button>
      </div>
      {!collapsed && (
        <div id="today-body" className="band-grid" role="tabpanel" aria-labelledby={`band-tab-${scope}`}>
          <div className="band-card band-next" data-testid="band-next">
            <span className="band-next-icon">
              <Icon size={38} stroke={1.8}>
                <circle cx="12" cy="13" r="8" />
                <path d="M12 9v4l2.5 2M9 2h6" />
              </Icon>
            </span>
            {next ? (
              <button
                type="button"
                className="band-pick"
                aria-label={`Open ${next.title}`}
                aria-describedby="band-next-label"
                onClick={(e) => panel.open(next.id, e.currentTarget)}
              >
                <span id="band-next-label" className="band-big">
                  {dueLabel(next)}
                </span>
                <span className="band-sub">{next.title}</span>
              </button>
            ) : (
              <div className="band-pick">
                <span className="band-big">Nothing due</span>
                <span className="band-sub">Add a due date to see it here</span>
              </div>
            )}
          </div>

          <div className="band-card band-summary" data-testid="band-summary">
            <span className="band-tile">
              <Icon size={22} stroke={2}>
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
              </Icon>
            </span>
            <div className="band-lines">
              <span data-testid="band-summary-title">
                <span className="band-glyph band-glyph-accent" aria-hidden="true">
                  ◆
                </span>{" "}
                {summaryTitle}
              </span>
              <span>
                <span className="band-glyph band-over" aria-hidden="true">
                  ●
                </span>{" "}
                <span data-testid="stat-overdue">{stats.overdue}</span> overdue ·{" "}
                <span className="band-today">
                  <span data-testid="stat-today">{stats.dueToday}</span> due today
                </span>
              </span>
              <span>
                <span className="band-glyph band-glyph-accent" aria-hidden="true">
                  ◷
                </span>{" "}
                <span data-testid="stat-effort">{stats.effortLeft}h</span> effort left
              </span>
            </div>
          </div>

          <div className="band-card band-focus" data-testid="band-focus">
            <Ring done={stats.done} total={stats.total} />
            <span className="band-focus-title">{focus ? focus.title : "Nothing to focus on"}</span>
            <span className="band-focus-sub">
              {focus ? (
                <>
                  Focus · <span data-due={dueState(focus, now).kind}>{dueLabel(focus)}</span>
                </>
              ) : (
                "Add a due date to see it here"
              )}
            </span>
            <div className="band-ctls">
              <button type="button" className="band-ctl" aria-label="Previous todo" disabled={order.length < 2} onClick={() => step(-1)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M6 5h2v14H6zM20 5v14L9 12z" />
                </svg>
              </button>
              <button
                type="button"
                className="band-ctl band-ctl-main"
                aria-label="Open focus todo"
                disabled={!focus}
                onClick={(e) => focus && panel.open(focus.id, e.currentTarget)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </button>
              <button type="button" className="band-ctl" aria-label="Following todo" disabled={order.length < 2} onClick={() => step(1)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M16 5h2v14h-2zM4 5v14l11-7z" />
                </svg>
              </button>
            </div>
          </div>

          <div className="band-bottom">
            <div className="band-card band-stamp" role="img" aria-label={`${weekday}, ${now.getDate()}, ${pad(now.getHours())}:${pad(now.getMinutes())}`}>
              <span className="band-stamp-time">{pad(now.getHours())}</span>
              <span className="band-stamp-dots">•••</span>
              <span className="band-stamp-time">{pad(now.getMinutes())}</span>
              <span className="band-stamp-date">
                {weekday}, {now.getDate()}
              </span>
            </div>
            <div className="band-pair">
              <Calendar todos={todos} now={now} week={scope === "week"} />
              <Meters counts={counts} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
