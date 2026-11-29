import { useQuery } from "@tanstack/react-query";
import { DONE_CLASS } from "@/lib/done";
import { useId, useState } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Icon } from "@/components/ui/icon";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Note } from "@/components/Note";
import { api, type SharedList } from "@/lib/api";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { useTodoPanel } from "@/lib/useTodoPanel";
import "./shared.css";

const todoCount = (n: number) => `${n} ${n === 1 ? "todo" : "todos"}`;

// One accordion row. Its todos are fetched as soon as the row mounts: the "{n} todos" count is not on the shared list
// itself, and the expanded section reads the same query, so opening a row costs no second request.
function SharedRow({ list, open, onToggle }: { list: SharedList; open: boolean; onToggle: () => void }) {
  const panel = useTodoPanel();
  const sectionId = useId();
  const todos = useQuery({
    queryKey: ["shared-lists", list.id, "todos"],
    queryFn: () => api.sharedListTodos(list.id),
  });
  const todoItems = Array.isArray(todos.data) ? todos.data : [];

  return (
    <li data-testid="shared-list-item" className="flex flex-col gap-4">
      <button
        type="button"
        className="sh-row"
        aria-expanded={open}
        aria-controls={open ? sectionId : undefined}
        onClick={onToggle}
      >
        <Icon name="checklist" className="text-[var(--color-primary)]" />
        <span className="sh-t">
          <b>{list.name}</b> <span className="small">Shared by {list.ownerEmail}</span>
        </span>{" "}
        {Array.isArray(todos.data) && (
          <span className="text-xs text-[var(--color-muted-foreground)]">{todoCount(todoItems.length)}</span>
        )}
        <Icon name={open ? "keyboard_arrow_up" : "keyboard_arrow_down"} />
      </button>
      {open && (
        <section id={sectionId} aria-label={`Todos in ${list.name}`} className="flex flex-col gap-2">
          {todos.isError && (
            <ErrorNotice
              message="We could not load the todos in this list. Check your connection and try again."
              retry={() => void todos.refetch()}
            />
          )}
          {todos.isLoading ? (
            <ListSkeleton rows={3} label="Loading todos" />
          ) : todoItems.length === 0 && !todos.isError ? (
            <p className="item text-[var(--color-muted-foreground)]">No todos in this list</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {todoItems.map((t) => (
                <li key={t.id} data-testid="shared-todo-item" className="item flex flex-col gap-1" {...panel.rowProps(t.id)}>
                  <div className="flex items-center gap-3">
                    <OpenTodoButton
                      todoId={t.id}
                      title={t.title}
                      className={`flex-1 ${t.done ? DONE_CLASS : ""}`}
                    />
                    {t.done && <span className="text-[var(--color-muted-foreground)]">Done</span>}
                  </div>
                  {t.note && <Note source={t.note} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </li>
  );
}

export default function SharedWithMePage() {
  const [openId, setOpenId] = useState<string | null>(null);
  const lists = useQuery({ queryKey: ["shared-lists"], queryFn: api.sharedLists });
  const items = Array.isArray(lists.data) ? lists.data : [];

  // The panel sits outside the card: under Glass the card's backdrop filter would become the containing block of the
  // panel's fixed positioning.
  return (
    <>
      <div className="card">
        <h1 className="h text-2xl font-semibold tracking-[-0.01em]">Shared with me</h1>
        {lists.isError && (
          <ErrorNotice
            message="We could not load the lists shared with you. Check your connection and try again."
            retry={() => void lists.refetch()}
          />
        )}
        {lists.isLoading ? (
          <ListSkeleton rows={3} label="Loading shared lists" />
        ) : items.length === 0 && !lists.isError ? (
          <EmptyState
            title="Nothing has been shared with you yet"
            body="When someone shares a list with your email address it appears here. You can share your own lists from the list view."
            action={{ label: "Go to my lists", href: "/" }}
          />
        ) : (
          <ul className="flex flex-col gap-4">
            {items.map((l) => (
              <SharedRow
                key={l.id}
                list={l}
                open={openId === l.id}
                onToggle={() => setOpenId(openId === l.id ? null : l.id)}
              />
            ))}
          </ul>
        )}
      </div>
      <TodoPanel />
    </>
  );
}
