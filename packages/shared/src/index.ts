import { z } from "zod";

/**
 * The shared contract. Both the API and the web client import these schemas,
 * so request/response shapes stay in sync without a codegen step.
 */
export const HealthSchema = z.object({ status: z.string() });
export type Health = z.infer<typeof HealthSchema>;

export const CredentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});
export type Credentials = z.infer<typeof CredentialsSchema>;

export const UserSchema = z.object({ id: z.string(), email: z.string(), displayName: z.string().nullable(), timezone: z.string().nullable() });
export type User = z.infer<typeof UserSchema>;

export const UpdateProfileSchema = z
  .object({ displayName: z.string().trim().min(1).max(50).optional(), timezone: z.string().min(1).max(100).nullable().optional() })
  .refine((v) => v.displayName !== undefined || v.timezone !== undefined);
export type UpdateProfile = z.infer<typeof UpdateProfileSchema>;

export const DueDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Invalid calendar date");

export const NoteSchema = z.string().max(2000);

export const TagSchema = z.string().trim().toLowerCase().min(1).max(30);
export const TagsSchema = z
  .array(TagSchema)
  .max(10)
  .transform((tags) => [...new Set(tags)]);

export const AttachmentSchema = z.object({
  id: z.string(),
  contentType: z.enum(["image/png", "image/jpeg"]),
  size: z.number().int(),
  createdAt: z.string(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

export const StageCategorySchema = z.enum(["backlog", "not_started", "in_progress", "done", "cancelled"]);
export type StageCategory = z.infer<typeof StageCategorySchema>;

export const StageSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  position: z.number().int(),
  category: StageCategorySchema,
  allowedNext: z.array(z.string()).nullable(),
});
export type Stage = z.infer<typeof StageSchema>;

const StageName = z.string().trim().min(1).max(40);
const StageColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const AllowedNext = z.array(z.string()).nullable();

export const CreateStageSchema = z.object({
  name: StageName,
  color: StageColor,
  category: StageCategorySchema,
  allowedNext: AllowedNext.optional(),
});
export type CreateStage = z.infer<typeof CreateStageSchema>;

/** The category is fixed at creation, so it is not accepted here. */
export const UpdateStageSchema = z
  .object({ name: StageName.optional(), color: StageColor.optional(), allowedNext: AllowedNext.optional() })
  .strict()
  .refine((v) => v.name !== undefined || v.color !== undefined || v.allowedNext !== undefined, "Provide name, color and/or allowedNext");
export type UpdateStage = z.infer<typeof UpdateStageSchema>;

export const ReorderStagesSchema = z.object({
  orderedIds: z
    .array(z.string())
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, "orderedIds must not contain duplicates"),
});
export type ReorderStages = z.infer<typeof ReorderStagesSchema>;

/** The stages every user starts with, in order. */
export const DEFAULT_STAGES: { name: string; color: string; category: StageCategory }[] = [
  { name: "To do", color: "#9ca3af", category: "not_started" },
  { name: "In progress", color: "#3b82f6", category: "in_progress" },
  { name: "Done", color: "#22c55e", category: "done" },
];

/** The one refusal message used by every surface (HTTP, MCP, web) for a disallowed move. */
export const moveRefusal = (from: string, to: string, allowed: string[]) =>
  `Moving from "${from}" to "${to}" is not allowed. Allowed moves from "${from}": ${allowed.length > 0 ? allowed.join(", ") : "none"}.`;

/** Null when a todo may move from `from` to `to`; otherwise the refusal message. Staying in the same stage is always allowed. */
export const stageMoveRefusal = (from: Stage, to: Stage, all: Stage[]): string | null => {
  if (from.id === to.id || from.allowedNext === null || from.allowedNext.includes(to.id)) return null;
  const allowed = from.allowedNext.flatMap((id) => all.find((s) => s.id === id)?.name ?? []);
  return moveRefusal(from.name, to.name, allowed);
};

export const TodoStageSchema = z.object({ id: z.string(), name: z.string(), color: z.string(), category: StageCategorySchema });
export type TodoStage = z.infer<typeof TodoStageSchema>;

export const NoteSourceSchema = z.enum(["user", "claude"]);
export type NoteSource = z.infer<typeof NoteSourceSchema>;

export const TodoNoteSchema = z.object({
  id: z.string(),
  body: z.string(),
  source: NoteSourceSchema,
  createdAt: z.string(),
});
export type TodoNote = z.infer<typeof TodoNoteSchema>;

