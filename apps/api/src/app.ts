import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { appearanceRouter, wallpaperUploadRouter } from "./appearance";
import { annotationsRouter } from "./annotations";
import { accountRouter } from "./account";
import { authRouter, requireUser, type AuthDeps } from "./auth";
import { commentsRouter } from "./comments";
import { keysRouter } from "./keys";
import { mcpRouter } from "./mcp";
import { listTools } from "./mcp/registry";
import { listsRouter, sharedListsRouter } from "./lists";
import { apiLimiter, authLimiter, mcpLimiter } from "./rateLimit";
import { savedFiltersRouter } from "./savedFilters";
import { stagesRouter } from "./stages";
import { createDbStore, type Store } from "./store";
import { subtasksRouter } from "./subtasks";
import { sendAttachment, tagsRouter, todosRouter } from "./todos";
import { API_VERSION } from "./version";

// Headers can carry credentials, so the serializers below keep only what the Monitoring tab needs
// and redact stays as a second line of defence. Query strings never reach the log.
export function requestLogger(stream?: NodeJS.WritableStream) {
  return pinoHttp(
    {
      redact: {
        paths: ["req.headers.cookie", "req.headers.authorization", 'res.headers["set-cookie"]'],
        censor: "[redacted]",
      },
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url.split("?")[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    },
    stream,
  );
}

export function createApp(store: Store = createDbStore(), authDeps: AuthDeps = {}) {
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
  app.use(requestLogger());
  // Mounted ahead of the global JSON parser and limiter: it authenticates before parsing and has its own limit.
  app.use(
    "/mcp",
    mcpLimiter(),
    mcpRouter(store),
  );
  // The wallpaper upload has its own raw parser, so it must come before the JSON one.
  app.use("/api/appearance/wallpaper", wallpaperUploadRouter(store));
  app.use(express.json());
  app.use(cookieParser());
  // Scoped to /api so static assets and SPA routes are never limited.
  app.use("/api", apiLimiter(store));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Public like /api/health: it carries no user data.
  app.get("/api/version", (_req, res) => {
    res.json({ version: API_VERSION });
  });

  app.use(
    "/api/auth",
    authLimiter(),
    authRouter(store, authDeps),
  );
  app.use("/api/account", accountRouter(store));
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
  app.use("/api/appearance", appearanceRouter(store));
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

  // Express 5 routes a rejected async handler here. Driver errors embed the failed statement's
  // parameters (emails, password hashes) in their message, so only the error's type and code are logged.
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const cause = (err as { cause?: { code?: unknown } } | null)?.cause;
    const code = (err as { code?: unknown } | null)?.code ?? cause?.code;
    req.log.error({ errName: err instanceof Error ? err.name : typeof err, errCode: code }, "unhandled error");
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
