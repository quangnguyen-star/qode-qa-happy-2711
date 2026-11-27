import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { Annotation, ApiKey, Attachment, List, TodoNote, Todo, TodoStats } from "@scaffold/shared";
import { createApp } from "./app";
import { hashToken } from "./auth";
import type { Store, UserRecord } from "./store";

// Generated per run so no credential-shaped literal lives in the file.
const validPassword = randomUUID();
const otherPassword = randomUUID();

type StoredTodo = Todo & { userId: string; completedAt: Date | null };

function memoryStore() {
  const users: UserRecord[] = [];
  const sessions = new Map<string, { userId: string; expiresAt: Date }>();
  const todos: StoredTodo[] = [];
  const lists: { id: string; userId: string; name: string; createdAt: string }[] = [];
  const apiKeys: (ApiKey & { userId: string; tokenHash: string; revoked: boolean })[] = [];
  const notes: (TodoNote & { todoId: string })[] = [];
  const annotations: Annotation[] = [];
  const annotationOwners = new Map<string, string>();
  const findAnnotation = (userId: string, todoId: string, view: string) =>
    annotations.findIndex((a) => annotationOwners.get(a.id) === userId && a.todoId === todoId && a.view === view);
  let shares: { listId: string; userId: string }[] = [];
  const owns = (userId: string, id: string) => lists.some((l) => l.id === id && l.userId === userId);
  const asList = (l: (typeof lists)[number]): List => ({
    id: l.id,
    name: l.name,
    createdAt: l.createdAt,
    shareCount: shares.filter((x) => x.listId === l.id).length,
  });
  const atts: { todoId: string; userId: string; contentType: Attachment["contentType"]; data: Buffer; meta: Attachment }[] = [];
  const nextPos = (userId: string, status: Todo["status"], excludeId?: string) =>
    Math.max(-1, ...todos.filter((t) => t.userId === userId && t.status === status && t.id !== excludeId).map((t) => t.position)) + 1;
  const strip = ({ userId: _userId, completedAt: _completedAt, ...todo }: StoredTodo): Todo => todo;
  const withAtts = (t: StoredTodo): Todo => ({
    ...strip(t),
    attachments: atts.filter((a) => a.todoId === t.id).map((a) => a.meta),
  });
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
    async listTodos(userId, opts = {}) {
      const q = opts.q?.toLowerCase();
      return todos
        .filter(
          (t) =>
            t.userId === userId &&
            (opts.listId === undefined || t.listId === opts.listId) &&
            (opts.tags ?? []).every((tag) => t.tags.includes(tag)) &&
            (q === undefined || t.title.toLowerCase().includes(q)),
        )
        .reverse()
        .map(withAtts);
    },
    async listTags(userId) {
      return [...new Set(todos.filter((t) => t.userId === userId).flatMap((t) => t.tags))].sort();
    },
    async createTodo(userId, title, dueDate, listId, note, tags, status = "todo", startDate, effortHours) {
      if (listId && !owns(userId, listId)) return null;
      const t = {
        id: randomUUID(),
        userId,
        title,
        done: status === "done",
        completedAt: status === "done" ? new Date() : null,
        status,
        position: nextPos(userId, status),
        createdAt: new Date().toISOString(),
        dueDate: dueDate ?? null,
        startDate: startDate ?? null,
        effortHours: effortHours ?? null,
        endDate: null,
        listId: listId ?? null,
        note: note ?? null,
        tags: tags ?? [],
      };
      if (t.done) t.endDate = t.completedAt?.toISOString().slice(0, 10) ?? null;
      todos.push(t);
      return withAtts(t);
    },
    async updateTodo(userId, id, patch) {
      const t = todos.find((x) => x.id === id && x.userId === userId);
      if (!t) return null;
      if (patch.listId && !owns(userId, patch.listId)) return null;
      const start = patch.startDate !== undefined ? patch.startDate : t.startDate;
      const due = patch.dueDate !== undefined ? patch.dueDate : t.dueDate;
      if (start && due && start > due) return "start_after_due";
      if (patch.listId !== undefined) t.listId = patch.listId;
      const target = patch.status ?? (patch.done === undefined ? undefined : patch.done ? "done" : "todo");
      if (target) {
        t.position = nextPos(userId, target, id);
        if (target !== "done") t.completedAt = null;
        else if (!t.done) t.completedAt = new Date();
        t.status = target;
        t.done = target === "done";
        t.endDate = t.done ? (t.completedAt?.toISOString().slice(0, 10) ?? null) : null;
      }
      if (patch.effortHours !== undefined) t.effortHours = patch.effortHours;
      if (patch.dueDate !== undefined) t.dueDate = patch.dueDate;
      if (patch.startDate !== undefined) t.startDate = patch.startDate;
      if (patch.title !== undefined) t.title = patch.title;
      if (patch.note !== undefined) t.note = patch.note;
      if (patch.tags !== undefined) t.tags = patch.tags;
      return withAtts(t);
    },
    async moveTodos(userId, status, orderedIds) {
      const rows = orderedIds.map((id) => todos.find((x) => x.id === id && x.userId === userId));
      if (rows.some((r) => !r)) return null;
      return (rows as StoredTodo[]).map((t, i) => {
        if (status !== "done") t.completedAt = null;
        else if (!t.done) t.completedAt = new Date();
        t.status = status;
        t.done = status === "done";
        t.endDate = t.done ? (t.completedAt?.toISOString().slice(0, 10) ?? null) : null;
        t.position = i;
        return withAtts(t);
      });
    },
    async deleteTodo(userId, id) {
      const i = todos.findIndex((x) => x.id === id && x.userId === userId);
      if (i < 0) return false;
      todos.splice(i, 1);
      for (let j = atts.length - 1; j >= 0; j--) if (atts[j].todoId === id) atts.splice(j, 1);
      for (let j = annotations.length - 1; j >= 0; j--) if (annotations[j].todoId === id) annotations.splice(j, 1);
      return true;
    },
    async getTodoStats(userId) {
      const mine = todos.filter((t) => t.userId === userId);
      const today = new Date().toISOString().slice(0, 10);
      const done = mine.filter((t) => t.done).length;
      return {
        counts: {
          todo: mine.filter((t) => t.status === "todo").length,
          inProgress: mine.filter((t) => t.status === "in_progress").length,
          done,
          total: mine.length,
        },
        completionPercent: mine.length === 0 ? 0 : Math.round((done / mine.length) * 100),
        overdue: mine.filter((t) => !t.done && t.dueDate !== null && t.dueDate < today).length,
        effort: {
          planned: mine.reduce((n, t) => n + (t.effortHours ?? 0), 0),
          done: mine.filter((t) => t.done).reduce((n, t) => n + (t.effortHours ?? 0), 0),
        },
        lateCount: mine.filter((t) => t.done && t.dueDate !== null && t.endDate !== null && t.endDate > t.dueDate).length,
        completedPerDay: Array.from({ length: 14 }, (_, i) => {
          const date = new Date(Date.parse(today) - (13 - i) * 86_400_000).toISOString().slice(0, 10);
          return { date, count: mine.filter((t) => t.done && t.completedAt?.toISOString().slice(0, 10) === date).length };
        }),
      };
    },
    async addAttachment(userId, todoId, contentType, data) {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return "not_found";
      if (atts.filter((a) => a.todoId === todoId).length >= 3) return "limit";
      const meta: Attachment = { id: randomUUID(), contentType, size: data.length, createdAt: new Date().toISOString() };
      atts.push({ todoId, userId, contentType, data, meta });
      return meta;
    },
    async getAttachment(userId, todoId, attId) {
      const a = atts.find((x) => x.meta.id === attId && x.todoId === todoId && x.userId === userId);
      return a ? { contentType: a.contentType, data: a.data } : null;
    },
    async removeAttachment(userId, todoId, attId) {
      const i = atts.findIndex((x) => x.meta.id === attId && x.todoId === todoId && x.userId === userId);
      if (i < 0) return false;
      atts.splice(i, 1);
      return true;
    },
    async listAnnotations(userId, view) {
      return annotations.filter((a) => annotationOwners.get(a.id) === userId && a.view === view);
    },
    async upsertAnnotation(userId, todoId, view, body, source = "user") {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return null;
      const now = new Date().toISOString();
      const existing = annotations[findAnnotation(userId, todoId, view)];
      if (existing) {
        existing.body = body;
        existing.source = source;
        existing.updatedAt = now;
        return existing;
      }
      const created: Annotation = { id: randomUUID(), todoId, view, body, source, createdAt: now, updatedAt: now };
      annotations.push(created);
      annotationOwners.set(created.id, userId);
      return created;
    },
    async deleteAnnotation(userId, todoId, view) {
      const i = findAnnotation(userId, todoId, view);
      if (i < 0) return false;
      annotations.splice(i, 1);
      return true;
    },
    async createApiKey(userId, name, tokenHash, prefix) {
      const key = { id: randomUUID(), name, prefix, createdAt: new Date().toISOString(), lastUsedAt: null };
      apiKeys.push({ ...key, userId, tokenHash, revoked: false });
      return key;
    },
    async listApiKeys(userId) {
      return apiKeys
        .filter((k) => k.userId === userId && !k.revoked)
        .map(({ id, name, prefix, createdAt, lastUsedAt }) => ({ id, name, prefix, createdAt, lastUsedAt }))
        .reverse();
    },
    async revokeApiKey(userId, id) {
      const k = apiKeys.find((x) => x.id === id && x.userId === userId && !x.revoked);
      if (!k) return false;
      k.revoked = true;
      return true;
    },
    async findApiKeyUser(tokenHash) {
      const k = apiKeys.find((x) => x.tokenHash === tokenHash && !x.revoked);
      const u = k && users.find((x) => x.id === k.userId);
      if (!k || !u) return null;
      k.lastUsedAt = new Date().toISOString();
      return { id: u.id, email: u.email, displayName: u.displayName };
    },
    async addTodoNote(userId, todoId, body, source) {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return null;
      const note = { id: randomUUID(), todoId, body, source, createdAt: new Date().toISOString() };
      notes.push(note);
      return { id: note.id, body, source, createdAt: note.createdAt };
    },
    async listLists(userId) {
      return lists.filter((l) => l.userId === userId).map(asList);
    },
    async createList(userId, name) {
      const l = { id: randomUUID(), userId, name, createdAt: new Date().toISOString() };
      lists.push(l);
      return asList(l);
    },
    async renameList(userId, id, name) {
      const l = lists.find((x) => x.id === id && x.userId === userId);
      if (!l) return null;
      l.name = name;
      return asList(l);
    },
    async deleteList(userId, id) {
      const i = lists.findIndex((x) => x.id === id && x.userId === userId);
      if (i < 0) return false;
      lists.splice(i, 1);
      shares = shares.filter((x) => x.listId !== id);
      for (const t of todos) if (t.listId === id) t.listId = null;
      return true;
    },
    async listShares(userId, listId) {
      if (!owns(userId, listId)) return null;
      return shares
        .filter((x) => x.listId === listId)
        .map((x) => ({ userId: x.userId, email: users.find((u) => u.id === x.userId)?.email ?? "" }));
    },
    async addShare(userId, listId, recipientId) {
      if (!owns(userId, listId)) return false;
      if (!shares.some((x) => x.listId === listId && x.userId === recipientId)) {
        shares.push({ listId, userId: recipientId });
      }
      return true;
    },
    async removeShare(userId, listId, recipientId) {
      if (!owns(userId, listId)) return false;
      const before = shares.length;
      shares = shares.filter((x) => !(x.listId === listId && x.userId === recipientId));
      return shares.length < before;
    },
    async listSharedLists(userId) {
      return shares
        .filter((x) => x.userId === userId)
        .flatMap((x) => {
          const l = lists.find((y) => y.id === x.listId);
          const owner = l && users.find((u) => u.id === l.userId);
          return l && owner ? [{ id: l.id, name: l.name, ownerEmail: owner.email }] : [];
        });
    },
    async listSharedTodos(userId, listId) {
      if (!shares.some((x) => x.listId === listId && x.userId === userId)) return null;
      return todos.filter((t) => t.listId === listId).map((t) => ({ ...strip(t), tags: [] }));
    },
  };
  return { store, users, sessions, atts, apiKeys, notes };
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

