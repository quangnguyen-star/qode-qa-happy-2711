import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DONE_CLASS } from "@/lib/done";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirmDelete } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useSaveFailed } from "@/lib/use-save-failed";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { api, type Subtask } from "@/lib/api";

const REQUIRED = "Subtask title is required";

export const subtasksKey = (todoId: string) => ["subtasks", todoId] as const;

export function SubtaskProgress({
  todoId,
  count,
  done,
}: {
  todoId: string;
  count: number | undefined;
  done: number | undefined;
}) {
  if (!count) return null;
  return (
    <span
      data-testid={`subtask-progress-${todoId}`}
      className="shrink-0 text-xs text-[var(--color-muted-foreground)]"
    >
      {done ?? 0}/{count}
    </span>
  );
}

// Delete for one subtask: it asks first, then the row hides at once and the delete waits out the undo window.
function SubtaskDelete({
  todoId,
  todoTitle,
  subtask,
  onHidden,
  onDeleted,
}: {
  todoId: string;
  todoTitle: string;
  subtask: Subtask;
  onHidden: (id: string, hidden: boolean) => void;
  onDeleted: () => Promise<unknown>;
}) {
  const label = `Subtask "${subtask.title}"`;
  const { confirmDelete, dialog } = useConfirmDelete();
  const { remove } = useUndoableDelete({
    label,
    onHide: () => onHidden(subtask.id, true),
    onRestore: () => onHidden(subtask.id, false),
    commit: async () => {
      await api.deleteSubtask(todoId, subtask.id);
      await onDeleted();
    },
  });

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="del"
        title="Delete"
        aria-label={`Delete subtask "${subtask.title}" of "${todoTitle}"`}
        onClick={() =>
          void confirmDelete({ label }).then((ok) => {
            if (ok) remove();
          })
        }
      >
        <Icon name="delete" size={16} />
      </Button>
      {dialog}
    </>
  );
}

