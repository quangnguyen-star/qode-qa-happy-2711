import { CreateListSchema } from "@scaffold/shared";
import type { WriteOptions } from "../store";
import { notFound, ok, toolError } from "./errors";
import type { ToolDef } from "./registry";

const CLAUDE: WriteOptions = { source: "claude" };
const NAME_ERROR = "name must be between 1 and 60 characters";

const invalid = (error: string, field?: string) => toolError(400, error, field);
const str = (description: string) => ({ type: "string", description });
const requiredId = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

export const tools: ToolDef[] = [
  {
    name: "list_lists",
    description: "List the lists you own and the lists shared with you (read-only)",
    parameters: { type: "object", properties: {}, required: [] },
    handler: async ({ store, userId }) => ok({ owned: await store.listLists(userId), shared: await store.listSharedLists(userId) }),
  },
  {
    name: "create_list",
    description: "Create a list",
    parameters: { type: "object", properties: { name: str("1 to 60 characters") }, required: ["name"] },
    handler: async ({ store, userId }, args) => {
      const parsed = CreateListSchema.safeParse({ name: args.name });
      if (!parsed.success) return invalid(NAME_ERROR, "name");
      return ok(await store.createList(userId, parsed.data.name));
    },
  },
  {
    name: "rename_list",
    description: "Rename a list you own; shared lists cannot be changed",
    parameters: { type: "object", properties: { id: str("List id"), name: str("1 to 60 characters") }, required: ["id", "name"] },
    handler: async ({ store, userId }, args) => {
      const id = requiredId(args.id);
      if (!id) return invalid("id is required", "id");
      const parsed = CreateListSchema.safeParse({ name: args.name });
      if (!parsed.success) return invalid(NAME_ERROR, "name");
      const list = await store.renameList(userId, id, parsed.data.name);
      return list ? ok(list) : notFound();
    },
  },
  {
    name: "delete_list",
    description: "Delete a list you own; its todos stay with no list",
    parameters: { type: "object", properties: { id: str("List id") }, required: ["id"] },
    handler: async ({ store, userId }, args) => {
      const id = requiredId(args.id);
      if (!id) return invalid("id is required", "id");
      return (await store.deleteList(userId, id)) ? ok({ deleted: true }) : notFound();
    },
  },
  {
    name: "move_todo_to_list",
    description: "Move a todo into one of your lists, or out of its list with listId null",
    parameters: { type: "object", properties: { todoId: str("Todo id"), listId: { type: ["string", "null"], description: "Target list id, or null for no list" } }, required: ["todoId", "listId"] },
    handler: async ({ store, userId }, args) => {
      const todoId = requiredId(args.todoId);
      if (!todoId) return invalid("todoId is required", "todoId");
      if (args.listId !== null && !requiredId(args.listId)) return invalid("listId must be a list id or null", "listId");
      const result = await store.updateTodo(userId, todoId, { listId: args.listId as string | null }, CLAUDE);
      return result && result !== "start_after_due" && !("refused" in result) ? ok(result) : notFound();
    },
  },
];
