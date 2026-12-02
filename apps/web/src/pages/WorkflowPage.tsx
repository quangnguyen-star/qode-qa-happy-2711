import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirmDelete } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { api, ApiError, type Stage, type StageCategory, type StagePatch } from "@/lib/api";
import { stageTone } from "@/lib/today";
import "./workflow.css";

const STAGES_KEY = ["stages"] as const;
const NAME_MAX = 40;
const NAME_ERROR = `Enter a stage name of 1–${NAME_MAX} characters`;
/** One of the seeded stage colours: stageTone draws it in the category's theme tone, so it reads as "no own colour". */
const THEME_COLOR = "#9ca3af";
const PICKER_FALLBACK = "#808080";
const COLOR_SAVE_DELAY_MS = 300;

const CATEGORIES: { value: StageCategory; label: string }[] = [
  { value: "backlog", label: "Backlog" },
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

const categoryLabel = (c: StageCategory) => CATEGORIES.find((x) => x.value === c)?.label ?? c;
const nameOk = (raw: string) => raw.trim().length >= 1 && raw.trim().length <= NAME_MAX;
/** A colour the person picked themselves; anything else follows the theme. */
const isCustom = (s: Stage) => stageTone(s) === s.color?.trim();

type PendingDelete = { stage: Stage; todoCount: number; moveTo: string };
type DeleteRequest = { stage: Stage; moveTo?: string };
/** Where the insert dialog puts the new stage: before this stage id, or at the end. */
type InsertAt = { before: string | null };

function StageEditor({
  stage,
  stages,
  first,
  last,
  busy,
  onRename,
  onColor,
  onMove,
  onDelete,
  onAllowed,
}: {
  stage: Stage;
  stages: Stage[];
  first: boolean;
  last: boolean;
  busy: boolean;
  onRename: (name: string) => void;
  onColor: (color: string) => void;
  onMove: (delta: number) => void;
  onDelete: () => void;
  onAllowed: (targetId: string, checked: boolean) => void;
}) {
  const [draft, setDraft] = useState(stage.name);
  const custom = isCustom(stage);
  const colorTitle = custom ? "Custom colour. Click to change" : "Follows the theme. Click to pick your own";
  const others = stages.filter((s) => s.id !== stage.id);
  const allowed = stage.allowedNext ?? others.map((s) => s.id);
  const dirty = draft !== stage.name;

  return (
    <section className="wf-edit" aria-label="Edit stage" data-testid={`stage-edit-${stage.id}`}>
      <form
        className="wf-main"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) onRename(draft);
        }}
      >
        <label className="swatch" title={colorTitle} style={{ background: stageTone(stage) }} data-testid={`stage-swatch-${stage.id}`}>
          <input
            type="color"
            data-testid={`stage-color-${stage.id}`}
            aria-label={colorTitle}
            value={custom ? stage.color : PICKER_FALLBACK}
            onChange={(e) => onColor(e.target.value)}
          />
        </label>
        <input
          className="wf-name"
          data-testid={`stage-name-${stage.id}`}
          aria-label={`Name of stage "${stage.name}"`}
          maxLength={NAME_MAX}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <span className="tag" data-testid={`stage-category-${stage.id}`}>
          {categoryLabel(stage.category)}
        </span>
        {custom && (
          <button
            type="button"
            className="btn sm ghost"
            title="Go back to the theme colour"
            data-testid={`stage-color-reset-${stage.id}`}
            disabled={busy}
            onClick={() => onColor(THEME_COLOR)}
          >
            <Icon name="palette" size={16} />
            Theme colour
          </button>
        )}
        {dirty && (
          <button type="submit" className="btn sm" data-testid={`stage-save-${stage.id}`} disabled={busy}>
            Save
          </button>
        )}
        <span className="wf-acts">
          <button
            type="button"
            className="btn sm ghost ib"
            aria-label="Move earlier"
            title="Move earlier"
            disabled={busy || first}
            onClick={() => onMove(-1)}
          >
            <ArrowLeft aria-hidden="true" focusable="false" size={18} className="shrink-0" />
          </button>
          <button
            type="button"
            className="btn sm ghost ib"
            aria-label="Move later"
            title="Move later"
            disabled={busy || last}
            onClick={() => onMove(1)}
          >
            <ArrowRight aria-hidden="true" focusable="false" size={18} className="shrink-0" />
          </button>
          <button
            type="button"
            className="btn sm ghost ib del"
            aria-label="Delete stage"
            title="Delete stage"
            data-testid={`stage-delete-${stage.id}`}
            disabled={busy}
            onClick={onDelete}
          >
            <Icon name="delete" size={18} />
          </button>
        </span>
      </form>
      {others.length > 0 && (
        <details className="wf-more">
          <summary>Allowed moves</summary>
          <div className="wf-next" role="group" aria-label={`Stage "${stage.name}" can move to`}>
            <span className="small">Can move to</span>
            {others.map((o) => (
              <label key={o.id} className="wf-chip">
                <input
                  type="checkbox"
                  data-testid={`stage-allowed-${stage.id}-${o.id}`}
                  aria-label={`Stage "${stage.name}" can move to "${o.name}"`}
                  checked={allowed.includes(o.id)}
                  disabled={busy}
                  onChange={(e) => onAllowed(o.id, e.target.checked)}
                />
                <span aria-hidden="true">{o.name}</span>
              </label>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function InsertDialog({
  title,
  busy,
  onAdd,
  onClose,
}: {
  title: string;
  busy: boolean;
  onAdd: (name: string, category: StageCategory) => Promise<string | null>;
  onClose: () => void;
}) {
  const titleId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<StageCategory>("in_progress");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!nameOk(name)) {
      setError(NAME_ERROR);
      nameRef.current?.focus();
      return;
    }
    setError(await onAdd(name.trim(), category));
  }

  return (
    <Modal labelledBy={titleId} variant="alert" className="wf-dialog" initialFocus={nameRef} onClose={onClose}>
      <form noValidate onSubmit={(e) => void submit(e)} className="wf-dialog-form">
        <h2 id={titleId} className="h h2">
          {title}
        </h2>
        <div className="wf-main">
          <span
            className="swatch-dot"
            aria-hidden="true"
            style={{ background: stageTone({ color: "", category }) }}
          />
          <input
            ref={nameRef}
            className="wf-name"
            data-testid="stage-new-name"
            placeholder="Stage name, e.g. In review"
            aria-label="Stage name"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "stage-new-name-error" : undefined}
            maxLength={NAME_MAX}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </div>
        <Field id="stage-new-category" label="Category" hint="Colour follows the theme. You can change it after adding.">
          <select
            data-testid="stage-new-category"
            aria-label="Stage category"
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
        {error && (
          <p id="stage-new-name-error" className="err">
            {error}
          </p>
        )}
        <div className="wf-dialog-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" data-testid="stage-add" disabled={busy}>
            Add stage
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function WorkflowPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [insertAt, setInsertAt] = useState<InsertAt | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const { confirmDelete, dialog } = useConfirmDelete();
  const colorTimer = useRef<{ timer: ReturnType<typeof setTimeout>; run: () => void } | null>(null);

  const stagesQuery = useQuery({ queryKey: STAGES_KEY, queryFn: () => api.listStages() });
  const stages = stagesQuery.data ?? [];
  const visible = stages.filter((s) => !hidden.has(s.id));
  const selIndex = visible.findIndex((s) => s.id === selId);
  const sel = selIndex >= 0 ? visible[selIndex] : null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: STAGES_KEY });
  const onError = (err: Error) => setError(err.message);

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
  const create = useMutation({
    mutationFn: async (v: { name: string; category: StageCategory; before: string | null }) => {
      const created = await api.createStage({ name: v.name, color: THEME_COLOR, category: v.category });
      if (v.before !== null) {
        const ids = stages.map((s) => s.id);
        const at = ids.indexOf(v.before);
        ids.splice(at < 0 ? ids.length : at, 0, created.id);
        await api.reorderStages(ids);
      }
      return created;
    },
    onSettled: refresh,
  });

  const busy = create.isPending || update.isPending || reorder.isPending;

  // Colour picks arrive on every drag step: draw them at once, save the last one.
  const flushColor = () => {
    const queued = colorTimer.current;
    colorTimer.current = null;
    if (!queued) return;
    clearTimeout(queued.timer);
    queued.run();
  };
  useEffect(() => () => flushColor(), []);

  function onColor(stage: Stage, color: string) {
    setError(null);
    queryClient.setQueryData<Stage[]>(STAGES_KEY, (old) => old?.map((s) => (s.id === stage.id ? { ...s, color } : s)));
    if (colorTimer.current) clearTimeout(colorTimer.current.timer);
    const run = () => update.mutate({ id: stage.id, patch: { color } });
    colorTimer.current = { run, timer: setTimeout(flushColor, COLOR_SAVE_DELAY_MS) };
  }

  function onRename(stage: Stage, name: string) {
    setError(null);
    if (!nameOk(name)) {
      setError(NAME_ERROR);
      return;
    }
    update.mutate({ id: stage.id, patch: { name: name.trim() } });
  }

  function onMove(stage: Stage, delta: number) {
    setError(null);
    const neighbour = visible[visible.findIndex((s) => s.id === stage.id) + delta];
    if (!neighbour) return;
    const ids = stages.map((s) => s.id);
    const a = ids.indexOf(stage.id);
    const b = ids.indexOf(neighbour.id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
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

  const setStageHidden = (id: string, on: boolean) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  // The undoable delete reads its options when remove() runs, so the request is turned into a remove() after the
  // render that built options for it. A stage that still has todos answers 409; the move-to choice is then the one
  // ask before the retry.
  const target = deleteRequest;
  const { remove } = useUndoableDelete({
    label: target ? `Stage "${target.stage.name}"` : "Stage",
    onHide: () => target && setStageHidden(target.stage.id, true),
    onRestore: () => target && setStageHidden(target.stage.id, false),
    commit: async () => {
      if (!target) return;
      const { stage, moveTo } = target;
      try {
        await api.deleteStage(stage.id, moveTo);
        setPending(null);
        await refresh();
      } catch (err) {
        setStageHidden(stage.id, false);
        if (err instanceof ApiError && err.status === 409 && err.todoCount !== undefined && !moveTo) {
          const firstOther = stages.find((s) => s.id !== stage.id)?.id ?? "";
          setPending({ stage, todoCount: err.todoCount, moveTo: firstOther });
          return;
        }
        setError(
          err instanceof Error
            ? `${err.message}. The stage was not deleted.`
            : "The stage was not deleted. Check your connection and try again.",
        );
      }
    },
  });
  useEffect(() => {
    if (!deleteRequest) return;
    remove();
    setDeleteRequest(null);
  }, [deleteRequest, remove]);

  // The dialog asks first; the undoable delete (and its 409 move-to follow-up) runs only after a yes.
  async function askToDelete(stage: Stage) {
    if (!(await confirmDelete({ label: `stage "${stage.name}"` }))) return;
    setError(null);
    setPending(null);
    setDeleteRequest({ stage });
  }

  async function onInsert(name: string, category: StageCategory): Promise<string | null> {
    if (!insertAt) return null;
    try {
      const created = await create.mutateAsync({ name, category, before: insertAt.before });
      setInsertAt(null);
      setSelId(created.id);
      toast.show({ message: `Stage "${name}" added`, tone: "success" });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "The stage was not added. Check your connection and try again.";
    }
  }

  const insertTitle = (() => {
    if (!insertAt) return "";
    if (insertAt.before === null) return `New stage after ${visible[visible.length - 1]?.name ?? "the last stage"}`;
    const at = visible.findIndex((s) => s.id === insertAt.before);
    return `New stage between ${visible[at - 1]?.name ?? ""} and ${visible[at]?.name ?? ""}`;
  })();

  return (
    <section className="plain wf min-w-0">
      <div>
        <h1 className="h h1">Workflow</h1>
        <p className="small">
          How a todo moves from start to finish. Select a stage to edit it, or choose + on an arrow to add a stage there.
        </p>
      </div>
      {stagesQuery.isLoading ? (
        <ListSkeleton rows={3} label="Loading stages" />
      ) : stagesQuery.isError ? (
        <ErrorNotice
          title="Could not load your stages"
          message="Check your connection, then try again."
          retry={() => void stagesQuery.refetch()}
        />
      ) : visible.length > 0 ? (
        <>
          <div className="wf-track" role="list" aria-label="Stages in order">
            {visible.map((s, i) => (
              <StageNode
                key={s.id}
                stage={s}
                prev={visible[i - 1]}
                selected={s.id === selId}
                onSelect={() => setSelId(s.id === selId ? null : s.id)}
                onInsert={() => setInsertAt({ before: s.id })}
              />
            ))}
            <button
              type="button"
              className="wf-end"
              aria-label="Add a stage at the end"
              title="Add a stage at the end"
              onClick={() => setInsertAt({ before: null })}
            >
              <Icon name="add" size={18} />
            </button>
          </div>
          {sel && (
            <StageEditor
              key={`${sel.id}-${sel.name}`}
              stage={sel}
              stages={visible}
              first={selIndex === 0}
              last={selIndex === visible.length - 1}
              busy={busy}
              onRename={(name) => onRename(sel, name)}
              onColor={(color) => onColor(sel, color)}
              onMove={(delta) => onMove(sel, delta)}
              onDelete={() => void askToDelete(sel)}
              onAllowed={(targetId, checked) => onAllowed(sel, targetId, checked)}
            />
          )}
        </>
      ) : (
        <div data-testid="stages-empty">
          <EmptyState
            title="No stages yet"
            body="Add one to define your workflow."
            action={{ label: "Add a stage", onClick: () => setInsertAt({ before: null }) }}
          />
        </div>
      )}
      {pending && (
        <div data-testid="stage-delete-panel" className="confirm text-sm">
          <p className="basis-full">
            {`Stage "${pending.stage.name}" has ${pending.todoCount} ${pending.todoCount === 1 ? "todo" : "todos"}. Choose where to move them before deleting.`}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <Field id={`stage-move-to-${pending.stage.id}`} label="Move todos to">
              <select
                data-testid="stage-move-to"
                className="inp"
                value={pending.moveTo}
                onChange={(e) => setPending({ ...pending, moveTo: e.target.value })}
              >
                {stages
                  .filter((s) => s.id !== pending.stage.id)
                  .map((s) => (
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
                setError(null);
                setDeleteRequest({ stage: pending.stage, moveTo: pending.moveTo });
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
        </div>
      )}
      {error && (
        <p role="alert" data-testid="workflow-error" className="err text-sm">
          {error}
        </p>
      )}
      {insertAt && (
        <InsertDialog title={insertTitle} busy={busy} onAdd={onInsert} onClose={() => setInsertAt(null)} />
      )}
      {dialog}
    </section>
  );
}

function StageNode({
  stage,
  prev,
  selected,
  onSelect,
  onInsert,
}: {
  stage: Stage;
  prev: Stage | undefined;
  selected: boolean;
  onSelect: () => void;
  onInsert: () => void;
}) {
  const insertLabel = prev ? `Add a stage between ${prev.name} and ${stage.name}` : "";
  return (
    <>
      {prev && (
        <button type="button" className="wf-arrow" aria-label={insertLabel} title={insertLabel} onClick={onInsert}>
          <span className="wf-plus">
            <Icon name="add" size={16} />
          </span>
        </button>
      )}
      <button
        type="button"
        role="listitem"
        data-testid={`stage-row-${stage.id}`}
        className={selected ? "wf-stage on" : "wf-stage"}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <i data-testid={`stage-dot-${stage.id}`} style={{ background: stageTone(stage) }} />
        {stage.name}
      </button>
    </>
  );
}
