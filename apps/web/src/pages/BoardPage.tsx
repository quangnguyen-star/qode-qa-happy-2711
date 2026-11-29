import { useToast } from "@/components/ui/toast";
import { DONE_CLASS } from "@/lib/done";
import { useDraft } from "@/lib/drafts";
import { TODO_ADD_FAILED, TODO_MOVE_FAILED } from "@/lib/messages";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AnnotateControl } from "@/components/Annotation";
import { PriorityIcon } from "@/components/PriorityIcon";
import { SubtaskProgress, SubtasksToggle } from "@/components/Subtasks";
import { DueChip } from "@/components/DueChip";
import { dueState } from "@/lib/due";
import { FilterBar } from "@/components/FilterBar";
import { SortMenu } from "@/components/SortMenu";
import { SavedFilters } from "@/components/SavedFilters";
import { useTodoFilters } from "@/lib/useTodoFilters";
import { PlanningFields } from "@/components/PlanningFields";
import { api, type DueTodo, type Stage } from "@/lib/api";
import { isDoneTodo, stageIdOf } from "@/lib/stage";
import { useConfirmDone } from "@/lib/confirm-done";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { markDragged, useTodoPanel } from "@/lib/useTodoPanel";

export const BOARD_KEY = ["todos", "board"] as const;
export const STAGES_KEY = ["stages"] as const;

// With `sorted`, the server's order is kept as the display order; stored positions are untouched.
export function columnCards(todos: DueTodo[], stageId: string, sorted = false): DueTodo[] {
  const column = todos.filter((t) => stageIdOf(t) === stageId);
  if (sorted) return column;
  return column.sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0) || b.createdAt.localeCompare(a.createdAt),
  );
}

export type MovePlan = { stageId: string; orderedIds: string[]; next: DueTodo[] };

// Drop `id` into stage `target`, before `beforeId` (or at the bottom when null).
export function planMove(
  todos: DueTodo[],
  id: string,
  target: Stage,
  beforeId: string | null,
): MovePlan | null {
  const card = todos.find((t) => t.id === id);
  if (!card) return null;
  const rest = columnCards(todos, target.id).filter((t) => t.id !== id);
  const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
  const index = at < 0 ? rest.length : at;
  const moved: DueTodo = {
    ...card,
    stageId: target.id,
    stage: { id: target.id, name: target.name, color: target.color, category: target.category },
    done: target.category === "done",
  };
  const column = [...rest.slice(0, index), moved, ...rest.slice(index)].map((t, i) => ({
    ...t,
    position: i,
  }));
  const ids = new Set(column.map((t) => t.id));
  return {
    stageId: target.id,
    orderedIds: column.map((t) => t.id),
    next: [...todos.filter((t) => !ids.has(t.id)), ...column],
  };
}

