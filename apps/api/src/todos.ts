import { Router } from "express";
import { CreateTodoSchema, UpdateTodoSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

export function todosRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

  router.get("/", async (_req, res) => {
    res.json(await store.listTodos(userId(res.locals)));
  });

  router.post("/", async (req, res) => {
    const parsed = CreateTodoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Title must be between 1 and 200 characters" });
      return;
    }
    res.status(201).json(await store.createTodo(userId(res.locals), parsed.data.title, parsed.data.dueDate));
  });

  router.patch("/:id", async (req, res) => {
    const parsed = UpdateTodoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide done (boolean) and/or dueDate (YYYY-MM-DD or null)" });
      return;
    }
    const todo = await store.updateTodo(userId(res.locals), req.params.id, {
      done: parsed.data.done,
      dueDate: parsed.data.dueDate,
    });
    if (!todo) {
      res.status(404).json({ error: "Todo not found" });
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
