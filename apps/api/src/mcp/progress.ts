import { ok } from "./errors";
import type { ToolDef } from "./registry";

export const tools: ToolDef[] = [
  {
    name: "get_progress",
    description: "Get your progress stats: counts per category, completion percent, completed per day, overdue, effort and late count",
    parameters: { type: "object", properties: {}, required: [] },
    handler: async ({ store, userId }) => ok(await store.getTodoStats(userId)),
  },
];
