import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { Annotation, Todo, TodoNote } from "@scaffold/shared";
import { createApp } from "./app";
import type { Store } from "./store";

type Row = Todo & { userId: string };

/** Just the store methods the MCP server touches, with per-user ownership like the real store. */
function fakeStore() {
  const keys = new Map<string, { userId: string; revoked: boolean }>();
  const rows: Row[] = [];
  const notes: (TodoNote & { todoId: string; userId: string })[] = [];
  const annotations: (Annotation & { userId: string })[] = [];
  const own = (userId: string, id: string) => rows.find((r) => r.id === id && r.userId === userId);
  const strip = ({ userId: _userId, ...todo }: Row): Todo => todo;
  const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
  const store = {
    async findApiKeyUser(hash: string) {
      const k = keys.get(hash);
      return k && !k.revoked ? { id: k.userId, email: `${k.userId}@example.com`, displayName: null } : null;
    },
    async listTodos(userId: string, opts: { listId?: string; tags?: string[]; q?: string } = {}) {
      return rows
        .filter((r) => r.userId === userId && (!opts.listId || r.listId === opts.listId) && (!opts.q || r.title.includes(opts.q)))
        .map(strip);
    },
    async createTodo(userId: string, title: string, dueDate?: string | null, listId?: string | null, note?: string | null, tags: string[] = [], status: Todo["status"] = "todo", startDate?: string | null, effortHours?: number | null) {
      const row = {
        id: randomUUID(),
        userId,
        title,
        status,
        done: status === "done",
        dueDate: dueDate ?? null,
        startDate: startDate ?? null,
        effortHours: effortHours ?? null,
        listId: listId ?? null,
        note: note ?? null,
        tags,
      } as unknown as Row;
      rows.push(row);
      return strip(row);
    },
    async updateTodo(userId: string, id: string, patch: Partial<Todo>) {
      const row = own(userId, id);
      if (!row) return null;
      const start = patch.startDate !== undefined ? patch.startDate : row.startDate;
      const due = patch.dueDate !== undefined ? patch.dueDate : row.dueDate;
      if (start && due && start > due) return "start_after_due" as const;
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) (row as Record<string, unknown>)[k] = v;
      return strip(row);
    },
    async addTodoNote(userId: string, todoId: string, body: string, source: TodoNote["source"]) {
      if (!own(userId, todoId)) return null;
      const note = { id: randomUUID(), body, source, createdAt: new Date().toISOString(), todoId, userId };
      notes.push(note);
      return { id: note.id, body, source, createdAt: note.createdAt };
    },
    async upsertAnnotation(userId: string, todoId: string, view: Annotation["view"], body: string, source: Annotation["source"] = "user") {
      if (!own(userId, todoId)) return null;
      const existing = annotations.find((a) => a.userId === userId && a.todoId === todoId && a.view === view);
      if (existing) return Object.assign(existing, { body, source });
      const now = new Date().toISOString();
      const created = { id: randomUUID(), todoId, view, body, source, createdAt: now, updatedAt: now, userId };
      annotations.push(created);
      return created;
    },
  };
  const addKey = (userId: string) => {
    const token = `tdk_${randomUUID().replaceAll("-", "")}`;
    keys.set(hashOf(token), { userId, revoked: false });
    return token;
  };
  const revoke = (token: string) => {
    const key = keys.get(hashOf(token));
    if (key) key.revoked = true;
  };
  return { store: store as unknown as Store, addKey, revoke, notes, annotations };
}

const rpc = (method: string, params?: unknown, id: number | undefined = 1) => ({ jsonrpc: "2.0", id, method, params });

function setup() {
  const fake = fakeStore();
  const app = createApp(fake.store);
  const a = fake.addKey("user-a");
  const b = fake.addKey("user-b");
  const call = async (token: string, name: string, args: unknown) => {
    const res = await request(app).post("/mcp").set("Authorization", `Bearer ${token}`).send(rpc("tools/call", { name, arguments: args }));
    expect(res.status).toBe(200);
    const result = res.body.result as { content: { text: string }[]; isError?: boolean };
    return { isError: result.isError === true, text: result.content[0].text };
  };
  return { ...fake, app, a, b, call };
}

