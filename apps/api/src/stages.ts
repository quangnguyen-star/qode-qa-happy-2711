import { Router } from "express";
import { CreateStageSchema, ReorderStagesSchema, UpdateStageSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

const STAGE_NOT_FOUND = { error: "Stage not found" };
const BAD_ALLOWED_NEXT = { error: "allowedNext must list only your own stages" };

export function stagesRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

  router.get("/", async (_req, res) => {
    res.json(await store.listStages(userId(res.locals)));
  });

  router.post("/", async (req, res) => {
    const parsed = CreateStageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide name (1 to 40 characters), color (#rrggbb), category (backlog, not_started, in_progress, done or cancelled) and optionally allowedNext" });
      return;
    }
    const stage = await store.createStage(userId(res.locals), parsed.data);
    if (stage === "bad_allowed_next") {
      res.status(400).json(BAD_ALLOWED_NEXT);
      return;
    }
    res.status(201).json(stage);
  });

  router.put("/order", async (req, res) => {
    const parsed = ReorderStagesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide orderedIds (distinct stage ids)" });
      return;
    }
    const ordered = await store.reorderStages(userId(res.locals), parsed.data.orderedIds);
    if (ordered === "not_found") {
      res.status(400).json({ error: "orderedIds must list exactly your stages" });
      return;
    }
    res.json(ordered);
  });

  router.patch("/:id", async (req, res) => {
    const parsed = UpdateStageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide name (1 to 40 characters), color (#rrggbb) and/or allowedNext; the category cannot change" });
      return;
    }
    const stage = await store.updateStage(userId(res.locals), req.params.id, parsed.data);
    if (stage === "not_found") {
      res.status(404).json(STAGE_NOT_FOUND);
      return;
    }
    if (stage === "bad_allowed_next") {
      res.status(400).json(BAD_ALLOWED_NEXT);
      return;
    }
    res.json(stage);
  });

  router.delete("/:id", async (req, res) => {
    const { moveTo } = req.query;
    if (moveTo !== undefined && (typeof moveTo !== "string" || moveTo === "")) {
      res.status(400).json({ error: "moveTo must be a stage id" });
      return;
    }
    const me = userId(res.locals);
    const result = await store.deleteStage(me, req.params.id, moveTo);
    if (result === true) {
      res.status(204).end();
      return;
    }
    if (result === "not_found") {
      res.status(404).json(STAGE_NOT_FOUND);
      return;
    }
    if (result === "last_of_category") {
      res.status(409).json({ error: "Cannot delete the only Done or only Not started stage" });
      return;
    }
    if (result === "needs_move_to") {
      const stats = await store.getTodoStats(me);
      const todoCount = stats.byStage.find((s) => s.stageId === req.params.id)?.count ?? 0;
      res.status(409).json({ error: "This stage has todos; pass moveTo with the id of another stage to move them to", todoCount });
      return;
    }
    res.status(400).json({ error: "moveTo must be another of your stages" });
  });

  return router;
}
