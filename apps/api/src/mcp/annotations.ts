import { AnnotationBodySchema, AnnotationViewSchema } from "@scaffold/shared";
import { notFound, ok, toolError } from "./errors";
import type { ToolDef } from "./registry";

const str = (description: string) => ({ type: "string", description });
const view = { type: "string", enum: AnnotationViewSchema.options, description: "Which view the annotation appears on" };
const requiredId = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
const VIEW_INVALID = "view must be list, board, timeline or progress";

export const tools: ToolDef[] = [
  {
    name: "list_annotations",
    description: "List your annotations on one view",
    parameters: { type: "object", properties: { view }, required: ["view"] },
    handler: async ({ store, userId }, args) => {
      const parsed = AnnotationViewSchema.safeParse(args.view);
      if (!parsed.success) return toolError(400, VIEW_INVALID, "view");
      return ok(await store.listAnnotations(userId, parsed.data));
    },
  },
  {
    name: "update_annotation",
    description: "Set the annotation on a todo for one view, saved as written by Claude",
    parameters: { type: "object", properties: { todoId: str("Todo id"), view, body: str("1 to 500 characters") }, required: ["todoId", "view", "body"] },
    handler: async ({ store, userId }, args) => {
      const todoId = requiredId(args.todoId);
      if (!todoId) return toolError(400, "todoId is required", "todoId");
      const parsedView = AnnotationViewSchema.safeParse(args.view);
      if (!parsedView.success) return toolError(400, VIEW_INVALID, "view");
      const body = AnnotationBodySchema.safeParse(args.body);
      if (!body.success) return toolError(400, "body must be between 1 and 500 characters", "body");
      const annotation = await store.upsertAnnotation(userId, todoId, parsedView.data, body.data, "claude");
      return annotation ? ok(annotation) : notFound();
    },
  },
  {
    name: "delete_annotation",
    description: "Delete the annotation on a todo for one view",
    parameters: { type: "object", properties: { todoId: str("Todo id"), view }, required: ["todoId", "view"] },
    handler: async ({ store, userId }, args) => {
      const todoId = requiredId(args.todoId);
      if (!todoId) return toolError(400, "todoId is required", "todoId");
      const parsedView = AnnotationViewSchema.safeParse(args.view);
      if (!parsedView.success) return toolError(400, VIEW_INVALID, "view");
      return (await store.deleteAnnotation(userId, todoId, parsedView.data)) ? ok({ deleted: true }) : notFound("Annotation not found");
    },
  },
];
