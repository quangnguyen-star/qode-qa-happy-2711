import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type DueTodo } from "@/lib/api";
import { browserTimeZone, formatDate } from "@/lib/format";
import { isDoneTodo } from "@/lib/stage";

export type DueKind = "overdue" | "today" | "soon" | "upcoming" | "doneLate" | "none";
export interface DueState {
  kind: DueKind;
  days: number;
  label: string;
}

const SOON_DAYS = 3;
const DAY_MS = 86_400_000;

type DueInput = Pick<DueTodo, "dueDate" | "endDate" | "done" | "stage">;

// Calendar date (YYYY-MM-DD) of an instant in the given zone; an unknown zone falls back to local time.
export function dayInZone(now: Date, tz?: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return dayInZone(now, undefined);
  }
}

function dayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function dueState(todo: DueInput, now: Date = new Date(), tz: string | undefined = browserTimeZone()): DueState {
  const none: DueState = { kind: "none", days: 0, label: "" };
  const due = todo.dueDate;
  if (!due || !/^\d{4}-\d{2}-\d{2}/.test(due)) return none;
  const dueDay = due.slice(0, 10);

  if (isDoneTodo(todo as DueTodo)) {
    const end = todo.endDate?.slice(0, 10);
    if (!end || end <= dueDay) return none;
    const days = dayNumber(end) - dayNumber(dueDay);
    return { kind: "doneLate", days, label: `Done late · ${days}d` };
  }

  const diff = dayNumber(dueDay) - dayNumber(dayInZone(now, tz));
  if (diff < 0) return { kind: "overdue", days: -diff, label: `Overdue · ${-diff}d` };
  if (diff === 0) return { kind: "today", days: 0, label: "Due today" };
  if (diff <= SOON_DAYS) return { kind: "soon", days: diff, label: `Due in ${diff}d` };
  return { kind: "upcoming", days: diff, label: `Due ${formatDate(dueDay)}` };
}

function msUntilLocalMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime() + 1000;
}

// A counter that changes at local midnight and on window focus so date-derived values recompute.
export function useDayTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    let timer = setTimeout(function fire() {
      bump();
      timer = setTimeout(fire, msUntilLocalMidnight(new Date()));
    }, msUntilLocalMidnight(new Date()));
    window.addEventListener("focus", bump);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", bump);
    };
  }, []);
  return tick;
}

export const OVERDUE_COUNT_KEY = ["todos", "overdue-count"] as const;

export function useOverdueCount(): number {
  const tick = useDayTick();
  const todos = useQuery({ queryKey: OVERDUE_COUNT_KEY, queryFn: () => api.listTodos({}) });
  void tick;
  const now = new Date();
  return (todos.data ?? []).filter((t) => dueState(t, now).kind === "overdue").length;
}