export const PrioritySchema = z.enum(["urgent", "high", "medium", "low", "none"]);
export type Priority = z.infer<typeof PrioritySchema>;

export const SortKeySchema = z.enum(["priority", "dueDate", "endDate", "createdAt", "title"]);
export type SortKey = z.infer<typeof SortKeySchema>;

export const SortDirSchema = z.enum(["asc", "desc"]);
export type SortDir = z.infer<typeof SortDirSchema>;

export const SubtaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  done: z.boolean(),
  position: z.number().int(),
});
export type Subtask = z.infer<typeof SubtaskSchema>;

export const MAX_SUBTASKS = 50;

export const CreateSubtaskSchema = z.object({ title: z.string().trim().min(1).max(200) });
export type CreateSubtask = z.infer<typeof CreateSubtaskSchema>;

export const UpdateSubtaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    done: z.boolean().optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((v) => v.title !== undefined || v.done !== undefined || v.position !== undefined, "Provide title, done and/or position");
export type UpdateSubtask = z.infer<typeof UpdateSubtaskSchema>;

export const TodoSchema = z.object({
  id: z.string(),
  title: z.string(),
  done: z.boolean(),
  stageId: z.string(),
  stage: TodoStageSchema,
  position: z.number(),
  createdAt: z.string(),
  dueDate: DueDate.nullable(),
  startDate: DueDate.nullable(),
  effortHours: z.number().nullable(),
  endDate: DueDate.nullable(),
  listId: z.string().nullable(),
  note: NoteSchema.nullable(),
  tags: z.array(z.string()).default([]),
  priority: PrioritySchema.default("none"),
  subtasks: z.array(SubtaskSchema).optional(),
  subtaskCount: z.number().int().default(0),
  subtasksDone: z.number().int().default(0),
  attachments: z.array(AttachmentSchema).optional(),
  notes: z.array(TodoNoteSchema).optional(),
});
export type Todo = z.infer<typeof TodoSchema>;

export const COMMENT_MAX = 2000;

export const CommentSchema = z.object({
  id: z.string(),
  body: z.string().min(1).max(COMMENT_MAX),
  source: NoteSourceSchema,
  createdAt: z.string(),
  editedAt: z.string().nullable(),
});
export type Comment = z.infer<typeof CommentSchema>;

export const CommentBodySchema = z.object({ body: z.string().trim().min(1).max(COMMENT_MAX) });
export type CommentBody = z.infer<typeof CommentBodySchema>;

export const ActivityKindSchema = z.enum(["created", "stage_moved", "done", "reopened", "priority_changed", "dates_changed", "effort_changed", "subtask_ticked", "tags_changed", "list_changed", "attachment_added", "attachment_removed"]);
export type ActivityKind = z.infer<typeof ActivityKindSchema>;

export const ActivitySchema = z.object({
  id: z.string(),
  kind: ActivityKindSchema,
  source: NoteSourceSchema,
  createdAt: z.string(),
  data: z.record(z.string(), z.unknown()),
});
export type Activity = z.infer<typeof ActivitySchema>;

export const ThreadItemSchema = z.discriminatedUnion("type", [
  CommentSchema.extend({ type: z.literal("comment") }),
  ActivitySchema.extend({ type: z.literal("activity") }),
]);
export type ThreadItem = z.infer<typeof ThreadItemSchema>;

export const TodoDetailSchema = TodoSchema.extend({
  annotationCount: z.number().int(),
  access: z.enum(["owner", "shared"]),
});
export type TodoDetail = z.infer<typeof TodoDetailSchema>;

export const TodoStatsSchema = z.object({
  counts: z.object({
    byCategory: z.object({
      backlog: z.number().int(),
      notStarted: z.number().int(),
      inProgress: z.number().int(),
      done: z.number().int(),
      cancelled: z.number().int(),
    }),
    total: z.number().int(),
  }),
  byStage: z.array(
    z.object({ stageId: z.string(), name: z.string(), color: z.string(), category: StageCategorySchema, count: z.number().int() }),
  ),
  completionPercent: z.number().int(),
  overdue: z.number().int(),
  completedPerDay: z.array(z.object({ date: z.string(), count: z.number().int() })),
  effort: z.object({ planned: z.number(), done: z.number() }),
  lateCount: z.number().int(),
});
export type TodoStats = z.infer<typeof TodoStatsSchema>;

export const START_AFTER_DUE = "Expected end must not be before start date";
export const EFFORT_INVALID = "Effort must be between 0 and 999 hours";

