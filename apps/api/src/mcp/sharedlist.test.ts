import { describe, expect, it } from "vitest";
import type { Store } from "../store";
import type { ToolCtx } from "./registry";
import { findTool } from "./registry";

type Row = { id: string; title: string; tags: string[]; stageId: string | null };

const shared: Row[] = [
  { id: "s1", title: "Plan sprint", tags: ["work", "urgent"], stageId: "st-1" },
  { id: "s2", title: "Review budget", tags: ["work"], stageId: "st-2" },
];

const stages = [
  { id: "st-1", name: "To do" },
  { id: "st-2", name: "Doing" },
];

/** Minimal store: user-a is a recipient of list "l-shared"; own todos come back from listTodos. */
function ctxWith(withShared: boolean): ToolCtx {
  const store: Record<string, unknown> = {
    async listTodos() {
      return [{ id: "own", title: "Own todo", tags: [], stageId: null }];
    },
    async resolveStage(_userId: string, wanted: string) {
      return stages.find((s) => s.id === wanted || s.name.toLowerCase() === wanted.toLowerCase()) ?? null;
    },
  };
  if (withShared) {
    store.listSharedTodos = async (userId: string, listId: string) => (userId === "user-a" && listId === "l-shared" ? shared : null);
  }
  return { store: store as unknown as Store, userId: "user-a" };
}

async function listTodos(ctx: ToolCtx, args: Record<string, unknown>) {
  const res = await findTool("list_todos")!.handler(ctx, args);
  return { isError: res.isError ?? false, body: JSON.parse(res.content[0].text) as Row[] };
}

const ids = (rows: Row[]) => rows.map((r) => r.id);

describe("list_todos on a shared list", () => {
  it("returns the shared list's todos", async () => {
    const res = await listTodos(ctxWith(true), { listId: "l-shared" });
    expect(res.isError).toBe(false);
    expect(ids(res.body)).toEqual(["s1", "s2"]);
  });

  it("filters by tags (all-of), q and stage", async () => {
    const ctx = ctxWith(true);
    expect(ids((await listTodos(ctx, { listId: "l-shared", tags: ["work", "urgent"] })).body)).toEqual(["s1"]);
    expect(ids((await listTodos(ctx, { listId: "l-shared", q: "BUDGET" })).body)).toEqual(["s2"]);
    expect(ids((await listTodos(ctx, { listId: "l-shared", stage: "Doing" })).body)).toEqual(["s2"]);
  });

  it("falls through to the caller's own todos when the list is not shared with them", async () => {
    const res = await listTodos(ctxWith(true), { listId: "l-other" });
    expect(ids(res.body)).toEqual(["own"]);
  });

  it("falls through when the store has no listSharedTodos", async () => {
    const res = await listTodos(ctxWith(false), { listId: "l-shared" });
    expect(ids(res.body)).toEqual(["own"]);
  });

  it("keeps the old behaviour without a listId", async () => {
    const res = await listTodos(ctxWith(true), {});
    expect(ids(res.body)).toEqual(["own"]);
  });
});
