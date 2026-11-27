import type { DueTodo } from "./api";

export const stageIdOf = (t: DueTodo): string | null => t.stageId ?? t.stage?.id ?? null;

// Done and Cancelled styling follows the stage category, never its name.
export const isDoneTodo = (t: DueTodo): boolean => (t.stage ? t.stage.category === "done" : t.done);

export const isCancelledTodo = (t: DueTodo): boolean => t.stage?.category === "cancelled";
