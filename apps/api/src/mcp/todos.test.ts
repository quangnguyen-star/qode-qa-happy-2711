import { describe, expect, it } from "vitest";
import { call, fakeStore } from "./testStore";

describe("delete_todo", () => {
  it("deletes your own todo", async () => {
    const { ctx, todos } = fakeStore();
    expect((await call(ctx, "delete_todo", { id: "t-a" })).body).toEqual({ deleted: true });
    expect(todos.map((t) => t.id)).toEqual(["t-b"]);
  });

  it("returns 404 for another person's todo and deletes nothing", async () => {
    const { ctx, todos } = fakeStore();
    const res = await call(ctx, "delete_todo", { id: "t-b" });
    expect(res.isError).toBe(true);
    expect(res.body.status).toBe(404);
    expect(todos).toHaveLength(2);
  });

  it("requires an id", async () => {
    const { ctx } = fakeStore();
    expect((await call(ctx, "delete_todo", {})).body).toMatchObject({ status: 400, field: "id" });
  });
});
