import { Router } from "express";
import { CreateTodoSchema, UpdateTodoSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

/** A whitespace-only note is stored as no note. */
const normalizeNote = (note: string | null | undefined) => (note == null ? note : note.trim() === "" ? null : note);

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

  return router;
}
