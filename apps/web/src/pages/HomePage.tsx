import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DONE_CLASS } from "@/lib/done";
import { MoreHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { normalizeTag } from "@/components/TagEditor";
import { FilterBar } from "@/components/FilterBar";
import { SortMenu } from "@/components/SortMenu";
import { SavedFilters } from "@/components/SavedFilters";
import { useTodoFilters } from "@/lib/useTodoFilters";
import { NOTE_MAX } from "@/components/NoteEditor";
import { PriorityIcon } from "@/components/PriorityIcon";
import { SubtaskProgress } from "@/components/Subtasks";
import { EFFORT_ERROR, END_BEFORE_START_ERROR, parseEffort } from "@/components/PlanningFields";
import { ListsPanel, LISTS_KEY } from "@/components/ListsPanel";
import { formatDate, FIELD_LABELS } from "@/lib/format";
import { api, type DueTodo as Todo } from "@/lib/api";
import { isDoneTodo, stageIdOf } from "@/lib/stage";
import { useConfirmDone } from "@/lib/confirm-done";
import { useDraft } from "@/lib/drafts";
import { patchCached, patchTodo } from "@/lib/optimistic";
import { useSaveFailed } from "@/lib/use-save-failed";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { useTodoPanel } from "@/lib/useTodoPanel";
import { dueState } from "@/lib/due";
import { DueChip } from "@/components/DueChip";
import { Tour } from "@/components/Tour";

const TODOS_KEY = ["todos"] as const;
const TAGS_KEY = ["tags"] as const;

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function HomePage() {
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const panel = useTodoPanel();
  const [title, setTitle] = useDraft("add-todo:title");
  const [dueDate, setDueDate] = useDraft("add-todo:due");
  const [startDate, setStartDate] = useDraft("add-todo:start");
  const [effort, setEffort] = useDraft("add-todo:effort");
  const [note, setNote] = useDraft("add-todo:note");
  const [newTags, setNewTags] = useDraft("add-todo:tags");
  const [errors, setErrors] = useState<{ title?: string; start?: string; effort?: string }>({});
  const { confirmDone, dialog: confirmDialog } = useConfirmDone();
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null);

  const [selectedList, setSelectedList] = useState<string | null>(null);
  const f = useTodoFilters();
  const { selectedTags, setSelectedTags, searchInput, setSearchInput, search } = f;

  const todos = useQuery({
    queryKey: [...TODOS_KEY, selectedList, f.filters],
    queryFn: () => api.listTodos({ ...f.filters, listId: selectedList ?? undefined }),
  });
  const tagsQuery = useQuery({ queryKey: TAGS_KEY, queryFn: api.listTags });
  const allTags = Array.isArray(tagsQuery.data) ? tagsQuery.data : [];

  useEffect(() => {
    if (!Array.isArray(tagsQuery.data)) return;
    const known = tagsQuery.data;
    setSelectedTags((cur) => (cur.every((t) => known.includes(t)) ? cur : cur.filter((t) => known.includes(t))));
  }, [tagsQuery.data]);
  const lists = useQuery({ queryKey: LISTS_KEY, queryFn: api.listLists });
  const stagesQuery = useQuery({ queryKey: ["stages"], queryFn: () => api.listStages() });
  const stages = [...(stagesQuery.data ?? [])].sort((a, b) => a.position - b.position);

  const saveFailed = useSaveFailed();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: TODOS_KEY }),
      queryClient.invalidateQueries({ queryKey: TAGS_KEY }),
    ]);

  const add = useMutation({
    mutationFn: (v: {
      title: string;
      dueDate?: string;
      startDate?: string;
      effortHours?: number;
      note?: string;
      tags?: string[];
    }) => api.addTodo(v.title, v.dueDate, v.note, v.tags, undefined, v.startDate, v.effortHours),
    onSuccess: () => {
      setTitle("");
      setDueDate("");
      setStartDate("");
      setEffort("");
      setNote("");
      setNewTags("");
      return refresh();
    },
    onError: (err, v) => {
      saveFailed("add the todo", () => add.mutate(v), err);
    },
  });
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

  async function onToggle(t: Todo) {
    if (!isDoneTodo(t) && !(await confirmDone(t, () => undoDone(t)))) return;
    toggle.mutate(t);
  }

  function validate(t: string, start: string, due: string, effortText: string) {
    const next: { title?: string; start?: string; effort?: string } = {};
    if (!t.trim()) next.title = "Title is required";
    if (start && due && start > due) next.start = END_BEFORE_START_ERROR;
    if (parseEffort(effortText) === undefined) next.effort = EFFORT_ERROR;
    return next;
  }

  // Clear a field's error as soon as its value is valid again; never add new ones before submit.
  function revalidate(t: string, start: string, due: string, effortText: string) {
    const next = validate(t, start, due, effortText);
    setErrors((cur) => ({
      title: cur.title && next.title ? cur.title : undefined,
      start: cur.start && next.start ? cur.start : undefined,
      effort: cur.effort && next.effort ? cur.effort : undefined,
    }));
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    // type=number reports "" for garbage, so prefer the raw typed text when available.
    const effortInput = form.querySelector<HTMLInputElement>("#new-todo-effort");
    const effortText = effortInput && effortInput.validity?.badInput ? "invalid" : effort;
    const found = validate(title, startDate, dueDate, effortText);
    setErrors(found);
    const firstInvalid = (
      [
        [found.title, "new-todo-title"],
        [found.start, "new-todo-start"],
        [found.effort, "new-todo-effort"],
      ] as const
    ).find(([msg]) => msg);
    if (firstInvalid) {
      document.getElementById(firstInvalid[1])?.focus();
      return;
    }
    const trimmed = title.trim();
    const effortHours = parseEffort(effortText);
    const tags = [...new Set(newTags.split(",").map(normalizeTag).filter(Boolean))];
    add.mutate({
      title: trimmed,
      dueDate: dueDate || undefined,
      startDate: startDate || undefined,
      effortHours: effortHours ?? undefined,
      note: note.trim() ? note : undefined,
      tags,
    });
  }

  const today = localToday();
  const items = (todos.data ?? []).filter(
    (t) =>
      !hiddenIds.includes(t.id) &&
      (f.stageIds.length === 0 || f.stageIds.includes(stageIdOf(t) ?? "")) &&
      (f.due === null ||
        (f.due === "overdue" ? !isDoneTodo(t) && !!t.dueDate && t.dueDate < today : t.dueDate === today)),
  );
  const filtersActive = f.active;
  const clearFilters = f.clear;

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        <div className="flex items-baseline justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Todos</h1>
        </div>
        <ListsPanel selected={selectedList} onSelect={setSelectedList} />
        <form onSubmit={onSubmit} noValidate data-tour="add-todo" className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <Field id="new-todo-title" label="New todo" error={errors.title}>
              <Input
                data-testid="todo-input"
                aria-label="New todo"
                placeholder="What needs doing?"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  revalidate(e.target.value, startDate, dueDate, effort);
                }}
              />
            </Field>
          </div>
          <Field id="new-todo-start" label={FIELD_LABELS.startDate} error={errors.start}>
            <Input
              type="date"
              className="w-auto max-w-full pointer-coarse:min-h-11"
              data-testid="new-todo-start-date"
              aria-label="New todo start date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                revalidate(title, e.target.value, dueDate, effort);
              }}
            />
          </Field>
          <Field id="new-todo-due" label={FIELD_LABELS.dueDate}>
            <Input
              type="date"
              className="w-auto max-w-full pointer-coarse:min-h-11"
              data-testid="new-todo-due-date"
              aria-label="New todo expected end"
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value);
                revalidate(title, startDate, e.target.value, effort);
              }}
            />
          </Field>
          <Field id="new-todo-effort" label={FIELD_LABELS.effortHours} error={errors.effort}>
            <Input
              type="number"
              min={0}
              max={999}
              step={0.1}
              className="w-28 pointer-coarse:min-h-11"
              data-testid="new-todo-effort"
              aria-label="Planned effort (h)"
              placeholder="Planned effort (h)"
              value={effort}
              onChange={(e) => {
                setEffort(e.target.value);
                revalidate(title, startDate, dueDate, e.target.value);
              }}
            />
          </Field>
          <div className="w-full">
            <Field id="new-todo-note-field" label="Description">
              <textarea
                data-testid="new-todo-note"
                aria-label="New todo description"
                placeholder="Description (Markdown supported)"
                className="w-full rounded-md border border-[var(--color-input)] bg-transparent p-2 text-sm"
                rows={2}
                maxLength={NOTE_MAX}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          </div>
          <div className="min-w-0 flex-1 basis-60">
            <Field id="new-todo-tags-field" label="Tags" hint="Separate tags with commas">
              <Input
                data-testid="new-todo-tags"
                aria-label="New todo tags"
                placeholder="Tags (comma-separated)"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" variant="primary" className="self-end" disabled={add.isPending}>
            Add
          </Button>
        </form>
        <FilterBar
          tags={allTags}
          selected={selectedTags}
          search={searchInput}
          onSearch={setSearchInput}
          onToggle={f.toggleTag}
          onClear={clearFilters}
          priority={f.priority}
          onPriority={f.togglePriority}
          stages={stages}
          stageIds={f.stageIds}
          onStageId={f.toggleStageId}
          due={f.due}
          overdueCount={items.filter((t) => dueState(t).kind === "overdue").length}
          onDue={f.toggleDue}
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
          filtersActive ? (
            <EmptyState
              title="No todos match"
              body="Nothing fits the current search and filters."
              action={{ label: "Clear filters", onClick: clearFilters }}
            />
          ) : (
            <EmptyState
              title="No todos yet"
              body="Add your first todo to start planning."
              action={{
                label: "Add a todo",
                onClick: () => document.getElementById("new-todo-title")?.focus(),
              }}
            />
          )
        ) : (
          <ul className="space-y-2">
            {items.map((item, index) => {
              const t = item;
              const overdue = !isDoneTodo(t) && !!t.dueDate && t.dueDate < today;
              return (
              <li
                key={t.id}
                data-testid="todo-item"
                data-tour={index === 0 ? "todo-item" : undefined}
                data-todo-id={t.id}
                className="rounded-md border border-[var(--color-input)] px-3 py-2"
              >
                <div data-testid="todo-row" data-row-id={t.id} className={`flex flex-wrap items-center gap-x-1 gap-y-1 sm:flex-nowrap sm:gap-3 ${isDoneTodo(t) ? "opacity-60" : ""}`}>
                  <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center sm:size-auto">
                    <input
                      type="checkbox"
                      className="size-6 shrink-0 sm:size-5"
                      data-testid="todo-done"
                      aria-label={`Mark "${t.title}" as done`}
                      checked={isDoneTodo(t)}
                      onChange={() => void onToggle(t)}
                    />
                  </label>
                  <PriorityIcon todoId={t.id} title={t.title} priority={t.priority} />
                  <div
                    data-testid="todo-row-open"
                    className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1"
                    {...panel.rowProps(t.id)}
                  >
                    <OpenTodoButton
                      todoId={t.id}
                      title={t.title}
                      className={`line-clamp-2 w-full min-w-0 break-words sm:w-auto sm:flex-1 sm:basis-48 ${isDoneTodo(t) ? DONE_CLASS : ""}`}
                    />
                    {t.dueDate && (
                      <span
                        data-testid="todo-row-end-chip"
                        title={FIELD_LABELS.dueDate}
                        className={`inline-flex shrink-0 items-center rounded-full border border-[var(--color-input)] px-2 text-xs ${overdue ? "border-[var(--color-destructive)] text-[var(--color-destructive)]" : ""}`}
                      >
                        {FIELD_LABELS.dueDate}: {formatDate(t.dueDate)}
                      </span>
                    )}
                    <DueChip todo={t} />
                    {(t.tags ?? []).map((tag) => (
                      <span
                        key={tag}
                        data-testid={`todo-row-tag-${t.id}-${tag}`}
                        className="inline-flex shrink-0 items-center rounded-full bg-[var(--color-muted)] px-2 text-xs"
                      >
                        {tag}
                      </span>
                    ))}
                    {!!t.subtaskCount && (
                      <span data-testid="todo-row-progress" data-progress-for={t.id}>
                        <SubtaskProgress todoId={t.id} count={t.subtaskCount} done={t.subtasksDone} />
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="min-h-11 min-w-11 sm:hidden"
                    data-testid="todo-actions-toggle"
                    aria-label={`Actions for "${t.title}"`}
                    aria-expanded={actionsFor === t.id}
                    onClick={() => setActionsFor(actionsFor === t.id ? null : t.id)}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                  <div
                    data-testid="todo-actions"
                    className={`${actionsFor === t.id ? "flex" : "hidden"} w-full items-center justify-end gap-2 sm:contents`}
                  >
                  <select
                    data-testid="todo-move"
                    aria-label={`Move to list for "${t.title}"`}
                    className="h-8 max-w-32 shrink-0 rounded-md border border-[var(--color-input)] bg-transparent px-2 text-xs pointer-coarse:min-h-11"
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
                    size="sm"
                    data-testid="todo-delete"
                    aria-label={`Delete "${t.title}"`}
                    onClick={() => setDeleting({ id: t.id, title: t.title })}
                  >
                    Delete
                  </Button>
                  </div>
                </div>
              </li>
              );
            })}
          </ul>
        )}
        <TodoPanel />
        <Tour />
      </CardContent>
    </Card>
  );
}
