import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, getPool, todos, users } from "@scaffold/db";
import { createDbStore } from "./store";

// The real-database path needs DATABASE_URL and a database where the schema has been pushed
// (`npm run push -w @scaffold/db`); on a bare database the stages table does not exist.
const schemaReady = await (async () => {
  if (!process.env.DATABASE_URL) return false;
  try {
    const { rows } = await getPool().query(`select count(*)::int as n from information_schema.tables where table_name = 'stages'`);
    return rows[0].n === 1;
  } catch {
    return false;
  }
})();

describe.skipIf(!schemaReady)("stages against the database", () => {
  const store = createDbStore();
  const userIds: string[] = [];
  const newUser = async () => {
    const user = await store.createUser(`stages-${randomUUID()}@example.test`, "test-hash");
    if (!user) throw new Error("user not created");
    userIds.push(user.id);
    return user.id;
  };

  afterAll(async () => {
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds));
    await getPool().end();
  });

  it("provisions the defaults once and maps legacy todos to the stage of their old column", async () => {
    const id = await newUser();
    await db.insert(todos).values([
      { id: randomUUID(), userId: id, title: "open" },
      { id: randomUUID(), userId: id, title: "doing", inProgress: true },
      { id: randomUUID(), userId: id, title: "finished", done: true },
    ]);
    await store.ensureWorkflow(id);
    await store.ensureWorkflow(id);
    const stages = await store.listStages(id);
    expect(stages.map((s) => s.name)).toEqual(["To do", "In progress", "Done"]);
    const byTitle = Object.fromEntries((await store.listTodos(id)).map((t) => [t.title, t.stage.name]));
    expect(byTitle).toEqual({ open: "To do", doing: "In progress", finished: "Done" });
    const rows = await db.select().from(todos).where(eq(todos.userId, id));
    expect(rows.every((r) => r.stageId !== null)).toBe(true);
  });

  it("moves into Done with an end date, reopens, and refuses a disallowed move with the shared message", async () => {
    const id = await newUser();
    const [todoStage, doing, doneStage] = await store.listStages(id);
    const todo = await store.createTodo(id, "x");
    if (!todo) throw new Error("todo not created");
    expect(todo.stageId).toBe(todoStage.id);
    const done = await store.updateTodo(id, todo.id, { stageId: doneStage.id });
    expect(done).toMatchObject({ done: true, endDate: new Date().toISOString().slice(0, 10) });
    const reopened = await store.updateTodo(id, todo.id, { stageId: todoStage.id });
    expect(reopened).toMatchObject({ done: false, endDate: null });
    await store.updateStage(id, todoStage.id, { allowedNext: [doing.id] });
    expect(await store.updateTodo(id, todo.id, { stageId: doneStage.id })).toEqual({
      refused: 'Moving from "To do" to "Done" is not allowed. Allowed moves from "To do": In progress.',
    });
  });

  it("deletes a stage by moving its todos and rejects the last Done stage and foreign targets", async () => {
    const id = await newUser();
    const other = await newUser();
    const [, doing, doneStage] = await store.listStages(id);
    const [foreign] = await store.listStages(other);
    const todo = await store.createTodo(id, "x", null, null, null, [], doing.id);
    if (!todo) throw new Error("todo not created");
    expect(await store.deleteStage(id, doneStage.id)).toBe("last_of_category");
    expect(await store.deleteStage(id, doing.id)).toBe("needs_move_to");
    expect(await store.deleteStage(id, doing.id, foreign.id)).toBe("bad_move_to");
    expect(await store.deleteStage(id, doing.id, doneStage.id)).toBe(true);
    expect((await store.listTodos(id))[0]).toMatchObject({ stageId: doneStage.id, done: true });
    expect(await store.updateTodo(id, todo.id, { stageId: foreign.id })).toBeNull();
  });

  it("resolves a stage by id or case-insensitive name", async () => {
    const id = await newUser();
    const [todoStage] = await store.listStages(id);
    expect(await store.resolveStage(id, "to DO")).toEqual(todoStage);
    expect(await store.resolveStage(id, todoStage.id)).toEqual(todoStage);
    expect(await store.resolveStage(id, "nope")).toBeNull();
    await store.createStage(id, { name: "TO do", color: "#111111", category: "backlog" });
    expect(await store.resolveStage(id, "to do")).toBe("ambiguous");
  });
});
