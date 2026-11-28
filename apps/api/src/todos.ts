import express, { Router, type NextFunction, type Request, type Response } from "express";
import { CreateTodoSchema, EFFORT_INVALID, MoveTodosSchema, PrioritySchema, SortDirSchema, SortKeySchema, StageCategorySchema, START_AFTER_DUE, TagsSchema, UpdateTodoSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store, TodoFilter } from "./store";

/** A whitespace-only note is stored as no note. */
const normalizeNote = (note: string | null | undefined) => (note == null ? note : note.trim() === "" ? null : note);

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

const hasPrefix = (buf: Buffer, magic: number[]) => magic.every((b, i) => buf[i] === b);

const rawImage = express.raw({ type: ["image/png", "image/jpeg"], limit: MAX_ATTACHMENT_BYTES });

/** Only PNG and JPEG are accepted; anything else is 415 before the body is read. */
function imageBody(req: Request, res: Response, next: NextFunction) {
  const type = req.header("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "image/png" && type !== "image/jpeg") {
    res.status(415).json({ error: "Only image/png and image/jpeg are accepted" });
    return;
  }
  rawImage(req, res, (err?: unknown) => {
    if (!err) {
      next();
      return;
    }
    const e = err as { status?: number; statusCode?: number; type?: string };
    if (e.status === 413 || e.statusCode === 413 || e.type === "entity.too.large") {
      res.status(413).json({ error: "Image must be at most 2 MB" });
      return;
    }
    const status = e.status ?? e.statusCode;
    if (typeof status === "number" && status >= 400 && status < 500) {
      res.status(status).json({ error: "Could not read the image body" });
      return;
    }
    next(err);
  });
}

const MAX_QUERY_LENGTH = 200;

const FILTER_KEYS = ["listId", "tags", "q", "priority", "stageCategory", "sortBy", "sortDir"];
const PLAIN_TEXT_ERROR = "listId, tags, q, priority, stageCategory, sortBy and sortDir must each be given at most once as plain text";

/** Splits a comma-separated query value and validates every item; null when any item is invalid. */
function parseEnumList<T extends string>(raw: string | undefined, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }): T[] | null {
  const out: T[] = [];
  for (const item of (raw ?? "").split(",")) {
    if (item.trim() === "") continue;
    const parsed = schema.safeParse(item.trim());
    if (!parsed.success) return null;
    if (!out.includes(parsed.data)) out.push(parsed.data);
  }
  return out;
}

/** Parses the todo list query string; a string error means a 400 with that message. */
function parseTodoFilter(query: Request["query"]): TodoFilter | string {
  const { listId, tags, q, priority, stageCategory, sortBy, sortDir } = query;
  if (Object.keys(query).some((k) => FILTER_KEYS.some((f) => k.startsWith(`${f}[`) || k.startsWith(`${f}.`)))) return PLAIN_TEXT_ERROR;
  for (const v of [listId, tags, q, priority, stageCategory, sortBy, sortDir]) {
    if (v !== undefined && typeof v !== "string") return PLAIN_TEXT_ERROR;
  }
  if (typeof listId === "string" && listId.length > MAX_QUERY_LENGTH) return "listId is too long";
  if (typeof q === "string" && q.length > MAX_QUERY_LENGTH) return "q must be at most 200 characters";
  if (typeof tags === "string" && tags.length > MAX_QUERY_LENGTH) return "tags is too long";
  let parsedTags: string[] | undefined;
  if (typeof tags === "string" && tags.trim() !== "") {
    const raw = tags.split(",").filter((t) => t.trim() !== "");
    const parsed = TagsSchema.safeParse(raw);
    if (!parsed.success) return "tags must be at most 10 comma-separated tags of 1 to 30 characters";
    parsedTags = parsed.data;
  }
  const priorities = parseEnumList(priority as string | undefined, PrioritySchema);
  if (!priorities) return "priority must be a comma-separated list of urgent, high, medium, low, none";
  const categories = parseEnumList(stageCategory as string | undefined, StageCategorySchema);
  if (!categories) return "stageCategory must be a comma-separated list of backlog, not_started, in_progress, done, cancelled";
  const key = sortBy === undefined || sortBy === "" ? undefined : SortKeySchema.safeParse(sortBy);
  if (key && !key.success) return "sortBy must be one of priority, dueDate, endDate, createdAt, title";
  const dir = sortDir === undefined || sortDir === "" ? undefined : SortDirSchema.safeParse(sortDir);
  if (dir && !dir.success) return "sortDir must be asc or desc";
  const trimmedQ = typeof q === "string" ? q.trim() : "";
  return {
    listId: typeof listId === "string" && listId ? listId : undefined,
    tags: parsedTags,
    q: trimmedQ || undefined,
    priority: priorities.length > 0 ? priorities : undefined,
    stageCategory: categories.length > 0 ? categories : undefined,
    sortBy: key?.success ? key.data : undefined,
    sortDir: dir?.success ? dir.data : undefined,
  };
}

/** The headers every attachment download carries, whether authenticated or via a link. */
export function sendAttachment(res: Response, att: { contentType: string; data: Buffer }) {
  res
    .status(200)
    .set({
      "Content-Type": att.contentType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=0, must-revalidate",
      "Content-Disposition": "inline",
    })
    .send(att.data);
}

export function tagsRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));
  router.get("/", async (_req, res) => {
    res.json(await store.listTags((res.locals.user as User).id));
  });
  return router;
}

