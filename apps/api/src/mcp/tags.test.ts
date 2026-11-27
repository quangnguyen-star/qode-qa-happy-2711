import { describe, expect, it } from "vitest";
import { call, fakeStore } from "./testStore";

describe("list_tags", () => {
  it("lists only your own tags", async () => {
    const { ctx, todos } = fakeStore();
    todos[0].tags = ["home"];
    expect((await call(ctx, "list_tags", {})).body).toEqual(["home"]);
  });
});

describe("add_tag", () => {
  it("normalises the tag and marks the activity as claude", async () => {
    const { ctx, todos, activity } = fakeStore();
    const res = await call(ctx, "add_tag", { todoId: "t-a", tag: "  Urgent " });
    expect(res.isError).toBe(false);
    expect(todos[0].tags).toEqual(["urgent"]);
    expect(activity).toEqual([{ todoId: "t-a", kind: "tags_changed", source: "claude" }]);
  });

  it("does nothing when the todo already has the tag", async () => {
    const { ctx, todos, activity } = fakeStore();
    todos[0].tags = ["home"];
    await call(ctx, "add_tag", { todoId: "t-a", tag: "HOME" });
    expect(todos[0].tags).toEqual(["home"]);
    expect(activity).toHaveLength(0);
  });

  it("rejects an empty or too long tag with field tag", async () => {
    const { ctx } = fakeStore();
    expect((await call(ctx, "add_tag", { todoId: "t-a", tag: "   " })).body).toMatchObject({ status: 400, field: "tag" });
    expect((await call(ctx, "add_tag", { todoId: "t-a", tag: "x".repeat(31) })).body).toMatchObject({ status: 400, field: "tag" });
  });

  it("rejects an eleventh tag", async () => {
    const { ctx, todos } = fakeStore();
    todos[0].tags = Array.from({ length: 10 }, (_, i) => `tag${i}`);
    expect((await call(ctx, "add_tag", { todoId: "t-a", tag: "extra" })).body).toMatchObject({ status: 400, field: "tag" });
    expect(todos[0].tags).toHaveLength(10);
  });

  it("returns 404 for another person's todo", async () => {
    const { ctx, todos } = fakeStore();
    const res = await call(ctx, "add_tag", { todoId: "t-b", tag: "x" });
    expect(res.body.status).toBe(404);
    expect(todos[1].tags).toEqual(["work"]);
  });
});

describe("remove_tag", () => {
  it("removes the tag and marks the activity as claude", async () => {
    const { ctx, todos, activity } = fakeStore();
    todos[0].tags = ["home", "work"];
    await call(ctx, "remove_tag", { todoId: "t-a", tag: "Home" });
    expect(todos[0].tags).toEqual(["work"]);
    expect(activity).toEqual([{ todoId: "t-a", kind: "tags_changed", source: "claude" }]);
  });

  it("returns 404 for another person's todo", async () => {
    const { ctx, todos } = fakeStore();
    expect((await call(ctx, "remove_tag", { todoId: "t-b", tag: "work" })).body.status).toBe(404);
    expect(todos[1].tags).toEqual(["work"]);
  });
});