describe("todo effort and end date", () => {
  const post = (app: ReturnType<typeof createApp>, cookie: string, body: object) =>
    request(app).post("/api/todos").set("Cookie", cookie).send(body);

  it("accepts 0, 999 and one decimal, rejects the rest, and clears with null", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    for (const effortHours of [0, 999, 0.3, 12.5]) {
      const res = await post(app, cookie, { title: "x", effortHours });
      expect(res.status).toBe(201);
      expect(res.body.effortHours).toBe(effortHours);
    }
    expect((await post(app, cookie, { title: "none" })).body.effortHours).toBeNull();
    const made = await post(app, cookie, { title: "y", effortHours: 2 });
    for (const effortHours of [-1, 1000, "abc", 1.25]) {
      for (const res of [
        await post(app, cookie, { title: "z", effortHours }),
        await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ effortHours }),
      ]) {
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "Effort must be between 0 and 999 hours" });
      }
    }
    const patched = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ effortHours: 7.5 });
    expect(patched.body.effortHours).toBe(7.5);
    const cleared = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ effortHours: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.effortHours).toBeNull();
  });

  it("sets endDate when done, clears it on reopen, and ignores a written endDate", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const today = new Date().toISOString().slice(0, 10);
    const made = await post(app, cookie, { title: "x", endDate: "2000-01-01" });
    expect(made.body.endDate).toBeNull();
    const url = `/api/todos/${made.body.id}`;
    const done = await request(app).patch(url).set("Cookie", cookie).send({ done: true, endDate: "2000-01-01" });
    expect(done.body.endDate).toBe(today);
    const listed = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(listed.body.find((t: Todo) => t.id === made.body.id).endDate).toBe(today);
    const reopened = await request(app).patch(url).set("Cookie", cookie).send({ done: false });
    expect(reopened.body.endDate).toBeNull();
  });

  it("reports late todos and summed effort in the stats", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    await post(app, cookie, { title: "late", dueDate: "2000-01-01", status: "done", effortHours: 2.5 });
    await post(app, cookie, { title: "on time", dueDate: "2999-01-01", status: "done", effortHours: 1 });
    await post(app, cookie, { title: "no due", status: "done" });
    await post(app, cookie, { title: "open", effortHours: 4 });
    const stats = (await request(app).get("/api/todos/stats").set("Cookie", cookie)).body as TodoStats;
    expect(stats.lateCount).toBe(1);
    expect(stats.effort).toEqual({ planned: 7.5, done: 3.5 });
  });
});

