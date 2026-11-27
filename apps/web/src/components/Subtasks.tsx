import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Subtask } from "@/lib/api";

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

export function Subtasks({ todoId, todoTitle }: { todoId: string; todoTitle: string }) {
  const queryClient = useQueryClient();
  const key = subtasksKey(todoId);
  const [newTitle, setNewTitle] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({ queryKey: key, queryFn: () => api.listSubtasks(todoId) });
  const items = [...(Array.isArray(query.data) ? query.data : [])].sort((a, b) => a.position - b.position);
  const doneCount = items.filter((s) => s.done).length;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["todos"] });
    return queryClient.invalidateQueries({ queryKey: key });
  };
  const fail = (err: Error) => setError(err.message);

  const add = useMutation({
    mutationFn: (title: string) => api.addSubtask(todoId, title),
    onSuccess: () => {
      setNewTitle("");
      return refresh();
    },
    onError: fail,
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
    onError: (err: Error, _v, ctx) => {
      queryClient.setQueryData(key, ctx?.previous);
      fail(err);
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteSubtask(todoId, id),
    onSuccess: refresh,
    onError: fail,
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setError("Subtask title is required");
      return;
    }
    add.mutate(trimmed);
  }

  function move(id: string, delta: -1 | 1) {
    const from = items.findIndex((s) => s.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    queryClient.setQueryData<Subtask[]>(
      key,
      next.map((s, i) => ({ ...s, position: i })),
    );
    update.mutate({ id, patch: { position: to } });
  }

  function saveRename(s: Subtask) {
    const trimmed = draft.trim();
    setEditing(null);
    if (trimmed && trimmed !== s.title) update.mutate({ id: s.id, patch: { title: trimmed } });
  }

  return (
    <div data-testid={`subtasks-${todoId}`} className="space-y-2 text-sm">
      <p data-testid={`subtasks-progress-${todoId}`} className="text-[var(--color-muted-foreground)]">
        {doneCount} of {items.length} done
      </p>
      {query.isError && (
        <p role="status" className="text-[var(--color-destructive)]">
          {query.error.message}
        </p>
      )}
      <ul className="space-y-1">
        {items.map((s, i) => (
          <li key={s.id} data-testid={`subtask-${s.id}`} className="flex flex-wrap items-center gap-1">
            <input
              type="checkbox"
              aria-label={`Mark subtask "${s.title}" of "${todoTitle}" as done`}
              checked={s.done}
              onChange={() => update.mutate({ id: s.id, patch: { done: !s.done } })}
            />
            {editing === s.id ? (
              <Input
                autoFocus
                className="h-7 flex-1"
                aria-label={`Subtask title for "${s.title}" of "${todoTitle}"`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => saveRename(s)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveRename(s);
                  if (e.key === "Escape") setEditing(null);
                }}
              />
            ) : (
              <>
                <span className={`flex-1 ${s.done ? "line-through text-[var(--color-muted-foreground)]" : ""}`}>
                  {s.title}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Rename subtask "${s.title}" of "${todoTitle}"`}
                  onClick={() => {
                    setDraft(s.title);
                    setEditing(s.id);
                  }}
                >
                  Rename
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Move subtask "${s.title}" of "${todoTitle}" up`}
              disabled={i === 0}
              onClick={() => move(s.id, -1)}
            >
              Up
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Move subtask "${s.title}" of "${todoTitle}" down`}
              disabled={i === items.length - 1}
              onClick={() => move(s.id, 1)}
            >
              Down
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Delete subtask "${s.title}" of "${todoTitle}"`}
              onClick={() => remove.mutate(s.id)}
            >
              Delete
            </Button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} noValidate className="flex gap-2">
        <Input
          aria-label={`New subtask for "${todoTitle}"`}
          placeholder="Subtask title"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
        />
        <Button type="submit" aria-label={`Add subtask to "${todoTitle}"`} disabled={add.isPending}>
          Add
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-[var(--color-destructive)]">
          {error}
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
