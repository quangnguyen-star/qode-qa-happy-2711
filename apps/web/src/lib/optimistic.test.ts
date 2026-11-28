import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { patchCached, patchTodo } from "./optimistic";

type T = { id: string; done: boolean };

describe("patchCached", () => {
  it("patches every matching cache entry and rolls back", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["todos", null], [{ id: "a", done: false }]);
    qc.setQueryData(["todos", "x"], [{ id: "a", done: false }, { id: "b", done: false }]);
    const rollback = await patchCached<T[]>(qc, ["todos"], patchTodo<T>("a", { done: true }));
    expect(qc.getQueryData<T[]>(["todos", null])![0].done).toBe(true);
    expect(qc.getQueryData<T[]>(["todos", "x"])![1].done).toBe(false);
    rollback();
    expect(qc.getQueryData<T[]>(["todos", null])![0].done).toBe(false);
    expect(qc.getQueryData<T[]>(["todos", "x"])![0].done).toBe(false);
  });

  it("ignores queries without data", async () => {
    const qc = new QueryClient();
    qc.getQueryCache().build(qc, { queryKey: ["todos", "empty"] });
    const rollback = await patchCached<T[]>(qc, ["todos"], patchTodo<T>("a", { done: true }));
    expect(qc.getQueryData(["todos", "empty"])).toBeUndefined();
    rollback();
  });
});