describe("todo notes", () => {
  it("round-trips, clears and normalizes the note; rejects oversize", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const plain = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "plain" });
    expect(plain.body.note).toBeNull();
    const made = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "x", note: "**bold**" });
    expect(made.status).toBe(201);
    const list = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(list.body.find((t: Todo) => t.id === made.body.id).note).toBe("**bold**");
    const blank = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ note: "  " });
    expect(blank.body.note).toBeNull();
    await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ note: "hi" });
    const cleared = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ note: null });
    expect(cleared.body.note).toBeNull();
    const long = "a".repeat(2001);
    expect((await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ note: long })).status).toBe(400);
    expect((await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "y", note: long })).status).toBe(400);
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

describe("lists and sharing", () => {
  async function setup() {
    const app = createApp(memoryStore().store);
    const owner = await signup(app, "owner@example.com");
    const rec = await signup(app, "rec@example.com");
    const other = await signup(app, "other@example.com");
    const list = (await request(app).post("/api/lists").set("Cookie", owner.cookie).send({ name: "Groceries" })).body;
    return { app, owner, rec, other, list };
  }
  const share = (app: ReturnType<typeof createApp>, cookie: string, id: string, email: string) =>
    request(app).post(`/api/lists/${id}/shares`).set("Cookie", cookie).send({ email });

  it("creates a list that appears in GET and requires sign-in", async () => {
    const { app, owner, list } = await setup();
    expect(list).toMatchObject({ name: "Groceries", shareCount: 0 });
    const res = await request(app).get("/api/lists").set("Cookie", owner.cookie);
    expect(res.body.map((l: List) => l.id)).toEqual([list.id]);
    expect((await request(app).get("/api/lists")).status).toBe(401);
    expect((await request(app).post("/api/lists").set("Cookie", owner.cookie).send({ name: " " })).status).toBe(400);
  });

  it("moves a todo into an own list and filters by listId, but not into another user's list", async () => {
    const { app, owner, other, list } = await setup();
    const todo = (await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "milk" })).body;
    expect(todo.listId).toBeNull();
    const moved = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", owner.cookie).send({ listId: list.id });
    expect(moved.body.listId).toBe(list.id);
    const filtered = await request(app).get(`/api/todos?listId=${list.id}`).set("Cookie", owner.cookie);
    expect(filtered.body).toHaveLength(1);

    const theirs = (await request(app).post("/api/lists").set("Cookie", other.cookie).send({ name: "Theirs" })).body;
    const bad = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", owner.cookie).send({ listId: theirs.id });
    expect(bad.status).toBe(404);
    const after = await request(app).get("/api/todos").set("Cookie", owner.cookie);
    expect(after.body[0].listId).toBe(list.id);
  });

  it("gives a recipient read-only access and nothing else", async () => {
    const { app, owner, rec, list } = await setup();
    const todo = (
      await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "milk", listId: list.id })
    ).body;
    expect((await share(app, owner.cookie, list.id, "rec@example.com")).status).toBe(201);

    const shared = await request(app).get("/api/shared-lists").set("Cookie", rec.cookie);
    expect(shared.body).toEqual([{ id: list.id, name: "Groceries", ownerEmail: "owner@example.com" }]);
    const todos = await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", rec.cookie);
    expect(todos.body.map((t: Todo) => t.id)).toEqual([todo.id]);
    expect((await request(app).get("/api/todos").set("Cookie", rec.cookie)).body).toEqual([]);

    const c = { Cookie: rec.cookie };
    expect((await request(app).patch(`/api/todos/${todo.id}`).set(c).send({ done: true })).status).toBe(404);
    expect((await request(app).delete(`/api/todos/${todo.id}`).set(c)).status).toBe(404);
    expect((await request(app).patch(`/api/lists/${list.id}`).set(c).send({ name: "x" })).status).toBe(404);
    expect((await request(app).delete(`/api/lists/${list.id}`).set(c)).status).toBe(404);
    expect((await request(app).get(`/api/lists/${list.id}/shares`).set(c)).status).toBe(404);
    expect((await share(app, rec.cookie, list.id, "other@example.com")).status).toBe(404);
    expect((await request(app).delete(`/api/lists/${list.id}/shares/${rec.res.body.id}`).set(c)).status).toBe(404);
    const unchanged = await request(app).get("/api/todos").set("Cookie", owner.cookie);
    expect(unchanged.body[0]).toMatchObject({ done: false });
  });

  it("returns 404 to a recipient straight after unsharing", async () => {
    const { app, owner, rec, list } = await setup();
    await share(app, owner.cookie, list.id, "rec@example.com");
    const shares = await request(app).get(`/api/lists/${list.id}/shares`).set("Cookie", owner.cookie);
    expect(shares.body).toEqual([{ userId: rec.res.body.id, email: "rec@example.com" }]);
    const del = await request(app).delete(`/api/lists/${list.id}/shares/${rec.res.body.id}`).set("Cookie", owner.cookie);
    expect(del.status).toBe(204);
    expect((await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", rec.cookie)).status).toBe(404);
    expect((await request(app).get("/api/shared-lists").set("Cookie", rec.cookie)).body).toEqual([]);
  });

  it("hides the list from a third user entirely", async () => {
    const { app, owner, other, list } = await setup();
    await share(app, owner.cookie, list.id, "rec@example.com");
    const c = { Cookie: other.cookie };
    expect((await request(app).get(`/api/shared-lists/${list.id}/todos`).set(c)).status).toBe(404);
    expect((await request(app).get(`/api/lists/${list.id}/shares`).set(c)).status).toBe(404);
    expect((await request(app).patch(`/api/lists/${list.id}`).set(c).send({ name: "x" })).status).toBe(404);
    expect((await request(app).delete(`/api/lists/${list.id}`).set(c)).status).toBe(404);
    expect((await share(app, other.cookie, list.id, "rec@example.com")).status).toBe(404);
    expect((await request(app).get("/api/lists").set(c)).body).toEqual([]);
  });

  it("handles unknown email, self and duplicate shares", async () => {
    const { app, owner, list } = await setup();
    const unknown = await share(app, owner.cookie, list.id, "nobody@example.com");
    expect(unknown.status).toBe(404);
    expect(unknown.body).toEqual({ error: "No registered user with that email" });
    expect((await share(app, owner.cookie, list.id, "owner@example.com")).status).toBe(400);
    expect((await share(app, owner.cookie, list.id, "rec@example.com")).status).toBe(201);
    expect((await share(app, owner.cookie, list.id, "rec@example.com")).status).toBe(200);
    const lists = await request(app).get("/api/lists").set("Cookie", owner.cookie);
    expect(lists.body[0].shareCount).toBe(1);
  });

  it("deleting a list keeps its todos with listId null and drops its shares", async () => {
    const { app, owner, rec, list } = await setup();
    await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "milk", listId: list.id });
    await share(app, owner.cookie, list.id, "rec@example.com");
    expect((await request(app).delete(`/api/lists/${list.id}`).set("Cookie", owner.cookie)).status).toBe(204);
    const todos = await request(app).get("/api/todos").set("Cookie", owner.cookie);
    expect(todos.body).toHaveLength(1);
    expect(todos.body[0].listId).toBeNull();
    expect((await request(app).get("/api/shared-lists").set("Cookie", rec.cookie)).body).toEqual([]);
  });
});

