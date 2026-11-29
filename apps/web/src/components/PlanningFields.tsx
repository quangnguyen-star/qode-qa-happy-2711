import { useEffect, useId, useRef, useState } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { DueTodo, PlanningPatch } from "@/lib/api";
import { useAutoCommit } from "@/lib/useTodoPanel";

export const EFFORT_ERROR = "Effort must be between 0 and 999 hours";
export const END_BEFORE_START_ERROR = "Start date must not be after Expected end";

// Blank text means no effort; text that is not a valid effort gives undefined.
export function parseEffort(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d+(\.\d)?$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return n >= 0 && n <= 999 ? n : undefined;
}

type Save = (patch: PlanningPatch) => Promise<unknown> | void;

// `quiet` leaves a failed save to the caller (the todo panel shows it with Retry) instead of an inline line.
function useSave(onSave: Save, quiet = false) {
  const [error, setError] = useState<string | null>(null);
  async function run(patch: PlanningPatch): Promise<boolean> {
    setError(null);
    try {
      await onSave(patch);
      return true;
    } catch (err) {
      if (!quiet) setError(err instanceof Error ? err.message : "Request failed");
      return false;
    }
  }
  return { error, setError, run };
}

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="err w-full">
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
  run: (patch: PlanningPatch) => Promise<boolean>;
  testId: string;
  sfx: string;
  id?: string;
  "aria-describedby"?: string;
}) {
  const current = todo.effortHours ?? null;
  const [draft, setDraft] = useState(current === null ? "" : String(current));
  const sent = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    sent.current = undefined;
    setDraft(current === null ? "" : String(current));
  }, [current]);

  async function commitDraft(): Promise<boolean> {
    const parsed = parseEffort(draft);
    if (parsed === undefined) {
      setError(EFFORT_ERROR);
      return false;
    }
    if (parsed === current) {
      setError(null);
      return true;
    }
    if (sent.current === parsed) return true;
    sent.current = parsed;
    const ok = await run({ effortHours: parsed });
    if (!ok) sent.current = undefined;
    return ok;
  }
  const { touch, flush } = useAutoCommit(commitDraft);

  return (
    <Input
      type="number"
      sm
      id={id}
      aria-describedby={describedBy}
      min={0}
      max={999}
      step={0.1}
      data-testid={testId}
      placeholder="Planned effort (h)"
      aria-label={`Planned effort (h) for "${todo.title}"${sfx}`}
      className="w-24 pointer-coarse:h-11"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        touch();
      }}
      onBlur={() => void flush()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void flush();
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
    <span className="inline-flex flex-wrap items-center gap-1 [&_.fld]:text-[13px]">
      <Field id={`effort-${fieldId}`} label="Planned effort (h)">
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
  quietSaveErrors,
}: {
  todo: DueTodo;
  onSave: Save;
  scope?: string;
  quietSaveErrors?: boolean;
}) {
  const sfx = scope ? ` in ${scope}` : "";
  const tid = scope ? `-${scope}` : "";
  const { error, setError, run } = useSave(onSave, quietSaveErrors);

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
      className="flex flex-wrap items-start gap-3 [&_.fld]:text-[13px]"
      draggable={false}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <Field id={`planning-start-field-${todo.id}${tid}`} label="Start date">
        <Input
          type="date"
          sm
          className="w-auto pointer-coarse:h-11"
          data-testid={`planning-start${tid}`}
          aria-label={`Start date for "${todo.title}"${sfx}`}
          value={todo.startDate ?? ""}
          onChange={(e) => setDate("startDate", e.target.value)}
        />
      </Field>
      <Field id={`planning-end-field-${todo.id}${tid}`} label="Expected end">
        <Input
          type="date"
          sm
          className="w-auto pointer-coarse:h-11"
          data-testid={`planning-end${tid}`}
          aria-label={`Expected end for "${todo.title}"${sfx}`}
          value={todo.dueDate ?? ""}
          onChange={(e) => setDate("dueDate", e.target.value)}
        />
      </Field>
      <Field id={`planning-effort-field-${todo.id}${tid}`} label="Planned effort (h)" hint="0 to 999">
        <EffortInput todo={todo} setError={setError} run={run} testId={`planning-effort${tid}`} sfx={sfx} />
      </Field>
      <ErrorLine error={error} />
    </div>
  );
}
