import { Router } from "express";
import { CreateSavedFilterSchema, UpdateSavedFilterSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

const NOT_FOUND = { error: "Saved filter not found" };
const DUPLICATE = { error: "You already have a saved filter with that name" };

export function savedFiltersRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

  router.get("/", async (_req, res) => {
    res.json(await store.listSavedFilters(userId(res.locals)));
  });

  router.post("/", async (req, res) => {
    const parsed = CreateSavedFilterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide name (1 to 60 characters), tags, q, priority, stageCategory, sortBy and sortDir" });
      return;
    }
    const result = await store.createSavedFilter(userId(res.locals), parsed.data);
    if (result === "duplicate") {
      res.status(409).json(DUPLICATE);
      return;
    }
    res.status(201).json(result);
  });

  router.patch("/:id", async (req, res) => {
    const parsed = UpdateSavedFilterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Name must be between 1 and 60 characters" });
      return;
    }
    const result = await store.renameSavedFilter(userId(res.locals), req.params.id, parsed.data.name);
    if (!result) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    if (result === "duplicate") {
      res.status(409).json(DUPLICATE);
      return;
    }
    res.json(result);
  });

  router.delete("/:id", async (req, res) => {
    if (!(await store.deleteSavedFilter(userId(res.locals), req.params.id))) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.status(204).end();
  });

  return router;
}