describe("todo attachments", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from("pngdata")]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("jpegdata")]);

  async function setup() {
    const mem = memoryStore();
    const app = createApp(mem.store);
    const owner = await signup(app, "owner@example.com");
    const other = await signup(app, "other@example.com");
    const rec = await signup(app, "rec@example.com");
    const list = (await request(app).post("/api/lists").set("Cookie", owner.cookie).send({ name: "L" })).body;
    const todo = (await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "t", listId: list.id })).body;
    await request(app).post(`/api/lists/${list.id}/shares`).set("Cookie", owner.cookie).send({ email: "rec@example.com" });
    return { ...mem, app, owner, other, rec, list, todo };
  }
  const upload = (app: ReturnType<typeof createApp>, cookie: string, id: string, type: string, body: Buffer) =>
    request(app).post(`/api/todos/${id}/attachments`).set("Cookie", cookie).set("Content-Type", type).send(body);

  it("stores PNG and JPEG, lists them on the todo and serves the bytes with safe headers", async () => {
    const { app, owner, todo } = await setup();
    const a = await upload(app, owner.cookie, todo.id, "image/png", png);
    expect(a.status).toBe(201);
    expect(a.body).toEqual({ id: expect.any(String), contentType: "image/png", size: png.length, createdAt: expect.any(String) });
    expect((await upload(app, owner.cookie, todo.id, "image/jpeg", jpeg)).status).toBe(201);

    const todos = await request(app).get("/api/todos").set("Cookie", owner.cookie);
    expect(todos.body[0].attachments).toHaveLength(2);
    expect(JSON.stringify(todos.body)).not.toContain("pngdata");

    const got = await request(app)
      .get(`/api/todos/${todo.id}/attachments/${a.body.id}`)
      .set("Cookie", owner.cookie)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(got.status).toBe(200);
    expect(got.body.equals(png)).toBe(true);
    expect(got.headers["content-type"]).toBe("image/png");
    expect(got.headers["x-content-type-options"]).toBe("nosniff");
    expect(got.headers["cache-control"]).toBe("private, max-age=0, must-revalidate");
    expect(got.headers["content-disposition"]).toBe("inline");
  });

  it("returns attachments on create and patch responses", async () => {
    const { app, owner, todo } = await setup();
    expect(todo.attachments).toEqual([]);
    await upload(app, owner.cookie, todo.id, "image/png", png);
    const patched = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", owner.cookie).send({ done: true });
    expect(patched.body.attachments).toHaveLength(1);
  });

  it("rejects a 4th image with 409", async () => {
    const { app, owner, todo, atts } = await setup();
    for (let i = 0; i < 3; i++) expect((await upload(app, owner.cookie, todo.id, "image/png", png)).status).toBe(201);
    const res = await upload(app, owner.cookie, todo.id, "image/jpeg", jpeg);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "A todo can have at most 3 images" });
    expect(atts).toHaveLength(3);
  });

  it("rejects wrong type, spoofed bytes, empty and oversize bodies with a JSON error and stores nothing", async () => {
    const { app, owner, todo, atts } = await setup();
    const wrong = await upload(app, owner.cookie, todo.id, "image/gif", png);
    expect(wrong.status).toBe(415);
    expect(wrong.body.error).toEqual(expect.any(String));
    expect((await upload(app, owner.cookie, todo.id, "application/json", Buffer.from("{}"))).status).toBe(415);
    expect((await upload(app, owner.cookie, todo.id, "image/png", jpeg)).status).toBe(400);
    expect((await upload(app, owner.cookie, todo.id, "image/png", Buffer.from("not an image"))).status).toBe(400);
    const empty = await upload(app, owner.cookie, todo.id, "image/png", Buffer.alloc(0));
    expect(empty.status).toBe(400);
    expect(empty.body.error).toEqual(expect.any(String));
    const big = await upload(app, owner.cookie, todo.id, "image/png", Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)]));
    expect(big.status).toBe(413);
    expect(big.body.error).toEqual(expect.any(String));
    expect(atts).toHaveLength(0);
  });

  it("accepts an image just under 2 MB, past the global JSON limit", async () => {
    const { app, owner, todo } = await setup();
    const body = Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024 - png.length - 1)]);
    expect(body.length).toBeLessThan(2 * 1024 * 1024);
    const res = await upload(app, owner.cookie, todo.id, "image/png", body);
    expect(res.status).toBe(201);
    expect(res.body.size).toBe(body.length);
  });

  it("hides attachments from other users, anonymous callers and shared-list recipients", async () => {
    const { app, owner, other, rec, todo, list } = await setup();
    const a = (await upload(app, owner.cookie, todo.id, "image/png", png)).body;
    const url = `/api/todos/${todo.id}/attachments/${a.id}`;
    for (const c of [other.cookie, rec.cookie]) {
      expect((await request(app).get(url).set("Cookie", c)).status).toBe(404);
      expect((await request(app).delete(url).set("Cookie", c)).status).toBe(404);
      expect((await upload(app, c, todo.id, "image/png", png)).status).toBe(404);
    }
    expect((await request(app).get(url)).status).toBe(401);
    expect((await request(app).delete(url)).status).toBe(401);
    const shared = await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", rec.cookie);
    expect(shared.status).toBe(200);
    expect(shared.body[0]).not.toHaveProperty("attachments");
  });

  it("deletes an attachment, and deleting the todo removes its attachments", async () => {
    const { app, owner, todo, atts } = await setup();
    const a = (await upload(app, owner.cookie, todo.id, "image/png", png)).body;
    await upload(app, owner.cookie, todo.id, "image/png", png);
    const url = `/api/todos/${todo.id}/attachments/${a.id}`;
    expect((await request(app).delete(url).set("Cookie", owner.cookie)).status).toBe(204);
    expect((await request(app).get(url).set("Cookie", owner.cookie)).status).toBe(404);
    expect(atts).toHaveLength(1);
    await request(app).delete(`/api/todos/${todo.id}`).set("Cookie", owner.cookie);
    expect(atts).toHaveLength(0);
  });
});

