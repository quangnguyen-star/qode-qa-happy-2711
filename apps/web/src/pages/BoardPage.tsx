import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AnnotateControl } from "@/components/Annotation";
import { PlanningFields } from "@/components/PlanningFields";
import { api, type DueTodo, type TodoStatus } from "@/lib/api";

export const BOARD_KEY = ["todos", "board"] as const;

export const COLUMNS: { status: TodoStatus; title: string }[] = [
  { status: "todo", title: "To do" },
  { status: "in_progress", title: "In progress" },
  { status: "done", title: "Done" },
];

// `done` is the source of truth for the Done column.
export function columnOf(t: DueTodo): TodoStatus {
  if (t.done) return "done";
  return t.status && t.status !== "done" ? t.status : "todo";
}

export function columnCards(todos: DueTodo[], status: TodoStatus): DueTodo[] {
  return todos
    .filter((t) => columnOf(t) === status)
    .sort(
      (a, b) =>
        (a.position ?? 0) - (b.position ?? 0) || b.createdAt.localeCompare(a.createdAt),
    );
}

export type MovePlan = { status: TodoStatus; orderedIds: string[]; next: DueTodo[] };

// Drop `id` into column `status`, before `beforeId` (or at the bottom when null).
export function planMove(
  todos: DueTodo[],
  id: string,
  status: TodoStatus,
  beforeId: string | null,
): MovePlan | null {
  const card = todos.find((t) => t.id === id);
  if (!card) return null;
  const rest = columnCards(todos, status).filter((t) => t.id !== id);
  const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
  const index = at < 0 ? rest.length : at;
  const moved: DueTodo = { ...card, status, done: status === "done" };
  const column = [...rest.slice(0, index), moved, ...rest.slice(index)].map((t, i) => ({
    ...t,
    position: i,
  }));
  const ids = new Set(column.map((t) => t.id));
  return {
    status,
    orderedIds: column.map((t) => t.id),
    next: [...todos.filter((t) => !ids.has(t.id)), ...column],
  };
}

function Column({
  status,
  title,
  cards,
  dragId,
  onDragId,
  onDrop,
}: {
  status: TodoStatus;
  title: string;
  cards: DueTodo[];
  dragId: string | null;
  onDragId: (id: string | null) => void;
  onDrop: (id: string, status: TodoStatus, beforeId: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const [newTitle, setNewTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: (t: string) => api.addTodo(t, undefined, undefined, undefined, status),
    onSuccess: () => {
      setNewTitle("");
      return queryClient.invalidateQueries({ queryKey: ["todos"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setError("Title is required");
      return;
    }
    add.mutate(trimmed);
  }

  function dropId(e: React.DragEvent): string | null {
    return e.dataTransfer?.getData("text/plain") || dragId;
  }

  return (
    <section
      data-testid={`board-column-${status}`}
      aria-label={title}
      className="space-y-3 rounded-md border border-[var(--color-input)] p-3"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const id = dropId(e);
        onDragId(null);
        if (id) onDrop(id, status, null);
      }}
    >
      <h2 className="font-medium">{title}</h2>
      <form onSubmit={submit} className="flex gap-2">
        <Input
          aria-label={`New todo title in ${title}`}
          placeholder="Title"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
        />
        <Button type="submit" aria-label={`Add to ${title}`} disabled={add.isPending}>
          Add
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
      {cards.length === 0 ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">No todos</p>
      ) : (
        <ul className="space-y-2">
          {cards.map((t) => (
            <li
              key={t.id}
              data-testid="board-card"
              draggable
              className="space-y-2 rounded-md border border-[var(--color-input)] p-2"
              onDragStart={(e) => {
                e.dataTransfer?.setData("text/plain", t.id);
                onDragId(t.id);
              }}
              onDragEnd={() => onDragId(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const id = dropId(e);
                onDragId(null);
                if (id) onDrop(id, status, t.id);
              }}
            >
              <span className={t.done ? "line-through text-[var(--color-muted-foreground)]" : ""}>
                {t.title}
              </span>
              <select
                aria-label={`Move "${t.title}" to`}
                className="block h-8 rounded-md border border-[var(--color-input)] bg-transparent px-2 text-sm"
                value={status}
                onChange={(e) => onDrop(t.id, e.target.value as TodoStatus, null)}
              >
                {COLUMNS.map((c) => (
                  <option key={c.status} value={c.status}>
                    {c.title}
                  </option>
                ))}
              </select>
              <PlanningFields
                todo={t}
                onSave={async (patch) => {
                  await api.setTodoDates(t.id, patch);
                  await queryClient.invalidateQueries({ queryKey: ["todos"] });
                }}
              />
              <AnnotateControl todoId={t.id} todoTitle={t.title} view="board" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function BoardPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const todos = useQuery({ queryKey: BOARD_KEY, queryFn: () => api.listTodos() });
  const items = todos.data ?? [];

  const move = useMutation({
    mutationFn: (p: MovePlan) => api.moveBoard(p.status, p.orderedIds),
    onMutate: async (p) => {
      setError(null);
      await queryClient.cancelQueries({ queryKey: BOARD_KEY });
      const previous = queryClient.getQueryData<DueTodo[]>(BOARD_KEY);
      queryClient.setQueryData(BOARD_KEY, p.next);
      return { previous };
    },
    onError: (err: Error, _p, ctx) => {
      queryClient.setQueryData(BOARD_KEY, ctx?.previous);
      setError(err.message);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["todos"] }),
  });

  function onDrop(id: string, status: TodoStatus, beforeId: string | null) {
    if (id === beforeId) return;
    const plan = planMove(queryClient.getQueryData<DueTodo[]>(BOARD_KEY) ?? items, id, status, beforeId);
    if (plan) move.mutate(plan);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Board</h1>
        <nav aria-label="View" className="flex gap-2 text-sm">
          <Link href="/" className="underline">
            List
          </Link>
          <span aria-hidden="true">|</span>
          <span aria-current="page" className="font-medium">
            Board
          </span>
        </nav>
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
      {todos.isError && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {todos.error.message}
        </p>
      )}
      {todos.isLoading ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">Loading…</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {COLUMNS.map((c) => (
            <Column
              key={c.status}
              status={c.status}
              title={c.title}
              cards={columnCards(items, c.status)}
              dragId={dragId}
              onDragId={setDragId}
              onDrop={onDrop}
            />
          ))}
        </div>
      )}
    </div>
  );
}
