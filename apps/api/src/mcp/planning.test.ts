import { describe, expect, it } from "vitest";
import { EFFORT_INVALID, START_AFTER_DUE } from "@scaffold/shared";
import type { Store } from "../store";
import { findTool } from "./registry";

const store = { updateTodo: async (_u: string, _id: string, patch: Record<string, unknown>) => ({ id: "t-1", ...patch }) } as unknown as Store;

const update = async (args: Record<string, unknown>) => {
  const r = await findTool("update_todo")!.handler({ store, userId: "user-a" }, { id: "t-1", ...args });
  return { isError: r.isError === true, body: JSON.parse(r.content[0].text) };
};

describe("update_todo planning fields", () => {
  it("rejects a start after the expected end with the app's message", async () => {
    const r = await update({ startDate: "2026-02-10", dueDate: "2026-02-01" });
    expect(r).toEqual({ isError: true, body: { status: 400, field: "startDate", error: START_AFTER_DUE } });
  });

  it("accepts equal start and end", async () => {
    expect((await update({ startDate: "2026-02-01", dueDate: "2026-02-01" })).isError).toBe(false);
  });

  it.each([1000, -1])("rejects effort %s", async (effortHours) => {
    expect(await update({ effortHours })).toEqual({ isError: true, body: { status: 400, field: "effortHours", error: EFFORT_INVALID } });
  });

  it.each([0, 999])("accepts effort %s", async (effortHours) => {
    const r = await update({ effortHours });
    expect(r.isError).toBe(false);
    expect(r.body.effortHours).toBe(effortHours);
  });

  it("clears planning fields with null", async () => {
    const r = await update({ startDate: null, dueDate: null, effortHours: null });
    expect(r.isError).toBe(false);
    expect(r.body).toMatchObject({ startDate: null, dueDate: null, effortHours: null });
  });
});
