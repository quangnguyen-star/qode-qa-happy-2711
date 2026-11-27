import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { annotationsRouter } from "./annotations";
import { authRouter, requireUser } from "./auth";
import { commentsRouter } from "./comments";
import { keysRouter } from "./keys";
import { mcpRouter } from "./mcp";
import { listTools } from "./mcp/registry";
import { listsRouter, sharedListsRouter } from "./lists";
import { savedFiltersRouter } from "./savedFilters";
import { stagesRouter } from "./stages";
import { createDbStore, type Store } from "./store";
import { subtasksRouter } from "./subtasks";
import { sendAttachment, tagsRouter, todosRouter } from "./todos";

export function createApp(store: Store = createDbStore()) {
  const app = express();

  // Behind the ingress the client IP arrives in X-Forwarded-For; without this the rate limiter
  // would key every user to the proxy address (and express-rate-limit rejects the header).
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(cors());
  // KEEP THIS. One log line per request (status code + responseTime) is where the workspace's
  // Monitoring tab reads requests per second, error rate and response time from. Removing it,
  // or turning it off in production, empties those charts. Don't log bodies, cookies or
  // Authorization headers.
  app.use(pinoHttp());
  // Mounted ahead of the global JSON parser and limiter: it authenticates before parsing and has its own limit.
  app.use(
    "/mcp",
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 1000, standardHeaders: "draft-7", legacyHeaders: false }),
    mcpRouter(store),
  );
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      skip: (req) => req.path === "/api/health",
    }),
  );

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use(
    "/api/auth",
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: "draft-7", legacyHeaders: false }),
    authRouter(store),
  );
  // Public on purpose: the unguessable, short-lived token is the credential, and a miss never says whose it was.
  app.get("/api/attachments/dl/:token", async (req, res) => {
    const att = await store.resolveAttachmentLink(req.params.token);
    if (!att) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    sendAttachment(res, att);
  });
  app.get("/api/mcp-tools", requireUser(store), (_req, res) => {
    res.json(listTools());
  });
  app.use("/api/todos/:id/comments", commentsRouter(store));
  app.use("/api/todos/:id/subtasks", subtasksRouter(store));
  app.use("/api/todos", todosRouter(store));
  app.use("/api/saved-filters", savedFiltersRouter(store));
  app.use("/api/annotations", annotationsRouter(store));
  app.use("/api/keys", keysRouter(store));
  app.use("/api/stages", stagesRouter(store));
  app.use("/api/tags", tagsRouter(store));
  app.use("/api/lists", listsRouter(store));
  app.use("/api/shared-lists", sharedListsRouter(store));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // In production, serve the built web client from the same process.
  const clientDist = path.resolve(process.cwd(), "../web/dist");
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.use((_req, res) => {
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    req.log.error({ err }, "unhandled error");
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
