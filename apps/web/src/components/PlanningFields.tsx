import { useEffect, useId, useState } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { DueTodo, PlanningPatch } from "@/lib/api";

export const EFFORT_ERROR = "Effort must be between 0 and 999 hours";
export const END_BEFORE_START_ERROR = "Expected end must not be before start date";

// Blank text means no effort; text that is not a valid effort gives undefined.
export function parseEffort(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d+(\.\d)?$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return n >= 0 && n <= 999 ? n : undefined;
}

type Save = (patch: PlanningPatch) => Promise<unknown> | void;

function useSave(onSave: Save) {
  const [error, setError] = useState<string | null>(null);
  async function run(patch: PlanningPatch) {
    setError(null);
    try {
      await onSave(patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }
  return { error, setError, run };
}

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="w-full text-sm text-[var(--color-destructive)]">
      {error}
    </p>
  );
}

function EffortInput({
  todo,
  setError,
  run,
  testId,
  sfx,
  id,
  "aria-describedby": describedBy,
}: {
  todo: Pick<DueTodo, "title" | "effortHours">;
  setError: (e: string | null) => void;
  run: (patch: PlanningPatch) => Promise<void>;
  testId: string;
  sfx: string;
  id?: string;
  "aria-describedby"?: string;
}) {
  const current = todo.effortHours ?? null;
  const [draft, setDraft] = useState(current === null ? "" : String(current));
  useEffect(() => setDraft(current === null ? "" : String(current)), [current]);

  function commit() {
    const parsed = parseEffort(draft);
    if (parsed === undefined) {
      setError(EFFORT_ERROR);
      return;
    }
    if (parsed === current) {
      setError(null);
      return;
    }
    void run({ effortHours: parsed });
  }

  return (
    <Input
      type="number"
      id={id}
      aria-describedby={describedBy}
      min={0}
      max={999}
      step={0.1}
      data-testid={testId}
      placeholder="Effort (hours)"
      aria-label={`Effort (hours) for "${todo.title}"${sfx}`}
      className="h-8 w-24 pointer-coarse:h-11"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
      }}
    />
  );
}

// Effort-only editor, for views that already have their own date controls.
export function EffortField({
  todo,
  onSave,
  testId = "todo-effort",
}: {
  todo: Pick<DueTodo, "title" | "effortHours">;
  onSave: Save;
  testId?: string;
}) {
  const { error, setError, run } = useSave(onSave);
  const fieldId = useId();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Field id={`effort-${fieldId}`} label="Effort (hours)">
        <EffortInput todo={todo} setError={setError} run={run} testId={testId} sfx="" />
      </Field>
      <ErrorLine error={error} />
    </span>
  );
}

// Start, expected end (dueDate) and effort for one todo.
export function PlanningFields({
  todo,
  onSave,
  scope,
}: {
  todo: DueTodo;
  onSave: Save;
  scope?: string;
}) {
  const sfx = scope ? ` in ${scope}` : "";
  const tid = scope ? `-${scope}` : "";
  const { error, setError, run } = useSave(onSave);

  function setDate(key: "startDate" | "dueDate", value: string) {
    const start = key === "startDate" ? value : todo.startDate;
    const end = key === "dueDate" ? value : todo.dueDate;
    if (start && end && end < start) {
      setError(END_BEFORE_START_ERROR);
      return;
    }
    void run({ [key]: value || null });
  }

  return (
    <div
      data-testid={`planning-fields${tid}`}
      className="flex flex-wrap items-start gap-3"
      draggable={false}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <Field id={`planning-start-field-${todo.id}${tid}`} label="Start date">
        <Input
          type="date"
          className="h-8 w-auto pointer-coarse:h-11"
          data-testid={`planning-start${tid}`}
          aria-label={`Start date for "${todo.title}"${sfx}`}
          value={todo.startDate ?? ""}
          onChange={(e) => setDate("startDate", e.target.value)}
        />
      </Field>
      <Field id={`planning-end-field-${todo.id}${tid}`} label="Expected end">
        <Input
          type="date"
          className="h-8 w-auto pointer-coarse:h-11"
          data-testid={`planning-end${tid}`}
          aria-label={`Expected end for "${todo.title}"${sfx}`}
          value={todo.dueDate ?? ""}
          onChange={(e) => setDate("dueDate", e.target.value)}
        />
      </Field>
      <Field id={`planning-effort-field-${todo.id}${tid}`} label="Effort (hours)" hint="0 to 999">
        <EffortInput todo={todo} setError={setError} run={run} testId={`planning-effort${tid}`} sfx={sfx} />
      </Field>
      <ErrorLine error={error} />
    </div>
  );
}