describe("MCP server", () => {
  it("rejects a missing, wrong or revoked key before parsing the body", async () => {
    const { app, a, revoke } = setup();
    const none = await request(app).post("/mcp").set("Content-Type", "application/json").send("{not json");
    expect(none.status).toBe(401);
    expect(none.body).toEqual({ error: "Invalid API key" });
    expect(none.headers["www-authenticate"]).toMatch(/^Bearer/);
    const wrong = await request(app).post("/mcp").set("Authorization", "Bearer tdk_wrong").send(rpc("ping"));
    expect(wrong.status).toBe(401);
    revoke(a);
    const revoked = await request(app).post("/mcp").set("Authorization", `Bearer ${a}`).send(rpc("ping"));
    expect(revoked.status).toBe(401);
  });

  it("answers 405 to GET and DELETE", async () => {
    const { app, a } = setup();
    expect((await request(app).get("/mcp").set("Authorization", `Bearer ${a}`)).status).toBe(405);
    expect((await request(app).delete("/mcp").set("Authorization", `Bearer ${a}`)).status).toBe(405);
  });

  it("handles initialize, notifications, ping, tools/list and unknown methods", async () => {
    const { app, a } = setup();
    const post = (body: unknown) => request(app).post("/mcp").set("Authorization", `Bearer ${a}`).send(body as object);
    const init = await post(rpc("initialize", { protocolVersion: "2024-11-05" }));
    expect(init.status).toBe(200);
    expect(init.headers["content-type"]).toMatch(/application\/json/);
    expect(init.body.result).toMatchObject({ protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: expect.any(String) } });
    const note = await post(rpc("notifications/initialized", undefined, undefined));
    expect(note.status).toBe(202);
    expect(note.text).toBe("");
    expect((await post(rpc("ping"))).body.result).toEqual({});
    const list = await post(rpc("tools/list"));
    expect((list.body.result.tools as { name: string }[]).map((t) => t.name).sort()).toEqual(
      ["add_note", "annotate", "create_todo", "get_todo", "list_todos", "update_todo"],
    );
    expect((await post(rpc("resources/list"))).body.error.code).toBe(-32601);
    expect((await post(rpc("tools/call", { name: "nope", arguments: {} }))).body.error).toBeDefined();
  });

  it("runs each tool end to end", async () => {
    const { a, call, notes, annotations } = setup();
    const created = await call(a, "create_todo", { title: "Write report", dueDate: "2026-12-10", startDate: "2026-12-01", effortHours: 4 });
    expect(created.isError).toBe(false);
    const todo = JSON.parse(created.text) as Todo;
    expect(todo).toMatchObject({ title: "Write report", status: "todo", effortHours: 4 });

    expect(JSON.parse((await call(a, "list_todos", { q: "report" })).text)).toHaveLength(1);
    expect(JSON.parse((await call(a, "list_todos", { status: "done" })).text)).toHaveLength(0);
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).id).toBe(todo.id);

    const updated = JSON.parse((await call(a, "update_todo", { id: todo.id, status: "in_progress", effortHours: null, title: "Write the report" })).text) as Todo;
    expect(updated).toMatchObject({ status: "in_progress", effortHours: null, title: "Write the report" });

    const added = await call(a, "add_note", { todoId: todo.id, body: "Draft is ready" });
    expect(JSON.parse(added.text)).toMatchObject({ body: "Draft is ready", source: "claude" });
    expect(notes).toHaveLength(1);

    await call(a, "annotate", { todoId: todo.id, view: "board", body: "first" });
    const second = await call(a, "annotate", { todoId: todo.id, view: "board", body: "second" });
    expect(JSON.parse(second.text)).toMatchObject({ body: "second", source: "claude" });
    expect(annotations).toHaveLength(1);
  });

  it("reports validation failures as isError, not as 500", async () => {
    const { a, call } = setup();
    const todo = JSON.parse((await call(a, "create_todo", { title: "t", dueDate: "2026-12-10" })).text) as Todo;
    const bad = await call(a, "update_todo", { id: todo.id, startDate: "2026-12-20" });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/before start/);
    expect((await call(a, "create_todo", { title: "" })).isError).toBe(true);
    expect((await call(a, "create_todo", { title: "x", startDate: "2026-12-20", dueDate: "2026-12-10" })).isError).toBe(true);
    expect((await call(a, "annotate", { todoId: todo.id, view: "bogus", body: "x" })).isError).toBe(true);
    expect((await call(a, "add_note", { todoId: todo.id, body: "  " })).isError).toBe(true);
    const cleared = JSON.parse((await call(a, "update_todo", { id: todo.id, dueDate: null })).text) as Todo;
    expect(cleared.dueDate).toBeNull();
  });

  it("treats another person's todo as not found everywhere", async () => {
    const { a, b, call } = setup();
    const todo = JSON.parse((await call(b, "create_todo", { title: "B's secret" })).text) as Todo;
    for (const [name, args] of [
      ["get_todo", { id: todo.id }],
      ["update_todo", { id: todo.id, status: "done" }],
      ["add_note", { todoId: todo.id, body: "hi" }],
      ["annotate", { todoId: todo.id, view: "list", body: "hi" }],
    ] as const) {
      expect(await call(a, name, args)).toEqual({ isError: true, text: "not found" });
    }
    expect(JSON.parse((await call(a, "list_todos", {})).text)).toEqual([]);
    expect(JSON.parse((await call(b, "list_todos", {})).text)).toHaveLength(1);
  });
});
