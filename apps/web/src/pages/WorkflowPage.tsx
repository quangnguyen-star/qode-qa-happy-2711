import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirmDelete, type ConfirmDeleteOptions } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { api, ApiError, type Stage, type StageCategory, type StagePatch } from "@/lib/api";
import "./workflow.css";

const STAGES_KEY = ["stages"] as const;
const NAME_MAX = 40;
const NAME_ERROR = `Enter a stage name of 1–${NAME_MAX} characters`;

const CATEGORIES: { value: StageCategory; label: string }[] = [
  { value: "backlog", label: "Backlog" },
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

const categoryLabel = (c: StageCategory) => CATEGORIES.find((x) => x.value === c)?.label ?? c;

type PendingDelete = { todoCount: number; moveTo: string };

// The design's colour input: 36 by 44, the input border, the control radius.
const COLOR_INPUT =
  "h-9 w-11 cursor-pointer rounded-md border border-[var(--color-input)] bg-transparent p-1 pointer-coarse:h-11";

function StageRow({
  stage,
  stages,
  index,
  busy,
  onSave,
  onMove,
  onDelete,
  onAllowed,
}: {
  stage: Stage;
  stages: Stage[];
  index: number;
  busy: boolean;
  onSave: (id: string, name: string, color: string) => void;
  onMove: (index: number, delta: number) => void;
  onDelete: (id: string) => void;
  onAllowed: (stage: Stage, targetId: string, checked: boolean) => void;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [name, setName] = useState(stage.name);
  const [color, setColor] = useState(stage.color);
  const others = stages.filter((s) => s.id !== stage.id);
  const allowed = stage.allowedNext ?? others.map((s) => s.id);
  const nameOk = (raw: string) => raw.trim().length >= 1 && raw.trim().length <= NAME_MAX;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!nameOk(name)) {
      setNameError(NAME_ERROR);
      nameRef.current?.focus();
      return;
    }
    setNameError(null);
    onSave(stage.id, name, color);
  }

  return (
    <li
      data-testid={`stage-row-${stage.id}`}
      className="flex flex-col gap-3 rounded-[calc(var(--R)-4px)] bg-[var(--muted)] p-3.5 text-sm"
    >
      <form onSubmit={submit} noValidate className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <span
            data-testid={`stage-swatch-${stage.id}`}
            aria-hidden="true"
            className="mb-2.5 inline-block h-4 w-4 shrink-0 rounded-full"
            style={{ backgroundColor: stage.color }}
          />
          <Field id={`stage-name-field-${stage.id}`} label="Name" error={nameError ?? undefined}>
            <Input
              ref={nameRef}
              data-testid={`stage-name-${stage.id}`}
              aria-label={`Name of stage "${stage.name}"`}
              className="w-full min-w-0 sm:w-40"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameOk(e.target.value)) setNameError(null);
              }}
            />
          </Field>
          <Field id={`stage-color-field-${stage.id}`} label="Colour">
            <input
              type="color"
              data-testid={`stage-color-${stage.id}`}
              aria-label={`Colour of stage "${stage.name}"`}
              className={COLOR_INPUT}
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </Field>
          <span data-testid={`stage-category-${stage.id}`} className="mb-2.5 text-[var(--color-muted-foreground)]">
            {categoryLabel(stage.category)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="submit"
            variant="primary"
            size="sm"
            data-testid={`stage-save-${stage.id}`}
            aria-label={`Save stage "${stage.name}"`}
            disabled={busy}
          >
            Save
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            title="Move up"
            data-testid={`stage-up-${stage.id}`}
            aria-label={`Move stage "${stage.name}" up`}
            disabled={busy || index === 0}
            onClick={() => onMove(index, -1)}
          >
            <Icon name="keyboard_arrow_up" size={16} />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            title="Move down"
            data-testid={`stage-down-${stage.id}`}
            aria-label={`Move stage "${stage.name}" down`}
            disabled={busy || index === stages.length - 1}
            onClick={() => onMove(index, 1)}
          >
            <Icon name="keyboard_arrow_down" size={16} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="del"
            title="Delete"
            data-testid={`stage-delete-${stage.id}`}
            aria-label={`Delete stage "${stage.name}"`}
            disabled={busy}
            onClick={() => onDelete(stage.id)}
          >
            <Icon name="delete" size={16} />
          </Button>
        </div>
      </form>
      {others.length > 0 && (
        <fieldset className="wf-next space-y-1">
          <legend className="text-xs text-[var(--color-muted-foreground)]">
            {`Stage "${stage.name}" can move to`}
          </legend>
          <div className="flex flex-wrap gap-3">
            {others.map((o) => (
              <label
                key={o.id}
                className="inline-flex min-h-8 items-center gap-1.5 text-[13px] pointer-coarse:min-h-11"
              >
                <Checkbox
                  square
                  data-testid={`stage-allowed-${stage.id}-${o.id}`}
                  aria-label={`Stage "${stage.name}" can move to "${o.name}"`}
                  checked={allowed.includes(o.id)}
                  disabled={busy}
                  onChange={(e) => onAllowed(stage, o.id, e.target.checked)}
                />
                <span aria-hidden="true">{o.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </li>
  );
}

// Owns one stage's undoable delete. A stage that still has todos answers 409 when the delete
// fires; the item then comes back and the move-to choice below is the one ask before the retry.
function StageItem({
  stage,
  stages,
  index,
  busy,
  onSave,
  onMove,
  onAllowed,
  onError,
  onClearError,
  onDeleted,
  confirmDelete,
}: {
  stage: Stage;
  stages: Stage[];
  index: number;
  busy: boolean;
  onSave: (id: string, name: string, color: string) => void;
  onMove: (index: number, delta: number) => void;
  onAllowed: (stage: Stage, targetId: string, checked: boolean) => void;
  onError: (message: string) => void;
  onClearError: () => void;
  onDeleted: () => Promise<unknown>;
  confirmDelete: (options: ConfirmDeleteOptions) => Promise<boolean>;
}) {
  const [hidden, setHidden] = useState(false);
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const moveTo = useRef<string | undefined>(undefined);
  const moveTargets = stages.filter((s) => s.id !== stage.id);

  const { remove } = useUndoableDelete({
    label: `Stage "${stage.name}"`,
    onHide: () => setHidden(true),
    onRestore: () => setHidden(false),
    commit: async () => {
      try {
        await api.deleteStage(stage.id, moveTo.current);
        setPending(null);
        await onDeleted();
      } catch (err) {
        setHidden(false);
        if (err instanceof ApiError && err.status === 409 && err.todoCount !== undefined && !moveTo.current) {
          setPending({ todoCount: err.todoCount, moveTo: moveTargets[0]?.id ?? "" });
          return;
        }
        onError(
          err instanceof Error
            ? `${err.message}. The stage was not deleted.`
            : "The stage was not deleted. Check your connection and try again.",
        );
      }
    },
  });

  // The dialog asks first; the undoable delete (and its 409 move-to follow-up) runs only after a yes.
  async function askToDelete() {
    if (!(await confirmDelete({ label: `stage "${stage.name}"` }))) return;
    onClearError();
    setPending(null);
    moveTo.current = undefined;
    remove();
  }

  if (hidden) return null;

  return (
    <>
      <StageRow
        key={`${stage.name}-${stage.color}`}
        stage={stage}
        stages={stages}
        index={index}
        busy={busy}
        onSave={onSave}
        onMove={onMove}
        onDelete={() => void askToDelete()}
        onAllowed={onAllowed}
      />
      {pending && (
        <li data-testid="stage-delete-panel" className="confirm text-sm">
          <p className="basis-full">
            {`Stage "${stage.name}" has ${pending.todoCount} ${pending.todoCount === 1 ? "todo" : "todos"}. Choose where to move them before deleting.`}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <Field id={`stage-move-to-${stage.id}`} label="Move todos to">
              <select
                data-testid="stage-move-to"
                className="inp"
                value={pending.moveTo}
                onChange={(e) => setPending({ ...pending, moveTo: e.target.value })}
              >
                {moveTargets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Button
              type="button"
              variant="danger"
              size="sm"
              data-testid="stage-delete-confirm"
              disabled={busy || !pending.moveTo}
              onClick={() => {
                onClearError();
                moveTo.current = pending.moveTo;
                remove();
              }}
            >
              Confirm delete
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="stage-delete-cancel"
              onClick={() => setPending(null)}
            >
              Cancel
            </Button>
          </div>
        </li>
      )}
    </>
  );
}

export default function WorkflowPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [color, setColor] = useState("#3b82f6");
  const [category, setCategory] = useState<StageCategory>("in_progress");
  const { confirmDelete, dialog } = useConfirmDelete();

  const stagesQuery = useQuery({ queryKey: STAGES_KEY, queryFn: () => api.listStages() });
  const stages = stagesQuery.data ?? [];

  const refresh = () => queryClient.invalidateQueries({ queryKey: STAGES_KEY });
  const onError = (err: Error) => setError(err.message);

  const create = useMutation({
    mutationFn: () => api.createStage({ name: name.trim(), color, category }),
    onSuccess: () => {
      setName("");
      refresh();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: (v: { id: string; patch: StagePatch }) => api.updateStage(v.id, v.patch),
    onSuccess: refresh,
    onError,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.reorderStages(ids),
    onSuccess: refresh,
    onError,
  });

  const busy = create.isPending || update.isPending || reorder.isPending;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setNameError(NAME_ERROR);
      nameRef.current?.focus();
      return;
    }
    setNameError(null);
    create.mutate();
  }

  function onSave(id: string, newName: string, newColor: string) {
    setError(null);
    const trimmed = newName.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setError(NAME_ERROR);
      return;
    }
    update.mutate({ id, patch: { name: trimmed, color: newColor } });
  }

  function onMove(index: number, delta: number) {
    setError(null);
    const ids = stages.map((s) => s.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    reorder.mutate(ids);
  }

  function onAllowed(stage: Stage, targetId: string, checked: boolean) {
    setError(null);
    const others = stages.filter((s) => s.id !== stage.id).map((s) => s.id);
    const current = stage.allowedNext ?? others;
    const next = checked ? [...new Set([...current, targetId])] : current.filter((id) => id !== targetId);
    const all = others.every((id) => next.includes(id));
    update.mutate({ id: stage.id, patch: { allowedNext: all ? null : next } });
  }

  return (
    <div className="card min-w-0">
      <h1 className="h text-2xl font-semibold tracking-[-0.01em]">Workflow</h1>
      <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-3">
        <Field id="stage-new-name" label="Stage name" hint={`1 to ${NAME_MAX} characters`} error={nameError ?? undefined}>
          <Input
            ref={nameRef}
            data-testid="stage-new-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              const len = e.target.value.trim().length;
              if (len >= 1 && len <= NAME_MAX) setNameError(null);
            }}
          />
        </Field>
        <Field id="stage-new-color" label="Stage colour">
          <input
            type="color"
            data-testid="stage-new-color"
            className={COLOR_INPUT}
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </Field>
        <Field id="stage-new-category" label="Stage category">
          <select
            data-testid="stage-new-category"
            className="inp"
            value={category}
            onChange={(e) => setCategory(e.target.value as StageCategory)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" variant="primary" data-testid="stage-add" disabled={busy}>
          Add stage
        </Button>
      </form>
      {error && (
        <p role="alert" data-testid="workflow-error" className="err text-sm">
          {error}
        </p>
      )}
      {stagesQuery.isLoading ? (
        <ListSkeleton rows={3} label="Loading stages" />
      ) : stagesQuery.isError ? (
        <ErrorNotice
          title="Could not load your stages"
          message="Check your connection, then try again."
          retry={() => void stagesQuery.refetch()}
        />
      ) : stages.length > 0 ? (
        <ul className="space-y-2">
          {stages.map((s, i) => (
            <StageItem
              key={s.id}
              stage={s}
              stages={stages}
              index={i}
              busy={busy}
              onSave={onSave}
              onMove={onMove}
              onAllowed={onAllowed}
              onError={setError}
              onClearError={() => setError(null)}
              onDeleted={refresh}
              confirmDelete={confirmDelete}
            />
          ))}
        </ul>
      ) : (
        <div data-testid="stages-empty">
          <EmptyState
            title="No stages yet"
            body="Add one above to define your workflow."
            action={{ label: "Add a stage", onClick: () => document.getElementById("stage-new-name")?.focus() }}
          />
        </div>
      )}
      {dialog}
    </div>
  );
}
