import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { db, getPool, users } from "@scaffold/db";
import { createDbStore, NOTE_TOO_LONG } from "./store";

// Needs DATABASE_URL and a database where the schema has been pushed (`npm run push -w @scaffold/db`).
const schemaReady = await (async () => {
  if (!process.env.DATABASE_URL) return false;
  try {
    const { rows } = await getPool().query(`select count(*)::int as n from information_schema.tables where table_name = 'todo_events'`);
    return rows[0].n === 1;
  } catch {
    return false;
  }
})();

describe.skipIf(!schemaReady)("comments and activity against the database", () => {
  const store = createDbStore();
  const userIds: string[] = [];
  const newUser = async () => {
    const user = await store.createUser(`comments-${randomUUID()}@example.test`, "test-hash");
    if (!user) throw new Error("user not created");
    userIds.push(user.id);
    return user.id;
  };

  afterAll(async () => {
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds));
    await getPool().end();
  });

  it("writes events in the same transaction, only for real changes", async () => {
    const a = await newUser();
    const todo = await store.createTodo(a, "t", null, null, null, [], undefined, null, null, "high");
    if (!todo) throw new Error("todo not created");
    await store.updateTodo(a, todo.id, { priority: "urgent" });
    await store.updateTodo(a, todo.id, { priority: "urgent", title: "renamed" });
    const stages = await store.listStages(a);
    const done = stages.find((s) => s.category === "done");
    await store.moveTodos(a, done?.id ?? "", [todo.id], { source: "claude" });
    const thread = (await store.listThread(a, todo.id)) ?? [];
    const kinds = thread.flatMap((i) => (i.type === "activity" ? [i.kind] : []));
    expect(kinds.filter((k) => k === "priority_changed")).toHaveLength(1);
    expect(kinds).toEqual(expect.arrayContaining(["created", "stage_moved", "done"]));
    expect(thread.find((i) => i.type === "activity" && i.kind === "done")).toMatchObject({ source: "claude" });
  });

  it("limits comment writes to the owner and edits to the author, and caps the description", async () => {
    const a = await newUser();
    const b = await newUser();
    const todo = await store.createTodo(a, "t", null, null, "base");
    if (!todo) throw new Error("todo not created");
    expect(await store.addComment(b, todo.id, "no")).toBeNull();
    const comment = await store.addComment(a, todo.id, "yes");
    expect(comment).toMatchObject({ body: "yes", source: "user", editedAt: null });
    expect(await store.updateComment(b, todo.id, comment?.id ?? "", "x")).toBeNull();
    expect((await store.updateComment(a, todo.id, comment?.id ?? "", "edited"))?.editedAt).not.toBeNull();
    expect(await store.getTodoDetail(b, todo.id)).toBeNull();
    await store.addTodoNote(a, todo.id, "more", "claude");
    expect((await store.getTodoDetail(a, todo.id))?.note).toBe("base\n\nmore");
    await expect(store.addTodoNote(a, todo.id, "x".repeat(2000), "claude")).rejects.toThrow(NOTE_TOO_LONG);
    expect(await store.deleteComment(a, todo.id, comment?.id ?? "")).toBe(true);
  });
});