describe("tags and search", () => {
  const setup = async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "tags@example.com");
    const make = async (body: object, c = cookie) => (await request(app).post("/api/todos").set("Cookie", c).send(body)).body as Todo;
    const titles = async (qs: string, c = cookie) =>
      ((await request(app).get(`/api/todos${qs}`).set("Cookie", c)).body as Todo[]).map((t) => t.title);
    return { app, cookie, make, titles };
  };

  it("creates, patches, normalises and dedupes tags", async () => {
    const { app, cookie, make } = await setup();
    const plain = await make({ title: "plain" });
    expect(plain.tags).toEqual([]);
    const t = await make({ title: "a", tags: [" Home ", "HOME", "urgent"] });
    expect(t.tags).toEqual(["home", "urgent"]);
    const patched = await request(app).patch(`/api/todos/${t.id}`).set("Cookie", cookie).send({ tags: ["Work"] });
    expect(patched.status).toBe(200);
    expect(patched.body.tags).toEqual(["work"]);
    const cleared = await request(app).patch(`/api/todos/${t.id}`).set("Cookie", cookie).send({ tags: [] });
    expect(cleared.body.tags).toEqual([]);
  });

  it("rejects bad tag input with JSON 400s", async () => {
    const { app, cookie, make } = await setup();
    const t = await make({ title: "a" });
    const tooMany = Array.from({ length: 11 }, (_, i) => `t${i}`);
    for (const tags of [["x".repeat(31)], tooMany, [""], ["  "], "home", [1]]) {
      const post = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "b", tags });
      expect(post.status).toBe(400);
      expect(post.body.error).toEqual(expect.any(String));
      const patch = await request(app).patch(`/api/todos/${t.id}`).set("Cookie", cookie).send({ tags });
      expect(patch.status).toBe(400);
    }
    for (const qs of [`?tags=${"x".repeat(31)}`, `?tags=${tooMany.join(",")}`, `?q=${"x".repeat(201)}`, "?q=a&q=b", "?tags[]=a", "?listId=a&listId=b"]) {
      const res = await request(app).get(`/api/todos${qs}`).set("Cookie", cookie);
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual(expect.any(String));
    }
  });

  it("filters by one tag, all tags, q and combinations; empty params mean no filter", async () => {
    const { cookie, make, titles } = await setup();
    await make({ title: "Buy milk", tags: ["home", "urgent"] });
    await make({ title: "Call mum", tags: ["home"] });
    await make({ title: "Milkshake", tags: ["work"] });
    expect(await titles("?tags=home")).toEqual(["Call mum", "Buy milk"]);
    expect(await titles("?tags=Home,URGENT")).toEqual(["Buy milk"]);
    expect(await titles("?tags=home,work")).toEqual([]);
    expect(await titles("?q=MILK")).toEqual(["Milkshake", "Buy milk"]);
    expect(await titles("?q=milk&tags=home")).toEqual(["Buy milk"]);
    expect(await titles("?q=%20milk%20&tags=")).toEqual(["Milkshake", "Buy milk"]);
    expect(await titles("?q=&tags=")).toHaveLength(3);
    expect(cookie).toBeTruthy();
  });

  it("keeps tags off shared-list views while the owner still sees them", async () => {
    const { app, cookie, make } = await setup();
    const rec = await signup(app, "rec-tags@example.com");
    const list = (await request(app).post("/api/lists").set("Cookie", cookie).send({ name: "Shared" })).body as List;
    const todo = await make({ title: "tagged", listId: list.id, tags: ["private"] });
    const share = await request(app).post(`/api/lists/${list.id}/shares`).set("Cookie", cookie).send({ email: "rec-tags@example.com" });
    expect(share.status).toBeLessThan(300);
    const shared = await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", rec.cookie);
    expect(shared.status).toBe(200);
    expect(shared.body.map((t: Todo) => t.id)).toEqual([todo.id]);
    for (const t of shared.body as Todo[]) expect(t.tags).toEqual([]);
    expect(JSON.stringify(shared.body)).not.toContain("private");
    const own = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(own.body.find((t: Todo) => t.id === todo.id).tags).toEqual(["private"]);
  });

  it("lists the caller's distinct sorted tags and never leaks another user's todos", async () => {
    const { app, cookie, make, titles } = await setup();
    const other = await signup(app, "other@example.com");
    await make({ title: "mine", tags: ["b", "a"] });
    await make({ title: "mine too", tags: ["a"] });
    await make({ title: "theirs", tags: ["a", "secret"] }, other.cookie);
    expect((await request(app).get("/api/tags").set("Cookie", cookie)).body).toEqual(["a", "b"]);
    expect((await request(app).get("/api/tags").set("Cookie", other.cookie)).body).toEqual(["a", "secret"]);
    expect(await titles("?tags=secret")).toEqual([]);
    expect(await titles("?q=theirs")).toEqual([]);
    expect(await titles("?tags=a")).toEqual(["mine too", "mine"]);
    expect((await request(app).get("/api/tags")).status).toBe(401);
  });
});

