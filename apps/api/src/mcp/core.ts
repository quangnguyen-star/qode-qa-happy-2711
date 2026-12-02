import {
  AnnotationBodySchema,
  AnnotationViewSchema,
  CommentBodySchema,
  CreateTodoSchema,
  CreateSubtaskSchema,
  EFFORT_INVALID,
  MAX_SUBTASKS,
  PrioritySchema,
  SortDirSchema,
  SortKeySchema,
  UpdateSubtaskSchema,
  START_AFTER_DUE,
  TagsSchema,
  UpdateTodoSchema,
  type Stage,
} from "@scaffold/shared";
import { NOTE_TOO_LONG, type Store, type TodoFilter, type WriteOptions } from "../store";
import { describeIssue, notFound, ok, toolError, type ToolResult } from "./errors";
import type { Json, ToolDef } from "./registry";

type Refused = { refused: string };

const MAX_QUERY_LENGTH = 200;
const MAX_NOTE_LENGTH = 2000;
const CLAUDE: WriteOptions = { source: "claude" };

const describe = (error: Parameters<typeof describeIssue>[0]) =>
  error.issues.some((i) => i.message === START_AFTER_DUE)
    ? { error: START_AFTER_DUE, field: "startDate" }
    : error.issues.some((i) => i.path[0] === "effortHours")
      ? { error: EFFORT_INVALID, field: "effortHours" }
      : describeIssue(error);
const invalidParse = (error: Parameters<typeof describeIssue>[0]) => {
  const d = describe(error);
  return invalid(d.error, d.field);
};
const invalid = (error: string, field?: string) => toolError(400, error, field);

const str = (description: string) => ({ type: "string", description });
const view = { type: "string", enum: AnnotationViewSchema.options, description: "Which view the annotation appears on" };
const stage = { type: "string", description: "Stage name (case-insensitive) or id; see list_stages" };
const planning = {
  dueDate: { type: ["string", "null"], description: "Expected end, YYYY-MM-DD or null" },
  startDate: { type: ["string", "null"], description: "Start date, YYYY-MM-DD or null; not after Expected end" },
  effortHours: { type: ["number", "null"], description: "Effort (hours), 0 to 999 or null" },
};
const priority = { type: "string", enum: PrioritySchema.options, description: "urgent, high, medium, low or none" };

const def = (name: string, description: string, properties: Json, required: string[], handler: ToolDef["handler"]): ToolDef => ({
  name,
  description,
  parameters: { type: "object", properties, required },
  handler,
});

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const requiredId = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
const isRefused = (v: unknown): v is Refused => isObject(v) && typeof v.refused === "string";

type StageChoice = { stage: Stage } | { error: ToolResult };

/** Looks up a stage by name or id for this user, turning every miss into a tool error. */
async function pickStage(store: Store, userId: string, wanted: unknown): Promise<StageChoice> {
  if (typeof wanted !== "string" || wanted.trim() === "" || wanted.length > MAX_QUERY_LENGTH) return { error: invalid("stage must be a stage name or id", "stage") };
  const found = await store.resolveStage(userId, wanted.trim());
  if (found === "ambiguous") return { error: invalid(`Stage "${wanted}" is ambiguous; use the stage id from list_stages`, "stage") };
  if (!found) return { error: notFound(`Stage "${wanted}" not found`, "stage") };
  return { stage: found };
}

/** Parses a list_todos priority argument (one value or an array); null when invalid. */
function parsePriorities(v: unknown): TodoFilter["priority"] | null {
  const parsed = PrioritySchema.array().max(5).safeParse(Array.isArray(v) ? v : [v]);
  return parsed.success ? [...new Set(parsed.data)] : null;
}

type UpdatePatch = Parameters<Store["updateTodo"]>[2];