export function todosRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

  router.get("/", async (req, res) => {
    const filter = parseTodoFilter(req.query);
    if (typeof filter === "string") {
      res.status(400).json({ error: filter });
      return;
    }
    res.json(await store.listTodos(userId(res.locals), filter));
  });

  router.post("/", async (req, res) => {
    const parsed = CreateTodoSchema.safeParse(req.body);
    if (!parsed.success) {
      if (parsed.error.issues.some((i) => i.path[0] === "effortHours")) {
        res.status(400).json({ error: EFFORT_INVALID });
        return;
      }
      if (parsed.error.issues.some((i) => i.message === START_AFTER_DUE)) {
        res.status(400).json({ error: START_AFTER_DUE });
        return;
      }
      res.status(400).json({ error: "Title must be between 1 and 200 characters and note at most 2000 characters, and tags at most 10 of 1 to 30 characters each" });
      return;
    }
    const todo = await store.createTodo(
      userId(res.locals),
      parsed.data.title,
      parsed.data.dueDate,
      parsed.data.listId,
      normalizeNote(parsed.data.note),
      parsed.data.tags,
      parsed.data.stageId,
      parsed.data.startDate,
      parsed.data.effortHours,
      parsed.data.priority,
    );
    if (!todo) {
      res.status(404).json({ error: "List or stage not found" });
      return;
    }
    res.status(201).json(todo);
  });

  router.get("/stats", async (_req, res) => {
    res.json(await store.getTodoStats(userId(res.locals)));
  });

  router.get("/:id", async (req, res) => {
    const detail = await store.getTodoDetail(userId(res.locals), req.params.id);
    if (!detail) {
      res.status(404).json({ error: "Todo not found" });
      return;
    }
    res.json(detail);
  });

  router.get("/:id/thread", async (req, res) => {
    const thread = await store.listThread(userId(res.locals), req.params.id);
    if (!thread) {
      res.status(404).json({ error: "Todo not found" });
      return;
    }
    res.json(thread);
  });

  router.put("/board", async (req, res) => {
    const parsed = MoveTodosSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide stageId and orderedIds (at most 500 distinct ids)" });
      return;
    }
    const moved = await store.moveTodos(userId(res.locals), parsed.data.stageId, parsed.data.orderedIds);
    if (!moved) {
      res.status(404).json({ error: "Todo or stage not found" });
      return;
    }
    if ("refused" in moved) {
      res.status(409).json({ error: moved.refused });
      return;
    }
    res.json(moved);
  });

  router.patch("/:id", async (req, res) => {
    const parsed = UpdateTodoSchema.safeParse(req.body);
    if (!parsed.success) {
      if (parsed.error.issues.some((i) => i.path[0] === "effortHours")) {
        res.status(400).json({ error: EFFORT_INVALID });
        return;
      }
      if (parsed.error.issues.some((i) => i.message === START_AFTER_DUE)) {
        res.status(400).json({ error: START_AFTER_DUE });
        return;
      }
      res.status(400).json({ error: "Provide title (1 to 200 characters), done (boolean), stageId (string), priority (urgent, high, medium, low or none), dueDate (YYYY-MM-DD or null), startDate (YYYY-MM-DD or null, not after dueDate), effortHours (0 to 999 or null), listId (string or null) note (string up to 2000 characters or null) and/or tags (at most 10 strings of 1 to 30 characters)" });
      return;
    }
    const todo = await store.updateTodo(userId(res.locals), req.params.id, {
      title: parsed.data.title,
      done: parsed.data.done,
      dueDate: parsed.data.dueDate,
      startDate: parsed.data.startDate,
      effortHours: parsed.data.effortHours,
      listId: parsed.data.listId,
      note: normalizeNote(parsed.data.note),
      tags: parsed.data.tags,
      stageId: parsed.data.stageId,
      priority: parsed.data.priority,
    });
    if (todo === "start_after_due") {
      res.status(400).json({ error: START_AFTER_DUE });
      return;
    }
    if (!todo) {
      res.status(404).json({ error: "Todo, list or stage not found" });
      return;
    }
    if ("refused" in todo) {
      res.status(409).json({ error: todo.refused });
      return;
    }
    res.json(todo);
  });

  router.delete("/:id", async (req, res) => {
    const removed = await store.deleteTodo(userId(res.locals), req.params.id);
    if (!removed) {
      res.status(404).json({ error: "Todo not found" });
      return;
    }
    res.status(204).end();
  });

  router.post<{ id: string }>("/:id/attachments", imageBody, async (req, res) => {
    const body: unknown = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: "Image body is empty" });
      return;
    }
    const declared = req.header("content-type")?.split(";")[0].trim().toLowerCase();
    const actual = hasPrefix(body, PNG_MAGIC) ? "image/png" : hasPrefix(body, JPEG_MAGIC) ? "image/jpeg" : null;
    if (!actual || actual !== declared) {
      res.status(400).json({ error: "Body is not a valid PNG or JPEG image" });
      return;
    }
    const result = await store.addAttachment(userId(res.locals), req.params.id, actual, body);
    if (result === "not_found") {
      res.status(404).json({ error: "Todo not found" });
      return;
    }
    if (result === "limit") {
      res.status(409).json({ error: "A todo can have at most 3 images" });
      return;
    }
    res.status(201).json(result);
  });

  router.get("/:id/attachments/:attId", async (req, res) => {
    const att = await store.getAttachment(userId(res.locals), req.params.id, req.params.attId);
    if (!att) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    sendAttachment(res, att);
  });

  router.delete("/:id/attachments/:attId", async (req, res) => {
    const removed = await store.removeAttachment(userId(res.locals), req.params.id, req.params.attId);
    if (!removed) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    res.status(204).end();
  });

  return router;
}
