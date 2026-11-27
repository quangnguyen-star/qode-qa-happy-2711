import { TagSchema, TagsSchema } from "@scaffold/shared";
import type { WriteOptions } from "../store";
import { notFound, ok, toolError } from "./errors";
import type { Json, ToolDef } from "./registry";

const CLAUDE: WriteOptions = { source: "claude" };

const str = (description: string) => ({ type: "string", description });
const invalid = (error: string, field?: string) => toolError(400, error, field);
const requiredId = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

const def = (name: string, description: string, properties: Json, required: string[], handler: ToolDef["handler"]): ToolDef => ({
  name,
  description,
  parameters: { type: "object", properties, required },
  handler,
});

const tagArgs = { todoId: str("Todo id"), tag: str("Tag, 1 to 30 characters; stored trimmed and lower-case") };

export const tools: ToolDef[] = [
  def("list_tags", "List every tag used on your todos, sorted", {}, [], async ({ store, userId }) => ok(await store.listTags(userId))),
  def("add_tag", "Add a tag to a todo (at most 10 tags per todo); adding a tag it already has changes nothing", tagArgs, ["todoId", "tag"], async ({ store, userId }, args) => {
    const todoId = requiredId(args.todoId);
    if (!todoId) return invalid("todoId is required", "todoId");
    const tag = TagSchema.safeParse(args.tag);
    if (!tag.success) return invalid("tag must be a string of 1 to 30 characters", "tag");
    const todo = await store.getTodoDetail(userId, todoId);
    if (!todo || todo.access !== "owner") return notFound("Todo not found", "todoId");
    const tags = TagsSchema.safeParse([...todo.tags, tag.data]);
    if (!tags.success) return invalid("A todo can have at most 10 tags", "tag");
    if (tags.data.length === todo.tags.length) return ok(todo);
    const updated = await store.updateTodo(userId, todoId, { tags: tags.data }, CLAUDE);
    return updated ? ok(updated) : notFound("Todo not found", "todoId");
  }),
  def("remove_tag", "Remove a tag from a todo; removing a tag it does not have changes nothing", tagArgs, ["todoId", "tag"], async ({ store, userId }, args) => {
    const todoId = requiredId(args.todoId);
    if (!todoId) return invalid("todoId is required", "todoId");
    const tag = TagSchema.safeParse(args.tag);
    if (!tag.success) return invalid("tag must be a string of 1 to 30 characters", "tag");
    const todo = await store.getTodoDetail(userId, todoId);
    if (!todo || todo.access !== "owner") return notFound("Todo not found", "todoId");
    const tags = todo.tags.filter((t) => t !== tag.data);
    if (tags.length === todo.tags.length) return ok(todo);
    const updated = await store.updateTodo(userId, todoId, { tags }, CLAUDE);
    return updated ? ok(updated) : notFound("Todo not found", "todoId");
  }),
];
