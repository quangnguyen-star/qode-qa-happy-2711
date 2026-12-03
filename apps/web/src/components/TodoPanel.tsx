import { formatDate } from "@/lib/format";
import { DONE_CLASS } from "@/lib/done";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Attachments } from "@/components/Attachments";
import { DueChip } from "@/components/DueChip";
import { NoteEditor } from "@/components/NoteEditor";
import { PlanningFields } from "@/components/PlanningFields";
import { PriorityIcon } from "@/components/PriorityIcon";
import { Subtasks } from "@/components/Subtasks";
import { TagEditor } from "@/components/TagEditor";
import { TodoThread } from "@/components/TodoThread";
import { ApiError, api, type PlanningPatch, type TodoDetail } from "@/lib/api";
import { PanelSaveProvider, useAutoCommit, useSaveTracker, useTodoPanel, type SaveStatus } from "@/lib/useTodoPanel";
import { useConfirmDone } from "@/lib/confirm-done";
import "./todo-panel.css";

export const THREAD_MOUNT_TESTID = "todo-thread-mount";
const SCOPE = "details";
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const TITLE_REQUIRED = "Title is required";
// Full screen is a reading preference, so it is remembered per browser rather than per todo.
const FULL_KEY = "todo-panel:full";

function readFull(): boolean {
  try {
    return localStorage.getItem(FULL_KEY) === "1";
  } catch {
    return false;
  }
}

function writeFull(on: boolean) {
  try {
    if (on) localStorage.setItem(FULL_KEY, "1");
    else localStorage.removeItem(FULL_KEY);
  } catch {
    // private mode or blocked storage: the choice lasts for this page only
  }
}

export const todoDetailKey = (id: string) => ["todo", id] as const;
export const todoThreadKey = (id: string) => ["todo", id, "thread"] as const;

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="err">
      {error}
    </p>
  );
}

function TitleField({ todo, onSave }: { todo: TodoDetail; onSave: (title: string) => Promise<unknown> }) {
  const [draft, setDraft] = useState(todo.title);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef<string | null>(null);
  const fieldId = useId();
  useEffect(() => {
    sent.current = null;
    setDraft(todo.title);
  }, [todo.title]);

  // A failed save is reported by the panel (message and Retry); the draft stays as typed.
  async function commitDraft(): Promise<boolean> {
    const trimmed = draft.trim();
    if (trimmed === todo.title) {
      setError(null);
      return true;
    }
    if (!trimmed) {
      setError(TITLE_REQUIRED);
      return false;
    }
    setError(null);
    if (sent.current === trimmed) return true;
    sent.current = trimmed;
    try {
      await onSave(trimmed);
      return true;
    } catch {
      sent.current = null;
      return false;
    }
  }
  const { touch, flush } = useAutoCommit(commitDraft);

  return (
    <Field id={`${fieldId}-title`} label="Title" error={error ?? undefined}>
      <Input
        data-testid={`todo-panel-title-${todo.id}`}
        aria-label="Title in details"
        className="pointer-coarse:h-11"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          touch();
        }}
        onBlur={() => void flush()}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </Field>
  );
}

