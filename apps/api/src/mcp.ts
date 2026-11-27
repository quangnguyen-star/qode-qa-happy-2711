import express, { Router, type NextFunction, type Request, type Response } from "express";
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
  type User,
} from "@scaffold/shared";
import { hashToken } from "./auth";
import { NOTE_TOO_LONG, type Store, type TodoFilter, type WriteOptions } from "./store";

type Refused = { refused: string };

const PROTOCOL_VERSION = "2025-03-26";
const MAX_QUERY_LENGTH = 200;
const MAX_NOTE_LENGTH = 2000;
const CLAUDE: WriteOptions = { source: "claude" };

type Json = Record<string, unknown>;
type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (value: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const fail = (message: string): ToolResult => ({ content: [{ type: "text", text: message }], isError: true });
const NOT_FOUND = fail("not found");

const str = (description: string) => ({ type: "string", description });
const view = { type: "string", enum: AnnotationViewSchema.options, description: "Which view the annotation appears on" };
const stage = { type: "string", description: "Stage name (case-insensitive) or id; see list_stages" };
const planning = {
  dueDate: { type: ["string", "null"], description: "Expected end, YYYY-MM-DD or null" },
  startDate: { type: ["string", "null"], description: "Start date, YYYY-MM-DD or null; not after dueDate" },
  effortHours: { type: ["number", "null"], description: "Planned effort, 0 to 999 hours or null" },
};
const priority = { type: "string", enum: PrioritySchema.options, description: "urgent, high, medium, low or none" };
const tool = (name: string, description: string, properties: Json, required: string[] = []) => ({
  name,
  description,
  inputSchema: { type: "object", properties, required },
});

const TOOLS = [
  tool("list_todos", "List your todos, optionally filtered", {
    listId: str("Only todos in this list"),
    tags: { type: "array", items: { type: "string" }, description: "Todos having all of these tags" },
    q: str("Case-insensitive title substring"),
    stage,
    priority: { oneOf: [priority, { type: "array", items: priority }], description: "Todos with this priority, or any of these" },
    sortBy: { type: "string", enum: SortKeySchema.options, description: "Sort key; default createdAt" },
    sortDir: { type: "string", enum: SortDirSchema.options, description: "asc or desc; default desc for createdAt, asc otherwise" },
    savedFilter: str("Name of one of your saved filters (case-insensitive); explicit arguments override its values"),
  }),
  tool("get_todo", "Get one todo with its description (note), subtasks, comments and activity, newest first; legacy notes stay in notes", { id: str("Todo id") }, ["id"]),
  tool(
    "create_todo",
    "Create a todo",
    { title: str("1 to 200 characters"), stage, priority, ...planning, note: str("Up to 2000 characters"), tags: { type: "array", items: { type: "string" } }, listId: str("List id") },
    ["title"],
  ),
  tool("update_todo", "Update a todo's title, stage, priority or planning fields; a stage change obeys the workflow", { id: str("Todo id"), title: str("1 to 200 characters"), stage, priority, ...planning }, ["id"]),
  tool("list_stages", "List your workflow stages and the stages each one may move to", {}),
  tool("move_todo", "Move a todo to another stage, following the workflow", { id: str("Todo id"), stage }, ["id", "stage"]),
  tool("add_subtask", "Add a subtask to a todo", { todoId: str("Todo id"), title: str("1 to 200 characters") }, ["todoId", "title"]),
  tool(
    "update_subtask",
    "Update a subtask's title, done flag or position",
    { todoId: str("Todo id"), subtaskId: str("Subtask id"), title: str("1 to 200 characters"), done: { type: "boolean" }, position: { type: "integer", minimum: 0, description: "New zero-based position" } },
    ["todoId", "subtaskId"],
  ),
  tool("delete_subtask", "Delete a subtask", { todoId: str("Todo id"), subtaskId: str("Subtask id") }, ["todoId", "subtaskId"]),
  tool("list_saved_filters", "List your saved filters", {}),
  tool("add_note", "Append text to a todo's description after a blank line; refused untouched if the description would exceed 2000 characters", { todoId: str("Todo id"), body: str("Text to append, 1 to 2000 characters") }, ["todoId", "body"]),
  tool("add_comment", "Post a comment on a todo, shown as via Claude", { todoId: str("Todo id"), body: str("1 to 2000 characters") }, ["todoId", "body"]),
  tool("annotate", "Set the annotation on a todo for one view, saved as written by Claude", { todoId: str("Todo id"), view, body: str("1 to 500 characters") }, ["todoId", "view", "body"]),
];

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** First human-readable message for a failed zod parse, preferring the shared planning-field messages. */
function describe(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  if (error.issues.some((i) => i.message === START_AFTER_DUE)) return START_AFTER_DUE;
  if (error.issues.some((i) => i.path[0] === "effortHours")) return EFFORT_INVALID;
  const issue = error.issues[0];
  return issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message;
}

const requiredId = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

const isRefused = (v: unknown): v is Refused => isObject(v) && typeof v.refused === "string";

type StageChoice = { stage: Stage } | { error: ToolResult };

/** Looks up a stage by name or id for this user, turning every miss into a tool error. */
async function pickStage(store: Store, userId: string, wanted: unknown): Promise<StageChoice> {
  if (typeof wanted !== "string" || wanted.trim() === "" || wanted.length > MAX_QUERY_LENGTH) return { error: fail("stage must be a stage name or id") };
  const found = await store.resolveStage(userId, wanted.trim());
  if (found === "ambiguous") return { error: fail(`Stage "${wanted}" is ambiguous; use the stage id from list_stages`) };
  if (!found) return { error: fail(`Stage "${wanted}" not found`) };
  return { stage: found };
}

/** Parses a list_todos priority argument (one value or an array); null when invalid. */
function parsePriorities(v: unknown): TodoFilter["priority"] | null {
  const parsed = PrioritySchema.array().max(5).safeParse(Array.isArray(v) ? v : [v]);
  return parsed.success ? [...new Set(parsed.data)] : null;
}

async function callTool(store: Store, userId: string, name: string, args: Json): Promise<ToolResult | null> {
  switch (name) {
    case "list_todos": {
      const { listId, tags, q, stage: wanted, priority: wantedPriority, sortBy, sortDir, savedFilter } = args;
      if (listId !== undefined && (typeof listId !== "string" || listId.length > MAX_QUERY_LENGTH)) return fail("listId must be a string");
      if (q !== undefined && (typeof q !== "string" || q.length > MAX_QUERY_LENGTH)) return fail("q must be a string of at most 200 characters");
      const parsedTags = tags === undefined ? undefined : TagsSchema.safeParse(tags);
      if (parsedTags && !parsedTags.success) return fail("tags must be at most 10 strings of 1 to 30 characters");
      const picked = wanted === undefined ? undefined : await pickStage(store, userId, wanted);
      if (picked && "error" in picked) return picked.error;
      const priorities = wantedPriority === undefined ? undefined : parsePriorities(wantedPriority);
      if (priorities === null) return fail("priority must be one of, or an array of, urgent, high, medium, low, none");
      const key = sortBy === undefined ? undefined : SortKeySchema.safeParse(sortBy);
      if (key && !key.success) return fail("sortBy must be one of priority, dueDate, endDate, createdAt, title");
      const dir = sortDir === undefined ? undefined : SortDirSchema.safeParse(sortDir);
      if (dir && !dir.success) return fail("sortDir must be asc or desc");
      let saved: Awaited<ReturnType<Store["findSavedFilterByName"]>> = null;
      if (savedFilter !== undefined) {
        if (typeof savedFilter !== "string" || savedFilter.trim() === "" || savedFilter.length > MAX_QUERY_LENGTH) return fail("savedFilter must be the name of a saved filter");
        saved = await store.findSavedFilterByName(userId, savedFilter.trim());
        if (!saved) return fail(`Saved filter "${savedFilter}" not found`);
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
    }
    case "get_todo": {
      const id = requiredId(args.id);
      if (!id) return fail("id is required");
      const todo = await store.getTodoDetail(userId, id);
      if (!todo) return NOT_FOUND;
      const thread = (await store.listThread(userId, id)) ?? [];
      const comments = thread.flatMap((i) => (i.type === "comment" ? [{ id: i.id, body: i.body, source: i.source, createdAt: i.createdAt, editedAt: i.editedAt }] : []));
      const activity = thread.flatMap((i) => (i.type === "activity" ? [{ id: i.id, kind: i.kind, source: i.source, createdAt: i.createdAt, data: i.data }] : []));
      return ok({ ...todo, comments, activity });
    }
    case "create_todo": {
      const parsed = CreateTodoSchema.safeParse(args);
      if (!parsed.success) return fail(describe(parsed.error));
      const { title, dueDate, listId, note, tags, startDate, effortHours, priority: newPriority } = parsed.data;
      const picked = args.stage === undefined ? undefined : await pickStage(store, userId, args.stage);
      if (picked && "error" in picked) return picked.error;
      const todo = await store.createTodo(userId, title, dueDate, listId, note?.trim() === "" ? null : note, tags, picked?.stage.id, startDate, effortHours, newPriority, CLAUDE);
      return todo ? ok(todo) : fail("list not found");
    }
    case "update_todo": {
      const id = requiredId(args.id);
      if (!id) return fail("id is required");
      const { title, ...rest } = args;
      let newTitle: string | undefined;
      if (title !== undefined) {
        const parsedTitle = CreateTodoSchema.safeParse({ title });
        if (!parsedTitle.success) return fail("title must be between 1 and 200 characters");
        newTitle = parsedTitle.data.title;
      }
      const fields = { dueDate: rest.dueDate, startDate: rest.startDate, effortHours: rest.effortHours };
      const hasField = Object.values(fields).some((v) => v !== undefined);
      let newPriority: Parameters<Store["updateTodo"]>[2]["priority"];
      if (rest.priority !== undefined) {
        const parsedPriority = PrioritySchema.safeParse(rest.priority);
        if (!parsedPriority.success) return fail("priority must be one of urgent, high, medium, low, none");
        newPriority = parsedPriority.data;
      }
      if (!hasField && newTitle === undefined && rest.stage === undefined && newPriority === undefined) return fail("Provide title, stage, priority, dueDate, startDate and/or effortHours");
      const picked = rest.stage === undefined ? undefined : await pickStage(store, userId, rest.stage);
      if (picked && "error" in picked) return picked.error;
      const patch: Json = {};
      if (hasField) {
        const parsed = UpdateTodoSchema.safeParse(fields);
        if (!parsed.success) return fail(describe(parsed.error));
        Object.assign(patch, { dueDate: parsed.data.dueDate, startDate: parsed.data.startDate, effortHours: parsed.data.effortHours });
      }
      const result = await store.updateTodo(userId, id, { ...patch, title: newTitle, stageId: picked?.stage.id, priority: newPriority } as Parameters<Store["updateTodo"]>[2], CLAUDE);
      if (result === "start_after_due") return fail(START_AFTER_DUE);
      if (isRefused(result)) return fail(result.refused);
      return result ? ok(result) : NOT_FOUND;
    }
    case "list_stages": {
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
    }
    case "move_todo": {
      const id = requiredId(args.id);
      if (!id) return fail("id is required");
      const picked = await pickStage(store, userId, args.stage);
      if ("error" in picked) return picked.error;
      const result = await store.updateTodo(userId, id, { stageId: picked.stage.id } as Parameters<Store["updateTodo"]>[2], CLAUDE);
      if (isRefused(result)) return fail(result.refused);
      return result && result !== "start_after_due" ? ok(result) : NOT_FOUND;
    }
    case "add_subtask": {
      const todoId = requiredId(args.todoId);
      if (!todoId) return fail("todoId is required");
      const parsed = CreateSubtaskSchema.safeParse({ title: args.title });
      if (!parsed.success) return fail("title must be between 1 and 200 characters");
      const result = await store.addSubtask(userId, todoId, parsed.data.title);
      if (result === "not_found") return NOT_FOUND;
      if (result === "limit") return fail(`A todo can have at most ${MAX_SUBTASKS} subtasks`);
      return ok(result);
    }
    case "update_subtask": {
      const todoId = requiredId(args.todoId);
      const subtaskId = requiredId(args.subtaskId);
      if (!todoId || !subtaskId) return fail("todoId and subtaskId are required");
      const { title, done, position } = args;
      const parsed = UpdateSubtaskSchema.safeParse({ title, done, position });
      if (!parsed.success) return fail("Provide title (1 to 200 characters), done (boolean) and/or position (integer, 0 or more)");
      const subtask = await store.updateSubtask(userId, todoId, subtaskId, parsed.data, CLAUDE);
      return subtask ? ok(subtask) : NOT_FOUND;
    }
    case "delete_subtask": {
      const todoId = requiredId(args.todoId);
      const subtaskId = requiredId(args.subtaskId);
      if (!todoId || !subtaskId) return fail("todoId and subtaskId are required");
      return (await store.deleteSubtask(userId, todoId, subtaskId)) ? ok({ deleted: true }) : NOT_FOUND;
    }
    case "list_saved_filters":
      return ok(await store.listSavedFilters(userId));
    case "add_note": {
      const todoId = requiredId(args.todoId);
      if (!todoId) return fail("todoId is required");
      const body = typeof args.body === "string" ? args.body.trim() : "";
      if (body === "" || body.length > MAX_NOTE_LENGTH) return fail("body must be between 1 and 2000 characters");
      try {
        const note = await store.addTodoNote(userId, todoId, body, "claude");
        return note ? ok(note) : NOT_FOUND;
      } catch (err) {
        if (err instanceof Error && err.message === NOTE_TOO_LONG) return fail(NOTE_TOO_LONG);
        throw err;
      }
    }
    case "add_comment": {
      const todoId = requiredId(args.todoId);
      if (!todoId) return fail("todoId is required");
      const parsed = CommentBodySchema.safeParse({ body: args.body });
      if (!parsed.success) return fail("body must be between 1 and 2000 characters");
      const comment = await store.addComment(userId, todoId, parsed.data.body, "claude");
      return comment ? ok(comment) : NOT_FOUND;
    }
    case "annotate": {
      const todoId = requiredId(args.todoId);
      if (!todoId) return fail("todoId is required");
      const parsedView = AnnotationViewSchema.safeParse(args.view);
      if (!parsedView.success) return fail("view must be list, board, timeline or progress");
      const body = AnnotationBodySchema.safeParse(args.body);
      if (!body.success) return fail("body must be between 1 and 500 characters");
      const annotation = await store.upsertAnnotation(userId, todoId, parsedView.data, body.data, "claude");
      return annotation ? ok(annotation) : NOT_FOUND;
    }
    default:
      return null;
  }
}

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** Stateless MCP over HTTP: one JSON-RPC message per POST, answered with application/json. */
export function mcpRouter(store: Store): Router {
  const router = Router();

  router.use(async (req: Request, res: Response, next: NextFunction) => {
    const match = /^Bearer (tdk_\S+)$/.exec(req.headers.authorization ?? "");
    const user = match ? await store.findApiKeyUser(hashToken(match[1])) : null;
    if (!user) {
      res.status(401).set("WWW-Authenticate", "Bearer").json({ error: "Invalid API key" });
      return;
    }
    res.locals.user = user satisfies User;
    next();
  });

  router.all("/", (req, res, next) => {
    if (req.method === "POST") {
      next();
      return;
    }
    res.status(405).set("Allow", "POST").json({ error: "Method not allowed" });
  });

  router.post("/", express.json({ limit: "100kb" }), async (req, res) => {
    const msg: unknown = req.body;
    if (!isObject(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      res.status(400).json(rpcError(isObject(msg) ? msg.id : null, -32600, "Invalid Request"));
      return;
    }
    const { id, method } = msg;
    const params = isObject(msg.params) ? msg.params : {};
    const reply = (result: unknown) => res.json({ jsonrpc: "2.0", id, result });

    if (method.startsWith("notifications/")) {
      res.status(202).end();
      return;
    }
    if (id === undefined) {
      res.status(202).end();
      return;
    }
    switch (method) {
      case "initialize":
        reply({
          protocolVersion: typeof params.protocolVersion === "string" ? params.protocolVersion : PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "todo-app", version: "1.0.0" },
        });
        return;
      case "ping":
        reply({});
        return;
      case "tools/list":
        reply({ tools: TOOLS });
        return;
      case "tools/call": {
        const name = params.name;
        if (typeof name !== "string" || !TOOLS.some((t) => t.name === name)) {
          res.json(rpcError(id, -32602, "Unknown tool"));
          return;
        }
        const args = isObject(params.arguments) ? params.arguments : {};
        const result = await callTool(store, (res.locals.user as User).id, name, args);
        reply(result ?? fail("not found"));
        return;
      }
      default:
        res.json(rpcError(id, -32601, "Method not found"));
    }
  });

  router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const status = (err as { status?: number }).status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      res.status(status).json(rpcError(null, -32700, "Parse error"));
      return;
    }
    next(err);
  });

  return router;
}
