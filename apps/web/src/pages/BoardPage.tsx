import { useToast } from "@/components/ui/toast";
import { DONE_CLASS } from "@/lib/done";
import { useDraft } from "@/lib/drafts";
import { TODO_ADD_FAILED, TODO_MOVE_FAILED } from "@/lib/messages";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Flag } from "@/components/ui/flag";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { MenuItem, Popover } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { AnnotateControl } from "@/components/Annotation";
import { PRIORITY_LABEL } from "@/components/PriorityIcon";
import { SubtaskProgress } from "@/components/Subtasks";
import { DueChip } from "@/components/DueChip";
import { FilterBar } from "@/components/FilterBar";
import { SortMenu } from "@/components/SortMenu";
import { SavedFilters } from "@/components/SavedFilters";
import { useTodoFilters } from "@/lib/useTodoFilters";
import { api, type DueTodo, type Stage } from "@/lib/api";
import { isDoneTodo, stageIdOf } from "@/lib/stage";
import { stageTone } from "@/lib/today";
import { useAnnotations } from "@/lib/useAnnotations";
import { useConfirmDone } from "@/lib/confirm-done";
import { cn } from "@/lib/utils";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { markDragged, useTodoPanel } from "@/lib/useTodoPanel";
import "./board.css";

export const BOARD_KEY = ["todos", "board"] as const;
export const STAGES_KEY = ["stages"] as const;

// A lane shows this many cards until "Show more" is pressed.
export const LANE_LIMIT = 5;

// With `sorted`, the server's order is kept as the display order; stored positions are untouched.
export function columnCards(todos: DueTodo[], stageId: string, sorted = false): DueTodo[] {
  const column = todos.filter((t) => stageIdOf(t) === stageId);
  if (sorted) return column;
  return column.sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0) || b.createdAt.localeCompare(a.createdAt),
  );
}

// The Done lane lists the card that arrived last first; the other lanes keep their stored order.
// An explicit sort wins in every lane, Done included.
export const isNewestFirst = (stage: Stage, sorted: boolean): boolean => !sorted && stage.category === "done";

// A lane's cards in the order they are drawn.
export function laneCards(todos: DueTodo[], stage: Stage, sorted = false): DueTodo[] {
  const column = columnCards(todos, stage.id, sorted);
  if (!isNewestFirst(stage, sorted)) return column;
  return column.sort(
    (a, b) => (b.position ?? 0) - (a.position ?? 0) || b.createdAt.localeCompare(a.createdAt),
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const targets = stages.filter((c) => c.id !== current);
  const label = `Move "${title}" to`;

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div ref={wrapRef} className="bcard-move" onKeyDown={onKeyDown}>
      <Button
        ref={triggerRef}
        type="button"
        size="icon-sm"
        variant="ghost"
        title="Move"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="swap_horiz" size={16} />
      </Button>
      {open && (
        <Popover role="menu" aria-label={label} onClose={close} style={{ top: 34, left: 0, width: 150 }}>
          {targets.map((c, i) => (
            <MenuItem
              key={c.id}
              role="menuitem"
              autoFocus={i === 0}
              onClick={() => {
                close();
                onMove(c.id);
              }}
            >
              {c.name}
            </MenuItem>
          ))}
        </Popover>
      )}
    </div>
  );
}

