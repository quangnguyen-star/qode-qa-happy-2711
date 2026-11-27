import { CreateStageSchema, StageCategorySchema, UpdateStageSchema, type Stage } from "@scaffold/shared";
import type { Store } from "../store";
import { describeIssue, notFound, ok, toolError, type ToolResult } from "./errors";
import type { Json, ToolDef } from "./registry";

const MAX_QUERY_LENGTH = 200;
const MAX_ALLOWED_NEXT = 200;

const str = (description: string) => ({ type: "string", description });
const stageRef = (description: string) => str(`${description} (name, case-insensitive, or id; see list_stages)`);
const allowedNext = {
  type: ["array", "null"],
  items: { type: "string" },
  description: "Stage names or ids this stage may move to; null allows any move, an empty list allows none",
};

const invalid = (error: string, field?: string) => toolError(400, error, field);

const def = (name: string, description: string, properties: Json, required: string[], handler: ToolDef["handler"]): ToolDef => ({
  name,
  description,
  parameters: { type: "object", properties, required },
  handler,
});

type Resolved<T> = { value: T } | { error: ToolResult };

/** Looks up one stage by name or id for this user; every miss becomes a tool error on `field`. */
async function pickStage(store: Store, userId: string, wanted: unknown, field: string): Promise<Resolved<Stage>> {
  if (typeof wanted !== "string" || wanted.trim() === "" || wanted.length > MAX_QUERY_LENGTH) return { error: invalid(`${field} must be a stage name or id`, field) };
  const found = await store.resolveStage(userId, wanted.trim());
  if (found === "ambiguous") return { error: invalid(`Stage "${wanted}" is ambiguous; use the stage id from list_stages`, field) };
  if (!found) return { error: notFound(`Stage "${wanted}" not found`, field) };
  return { value: found };
}

/** Turns an allowedNext argument (names or ids) into the caller's stage ids; null stays null. */
async function pickAllowedNext(store: Store, userId: string, wanted: unknown): Promise<Resolved<string[] | null>> {
  if (wanted === null) return { value: null };
  if (!Array.isArray(wanted) || wanted.length > MAX_ALLOWED_NEXT || wanted.some((w) => typeof w !== "string" || w.trim() === "")) {
    return { error: invalid("allowedNext must be null or a list of stage names or ids", "allowedNext") };
  }
  const ids = new Set<string>();
  for (const w of wanted as string[]) {
    const found = await store.resolveStage(userId, w.trim());
    if (found === "ambiguous") return { error: invalid(`Stage "${w}" is ambiguous; use the stage id from list_stages`, "allowedNext") };
    if (!found) return { error: invalid("allowedNext must list only your own stages", "allowedNext") };
    ids.add(found.id);
  }
  return { value: [...ids] };
}

const hasKey = (args: Json, key: string) => Object.prototype.hasOwnProperty.call(args, key) && args[key] !== undefined;