describe("todo stats", () => {
  const stats = async (app: ReturnType<typeof createApp>, cookie: string) =>
    (await request(app).get("/api/todos/stats").set("Cookie", cookie)).body as TodoStats;
  const add = (app: ReturnType<typeof createApp>, cookie: string, body: object) =>
    request(app).post("/api/todos").set("Cookie", cookie).send(body);

  it("requires a session", async () => {
    const app = createApp(memoryStore().store);
    expect((await request(app).get("/api/todos/stats")).status).toBe(401);
  });

  it("is all zeros with 14 zero-filled days for a new user", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const s = await stats(app, cookie);
    expect(s.counts).toEqual({ todo: 0, inProgress: 0, done: 0, total: 0 });
    expect(s.completionPercent).toBe(0);
    expect(s.overdue).toBe(0);
    expect(s.completedPerDay).toHaveLength(14);
    expect(s.completedPerDay.every((d) => d.count === 0)).toBe(true);
    expect(s.completedPerDay[13].date).toBe(new Date().toISOString().slice(0, 10));
    expect(s.completedPerDay[0].date < s.completedPerDay[13].date).toBe(true);
  });

  it("counts statuses and rounds the completion percent", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    for (const status of ["todo", "todo", "in_progress", "done"]) await add(app, cookie, { title: "t", status });
    await add(app, cookie, { title: "d", status: "done" });
    await add(app, cookie, { title: "d", status: "done" });
    const s = await stats(app, cookie);
    expect(s.counts).toEqual({ todo: 2, inProgress: 1, done: 3, total: 6 });
    expect(s.completionPercent).toBe(50);
    expect(s.completedPerDay[13].count).toBe(3);
  });

  it("overdue excludes done todos and future due dates", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    await add(app, cookie, { title: "late", dueDate: "2000-01-01" });
    await add(app, cookie, { title: "late but done", dueDate: "2000-01-01", status: "done" });
    await add(app, cookie, { title: "later", dueDate: "2999-01-01" });
    expect((await stats(app, cookie)).overdue).toBe(1);
  });

  it("excludes another user's todos", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com", otherPassword);
    await add(app, b.cookie, { title: "theirs", status: "done", dueDate: "2000-01-01" });
    const s = await stats(app, a.cookie);
    expect(s.counts.total).toBe(0);
    expect(s.completedPerDay.every((d) => d.count === 0)).toBe(true);
  });

  it("completing then un-completing moves the chart count", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const { id } = (await add(app, cookie, { title: "t" })).body as Todo;
    expect((await stats(app, cookie)).completedPerDay[13].count).toBe(0);
    await request(app).patch(`/api/todos/${id}`).set("Cookie", cookie).send({ done: true });
    expect((await stats(app, cookie)).completedPerDay[13].count).toBe(1);
    await request(app).patch(`/api/todos/${id}`).set("Cookie", cookie).send({ done: false });
    expect((await stats(app, cookie)).completedPerDay[13].count).toBe(0);
    await request(app).put("/api/todos/board").set("Cookie", cookie).send({ status: "done", orderedIds: [id] });
    expect((await stats(app, cookie)).completedPerDay[13].count).toBe(1);
  });
});