export const tools: ToolDef[] = [
  def(
    "list_todos",
    "List your todos, optionally filtered",
    {
      listId: str("Only todos in this list"),
      tags: { type: "array", items: { type: "string" }, description: "Todos having all of these tags" },
      q: str("Case-insensitive title substring"),
      stage,
      priority: { oneOf: [priority, { type: "array", items: priority }], description: "Todos with this priority, or any of these" },
      sortBy: { type: "string", enum: SortKeySchema.options, description: "Sort key; default createdAt" },
      sortDir: { type: "string", enum: SortDirSchema.options, description: "asc or desc; default desc for createdAt, asc otherwise" },
      savedFilter: str("Name of one of your saved filters (case-insensitive); explicit arguments override its values"),
    },
    [],
    async ({ store, userId }, args) => {
      const { listId, tags, q, stage: wanted, priority: wantedPriority, sortBy, sortDir, savedFilter } = args;
      if (listId !== undefined && (typeof listId !== "string" || listId.length > MAX_QUERY_LENGTH)) return invalid("listId must be a string", "listId");
      if (q !== undefined && (typeof q !== "string" || q.length > MAX_QUERY_LENGTH)) return invalid("q must be a string of at most 200 characters", "q");
      const parsedTags = tags === undefined ? undefined : TagsSchema.safeParse(tags);
      if (parsedTags && !parsedTags.success) return invalid("tags must be at most 10 strings of 1 to 30 characters", "tags");
      const picked = wanted === undefined ? undefined : await pickStage(store, userId, wanted);
      if (picked && "error" in picked) return picked.error;
      const priorities = wantedPriority === undefined ? undefined : parsePriorities(wantedPriority);
      if (priorities === null) return invalid("priority must be one of, or an array of, urgent, high, medium, low, none", "priority");
      const key = sortBy === undefined ? undefined : SortKeySchema.safeParse(sortBy);
      if (key && !key.success) return invalid("sortBy must be one of priority, dueDate, endDate, createdAt, title", "sortBy");
      const dir = sortDir === undefined ? undefined : SortDirSchema.safeParse(sortDir);
      if (dir && !dir.success) return invalid("sortDir must be asc or desc", "sortDir");
      const shared = listId && typeof store.listSharedTodos === "function" ? await store.listSharedTodos(userId, listId) : null;
      if (shared) {
        const needle = typeof q === "string" ? q.trim().toLowerCase() : "";
        const wantedTags = parsedTags?.data ?? [];
        return ok(shared.filter((t) => wantedTags.every((tag) => t.tags.includes(tag)) && t.title.toLowerCase().includes(needle) && (!picked || t.stageId === picked.stage.id)));
      }
      let saved: Awaited<ReturnType<Store["findSavedFilterByName"]>> = null;
      if (savedFilter !== undefined) {
        if (typeof savedFilter !== "string" || savedFilter.trim() === "" || savedFilter.length > MAX_QUERY_LENGTH) return invalid("savedFilter must be the name of a saved filter", "savedFilter");
        saved = await store.findSavedFilterByName(userId, savedFilter.trim());
        if (!saved) return notFound(`Saved filter "${savedFilter}" not found`, "savedFilter");
      }
      const explicitTags = parsedTags?.data;
      const explicitQ = typeof q === "string" ? q.trim() : undefined;
      const pickedPriority = priorities ?? saved?.priority;
      const pickedTags = explicitTags ?? saved?.tags;
      const found = await store.listTodos(userId, {
        listId: listId || undefined,
        tags: pickedTags?.length ? pickedTags : undefined,
        q: (explicitQ ?? saved?.q) || undefined,
        priority: pickedPriority?.length ? pickedPriority : undefined,
        stageCategory: saved?.stageCategory.length ? saved.stageCategory : undefined,
        sortBy: key?.success ? key.data : saved?.sortBy,
        sortDir: dir?.success ? dir.data : saved?.sortDir,
      });
      return ok(picked ? found.filter((t) => t.stageId === picked.stage.id) : found);
    },
  ),
  def("get_todo", "Get one todo with its description (note), subtasks, comments and activity, newest first; legacy notes stay in notes", { id: str("Todo id") }, ["id"], async ({ store, userId }, args) => {
    const id = requiredId(args.id);
    if (!id) return invalid("id is required", "id");
    const todo = await store.getTodoDetail(userId, id);
    if (!todo) return notFound();
    const thread = (await store.listThread(userId, id)) ?? [];
    const comments = thread.flatMap((i) => (i.type === "comment" ? [{ id: i.id, body: i.body, source: i.source, createdAt: i.createdAt, editedAt: i.editedAt }] : []));
    const activity = thread.flatMap((i) => (i.type === "activity" ? [{ id: i.id, kind: i.kind, source: i.source, createdAt: i.createdAt, data: i.data }] : []));
    return ok({ ...todo, comments, activity });
  }),
  def(
    "create_todo",
    "Create a todo",
    { title: str("1 to 200 characters"), stage, priority, ...planning, note: str("Up to 2000 characters"), tags: { type: "array", items: { type: "string" } }, listId: str("List id") },
    ["title"],
    async ({ store, userId }, args) => {
      const parsed = CreateTodoSchema.safeParse(args);
      if (!parsed.success) return invalidParse(parsed.error);
      const { title, dueDate, listId, note, tags, startDate, effortHours, priority: newPriority } = parsed.data;
      const picked = args.stage === undefined ? undefined : await pickStage(store, userId, args.stage);
      if (picked && "error" in picked) return picked.error;
      const todo = await store.createTodo(userId, title, dueDate, listId, note?.trim() === "" ? null : note, tags, picked?.stage.id, startDate, effortHours, newPriority, CLAUDE);
      return todo ? ok(todo) : notFound("list not found", "listId");
    },
  ),
  def(
    "update_todo",
    "Update a todo's title, description, stage, priority or planning fields; note replaces the whole description (empty or null clears it); a stage change obeys the workflow",
    { id: str("Todo id"), title: str("1 to 200 characters"), note: { type: ["string", "null"], description: "New description, replacing the old one; up to 2000 characters" }, stage, priority, ...planning },
    ["id"],
    async ({ store, userId }, args) => {
      const id = requiredId(args.id);
      if (!id) return invalid("id is required", "id");
      const { title, note, ...rest } = args;
      let newTitle: string | undefined;
      if (title !== undefined) {
        const parsedTitle = CreateTodoSchema.safeParse({ title });
        if (!parsedTitle.success) return invalid("title must be between 1 and 200 characters", "title");
        newTitle = parsedTitle.data.title;
      }
      let newNote: string | null | undefined;
      if (note !== undefined) {
        const parsedNote = UpdateTodoSchema.safeParse({ note });
        if (!parsedNote.success) return invalid("note must be at most 2000 characters", "note");
        newNote = typeof parsedNote.data.note === "string" && parsedNote.data.note.trim() !== "" ? parsedNote.data.note : null;
      }
      const fields = { dueDate: rest.dueDate, startDate: rest.startDate, effortHours: rest.effortHours };
      const hasField = Object.values(fields).some((v) => v !== undefined);
      let newPriority: UpdatePatch["priority"];
      if (rest.priority !== undefined) {
        const parsedPriority = PrioritySchema.safeParse(rest.priority);
        if (!parsedPriority.success) return invalid("priority must be one of urgent, high, medium, low, none", "priority");
        newPriority = parsedPriority.data;
      }
      if (!hasField && newTitle === undefined && newNote === undefined && rest.stage === undefined && newPriority === undefined) return invalid("Provide title, note, stage, priority, dueDate, startDate and/or effortHours");
      const picked = rest.stage === undefined ? undefined : await pickStage(store, userId, rest.stage);
      if (picked && "error" in picked) return picked.error;
      const patch: Json = {};
      if (hasField) {
        const parsed = UpdateTodoSchema.safeParse(fields);
        if (!parsed.success) return invalidParse(parsed.error);
        Object.assign(patch, { dueDate: parsed.data.dueDate, startDate: parsed.data.startDate, effortHours: parsed.data.effortHours });
      }
      const result = await store.updateTodo(userId, id, { ...patch, title: newTitle, note: newNote, stageId: picked?.stage.id, priority: newPriority } as UpdatePatch, CLAUDE);
      if (result === "start_after_due") return invalid(START_AFTER_DUE, "startDate");
      if (isRefused(result)) return toolError(409, result.refused, "stage");
      return result ? ok(result) : notFound();
    },
  ),
  def("list_stages", "List your workflow stages and the stages each one may move to", {}, [], async ({ store, userId }) => {
    const stages = await store.listStages(userId);
    const named = new Map(stages.map((s) => [s.id, s.name]));
    return ok(
      stages.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        allowedNext: s.allowedNext && s.allowedNext.flatMap((id) => (named.has(id) ? [{ id, name: named.get(id) }] : [])),
      })),
    );
  }),
  def("move_todo", "Move a todo to another stage, following the workflow", { id: str("Todo id"), stage }, ["id", "stage"], async ({ store, userId }, args) => {
    const id = requiredId(args.id);
    if (!id) return invalid("id is required", "id");
    const picked = await pickStage(store, userId, args.stage);
    if ("error" in picked) return picked.error;
    const result = await store.updateTodo(userId, id, { stageId: picked.stage.id } as UpdatePatch, CLAUDE);
    if (isRefused(result)) return toolError(409, result.refused, "stage");
    return result && result !== "start_after_due" ? ok(result) : notFound();
  }),
  def("add_subtask", "Add a subtask to a todo", { todoId: str("Todo id"), title: str("1 to 200 characters") }, ["todoId", "title"], async ({ store, userId }, args) => {
    const todoId = requiredId(args.todoId);
    if (!todoId) return invalid("todoId is required", "todoId");
    const parsed = CreateSubtaskSchema.safeParse({ title: args.title });
    if (!parsed.success) return invalid("title must be between 1 and 200 characters", "title");
    const result = await store.addSubtask(userId, todoId, parsed.data.title);
    if (result === "not_found") return notFound();
    if (result === "limit") return toolError(409, `A todo can have at most ${MAX_SUBTASKS} subtasks`);
    return ok(result);
  }),
  def(
    "update_subtask",
    "Update a subtask's title, done flag or position",
    { todoId: str("Todo id"), subtaskId: str("Subtask id"), title: str("1 to 200 characters"), done: { type: "boolean" }, position: { type: "integer", minimum: 0, description: "New zero-based position" } },
    ["todoId", "subtaskId"],
    async ({ store, userId }, args) => {
      const todoId = requiredId(args.todoId);
      const subtaskId = requiredId(args.subtaskId);
      if (!todoId) return invalid("todoId is required", "todoId");
      if (!subtaskId) return invalid("subtaskId is required", "subtaskId");
      const { title, done, position } = args;
      const parsed = UpdateSubtaskSchema.safeParse({ title, done, position });
      if (!parsed.success) return invalid("Provide title (1 to 200 characters), done (boolean) and/or position (integer, 0 or more)");
      const subtask = await store.updateSubtask(userId, todoId, subtaskId, parsed.data, CLAUDE);
      return subtask ? ok(subtask) : notFound();
    },
  ),
  def("delete_subtask", "Delete a subtask", { todoId: str("Todo id"), subtaskId: str("Subtask id") }, ["todoId", "subtaskId"], async ({ store, userId }, args) => {
    const todoId = requiredId(args.todoId);
    const subtaskId = requiredId(args.subtaskId);
    if (!todoId) return invalid("todoId is required", "todoId");
    if (!subtaskId) return invalid("subtaskId is required", "subtaskId");
    return (await store.deleteSubtask(userId, todoId, subtaskId)) ? ok({ deleted: true }) : notFound();
  }),
  def("list_saved_filters", "List your saved filters", {}, [], async ({ store, userId }) => ok(await store.listSavedFilters(userId))),
  def(
    "add_note",
    "Append text to a todo's description after a blank line; refused untouched if the description would exceed 2000 characters",
    { todoId: str("Todo id"), body: str("Text to append, 1 to 2000 characters") },
    ["todoId", "body"],
    async ({ store, userId }, args) => {
      const todoId = requiredId(args.todoId);
      if (!todoId) return invalid("todoId is required", "todoId");
      const body = typeof args.body === "string" ? args.body.trim() : "";
      if (body === "" || body.length > MAX_NOTE_LENGTH) return invalid("body must be between 1 and 2000 characters", "body");
      try {
        const note = await store.addTodoNote(userId, todoId, body, "claude");
        return note ? ok(note) : notFound();
      } catch (err) {
        if (err instanceof Error && err.message === NOTE_TOO_LONG) return invalid(NOTE_TOO_LONG, "body");
        throw err;
      }
    },
  ),
  def("add_comment", "Post a comment on a todo, shown as via Claude", { todoId: str("Todo id"), body: str("1 to 2000 characters") }, ["todoId", "body"], async ({ store, userId }, args) => {
    const todoId = requiredId(args.todoId);
    if (!todoId) return invalid("todoId is required", "todoId");
    const parsed = CommentBodySchema.safeParse({ body: args.body });
    if (!parsed.success) return invalid("body must be between 1 and 2000 characters", "body");
    const comment = await store.addComment(userId, todoId, parsed.data.body, "claude");
    return comment ? ok(comment) : notFound();
  }),
  def("annotate", "Set the annotation on a todo for one view, saved as written by Claude", { todoId: str("Todo id"), view, body: str("1 to 500 characters") }, ["todoId", "view", "body"], async ({ store, userId }, args) => {
    const todoId = requiredId(args.todoId);
    if (!todoId) return invalid("todoId is required", "todoId");
    const parsedView = AnnotationViewSchema.safeParse(args.view);
    if (!parsedView.success) return invalid("view must be list, board, timeline or progress", "view");
    const body = AnnotationBodySchema.safeParse(args.body);
    if (!body.success) return invalid("body must be between 1 and 500 characters", "body");
    const annotation = await store.upsertAnnotation(userId, todoId, parsedView.data, body.data, "claude");
    return annotation ? ok(annotation) : notFound();
  }),
];
