import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, ApiError, type Stage, type StageCategory, type StagePatch } from "@/lib/api";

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

type PendingDelete = { id: string; todoCount: number; moveTo: string };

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
  const [name, setName] = useState(stage.name);
  const [color, setColor] = useState(stage.color);
  const others = stages.filter((s) => s.id !== stage.id);
  const allowed = stage.allowedNext ?? others.map((s) => s.id);

  return (
    <li data-testid={`stage-row-${stage.id}`} className="space-y-2 rounded border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span
          data-testid={`stage-swatch-${stage.id}`}
          aria-hidden="true"
          className="inline-block h-4 w-4 rounded-full border"
          style={{ backgroundColor: stage.color }}
        />
        <Input
          data-testid={`stage-name-${stage.id}`}
          aria-label={`Name of stage "${stage.name}"`}
          className="w-40"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          type="color"
          data-testid={`stage-color-${stage.id}`}
          aria-label={`Colour of stage "${stage.name}"`}
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
        <span data-testid={`stage-category-${stage.id}`} className="text-[var(--color-muted-foreground)]">
          {categoryLabel(stage.category)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          data-testid={`stage-save-${stage.id}`}
          aria-label={`Save stage "${stage.name}"`}
          disabled={busy}
          onClick={() => onSave(stage.id, name, color)}
        >
          Save
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid={`stage-up-${stage.id}`}
          aria-label={`Move stage "${stage.name}" up`}
          disabled={busy || index === 0}
          onClick={() => onMove(index, -1)}
        >
          Up
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid={`stage-down-${stage.id}`}
          aria-label={`Move stage "${stage.name}" down`}
          disabled={busy || index === stages.length - 1}
          onClick={() => onMove(index, 1)}
        >
          Down
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid={`stage-delete-${stage.id}`}
          aria-label={`Delete stage "${stage.name}"`}
          disabled={busy}
          onClick={() => onDelete(stage.id)}
        >
          Delete
        </Button>
      </div>
      {others.length > 0 && (
        <fieldset className="space-y-1">
          <legend className="text-xs text-[var(--color-muted-foreground)]">
            {`Stage "${stage.name}" can move to`}
          </legend>
          <div className="flex flex-wrap gap-3">
            {others.map((o) => (
              <label key={o.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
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

export default function WorkflowPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#3b82f6");
  const [category, setCategory] = useState<StageCategory>("in_progress");
  const [pending, setPending] = useState<PendingDelete | null>(null);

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
  const remove = useMutation({
    mutationFn: (v: { id: string; moveTo?: string }) => api.deleteStage(v.id, v.moveTo),
    onSuccess: () => {
      setPending(null);
      refresh();
    },
    onError: (err: Error, v) => {
      if (err instanceof ApiError && err.status === 409 && err.todoCount !== undefined && !v.moveTo) {
        const first = stages.find((s) => s.id !== v.id);
        setPending({ id: v.id, todoCount: err.todoCount, moveTo: first?.id ?? "" });
        return;
      }
      setError(err.message);
    },
  });

  const busy = create.isPending || update.isPending || reorder.isPending || remove.isPending;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setError(NAME_ERROR);
      return;
    }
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

  function onDelete(id: string) {
    setError(null);
    setPending(null);
    remove.mutate({ id });
  }

  function onAllowed(stage: Stage, targetId: string, checked: boolean) {
    setError(null);
    const others = stages.filter((s) => s.id !== stage.id).map((s) => s.id);
    const current = stage.allowedNext ?? others;
    const next = checked ? [...new Set([...current, targetId])] : current.filter((id) => id !== targetId);
    const all = others.every((id) => next.includes(id));
    update.mutate({ id: stage.id, patch: { allowedNext: all ? null : next } });
  }

  const pendingStage = pending ? stages.find((s) => s.id === pending.id) : undefined;
  const moveTargets = pending ? stages.filter((s) => s.id !== pending.id) : [];

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">Workflow</h1>
        <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label htmlFor="stage-new-name" className="text-sm font-medium">
              Stage name
            </label>
            <Input
              id="stage-new-name"
              data-testid="stage-new-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="stage-new-color" className="block text-sm font-medium">
              Stage colour
            </label>
            <input
              id="stage-new-color"
              type="color"
              data-testid="stage-new-color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="stage-new-category" className="block text-sm font-medium">
              Stage category
            </label>
            <select
              id="stage-new-category"
              data-testid="stage-new-category"
              className="h-9 rounded border bg-transparent px-2 text-sm"
              value={category}
              onChange={(e) => setCategory(e.target.value as StageCategory)}
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" data-testid="stage-add" disabled={busy}>
            Add stage
          </Button>
        </form>
        {error && (
          <p role="alert" data-testid="workflow-error" className="text-sm text-[var(--color-destructive)]">
            {error}
          </p>
        )}
        {pending && pendingStage && (
          <div data-testid="stage-delete-panel" className="space-y-2 rounded border p-3 text-sm">
            <p>
              {`Stage "${pendingStage.name}" has ${pending.todoCount} ${pending.todoCount === 1 ? "todo" : "todos"}. Choose where to move them before deleting.`}
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="stage-move-to" className="font-medium">
                Move todos to
              </label>
              <select
                id="stage-move-to"
                data-testid="stage-move-to"
                className="h-9 rounded border bg-transparent px-2 text-sm"
                value={pending.moveTo}
                onChange={(e) => setPending({ ...pending, moveTo: e.target.value })}
              >
                {moveTargets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                data-testid="stage-delete-confirm"
                disabled={busy || !pending.moveTo}
                onClick={() => {
                  setError(null);
                  remove.mutate({ id: pending.id, moveTo: pending.moveTo });
                }}
              >
                Confirm delete
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="stage-delete-cancel"
                onClick={() => setPending(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
        {stagesQuery.isLoading ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">Loading stages…</p>
        ) : stagesQuery.isError ? (
          <p role="alert" className="text-sm text-[var(--color-destructive)]">
            {stagesQuery.error.message}
          </p>
        ) : stages.length > 0 ? (
          <ul className="space-y-2">
            {stages.map((s, i) => (
              <StageRow
                key={`${s.id}-${s.name}-${s.color}`}
                stage={s}
                stages={stages}
                index={i}
                busy={busy}
                onSave={onSave}
                onMove={onMove}
                onDelete={onDelete}
                onAllowed={onAllowed}
              />
            ))}
          </ul>
        ) : (
          <p data-testid="stages-empty" className="text-sm text-[var(--color-muted-foreground)]">
            No stages yet. Add one above to define your workflow.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
