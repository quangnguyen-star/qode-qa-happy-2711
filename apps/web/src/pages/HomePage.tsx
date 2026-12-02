import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DONE_CLASS } from "@/lib/done";
import { useEffect, useRef, useState } from "react";
import { AnnotateControl } from "@/components/Annotation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirmDelete } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Icon } from "@/components/ui/icon";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Tag } from "@/components/ui/tag";
import { useToast } from "@/components/ui/toast";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { FilterBar } from "@/components/FilterBar";
import { SortMenu } from "@/components/SortMenu";
import { SavedFilters } from "@/components/SavedFilters";
import { filtersDone, useTodoFilters } from "@/lib/useTodoFilters";
import { NewTodoModal } from "@/components/NewTodoModal";
import { PriorityIcon } from "@/components/PriorityIcon";
import { SubtaskProgress } from "@/components/Subtasks";
import { TodoPager } from "@/components/TodoPager";
import { ListsPanel, LISTS_KEY } from "@/components/ListsPanel";
import { api, type DueTodo as Todo } from "@/lib/api";
import { isDoneTodo, stageIdOf } from "@/lib/stage";
import { markedTitleDoneMessage, reopenedMessage, useConfirmDone } from "@/lib/confirm-done";
import { openNewTodo, useNewTodoRequest } from "@/lib/newTodo";
import { patchCached, patchTodo } from "@/lib/optimistic";
import { DEFAULT_PAGE_SIZE, pageWindow, type PageSize } from "@/lib/pager";
import { useAnnotations } from "@/lib/useAnnotations";
import { useSaveFailed } from "@/lib/use-save-failed";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { useTodoPanel } from "@/lib/useTodoPanel";
import { dueState, OVERDUE_COUNT_KEY } from "@/lib/due";
import { DueChip } from "@/components/DueChip";
import { Tour } from "@/components/Tour";
import { useShellList } from "@/components/shell/ShellContext";
import { TOAST_UNDO } from "@/lib/messages";
import "./launcher.css";

const TODOS_KEY = ["todos"] as const;
const TAGS_KEY = ["tags"] as const;

// Annotate is a hover action: on a hover-capable wide screen it fades in with the row's hover or focus and stays drawn
// once the row has a note. It stays in the DOM and in the tab order either way, so a locator resolves it unrevealed.
const NOTE_REVEAL =
  "inline-flex transition-opacity [@media(hover:hover)_and_(min-width:640px)]:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 data-[annotated]:opacity-100";