function Column({
  hiddenOnMobile,
  stage,
  stages,
  cards,
  newestFirst,
  dragId,
  onDragId,
  onDrop,
}: {
  hiddenOnMobile: boolean;
  stage: Stage;
  stages: Stage[];
  /** In the order they are drawn. */
  cards: DueTodo[];
  /** The cards are drawn in the reverse of their stored order, so a drop "before" a card is stored after it. */
  newestFirst: boolean;
  dragId: string | null;
  onDragId: (id: string | null) => void;
  onDrop: (id: string, stageId: string, beforeId: string | null) => void | Promise<void>;
}) {
  const title = stage.name;
  const queryClient = useQueryClient();
  const panel = useTodoPanel();
  const toast = useToast();
  const { annotationFor } = useAnnotations("board");
  const [newTitle, setNewTitle] = useDraft(`add-todo:board:${stage.id}`);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState(false);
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
  const capped = !expanded && cards.length > LANE_LIMIT;
  const shown = capped ? cards.slice(0, LANE_LIMIT) : cards;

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

  // Dropping on a card puts the dragged one where that card is drawn: before it, or after it in a newest-first lane.
  function beforeIdFor(index: number): string | null {
    return newestFirst ? (shown[index - 1]?.id ?? null) : shown[index].id;
  }

  const errorId = `new-todo-${stage.id}-error`;

  return (
    <section
      data-testid={`board-column-${stage.id}`}
      aria-label={title}
      id={`board-panel-${stage.id}`}
      className={cn("col", hiddenOnMobile && "hidden md:flex")}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const id = dropId(e);
        onDragId(null);
        if (id) void onDrop(id, stage.id, null);
      }}
    >
      <div className="col-head">
        <h2 className="h col-title">
          <i className="dot2" aria-hidden="true" style={{ background: stageTone(stage) }} />
          {title}
          <span className="font-normal text-[var(--color-muted-foreground)]">{cards.length}</span>
        </h2>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          title="Add"
          aria-label={`Add to ${title}`}
          aria-expanded={adding}
          onClick={() => (adding ? titleRef.current?.focus() : setAdding(true))}
        >
          <Icon name="add" size={16} />
        </Button>
      </div>
      {adding ? (
        <>
          <form onSubmit={submit} noValidate className="col-add">
            <label className="fld flex-1">
              <span className="sr-only">{`New todo title in ${title}`}</span>
              <Input
                ref={titleRef}
                sm
                autoFocus
                placeholder="Title"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setAdding(false);
                }}
              />
            </label>
            <Button type="submit" size="sm" aria-label={`Create in ${title}`} disabled={add.isPending}>
              Create
            </Button>
          </form>
          {error ? (
            <span id={errorId} className="err">
              {error}
            </span>
          ) : null}
        </>
      ) : null}
      {cards.length === 0 && !adding ? (
        <div className="empty">
          <h3>No todos</h3>
          <p>{`Nothing in ${title} yet.`}</p>
          <Button type="button" size="sm" onClick={() => setAdding(true)}>
            Add a todo
          </Button>
        </div>
      ) : null}
      {shown.length > 0 ? (
        <ul className="col-cards">
          {shown.map((t, i) => {
            const level = t.priority ?? "none";
            const done = isDoneTodo(t);
            return (
              <li
                key={t.id}
                data-testid="board-card"
                draggable
                className={cn("bcard", done && "done")}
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
                  if (id) void onDrop(id, stage.id, beforeIdFor(i));
                }}
              >
                <div className="bcard-top">
                  <span
                    role="img"
                    aria-label={`Priority of "${t.title}": ${PRIORITY_LABEL[level]}`}
                    className="bcard-prio"
                  >
                    <Flag decorative priority={level} size={14} />
                  </span>
                  <OpenTodoButton
                    todoId={t.id}
                    title={t.title}
                    className={cn("bcard-title", done && DONE_CLASS)}
                  />
                  <SubtaskProgress todoId={t.id} count={t.subtaskCount} done={t.subtasksDone} />
                </div>
                <DueChip todo={t} />
                <div className="bcard-act" data-no-panel="">
                  <MoveMenu
                    title={t.title}
                    current={stage.id}
                    stages={stages}
                    onMove={(stageId) => void onDrop(t.id, stageId, null)}
                  />
                  <span className="bcard-note" data-annotated={annotationFor(t.id) ? "" : undefined}>
                    <AnnotateControl todoId={t.id} todoTitle={t.title} view="board" />
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {cards.length > LANE_LIMIT ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="self-center"
          data-testid={`board-more-${stage.id}`}
          aria-expanded={!capped}
          onClick={() => setExpanded((o) => !o)}
        >
          {capped ? `Show ${cards.length - LANE_LIMIT} more` : "Show fewer"}
        </Button>
      ) : null}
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
  const sorted = f.sortBy !== null;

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
    <div className="board">
      <div className="plain">
        <h1 className="h h1">Board</h1>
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
          <p role="alert" className="err">
            {error}
          </p>
        )}
      </div>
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
        <div role="status" aria-busy="true" aria-label="Loading board" className="board-grid">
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
                className={cn("chipt min-h-11 shrink-0 px-3", c.id === activeTab && "on")}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="board-grid">
            {stages.map((c) => (
              <Column
                key={c.id}
                hiddenOnMobile={c.id !== activeTab}
                stage={c}
                stages={stages}
                cards={laneCards(items, c, sorted)}
                newestFirst={isNewestFirst(c, sorted)}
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
