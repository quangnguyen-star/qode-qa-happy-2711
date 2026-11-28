import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { hashToken } from "./auth";
import type { Store } from "./store";

type KeyRow = { id: string; userId: string; name: string; tokenHash: string; prefix: string; revoked: boolean };

const SESSION_TOKEN = randomUUID();

/** Just the store methods the keys router and /mcp auth touch; revoking flips the key at once like the real store. */
function fakeStore() {
  const user = { id: "user-a", email: "a@example.com", displayName: null, timezone: null };
  const rows: KeyRow[] = [];
  const store = {
    async findSessionUser(hash: string) {
      return hash === hashToken(SESSION_TOKEN) ? { user, expiresAt: new Date(Date.now() + 60_000) } : null;
    },
    async deleteSession() {},
    async createApiKey(userId: string, name: string, tokenHash: string, prefix: string) {
      const row = { id: randomUUID(), userId, name, tokenHash, prefix, revoked: false };
      rows.push(row);
      return { id: row.id, name, prefix, createdAt: new Date().toISOString(), lastUsedAt: null };
    },
    async listApiKeys(userId: string) {
      return rows.filter((r) => r.userId === userId && !r.revoked);
    },
    async revokeApiKey(userId: string, id: string) {
      const row = rows.find((r) => r.id === id && r.userId === userId && !r.revoked);
      if (!row) return false;
      row.revoked = true;
      return true;
    },
    async findApiKeyUser(hash: string) {
      return rows.some((r) => r.tokenHash === hash && !r.revoked) ? user : null;
    },
  };
  return store as unknown as Store;
}

describe("revoking an API key", () => {
  it("makes the next /mcp call with that key return 401 immediately", async () => {
    const app = createApp(fakeStore());
    const cookie = `sid=${SESSION_TOKEN}`;
    const created = await request(app).post("/api/keys").set("Cookie", cookie).send({ name: "laptop" });
    expect(created.status).toBe(201);

    const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const before = await request(app).post("/mcp").set("Authorization", `Bearer ${created.body.key}`).send(listTools);
    expect(before.status).toBe(200);

    expect((await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", cookie)).status).toBe(204);

    const after = await request(app).post("/mcp").set("Authorization", `Bearer ${created.body.key}`).send(listTools);
    expect(after.status).toBe(401);
  });
});
