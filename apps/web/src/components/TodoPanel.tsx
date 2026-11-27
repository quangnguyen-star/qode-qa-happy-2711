import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Attachments } from "@/components/Attachments";
import { NoteEditor } from "@/components/NoteEditor";
import { PlanningFields } from "@/components/PlanningFields";
import { PriorityIcon } from "@/components/PriorityIcon";
import { Subtasks } from "@/components/Subtasks";
import { TagEditor } from "@/components/TagEditor";
import { TodoThread } from "@/components/TodoThread";
import { ApiError, api, type PlanningPatch, type TodoDetail } from "@/lib/api";
import { useTodoPanel } from "@/lib/useTodoPanel";

export const THREAD_MOUNT_TESTID = "todo-thread-mount";
const SCOPE = "details";

export const todoDetailKey = (id: string) => ["todo", id] as const;
export const todoThreadKey = (id: string) => ["todo", id, "thread"] as const;

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-[var(--color-destructive)]">
      {error}
    </p>
  );
}

function TitleField({ todo, onSave }: { todo: TodoDetail; onSave: (title: string) => Promise<unknown> }) {
  const [draft, setDraft] = useState(todo.title);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(todo.title), [todo.title]);

  async function commit() {
    const trimmed = draft.trim();
    if (trimmed === todo.title) {
      setError(null);
      return;
    }
    if (!trimmed) {
      setError("Title is required");
      return;
    }
    setError(null);
    try {
      await onSave(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <div className="space-y-1">
      <Input
        data-testid={`todo-panel-title-${todo.id}`}
        aria-label="Title in details"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <ErrorLine error={error} />
    </div>
  );
}

function StageField({ todo, onSave }: { todo: TodoDetail; onSave: (stageId: string) => Promise<unknown> }) {
  const stages = useQuery({ queryKey: ["stages"], queryFn: () => api.listStages() });
  const [error, setError] = useState<string | null>(null);
  const list = [...(Array.isArray(stages.data) ? stages.data : [])].sort((a, b) => a.position - b.position);
  const current = todo.stageId ?? todo.stage?.id ?? "";

  async function change(stageId: string) {
    setError(null);
    try {
      await onSave(stageId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <div className="space-y-1">
      <select
        data-testid={`todo-panel-stage-${todo.id}`}
        aria-label="Stage in details"
        className="h-9 rounded-md border border-[var(--color-input)] bg-transparent px-2 text-sm"
        value={current}
        onChange={(e) => void change(e.target.value)}
      >
        {current && !list.some((s) => s.id === current) && (
          <option value={current}>{todo.stage?.name ?? "Current stage"}</option>
        )}
        {list.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <ErrorLine error={error} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-medium uppercase tracking-wide text-[var(--color-muted-foreground)]">{label}</h3>
      {children}
    </div>
  );
}

function PanelBody({ todo, onClose }: { todo: TodoDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const readOnly = todo.access === "shared";
  const [tagError, setTagError] = useState<string | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["todos"] }),
      queryClient.invalidateQueries({ queryKey: ["tags"] }),
      queryClient.invalidateQueries({ queryKey: todoDetailKey(todo.id) }),
    ]);
  const saving = <T,>(call: () => Promise<T>) => async () => {
    const result = await call();
    await refresh();
    return result;
  };

  async function saveTags(tags: string[]) {
    setTagError(null);
    try {
      await saving(() => api.setTodoTags(todo.id, tags))();
    } catch (err) {
      setTagError(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <>
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Todo details</h2>
        <Button type="button" variant="ghost" size="sm" data-testid="todo-panel-close" aria-label="Close details" onClick={onClose}>
          Close
        </Button>
      </header>
      {readOnly && (
        <p data-testid="todo-panel-readonly" className="text-sm text-[var(--color-muted-foreground)]">
          Shared with you. Read-only.
        </p>
      )}
      <fieldset disabled={readOnly} className="min-w-0 space-y-4 border-0 p-0">
        <Field label="Title">
          <TitleField todo={todo} onSave={(title) => saving(() => api.setTodoTitle(todo.id, title))()} />
        </Field>
        <Field label="Description">
          <NoteEditor
            key={`${todo.id}:${todo.note ?? ""}`}
            todo={todo}
            inline
            scope={SCOPE}
            onSave={(note) => saving(() => api.setTodoNote(todo.id, note))()}
          />
        </Field>
        <Field label="Stage">
          <StageField todo={todo} onSave={(stageId) => saving(() => api.setTodoStage(todo.id, stageId))()} />
        </Field>
        <Field label="Priority">
          <PriorityIcon todoId={todo.id} title={todo.title} priority={todo.priority} scope={SCOPE} />
        </Field>
        <Field label="Tags">
          <TagEditor title={todo.title} tags={todo.tags ?? []} scope={SCOPE} onChange={(tags) => void saveTags(tags)} />
          <ErrorLine error={tagError} />
        </Field>
        <Field label="Schedule and effort">
          <PlanningFields
            todo={todo}
            scope={SCOPE}
            onSave={(patch: PlanningPatch) => saving(() => api.setTodoDates(todo.id, patch))()}
          />
        </Field>
        <Field label="Subtasks">
          {readOnly ? (
            <ul data-testid={`todo-panel-subtasks-${todo.id}`} className="space-y-1 text-sm">
              {(todo.subtasks ?? []).map((s) => (
                <li key={s.id} className={s.done ? "line-through text-[var(--color-muted-foreground)]" : ""}>
                  {s.title}
                </li>
              ))}
            </ul>
          ) : (
            <Subtasks todoId={todo.id} todoTitle={`${todo.title} in ${SCOPE}`} />
          )}
        </Field>
        <Field label="Attachments">
          <Attachments todoId={todo.id} attachments={todo.attachments ?? []} scope={SCOPE} onChange={() => void refresh()} />
        </Field>
      </fieldset>
      <Field label="Progress">
        <p data-testid={`todo-panel-actual-end-${todo.id}`} className="text-sm">
          Actual end: {todo.endDate ?? "Not finished"}
        </p>
        <p data-testid={`todo-panel-annotations-${todo.id}`} className="text-sm">
          Annotations: {todo.annotationCount}
        </p>
      </Field>
      <section
        data-testid={THREAD_MOUNT_TESTID}
        aria-label="Thread"
        className="space-y-2 border-t border-[var(--color-input)] pt-4"
      >
        <TodoThread todoId={todo.id} access={todo.access} />
      </section>
    </>
  );
}

// The title of a row, card or bar as a real button: the keyboard and screen-reader way to open the panel,
// and the element focus returns to when it closes.
export function OpenTodoButton({
  todoId,
  title,
  className,
}: {
  todoId: string;
  title: string;
  className?: string;
}) {
  const { open } = useTodoPanel();
  return (
    <button
      type="button"
      data-testid={`open-todo-${todoId}`}
      data-open-todo={todoId}
      aria-label={`Open details for "${title}"`}
      className={`min-w-0 text-left ${className ?? ""}`}
      onClick={(e) => open(todoId, e.currentTarget)}
    >
      {title}
    </button>
  );
}

// Side panel for the todo named by ?todo=<id>. Mounted once per page; renders nothing without the param.
export function TodoPanel() {
  const { openId, close } = useTodoPanel();
  const detail = useQuery({
    queryKey: todoDetailKey(openId ?? ""),
    queryFn: () => api.getTodoDetail(openId as string),
    enabled: openId !== null,
    retry: false,
  });

  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-label^="Full-size image"]')) return;
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openId, close]);

  if (!openId) return null;

  const notFound = detail.error instanceof ApiError && detail.error.status === 404;

  return (
    <aside
      role="dialog"
      aria-label="Todo details"
      data-testid="todo-panel"
      className="fixed inset-y-0 right-0 z-40 w-full max-w-md space-y-4 overflow-y-auto border-l border-[var(--color-input)] bg-[var(--color-background)] p-4 shadow-lg"
    >
      {detail.isLoading ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">Loading…</p>
      ) : detail.isError || !detail.data ? (
        <div className="space-y-3">
          <p role={notFound ? undefined : "alert"} className="text-sm">
            {notFound ? "Todo not found" : (detail.error as Error | null)?.message ?? "Todo not found"}
          </p>
          <Button type="button" variant="ghost" size="sm" data-testid="todo-panel-close" aria-label="Close details" onClick={close}>
            Close
          </Button>
        </div>
      ) : (
        <PanelBody todo={detail.data} onClose={close} />
      )}
    </aside>
  );
}
