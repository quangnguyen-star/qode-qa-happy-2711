import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { boolean, customType, date, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, unique } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name"),
  timezone: text("timezone"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** One row per password-reset request; only the sha256 of the emailed token is stored. */
export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("password_reset_tokens_user_id_idx").on(t.userId)],
);

export const lists = pgTable(
  "lists",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("lists_user_id_idx").on(t.userId)],
);

/** A list shared read-only with `userId` (the recipient). */
export const listShares = pgTable(
  "list_shares",
  {
    listId: text("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.listId, t.userId] }), index("list_shares_user_id_idx").on(t.userId)],
);

/** An inert invite for an email with no account at share time: no access, never converted on sign-up. */
export const listInvites = pgTable(
  "list_invites",
  {
    id: text("id").primaryKey(),
    listId: text("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [unique("list_invites_list_email_unq").on(t.listId, t.email)],
);

/** A column of a user's own workflow; `category` is fixed at creation and drives done/completed_at. */
export const stages = pgTable(
  "stages",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull(),
    position: integer("position").notNull(),
    category: text("category").notNull(),
    allowedNext: text("allowed_next").array(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("stages_user_id_idx").on(t.userId)],
);

export const todos = pgTable(
  "todos",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    done: boolean("done").notNull().default(false),
    inProgress: boolean("in_progress").notNull().default(false),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    dueDate: date("due_date"),
    startDate: date("start_date"),
    effortHours: numeric("effort_hours", { precision: 4, scale: 1 }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    note: text("note"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    listId: text("list_id").references(() => lists.id, { onDelete: "set null" }),
    stageId: text("stage_id").references(() => stages.id),
    priority: text("priority").notNull().default("none"),
  },
  (t) => [index("todos_user_id_idx").on(t.userId), index("todos_list_id_idx").on(t.listId), index("todos_tags_idx").using("gin", t.tags)],
);

export const todoAttachments = pgTable(
  "todo_attachments",
  {
    id: text("id").primaryKey(),
    todoId: text("todo_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("todo_attachments_todo_id_idx").on(t.todoId)],
);

/** Short-lived public download links for attachments; only the hash of the token is stored. */
export const attachmentLinks = pgTable(
  "attachment_links",
  {
    tokenHash: text("token_hash").primaryKey(),
    attachmentId: text("attachment_id")
      .notNull()
      .references(() => todoAttachments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("attachment_links_expires_at_idx").on(t.expiresAt)],
);

/** A user's private annotation on one of their todos, one per (user, todo, view). */
export const todoAnnotations = pgTable(
  "todo_annotations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    todoId: text("todo_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),
    view: text("view").notNull(),
    body: text("body").notNull(),
    source: text("source").notNull().default("user"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("todo_annotations_user_todo_view_uniq").on(t.userId, t.todoId, t.view), index("todo_annotations_user_view_idx").on(t.userId, t.view)],
);

/** A personal API key; only the sha256 of the token is stored, `prefix` is its first 8 characters. */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    prefix: text("prefix").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("api_keys_user_id_idx").on(t.userId)],
);

/** A note added to a todo by its owner or on their behalf (`source` "claude" for MCP). */
export const todoNotes = pgTable(
  "todo_notes",
  {
    id: text("id").primaryKey(),
    todoId: text("todo_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    source: text("source").notNull().default("claude"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("todo_notes_todo_id_idx").on(t.todoId)],
);

/** A comment on a todo by its owner or on their behalf (`source` "claude" for MCP). */
export const todoComments = pgTable(
  "todo_comments",
  {
    id: text("id").primaryKey(),
    todoId: text("todo_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    source: text("source").notNull().default("user"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
  },
  (t) => [index("todo_comments_todo_id_idx").on(t.todoId)],
);

/** One logged change to a todo; `data` carries the kind-specific from/to values. */
export const todoEvents = pgTable(
  "todo_events",
  {
    id: text("id").primaryKey(),
    todoId: text("todo_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    source: text("source").notNull().default("user"),
    data: jsonb("data").notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("todo_events_todo_id_created_at_idx").on(t.todoId, t.createdAt)],
);

/** A checklist item under a todo; ticking them never changes the todo's done flag or stage. */
export const todoSubtasks = pgTable(
  "todo_subtasks",
  {
    id: text("id").primaryKey(),
    todoId: text("todo_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    done: boolean("done").notNull().default(false),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("todo_subtasks_todo_id_idx").on(t.todoId)],
);

/** A named, per-user combination of list filters and sort order; names are unique per user ignoring case. */
export const savedFilters = pgTable(
  "saved_filters",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    filter: jsonb("filter").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("saved_filters_user_name_uniq").on(t.userId, sql`lower(${t.name})`)],
);

/** Per-user look and feel; the custom wallpaper's WebP bytes live here, with the seed colour the client themes from. */
export const userAppearance = pgTable("user_appearance", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  style: text("style").notNull().default("solid"),
  wallpaper: text("wallpaper").notNull().default("dusk"),
  blur: boolean("blur").notNull().default(true),
  mode: text("mode").notNull().default("dark"),
  theme: text("theme"),
  seed: text("seed"),
  customWebp: bytea("custom_webp"),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
});

// Zod schemas derived from the tables — keeps DB and validation in lockstep.
export const insertUserSchema = createInsertSchema(users);
export const selectUserSchema = createSelectSchema(users);
export const insertTodoSchema = createInsertSchema(todos);
export const selectTodoSchema = createSelectSchema(todos);
