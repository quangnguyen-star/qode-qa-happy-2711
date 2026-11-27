import { describe, expect, it } from "vitest";
import { call, fakeStore } from "./testStore";

describe("list tools", () => {
  it("returns owned and shared lists", async () => {
    const { ctx } = fakeStore();
    const { body } = await call(ctx, "list_lists", {});
    expect(body.owned.map((l: { id: string }) => l.id)).toEqual(["l-a"]);
    expect(body.shared.map((l: { id: string }) => l.id)).toEqual(["l-b"]);
  });

  it("creates, renames and deletes an owned list, keeping its todos", async () => {
    const { ctx, todos } = fakeStore();
    const created = await call(ctx, "create_list", { name: "Errands" });
    expect(created.body.name).toBe("Errands");
    expect((await call(ctx, "rename_list", { id: "l-a", name: "House" })).body.name).toBe("House");
    todos[0].listId = "l-a";
    expect((await call(ctx, "delete_list", { id: "l-a" })).body).toEqual({ deleted: true });
    expect(todos[0].listId).toBeNull();
  });

  it("rejects a bad name with field name", async () => {
    const { ctx } = fakeStore();
    const res = await call(ctx, "create_list", { name: "  " });
    expect(res.isError).toBe(true);
    expect(res.body).toMatchObject({ status: 400, field: "name" });
  });

  it("returns 404 and changes nothing for shared lists", async () => {
    const { ctx, lists, todos, activity } = fakeStore();
    expect((await call(ctx, "rename_list", { id: "l-b", name: "X" })).body.status).toBe(404);
    expect((await call(ctx, "delete_list", { id: "l-b" })).body.status).toBe(404);
    expect((await call(ctx, "move_todo_to_list", { todoId: "t-a", listId: "l-b" })).body.status).toBe(404);
    expect(lists.find((l) => l.id === "l-b")?.name).toBe("Work");
    expect(todos[0].listId).toBeNull();
    expect(activity).toEqual([]);
  });

  it("moves a todo into a list and out again, marked claude", async () => {
    const { ctx, todos, activity } = fakeStore();
    await call(ctx, "move_todo_to_list", { todoId: "t-a", listId: "l-a" });
    expect(todos[0].listId).toBe("l-a");
    await call(ctx, "move_todo_to_list", { todoId: "t-a", listId: null });
    expect(todos[0].listId).toBeNull();
    expect(activity).toEqual([
      { todoId: "t-a", kind: "list_changed", source: "claude" },
      { todoId: "t-a", kind: "list_changed", source: "claude" },
    ]);
  });
});
