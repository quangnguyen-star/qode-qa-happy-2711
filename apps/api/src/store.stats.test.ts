import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { db, getPool, users } from "@scaffold/db";
import { STATS_DAYS, createDbStore } from "./store";

// The real-database path needs DATABASE_URL and a database where the schema has been pushed
// (`npm run push -w @scaffold/db`); on a bare database the todos table does not exist.
const schemaReady = await (async () => {
  if (!process.env.DATABASE_URL) return false;
  try {
    const { rows } = await getPool().query(
      `select count(*)::int as n from information_schema.columns
       where table_name = 'todos' and column_name in ('in_progress', 'position', 'start_date', 'completed_at')`,
    );
    return rows[0].n === 4;
  } catch {
    return false;
  }
})();

// Runs the real SQL in Store.getTodoStats; skipped when no database with the schema is available.
describe.skipIf(!schemaReady)("getTodoStats against the database", () => {
  const store = createDbStore();
  const userIds: string[] = [];
  const newUser = async () => {
    const user = await store.createUser(`stats-${randomUUID()}@example.test`, "test-hash");
    if (!user) throw new Error("user not created");
    userIds.push(user.id);
    return user.id;
  };
  const today = () => new Date().toISOString().slice(0, 10);

  afterAll(async () => {
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds));
    await getPool().end();
  });

  it("returns zeros and a zero-filled 14 day series for a user with no todos", async () => {
    const stats = await store.getTodoStats(await newUser());
    expect(stats.counts).toEqual({ todo: 0, inProgress: 0, done: 0, total: 0 });
    expect(stats.completionPercent).toBe(0);
    expect(stats.overdue).toBe(0);
    expect(stats.completedPerDay).toHaveLength(STATS_DAYS);
    expect(stats.completedPerDay[STATS_DAYS - 1].date).toBe(today());
    expect(stats.completedPerDay.every((d) => d.count === 0)).toBe(true);
  });

  it("counts a mix of open, in progress, done and overdue todos", async () => {
    const id = await newUser();
    await store.createTodo(id, "past due", "2000-01-01");
    await store.createTodo(id, "open");
    await store.createTodo(id, "doing", null, null, null, [], "in_progress");
    const finished = await store.createTodo(id, "finished", "2000-01-01");
    if (!finished) throw new Error("todo not created");
    await store.updateTodo(id, finished.id, { done: true });
    const stats = await store.getTodoStats(id);
    expect(stats.counts).toEqual({ todo: 2, inProgress: 1, done: 1, total: 4 });
    expect(stats.completionPercent).toBe(25);
    expect(stats.overdue).toBe(1);
    expect(stats.completedPerDay[STATS_DAYS - 1]).toEqual({ date: today(), count: 1 });
  });
});
