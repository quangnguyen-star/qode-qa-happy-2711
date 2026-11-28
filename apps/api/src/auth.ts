import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { type NextFunction, type Request, type RequestHandler, type Response, Router } from "express";
import { CredentialsSchema, UpdateProfileSchema, type User } from "@scaffold/shared";
import { isPasswordBreached, type BreachCheck } from "./breach";
import { sendResetMail, type SendResetMail } from "./mailer";
import { LoginThrottle } from "./rateLimit";
import type { Store } from "./store";

const COOKIE_NAME = "sid";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const KEY_LENGTH = 64;
const RESET_TOKEN_MS = 30 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 8;
const BREACHED_MESSAGE = "That password has appeared in a data breach. Choose a different one";

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** Stored as `saltHex:keyHex`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, keyHex] = stored.split(":");
  if (!saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}

/** Creates a session row and returns the cookie value the app hands to the browser. */
export async function issueSession(store: Store, userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await store.createSession(hashToken(token), userId, expiresAt);
  return { token, expiresAt };
}

async function startSession(store: Store, res: Response, userId: string) {
  const { token, expiresAt } = await issueSession(store, userId);
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), expires: expiresAt });
}

function sessionToken(req: Request): string | undefined {
  const token = req.cookies?.[COOKIE_NAME];
  return typeof token === "string" && token.length > 0 ? token : undefined;
}

function normalizeEmail(value: unknown): unknown {
  return typeof value === "string" ? value.trim().toLowerCase() : value;
}

/** True for an IANA zone name the runtime recognises. */
export function isValidTimezone(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function requireUser(store: Store): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = sessionToken(req);
    if (!token) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    const tokenHash = hashToken(token);
    const session = await store.findSessionUser(tokenHash);
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      if (session) await store.deleteSession(tokenHash);
      res.clearCookie(COOKIE_NAME, cookieOptions());
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    let user = session.user satisfies User;
    const zone = req.headers["x-timezone"];
    if (isValidTimezone(zone) && zone !== user.timezone) user = await store.updateProfile(user.id, { timezone: zone });
    res.locals.user = user;
    next();
  };
}

/** Authenticates a `Authorization: Bearer tdk_...` personal API key; never reads the cookie. */
export function requireApiKey(store: Store): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const match = /^Bearer (tdk_\S+)$/.exec(req.headers.authorization ?? "");
    const user = match ? await store.findApiKeyUser(hashToken(match[1])) : null;
    if (!user) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    res.locals.user = user satisfies User;
    next();
  };
}

// Verified against when the email is unknown, so response time does not reveal which accounts exist.
const DUMMY_HASH = `${"00".repeat(16)}:${"00".repeat(KEY_LENGTH)}`;

export interface AuthDeps {
  sendResetMail?: SendResetMail;
  isPasswordBreached?: BreachCheck;
  loginThrottle?: LoginThrottle;
}

export function authRouter(store: Store, deps: AuthDeps = {}): Router {
  const router = Router();
  const sendMail = deps.sendResetMail ?? sendResetMail;
  const breached = deps.isPasswordBreached ?? isPasswordBreached;
  const throttle = deps.loginThrottle ?? new LoginThrottle();

  router.post("/signup", async (req, res) => {
    const parsed = CredentialsSchema.safeParse({ ...req.body, email: normalizeEmail(req.body?.email) });
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email and a password of at least 8 characters" });
      return;
    }
    const user = await store.createUser(parsed.data.email, await hashPassword(parsed.data.password));
    if (!user) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }
    await startSession(store, res, user.id);
    res.status(201).json(user);
  });

  router.post("/login", async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const throttleKey = typeof email === "string" && email ? email : null;
    const retryAfterSec = throttleKey ? throttle.retryAfterSec(throttleKey) : 0;
    if (retryAfterSec > 0) {
      res
        .status(429)
        .set("Retry-After", String(retryAfterSec))
        .json({ error: `Too many failed sign-in attempts. Try again in ${retryAfterSec} seconds.`, retryAfterSec });
      return;
    }
    const record = typeof email === "string" && email ? await store.findUserByEmail(email) : null;
    const ok = await verifyPassword(password, record?.passwordHash ?? DUMMY_HASH);
    if (!record || !ok) {
      if (throttleKey) throttle.recordFailure(throttleKey);
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    if (throttleKey) throttle.clear(throttleKey);
    await startSession(store, res, record.id);
    res.status(200).json({ id: record.id, email: record.email, displayName: record.displayName, timezone: record.timezone });
  });

  // Always 202 with the same body, so the response never says whether an account exists.
  router.post("/forgot", async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (typeof email === "string" && email) {
      try {
        const record = await store.findUserByEmail(email);
        if (record) {
          const token = randomBytes(32).toString("base64url");
          await store.createResetToken(hashToken(token), record.id, new Date(Date.now() + RESET_TOKEN_MS));
          const base = (process.env.APP_URL ?? "http://localhost:5000").replace(/\/+$/, "");
          await sendMail({ to: record.email, link: `${base}/reset-password?token=${token}` });
        }
      } catch (err) {
        req.log.error({ err }, "password reset request failed");
      }
    }
    res.status(202).json({ ok: true });
  });

  router.post("/reset", async (req, res) => {
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (password.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: "Enter a password of at least 8 characters" });
      return;
    }
    if (await breached(password)) {
      res.status(400).json({ error: BREACHED_MESSAGE });
      return;
    }
    const userId = token ? await store.consumeResetToken(hashToken(token)) : null;
    if (!userId) {
      res.status(400).json({ error: "This reset link is invalid or has expired" });
      return;
    }
    await store.setPassword(userId, await hashPassword(password));
    await store.deleteSessionsExcept(userId);
    res.status(204).end();
  });

  router.post("/password", requireUser(store), async (req, res) => {
    const user = res.locals.user as User;
    const current = typeof req.body?.current === "string" ? req.body.current : "";
    const next = typeof req.body?.next === "string" ? req.body.next : "";
    if (next.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: "Enter a password of at least 8 characters" });
      return;
    }
    const record = await store.findUserByEmail(user.email);
    if (!record || !(await verifyPassword(current, record.passwordHash))) {
      res.status(400).json({ error: "Your current password is incorrect" });
      return;
    }
    if (await breached(next)) {
      res.status(400).json({ error: BREACHED_MESSAGE });
      return;
    }
    await store.setPassword(user.id, await hashPassword(next));
    const token = sessionToken(req);
    await store.deleteSessionsExcept(user.id, token ? hashToken(token) : undefined);
    res.status(204).end();
  });

  router.post("/logout", async (req, res) => {
    const token = sessionToken(req);
    if (token) await store.deleteSession(hashToken(token));
    res.clearCookie(COOKIE_NAME, cookieOptions());
    res.status(204).end();
  });

  router.get("/me", requireUser(store), (_req, res) => {
    res.json(res.locals.user as User);
  });

  router.patch("/profile", requireUser(store), async (req, res) => {
    const parsed = UpdateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a display name of 1–50 characters or a timezone" });
      return;
    }
    if (parsed.data.timezone != null && !isValidTimezone(parsed.data.timezone)) {
      res.status(400).json({ error: "Enter a valid IANA timezone" });
      return;
    }
    const user = await store.updateProfile((res.locals.user as User).id, parsed.data);
    res.status(200).json(user);
  });

  return router;
}
