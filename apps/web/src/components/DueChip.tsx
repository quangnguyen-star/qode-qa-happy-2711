import type { DueTodo } from "@/lib/api";
import { dueState, useDayTick, type DueState } from "@/lib/due";

// The design's copy. lib/due.ts keeps its own labels for the drawer and the Today band, which read them directly.
function chipLabel(state: DueState): string {
  if (state.kind === "overdue") return `${state.days}d overdue`;
  if (state.kind === "doneLate") return `Done ${state.days}d late`;
  return state.label;
}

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
      className={plain ? "shrink-0" : `pill k-${state.kind}`}
    >
      {chipLabel(state)}
    </span>
  );
}
