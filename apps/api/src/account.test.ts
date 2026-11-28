import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { hashToken } from "./auth";
import { LoginThrottle } from "./rateLimit";
import type { Store, UserRecord } from "./store";

const password = randomUUID();
const nextPassword = randomUUID();

function fakeStore() {
  const users: UserRecord[] = [];
  const sessions = new Map<string, { userId: string; expiresAt: Date }>();
  const resets = new Map<string, { userId: string; expiresAt: Date; usedAt: Date | null }>();
  const store = {
    async createUser(email: string, passwordHash: string) {
      if (users.some((u) => u.email === email)) return null;
      const u = { id: randomUUID(), email, displayName: null, timezone: null, passwordHash };
      users.push(u);
      return { id: u.id, email: u.email, displayName: null, timezone: null };
    },
    async findUserByEmail(email: string) {
      return users.find((u) => u.email === email) ?? null;
    },
    async createSession(tokenHash: string, userId: string, expiresAt: Date) {
      sessions.set(tokenHash, { userId, expiresAt });
    },
    async findSessionUser(tokenHash: string) {
      const s = sessions.get(tokenHash);
      const u = s && users.find((x) => x.id === s.userId);
      return s && u ? { user: { id: u.id, email: u.email, displayName: null, timezone: null }, expiresAt: s.expiresAt } : null;
    },
    async deleteSession(tokenHash: string) {
      sessions.delete(tokenHash);
    },
    async deleteSessionsExcept(userId: string, keep?: string) {
      for (const [hash, s] of sessions) if (s.userId === userId && hash !== keep) sessions.delete(hash);
    },
    async setPassword(userId: string, passwordHash: string) {
      const u = users.find((x) => x.id === userId);
      if (u) u.passwordHash = passwordHash;
    },
    async createResetToken(tokenHash: string, userId: string, expiresAt: Date) {
      resets.set(tokenHash, { userId, expiresAt, usedAt: null });
    },
    async consumeResetToken(tokenHash: string) {
      const r = resets.get(tokenHash);
      if (!r || r.usedAt || r.expiresAt.getTime() <= Date.now()) return null;
      r.usedAt = new Date();
      return r.userId;
    },
    async deleteUser(userId: string) {
      users.splice(0, users.length, ...users.filter((u) => u.id !== userId));
      for (const [hash, s] of sessions) if (s.userId === userId) sessions.delete(hash);
    },
    async updateProfile() {
      throw new Error("not used");
    },
  };
  return { store: store as unknown as Store, users, sessions, resets };
}

function setup(opts: { breached?: boolean } = {}) {
  const fake = fakeStore();
  const mails: { to: string; link: string }[] = [];
  const app = createApp(fake.store, {
    sendResetMail: async (m) => void mails.push(m),
    isPasswordBreached: async () => opts.breached ?? false,
    loginThrottle: new LoginThrottle(),
  });
  return { ...fake, mails, app };
}

async function signUp(app: ReturnType<typeof setup>["app"], email = "ann@example.com") {
  const res = await request(app).post("/api/auth/signup").send({ email, password });
  return res.headers["set-cookie"] as unknown as string[];
}

const tokenOf = (link: string) => new URL(link).searchParams.get("token") ?? "";

