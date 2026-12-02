import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { Activity, Annotation, Comment, SavedFilter, Stage, Subtask, Todo, TodoNote } from "@scaffold/shared";
import { createApp } from "./app";
import { NOTE_TOO_LONG, type Store, type TodoFilter } from "./store";

type Row = Omit<Todo, "stage"> & { userId: string; stageId: string };
type StagedTodo = Omit<Todo, "status"> & { stageId: string; stage: { id: string; name: string; color: string; category: string } };

const STAGES: (Stage & { userId: string })[] = [
  { id: "s-todo", name: "To do", color: "#888", position: 0, category: "not_started", allowedNext: null, userId: "user-a" },
  { id: "s-doing", name: "Doing", color: "#06c", position: 1, category: "in_progress", allowedNext: ["s-done"], userId: "user-a" },
  { id: "s-done", name: "Done", color: "#0a0", position: 2, category: "done", allowedNext: null, userId: "user-a" },
  { id: "s-done-2", name: "Done", color: "#0a0", position: 3, category: "done", allowedNext: null, userId: "user-b" },
  { id: "s-b-todo", name: "To do", color: "#888", position: 0, category: "not_started", allowedNext: null, userId: "user-b" },
  { id: "s-b-done", name: "Done", color: "#0a0", position: 1, category: "done", allowedNext: null, userId: "user-b" },
  { id: "s-b-review", name: "Review", color: "#c60", position: 2, category: "in_progress", allowedNext: null, userId: "user-b" },
  { id: "s-b-review-2", name: "review", color: "#c60", position: 3, category: "in_progress", allowedNext: null, userId: "user-b" },
];

