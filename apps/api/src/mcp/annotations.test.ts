import { describe, expect, it } from "vitest";
import type { Annotation } from "@scaffold/shared";
import type { Store } from "../store";
import { findTool } from "./registry";

function setup() {
  const rows: (Annotation & { userId: string })[] = [];
  const store = {
    async listAnnotations(userId: string, view: string) {
      return rows.filter((a) => a.userId === userId && a.view === view);
    },
    async upsertAnnotation(userId: string, todoId: string, view: Annotation["view"], body: string, source: Annotation["source"]) {
      if (todoId !== "t-1") return null;
      const now = new Date().toISOString();
      const existing = rows.find((a) => a.userId === userId && a.todoId === todoId && a.view === view);
      if (existing) return Object.assign(existing, { body, source });
      const created = { id: `a-${rows.length}`, todoId, view, body, source, createdAt: now, updatedAt: now, userId };
      rows.push(created);
      return created;
    },
    async deleteAnnotation(userId: string, todoId: string, view: string) {
      const i = rows.findIndex((a) => a.userId === userId && a.todoId === todoId && a.view === view);
      if (i < 0) return false;
      rows.splice(i, 1);
      return true;
    },
  } as unknown as Store;
  const call = async (userId: string, name: string, args: Record<string, unknown>) => {
    const r = await findTool(name)!.handler({ store, userId }, args);
    return { isError: r.isError === true, body: JSON.parse(r.content[0].text) };
  };
  return { rows, call };
}

describe("annotation tools", () => {
  it("writes as claude, lists, and deletes", async () => {
    const { rows, call } = setup();
    const written = await call("user-a", "update_annotation", { todoId: "t-1", view: "board", body: "hello" });
    expect(written.body).toMatchObject({ body: "hello", source: "claude", view: "board" });
    expect(rows).toHaveLength(1);
    expect((await call("user-a", "list_annotations", { view: "board" })).body).toHaveLength(1);
    expect((await call("user-a", "list_annotations", { view: "list" })).body).toEqual([]);
    expect((await call("user-a", "delete_annotation", { todoId: "t-1", view: "board" })).body).toEqual({ deleted: true });
    expect(rows).toHaveLength(0);
  });

  it("returns 404 deleting a missing annotation or another user's", async () => {
    const { call } = setup();
    await call("user-a", "update_annotation", { todoId: "t-1", view: "list", body: "x" });
    const missing = await call("user-a", "delete_annotation", { todoId: "t-1", view: "board" });
    expect(missing).toEqual({ isError: true, body: { status: 404, error: "Annotation not found" } });
    expect((await call("user-b", "delete_annotation", { todoId: "t-1", view: "list" })).body.status).toBe(404);
  });

  it("validates arguments", async () => {
    const { call } = setup();
    expect((await call("user-a", "update_annotation", { todoId: "t-1", view: "nope", body: "x" })).body).toMatchObject({ status: 400, field: "view" });
    expect((await call("user-a", "update_annotation", { todoId: "t-1", view: "list", body: "" })).body).toMatchObject({ status: 400, field: "body" });
    expect((await call("user-a", "update_annotation", { todoId: "missing", view: "list", body: "x" })).body.status).toBe(404);
    expect((await call("user-a", "list_annotations", {})).body).toMatchObject({ status: 400, field: "view" });
  });
});
