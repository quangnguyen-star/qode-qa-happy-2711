import cookieParser from "cookie-parser";
import express, { Router, type ErrorRequestHandler } from "express";
import type { User } from "@scaffold/shared";
import { requireUser } from "./auth";
import { apiLimiter } from "./rateLimit";
import { APPEARANCE_MODES, APPEARANCE_STYLES, APPEARANCE_WALLPAPERS, type Store } from "./store";

export const MAX_WALLPAPER_BYTES = 600 * 1024;
const WEBP = "image/webp";
export const THEMES = ["dusk-solid", "autumn-glass", "mist-material", "nebula-terminal", "neon-glass", "blush-light", "dunes-light", "alpine-light"] as const;
const SEED = /^#[0-9a-fA-F]{6}$/;

type Patch = { style?: (typeof APPEARANCE_STYLES)[number]; wallpaper?: (typeof APPEARANCE_WALLPAPERS)[number]; blur?: boolean; mode?: (typeof APPEARANCE_MODES)[number]; theme?: (typeof THEMES)[number] | null };

/** Null when the body holds anything other than known fields with valid values. */
function parsePatch(body: unknown): Patch | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { style, wallpaper, blur, mode, theme, ...rest } = body as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  const patch: Patch = {};
  if (style !== undefined) {
    if (!(APPEARANCE_STYLES as readonly unknown[]).includes(style)) return null;
    patch.style = style as Patch["style"];
  }
  if (wallpaper !== undefined) {
    if (!(APPEARANCE_WALLPAPERS as readonly unknown[]).includes(wallpaper)) return null;
    patch.wallpaper = wallpaper as Patch["wallpaper"];
  }
  if (blur !== undefined) {
    if (typeof blur !== "boolean") return null;
    patch.blur = blur;
  }
  if (mode !== undefined) {
    if (!(APPEARANCE_MODES as readonly unknown[]).includes(mode)) return null;
    patch.mode = mode as Patch["mode"];
  }
  if (theme !== undefined) {
    if (theme !== null && !(THEMES as readonly unknown[]).includes(theme)) return null;
    patch.theme = theme as Patch["theme"];
  }
  return patch;
}

const userId = (locals: Record<string, unknown>) => (locals.user as User).id;

function isWebp(buf: Buffer): boolean {
  return buf.length >= 12 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP";
}

/**
 * The raw-body upload. Mounted ahead of the global express.json() so the WebP bytes are never
 * run through the JSON parser; it authenticates and rate limits itself for the same reason.
 */
export function wallpaperUploadRouter(store: Store): Router {
  const router = Router();
  router.use(cookieParser(), apiLimiter(store), requireUser(store));

  router.put(
    "/",
    (req, res, next) => {
      if (!req.is(WEBP)) {
        res.status(415).json({ error: "Send the wallpaper as image/webp" });
        return;
      }
      if (Number(req.headers["content-length"] ?? 0) > MAX_WALLPAPER_BYTES) {
        res.status(413).json({ error: "Wallpaper must be 600 KB or smaller" });
        return;
      }
      next();
    },
    express.raw({ type: WEBP, limit: MAX_WALLPAPER_BYTES }),
    async (req, res) => {
      const seed = req.header("x-seed");
      if (!seed || !SEED.test(seed)) {
        res.status(400).json({ error: "Provide X-Seed as #rrggbb" });
        return;
      }
      if (!Buffer.isBuffer(req.body) || !isWebp(req.body)) {
        res.status(415).json({ error: "The body is not a WebP image" });
        return;
      }
      res.json(await store.setWallpaper(userId(res.locals), { webp: req.body, seed: seed.toLowerCase() }));
    },
  );

  const tooLarge: ErrorRequestHandler = (err, _req, res, next) => {
    if ((err as { type?: string }).type === "entity.too.large") {
      res.status(413).json({ error: "Wallpaper must be 600 KB or smaller" });
      return;
    }
    next(err);
  };
  router.use(tooLarge);
  return router;
}

export function appearanceRouter(store: Store): Router {
  const router = Router();
  router.use(requireUser(store));

  router.get("/", async (_req, res) => {
    res.json(await store.getAppearance(userId(res.locals)));
  });

  router.put("/", async (req, res) => {
    const patch = parsePatch(req.body);
    if (!patch) {
      res.status(400).json({ error: "style, wallpaper, blur, mode and theme must be valid values" });
      return;
    }
    if (patch.wallpaper === "custom") {
      res.status(400).json({ error: "Upload an image to use a custom wallpaper" });
      return;
    }
    res.json(await store.setAppearance(userId(res.locals), patch));
  });

  router.get("/wallpaper", async (_req, res) => {
    const bytes = await store.getWallpaper(userId(res.locals));
    if (!bytes) {
      res.status(404).json({ error: "No custom wallpaper" });
      return;
    }
    res.set("Content-Type", WEBP);
    res.set("Cache-Control", "private, max-age=31536000, immutable");
    res.send(bytes);
  });

  router.delete("/wallpaper", async (_req, res) => {
    res.json(await store.setWallpaper(userId(res.locals), null));
  });

  return router;
}