function StageField({ todo, onSave }: { todo: TodoDetail; onSave: (stageId: string) => Promise<unknown> }) {
  const stages = useQuery({ queryKey: ["stages"], queryFn: () => api.listStages() });
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const list = [...(Array.isArray(stages.data) ? stages.data : [])].sort((a, b) => a.position - b.position);
  const current = todo.stageId ?? todo.stage?.id ?? "";
  const { confirmDone, dialog } = useConfirmDone();

  async function change(stageId: string) {
    setError(null);
    const target = list.find((s) => s.id === stageId);
    if (target?.category === "done" && todo.stage?.category !== "done" && !(await confirmDone(todo, () => void onSave(current).catch(() => undefined)))) return;
    try {
      await onSave(stageId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <>
      <Field id={`${fieldId}-stage`} label="Stage">
        <select
          data-testid={`todo-panel-stage-${todo.id}`}
          aria-label="Stage in details"
          className="inp w-full pointer-coarse:h-11"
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
      </Field>
      {dialog}
      <ErrorLine error={error} />
    </>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="tp-sec">
      <h3>{label}</h3>
      {children}
    </section>
  );
}

// Idle, the line says how saving works, so nobody hunts for a Save button that is not there.
const STATUS_TEXT: Record<SaveStatus, string> = { idle: "Changes save automatically", saving: "Saving…", saved: "Saved", error: "" };

function PanelBody({
  todo,
  onClose,
  flushRef,
  full,
  onToggleFull,
}: {
  todo: TodoDetail;
  onClose: () => void;
  flushRef: MutableRefObject<() => Promise<boolean>>;
  full: boolean;
  onToggleFull: () => void;
}) {
  const queryClient = useQueryClient();
  const readOnly = todo.access === "shared";
  const { status, message, track, retry, register, flushAll } = useSaveTracker();

  useEffect(() => {
    flushRef.current = flushAll;
    return () => {
      flushRef.current = async () => true;
    };
  }, [flushRef, flushAll]);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["todos"] }),
      queryClient.invalidateQueries({ queryKey: ["tags"] }),
      queryClient.invalidateQueries({ queryKey: todoDetailKey(todo.id) }),
    ]);
  const saving = <T,>(key: string, call: () => Promise<T>) => () =>
    track(key, async () => {
      const result = await call();
      await refresh();
      return result;
    });

  async function saveTags(tags: string[]) {
    try {
      await saving("tags", () => api.setTodoTags(todo.id, tags))();
    } catch {
      // reported by the panel's save status and Retry
    }
  }

  const title = <TitleField todo={todo} onSave={(t) => saving("title", () => api.setTodoTitle(todo.id, t))()} />;
  const note = (
    <NoteEditor
      key={`${todo.id}:${todo.note ?? ""}`}
      todo={todo}
      scope={SCOPE}
      onSave={(n) => saving("note", () => api.setTodoNote(todo.id, n))()}
    />
  );
  const stage = <StageField todo={todo} onSave={(stageId) => saving("stage", () => api.setTodoStage(todo.id, stageId))()} />;
  const priority = (
    <Section label="Priority">
      <PriorityIcon todoId={todo.id} title={todo.title} priority={todo.priority} scope={SCOPE} showLabel />
    </Section>
  );
  const tags = (
    <Section label="Tags">
      <TagEditor title={todo.title} tags={todo.tags ?? []} scope={SCOPE} onChange={(next) => void saveTags(next)} />
    </Section>
  );
  const schedule = (
    <Section label="Schedule and effort">
      <PlanningFields
        todo={todo}
        scope={SCOPE}
        quietSaveErrors
        onSave={(patch: PlanningPatch) => saving("planning", () => api.setTodoDates(todo.id, patch))()}
      />
    </Section>
  );
  const subtasks = (
    <Section label="Subtasks">
      {readOnly ? (
        <ul data-testid={`todo-panel-subtasks-${todo.id}`} className="m-0 flex list-none flex-col gap-1 break-words p-0 text-sm">
          {(todo.subtasks ?? []).map((st) => (
            <li key={st.id} className={st.done ? DONE_CLASS : ""}>
              {st.title}
            </li>
          ))}
        </ul>
      ) : (
        <Subtasks todoId={todo.id} todoTitle={`${todo.title} in ${SCOPE}`} />
      )}
    </Section>
  );
  const attachments = (
    <Section label="Attachments">
      <Attachments todoId={todo.id} attachments={todo.attachments ?? []} scope={SCOPE} onChange={() => void refresh()} />
    </Section>
  );
  const progress = (
    <Section label="Progress">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <DueChip todo={todo} />
        <span data-testid={`todo-panel-actual-end-${todo.id}`}>
          Actual end: {formatDate(todo.endDate) || "Not finished"}
        </span>
        <span data-testid={`todo-panel-annotations-${todo.id}`}>Annotations: {todo.annotationCount}</span>
      </div>
    </Section>
  );
  const thread = (
    <section data-testid={THREAD_MOUNT_TESTID} aria-label="Thread" className="tp-thread">
      <TodoThread todoId={todo.id} access={todo.access} />
    </section>
  );

  return (
    <PanelSaveProvider value={register}>
      <header className="tp-head">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 id="todo-panel-heading" className="h tp-title">Todo details</h2>
          <span role="status" aria-live="polite" data-testid="todo-panel-save-status" data-state={status} className="tp-small tp-save">
            {readOnly && status === "idle" ? "" : STATUS_TEXT[status]}
          </span>
        </div>
        <div className="tp-head-actions">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid="todo-panel-full"
            className="tp-full-toggle"
            aria-label="Full screen"
            aria-pressed={full}
            title={full ? "Exit full screen" : "Full screen"}
            onClick={async () => {
              // The layouts mount the fields afresh, so a draft in progress is saved first.
              if (await flushAll()) onToggleFull();
            }}
          >
            <Icon name={full ? "close_fullscreen" : "open_in_full"} size={16} />
          </Button>
          <Button type="button" variant="ghost" size="icon" data-testid="todo-panel-close" aria-label="Close details" title="Close" onClick={onClose}>
            <Icon name="close" size={16} />
          </Button>
        </div>
      </header>
      {status === "error" && (
        <div role="alert" data-testid="todo-panel-save-error" className="flex items-center justify-between gap-2 text-sm text-[var(--color-destructive)]">
          <span>Could not save{message ? `: ${message}` : ""}. Your edit is kept.</span>
          <Button type="button" variant="secondary" size="sm" data-testid="todo-panel-save-retry" onClick={() => void retry()}>
            Retry
          </Button>
        </div>
      )}
      {readOnly && (
        <p data-testid="todo-panel-readonly" className="text-sm text-[var(--color-muted-foreground)]">
          Shared with you. Read-only.
        </p>
      )}
      {full ? (
        <div className="tp-full">
          <div className="tp-col">
            <fieldset disabled={readOnly} className="tp-fields">
              {title}
              {note}
              {subtasks}
              {attachments}
            </fieldset>
            {thread}
          </div>
          <div className="tp-col tp-col-side">
            <fieldset disabled={readOnly} className="tp-fields">
              {stage}
              {priority}
              {tags}
              {schedule}
            </fieldset>
            {progress}
          </div>
        </div>
      ) : (
        <>
          <fieldset disabled={readOnly} className="tp-fields">
            {title}
            {note}
            {stage}
            {priority}
            {tags}
            {schedule}
            {subtasks}
            {attachments}
          </fieldset>
          {progress}
          {thread}
        </>
      )}
    </PanelSaveProvider>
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

  const panelRef = useRef<HTMLElement>(null);
  const flushRef = useRef<() => Promise<boolean>>(async () => true);
  const [full, setFull] = useState(readFull);
  const toggleFull = useCallback(() => {
    setFull((on) => {
      writeFull(!on);
      return !on;
    });
  }, []);

  // Close only once pending edits are saved; a failed save keeps the panel open with its error and Retry.
  const requestClose = useCallback(async () => {
    if (await flushRef.current()) close();
  }, [close]);

  // On window, after every document listener: a modal (the delete confirmation) or a menu that takes Esc has
  // already handled it and set defaultPrevented, so one press never closes both it and the panel.
  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-label^="Full-size image"]')) return;
      void requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId, requestClose]);

  useEffect(() => {
    if (openId) panelRef.current?.focus();
  }, [openId]);

  if (!openId) return null;

  const notFound = detail.error instanceof ApiError && detail.error.status === 404;

  // Keep Tab and Shift+Tab inside the panel while it is open.
  function trapFocus(e: ReactKeyboardEvent<HTMLElement>) {
    if (e.key !== "Tab" || e.defaultPrevented || !panelRef.current) return;
    const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => !el.closest("[hidden]"),
    );
    if (focusable.length === 0) {
      e.preventDefault();
      panelRef.current.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <aside
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Todo details"
      tabIndex={-1}
      data-testid="todo-panel"
      onKeyDown={trapFocus}
      className={full ? "todo-panel is-full" : "todo-panel"}
    >
      {detail.isLoading ? (
        <div role="status" aria-busy="true" aria-label="Loading todo details" className="space-y-4">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-2/3" />
        </div>
      ) : detail.isError || !detail.data ? (
        <div className="space-y-3">
          <ErrorNotice
            title={notFound || !detail.isError ? "Todo not found" : "Could not load this todo"}
            message={
              notFound || !detail.isError
                ? "It may have been deleted. Close this panel and pick another todo."
                : "Check your connection, then try again."
            }
            retry={notFound || !detail.isError ? undefined : () => void detail.refetch()}
          />
          <Button type="button" variant="secondary" size="sm" data-testid="todo-panel-close" aria-label="Close details" onClick={close}>
            Close
          </Button>
        </div>
      ) : (
        <PanelBody
          todo={detail.data}
          onClose={() => void requestClose()}
          flushRef={flushRef}
          full={full}
          onToggleFull={toggleFull}
        />
      )}
    </aside>
  );
}
