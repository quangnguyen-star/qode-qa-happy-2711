import { notFound, ok, toolError } from "./errors";
import type { ToolDef } from "./registry";

export const tools: ToolDef[] = [
  {
    name: "delete_todo",
    description: "Delete one of your todos",
    parameters: { type: "object", properties: { id: { type: "string", description: "Todo id" } }, required: ["id"] },
    handler: async ({ store, userId }, args) => {
      if (typeof args.id !== "string" || args.id === "") return toolError(400, "id is required", "id");
      return (await store.deleteTodo(userId, args.id)) ? ok({ deleted: true }) : notFound();
    },
  },
];
