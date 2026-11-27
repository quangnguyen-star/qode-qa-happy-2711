import type { Todo } from "@scaffold/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

const TODOS_KEY = ["todos"] as const;

export default function HomePage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  const todos = useQuery({ queryKey: TODOS_KEY, queryFn: api.listTodos });

  const onError = (err: Error) => setError(err.message);
  const refresh = () => queryClient.invalidateQueries({ queryKey: TODOS_KEY });

  const add = useMutation({
    mutationFn: api.addTodo,
    onSuccess: () => {
      setTitle("");
      return refresh();
    },
    onError,
  });
  const toggle = useMutation({
    mutationFn: (t: Todo) => api.setTodoDone(t.id, !t.done),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({ mutationFn: api.deleteTodo, onSuccess: refresh, onError });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Title is required");
      return;
    }
    add.mutate(trimmed);
  }

  const items = todos.data ?? [];

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">Todos</h1>
        <form onSubmit={onSubmit} className="flex gap-2">
          <Input
            data-testid="todo-input"
            aria-label="New todo"
            placeholder="What needs doing?"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Button type="submit" disabled={add.isPending}>
            Add
          </Button>
        </form>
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
        ) : items.length === 0 && !todos.isError ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">No todos yet</p>
        ) : (
          <ul className="space-y-2">
            {items.map((t) => (
              <li key={t.id} data-testid="todo-item" className="flex items-center gap-3">
                <input
                  type="checkbox"
                  data-testid="todo-done"
                  aria-label={`Mark "${t.title}" as done`}
                  checked={t.done}
                  onChange={() => toggle.mutate(t)}
                />
                <span className={`flex-1 ${t.done ? "line-through text-[var(--color-muted-foreground)]" : ""}`}>
                  {t.title}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="todo-delete"
                  aria-label={`Delete "${t.title}"`}
                  onClick={() => remove.mutate(t.id)}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
