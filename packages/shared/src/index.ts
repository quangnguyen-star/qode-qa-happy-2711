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

export const UserSchema = z.object({ id: z.string(), email: z.string(), displayName: z.string().nullable() });
export type User = z.infer<typeof UserSchema>;

export const UpdateProfileSchema = z.object({ displayName: z.string().trim().min(1).max(50) });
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

export const TodoStatusSchema = z.enum(["todo", "in_progress", "done"]);
export type TodoStatus = z.infer<typeof TodoStatusSchema>;

export const NoteSourceSchema = z.enum(["user", "claude"]);
export type NoteSource = z.infer<typeof NoteSourceSchema>;

export const TodoNoteSchema = z.object({
  id: z.string(),
  body: z.string(),
  source: NoteSourceSchema,
  createdAt: z.string(),
});
export type TodoNote = z.infer<typeof TodoNoteSchema>;

export const TodoSchema = z.object({
  id: z.string(),
  title: z.string(),
  done: z.boolean(),
  status: TodoStatusSchema.default("todo"),
  position: z.number(),
  createdAt: z.string(),
  dueDate: DueDate.nullable(),
  startDate: DueDate.nullable(),
  effortHours: z.number().nullable(),
  endDate: DueDate.nullable(),
  listId: z.string().nullable(),
  note: NoteSchema.nullable(),
  tags: z.array(z.string()).default([]),
  attachments: z.array(AttachmentSchema).optional(),
  notes: z.array(TodoNoteSchema).optional(),
});
export type Todo = z.infer<typeof TodoSchema>;

export const TodoStatsSchema = z.object({
  counts: z.object({ todo: z.number().int(), inProgress: z.number().int(), done: z.number().int(), total: z.number().int() }),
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
    status: TodoStatusSchema.optional(),
  })
  .refine(startNotAfterDue, START_AFTER_DUE);
export type CreateTodo = z.infer<typeof CreateTodoSchema>;

export const UpdateTodoSchema = z
  .object({
    done: z.boolean().optional(),
    dueDate: DueDate.nullable().optional(),
    startDate: DueDate.nullable().optional(),
    effortHours: EffortHours.nullable().optional(),
    listId: z.string().nullable().optional(),
    note: NoteSchema.nullable().optional(),
    tags: TagsSchema.optional(),
    status: TodoStatusSchema.optional(),
  })
  .refine(
    (v) => v.done !== undefined || v.dueDate !== undefined || v.startDate !== undefined || v.effortHours !== undefined || v.listId !== undefined || v.note !== undefined || v.tags !== undefined || v.status !== undefined,
    "Provide done, dueDate, startDate, effortHours, listId, note, tags and/or status",
  )
  .refine(startNotAfterDue, START_AFTER_DUE);
export type UpdateTodo = z.infer<typeof UpdateTodoSchema>;

export const MoveTodosSchema = z.object({
  status: TodoStatusSchema,
  orderedIds: z
    .array(z.string())
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, "orderedIds must not contain duplicates"),
});
export type MoveTodos = z.infer<typeof MoveTodosSchema>;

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

export const ListShareSchema = z.object({ userId: z.string(), email: z.string() });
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
