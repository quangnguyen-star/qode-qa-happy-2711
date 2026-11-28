import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { hashToken } from "./auth";
import { apiLimiter, mcpLimiter } from "./rateLimit";
import type { Store } from "./store";

const sessions = new Map([
  ["tok-a", "user-a"],
  ["tok-b", "user-b"],
]);
const fakeStore = {
  findSessionUser: async (hash: string) => {
    for (const [tok, id] of sessions) {
      if (hashToken(tok) === hash) return { user: { id }, expiresAt: new Date(Date.now() + 60_000) };
    }
    return null;
  },
} as unknown as Store;

function build() {
  const app = express();
  app.use(cookieParser());
  app.use("/api", apiLimiter(fakeStore, { limit: 2 }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/x", (_req, res) => res.json({ ok: true }));
  app.use("/mcp", mcpLimiter({ limit: 2 }), (_req, res) => res.json({ ok: true }));
  app.get("/page", (_req, res) => res.send("page"));
  return app;
}

describe("rate limits", () => {
  it("limits /api per user and leaves other users alone", async () => {
    const app = build();
    for (let i = 0; i < 2; i++) await request(app).get("/api/x").set("Cookie", "sid=tok-a").expect(200);
    const res = await request(app).get("/api/x").set("Cookie", "sid=tok-a");
    expect(res.status).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    expect(res.body.retryAfterSeconds).toBe(Number(res.headers["retry-after"]));
    expect(res.body.error).toBe(
      `You're making requests too quickly. Try again in ${res.body.retryAfterSeconds} seconds.`,
    );
    await request(app).get("/api/x").set("Cookie", "sid=tok-b").expect(200);
  });

  it("falls back to IP when not signed in", async () => {
    const app = build();
    for (let i = 0; i < 2; i++) await request(app).get("/api/x").expect(200);
    await request(app).get("/api/x").expect(429);
  });

  it("exempts /api/health and never limits pages", async () => {
    const app = build();
    for (let i = 0; i < 10; i++) {
      await request(app).get("/api/health").expect(200);
      await request(app).get("/page").expect(200);
    }
  });

  it("limits /mcp per key", async () => {
    const app = build();
    for (let i = 0; i < 2; i++) await request(app).post("/mcp").set("Authorization", "Bearer tdk_one").expect(200);
    const res = await request(app).post("/mcp").set("Authorization", "Bearer tdk_one");
    expect(res.status).toBe(429);
    expect(res.headers["retry-after"]).toBeDefined();
    await request(app).post("/mcp").set("Authorization", "Bearer tdk_two").expect(200);
  });
});