/** A just-ticked todo stays on screen this long, settling, before Hide done takes it out of the list. */
const SETTLE_MS = 900;

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function HomePage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const panel = useTodoPanel();
  const { confirmDone, dialog: confirmDialog } = useConfirmDone();
  const { confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null);
  const [newTodoOpen, setNewTodoOpen] = useState(false);
  const [justId, setJustId] = useState<string | null>(null);
  const settleTimer = useRef<number | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);
  const { select: selectShellList, prefs, togglePref } = useShellList();

  useNewTodoRequest(() => setNewTodoOpen(true));
  useEffect(() => () => window.clearTimeout(settleTimer.current), []);

  const [selectedList, setSelectedList] = useState<string | null>(null);
  const f = useTodoFilters();
  const { selectedTags, setSelectedTags, searchInput, setSearchInput, search } = f;

  const todos = useQuery({
    queryKey: [...TODOS_KEY, selectedList, f.filters],
    queryFn: () => api.listTodos({ ...f.filters, listId: selectedList ?? undefined }),
  });
  const allTodos = useQuery({ queryKey: OVERDUE_COUNT_KEY, queryFn: () => api.listTodos({}) });
  const tagsQuery = useQuery({ queryKey: TAGS_KEY, queryFn: api.listTags });
  const allTags = Array.isArray(tagsQuery.data) ? tagsQuery.data : [];

  useEffect(() => {
    if (!Array.isArray(tagsQuery.data)) return;
    const known = tagsQuery.data;
    setSelectedTags((cur) => (cur.every((t) => known.includes(t)) ? cur : cur.filter((t) => known.includes(t))));
  }, [tagsQuery.data]);
  const lists = useQuery({ queryKey: LISTS_KEY, queryFn: api.listLists });
  const stagesQuery = useQuery({ queryKey: ["stages"], queryFn: () => api.listStages() });
  const { annotationFor } = useAnnotations("list");
  const stages = [...(stagesQuery.data ?? [])].sort((a, b) => a.position - b.position);

  // The Today band names the selected list; it reads it from the shell, so tell the shell on every change.
  const selectedListName = (Array.isArray(lists.data) ? lists.data : []).find((l) => l.id === selectedList)?.name;
  useEffect(() => {
    selectShellList(selectedList && selectedListName ? { id: selectedList, name: selectedListName } : null);
  }, [selectedList, selectedListName, selectShellList]);
  useEffect(() => () => selectShellList(null), [selectShellList]);

  const saveFailed = useSaveFailed();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: TODOS_KEY }),
      queryClient.invalidateQueries({ queryKey: TAGS_KEY }),
    ]);

  const toggle = useMutation({
    mutationFn: (t: Todo) => {
      const target = isDoneTodo(t)
        ? stages.find((s) => s.category === "not_started")
        : stages.find((s) => s.category === "done");
      return target ? api.setTodoStage(t.id, target.id) : api.setTodoDone(t.id, !isDoneTodo(t));
    },
    onMutate: (t: Todo) => {
      const toDone = !isDoneTodo(t);
      const target = stages.find((s) => s.category === (toDone ? "done" : "not_started"));
      return patchCached<Todo[]>(
        queryClient,
        TODOS_KEY,
        patchTodo<Todo>(t.id, {
          done: toDone,
          ...(target ? { stageId: target.id, stage: { id: target.id, name: target.name, color: target.color, category: target.category } } : {}),
        }),
      );
    },
    onSuccess: refresh,
    onError: (err, t, rollback) => {
      rollback?.();
      saveFailed("update the todo", () => toggle.mutate(t), err);
    },
  });
  const move = useMutation({
    mutationFn: (v: { id: string; listId: string | null }) => api.setTodoList(v.id, v.listId),
    onMutate: (v) => patchCached<Todo[]>(queryClient, TODOS_KEY, patchTodo<Todo>(v.id, { listId: v.listId })),
    onSuccess: refresh,
    onError: (err, v, rollback) => {
      rollback?.();
      saveFailed("move the todo", () => move.mutate(v), err);
    },
  });
  const undoable = useUndoableDelete({
    label: `"${deleting?.title ?? ""}"`,
    commit: async () => {
      if (!deleting) return;
      await api.deleteTodo(deleting.id);
      void refresh();
    },
    onHide: () => deleting && setHiddenIds((ids) => [...ids, deleting.id]),
    onRestore: () => deleting && setHiddenIds((ids) => ids.filter((id) => id !== deleting.id)),
  });
  useEffect(() => {
    if (!deleting) return;
    undoable.remove();
    setDeleting(null);
  }, [deleting]);

  function undoDone(t: Todo) {
    const previous = t.stageId ?? t.stage?.id;
    void (previous ? api.setTodoStage(t.id, previous) : api.setTodoDone(t.id, false)).then(refresh);
  }

  // The ticked row stays through Hide done while it settles, so the tick is seen to land.
  function settle(id: string) {
    window.clearTimeout(settleTimer.current);
    setJustId(id);
    settleTimer.current = window.setTimeout(() => setJustId(null), SETTLE_MS);
  }

  async function onToggle(t: Todo) {
    let announce: () => void;
    if (isDoneTodo(t)) {
      announce = () => toast.show({ message: reopenedMessage(t.title), tone: "info" });
    } else {
      // With subtasks still open, useConfirmDone asks first and raises its own "Marked done with ..." toast.
      const subtasksOpen = (t.subtaskCount ?? 0) - (t.subtasksDone ?? 0) > 0;
      if (!(await confirmDone(t, () => undoDone(t)))) return;
      settle(t.id);
      announce = subtasksOpen
        ? () => undefined
        : () =>
            toast.show({
              message: markedTitleDoneMessage(t.title),
              tone: "success",
              action: { label: TOAST_UNDO, onClick: () => undoDone(t) },
            });
    }
    // The toast waits for the server, so a refused tick (rolled back, with its own error) never also says "done".
    toggle.mutate(t, { onSuccess: announce });
  }

  async function onDelete(t: Todo) {
    if (await confirmDelete({ label: `"${t.title}"` })) setDeleting({ id: t.id, title: t.title });
  }

  const today = localToday();
  const listed = (todos.data ?? []).filter(
    (t) =>
      !hiddenIds.includes(t.id) &&
      (f.stageIds.length === 0 || f.stageIds.includes(stageIdOf(t) ?? "")) &&
      (f.due === null ||
        (f.due === "overdue"
          ? !isDoneTodo(t) && !!t.dueDate && t.dueDate < today
          : t.dueDate === today && !isDoneTodo(t))),
  );
  // Done todos are hidden here, not in CSS: the pager counts only what is shown. Asking for a Done stage shows them.
  const hideDone = prefs.hideDone && !filtersDone(f.stageIds, f.stageCategory, stages);
  const items = hideDone ? listed.filter((t) => !isDoneTodo(t) || t.id === justId) : listed;
  const doneCount = listed.filter(isDoneTodo).length;
  const doneHidden = listed.length - items.length;
  // Overdue (n) counts every live todo, whatever the list, search or filters show (the band reads the same query).
  const overdueCount = (allTodos.data ?? []).filter((t) => !hiddenIds.includes(t.id) && dueState(t).kind === "overdue").length;
  const win = pageWindow(items.length, pageSize, page);
  const pageItems = items.slice(win.start, win.end);

  // A new filter, list or Hide done setting starts again from the first page.
  const viewKey = JSON.stringify([f.filters, f.stageIds, f.due, selectedList, prefs.hideDone]);
  useEffect(() => setPage(1), [viewKey]);

  return (
    <>
      <div className="card lh">
        <h1 className="h lh-h">Todos</h1>
        <ListsPanel selected={selectedList} onSelect={setSelectedList} />
        <div className="lh-add">
          <span className="lh-small">Press N or use New todo to add one.</span>
          <Button type="button" data-tour="add-todo" aria-haspopup="dialog" onClick={() => openNewTodo()}>
            <Icon name="add" size={16} />
            New todo
          </Button>
        </div>
        <FilterBar
          tags={allTags}
          selected={selectedTags}
          search={searchInput}
          onSearch={setSearchInput}
          onToggle={f.toggleTag}
          onClear={f.clear}
          priority={f.priority}
          onPriority={f.togglePriority}
          stages={stages}
          stageIds={f.stageIds}
          onStageId={f.toggleStageId}
          due={f.due}
          onDue={f.toggleDue}
          overdueCount={overdueCount}
          showDone={!prefs.hideDone}
          onShowDone={() => togglePref("hideDone")}
          doneCount={doneCount}
        >
          <SortMenu sortBy={f.sortBy} sortDir={f.sortDir} onChange={f.setSort} />
          <SavedFilters
            current={{
              name: "",
              tags: selectedTags,
              q: search,
              priority: f.priority,
              stageCategory: f.stageCategory,
              sortBy: f.sortBy ?? "createdAt",
              sortDir: f.sortBy ? f.sortDir : "desc",
            }}
            onApply={f.apply}
          />
        </FilterBar>
        {confirmDialog}
        {todos.isError && (
          <ErrorNotice
            message="We could not load your todos. Check your connection and try again."
            retry={() => void todos.refetch()}
          />
        )}
        {todos.isLoading ? (
          <ListSkeleton rows={4} label="Loading todos" />
        ) : items.length === 0 && !todos.isError ? (
          f.active ? (
            <EmptyState
              title="No todos match"
              body="Nothing fits the current search and filters."
              action={{ label: "Clear filters", onClick: f.clear }}
            />
          ) : doneHidden > 0 ? (
            <EmptyState
              title="All caught up"
              body={
                doneHidden === 1
                  ? "1 done todo is hidden. Use Show done to see it."
                  : `${doneHidden} done todos are hidden. Use Show done to see them.`
              }
              action={{ label: "Add a todo", onClick: () => openNewTodo() }}
            />
          ) : (
            <EmptyState
              title="No todos yet"
              body="Add your first todo to start planning."
              action={{ label: "Add a todo", onClick: () => openNewTodo() }}
            />
          )
        ) : (
          <ul className="lh-list">
            {pageItems.map((t, index) => {
              const done = isDoneTodo(t);
              const overdue = !done && !!t.dueDate && t.dueDate < today;
              const chip = <DueChip todo={t} />;
              return (
                <li
                  key={t.id}
                  data-testid="todo-item"
                  data-tour={index === 0 ? "todo-item" : undefined}
                  className={`item lh-item group/row focus-within:z-10${done ? " done" : ""}${justId === t.id ? " just" : ""}`}
                  {...panel.rowProps(t.id)}
                >
                  <div data-testid="todo-row" data-row-id={t.id} data-done={done ? "true" : undefined} className="rowx">
                    <Checkbox
                      data-testid="todo-done"
                      aria-label={`Mark "${t.title}" as done`}
                      checked={done}
                      onChange={() => void onToggle(t)}
                    />
                    <PriorityIcon todoId={t.id} title={t.title} priority={t.priority} />
                    <div data-testid="todo-row-open" className="lh-body">
                      <OpenTodoButton todoId={t.id} title={t.title} className={`lh-ttl ${done ? DONE_CLASS : ""}`} />
                      {overdue ? (
                        <span data-testid="todo-overdue" className="contents">
                          {chip}
                        </span>
                      ) : (
                        chip
                      )}
                      {(t.tags ?? []).map((tag) => (
                        <Tag key={tag} data-testid={`todo-row-tag-${t.id}-${tag}`}>
                          {tag}
                        </Tag>
                      ))}
                      {!!t.subtaskCount && (
                        <span data-testid="todo-row-progress" data-progress-for={t.id}>
                          <SubtaskProgress todoId={t.id} count={t.subtaskCount} done={t.subtasksDone} />
                        </span>
                      )}
                    </div>
                    <span className={NOTE_REVEAL} data-no-panel="" data-annotated={annotationFor(t.id) ? "" : undefined}>
                      <AnnotateControl todoId={t.id} todoTitle={t.title} view="list" />
                    </span>
                    <select
                      data-testid="todo-move"
                      aria-label={`Move to list for "${t.title}"`}
                      className="inp sm lh-move"
                      value={t.listId ?? ""}
                      onChange={(e) => move.mutate({ id: t.id, listId: e.target.value || null })}
                    >
                      <option value="">No list</option>
                      {(Array.isArray(lists.data) ? lists.data : []).map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="del"
                      data-testid="todo-delete"
                      aria-label={`Delete "${t.title}"`}
                      title="Delete"
                      onClick={() => void onDelete(t)}
                    >
                      <Icon name="delete" size={16} />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {!todos.isLoading && items.length > 0 && (
          <TodoPager
            pages={win}
            total={items.length}
            doneHidden={doneHidden}
            size={pageSize}
            onPage={setPage}
            onSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </div>
      {newTodoOpen && <NewTodoModal listId={selectedList} onClose={() => setNewTodoOpen(false)} />}
      {deleteDialog}
      <TodoPanel />
      <Tour />
    </>
  );
}
