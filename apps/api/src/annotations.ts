import { Router } from "express";
import { AnnotationBodySchema, AnnotationViewSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

const INVALID_VIEW = { error: "Invalid view" };

export function annotationsRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  const user = (locals: Record<string, unknown>) => locals.user as User;

  router.get("/", async (req, res) => {
    const view = AnnotationViewSchema.safeParse(req.query.view);
    if (!view.success) {
      res.status(400).json(INVALID_VIEW);
      return;
    }
    res.json(await store.listAnnotations(user(res.locals).id, view.data));
  });

  router.put("/:todoId/:view", async (req, res) => {
    const view = AnnotationViewSchema.safeParse(req.params.view);
    if (!view.success) {
      res.status(400).json(INVALID_VIEW);
      return;
    }
    const body = AnnotationBodySchema.safeParse(req.body?.body);
    if (!body.success) {
      res.status(400).json({ error: "Body must be between 1 and 500 characters" });
      return;
    }
    const annotation = await store.upsertAnnotation(user(res.locals).id, req.params.todoId, view.data, body.data, "user");
    if (!annotation) {
      res.status(404).json({ error: "Todo not found" });
      return;
    }
    res.json(annotation);
  });

  router.delete("/:todoId/:view", async (req, res) => {
    const view = AnnotationViewSchema.safeParse(req.params.view);
    if (!view.success) {
      res.status(400).json(INVALID_VIEW);
      return;
    }
    if (!(await store.deleteAnnotation(user(res.locals).id, req.params.todoId, view.data))) {
      res.status(404).json({ error: "Annotation not found" });
      return;
    }
    res.status(204).end();
  });

  return router;
}
