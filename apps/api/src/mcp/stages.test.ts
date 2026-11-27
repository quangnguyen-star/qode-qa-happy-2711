import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { stageMoveRefusal, type Stage } from "@scaffold/shared";
import type { Store } from "../store";
import { findTool } from "./registry";

type Row = { id: string; userId: string; stageId: string };

const seed = (userId: string): Stage[] => [
  { id: `${userId}-todo`, name: "To do", color: "#888888", position: 0, category: "not_started", allowedNext: null },
  { id: `${userId}-doing`, name: "Doing", color: "#0066cc", position: 1, category: "in_progress", allowedNext: null },
  { id: `${userId}-done`, name: "Done", color: "#00aa00", position: 2, category: "done", allowedNext: null },
];

/** Just the store methods the stage tools and move_todo touch. */
function fakeStore() {
  const stages = new Map<string, Stage[]>([
    ["a", seed("a")],
    ["b", seed("b")],
  ]);
  const rows: Row[] = [];
  const of = (userId: string) => stages.get(userId)!;
  const validIds = (userId: string, ids: string[] | null | undefined) => !ids || ids.every((id) => of(userId).some((s) => s.id === id));
  const store = {
    async listStages(userId: string) {
      return [...of(userId)].sort((x, y) => x.position - y.position);
    },
    async resolveStage(userId: string, wanted: string) {
      const byId = of(userId).find((s) => s.id === wanted);
      if (byId) return byId;
      const named = of(userId).filter((s) => s.name.toLowerCase() === wanted.toLowerCase());
      return named.length > 1 ? "ambiguous" : (named[0] ?? null);
    },
    async createStage(userId: string, input: Omit<Stage, "id" | "position" | "allowedNext"> & { allowedNext?: string[] | null }) {
      if (!validIds(userId, input.allowedNext)) return "bad_allowed_next";
      const stage: Stage = { id: randomUUID(), position: of(userId).length, allowedNext: input.allowedNext ?? null, name: input.name, color: input.color, category: input.category };
      of(userId).push(stage);
      return stage;
    },
    async updateStage(userId: string, id: string, patch: Partial<Stage>) {
      const stage = of(userId).find((s) => s.id === id);
      if (!stage) return "not_found";
      if (!validIds(userId, patch.allowedNext)) return "bad_allowed_next";
      return Object.assign(stage, patch);
    },
    async deleteStage(userId: string, id: string, moveTo?: string) {
      const stage = of(userId).find((s) => s.id === id);
      if (!stage) return "not_found";
      if (["done", "not_started"].includes(stage.category) && of(userId).filter((s) => s.category === stage.category).length === 1) return "last_of_category";
      const mine = rows.filter((r) => r.userId === userId && r.stageId === id);
      if (mine.length && !moveTo) return "needs_move_to";
      if (moveTo && (moveTo === id || !of(userId).some((s) => s.id === moveTo))) return "bad_move_to";
      for (const r of mine) r.stageId = moveTo!;
      stages.set(userId, of(userId).filter((s) => s.id !== id));
      return true;
    },
    async getTodoStats(userId: string) {
      const byStage = of(userId).map((s) => ({ stageId: s.id, count: rows.filter((r) => r.userId === userId && r.stageId === s.id).length }));
      return { byStage };
    },
    async updateTodo(userId: string, id: string, patch: { stageId: string }) {
      const row = rows.find((r) => r.id === id && r.userId === userId);
      if (!row) return null;
      const from = of(userId).find((s) => s.id === row.stageId)!;
      const to = of(userId).find((s) => s.id === patch.stageId)!;
      const refused = stageMoveRefusal(from, to, of(userId));
      if (refused) return { refused };
      row.stageId = to.id;
      return row;
    },
  };
  const addTodo = (userId: string, stageId: string) => {
    const row = { id: randomUUID(), userId, stageId };
    rows.push(row);
    return row;
  };
  return { store: store as unknown as Store, addTodo, rows };
}

async function call(f: ReturnType<typeof fakeStore>, name: string, args: Record<string, unknown>, userId = "a") {
  const result = await findTool(name)!.handler({ store: f.store, userId }, args);
  const body = JSON.parse(result.content[0].text);
  return { isError: result.isError === true, body };
}

