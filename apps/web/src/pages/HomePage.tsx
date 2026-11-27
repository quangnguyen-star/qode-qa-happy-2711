import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Attachments } from "@/components/Attachments";
import { TagEditor, normalizeTag } from "@/components/TagEditor";
import { FilterBar } from "@/components/FilterBar";
import { SortMenu } from "@/components/SortMenu";
import { SavedFilters } from "@/components/SavedFilters";
import { useTodoFilters } from "@/lib/useTodoFilters";
import { Note } from "@/components/Note";
import { AnnotateControl } from "@/components/Annotation";
import { PriorityIcon } from "@/components/PriorityIcon";
import { SubtaskProgress, SubtasksToggle } from "@/components/Subtasks";
import { EFFORT_ERROR, EffortField, parseEffort } from "@/components/PlanningFields";
import { ListsPanel, LISTS_KEY } from "@/components/ListsPanel";
import { api, type DueTodo as Todo } from "@/lib/api";
import { isDoneTodo } from "@/lib/stage";

const TODOS_KEY = ["todos"] as const;
const NOTE_MAX = 2000;
const TAGS_KEY = ["tags"] as const;

function NoteEditor({
  todo,
  onSave,
}: {
  todo: Todo;
  onSave: (note: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(todo.note ?? "");

  function save(note: string | null) {
    onSave(note);
    setEditing(false);
  }

  return (
    <div className="space-y-2">
      {todo.note && <Note source={todo.note} />}
      {todo.notes?.map((n) => (
        <div key={n.id} data-testid={`todo-appended-note-${n.id}`} className="space-y-1">
          {n.source === "claude" && (
            <span
              data-testid={`todo-note-claude-${n.id}`}
              className="rounded border px-1.5 py-0.5 text-xs"
            >
              via Claude
            </span>
          )}
          <Note source={n.body} />
        </div>
      ))}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="todo-note-edit"
          aria-label={`${todo.note ? "Edit" : "Add"} note for "${todo.title}"`}
          onClick={() => {
            setDraft(todo.note ?? "");
            setEditing(!editing);
          }}
        >
          {todo.note ? "Edit note" : "Add note"}
        </Button>
        {todo.note && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="todo-note-clear"
            aria-label={`Clear note for "${todo.title}"`}
            onClick={() => save(null)}
          >
            Clear
          </Button>
        )}
      </div>
      {editing && (
        <div className="space-y-2">
          <textarea
            data-testid="todo-note-input"
            aria-label={`Note for "${todo.title}"`}
            className="w-full rounded-md border border-[var(--color-input)] bg-transparent p-2 text-sm"
            rows={4}
            maxLength={NOTE_MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            data-testid="todo-note-save"
            aria-label={`Save note for "${todo.title}"`}
            onClick={() => save(draft.trim() === "" ? null : draft)}
          >
            Save
          </Button>
        </div>
      )}
    </div>
  );
}

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function HomePage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [startDate, setStartDate] = useState("");
  const [effort, setEffort] = useState("");
  const [note, setNote] = useState("");
  const [newTags, setNewTags] = useState("");
  const [error, setError] = useState<string | null>(null);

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
  const remove = useMutation({ mutationFn: api.deleteTodo, onSuccess: refresh, onError });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (startDate && dueDate && startDate > dueDate) {
      setError("Start date must not be after due date");
      return;
    }
    const effortHours = parseEffort(effort);
    if (effortHours === undefined) {
      setError(EFFORT_ERROR);
      return;
    }
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Title is required");
      return;
    }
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

  const items = todos.data ?? [];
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
        <form onSubmit={onSubmit} noValidate className="flex flex-wrap gap-2">
          <Input
            data-testid="todo-input"
            aria-label="New todo"
            placeholder="What needs doing?"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Input
            type="date"
            className="w-auto"
            data-testid="new-todo-start-date"
            aria-label="New todo start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Input
            type="date"
            className="w-auto"
            data-testid="new-todo-due-date"
            aria-label="New todo due date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <Input
            type="number"
            min={0}
            max={999}
            step={0.1}
            className="w-28"
            data-testid="new-todo-effort"
            aria-label="New todo effort hours"
            placeholder="Effort (h)"
            value={effort}
            onChange={(e) => setEffort(e.target.value)}
          />
          <textarea
            data-testid="new-todo-note"
            aria-label="New todo note"
            placeholder="Note (Markdown supported)"
            className="w-full rounded-md border border-[var(--color-input)] bg-transparent p-2 text-sm"
            rows={2}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Input
            data-testid="new-todo-tags"
            aria-label="New todo tags"
            placeholder="Tags (comma-separated)"
            value={newTags}
            onChange={(e) => setNewTags(e.target.value)}
          />
          <Button type="submit" disabled={add.isPending}>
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
          <p className="text-sm text-[var(--color-muted-foreground)]">
            {filtersActive ? "No todos match" : "No todos yet"}
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => {
              const t = item;
              const overdue = !isDoneTodo(t) && !!t.dueDate && t.dueDate < today;
              return (
              <li key={t.id} data-testid="todo-item" className="flex flex-wrap items-center gap-3">
                <input
                  type="checkbox"
                  data-testid="todo-done"
                  aria-label={`Mark "${t.title}" as done`}
                  checked={isDoneTodo(t)}
                  onChange={() => toggle.mutate(t)}
                />
                <PriorityIcon todoId={t.id} title={t.title} priority={t.priority} />
                <span className={`flex-1 ${isDoneTodo(t) ? "line-through text-[var(--color-muted-foreground)]" : ""}`}>
                  {t.title}
                </span>
                <SubtaskProgress todoId={t.id} count={t.subtaskCount} done={t.subtasksDone} />
                {overdue && (
                  <span data-testid="todo-overdue" className="text-sm font-medium text-[var(--color-destructive)]">
                    Overdue
                  </span>
                )}
                <input
                  type="date"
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
                  className={overdue ? "text-[var(--color-destructive)]" : ""}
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
                  className="h-9 rounded-md border border-[var(--color-input)] bg-transparent px-2 text-sm"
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
                  onClick={() => remove.mutate(t.id)}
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
      </CardContent>
    </Card>
  );
}
