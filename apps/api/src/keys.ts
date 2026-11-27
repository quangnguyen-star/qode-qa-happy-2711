import { randomBytes } from "node:crypto";
import { Router } from "express";
import { CreateApiKeySchema, type User } from "@scaffold/shared";
import { hashToken, requireUser } from "./auth";
import type { Store } from "./store";

export { requireApiKey } from "./auth";

export const KEY_PREFIX = "tdk_";

/** Cookie session only: a key can never be used to mint or revoke keys. */
export function keysRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

  router.get("/", async (_req, res) => {
    res.json(await store.listApiKeys(userId(res.locals)));
  });

  router.post("/", async (req, res) => {
    const parsed = CreateApiKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a key name of 1–60 characters" });
      return;
    }
    const key = `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
    const created = await store.createApiKey(userId(res.locals), parsed.data.name, hashToken(key), key.slice(0, 8));
    res.status(201).json({ ...created, key });
  });

  router.delete("/:id", async (req, res) => {
    if (!(await store.revokeApiKey(userId(res.locals), req.params.id))) {
      res.status(404).json({ error: "Key not found" });
      return;
    }
    res.status(204).end();
  });

  return router;
}
