import { useEffect, useState, type CSSProperties, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { DueTodo } from "@/lib/api";
import { dueState } from "@/lib/due";
import { isCancelledTodo, isDoneTodo } from "@/lib/stage";
import { bandView, dueDots, isoDay, releaseBandPin, stageSegments, toggleBand, type BandGroup, type BandPrefs, type BandState, type StageSegment } from "@/lib/today";
import "./band.css";

export const BAND_KEY = "shell:band:v1";

export interface TodayStats {
  overdue: number;
  dueToday: number;
  effortLeft: number;
  planned: number;
  done: number;
  total: number;
  pct: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Overdue and due-today follow dueState like the rail badge; a cancelled todo is no work left and not part of the total. */
export function todayStats(todos: DueTodo[], now: Date = new Date()): TodayStats {
  const stats: TodayStats = { overdue: 0, dueToday: 0, effortLeft: 0, planned: 0, done: 0, total: 0, pct: 0 };
  for (const t of todos) {
    const kind = dueState(t, now).kind;
    if (kind === "overdue") stats.overdue++;
    if (kind === "today") stats.dueToday++;
    if (isCancelledTodo(t)) continue;
    stats.total++;
    const effort = t.effortHours ?? 0;
    stats.planned += effort;
    if (isDoneTodo(t)) stats.done++;
    else stats.effortLeft += effort;
  }
  stats.effortLeft = round1(stats.effortLeft);
  stats.planned = round1(stats.planned);
  stats.pct = stats.total === 0 ? 0 : Math.round((stats.done / stats.total) * 100);
  return stats;
}

const CLOCK_TICK_MS = 30_000;
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const pad = (n: number) => String(n).padStart(2, "0");

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Reads only the two groups this version owns, and only real booleans. */
function loadBandPrefs(): BandPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(BAND_KEY) ?? "{}");
    const prefs: BandPrefs = {};
    if (typeof raw.todos === "boolean") prefs.todos = raw.todos;
    if (typeof raw.other === "boolean") prefs.other = raw.other;
    return prefs;
  } catch {
    return {};
  }
}

function saveBandPrefs(prefs: BandPrefs) {
  try {
    localStorage.setItem(BAND_KEY, JSON.stringify(prefs));
  } catch {
    /* the choice stays in memory only */
  }
}

/** Open or collapsed for this page group; the rules themselves are bandView / toggleBand in lib/today. */
function useBand(group: BandGroup, scrolled: boolean) {
  const [state, setState] = useState<BandState>(() => ({ prefs: loadBandPrefs(), pinned: false }));
  useEffect(() => {
    setState((s) => releaseBandPin(s, scrolled));
  }, [scrolled]);
  const toggle = () => {
    const next = toggleBand(state, group, scrolled);
    setState(next);
    if (next.prefs !== state.prefs) saveBandPrefs(next.prefs);
  };
  return { open: bandView(state, group, scrolled).open, toggle };
}

function Clock({ now }: { now: Date }) {
  const hh = pad(now.getHours());
  const mm = pad(now.getMinutes());
  const weekdayLong = now.toLocaleDateString([], { weekday: "long" });
  const monthLong = now.toLocaleDateString([], { month: "long" });
  const weekday = now.toLocaleDateString([], { weekday: "short" });
  const month = now.toLocaleDateString([], { month: "short" });
  return (
    <span className="dbox band-clock" role="img" aria-label={`${hh}:${mm}, ${weekdayLong} ${now.getDate()} ${monthLong}`}>
      <span className="band-time">
        {hh}
        <span className="band-colon">:</span>
        {mm}
      </span>
      <span className="band-date">
        {weekday}, {now.getDate()} {month}
      </span>
    </span>
  );
}