/** Just the store methods the MCP server touches, with per-user ownership like the real store. */
function fakeStore() {
  const keys = new Map<string, { userId: string; revoked: boolean }>();
  const rows: Row[] = [];
  const notes: (TodoNote & { todoId: string; userId: string })[] = [];
  const comments: (Comment & { todoId: string })[] = [];
  const events: (Activity & { todoId: string })[] = [];
  const annotations: (Annotation & { userId: string })[] = [];
  const record = (todoId: string, kind: Activity["kind"], opts?: { source?: Activity["source"] }) => {
    events.push({ id: randomUUID(), todoId, kind, source: opts?.source ?? "user", createdAt: new Date().toISOString(), data: {} });
  };
  const subtasks: (Subtask & { todoId: string })[] = [];
  const savedFilters: (SavedFilter & { userId: string })[] = [
    { id: "f-1", userId: "user-a", name: "Urgent first", tags: [], q: "", priority: ["urgent", "high"], stageCategory: [], sortBy: "title", sortDir: "desc" },
    { id: "f-2", userId: "user-b", name: "Theirs", tags: [], q: "", priority: [], stageCategory: [], sortBy: "createdAt", sortDir: "desc" },
  ];
  const PRIORITY_ORDER = ["urgent", "high", "medium", "low", "none"];
  const own = (userId: string, id: string) => rows.find((r) => r.id === id && r.userId === userId);
  const stagesOf = (userId: string) => STAGES.filter((s) => s.userId === userId);
  const strip = ({ userId, ...todo }: Row): StagedTodo => {
    const { id, name, color, category } = stagesOf(userId).find((s) => s.id === todo.stageId)!;
    return { ...todo, stage: { id, name, color, category } } as StagedTodo;
  };
  const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
  const store = {
    async findApiKeyUser(hash: string) {
      const k = keys.get(hash);
      return k && !k.revoked ? { id: k.userId, email: `${k.userId}@example.com`, displayName: null, timezone: null } : null;
    },
    async listTodos(userId: string, opts: TodoFilter = {}) {
      const dir = opts.sortDir === "desc" ? -1 : 1;
      const key = (r: Row) => (opts.sortBy === "title" ? r.title : PRIORITY_ORDER.indexOf(r.priority ?? "none"));
      return rows
        .filter(
          (r) =>
            r.userId === userId &&
            (!opts.listId || r.listId === opts.listId) &&
            (!opts.q || r.title.includes(opts.q)) &&
            (!opts.priority?.length || opts.priority.includes(r.priority ?? "none")),
        )
        .sort((x, y) => (opts.sortBy === "priority" || opts.sortBy === "title" ? (key(x) > key(y) ? dir : key(x) < key(y) ? -dir : 0) : 0))
        .map((r) => ({ ...strip(r), subtasks: subtasks.filter((st) => st.todoId === r.id) }));
    },
    async listSavedFilters(userId: string) {
      return savedFilters.filter((f) => f.userId === userId).map(({ userId: _userId, ...f }) => f);
    },
    async findSavedFilterByName(userId: string, name: string) {
      const found = savedFilters.find((f) => f.userId === userId && f.name.toLowerCase() === name.toLowerCase());
      return found ? { ...found, userId: undefined } : null;
    },
    async addSubtask(userId: string, todoId: string, title: string) {
      if (!own(userId, todoId)) return "not_found" as const;
      const created = { id: randomUUID(), todoId, title, done: false, position: subtasks.filter((st) => st.todoId === todoId).length };
      subtasks.push(created);
      return created;
    },
    async updateSubtask(userId: string, todoId: string, subtaskId: string, patch: Partial<Subtask>, opts?: { source?: Activity["source"] }) {
      const found = own(userId, todoId) && subtasks.find((st) => st.id === subtaskId && st.todoId === todoId);
      if (found && patch.done) record(todoId, "subtask_ticked", opts);
      return found ? Object.assign(found, patch) : null;
    },
    async deleteSubtask(userId: string, todoId: string, subtaskId: string) {
      const at = own(userId, todoId) ? subtasks.findIndex((st) => st.id === subtaskId && st.todoId === todoId) : -1;
      if (at < 0) return false;
      subtasks.splice(at, 1);
      return true;
    },
    async listStages(userId: string) {
      return stagesOf(userId).map(({ userId: _userId, ...stage }) => stage);
    },
    async resolveStage(userId: string, nameOrId: string) {
      const mine = stagesOf(userId);
      const byId = mine.find((s) => s.id === nameOrId);
      if (byId) return byId;
      const byName = mine.filter((s) => s.name.toLowerCase() === nameOrId.toLowerCase());
      return byName.length > 1 ? ("ambiguous" as const) : (byName[0] ?? null);
    },
    async createTodo(userId: string, title: string, dueDate?: string | null, listId?: string | null, note?: string | null, tags: string[] = [], stageId: string = stagesOf(userId)[0].id, startDate?: string | null, effortHours?: number | null, priority?: string, opts?: { source?: Activity["source"] }) {
      const row = {
        id: randomUUID(),
        userId,
        title,
        stageId,
        dueDate: dueDate ?? null,
        startDate: startDate ?? null,
        effortHours: effortHours ?? null,
        priority: priority ?? "none",
        listId: listId ?? null,
        note: note ?? null,
        tags,
      } as unknown as Row;
      rows.push(row);
      record(row.id, "created", opts);
      return strip(row);
    },
    async updateTodo(userId: string, id: string, patch: Partial<Row>, opts?: { source?: Activity["source"] }) {
      const row = own(userId, id);
      if (!row) return null;
      if (patch.stageId !== undefined && patch.stageId !== row.stageId) {
        const mine = stagesOf(userId);
        const from = mine.find((s) => s.id === row.stageId)!;
        const to = mine.find((s) => s.id === patch.stageId)!;
        if (from.allowedNext && !from.allowedNext.includes(to.id)) {
          const names = from.allowedNext.map((n) => mine.find((s) => s.id === n)!.name);
          return { refused: `Moving from "${from.name}" to "${to.name}" is not allowed. Allowed moves from "${from.name}": ${names.join(", ") || "none"}.` };
        }
      }
      const start = patch.startDate !== undefined ? patch.startDate : row.startDate;
      const due = patch.dueDate !== undefined ? patch.dueDate : row.dueDate;
      if (start && due && start > due) return "start_after_due" as const;
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) (row as Record<string, unknown>)[k] = v;
      if (patch.stageId !== undefined) record(id, "stage_moved", opts);
      return strip(row);
    },
    async addTodoNote(userId: string, todoId: string, body: string, source: TodoNote["source"]) {
      if (!own(userId, todoId)) return null;
      const row = own(userId, todoId)!;
      const next = row.note ? `${row.note}\n\n${body}` : body;
      if (next.length > 2000) throw new Error(NOTE_TOO_LONG);
      row.note = next;
      const note = { id: randomUUID(), body, source, createdAt: new Date().toISOString(), todoId, userId };
      notes.push(note);
      return { id: note.id, body, source, createdAt: note.createdAt };
    },
    async addComment(userId: string, todoId: string, body: string, source: Comment["source"] = "user") {
      if (!own(userId, todoId)) return null;
      const comment = { id: randomUUID(), body, source, createdAt: new Date().toISOString(), editedAt: null, todoId };
      comments.push(comment);
      return { id: comment.id, body, source, createdAt: comment.createdAt, editedAt: null };
    },
    async getTodoDetail(userId: string, todoId: string) {
      const row = own(userId, todoId);
      return row ? { ...strip(row), subtasks: subtasks.filter((st) => st.todoId === todoId), annotationCount: 0, access: "owner" as const } : null;
    },
    async listThread(userId: string, todoId: string) {
      if (!own(userId, todoId)) return null;
      return [
        ...comments.filter((c) => c.todoId === todoId).map((c) => ({ type: "comment" as const, ...c })),
        ...events.filter((e) => e.todoId === todoId).map((e) => ({ type: "activity" as const, ...e })),
      ];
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
  return { store: store as unknown as Store, addKey, revoke, notes, annotations, events };
}

const NOT_FOUND_TEXT = JSON.stringify({ status: 404, error: "not found" });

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
    const names = (list.body.result.tools as { name: string }[]).map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "add_comment", "add_note", "add_subtask", "annotate", "create_todo", "delete_annotation", "delete_subtask", "get_progress", "get_todo", "list_annotations", "list_saved_filters", "list_stages", "list_todos", "move_todo", "update_annotation", "update_subtask", "update_todo",
      ]),
    );
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((n) => /signin|signup|login|password|profile|api_key|apikey|share/.test(n))).toEqual([]);
    expect(JSON.stringify(list.body.result.tools)).not.toMatch(/status/);
    expect((await post(rpc("resources/list"))).body.error.code).toBe(-32601);
    expect((await post(rpc("tools/call", { name: "nope", arguments: {} }))).body.error).toBeDefined();
  });

  it("runs each tool end to end", async () => {
    const { a, call, notes, annotations } = setup();
    const created = await call(a, "create_todo", { title: "Write report", dueDate: "2026-12-10", startDate: "2026-12-01", effortHours: 4 });
    expect(created.isError).toBe(false);
    const todo = JSON.parse(created.text) as StagedTodo;
    expect(todo).toMatchObject({ title: "Write report", stageId: "s-todo", stage: { name: "To do" }, effortHours: 4 });
    expect(todo).not.toHaveProperty("status");

    expect(JSON.parse((await call(a, "list_todos", { q: "report" })).text)).toHaveLength(1);
    expect(JSON.parse((await call(a, "list_todos", { stage: "done" })).text)).toHaveLength(0);
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).id).toBe(todo.id);

    const updated = JSON.parse((await call(a, "update_todo", { id: todo.id, stage: "doing", effortHours: null, title: "Write the report" })).text) as StagedTodo;
    expect(updated).toMatchObject({ stageId: "s-doing", effortHours: null, title: "Write the report" });

    const added = await call(a, "add_note", { todoId: todo.id, body: "Draft is ready" });
    expect(JSON.parse(added.text)).toMatchObject({ body: "Draft is ready", source: "claude" });
    expect(notes).toHaveLength(1);
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).note).toBe("Draft is ready");

    await call(a, "annotate", { todoId: todo.id, view: "board", body: "first" });
    const second = await call(a, "annotate", { todoId: todo.id, view: "board", body: "second" });
    expect(JSON.parse(second.text)).toMatchObject({ body: "second", source: "claude" });
    expect(annotations).toHaveLength(1);
  });

  it("reports validation failures as isError, not as 500", async () => {
    const { a, call } = setup();
    const todo = JSON.parse((await call(a, "create_todo", { title: "t", dueDate: "2026-12-10" })).text) as StagedTodo;
    const bad = await call(a, "update_todo", { id: todo.id, startDate: "2026-12-20" });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/before start/);
    expect((await call(a, "create_todo", { title: "" })).isError).toBe(true);
    expect((await call(a, "create_todo", { title: "x", startDate: "2026-12-20", dueDate: "2026-12-10" })).isError).toBe(true);
    expect((await call(a, "annotate", { todoId: todo.id, view: "bogus", body: "x" })).isError).toBe(true);
    expect((await call(a, "add_note", { todoId: todo.id, body: "  " })).isError).toBe(true);
    const cleared = JSON.parse((await call(a, "update_todo", { id: todo.id, dueDate: null })).text) as StagedTodo;
    expect(cleared.dueDate).toBeNull();
  });

  it("appends notes with a blank line and refuses an over-limit append untouched", async () => {
    const { a, call } = setup();
    const todo = JSON.parse((await call(a, "create_todo", { title: "t", note: "first" })).text) as StagedTodo;
    await call(a, "add_note", { todoId: todo.id, body: "second" });
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).note).toBe("first\n\nsecond");
    const refused = await call(a, "add_note", { todoId: todo.id, body: "x".repeat(2000) });
    expect(refused).toMatchObject({ isError: true, text: JSON.stringify({ status: 400, field: "body", error: NOTE_TOO_LONG }) });
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).note).toBe("first\n\nsecond");
  });

  it("replaces or clears the description through update_todo", async () => {
    const { a, call } = setup();
    const todo = JSON.parse((await call(a, "create_todo", { title: "t", note: "a long finding" })).text) as StagedTodo;
    await call(a, "update_todo", { id: todo.id, note: "short" });
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).note).toBe("short");
    expect((await call(a, "update_todo", { id: todo.id, note: "x".repeat(2001) })).isError).toBe(true);
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).note).toBe("short");
    await call(a, "update_todo", { id: todo.id, note: "  " });
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).note).toBeNull();
  });

  it("adds comments as claude and returns comments and activity from get_todo", async () => {
    const { a, b, call, events } = setup();
    const todo = JSON.parse((await call(a, "create_todo", { title: "t" })).text) as StagedTodo;
    const comment = JSON.parse((await call(a, "add_comment", { todoId: todo.id, body: "  looks good " })).text) as Comment;
    expect(comment).toMatchObject({ body: "looks good", source: "claude" });
    await call(a, "move_todo", { id: todo.id, stage: "doing" });
    const sub = JSON.parse((await call(a, "add_subtask", { todoId: todo.id, title: "step" })).text) as Subtask;
    await call(a, "update_subtask", { todoId: todo.id, subtaskId: sub.id, done: true });
    await call(a, "update_todo", { id: todo.id, stage: "done" });
    const detail = JSON.parse((await call(a, "get_todo", { id: todo.id })).text);
    expect(detail.comments).toEqual([expect.objectContaining({ id: comment.id, source: "claude" })]);
    expect(detail.activity.map((e: Activity) => e.kind)).toEqual(["created", "stage_moved", "subtask_ticked", "stage_moved"]);
    expect(detail.activity.every((e: Activity) => e.source === "claude")).toBe(true);
    expect(events).toHaveLength(4);
    expect((await call(a, "add_comment", { todoId: todo.id, body: "" })).isError).toBe(true);
    expect((await call(a, "add_comment", { todoId: todo.id, body: "x".repeat(2001) })).isError).toBe(true);
    expect((await call(b, "add_comment", { todoId: todo.id, body: "hi" })).text).toBe(NOT_FOUND_TEXT);
    expect((await call(b, "get_todo", { id: todo.id })).text).toBe(NOT_FOUND_TEXT);
  });

  it("lists stages with the allowed moves resolved to names", async () => {
    const { a, call } = setup();
    const stages = JSON.parse((await call(a, "list_stages", {})).text) as { id: string; allowedNext: { id: string; name: string }[] | null }[];
    expect(stages.map((s) => s.id)).toEqual(["s-todo", "s-doing", "s-done"]);
    expect(stages[0].allowedNext).toBeNull();
    expect(stages[1].allowedNext).toEqual([{ id: "s-done", name: "Done" }]);
  });

  it("moves a todo by stage name or id and filters list_todos by stage", async () => {
    const { a, call } = setup();
    const todo = JSON.parse((await call(a, "create_todo", { title: "t", stage: "To do" })).text) as StagedTodo;
    const byName = JSON.parse((await call(a, "move_todo", { id: todo.id, stage: "DOING" })).text) as StagedTodo;
    expect(byName).toMatchObject({ stageId: "s-doing", stage: { name: "Doing", category: "in_progress" } });
    expect(JSON.parse((await call(a, "list_todos", { stage: "Doing" })).text)).toHaveLength(1);
    expect(JSON.parse((await call(a, "list_todos", { stage: "s-todo" })).text)).toHaveLength(0);
    const byId = JSON.parse((await call(a, "move_todo", { id: todo.id, stage: "s-done" })).text) as StagedTodo;
    expect(byId.stageId).toBe("s-done");
  });

  it("returns the board's text for a refused move and errors on unknown or ambiguous stages", async () => {
    const { a, b, call } = setup();
    const todo = JSON.parse((await call(a, "create_todo", { title: "t", stage: "doing" })).text) as StagedTodo;
    expect(await call(a, "move_todo", { id: todo.id, stage: "To do" })).toEqual({
      isError: true,
      text: JSON.stringify({ status: 409, field: "stage", error: 'Moving from "Doing" to "To do" is not allowed. Allowed moves from "Doing": Done.' }),
    });
    expect(await call(a, "update_todo", { id: todo.id, stage: "To do" })).toMatchObject({ isError: true });
    expect((await call(a, "move_todo", { id: todo.id, stage: "nowhere" })).isError).toBe(true);
    expect((await call(a, "list_todos", { stage: "nowhere" })).isError).toBe(true);
    expect((await call(a, "create_todo", { title: "x", stage: "nowhere" })).isError).toBe(true);
    const mine = JSON.parse((await call(b, "create_todo", { title: "b" })).text) as StagedTodo;
    const ambiguous = await call(b, "move_todo", { id: mine.id, stage: "review" });
    expect(ambiguous.isError).toBe(true);
    expect(ambiguous.text).toMatch(/ambiguous/);
    expect((await call(a, "move_todo", { id: todo.id, stage: "s-b-done" })).isError).toBe(true);
  });

  it("treats another person's todo as not found everywhere", async () => {
    const { a, b, call } = setup();
    const todo = JSON.parse((await call(b, "create_todo", { title: "B's secret" })).text) as StagedTodo;
    for (const [name, args] of [
      ["get_todo", { id: todo.id }],
      ["update_todo", { id: todo.id, stage: "done" }],
      ["move_todo", { id: todo.id, stage: "done" }],
      ["add_note", { todoId: todo.id, body: "hi" }],
      ["annotate", { todoId: todo.id, view: "list", body: "hi" }],
      ["add_subtask", { todoId: todo.id, title: "x" }],
      ["update_subtask", { todoId: todo.id, subtaskId: "any", done: true }],
      ["delete_subtask", { todoId: todo.id, subtaskId: "any" }],
    ] as const) {
      expect(await call(a, name, args)).toEqual({ isError: true, text: NOT_FOUND_TEXT });
    }
    expect(JSON.parse((await call(a, "list_todos", {})).text)).toEqual([]);
    expect(JSON.parse((await call(b, "list_todos", {})).text)).toHaveLength(1);
  });

  it("sets and filters by priority and sorts list_todos", async () => {
    const { a, call } = setup();
    const low = JSON.parse((await call(a, "create_todo", { title: "b low", priority: "low" })).text) as StagedTodo;
    const urgent = JSON.parse((await call(a, "create_todo", { title: "a urgent", priority: "urgent" })).text) as StagedTodo;
    await call(a, "create_todo", { title: "c plain" });
    expect(urgent).toMatchObject({ priority: "urgent" });
    expect(JSON.parse((await call(a, "update_todo", { id: low.id, priority: "high" })).text)).toMatchObject({ priority: "high" });
    expect((await call(a, "update_todo", { id: low.id })).text).toMatch(/priority/);
    expect((await call(a, "update_todo", { id: low.id, priority: "bogus" })).isError).toBe(true);
    expect((await call(a, "create_todo", { title: "x", priority: "bogus" })).isError).toBe(true);

    const titles = async (args: object) => (JSON.parse((await call(a, "list_todos", args)).text) as StagedTodo[]).map((t) => t.title);
    expect(await titles({ priority: "urgent" })).toEqual(["a urgent"]);
    expect(await titles({ priority: ["urgent", "high"], sortBy: "priority" })).toEqual(["a urgent", "b low"]);
    expect(await titles({ sortBy: "title", sortDir: "desc" })).toEqual(["c plain", "b low", "a urgent"]);
    for (const bad of [{ priority: "bogus" }, { priority: ["urgent", 3] }, { sortBy: "nope" }, { sortDir: "up" }]) {
      expect((await call(a, "list_todos", bad)).isError).toBe(true);
    }
  });

  it("applies a saved filter, lets explicit arguments override it, and errors on unknown names", async () => {
    const { a, call } = setup();
    await call(a, "create_todo", { title: "a urgent", priority: "urgent" });
    await call(a, "create_todo", { title: "b high", priority: "high" });
    await call(a, "create_todo", { title: "c low", priority: "low" });
    const titles = async (args: object) => (JSON.parse((await call(a, "list_todos", args)).text) as StagedTodo[]).map((t) => t.title);
    expect(await titles({ savedFilter: "URGENT FIRST" })).toEqual(["b high", "a urgent"]);
    expect(await titles({ savedFilter: "urgent first", sortDir: "asc" })).toEqual(["a urgent", "b high"]);
    expect(await titles({ savedFilter: "urgent first", priority: "low", sortBy: "title" })).toEqual(["c low"]);
    expect((await call(a, "list_todos", { savedFilter: "nope" })).isError).toBe(true);
    expect((await call(a, "list_todos", { savedFilter: "Theirs" })).isError).toBe(true);
    expect((await call(a, "list_todos", { savedFilter: 5 })).isError).toBe(true);
    const mine = JSON.parse((await call(a, "list_saved_filters", {})).text) as SavedFilter[];
    expect(mine.map((f) => f.name)).toEqual(["Urgent first"]);
  });

  it("adds, updates and deletes subtasks and returns them from get_todo", async () => {
    const { a, b, call } = setup();
    const todo = JSON.parse((await call(a, "create_todo", { title: "t" })).text) as StagedTodo;
    const sub = JSON.parse((await call(a, "add_subtask", { todoId: todo.id, title: "step" })).text) as Subtask;
    expect(sub).toMatchObject({ title: "step", done: false });
    expect(JSON.parse((await call(a, "update_subtask", { todoId: todo.id, subtaskId: sub.id, done: true, position: 0 })).text)).toMatchObject({ done: true });
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).subtasks).toHaveLength(1);

    expect((await call(a, "add_subtask", { todoId: todo.id, title: " " })).isError).toBe(true);
    expect((await call(a, "update_subtask", { todoId: todo.id, subtaskId: sub.id })).isError).toBe(true);
    expect((await call(a, "update_subtask", { todoId: todo.id, subtaskId: sub.id, position: -1 })).isError).toBe(true);
    expect((await call(a, "update_subtask", { todoId: todo.id, subtaskId: "missing", done: true })).text).toBe(NOT_FOUND_TEXT);
    expect((await call(b, "update_subtask", { todoId: todo.id, subtaskId: sub.id, done: true })).text).toBe(NOT_FOUND_TEXT);
    expect((await call(b, "delete_subtask", { todoId: todo.id, subtaskId: sub.id })).text).toBe(NOT_FOUND_TEXT);

    expect((await call(a, "delete_subtask", { todoId: todo.id, subtaskId: sub.id })).isError).toBe(false);
    expect(JSON.parse((await call(a, "get_todo", { id: todo.id })).text).subtasks).toEqual([]);
    expect((await call(a, "delete_subtask", { todoId: todo.id, subtaskId: sub.id })).text).toBe(NOT_FOUND_TEXT);
  });
});
