import { Router } from "express";
import { CreateListSchema, ShareListSchema, type User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

const SHARE_MESSAGE = "If this person has an account, they'll see the list";
const LIST_NOT_FOUND = { error: "List not found" };

export function listsRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  const user = (locals: Record<string, unknown>) => locals.user as User;

  router.get("/", async (_req, res) => {
    res.json(await store.listLists(user(res.locals).id));
  });

  router.post("/", async (req, res) => {
    const parsed = CreateListSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Name must be between 1 and 60 characters" });
      return;
    }
    res.status(201).json(await store.createList(user(res.locals).id, parsed.data.name));
  });

  router.patch("/:id", async (req, res) => {
    const parsed = CreateListSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Name must be between 1 and 60 characters" });
      return;
    }
    const list = await store.renameList(user(res.locals).id, req.params.id, parsed.data.name);
    if (!list) {
      res.status(404).json(LIST_NOT_FOUND);
      return;
    }
    res.json(list);
  });

  router.delete("/:id", async (req, res) => {
    if (!(await store.deleteList(user(res.locals).id, req.params.id))) {
      res.status(404).json(LIST_NOT_FOUND);
      return;
    }
    res.status(204).end();
  });

  router.get("/:id/shares", async (req, res) => {
    const shares = await store.listShares(user(res.locals).id, req.params.id);
    if (!shares) {
      res.status(404).json(LIST_NOT_FOUND);
      return;
    }
    res.json(shares);
  });

  router.post("/:id/shares", async (req, res) => {
    const parsed = ShareListSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email address" });
      return;
    }
    const owner = user(res.locals);
    const shares = await store.listShares(owner.id, req.params.id);
    if (!shares) {
      res.status(404).json(LIST_NOT_FOUND);
      return;
    }
    const recipient = await store.findUserByEmail(parsed.data.email);
    if (recipient?.id === owner.id) {
      res.status(400).json({ error: "You cannot share a list with yourself" });
      return;
    }
    const stored = recipient
      ? await store.addShare(owner.id, req.params.id, recipient.id)
      : await store.addInvite(owner.id, req.params.id, parsed.data.email);
    if (!stored) {
      res.status(404).json(LIST_NOT_FOUND);
      return;
    }
    res.json({ message: SHARE_MESSAGE });
  });

  router.delete("/:id/shares/:userId", async (req, res) => {
    if (!(await store.removeShare(user(res.locals).id, req.params.id, req.params.userId))) {
      res.status(404).json({ error: "Share not found" });
      return;
    }
    res.status(204).end();
  });

  return router;
}

export function sharedListsRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  router.get("/", async (_req, res) => {
    res.json(await store.listSharedLists((res.locals.user as User).id));
  });

  router.get("/:id/todos", async (req, res) => {
    const todos = await store.listSharedTodos((res.locals.user as User).id, req.params.id);
    if (!todos) {
      res.status(404).json(LIST_NOT_FOUND);
      return;
    }
    res.json(todos);
  });

  return router;
}
