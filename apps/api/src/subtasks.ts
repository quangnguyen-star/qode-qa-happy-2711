import { Router } from "express";
import { CreateSubtaskSchema, MAX_SUBTASKS, UpdateSubtaskSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

const NOT_FOUND = { error: "Todo or subtask not found" };

/** Mounted at /api/todos/:id/subtasks; an unknown or foreign todo or subtask is a 404. */
export function subtasksRouter(store: Store): Router {
  const router = Router({ mergeParams: true });
  router.use(requireUser(store));

  const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

  router.get<{ id: string }>("/", async (req, res) => {
    const subtasks = await store.listSubtasks(userId(res.locals), req.params.id);
    if (!subtasks) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(subtasks);
  });

  router.post<{ id: string }>("/", async (req, res) => {
    const parsed = CreateSubtaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Title must be between 1 and 200 characters" });
      return;
    }
    const result = await store.addSubtask(userId(res.locals), req.params.id, parsed.data.title);
    if (result === "not_found") {
      res.status(404).json(NOT_FOUND);
      return;
    }
    if (result === "limit") {
      res.status(409).json({ error: `A todo can have at most ${MAX_SUBTASKS} subtasks` });
      return;
    }
    res.status(201).json(result);
  });

  router.patch<{ id: string; sid: string }>("/:sid", async (req, res) => {
    const parsed = UpdateSubtaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide title (1 to 200 characters), done (boolean) and/or position (integer, 0 or more)" });
      return;
    }
    const subtask = await store.updateSubtask(userId(res.locals), req.params.id, req.params.sid, parsed.data);
    if (!subtask) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(subtask);
  });

  router.delete<{ id: string; sid: string }>("/:sid", async (req, res) => {
    if (!(await store.deleteSubtask(userId(res.locals), req.params.id, req.params.sid))) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.status(204).end();
  });

  return router;
}