function Calendar({ todos, now }: { todos: DueTodo[]; now: Date }) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const dots = dueDots(todos, now);
  return (
    <div className="dbox">
      <div className="band-cal" role="group" aria-label="Calendar" data-testid="today-calendar">
        <div className="band-cal-title">{now.toLocaleDateString([], { month: "long", year: "numeric" })}</div>
        {WEEKDAYS.map((w) => (
          <span key={w} className="band-cal-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`pad-${i}`} className="band-day" />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1;
          const overdue = dots.get(d);
          return (
            <span
              key={d}
              className="band-day"
              aria-current={d === now.getDate() ? "date" : undefined}
              data-testid={`cal-day-${isoDay(new Date(year, month, d))}`}
              aria-label={overdue === undefined ? undefined : `${d}, ${overdue ? "overdue" : "has tasks due"}`}
            >
              {d}
              {overdue !== undefined && (
                <span className="band-dot" data-overdue={overdue} data-testid={overdue ? "due-dot-overdue" : "due-dot"} aria-hidden="true" />
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

const RING_C = 2 * Math.PI * 50;

function Ring({ stats }: { stats: TodayStats }) {
  const { pct, done, total } = stats;
  return (
    <div className="band-ring">
      <svg width="120" height="120" viewBox="0 0 120 120" role="img" aria-label={`${pct}% done, ${done} of ${total} todos`} data-testid="progress-ring">
        <circle cx="60" cy="60" r="50" fill="none" stroke="var(--muted)" strokeWidth="10" />
        {pct > 0 && (
          <circle
            cx="60"
            cy="60"
            r="50"
            fill="none"
            stroke="var(--primary)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={RING_C.toFixed(2)}
            strokeDashoffset={(RING_C * (1 - pct / 100)).toFixed(2)}
            transform="rotate(-90 60 60)"
          />
        )}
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

const toneOf = (s: StageSegment) => ({ "--tone": s.tone }) as CSSProperties;

function StageBar({ segments }: { segments: StageSegment[] }) {
  const label = segments.length === 0 ? "No todos yet" : segments.map((s) => `${s.name} ${s.count}`).join(", ");
  return (
    <div>
      <div className="band-stagebar" role="img" aria-label={label} data-testid="stage-bar">
        {segments.map((s) => (
          <span key={s.id} style={{ ...toneOf(s), width: `${s.percent}%` }} data-testid={`stage-seg-${s.id}`} />
        ))}
      </div>
      <div className="band-legend">
        {segments.map((s) => (
          <span key={s.id} className="band-legend-i">
            <span className="band-swatch" style={toneOf(s)} />
            {s.name} {s.count}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface TodayDashboardProps {
  todos: DueTodo[];
  /** The page group the shell is showing; each group remembers its own open state. */
  group?: BandGroup;
  /** The page is scrolled away from its top: an open band folds up until the page is back at the top. */
  scrolled?: boolean;
  /** The page has scrolled under the sticky band (past 4px): the band turns translucent over it. */
  under?: boolean;
  /** The band's element, for the shell to measure how much height folding gives back to the page. */
  bandRef?: Ref<HTMLElement>;
}

export function TodayDashboard({ todos, group = "todos", scrolled = false, under = false, bandRef }: TodayDashboardProps) {
  const now = useNow();
  const { open, toggle } = useBand(group, scrolled);
  const stats = todayStats(todos, now);

  return (
    <div className={under ? "band-frame under" : "band-frame"}>
      <section ref={bandRef} className={under ? "band under" : "band"} aria-label="Today" data-testid="today-dashboard">
        <div className="band-head" data-open={open}>
          <div className="band-title">
            <h2 className="h band-h">Today</h2>
            <Clock now={now} />
          </div>
          <Button variant="ghost" size="sm" data-testid="today-collapse" aria-expanded={open} aria-controls={open ? "today-body" : undefined} onClick={toggle}>
            <Icon name={open ? "keyboard_arrow_up" : "keyboard_arrow_down"} size={16} />
            {open ? "Collapse" : "Expand"}
          </Button>
        </div>
        {open && (
          <div id="today-body" className="band-body">
            <Calendar todos={todos} now={now} />
            <div className="dbox band-stats">
              <Ring stats={stats} />
              <div className="band-figures">
                <div className="band-tiles">
                  <div className="band-tile">
                    <div className="band-tile-l" data-tone="over">
                      Overdue
                    </div>
                    <div className="band-tile-v" data-testid="stat-overdue">
                      {stats.overdue}
                    </div>
                  </div>
                  <div className="band-tile">
                    <div className="band-tile-l" data-tone="today">
                      Due today
                    </div>
                    <div className="band-tile-v" data-testid="stat-today">
                      {stats.dueToday}
                    </div>
                  </div>
                  <div className="band-tile" title="Sum of Planned effort (h) on todos that are not done">
                    <div className="band-tile-l">Effort left</div>
                    <div className="band-tile-v">
                      <span data-testid="stat-effort">
                        {stats.effortLeft}
                        <span className="band-unit">h</span>
                      </span>
                    </div>
                    <div className="band-tile-s">of {stats.planned} h planned</div>
                  </div>
                </div>
                <StageBar segments={stageSegments(todos)} />
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