describe("annotations", () => {
  const put = (app: ReturnType<typeof createApp>, cookie: string, todoId: string, view: string, body: unknown) =>
    request(app).put(`/api/annotations/${todoId}/${view}`).set("Cookie", cookie).send({ body });
  const setup = async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com", otherPassword);
    const todo = (await request(app).post("/api/todos").set("Cookie", a.cookie).send({ title: "t" })).body as Todo;
    return { app, a, b, todo };
  };

  it("requires a session", async () => {
    const app = createApp(memoryStore().store);
    expect((await request(app).get("/api/annotations?view=list")).status).toBe(401);
    expect((await request(app).put("/api/annotations/x/list").send({ body: "n" })).status).toBe(401);
    expect((await request(app).delete("/api/annotations/x/list")).status).toBe(401);
  });

  it("saves an annotation that only its owner sees", async () => {
    const { app, a, b, todo } = await setup();
    const saved = await put(app, a.cookie, todo.id, "board", "  remember this  ");
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ todoId: todo.id, view: "board", body: "remember this" });
    const mine = await request(app).get("/api/annotations?view=board").set("Cookie", a.cookie);
    expect(mine.body).toEqual([saved.body]);
    expect((await request(app).get("/api/annotations?view=list").set("Cookie", a.cookie)).body).toEqual([]);
    expect((await request(app).get("/api/annotations?view=board").set("Cookie", b.cookie)).body).toEqual([]);
  });

  it("404s for another user's todo and for a missing annotation", async () => {
    const { app, a, b, todo } = await setup();
    await put(app, a.cookie, todo.id, "list", "mine");
    expect((await put(app, b.cookie, todo.id, "list", "x")).status).toBe(404);
    expect((await request(app).delete(`/api/annotations/${todo.id}/list`).set("Cookie", b.cookie)).status).toBe(404);
    expect((await request(app).delete(`/api/annotations/${todo.id}/board`).set("Cookie", a.cookie)).status).toBe(404);
    expect((await request(app).delete(`/api/annotations/${todo.id}/list`).set("Cookie", a.cookie)).status).toBe(204);
  });

  it("updates in place on a second PUT", async () => {
    const { app, a, todo } = await setup();
    const first = await put(app, a.cookie, todo.id, "list", "one");
    await new Promise((r) => setTimeout(r, 5));
    const second = await put(app, a.cookie, todo.id, "list", "two");
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.body).toBe("two");
    expect(second.body.updatedAt > first.body.updatedAt).toBe(true);
    expect((await request(app).get("/api/annotations?view=list").set("Cookie", a.cookie)).body).toHaveLength(1);
  });

  it("rejects bad bodies and views", async () => {
    const { app, a, todo } = await setup();
    for (const body of ["x".repeat(501), "   ", "", 5, undefined]) {
      expect((await put(app, a.cookie, todo.id, "list", body)).status).toBe(400);
    }
    expect((await put(app, a.cookie, todo.id, "nope", "ok")).status).toBe(400);
    expect((await request(app).get("/api/annotations?view=nope").set("Cookie", a.cookie)).status).toBe(400);
    expect((await request(app).get("/api/annotations").set("Cookie", a.cookie)).status).toBe(400);
    expect((await put(app, a.cookie, todo.id, "list", "x".repeat(500))).status).toBe(200);
  });

  it("removes annotations when the todo is deleted", async () => {
    const { app, a, todo } = await setup();
    await put(app, a.cookie, todo.id, "list", "gone soon");
    await request(app).delete(`/api/todos/${todo.id}`).set("Cookie", a.cookie);
    expect((await request(app).get("/api/annotations?view=list").set("Cookie", a.cookie)).body).toEqual([]);
  });
});