export function Subtasks({ todoId, todoTitle }: { todoId: string; todoTitle: string }) {
  const queryClient = useQueryClient();
  const key = subtasksKey(todoId);
  const [newTitle, setNewTitle] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const newInput = useRef<HTMLInputElement>(null);
  const renameInput = useRef<HTMLInputElement>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const query = useQuery({ queryKey: key, queryFn: () => api.listSubtasks(todoId) });
  const items = [...(Array.isArray(query.data) ? query.data : [])].sort((a, b) => a.position - b.position);
  const visible = items.filter((s) => !hidden.has(s.id));
  const doneCount = visible.filter((s) => s.done).length;
  const setRowHidden = (id: string, isHidden: boolean) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (isHidden) next.add(id);
      else next.delete(id);
      return next;
    });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["todos"] });
    return queryClient.invalidateQueries({ queryKey: key });
  };
  const saveFailed = useSaveFailed();
  const fail = (err: Error) => setError(err.message);

  const add = useMutation({
    mutationFn: (title: string) => api.addSubtask(todoId, title),
    onSuccess: () => {
      setNewTitle("");
      return refresh();
    },
    onError: (err, title) => {
      fail(err);
      saveFailed("add the subtask", () => add.mutate(title));
    },
  });
  const update = useMutation({
    mutationFn: (v: { id: string; patch: { title?: string; done?: boolean; position?: number } }) =>
      api.updateSubtask(todoId, v.id, v.patch),
    onMutate: async (v) => {
      setError(null);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Subtask[]>(key);
      if (v.patch.done !== undefined || v.patch.title !== undefined) {
        queryClient.setQueryData<Subtask[]>(key, (old) =>
          (old ?? []).map((s) => (s.id === v.id ? { ...s, ...v.patch } : s)),
        );
      }
      return { previous };
    },
    onError: (err: Error, v, ctx) => {
      queryClient.setQueryData(key, ctx?.previous);
      fail(err);
      saveFailed("update the subtask", () => update.mutate(v));
    },
    onSettled: refresh,
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setError(REQUIRED);
      newInput.current?.focus();
      return;
    }
    add.mutate(trimmed);
  }

  function move(id: string, delta: -1 | 1) {
    const from = items.findIndex((s) => s.id === id);
    moveTo(id, from + delta);
  }

  function moveTo(id: string, to: number) {
    const from = items.findIndex((s) => s.id === id);
    if (from < 0 || to < 0 || to >= items.length || to === from) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    queryClient.setQueryData<Subtask[]>(
      key,
      next.map((s, i) => ({ ...s, position: i })),
    );
    update.mutate({ id, patch: { position: to } });
    setAnnouncement(`Moved subtask "${moved.title}" to position ${to + 1} of ${items.length}`);
  }

  function saveRename(s: Subtask) {
    const trimmed = draft.trim();
    if (!trimmed) {
      setRenameError(REQUIRED);
      renameInput.current?.focus();
      return;
    }
    setRenameError(null);
    setEditing(null);
    if (trimmed !== s.title) update.mutate({ id: s.id, patch: { title: trimmed } });
  }

  return (
    <div data-testid={`subtasks-${todoId}`} className="flex flex-col gap-2 text-sm">
      <p data-testid={`subtasks-progress-${todoId}`} className="m-0 text-xs text-[var(--color-muted-foreground)]">
        {doneCount} of {visible.length} done
      </p>
      {query.isLoading && <ListSkeleton rows={2} label="Loading subtasks" />}
      {query.isError && (
        <ErrorNotice
          title="Could not load the subtasks"
          message="Check your connection, then try again."
          retry={() => void query.refetch()}
        />
      )}
      {!query.isLoading && !query.isError && visible.length === 0 && (
        <EmptyState
          title="No subtasks yet"
          body="Break this todo into smaller steps."
          action={{ label: "Add a subtask", onClick: () => newInput.current?.focus() }}
        />
      )}
      <p role="status" aria-live="polite" data-testid="subtask-live" className="sr-only">
        {announcement}
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {items.map((s, i) => (
          <li
            key={s.id}
            data-testid={`subtask-${s.id}`}
            hidden={hidden.has(s.id)}
            className="flex items-center gap-1"
            onDragOver={(e) => {
              if (dragId) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId) moveTo(dragId, i);
              setDragId(null);
            }}
          >
            <button
              type="button"
              draggable
              data-testid="subtask-drag-handle"
              aria-label={`Drag subtask "${s.title}" of "${todoTitle}" to reorder`}
              className="cursor-grab px-1 text-[var(--color-muted-foreground)]"
              onDragStart={(e) => {
                e.dataTransfer?.setData("text/plain", s.id);
                setDragId(s.id);
              }}
              onDragEnd={() => setDragId(null)}
            >
              ::
            </button>
            <Checkbox
              size="sm"
              aria-label={`Mark subtask "${s.title}" of "${todoTitle}" as done`}
              checked={s.done}
              onChange={() => update.mutate({ id: s.id, patch: { done: !s.done } })}
            />
            {editing === s.id ? (
              <form
                noValidate
                className="min-w-0 flex-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveRename(s);
                }}
              >
                <Field id={`rename-subtask-${s.id}`} label="Subtask title" error={renameError ?? undefined}>
                  <Input
                    ref={renameInput}
                    autoFocus
                    sm
                    className="min-w-0 pointer-coarse:h-11"
                    aria-label={`Subtask title for "${s.title}" of "${todoTitle}"`}
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (e.target.value.trim()) setRenameError(null);
                    }}
                    onBlur={() => {
                      if (draft.trim()) saveRename(s);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        saveRename(s);
                      }
                      if (e.key === "Escape") {
                        setRenameError(null);
                        setEditing(null);
                      }
                    }}
                  />
                </Field>
              </form>
            ) : (
              <>
                <span className={`min-w-0 flex-1 ${s.done ? DONE_CLASS : ""}`}>
                  {s.title}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  title="Rename"
                  aria-label={`Rename subtask "${s.title}" of "${todoTitle}"`}
                  onClick={() => {
                    setDraft(s.title);
                    setRenameError(null);
                    setEditing(s.id);
                  }}
                >
                  <Icon name="edit" size={16} />
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Move up"
              aria-label={`Move subtask "${s.title}" of "${todoTitle}" up`}
              disabled={i === 0}
              onClick={() => move(s.id, -1)}
            >
              <Icon name="keyboard_arrow_up" size={16} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Move down"
              aria-label={`Move subtask "${s.title}" of "${todoTitle}" down`}
              disabled={i === items.length - 1}
              onClick={() => move(s.id, 1)}
            >
              <Icon name="keyboard_arrow_down" size={16} />
            </Button>
            <SubtaskDelete
              todoId={todoId}
              todoTitle={todoTitle}
              subtask={s}
              onHidden={setRowHidden}
              onDeleted={refresh}
            />
          </li>
        ))}
      </ul>
      <form onSubmit={submit} noValidate className="flex items-end gap-1.5 [&_.fld]:text-[13px]">
        <div className="min-w-0 flex-1">
          <Field
            id={`new-subtask-${todoId}`}
            label="New subtask"
            error={error === REQUIRED ? error : undefined}
          >
            <Input
              ref={newInput}
              sm
              aria-label={`New subtask for "${todoTitle}"`}
              placeholder="Subtask title"
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
                if (e.target.value.trim() && error === REQUIRED) setError(null);
              }}
            />
          </Field>
        </div>
        <Button type="submit" variant="secondary" size="sm" aria-label={`Add subtask to "${todoTitle}"`} disabled={add.isPending}>
          Add
        </Button>
      </form>
      {error && error !== REQUIRED && (
        <p role="alert" className="err">
          {error}. Your change was not saved - try again.
        </p>
      )}
    </div>
  );
}

export function SubtasksToggle({ todoId, todoTitle }: { todoId: string; todoTitle: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full space-y-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-label={`${open ? "Hide" : "Show"} subtasks of "${todoTitle}"`}
        onClick={() => setOpen((o) => !o)}
      >
        Subtasks
      </Button>
      {open && <Subtasks todoId={todoId} todoTitle={todoTitle} />}
    </div>
  );
}
