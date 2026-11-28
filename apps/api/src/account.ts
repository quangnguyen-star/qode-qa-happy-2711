import { Router } from "express";
import type { User } from "@scaffold/shared";
import { requireUser } from "./auth";
import type { Store } from "./store";

/** DELETE /api/account: the typed email must match the signed-in account before anything is removed. */
export function accountRouter(store: Store): Router {
  const router = Router();

  router.delete("/", requireUser(store), async (req, res) => {
    const user = res.locals.user as User;
    const typed = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (typed !== user.email.trim().toLowerCase()) {
      res.status(400).json({ error: "Type your account email to confirm" });
      return;
    }
    await store.deleteUser(user.id);
    res.clearCookie("sid", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
    res.status(204).end();
  });

  return router;
}
