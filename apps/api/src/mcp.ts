import express, { Router, type NextFunction, type Request, type Response } from "express";
import {
  AnnotationBodySchema,
  AnnotationViewSchema,
  CreateTodoSchema,
  EFFORT_INVALID,
  START_AFTER_DUE,
  TagsSchema,
  TodoStatusSchema,
  UpdateTodoSchema,
  type User,
} from "@scaffold/shared";
import { hashToken } from "./auth";
import type { Store } from "./store";

const PROTOCOL_VERSION = "2025-03-26";
const MAX_QUERY_LENGTH = 200;
const MAX_NOTE_LENGTH = 2000;

type Json = Record<string, unknown>;
type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (value: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const fail = (message: string): ToolResult => ({ content: [{ type: "text", text: message }], isError: true });
const NOT_FOUND = fail("not found");

const str = (description: string) => ({ type: "string", description });
const view = { type: "string", enum: AnnotationViewSchema.options, description: "Which view the annotation appears on" };
const status = { type: "string", enum: TodoStatusSchema.options, description: "todo, in_progress or done" };
const planning = {
  dueDate: { type: ["string", "null"], description: "Expected end, YYYY-MM-DD or null" },
  startDate: { type: ["string", "null"], description: "Start date, YYYY-MM-DD or null; not after dueDate" },
  effortHours: { type: ["number", "null"], description: "Planned effort, 0 to 999 hours or null" },
};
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
    status,
  }),
  tool("get_todo", "Get one todo, including its notes", { id: str("Todo id") }, ["id"]),
  tool(
    "create_todo",
    "Create a todo",
    { title: str("1 to 200 characters"), status, ...planning, note: str("Up to 2000 characters"), tags: { type: "array", items: { type: "string" } }, listId: str("List id") },
    ["title"],
  ),
  tool("update_todo", "Update a todo's title, status or planning fields", { id: str("Todo id"), title: str("1 to 200 characters"), status, ...planning }, ["id"]),
  tool("add_note", "Add a note to a todo, saved as written by Claude", { todoId: str("Todo id"), body: str("Note text") }, ["todoId", "body"]),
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

async function callTool(store: Store, userId: string, name: string, args: Json): Promise<ToolResult | null> {
  switch (name) {
    case "list_todos": {
      const { listId, tags, q, status: wanted } = args;
      if (listId !== undefined && (typeof listId !== "string" || listId.length > MAX_QUERY_LENGTH)) return fail("listId must be a string");
      if (q !== undefined && (typeof q !== "string" || q.length > MAX_QUERY_LENGTH)) return fail("q must be a string of at most 200 characters");
      const parsedTags = tags === undefined ? undefined : TagsSchema.safeParse(tags);
      if (parsedTags && !parsedTags.success) return fail("tags must be at most 10 strings of 1 to 30 characters");
      const parsedStatus = wanted === undefined ? undefined : TodoStatusSchema.safeParse(wanted);
      if (parsedStatus && !parsedStatus.success) return fail("status must be todo, in_progress or done");
      const found = await store.listTodos(userId, {
        listId: listId || undefined,
        tags: parsedTags?.data?.length ? parsedTags.data : undefined,
        q: typeof q === "string" ? q.trim() || undefined : undefined,
      });
      return ok(parsedStatus ? found.filter((t) => t.status === parsedStatus.data) : found);
    }
    case "get_todo": {
      const id = requiredId(args.id);
      if (!id) return fail("id is required");
      const todo = (await store.listTodos(userId)).find((t) => t.id === id);
      return todo ? ok(todo) : NOT_FOUND;
    }
    case "create_todo": {
      const parsed = CreateTodoSchema.safeParse(args);
      if (!parsed.success) return fail(describe(parsed.error));
      const { title, dueDate, listId, note, tags, status: st, startDate, effortHours } = parsed.data;
      const todo = await store.createTodo(userId, title, dueDate, listId, note?.trim() === "" ? null : note, tags, st, startDate, effortHours);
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
      const fields = { status: rest.status, dueDate: rest.dueDate, startDate: rest.startDate, effortHours: rest.effortHours };
      const hasField = Object.values(fields).some((v) => v !== undefined);
      if (!hasField && newTitle === undefined) return fail("Provide title, status, dueDate, startDate and/or effortHours");
      const patch: Json = {};
      if (hasField) {
        const parsed = UpdateTodoSchema.safeParse(fields);
        if (!parsed.success) return fail(describe(parsed.error));
        Object.assign(patch, { status: parsed.data.status, dueDate: parsed.data.dueDate, startDate: parsed.data.startDate, effortHours: parsed.data.effortHours });
      }
      const result = await store.updateTodo(userId, id, { ...patch, title: newTitle });
      if (result === "start_after_due") return fail(START_AFTER_DUE);
      return result ? ok(result) : NOT_FOUND;
    }
    case "add_note": {
      const todoId = requiredId(args.todoId);
      if (!todoId) return fail("todoId is required");
      const body = typeof args.body === "string" ? args.body.trim() : "";
      if (body === "" || body.length > MAX_NOTE_LENGTH) return fail("body must be between 1 and 2000 characters");
      const note = await store.addTodoNote(userId, todoId, body, "claude");
      return note ? ok(note) : NOT_FOUND;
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
