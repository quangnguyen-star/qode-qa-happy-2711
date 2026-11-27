import express, { Router, type NextFunction, type Request, type Response } from "express";
import { CreateTodoSchema, UpdateTodoSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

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

export function todosRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

  router.get("/", async (req, res) => {
    const listId = typeof req.query.listId === "string" && req.query.listId ? req.query.listId : undefined;
    res.json(await store.listTodos(userId(res.locals), listId));
  });

  router.post("/", async (req, res) => {
    const parsed = CreateTodoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Title must be between 1 and 200 characters and note at most 2000 characters" });
      return;
    }
    const todo = await store.createTodo(
      userId(res.locals),
      parsed.data.title,
      parsed.data.dueDate,
      parsed.data.listId,
      normalizeNote(parsed.data.note),
    );
    if (!todo) {
      res.status(404).json({ error: "List not found" });
      return;
    }
    res.status(201).json(todo);
  });

  router.patch("/:id", async (req, res) => {
    const parsed = UpdateTodoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide done (boolean), dueDate (YYYY-MM-DD or null) listId (string or null) and/or note (string up to 2000 characters or null)" });
      return;
    }
    const todo = await store.updateTodo(userId(res.locals), req.params.id, {
      done: parsed.data.done,
      dueDate: parsed.data.dueDate,
      listId: parsed.data.listId,
      note: normalizeNote(parsed.data.note),
    });
    if (!todo) {
      res.status(404).json({ error: "Todo or list not found" });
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

  router.post("/:id/attachments", imageBody, async (req, res) => {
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
    res
      .status(200)
      .set({
        "Content-Type": att.contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=0, must-revalidate",
        "Content-Disposition": "inline",
      })
      .send(att.data);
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
