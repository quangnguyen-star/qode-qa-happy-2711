import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Note } from "@/components/Note";
import { api, type SharedList } from "@/lib/api";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { useTodoPanel } from "@/lib/useTodoPanel";

export default function SharedWithMePage() {
  const panel = useTodoPanel();
  const [open, setOpen] = useState<SharedList | null>(null);
  const lists = useQuery({ queryKey: ["shared-lists"], queryFn: api.sharedLists });
  const todos = useQuery({
    queryKey: ["shared-lists", open?.id, "todos"],
    queryFn: () => api.sharedListTodos(open?.id as string),
    enabled: open !== null,
  });
  const items = Array.isArray(lists.data) ? lists.data : [];
  const todoItems = Array.isArray(todos.data) ? todos.data : [];

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">Shared with me</h1>
        {lists.isError && (
          <p role="alert" className="text-sm text-[var(--color-destructive)]">
            {lists.error.message}
          </p>
        )}
        {lists.isLoading ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">Loading…</p>
        ) : items.length === 0 && !lists.isError ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">Nothing has been shared with you yet</p>
        ) : (
          <ul className="space-y-2">
            {items.map((l) => (
              <li key={l.id} data-testid="shared-list-item" className="flex items-center gap-3">
                <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(l)}>
                  {l.name}
                </Button>
                <span className="text-sm text-[var(--color-muted-foreground)]">{l.ownerEmail}</span>
              </li>
            ))}
          </ul>
        )}
        {open && (
          <section aria-label={`Todos in ${open.name}`} className="space-y-2">
            <h2 className="text-lg font-medium">{open.name}</h2>
            {todos.isError && (
              <p role="alert" className="text-sm text-[var(--color-destructive)]">
                {todos.error.message}
              </p>
            )}
            {todos.isLoading ? (
              <p className="text-sm text-[var(--color-muted-foreground)]">Loading…</p>
            ) : todoItems.length === 0 && !todos.isError ? (
              <p className="text-sm text-[var(--color-muted-foreground)]">No todos in this list</p>
            ) : (
              <ul className="space-y-1">
                {todoItems.map((t) => (
                  <li key={t.id} data-testid="shared-todo-item" className="space-y-1" {...panel.rowProps(t.id)}>
                    <div className="flex items-center gap-3">
                      <OpenTodoButton
                        todoId={t.id}
                        title={t.title}
                        className={`flex-1 ${t.done ? "line-through text-[var(--color-muted-foreground)]" : ""}`}
                      />
                      {t.done && <span className="text-sm text-[var(--color-muted-foreground)]">Done</span>}
                    </div>
                    {t.note && <Note source={t.note} />}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <TodoPanel />
      </CardContent>
    </Card>
  );
}