export const tools: ToolDef[] = [
  def(
    "create_stage",
    "Create a workflow stage; its category cannot change later",
    {
      name: str("1 to 40 characters"),
      color: str("Color as #rrggbb"),
      category: { type: "string", enum: StageCategorySchema.options, description: "backlog, not_started, in_progress, done or cancelled" },
      allowedNext,
    },
    ["name", "color", "category"],
    async ({ store, userId }, args) => {
      const { name, color, category } = args;
      const parsed = CreateStageSchema.omit({ allowedNext: true }).safeParse({ name, color, category });
      if (!parsed.success) {
        const d = describeIssue(parsed.error);
        return invalid(d.field ? `${d.field} is invalid: ${d.error}` : d.error, d.field);
      }
      let next: string[] | null | undefined;
      if (hasKey(args, "allowedNext")) {
        const picked = await pickAllowedNext(store, userId, args.allowedNext);
        if ("error" in picked) return picked.error;
        next = picked.value;
      }
      const stage = await store.createStage(userId, { ...parsed.data, ...(next === undefined ? {} : { allowedNext: next }) });
      if (stage === "bad_allowed_next") return invalid("allowedNext must list only your own stages", "allowedNext");
      return ok(stage);
    },
  ),
  def(
    "update_stage",
    "Update a stage's name, color or allowed moves; the category cannot change",
    { id: stageRef("Stage to update"), name: str("1 to 40 characters"), color: str("Color as #rrggbb"), allowedNext },
    ["id"],
    async ({ store, userId }, args) => {
      if (hasKey(args, "category")) return invalid("category cannot be changed", "category");
      const picked = await pickStage(store, userId, args.id, "id");
      if ("error" in picked) return picked.error;
      const { name, color } = args;
      const parsed = UpdateStageSchema.safeParse({ name, color });
      const patch: Json = {};
      if (hasKey(args, "name") || hasKey(args, "color")) {
        if (!parsed.success) {
          const d = describeIssue(parsed.error);
          return invalid(d.field ? `${d.field} is invalid: ${d.error}` : d.error, d.field);
        }
        Object.assign(patch, parsed.data);
      }
      if (hasKey(args, "allowedNext")) {
        const next = await pickAllowedNext(store, userId, args.allowedNext);
        if ("error" in next) return next.error;
        patch.allowedNext = next.value;
      }
      if (Object.keys(patch).length === 0) return invalid("Provide name, color and/or allowedNext");
      const stage = await store.updateStage(userId, picked.value.id, patch);
      if (stage === "not_found") return notFound("Stage not found", "id");
      if (stage === "bad_allowed_next") return invalid("allowedNext must list only your own stages", "allowedNext");
      return ok(stage);
    },
  ),
  def(
    "delete_stage",
    "Delete a stage, moving its todos to another stage; the only Done or only Not started stage cannot be deleted",
    { id: stageRef("Stage to delete"), moveTo: stageRef("Stage that receives the todos; required when the stage has todos") },
    ["id"],
    async ({ store, userId }, args) => {
      const picked = await pickStage(store, userId, args.id, "id");
      if ("error" in picked) return picked.error;
      let moveTo: string | undefined;
      if (hasKey(args, "moveTo")) {
        const target = await pickStage(store, userId, args.moveTo, "moveTo");
        if ("error" in target) return target.error;
        moveTo = target.value.id;
      }
      const result = await store.deleteStage(userId, picked.value.id, moveTo);
      if (result === true) return ok({ deleted: true });
      if (result === "not_found") return notFound("Stage not found", "id");
      if (result === "last_of_category") return toolError(409, "Cannot delete the only Done or only Not started stage", "id");
      if (result === "needs_move_to") {
        const stats = await store.getTodoStats(userId);
        const todoCount = stats.byStage.find((s) => s.stageId === picked.value.id)?.count ?? 0;
        const error = `This stage has ${todoCount} todos; pass moveTo with another stage to move them to`;
        return { content: [{ type: "text", text: JSON.stringify({ status: 409, field: "moveTo", error, todoCount }) }], isError: true };
      }
      return invalid("moveTo must be another of your stages", "moveTo");
    },
  ),
  def(
    "set_allowed_moves",
    "Set which stages a stage may move to; null allows any move, an empty list allows none; move_todo enforces it",
    { stageId: stageRef("Stage whose moves are restricted"), allowedNext },
    ["stageId", "allowedNext"],
    async ({ store, userId }, args) => {
      const picked = await pickStage(store, userId, args.stageId, "stageId");
      if ("error" in picked) return picked.error;
      if (!hasKey(args, "allowedNext")) return invalid("allowedNext is required (null for any move)", "allowedNext");
      const next = await pickAllowedNext(store, userId, args.allowedNext);
      if ("error" in next) return next.error;
      const stage = await store.updateStage(userId, picked.value.id, { allowedNext: next.value });
      if (stage === "not_found") return notFound("Stage not found", "stageId");
      if (stage === "bad_allowed_next") return invalid("allowedNext must list only your own stages", "allowedNext");
      return ok(stage);
    },
  ),
];
