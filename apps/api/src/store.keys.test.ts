import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { db, getPool, users } from "@scaffold/db";
import { createDbStore } from "./store";

// Needs DATABASE_URL and a database where the schema has been pushed (`npm run push -w @scaffold/db`).
const schemaReady = await (async () => {
  if (!process.env.DATABASE_URL) return false;
  try {
    const { rows } = await getPool().query(
      `select count(*)::int as n from information_schema.tables where table_name in ('api_keys', 'todo_notes')`,
    );
    return rows[0].n === 2;
  } catch {
    return false;
  }
})();

describe.skipIf(!schemaReady)("api keys and todo notes against the database", () => {
  const store = createDbStore();
  const userIds: string[] = [];
  const newUser = async () => {
    const user = await store.createUser(`keys-${randomUUID()}@example.test`, "test-hash");
    if (!user) throw new Error("user not created");
    userIds.push(user.id);
    return user.id;
  };

  afterAll(async () => {
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds));
    await getPool().end();
  });

  it("creates, lists, resolves and revokes a key", async () => {
    const a = await newUser();
    const b = await newUser();
    const hash = randomUUID();
    const key = await store.createApiKey(a, "laptop", hash, "tdk_abcd");
    expect(key).toMatchObject({ name: "laptop", prefix: "tdk_abcd", lastUsedAt: null });
    expect(await store.listApiKeys(a)).toHaveLength(1);
    expect(await store.listApiKeys(b)).toEqual([]);
    expect((await store.findApiKeyUser(hash))?.id).toBe(a);
    expect((await store.listApiKeys(a))[0].lastUsedAt).not.toBeNull();
    expect(await store.revokeApiKey(b, key.id)).toBe(false);
    expect(await store.revokeApiKey(a, key.id)).toBe(true);
    expect(await store.revokeApiKey(a, key.id)).toBe(false);
    expect(await store.findApiKeyUser(hash)).toBeNull();
    expect(await store.listApiKeys(a)).toEqual([]);
  });

  it("appends notes to the description of own todos only", async () => {
    const a = await newUser();
    const b = await newUser();
    const todo = await store.createTodo(a, "t");
    if (!todo) throw new Error("todo not created");
    expect(await store.addTodoNote(b, todo.id, "no", "claude")).toBeNull();
    const note = await store.addTodoNote(a, todo.id, "yes", "claude");
    expect(note).toMatchObject({ body: "yes", source: "claude" });
    expect((await store.listTodos(a))[0]).toMatchObject({ note: "yes", notes: [] });
    const renamed = await store.updateTodo(a, todo.id, { title: "renamed" });
    expect(renamed).toMatchObject({ title: "renamed", note: "yes", notes: [] });
  });

  it("stores the annotation source", async () => {
    const a = await newUser();
    const todo = await store.createTodo(a, "t");
    if (!todo) throw new Error("todo not created");
    expect((await store.upsertAnnotation(a, todo.id, "list", "x"))?.source).toBe("user");
    expect((await store.upsertAnnotation(a, todo.id, "board", "y", "claude"))?.source).toBe("claude");
  });
});