describe("api keys", () => {
  it("returns the key once, lists without secrets, and revokes", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const a = await signup(app, "keya@example.com");
    const created = await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name: " laptop " });
    expect(created.status).toBe(201);
    expect(created.body.key).toMatch(/^tdk_[A-Za-z0-9_-]{43}$/);
    expect(created.body.name).toBe("laptop");
    expect(created.body.prefix).toBe(created.body.key.slice(0, 8));

    const list = await request(app).get("/api/keys").set("Cookie", a.cookie);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].lastUsedAt).toBeNull();
    expect(JSON.stringify(list.body)).not.toContain(created.body.key);
    expect(list.body[0]).not.toHaveProperty("key");
    expect(list.body[0]).not.toHaveProperty("tokenHash");

    expect((await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", a.cookie)).status).toBe(204);
    expect((await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", a.cookie)).status).toBe(404);
    expect((await request(app).get("/api/keys").set("Cookie", a.cookie)).body).toEqual([]);
  });

  it("rejects bad names and unauthenticated or key-authenticated callers", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "keyb@example.com");
    for (const name of ["", "   ", "x".repeat(61), 5]) {
      expect((await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name })).status).toBe(400);
    }
    expect((await request(app).get("/api/keys")).status).toBe(401);
    const created = await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name: "k" });
    const viaBearer = await request(app).get("/api/keys").set("Authorization", `Bearer ${created.body.key}`);
    expect(viaBearer.status).toBe(401);
  });

  it("does not let another user list or revoke a key", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "keyc@example.com");
    const b = await signup(app, "keyd@example.com", otherPassword);
    const created = await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name: "k" });
    expect((await request(app).get("/api/keys").set("Cookie", b.cookie)).body).toEqual([]);
    expect((await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", b.cookie)).status).toBe(404);
    expect((await request(app).get("/api/keys").set("Cookie", a.cookie)).body).toHaveLength(1);
  });

  it("resolves a key to its user until it is revoked", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const a = await signup(app, "keye@example.com");
    const created = await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name: "k" });
    const hash = hashToken(created.body.key);
    expect((await store.findApiKeyUser(hash))?.email).toBe("keye@example.com");
    expect((await request(app).get("/api/keys").set("Cookie", a.cookie)).body[0].lastUsedAt).not.toBeNull();
    await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", a.cookie);
    expect(await store.findApiKeyUser(hash)).toBeNull();
  });

  it("only adds notes to the user's own todos and stamps manual annotations as user", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const a = await signup(app, "keyf@example.com");
    const b = await signup(app, "keyg@example.com", otherPassword);
    const todo = (await request(app).post("/api/todos").set("Cookie", a.cookie).send({ title: "t" })).body as Todo;
    const aId = (await request(app).get("/api/auth/me").set("Cookie", a.cookie)).body.id as string;
    const bId = (await request(app).get("/api/auth/me").set("Cookie", b.cookie)).body.id as string;
    expect(await store.addTodoNote(bId, todo.id, "hi", "claude")).toBeNull();
    expect(await store.addTodoNote(aId, todo.id, "hi", "claude")).toMatchObject({ body: "hi", source: "claude" });
    const put = await request(app).put(`/api/annotations/${todo.id}/list`).set("Cookie", a.cookie).send({ body: "mine" });
    expect(put.body.source).toBe("user");
  });
});
