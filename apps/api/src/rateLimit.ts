import type { NextFunction, Request, RequestHandler, Response } from "express";
import rateLimit from "express-rate-limit";
import { hashToken } from "./auth";
import type { Store } from "./store";

export const WINDOW_MS = 15 * 60 * 1000;
export const API_LIMIT = 600;
export const MCP_LIMIT = 1000;
export const AUTH_LIMIT = 50;

type Options = { windowMs?: number; limit?: number };

const ipKey = (req: Request) => `ip:${req.ip ?? "unknown"}`;

function limiter(keyGenerator: (req: Request, res: Response) => string, opts: Options, limit: number) {
  const windowMs = opts.windowMs ?? WINDOW_MS;
  return rateLimit({
    windowMs,
    limit: opts.limit ?? limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator,
    handler: (req, res, _next, options) => {
      const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
      const ms = resetTime ? resetTime.getTime() - Date.now() : options.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil(ms / 1000));
      res
        .status(429)
        .set("Retry-After", String(retryAfterSeconds))
        .json({
          error: `You're making requests too quickly. Try again in ${retryAfterSeconds} seconds.`,
          retryAfterSeconds,
        });
    },
  });
}

/** Per IP; used for the unauthenticated /api/auth routes. */
export function authLimiter(opts: Options = {}): RequestHandler {
  return limiter(ipKey, opts, AUTH_LIMIT);
}

/** Per signed-in user (resolved from the session cookie first), falling back to IP. /api/health is exempt. */
export function apiLimiter(store: Store, opts: Options = {}): RequestHandler {
  const limit = limiter((req, res) => (res.locals.rateLimitKey as string | undefined) ?? ipKey(req), opts, API_LIMIT);
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.path === "/health") {
      next();
      return;
    }
    try {
      const token = req.cookies?.sid;
      if (typeof token === "string" && token.length > 0) {
        const session = await store.findSessionUser(hashToken(token));
        if (session && session.expiresAt.getTime() > Date.now()) {
          res.locals.rateLimitKey = `user:${session.user.id}`;
        }
      }
    } catch {
      // An unresolvable session falls back to the per-IP bucket; the route's own auth reports the problem.
    }
    limit(req, res, next);
  };
}

/** Per API key (hash of the bearer token), falling back to IP. */
export function mcpLimiter(opts: Options = {}): RequestHandler {
  return limiter(
    (req) => {
      const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
      return match ? `key:${hashToken(match[1])}` : ipKey(req);
    },
    opts,
    MCP_LIMIT,
  );
}
