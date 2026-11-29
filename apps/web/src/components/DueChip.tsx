import type { DueTodo } from "@/lib/api";
import { dueState, useDayTick, type DueKind } from "@/lib/due";

const KIND_CLASS: Record<DueKind, string> = {
  overdue: "border-[var(--due-over,var(--color-destructive))] text-[var(--due-over,var(--color-destructive))]",
  today: "border-[var(--due-today,var(--color-primary))] text-[var(--due-today,inherit)] font-medium",
  soon: "border-[var(--color-input)] text-[var(--due-soon,inherit)]",
  upcoming: "border-[var(--color-input)] text-[var(--color-muted-foreground)]",
  doneLate: "border-[var(--color-input)] text-[var(--color-muted-foreground)]",
  none: "",
};

// The one due indicator for List, Board, Timeline and the drawer. Renders nothing without an Expected end.
// `plain` drops the pill for the List page's sub-line, where pages/launcher.css colours the text by data-due-kind.
export function DueChip({
  todo,
  plain = false,
}: {
  todo: Pick<DueTodo, "dueDate" | "endDate" | "done" | "stage">;
  plain?: boolean;
}) {
  useDayTick();
  const state = dueState(todo);
  if (state.kind === "none") return null;
  return (
    <span
      data-testid="due-chip"
      data-due-kind={state.kind}
      className={plain ? "shrink-0" : `inline-flex shrink-0 items-center rounded-full border px-2 text-xs ${KIND_CLASS[state.kind]}`}
    >
      {state.label}
    </span>
  );
}
