import { Router } from "express";
import { COMMENT_MAX, CommentBodySchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

const BODY_ERROR = `Comment must be between 1 and ${COMMENT_MAX} characters`;
const NOT_FOUND = { error: "Todo or comment not found" };

/** Mounted at /api/todos/:id/comments; only the owner comments, only the author edits or deletes. */
export function commentsRouter(store: Store): Router {
  const router = Router({ mergeParams: true });
  router.use(requireUser(store));

  const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

  router.post<{ id: string }>("/", async (req, res) => {
    const detail = await store.getTodoDetail(userId(res.locals), req.params.id);
    if (!detail) {
      res.status(404).json({ error: "Todo not found" });
      return;
    }
    if (detail.access !== "owner") {
      res.status(403).json({ error: "Only the owner can comment on a todo" });
      return;
    }
    const parsed = CommentBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: BODY_ERROR });
      return;
    }
    const comment = await store.addComment(userId(res.locals), req.params.id, parsed.data.body);
    if (!comment) {
      res.status(404).json({ error: "Todo not found" });
      return;
    }
    res.status(201).json(comment);
  });

  router.patch<{ id: string; cid: string }>("/:cid", async (req, res) => {
    const parsed = CommentBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: BODY_ERROR });
      return;
    }
    const comment = await store.updateComment(userId(res.locals), req.params.id, req.params.cid, parsed.data.body);
    if (!comment) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(comment);
  });

  router.delete<{ id: string; cid: string }>("/:cid", async (req, res) => {
    if (!(await store.deleteComment(userId(res.locals), req.params.id, req.params.cid))) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.status(204).end();
  });

  return router;
}
