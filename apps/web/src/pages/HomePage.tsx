import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { Attachments } from "@/components/Attachments";
import { TagEditor, normalizeTag } from "@/components/TagEditor";
import { FilterBar } from "@/components/FilterBar";
import { SortMenu } from "@/components/SortMenu";
import { SavedFilters } from "@/components/SavedFilters";
import { useTodoFilters } from "@/lib/useTodoFilters";
import { NoteEditor, NOTE_MAX } from "@/components/NoteEditor";
import { AnnotateControl } from "@/components/Annotation";
import { PriorityIcon } from "@/components/PriorityIcon";
import { SubtaskProgress, SubtasksToggle } from "@/components/Subtasks";
import { EFFORT_ERROR, EffortField, parseEffort } from "@/components/PlanningFields";
import { ListsPanel, LISTS_KEY } from "@/components/ListsPanel";
import { api, type DueTodo as Todo } from "@/lib/api";
import { isDoneTodo } from "@/lib/stage";
import { useConfirmDone } from "@/lib/confirm-done";
import { OpenTodoButton, TodoPanel } from "@/components/TodoPanel";
import { useTodoPanel } from "@/lib/useTodoPanel";
import { Tour } from "@/components/Tour";

const TODOS_KEY = ["todos"] as const;
const TAGS_KEY = ["tags"] as const;

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function HomePage() {
  const queryClient = useQueryClient();
  const panel = useTodoPanel();
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [startDate, setStartDate] = useState("");
  const [effort, setEffort] = useState("");
  const [note, setNote] = useState("");
  const [newTags, setNewTags] = useState("");
  const [error, setError] = useState<string | null>(null);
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

  const onError = (err: Error) => setError(err.message);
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
    onError,
  });
  const toggle = useMutation({
    mutationFn: (t: Todo) => {
      const target = isDoneTodo(t)
        ? stages.find((s) => s.category === "not_started")
        : stages.find((s) => s.category === "done");
      return target ? api.setTodoStage(t.id, target.id) : api.setTodoDone(t.id, !isDoneTodo(t));
    },
    onSuccess: refresh,
    onError,
  });
  const setDue = useMutation({
    mutationFn: (v: { id: string; dueDate: string | null }) => api.setTodoDueDate(v.id, v.dueDate),
    onSuccess: refresh,
    onError,
  });
  const setEffortHours = useMutation({
    mutationFn: (v: { id: string; effortHours: number | null }) =>
      api.setTodoDates(v.id, { effortHours: v.effortHours }),
    onSuccess: refresh,
  });
  const setStart = useMutation({
    mutationFn: (v: { id: string; startDate: string | null }) =>
      api.setTodoDates(v.id, { startDate: v.startDate }),
    onSuccess: refresh,
    onError,
  });
  const saveNote = useMutation({
    mutationFn: (v: { id: string; note: string | null }) => api.setTodoNote(v.id, v.note),
    onSuccess: refresh,
    onError,
  });
  const saveTags = useMutation({
    mutationFn: (v: { id: string; tags: string[] }) => api.setTodoTags(v.id, v.tags),
    onSuccess: refresh,
    onError,
  });
  const move = useMutation({
    mutationFn: (v: { id: string; listId: string | null }) => api.setTodoList(v.id, v.listId),
    onSuccess: refresh,
    onError,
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

  async function onToggle(t: Todo) {
    if (!isDoneTodo(t) && !(await confirmDone(t))) return;
    toggle.mutate(t);
  }

  function validate(t: string, start: string, due: string, effortText: string) {
    const next: { title?: string; start?: string; effort?: string } = {};
    if (!t.trim()) next.title = "Title is required";
    if (start && due && start > due) next.start = "Start date must not be after due date";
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
    setError(null);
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

  const items = (todos.data ?? []).filter((t) => !hiddenIds.includes(t.id));
  const filtersActive = f.active;
  const clearFilters = f.clear;
  const today = localToday();

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        <div className="flex items-baseline justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Todos</h1>
          <nav aria-label="View" className="flex gap-2 text-sm">
            <span aria-current="page" className="font-medium">
              List
            </span>
            <span aria-hidden="true">|</span>
            <Link href="/board" className="underline">
              Board
            </Link>
            <span aria-hidden="true">|</span>
            <Link href="/timeline" className="underline">
              Timeline
            </Link>
            <span aria-hidden="true">|</span>
            <Link href="/progress" className="underline">
              Progress
            </Link>
          </nav>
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
          <Field id="new-todo-start" label="Start date" error={errors.start}>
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
          <Field id="new-todo-due" label="Due date">
            <Input
              type="date"
              className="w-auto max-w-full pointer-coarse:min-h-11"
              data-testid="new-todo-due-date"
              aria-label="New todo due date"
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value);
                revalidate(title, startDate, e.target.value, effort);
              }}
            />
          </Field>
          <Field id="new-todo-effort" label="Effort (hours)" error={errors.effort}>
            <Input
              type="number"
              min={0}
              max={999}
              step={0.1}
              className="w-28 pointer-coarse:min-h-11"
              data-testid="new-todo-effort"
              aria-label="Effort (hours)"
              placeholder="Effort (hours)"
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
          stageCategory={f.stageCategory}
          onStageCategory={f.toggleStageCategory}
        />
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
        {confirmDialog}
        {error && (
          <p role="alert" className="text-sm text-[var(--color-destructive)]">
            {error}
          </p>
        )}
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
              <li key={t.id} data-testid="todo-item" data-tour={index === 0 ? "todo-item" : undefined} className="flex flex-wrap items-center gap-3" {...panel.rowProps(t.id)}>
                <input
                  type="checkbox"
                  className="size-5 pointer-coarse:size-6"
                  data-testid="todo-done"
                  aria-label={`Mark "${t.title}" as done`}
                  checked={isDoneTodo(t)}
                  onChange={() => void onToggle(t)}
                />
                <PriorityIcon todoId={t.id} title={t.title} priority={t.priority} />
                <OpenTodoButton
                  todoId={t.id}
                  title={t.title}
                  className={`flex-1 ${isDoneTodo(t) ? "line-through text-[var(--color-muted-foreground)]" : ""}`}
                />
                <SubtaskProgress todoId={t.id} count={t.subtaskCount} done={t.subtasksDone} />
                {overdue && (
                  <span data-testid="todo-overdue" className="text-sm font-medium text-[var(--color-destructive)]">
                    Overdue
                  </span>
                )}
                <input
                  type="date"
                  className="max-w-full rounded-md border border-[var(--color-input)] bg-transparent px-2 pointer-coarse:min-h-11"
                  data-testid="todo-start-date"
                  aria-label={`Start date for "${t.title}"`}
                  value={t.startDate ?? ""}
                  onChange={(e) => setStart.mutate({ id: t.id, startDate: e.target.value || null })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="todo-start-clear"
                  aria-label={`Clear start date for "${t.title}"`}
                  disabled={!t.startDate}
                  onClick={() => setStart.mutate({ id: t.id, startDate: null })}
                >
                  Clear
                </Button>
                <input
                  type="date"
                  data-testid="todo-due-date"
                  aria-label={`Expected end for "${t.title}"`}
                  className={`max-w-full rounded-md border border-[var(--color-input)] bg-transparent px-2 pointer-coarse:min-h-11 ${overdue ? "text-[var(--color-destructive)]" : ""}`}
                  value={t.dueDate ?? ""}
                  onChange={(e) => setDue.mutate({ id: t.id, dueDate: e.target.value || null })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="todo-due-clear"
                  aria-label={`Clear due date for "${t.title}"`}
                  disabled={!t.dueDate}
                  onClick={() => setDue.mutate({ id: t.id, dueDate: null })}
                >
                  Clear
                </Button>
                <EffortField
                  todo={t}
                  onSave={(patch) => setEffortHours.mutateAsync({ id: t.id, effortHours: patch.effortHours ?? null })}
                />
                <select
                  data-testid="todo-move"
                  aria-label={`Move to list for "${t.title}"`}
                  className="h-9 max-w-full rounded-md border border-[var(--color-input)] bg-transparent px-2 text-sm pointer-coarse:min-h-11"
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
                <AnnotateControl todoId={t.id} todoTitle={t.title} view="list" />
                <SubtasksToggle todoId={t.id} todoTitle={t.title} />
                <div className="w-full">
                  <TagEditor
                    title={t.title}
                    tags={t.tags ?? []}
                    onChange={(tags) => saveTags.mutate({ id: t.id, tags })}
                  />
                </div>
                <div className="w-full">
                  <NoteEditor
                    key={`${t.id}:${t.note ?? ""}`}
                    todo={t}
                    onSave={(n) => saveNote.mutate({ id: t.id, note: n })}
                  />
                </div>
                <div className="w-full">
                  <Attachments todoId={t.id} attachments={t.attachments ?? []} onChange={refresh} />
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
