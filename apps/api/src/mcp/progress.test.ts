import { describe, expect, it } from "vitest";
import type { Store } from "../store";
import { findTool } from "./registry";

describe("get_progress", () => {
  it("returns exactly what getTodoStats returns for the caller", async () => {
    const stats = { counts: { byCategory: { backlog: 1 } }, completionPercent: 50, overdue: 2, effort: { planned: 3, done: 1 }, lateCount: 0 };
    const seen: string[] = [];
    const store = { getTodoStats: async (userId: string) => (seen.push(userId), stats) } as unknown as Store;
    const result = await findTool("get_progress")!.handler({ store, userId: "user-a" }, {});
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.content[0].text)).toEqual(stats);
    expect(seen).toEqual(["user-a"]);
  });
});