export function MoveMenu({
  title,
  current,
  stages,
  onMove,
}: {
  title: string;
  current: string;
  stages: Stage[];
  onMove: (stageId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const targets = stages.filter((c) => c.id !== current);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setOpen(false);
      wrapRef.current?.querySelector<HTMLButtonElement>("button[aria-haspopup]")?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div ref={wrapRef} className="relative" onKeyDown={onKeyDown}>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Move "${title}" to`}
        onClick={() => setOpen((o) => !o)}
      >
        Move
      </Button>
      {open && (
        <div
          role="menu"
          aria-label={`Move "${title}" to`}
          className="absolute left-0 z-30 mt-1 min-w-36 rounded-[var(--r-sm)] border border-[var(--color-input)] bg-[var(--frame-solid)] p-1 shadow-md"
        >
          {targets.map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="menuitem"
              autoFocus={i === 0}
              className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-[var(--color-muted)] pointer-coarse:min-h-11"
              onClick={() => {
                setOpen(false);
                onMove(c.id);
              }}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Column({
  hiddenOnMobile,
  stage,
  stages,
  cards,
  dragId,
  onDragId,
  onDrop,
}: {
  hiddenOnMobile: boolean;
  stage: Stage;
  stages: Stage[];
  cards: DueTodo[];
  dragId: string | null;
  onDragId: (id: string | null) => void;
  onDrop: (id: string, stageId: string, beforeId: string | null) => void | Promise<void>;
}) {
  const title = stage.name;
  const queryClient = useQueryClient();
  const panel = useTodoPanel();
  const toast = useToast();
  const [newTitle, setNewTitle] = useDraft(`add-todo:board:${stage.id}`);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const add = useMutation({
    mutationFn: (t: string) => api.addTodo(t, undefined, undefined, undefined, stage.id),
    onSuccess: () => {
      setNewTitle("");
      setAdding(false);
      return queryClient.invalidateQueries({ queryKey: ["todos"] });
    },
    onError: (err: Error) => {
      setError(err.message);
      toast.show({ message: TODO_ADD_FAILED, tone: "error" });
    },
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
      data-testid={`board-column-${stage.id}`}
      aria-label={title}
      id={`board-panel-${stage.id}`}
      className={`${hiddenOnMobile ? "hidden md:block" : ""} card min-w-0 space-y-3 border border-[var(--line)] border-t-4 p-3`}
      style={{ borderTopColor: stage.color }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const id = dropId(e);
        onDragId(null);
        if (id) void onDrop(id, stage.id, null);
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">
          {title} <span className="text-sm font-normal text-[var(--color-muted-foreground)]">{cards.length}</span>
        </h2>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={`Add to ${title}`}
          aria-expanded={adding}
          onClick={() => (adding ? titleRef.current?.focus() : setAdding(true))}
        >
          + Add
        </Button>
      </div>
      {adding ? (
        <form onSubmit={submit} noValidate className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Field id={`new-todo-${stage.id}`} label={`New todo title in ${title}`} error={error ?? undefined}>
              <Input
                ref={titleRef}
                autoFocus
                placeholder="Title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setAdding(false);
                }}
              />
            </Field>
          </div>
          <Button
            type="submit"
            variant="secondary"
            aria-label={`Create in ${title}`}
            disabled={add.isPending}
            className="mt-6"
          >
            Create
          </Button>
        </form>
      ) : null}
      {cards.length === 0 ? (
        <EmptyState
          title="No todos"
          body={`Nothing in ${title} yet.`}
          action={{ label: "Add a todo", onClick: () => setAdding(true) }}
        />
      ) : (
        <ul className="space-y-2">
          {cards.map((t) => (
            <li
              key={t.id}
              data-testid="board-card"
              draggable
              className={`space-y-1 rounded-[var(--r-sm)] border border-[var(--line)] p-2 ${dueState(t).kind === "overdue" ? "border-l-[3px] border-l-[var(--color-destructive)]" : ""}`}
              {...panel.rowProps(t.id)}
              onDragStart={(e) => {
                markDragged();
                e.dataTransfer?.setData("text/plain", t.id);
                onDragId(t.id);
              }}
              onDragEnd={() => {
                markDragged();
                onDragId(null);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const id = dropId(e);
                onDragId(null);
                if (id) void onDrop(id, stage.id, t.id);
              }}
            >
              <div className="flex items-center gap-2">
                <PriorityIcon todoId={t.id} title={t.title} priority={t.priority} />
                <OpenTodoButton
                  todoId={t.id}
                  title={t.title}
                  className={isDoneTodo(t) ? DONE_CLASS : ""}
                />
                <SubtaskProgress todoId={t.id} count={t.subtaskCount} done={t.subtasksDone} />
              </div>
              <DueChip todo={t} />
              <div className="flex flex-wrap items-center gap-2">
                <MoveMenu
                  title={t.title}
                  current={stage.id}
                  stages={stages}
                  onMove={(stageId) => void onDrop(t.id, stageId, null)}
                />
                <AnnotateControl todoId={t.id} todoTitle={t.title} view="board" />
                <SubtasksToggle todoId={t.id} todoTitle={t.title} />
              </div>
              <PlanningFields
                todo={t}
                onSave={async (patch) => {
                  await api.setTodoDates(t.id, patch);
                  await queryClient.invalidateQueries({ queryKey: ["todos"] });
                }}
              />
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
  const [tab, setTab] = useState<string | null>(null);
  const f = useTodoFilters();
  const boardKey = [...BOARD_KEY, f.filters];
  const todos = useQuery({ queryKey: boardKey, queryFn: () => api.listTodos(f.filters) });
  const tagsQuery = useQuery({ queryKey: ["tags"], queryFn: api.listTags });
  const allTags = Array.isArray(tagsQuery.data) ? tagsQuery.data : [];
  const stagesQuery = useQuery({ queryKey: STAGES_KEY, queryFn: () => api.listStages() });
  const stages = [...(stagesQuery.data ?? [])].sort((a, b) => a.position - b.position);
  const items = todos.data ?? [];
  const activeTab = stages.some((c) => c.id === tab) ? tab : (stages[0]?.id ?? null);

  const toast = useToast();
  const move = useMutation({
    mutationFn: (p: MovePlan) => api.moveBoard(p.stageId, p.orderedIds),
    onMutate: async (p) => {
      setError(null);
      await queryClient.cancelQueries({ queryKey: boardKey });
      const previous = queryClient.getQueryData<DueTodo[]>(boardKey);
      queryClient.setQueryData(boardKey, p.next);
      return { previous };
    },
    onError: (err: Error, _p, ctx) => {
      queryClient.setQueryData(boardKey, ctx?.previous);
      setError(err.message);
      toast.show({ message: TODO_MOVE_FAILED, tone: "error" });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["todos"] }),
  });

  const { confirmDone, dialog: confirmDialog } = useConfirmDone();

  async function onDrop(id: string, stageId: string, beforeId: string | null) {
    if (id === beforeId) return;
    const target = stages.find((s) => s.id === stageId);
    if (!target) return;
    const cards = queryClient.getQueryData<DueTodo[]>(boardKey) ?? items;
    const card = cards.find((t) => t.id === id);
    if (card && target.category === "done" && !isDoneTodo(card) && !(await confirmDone(card))) return;
    const plan = planMove(queryClient.getQueryData<DueTodo[]>(boardKey) ?? items, id, target, beforeId);
    if (plan) move.mutate(plan);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Board</h1>
        <nav aria-label="View" className="flex gap-2 text-sm">
          <Link href="/" className="inline-flex items-center underline pointer-coarse:min-h-11">
            List
          </Link>
          <span aria-hidden="true">|</span>
          <span aria-current="page" className="font-medium">
            Board
          </span>
        </nav>
      </div>
      <div data-testid="board-toolbar" className="flex flex-wrap items-center gap-2">
      <FilterBar
        tags={allTags}
        selected={f.selectedTags}
        search={f.searchInput}
        onSearch={f.setSearchInput}
        onToggle={f.toggleTag}
        onClear={f.clear}
        priority={f.priority}
        onPriority={f.togglePriority}
        stageCategory={f.stageCategory}
        onStageCategory={f.toggleStageCategory}
      />
      <SortMenu sortBy={f.sortBy} sortDir={f.sortDir} onChange={f.setSort} />
      <SavedFilters
        current={{
          name: "",
          tags: f.selectedTags,
          q: f.search,
          priority: f.priority,
          stageCategory: f.stageCategory,
          sortBy: f.sortBy ?? "createdAt",
          sortDir: f.sortBy ? f.sortDir : "desc",
        }}
        onApply={f.apply}
      />
      </div>
      {confirmDialog}
      {error && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error}
        </p>
      )}
      {stagesQuery.isError && (
        <ErrorNotice
          message="The board columns could not be loaded. Check your connection and try again."
          retry={() => void stagesQuery.refetch()}
        />
      )}
      {todos.isError && (
        <ErrorNotice
          message="Your todos could not be loaded. Check your connection and try again."
          retry={() => void todos.refetch()}
        />
      )}
      {todos.isLoading || stagesQuery.isLoading ? (
        <div role="status" aria-busy="true" aria-label="Loading board" className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : (
        <>
        <div role="tablist" aria-label="Columns" className="flex gap-1 overflow-x-auto md:hidden">
          {stages.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              id={`board-tab-${c.id}`}
              aria-selected={c.id === activeTab}
              aria-controls={`board-panel-${c.id}`}
              data-testid={`board-tab-${c.id}`}
              onClick={() => setTab(c.id)}
              className={`min-h-11 shrink-0 rounded-[var(--r-sm)] border px-3 text-sm ${
                c.id === activeTab
                  ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-foreground)]"
                  : "border-[var(--color-input)]"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {stages.map((c) => (
            <Column
              key={c.id}
              hiddenOnMobile={c.id !== activeTab}
              stage={c}
              stages={stages}
              cards={columnCards(items, c.id, f.sortBy !== null)}
              dragId={dragId}
              onDragId={setDragId}
              onDrop={onDrop}
            />
          ))}
        </div>
        </>
      )}
      <TodoPanel />
    </div>
  );
}