describe("MCP stage tools", () => {
  it("creates a stage and rejects bad fields", async () => {
    const f = fakeStore();
    const made = await call(f, "create_stage", { name: "Review", color: "#cc6600", category: "in_progress", allowedNext: ["Done"] });
    expect(made.isError).toBe(false);
    expect(made.body).toMatchObject({ name: "Review", category: "in_progress", allowedNext: ["a-done"] });
    const listed = await call(f, "list_stages", {});
    expect(listed.body.map((s: { name: string }) => s.name)).toContain("Review");

    for (const [args, field] of [
      [{ name: "", color: "#cc6600", category: "done" }, "name"],
      [{ name: "x", color: "red", category: "done" }, "color"],
      [{ name: "x", color: "#cc6600", category: "later" }, "category"],
      [{ name: "x", color: "#cc6600", category: "done", allowedNext: ["nope"] }, "allowedNext"],
    ] as const) {
      const bad = await call(f, "create_stage", args);
      expect(bad.isError).toBe(true);
      expect(bad.body).toMatchObject({ status: 400, field });
    }
  });

  it("updates a stage but never its category", async () => {
    const f = fakeStore();
    const updated = await call(f, "update_stage", { id: "doing", name: "In progress", color: "#112233" });
    expect(updated.body).toMatchObject({ id: "a-doing", name: "In progress", color: "#112233" });
    const category = await call(f, "update_stage", { id: "a-doing", category: "done" });
    expect(category.body).toMatchObject({ status: 400, field: "category" });
    expect((await call(f, "update_stage", { id: "missing", name: "x" })).body.status).toBe(404);
    expect((await call(f, "update_stage", { id: "a-doing" })).body.status).toBe(400);
  });

  it("refuses to delete a stage with todos unless moveTo is given", async () => {
    const f = fakeStore();
    f.addTodo("a", "a-doing");
    f.addTodo("a", "a-doing");
    const refused = await call(f, "delete_stage", { id: "Doing" });
    expect(refused.body).toMatchObject({ status: 409, todoCount: 2 });
    expect(refused.body.error).toContain("2");

    const moved = await call(f, "delete_stage", { id: "Doing", moveTo: "To do" });
    expect(moved.body).toEqual({ deleted: true });
    expect(f.rows.every((r) => r.stageId === "a-todo")).toBe(true);
  });

  it("refuses to delete the only Done stage and foreign targets", async () => {
    const f = fakeStore();
    expect((await call(f, "delete_stage", { id: "a-done" })).body.status).toBe(409);
    expect((await call(f, "delete_stage", { id: "b-doing" })).body.status).toBe(404);
    expect((await call(f, "delete_stage", { id: "a-doing", moveTo: "b-todo" })).body).toMatchObject({ status: 404, field: "moveTo" });
    expect((await call(f, "delete_stage", { id: "a-doing", moveTo: "a-doing" })).body).toMatchObject({ status: 400, field: "moveTo" });
  });

  it("set_allowed_moves is enforced by move_todo and shown in list_stages", async () => {
    const f = fakeStore();
    const todo = f.addTodo("a", "a-todo");
    const set = await call(f, "set_allowed_moves", { stageId: "To do", allowedNext: ["Doing"] });
    expect(set.body.allowedNext).toEqual(["a-doing"]);
    const listed = await call(f, "list_stages", {});
    expect(listed.body.find((s: { id: string }) => s.id === "a-todo").allowedNext).toEqual([{ id: "a-doing", name: "Doing" }]);

    const refused = await call(f, "move_todo", { id: todo.id, stage: "Done" });
    expect(refused.body.status).toBe(409);
    expect(refused.body.error).toContain("Doing");
    expect((await call(f, "move_todo", { id: todo.id, stage: "Doing" })).isError).toBe(false);

    await call(f, "set_allowed_moves", { stageId: "a-doing", allowedNext: [] });
    expect((await call(f, "move_todo", { id: todo.id, stage: "Done" })).body.status).toBe(409);
    await call(f, "set_allowed_moves", { stageId: "a-doing", allowedNext: null });
    expect((await call(f, "move_todo", { id: todo.id, stage: "Done" })).isError).toBe(false);
  });

  it("rejects foreign stage ids in allowedNext", async () => {
    const f = fakeStore();
    const bad = await call(f, "set_allowed_moves", { stageId: "a-todo", allowedNext: ["b-done"] });
    expect(bad.body).toMatchObject({ status: 400, field: "allowedNext" });
    expect((await call(f, "set_allowed_moves", { stageId: "b-todo", allowedNext: [] })).body.status).toBe(404);
  });
});