describe("forgot / reset", () => {
  it("answers 202 {ok:true} for known and unknown emails alike, mailing only the known one", async () => {
    const { app, mails } = setup();
    await signUp(app);
    const known = await request(app).post("/api/auth/forgot").send({ email: "  ANN@example.com " });
    const unknown = await request(app).post("/api/auth/forgot").send({ email: "nobody@example.com" });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual({ ok: true });
    expect(unknown.body).toEqual(known.body);
    expect(mails).toHaveLength(1);
  });

  it("resets the password once, stores only a hash, and signs out every session", async () => {
    const { app, mails, resets, sessions } = setup();
    await signUp(app);
    await request(app).post("/api/auth/forgot").send({ email: "ann@example.com" });
    const token = tokenOf(mails[0].link);
    expect(resets.has(token)).toBe(false);
    expect(resets.has(hashToken(token))).toBe(true);

    const res = await request(app).post("/api/auth/reset").send({ token, password: nextPassword });
    expect(res.status).toBe(204);
    expect(sessions.size).toBe(0);
    expect((await request(app).post("/api/auth/login").send({ email: "ann@example.com", password: nextPassword })).status).toBe(200);

    const again = await request(app).post("/api/auth/reset").send({ token, password: randomUUID() });
    expect(again.status).toBe(400);
  });

  it("rejects an unknown token and a token past its 30 minutes", async () => {
    const { app, mails, resets } = setup();
    await signUp(app);
    await request(app).post("/api/auth/forgot").send({ email: "ann@example.com" });
    const token = tokenOf(mails[0].link);
    expect((await request(app).post("/api/auth/reset").send({ token: "nope", password: nextPassword })).status).toBe(400);

    const row = resets.get(hashToken(token));
    const ttl = row ? row.expiresAt.getTime() - Date.now() : 0;
    expect(ttl).toBeLessThanOrEqual(30 * 60 * 1000);
    expect(ttl).toBeGreaterThan(29 * 60 * 1000);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 30 * 60 * 1000 + 1000);
    try {
      expect((await request(app).post("/api/auth/reset").send({ token, password: nextPassword })).status).toBe(400);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses a breached new password without spending the token", async () => {
    const { app, mails, resets } = setup({ breached: true });
    await signUp(app);
    await request(app).post("/api/auth/forgot").send({ email: "ann@example.com" });
    const token = tokenOf(mails[0].link);
    const res = await request(app).post("/api/auth/reset").send({ token, password: nextPassword });
    expect(res.status).toBe(400);
    expect(resets.get(hashToken(token))?.usedAt).toBeNull();
  });
});

describe("change password", () => {
  it("keeps the current session and deletes the others", async () => {
    const { app, sessions } = setup();
    const first = await signUp(app);
    const second = (await request(app).post("/api/auth/login").send({ email: "ann@example.com", password })).headers["set-cookie"] as unknown as string[];
    expect(sessions.size).toBe(2);

    const res = await request(app).post("/api/auth/password").set("Cookie", first).send({ current: password, next: nextPassword });
    expect(res.status).toBe(204);
    expect(sessions.size).toBe(1);
    expect((await request(app).get("/api/auth/me").set("Cookie", first)).status).toBe(200);
    expect((await request(app).get("/api/auth/me").set("Cookie", second)).status).toBe(401);
  });

  it("rejects a wrong current password", async () => {
    const { app } = setup();
    const cookie = await signUp(app);
    const res = await request(app).post("/api/auth/password").set("Cookie", cookie).send({ current: randomUUID(), next: nextPassword });
    expect(res.status).toBe(400);
  });
});

describe("delete account", () => {
  it("requires the typed email to match", async () => {
    const { app, users } = setup();
    const cookie = await signUp(app);
    const res = await request(app).delete("/api/account").set("Cookie", cookie).send({ email: "other@example.com" });
    expect(res.status).toBe(400);
    expect(users).toHaveLength(1);
  });

  it("removes the account and its sessions", async () => {
    const { app, users, sessions } = setup();
    const cookie = await signUp(app);
    const res = await request(app).delete("/api/account").set("Cookie", cookie).send({ email: " ANN@example.com" });
    expect(res.status).toBe(204);
    expect(users).toHaveLength(0);
    expect(sessions.size).toBe(0);
  });
});

describe("login throttle", () => {
  it("returns 429 with the remaining time on the sixth failure in the window", async () => {
    const { app } = setup();
    await signUp(app);
    for (let i = 0; i < 5; i++) {
      const res = await request(app).post("/api/auth/login").send({ email: "Ann@example.com", password: randomUUID() });
      expect(res.status).toBe(401);
      expect(res.body.error).toBe("Invalid email or password");
    }
    const blocked = await request(app).post("/api/auth/login").send({ email: "ann@example.com", password });
    expect(blocked.status).toBe(429);
    expect(blocked.body.retryAfterSec).toBeGreaterThan(0);
    expect(blocked.body.retryAfterSec).toBeLessThanOrEqual(15 * 60);
  });
});
