import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { Todo } from "@scaffold/shared";
import { createApp } from "./app";
import type { Store, UserRecord } from "./store";

// Generated per run so no credential-shaped literal lives in the file.
const validPassword = randomUUID();
const otherPassword = randomUUID();

type StoredTodo = Todo & { userId: string };

function memoryStore() {
  const users: UserRecord[] = [];
  const sessions = new Map<string, { userId: string; expiresAt: Date }>();
  const todos: StoredTodo[] = [];
  const strip = ({ userId: _userId, ...todo }: StoredTodo): Todo => todo;
  const store: Store = {
    async createUser(email, passwordHash) {
      if (users.some((u) => u.email === email)) return null;
      const u: UserRecord = { id: randomUUID(), email, displayName: null, passwordHash };
      users.push(u);
      return { id: u.id, email: u.email, displayName: u.displayName };
    },
    async findUserByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async createSession(tokenHash, userId, expiresAt) {
      sessions.set(tokenHash, { userId, expiresAt });
    },
    async findSessionUser(tokenHash) {
      const s = sessions.get(tokenHash);
      const u = s && users.find((x) => x.id === s.userId);
      return s && u ? { user: { id: u.id, email: u.email, displayName: u.displayName }, expiresAt: s.expiresAt } : null;
    },
    async deleteSession(tokenHash) {
      sessions.delete(tokenHash);
    },
    async updateDisplayName(userId, displayName) {
      const u = users.find((x) => x.id === userId);
      if (!u) throw new Error("no such user");
      u.displayName = displayName;
      return { id: u.id, email: u.email, displayName: u.displayName };
    },
    async listTodos(userId) {
      return todos
        .filter((t) => t.userId === userId)
        .reverse()
        .map(strip);
    },
    async createTodo(userId, title, dueDate) {
      const t = {
        id: randomUUID(),
        userId,
        title,
        done: false,
        createdAt: new Date().toISOString(),
        dueDate: dueDate ?? null,
      };
      todos.push(t);
      return strip(t);
    },
    async updateTodo(userId, id, patch) {
      const t = todos.find((x) => x.id === id && x.userId === userId);
      if (!t) return null;
      if (patch.done !== undefined) t.done = patch.done;
      if (patch.dueDate !== undefined) t.dueDate = patch.dueDate;
      return strip(t);
    },
    async deleteTodo(userId, id) {
      const i = todos.findIndex((x) => x.id === id && x.userId === userId);
      if (i < 0) return false;
      todos.splice(i, 1);
      return true;
    },
  };
  return { store, users, sessions };
}

async function signup(app: ReturnType<typeof createApp>, email: string, password = validPassword) {
  const res = await request(app).post("/api/auth/signup").send({ email, password });
  const cookie = (res.headers["set-cookie"] as unknown as string[] | undefined)?.[0]?.split(";")[0] ?? "";
  return { res, cookie };
}

describe("auth", () => {
  it("signs up, logs in and returns the current user without leaking the password", async () => {
    const { store, users } = memoryStore();
    const app = createApp(store);
    const { res, cookie } = await signup(app, "  Ann@Example.com ");
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), email: "ann@example.com", displayName: null });
    expect(JSON.stringify(res.body)).not.toContain("password");
    expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly/i);
    expect(res.headers["set-cookie"][0]).toMatch(/SameSite=Lax/i);
    expect(users[0].passwordHash).not.toContain(validPassword);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "ANN@example.com", password: validPassword });
    expect(login.status).toBe(200);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe("ann@example.com");
  });

  it("rejects duplicate email, bad input and wrong password", async () => {
    const app = createApp(memoryStore().store);
    await signup(app, "a@example.com");
    expect((await signup(app, "A@example.com")).res.status).toBe(409);
    expect((await signup(app, "nope", validPassword)).res.status).toBe(400);
    expect((await signup(app, "b@example.com", "short")).res.status).toBe(400);
    const bad = await request(app).post("/api/auth/login").send({ email: "a@example.com", password: otherPassword });
    expect(bad.status).toBe(401);
    expect(bad.body).toEqual({ error: "Invalid email or password" });
    const unknown = await request(app)
      .post("/api/auth/login")
      .send({ email: "zzz@example.com", password: validPassword });
    expect(unknown.status).toBe(401);
  });

  it("401s on missing, unknown and expired sessions, and logout invalidates", async () => {
    const { store, sessions } = memoryStore();
    const app = createApp(store);
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Cookie", "sid=bogus")).status).toBe(401);

    const { cookie } = await signup(app, "a@example.com");
    const out = await request(app).post("/api/auth/logout").set("Cookie", cookie);
    expect(out.status).toBe(204);
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie)).status).toBe(401);

    const second = await signup(app, "b@example.com");
    for (const s of sessions.values()) s.expiresAt = new Date(Date.now() - 1000);
    expect((await request(app).get("/api/auth/me").set("Cookie", second.cookie)).status).toBe(401);
  });
});

