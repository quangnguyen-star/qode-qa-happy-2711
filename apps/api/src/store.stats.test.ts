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
       where table_name = 'todos' and column_name in ('in_progress', 'position', 'start_date', 'completed_at', 'effort_hours', 'stage_id')`,
    );
    return rows[0].n === 6;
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
  const stageOf = async (userId: string, name: string) => {
    const found = (await store.listStages(userId)).find((s) => s.name === name);
    if (!found) throw new Error(`no stage ${name}`);
    return found.id;
  };
  const today = () => new Date().toISOString().slice(0, 10);

  afterAll(async () => {
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds));
    await getPool().end();
  });

  it("returns zeros and a zero-filled 14 day series for a user with no todos", async () => {
    const stats = await store.getTodoStats(await newUser());
    expect(stats.counts).toEqual({ byCategory: { backlog: 0, notStarted: 0, inProgress: 0, done: 0, cancelled: 0 }, total: 0 });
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
    await store.createTodo(id, "doing", null, null, null, [], await stageOf(id, "In progress"));
    const finished = await store.createTodo(id, "finished", "2000-01-01");
    if (!finished) throw new Error("todo not created");
    await store.updateTodo(id, finished.id, { done: true });
    const stats = await store.getTodoStats(id);
    expect(stats.counts).toEqual({ byCategory: { backlog: 0, notStarted: 2, inProgress: 1, done: 1, cancelled: 0 }, total: 4 });
    expect(stats.completionPercent).toBe(25);
    expect(stats.overdue).toBe(1);
    expect(stats.completedPerDay[STATS_DAYS - 1]).toEqual({ date: today(), count: 1 });
  });

  it("sums effort as numbers with null counted as zero", async () => {
    const id = await newUser();
    await store.createTodo(id, "open", null, null, null, [], undefined, null, 4.5);
    await store.createTodo(id, "no effort");
    await store.createTodo(id, "finished", null, null, null, [], await stageOf(id, "Done"), null, 0.3);
    const doneLater = await store.createTodo(id, "finished later", null, null, null, [], await stageOf(id, "In progress"), null, 0.2);
    if (!doneLater) throw new Error("todo not created");
    await store.updateTodo(id, doneLater.id, { done: true });
    const stats = await store.getTodoStats(id);
    expect(stats.effort).toEqual({ planned: 5, done: 0.5 });
    expect(typeof stats.effort.planned).toBe("number");
  });

  it("returns zero effort for a user whose todos carry none", async () => {
    const id = await newUser();
    await store.createTodo(id, "plain");
    expect((await store.getTodoStats(id)).effort).toEqual({ planned: 0, done: 0 });
  });

  it("counts a done todo as late only when it has a due date before its end date", async () => {
    const id = await newUser();
    await store.createTodo(id, "late", "2000-01-01", null, null, [], await stageOf(id, "Done"));
    await store.createTodo(id, "on time", "2999-01-01", null, null, [], await stageOf(id, "Done"));
    await store.createTodo(id, "due today", today(), null, null, [], await stageOf(id, "Done"));
    await store.createTodo(id, "no due date", null, null, null, [], await stageOf(id, "Done"));
    await store.createTodo(id, "open and overdue", "2000-01-01");
    const stats = await store.getTodoStats(id);
    expect(stats.lateCount).toBe(1);
    expect(stats.overdue).toBe(1);
  });

  it("round-trips effortHours as a number and exposes endDate only while done", async () => {
    const id = await newUser();
    const made = await store.createTodo(id, "x", null, null, null, [], undefined, null, 12.5);
    if (!made) throw new Error("todo not created");
    expect(made.effortHours).toBe(12.5);
    expect(made.endDate).toBeNull();
    const done = await store.updateTodo(id, made.id, { done: true, effortHours: 999 });
    if (!done || done === "start_after_due" || "refused" in done) throw new Error("todo not updated");
    expect(done.effortHours).toBe(999);
    expect(done.endDate).toBe(today());
    const reopened = await store.updateTodo(id, made.id, { done: false, effortHours: null });
    if (!reopened || reopened === "start_after_due" || "refused" in reopened) throw new Error("todo not updated");
    expect(reopened.effortHours).toBeNull();
    expect(reopened.endDate).toBeNull();
  });

  it("uses the saved timezone for today, overdue and the completion day", async () => {
    const id = await newUser();
    await store.updateProfile(id, { timezone: "Pacific/Auckland" });
    const zoneToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
    const yesterday = new Date(Date.parse(zoneToday) - 86_400_000).toISOString().slice(0, 10);
    await store.createTodo(id, "due yesterday", yesterday);
    await store.createTodo(id, "due today", zoneToday);
    const stats = await store.getTodoStats(id);
    expect(stats.overdue).toBe(1);
    expect(stats.completedPerDay[STATS_DAYS - 1].date).toBe(zoneToday);
    const finished = await store.createTodo(id, "done", null, null, null, [], await stageOf(id, "Done"));
    if (!finished) throw new Error("todo not created");
    await getPool().query("update todos set completed_at = '2026-03-10T23:30:00Z' where id = $1", [finished.id]);
    const [listed] = await store.listTodos(id, { stageCategory: ["done"] });
    expect(listed.endDate).toBe("2026-03-11");
  });
});
