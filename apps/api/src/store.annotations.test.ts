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
      `select count(*)::int as n from information_schema.tables where table_name = 'todo_annotations'`,
    );
    return rows[0].n === 1;
  } catch {
    return false;
  }
})();

describe.skipIf(!schemaReady)("annotations against the database", () => {
  const store = createDbStore();
  const userIds: string[] = [];
  const newUser = async () => {
    const user = await store.createUser(`annot-${randomUUID()}@example.test`, "test-hash");
    if (!user) throw new Error("user not created");
    userIds.push(user.id);
    return user.id;
  };
  const newTodo = async (userId: string) => {
    const todo = await store.createTodo(userId, "t");
    if (!todo) throw new Error("todo not created");
    return todo.id;
  };

  afterAll(async () => {
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds));
    await getPool().end();
  });

  it("upserts one row per user, todo and view and scopes reads to the owner", async () => {
    const a = await newUser();
    const b = await newUser();
    const todoId = await newTodo(a);
    const first = await store.upsertAnnotation(a, todoId, "list", "one");
    const second = await store.upsertAnnotation(a, todoId, "list", "two");
    expect(second?.id).toBe(first?.id);
    expect(second?.body).toBe("two");
    expect(Date.parse(second?.updatedAt ?? "")).toBeGreaterThanOrEqual(Date.parse(first?.updatedAt ?? ""));
    expect(await store.listAnnotations(a, "list")).toHaveLength(1);
    expect(await store.listAnnotations(a, "board")).toEqual([]);
    expect(await store.listAnnotations(b, "list")).toEqual([]);
    expect(await store.upsertAnnotation(b, todoId, "list", "x")).toBeNull();
    expect(await store.deleteAnnotation(b, todoId, "list")).toBe(false);
    expect(await store.deleteAnnotation(a, todoId, "list")).toBe(true);
    expect(await store.deleteAnnotation(a, todoId, "list")).toBe(false);
  });

  it("cascades when the todo is deleted", async () => {
    const a = await newUser();
    const todoId = await newTodo(a);
    await store.upsertAnnotation(a, todoId, "timeline", "note");
    await store.deleteTodo(a, todoId);
    expect(await store.listAnnotations(a, "timeline")).toEqual([]);
  });
});