describe("todos", () => {
  it("requires a session", async () => {
    const app = createApp(memoryStore().store);
    expect((await request(app).get("/api/todos")).status).toBe(401);
    expect((await request(app).post("/api/todos").send({ title: "x" })).status).toBe(401);
  });

  it("rejects empty and oversized titles", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    for (const title of ["", "   ", "x".repeat(201)]) {
      const res = await request(app).post("/api/todos").set("Cookie", cookie).send({ title });
      expect(res.status).toBe(400);
    }
  });

  it("creates, lists newest first, patches and deletes own todos", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const first = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "first" });
    expect(first.status).toBe(201);
    await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "second" });
    const list = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(list.body.map((t: Todo) => t.title)).toEqual(["second", "first"]);
    const patched = await request(app).patch(`/api/todos/${first.body.id}`).set("Cookie", cookie).send({ done: true });
    expect(patched.status).toBe(200);
    expect(patched.body.done).toBe(true);
    expect((await request(app).delete(`/api/todos/${first.body.id}`).set("Cookie", cookie)).status).toBe(204);
  });

  it("isolates users: another user's todo is 404 and never listed", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com");
    const todo = await request(app).post("/api/todos").set("Cookie", a.cookie).send({ title: "secret" });
    expect((await request(app).get("/api/todos").set("Cookie", b.cookie)).body).toEqual([]);
    const patch = await request(app).patch(`/api/todos/${todo.body.id}`).set("Cookie", b.cookie).send({ done: true });
    expect(patch.status).toBe(404);
    expect((await request(app).delete(`/api/todos/${todo.body.id}`).set("Cookie", b.cookie)).status).toBe(404);
    expect((await request(app).get("/api/todos").set("Cookie", a.cookie)).body).toHaveLength(1);
  });
});

describe("todo due dates", () => {
  it("sets, clears and preserves the due date; rejects bad input", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const plain = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "plain" });
    expect(plain.body.dueDate).toBeNull();
    const made = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "x", dueDate: "2026-12-01" });
    expect(made.status).toBe(201);
    expect(made.body.dueDate).toBe("2026-12-01");
    const list = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(list.body.find((t: Todo) => t.id === made.body.id).dueDate).toBe("2026-12-01");
    const done = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ done: true });
    expect(done.body.dueDate).toBe("2026-12-01");
    const cleared = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ dueDate: null });
    expect(cleared.body.dueDate).toBeNull();
    expect(cleared.body.done).toBe(true);
    for (const body of [{ dueDate: "2026-13-45" }, { dueDate: "tomorrow" }, {}]) {
      const res = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send(body);
      expect(res.status).toBe(400);
    }
  });
});

describe("profile", () => {
  it("trims and saves the display name, and /me reflects it", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "ada@example.com");
    const res = await request(app).patch("/api/auth/profile").set("Cookie", cookie).send({ displayName: "  Ada " });
    expect(res.status).toBe(200);
    expect(res.body.displayName).toBe("Ada");
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.body.displayName).toBe("Ada");
  });

  it("rejects empty, whitespace-only, over-long and missing names", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "ada@example.com");
    for (const body of [{ displayName: "" }, { displayName: "   " }, { displayName: "x".repeat(51) }, {}]) {
      const res = await request(app).patch("/api/auth/profile").set("Cookie", cookie).send(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Enter a display name of 1–50 characters" });
    }
  });

  it("requires a session", async () => {
    const app = createApp(memoryStore().store);
    const res = await request(app).patch("/api/auth/profile").send({ displayName: "Ada" });
    expect(res.status).toBe(401);
  });

  it("never changes another user's display name", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com");
    await request(app).patch("/api/auth/profile").set("Cookie", a.cookie).send({ displayName: "Alice", id: b.res.body.id });
    expect((await request(app).get("/api/auth/me").set("Cookie", b.cookie)).body.displayName).toBeNull();
    expect((await request(app).get("/api/auth/me").set("Cookie", a.cookie)).body.displayName).toBe("Alice");
  });
});