/** 0-999 with at most one decimal; checked on the tenths so floating point (0.3 is not a multiple of 0.1 in binary) cannot reject valid input. */
export const EffortHours = z
  .number()
  .min(0)
  .max(999)
  .refine((n) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-6, "At most one decimal");

const startNotAfterDue = (v: { startDate?: string | null; dueDate?: string | null }) =>
  !v.startDate || !v.dueDate || v.startDate <= v.dueDate;

export const CreateTodoSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    dueDate: DueDate.nullable().optional(),
    startDate: DueDate.nullable().optional(),
    effortHours: EffortHours.nullable().optional(),
    listId: z.string().nullable().optional(),
    note: NoteSchema.nullable().optional(),
    tags: TagsSchema.optional(),
    stageId: z.string().optional(),
    priority: PrioritySchema.optional(),
  })
  .refine(startNotAfterDue, START_AFTER_DUE);
export type CreateTodo = z.infer<typeof CreateTodoSchema>;

export const UpdateTodoSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    done: z.boolean().optional(),
    dueDate: DueDate.nullable().optional(),
    startDate: DueDate.nullable().optional(),
    effortHours: EffortHours.nullable().optional(),
    listId: z.string().nullable().optional(),
    note: NoteSchema.nullable().optional(),
    tags: TagsSchema.optional(),
    stageId: z.string().optional(),
    priority: PrioritySchema.optional(),
  })
  .refine(
    (v) => v.title !== undefined || v.done !== undefined || v.priority !== undefined || v.dueDate !== undefined || v.startDate !== undefined || v.effortHours !== undefined || v.listId !== undefined || v.note !== undefined || v.tags !== undefined || v.stageId !== undefined,
    "Provide title, done, priority, dueDate, startDate, effortHours, listId, note, tags and/or stageId",
  )
  .refine(startNotAfterDue, START_AFTER_DUE);
export type UpdateTodo = z.infer<typeof UpdateTodoSchema>;

export const MoveTodosSchema = z.object({
  stageId: z.string(),
  orderedIds: z
    .array(z.string())
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, "orderedIds must not contain duplicates"),
});
export type MoveTodos = z.infer<typeof MoveTodosSchema>;

export const SavedFilterBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  tags: TagsSchema,
  q: z.string().trim().max(200),
  priority: z.array(PrioritySchema).max(5),
  stageCategory: z.array(StageCategorySchema).max(5),
  sortBy: SortKeySchema,
  sortDir: SortDirSchema,
});

export const SavedFilterSchema = SavedFilterBodySchema.extend({ id: z.string() });
export type SavedFilter = z.infer<typeof SavedFilterSchema>;

export const CreateSavedFilterSchema = SavedFilterBodySchema;
export type CreateSavedFilter = z.infer<typeof CreateSavedFilterSchema>;

export const UpdateSavedFilterSchema = z.object({ name: z.string().trim().min(1).max(60) });
export type UpdateSavedFilter = z.infer<typeof UpdateSavedFilterSchema>;

export const ListSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  shareCount: z.number().int(),
});
export type List = z.infer<typeof ListSchema>;

export const SharedListSchema = z.object({ id: z.string(), name: z.string(), ownerEmail: z.string() });
export type SharedList = z.infer<typeof SharedListSchema>;

export const CreateListSchema = z.object({ name: z.string().trim().min(1).max(60) });
export type CreateList = z.infer<typeof CreateListSchema>;

export const ShareListSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export type ShareList = z.infer<typeof ShareListSchema>;

export const ListShareSchema = z.object({ id: z.string(), email: z.string() });
export type ListShare = z.infer<typeof ListShareSchema>;

export const AnnotationViewSchema = z.enum(["list", "board", "timeline", "progress"]);
export type AnnotationView = z.infer<typeof AnnotationViewSchema>;

export const AnnotationSchema = z.object({
  id: z.string(),
  todoId: z.string(),
  view: AnnotationViewSchema,
  body: z.string(),
  source: NoteSourceSchema.default("user"),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Annotation = z.infer<typeof AnnotationSchema>;

export const AnnotationBodySchema = z.string().trim().min(1).max(500);

export const ApiKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type ApiKey = z.infer<typeof ApiKeySchema>;

export const CreateApiKeySchema = z.object({ name: z.string().trim().min(1).max(60) });
export type CreateApiKey = z.infer<typeof CreateApiKeySchema>;
