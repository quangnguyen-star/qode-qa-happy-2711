import { createHash, randomBytes, randomUUID } from "node:crypto";
import pino from "pino";
import { and, arrayContains, asc, count, desc, eq, ilike, inArray, isNull, ne, sql } from "drizzle-orm";
import { apiKeys, attachmentLinks, db, listInvites, listShares, lists, passwordResetTokens, savedFilters, sessions, stages, todoAnnotations, todoComments, todoEvents, todoNotes, todoAttachments, todoSubtasks, todos, userAppearance, users } from "@scaffold/db";
import { DEFAULT_STAGES, MAX_SUBTASKS, stageMoveRefusal, type Activity, type ActivityKind, type Annotation, type AnnotationView, type Comment, type ApiKey, type Attachment, type CreateSavedFilter, type CreateStage, type NoteSource, type Priority, type SavedFilter, type SortDir, type SortKey, type Subtask, type UpdateSubtask, type Stage, type StageCategory, type ThreadItem, type TodoDetail, type TodoNote, type List, type ListShare, type SharedList, type Todo, type TodoStats, type UpdateStage, type User } from "@scaffold/shared";

export const MAX_ATTACHMENTS = 3;
export const ATTACHMENT_LINK_TTL_MS = 10 * 60 * 1000;

export interface TodoFilter {
  listId?: string;
  tags?: string[];
  q?: string;
  /** Any of these priorities; empty means no filter. */
  priority?: Priority[];
  /** Any of these stage categories; empty means no filter. */
  stageCategory?: StageCategory[];
  /** Defaults to createdAt. */
  sortBy?: SortKey;
  /** Defaults to desc for createdAt and asc for every other key. */
  sortDir?: SortDir;
}

export const defaultSortDir = (sortBy: SortKey | undefined): SortDir => (sortBy === undefined || sortBy === "createdAt" ? "desc" : "asc");

/** Escapes LIKE wildcards and the escape character so `q` matches literally. */
export const escapeLike = (q: string) => q.replace(/[\\%_]/g, "\\$&");

/** Who made a write: the user in the app, or Claude through MCP. */
/** `name` labels an attachment in its activity event; it defaults to image.png / image.jpg. */
export type WriteOptions = { source?: NoteSource; name?: string };

const NOTE_MAX_LENGTH = 2000;

/** A new description would not fit under the 2000 character cap; nothing was written. */
export const NOTE_TOO_LONG = "Adding this note would make the description longer than 2000 characters";

export type AddSubtaskResult = Subtask | "not_found" | "limit";

export const APPEARANCE_STYLES = ["solid", "glass", "material", "terminal"] as const;
export const APPEARANCE_WALLPAPERS = ["larch", "dusk", "blush", "mist", "nebula", "dunes", "neon", "alpine", "custom"] as const;
export const APPEARANCE_MODES = ["dark", "light", "auto"] as const;
export type Appearance = {
  style: (typeof APPEARANCE_STYLES)[number];
  wallpaper: (typeof APPEARANCE_WALLPAPERS)[number];
  blur: boolean;
  mode: (typeof APPEARANCE_MODES)[number];
  /** One of the THEMES keys in appearance.ts, or null when none was chosen. */
  theme: string | null;
  seed: string | null;
  /** Changes with every upload so the immutable wallpaper URL can be cached forever. Null unless the wallpaper is custom. */
  customVersion: number | null;
};
export type AppearancePatch = Partial<Pick<Appearance, "style" | "wallpaper" | "blur" | "mode" | "theme">>;
export const DEFAULT_APPEARANCE: Appearance = { style: "solid", wallpaper: "dusk", blur: true, mode: "dark", theme: "dusk-solid", seed: null, customVersion: null };

export type SavedFilterResult = SavedFilter | "duplicate";

export type AddAttachmentResult = Attachment | "not_found" | "limit";

/** Failures of a stage write; the router maps each to an HTTP status. */
export type StageError = "not_found" | "last_of_category" | "needs_move_to" | "bad_move_to" | "bad_allowed_next";

export interface UserRecord extends User {
  passwordHash: string;
}

/** Persistence seam for auth and todos; the Drizzle implementation is the default, tests inject a fake. */
export interface Store {
  createUser(email: string, passwordHash: string): Promise<User | null>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  createSession(tokenHash: string, userId: string, expiresAt: Date): Promise<void>;
  findSessionUser(tokenHash: string): Promise<{ user: User; expiresAt: Date } | null>;
  deleteSession(tokenHash: string): Promise<void>;
  /** Deletes every session of the user except `keepTokenHash` (all of them when omitted). */
  deleteSessionsExcept(userId: string, keepTokenHash?: string): Promise<void>;
  setPassword(userId: string, passwordHash: string): Promise<void>;
  createResetToken(tokenHash: string, userId: string, expiresAt: Date): Promise<void>;
  /** Marks an unused, unexpired token used and returns its user id; null for an unknown, used or expired token. */
  consumeResetToken(tokenHash: string): Promise<string | null>;
  /** Removes the user and, through the foreign keys, everything they own (todos, lists, shares, API keys, sessions). */
  deleteUser(userId: string): Promise<void>;
  /** Saves whichever of `displayName` / `timezone` (IANA name, null = UTC) is present and returns the user. */
  updateProfile(userId: string, patch: { displayName?: string; timezone?: string | null }): Promise<User>;
  /**
   * Filters AND together: `tags` are all required (normalised), `q` is a literal case-insensitive title substring, `priority` and `stageCategory` are any-of.
   * Sorted server side: priority urgent>high>medium>low>none (asc = urgent first), missing dueDate/endDate always last, ties by createdAt desc then id. No row cap.
   */
  listTodos(userId: string, opts?: TodoFilter): Promise<Todo[]>;
  /** The user's distinct tags, sorted. */
  listTags(userId: string): Promise<string[]>;
  /** Creates the user's default stages and assigns every todo without one; idempotent. Called implicitly by every stage and todo read/write. */
  ensureWorkflow(userId: string): Promise<void>;
  /** The user's stages ordered by position; provisions the defaults on first access. */
  listStages(userId: string): Promise<Stage[]>;
  /** "bad_allowed_next" when `allowedNext` names a stage that is not the user's. */
  createStage(userId: string, input: CreateStage): Promise<Stage | "bad_allowed_next">;
  /** The category cannot change. */
  updateStage(userId: string, id: string, patch: UpdateStage): Promise<Stage | "not_found" | "bad_allowed_next">;
  /** "not_found" unless `orderedIds` is exactly the user's stage ids. */
  reorderStages(userId: string, orderedIds: string[]): Promise<Stage[] | "not_found">;
  /**
   * "last_of_category" for the only Done or Not started stage; "needs_move_to" when todos exist and `moveTo` is missing;
   * "bad_move_to" unless `moveTo` is another of the user's stages. Moved todos follow the target category's done/end-date rules.
   */
  deleteStage(userId: string, id: string, moveTo?: string): Promise<true | StageError>;
  /** Case-insensitive name, or id; "ambiguous" when several stages share the name. */
  resolveStage(userId: string, nameOrId: string): Promise<Stage | "ambiguous" | null>;
  /** Null when `listId` or `stageId` is not the user's; the todo starts in the lowest-position Not started stage by default. */
  createTodo(
    userId: string,
    title: string,
    dueDate?: string | null,
    listId?: string | null,
    note?: string | null,
    tags?: string[],
    stageId?: string,
    startDate?: string | null,
    effortHours?: number | null,
    priority?: Priority,
    opts?: WriteOptions,
  ): Promise<Todo | null>;
  /**
   * Null when the todo, a target `listId` or a target `stageId` is not the user's; "start_after_due" when the merged dates are out of order;
   * `{ refused }` (the message) when the stage's allowedNext forbids the move. `done` true/false moves to the first Done / Not started stage.
   */
  updateTodo(
    userId: string,
    id: string,
    patch: { done?: boolean; dueDate?: string | null; startDate?: string | null; effortHours?: number | null; listId?: string | null; note?: string | null; tags?: string[]; stageId?: string; title?: string; priority?: Priority },
    opts?: WriteOptions,
  ): Promise<Todo | "start_after_due" | { refused: string } | null>;
  /** Sets the stage and position=index for each id, atomically. Null (and no change) when any id or the stage is not the user's; `{ refused }` when a move is disallowed. */
  moveTodos(userId: string, stageId: string, orderedIds: string[], opts?: WriteOptions): Promise<Todo[] | null | { refused: string }>;
  deleteTodo(userId: string, id: string): Promise<boolean>;
  /** Aggregates over all of the user's todos; days are in the user's saved timezone (UTC when none) and `completedPerDay` is the last 14, oldest first, zero-filled. */
  getTodoStats(userId: string): Promise<TodoStats>;
  /** "not_found" unless the todo is the user's; "limit" when it already has MAX_ATTACHMENTS (checked atomically). */
  addAttachment(
    userId: string,
    todoId: string,
    contentType: Attachment["contentType"],
    data: Buffer,
    opts?: WriteOptions,
  ): Promise<AddAttachmentResult>;
  /** Null unless the attachment belongs to one of the user's own todos. */
  getAttachment(
    userId: string,
    todoId: string,
    attId: string,
  ): Promise<{ contentType: Attachment["contentType"]; data: Buffer } | null>;
  removeAttachment(userId: string, todoId: string, attId: string, opts?: WriteOptions): Promise<boolean>;
  /** A random single-use-ish token (only its hash is stored) for the public download route; null unless the attachment is the user's. Prunes expired links. */
  createAttachmentLink(userId: string, todoId: string, attId: string): Promise<{ token: string; expiresAt: string } | null>;
  /** The image behind an unexpired token; null when unknown or expired. */
  resolveAttachmentLink(token: string): Promise<{ contentType: Attachment["contentType"]; data: Buffer } | null>;
  /** The user's own annotations for one view. */
  listAnnotations(userId: string, view: AnnotationView): Promise<Annotation[]>;
  /** Creates or updates the single annotation for (user, todo, view). Null unless the todo is the user's. */
  upsertAnnotation(userId: string, todoId: string, view: AnnotationView, body: string, source?: NoteSource): Promise<Annotation | null>;
  deleteAnnotation(userId: string, todoId: string, view: AnnotationView): Promise<boolean>;
  /** Null unless the todo is the user's; ordered by position. */
  listSubtasks(userId: string, todoId: string): Promise<Subtask[] | null>;
  /** "not_found" unless the todo is the user's; "limit" at MAX_SUBTASKS (checked atomically). Appended at the end. Never touches the todo's done flag or stage. */
  addSubtask(userId: string, todoId: string, title: string): Promise<AddSubtaskResult>;
  /** Null unless the subtask is on the user's todo. A `position` change moves it there (clamped) and renumbers its siblings contiguously from 0. */
  updateSubtask(userId: string, todoId: string, subtaskId: string, patch: UpdateSubtask, opts?: WriteOptions): Promise<Subtask | null>;
  /** Siblings are renumbered contiguously. */
  deleteSubtask(userId: string, todoId: string, subtaskId: string): Promise<boolean>;
  /** Defaults when the user has no row. */
  getAppearance(userId: string): Promise<Appearance>;
  /** Choosing a preset wallpaper drops any custom image and seed. */
  setAppearance(userId: string, patch: AppearancePatch): Promise<Appearance>;
  /** Bytes plus seed make the wallpaper custom; null resets to the default preset. */
  setWallpaper(userId: string, upload: { webp: Buffer; seed: string } | null): Promise<Appearance>;
  /** The custom image, or null when the user has none. */
  getWallpaper(userId: string): Promise<Buffer | null>;
  /** Newest first. */
  listSavedFilters(userId: string): Promise<SavedFilter[]>;
  /** "duplicate" when the user already has a filter with that name, ignoring case. */
  createSavedFilter(userId: string, input: CreateSavedFilter): Promise<SavedFilterResult>;
  /** Null unless the filter is the user's; "duplicate" when another of their filters has the name. */
  renameSavedFilter(userId: string, id: string, name: string): Promise<SavedFilterResult | null>;
  deleteSavedFilter(userId: string, id: string): Promise<boolean>;
  /** Case-insensitive, within the user's own filters. */
  findSavedFilterByName(userId: string, name: string): Promise<SavedFilter | null>;
  /** Stores only the hash; the caller keeps the plaintext token. */
  createApiKey(userId: string, name: string, tokenHash: string, prefix: string): Promise<ApiKey>;
  /** Active keys only, newest first. */
  listApiKeys(userId: string): Promise<ApiKey[]>;
  /** False when the key is not the user's or is already revoked. */
  revokeApiKey(userId: string, id: string): Promise<boolean>;
  /** Null for an unknown or revoked key; stamps last_used_at. */
  findApiKeyUser(tokenHash: string): Promise<User | null>;
  /**
   * Null unless the todo is the user's. Appends `body` to the description after a blank line (the todo's note, capped at 2000 characters);
   * throws an Error with NOTE_TOO_LONG, changing nothing, when the result would exceed the cap. The legacy todo_notes table is no longer written.
   */
  addTodoNote(userId: string, todoId: string, body: string, source: NoteSource): Promise<TodoNote | null>;
  /** The todo for its owner or a recipient of its list; null otherwise. `annotationCount` is the owner's own and 0 for recipients. */
  getTodoDetail(userId: string, todoId: string): Promise<TodoDetail | null>;
  /** Comments (legacy notes as read-only claude comments) and activity, newest first, no cap; null unless owner or recipient. */
  listThread(userId: string, todoId: string): Promise<ThreadItem[] | null>;
  /** Null unless the todo is the user's. */
  addComment(userId: string, todoId: string, body: string, source?: NoteSource): Promise<Comment | null>;
  /** Null unless the comment is the user's own on that todo; stamps editedAt. */
  updateComment(userId: string, todoId: string, commentId: string, body: string): Promise<Comment | null>;
  /** False unless the comment is the user's own on that todo. */
  deleteComment(userId: string, todoId: string, commentId: string): Promise<boolean>;
  listLists(userId: string): Promise<List[]>;
  createList(userId: string, name: string): Promise<List>;
  renameList(userId: string, id: string, name: string): Promise<List | null>;
  /** Todos in the list keep existing with listId null; shares are removed. */
  deleteList(userId: string, id: string): Promise<boolean>;
  /** Null unless `userId` owns the list. */
  listShares(userId: string, listId: string): Promise<ListShare[] | null>;
  /** False unless `userId` owns the list. Re-adding an existing recipient succeeds. */
  addShare(userId: string, listId: string, recipientId: string): Promise<boolean>;
  /** Stores an inert invite (email only, no access) for an email without an account. */
  addInvite(userId: string, listId: string, email: string): Promise<boolean>;
  /** `recipientId` is a share's user id or an invite's id. */
  removeShare(userId: string, listId: string, recipientId: string): Promise<boolean>;
  listSharedLists(userId: string): Promise<SharedList[]>;
  /** Null unless `userId` is a recipient of the list. */
  listSharedTodos(userId: string, listId: string): Promise<Todo[] | null>;
}

export const STATS_DAYS = 14;

/** Completion stamp for a write into a stage of `category`: kept when the todo is already done, cleared when the stage is not Done. */
const completedAtFor = (category: StageCategory) =>
  category === "done" ? sql`case when ${todos.done} then ${todos.completedAt} else now() end` : null;

/** Effort as a typed numeric parameter; Postgres stores numeric(4,1) and hands it back as a string. */
const effortParam = (hours: number | null | undefined) =>
  hours == null ? hours : sql`${hours.toFixed(1)}::numeric(4,1)`;

function toStage(row: typeof stages.$inferSelect): Stage {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    position: row.position,
    category: row.category as StageCategory,
    allowedNext: row.allowedNext ?? null,
  };
}

const PRIORITIES: readonly Priority[] = ["urgent", "high", "medium", "low", "none"];
const toPriority = (value: string): Priority => (PRIORITIES as readonly string[]).includes(value) ? (value as Priority) : "none";

function toSubtask(row: typeof todoSubtasks.$inferSelect): Subtask {
  return { id: row.id, title: row.title, done: row.done, position: row.position };
}

export function toAppearance(row: typeof userAppearance.$inferSelect | undefined): Appearance {
  if (!row) return { ...DEFAULT_APPEARANCE };
  const custom = row.wallpaper === "custom" && row.customWebp !== null;
  return {
    style: row.style as Appearance["style"],
    wallpaper: (row.wallpaper === "forest" ? "mist" : row.wallpaper) as Appearance["wallpaper"],
    blur: row.blur,
    mode: row.mode as Appearance["mode"],
    theme: row.theme,
    seed: custom ? row.seed : null,
    customVersion: custom ? (row.updatedAt?.getTime() ?? 0) : null,
  };
}

type SavedFilterJson = Omit<SavedFilter, "id" | "name">;

function toSavedFilter(row: typeof savedFilters.$inferSelect): SavedFilter {
  return { ...(row.filter as SavedFilterJson), id: row.id, name: row.name };
}

/** The user's saved IANA timezone, UTC when none is saved. */
async function zoneOf(userId: string): Promise<string> {
  const [row] = await db.select({ timezone: users.timezone }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.timezone ?? "UTC";
}

/** ORDER BY terms for a todo list: the chosen key, then createdAt desc, then id, so ties are stable. */
function orderFor(sortBy: SortKey | undefined, sortDir: SortDir | undefined, zone: string) {
  const dir = sql.raw(sortDir ?? defaultSortDir(sortBy));
  const primary = {
    priority: sql`case ${todos.priority} when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 else 4 end ${dir}`,
    dueDate: sql`${todos.dueDate} ${dir} nulls last`,
    endDate: sql`(case when ${todos.done} and ${todos.completedAt} is not null then (${todos.completedAt} at time zone ${zone})::date end) ${dir} nulls last`,
    createdAt: sql`${todos.createdAt} ${dir} nulls last`,
    title: sql`lower(${todos.title}) collate "C" ${dir}`,
  }[sortBy ?? "createdAt"];
  return [primary, desc(todos.createdAt), asc(todos.id)];
}

/** The calendar day (YYYY-MM-DD) of an instant in an IANA zone. */
function zoneDay(at: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

function toTodo(row: typeof todos.$inferSelect, stage: Stage, zone: string): Todo {
  return {
    id: row.id,
    title: row.title,
    done: row.done,
    stageId: stage.id,
    stage: { id: stage.id, name: stage.name, color: stage.color, category: stage.category },
    position: row.position,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    dueDate: row.dueDate ?? null,
    startDate: row.startDate ?? null,
    effortHours: row.effortHours == null ? null : Number(row.effortHours),
    endDate: row.done && row.completedAt ? zoneDay(row.completedAt, zone) : null,
    listId: row.listId ?? null,
    note: row.note ?? null,
    tags: row.tags ?? [],
    priority: toPriority(row.priority),
    subtaskCount: 0,
    subtasksDone: 0,
  };
}

/** Attaches each row's stage with one query; every todo has a stage once its owner's workflow is ensured. */
async function withStages(rows: (typeof todos.$inferSelect)[], zone: string): Promise<Todo[]> {
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.flatMap((r) => (r.stageId ? [r.stageId] : [])))];
  const found = ids.length > 0 ? await db.select().from(stages).where(inArray(stages.id, ids)) : [];
  const byId = new Map(found.map((r) => [r.id, toStage(r)]));
  return rows.map((row) => {
    const stage = row.stageId ? byId.get(row.stageId) : undefined;
    if (!stage) throw new Error(`todo ${row.id} has no stage`);
    return toTodo(row, stage, zone);
  });
}

const defaultAttachmentName = (contentType: string) => (contentType === "image/png" ? "image.png" : "image.jpg");

function toAttachment(row: Pick<typeof todoAttachments.$inferSelect, "id" | "contentType" | "size" | "createdAt">): Attachment {
  return {
    id: row.id,
    contentType: row.contentType as Attachment["contentType"],
    size: row.size,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
  };
}

/** Owner-facing todos carry their attachment metadata, fetched with one query for all the ids. */
async function withAttachments(rows: (typeof todos.$inferSelect)[], zone: string): Promise<Todo[]> {
  if (rows.length === 0) return [];
  const atts = await db
    .select({
      id: todoAttachments.id,
      todoId: todoAttachments.todoId,
      contentType: todoAttachments.contentType,
      size: todoAttachments.size,
      createdAt: todoAttachments.createdAt,
    })
    .from(todoAttachments)
    .where(inArray(todoAttachments.todoId, rows.map((r) => r.id)))
    .orderBy(todoAttachments.createdAt);
  const ids = rows.map((r) => r.id);
  const notes = await db.select().from(todoNotes).where(inArray(todoNotes.todoId, ids)).orderBy(todoNotes.createdAt);
  const subs = await db.select().from(todoSubtasks).where(inArray(todoSubtasks.todoId, ids)).orderBy(todoSubtasks.position, todoSubtasks.id);
  const withStage = await withStages(rows, zone);
  return withStage.map((todo) => {
    const subtasks = subs.filter((r) => r.todoId === todo.id).map(toSubtask);
    return {
      ...todo,
      subtasks,
      subtaskCount: subtasks.length,
      subtasksDone: subtasks.filter((x) => x.done).length,
      attachments: atts.filter((a) => a.todoId === todo.id).map(toAttachment),
      notes: notes.filter((n) => n.todoId === todo.id).map(toTodoNote),
    };
  });
}

function toTodoNote(row: typeof todoNotes.$inferSelect): TodoNote {
  return { id: row.id, body: row.body, source: row.source as NoteSource, createdAt: row.createdAt.toISOString() };
}

function toApiKey(row: typeof apiKeys.$inferSelect): ApiKey {
  return { id: row.id, name: row.name, prefix: row.prefix, createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt?.toISOString() ?? null };
}

function toAnnotation(row: typeof todoAnnotations.$inferSelect): Annotation {
  return {
    id: row.id,
    todoId: row.todoId,
    view: row.view as AnnotationView,
    body: row.body,
    source: row.source as NoteSource,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toList(row: typeof lists.$inferSelect, shareCount: number): List {
  return { id: row.id, name: row.name, createdAt: (row.createdAt ?? new Date()).toISOString(), shareCount };
}

async function ownsList(userId: string, id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: lists.id })
    .from(lists)
    .where(and(eq(lists.id, id), eq(lists.userId, userId)))
    .limit(1);
  return !!row;
}

async function ownsTodo(q: Pick<typeof db, "select">, userId: string, id: string): Promise<boolean> {
  const [row] = await q
    .select({ id: todos.id })
    .from(todos)
    .where(and(eq(todos.id, id), eq(todos.userId, userId)))
    .limit(1);
  return !!row;
}

async function shareCountOf(listId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(listShares).where(eq(listShares.listId, listId));
  return row?.n ?? 0;
}

type Db = Pick<typeof db, "select">;

/** Next position at the bottom of the user's stage. */
async function nextPosition(tx: Db, userId: string, stageId: string, excludeId?: string): Promise<number> {
  const [row] = await tx
    .select({ max: sql<number | null>`max(${todos.position})` })
    .from(todos)
    .where(and(eq(todos.userId, userId), eq(todos.stageId, stageId), excludeId ? ne(todos.id, excludeId) : undefined));
  return row?.max == null ? 0 : row.max + 1;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const loadStages = async (q: Db, userId: string): Promise<Stage[]> =>
  (await q.select().from(stages).where(eq(stages.userId, userId)).orderBy(asc(stages.position))).map(toStage);

const firstOf = (all: Stage[], category: StageCategory) => all.find((s) => s.category === category);

/** Users whose workflow this process has already ensured; a todo or stage write never leaves one half-provisioned. */
const ensured = new Set<string>();

/** Provisions the three default stages and gives every legacy todo the stage matching its done/in_progress flags. Serialized per user. */
async function ensureWorkflow(userId: string): Promise<void> {
  if (ensured.has(userId)) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
    let all = await loadStages(tx, userId);
    if (all.length === 0) {
      const rows = await tx
        .insert(stages)
        .values(DEFAULT_STAGES.map((d, i) => ({ id: randomUUID(), userId, name: d.name, color: d.color, position: i, category: d.category })))
        .returning();
      all = rows.map(toStage).sort((a, b) => a.position - b.position);
    }
    const notStarted = firstOf(all, "not_started") ?? all[0];
    const doneStage = firstOf(all, "done") ?? notStarted;
    const doing = firstOf(all, "in_progress") ?? notStarted;
    const orphan = and(eq(todos.userId, userId), isNull(todos.stageId));
    await tx.update(todos).set({ stageId: doneStage.id }).where(and(orphan, eq(todos.done, true)));
    await tx.update(todos).set({ stageId: doing.id }).where(and(orphan, eq(todos.inProgress, true)));
    await tx.update(todos).set({ stageId: notStarted.id }).where(orphan);
  });
  ensured.add(userId);
}

/** Startup backfill for every user; a failure is logged and the API falls back to provisioning each user on first access. */
export async function backfillWorkflows(): Promise<void> {
  try {
    const rows = await db.select({ id: users.id }).from(users);
    for (const row of rows) await ensureWorkflow(row.id);
  } catch (err) {
    pino().error({ err }, "workflow backfill failed; stages will be provisioned per user on first access");
  }
}

type EventDraft = { kind: ActivityKind; data: Record<string, unknown> };

/** Done/reopened accompany a stage move that crosses into or out of the Done category. */
function stageEvents(from: Stage | undefined, to: Stage): EventDraft[] {
  if (!from || from.id === to.id) return [];
  const out: EventDraft[] = [{ kind: "stage_moved", data: { from: from.name, to: to.name } }];
  if (from.category !== "done" && to.category === "done") out.push({ kind: "done", data: {} });
  if (from.category === "done" && to.category !== "done") out.push({ kind: "reopened", data: {} });
  return out;
}

async function insertEvents(tx: Pick<Tx, "insert">, todoId: string, userId: string, source: NoteSource, drafts: EventDraft[]): Promise<void> {
  if (drafts.length === 0) return;
  await tx.insert(todoEvents).values(drafts.map((d) => ({ id: randomUUID(), todoId, userId, kind: d.kind, source, data: d.data })));
}

function toComment(row: typeof todoComments.$inferSelect): Comment {
  return { id: row.id, body: row.body, source: row.source as NoteSource, createdAt: row.createdAt.toISOString(), editedAt: row.editedAt?.toISOString() ?? null };
}

function toActivity(row: typeof todoEvents.$inferSelect): Activity {
  return { id: row.id, kind: row.kind as ActivityKind, source: row.source as NoteSource, createdAt: row.createdAt.toISOString(), data: (row.data ?? {}) as Record<string, unknown> };
}

/** The todo row when `userId` owns it or is a recipient of its list. */
async function readableTodo(userId: string, todoId: string): Promise<{ row: typeof todos.$inferSelect; access: "owner" | "shared" } | null> {
  const [row] = await db.select().from(todos).where(eq(todos.id, todoId)).limit(1);
  if (!row) return null;
  if (row.userId === userId) {
    await ensureWorkflow(userId);
    const [fresh] = await db.select().from(todos).where(eq(todos.id, todoId)).limit(1);
    return { row: fresh ?? row, access: "owner" };
  }
  if (!row.listId) return null;
  const [share] = await db
    .select({ listId: listShares.listId })
    .from(listShares)
    .where(and(eq(listShares.listId, row.listId), eq(listShares.userId, userId)))
    .limit(1);
  if (!share) return null;
  await ensureWorkflow(row.userId);
  const [fresh] = await db.select().from(todos).where(eq(todos.id, todoId)).limit(1);
  return { row: fresh ?? row, access: "shared" };
}

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

export function createDbStore(): Store {
  return {
    async createUser(email, passwordHash) {
      try {
        const [row] = await db.insert(users).values({ id: randomUUID(), email, passwordHash }).returning();
        return { id: row.id, email: row.email, displayName: row.displayName, timezone: row.timezone };
      } catch (err) {
        if ((err as { code?: string }).code === UNIQUE_VIOLATION) return null;
        throw err;
      }
    },
    async findUserByEmail(email) {
      const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      return row ? { id: row.id, email: row.email, displayName: row.displayName, timezone: row.timezone, passwordHash: row.passwordHash } : null;
    },
    async createSession(tokenHash, userId, expiresAt) {
      await db.insert(sessions).values({ tokenHash, userId, expiresAt });
    },
    async findSessionUser(tokenHash) {
      const [row] = await db
        .select({ id: users.id, email: users.email, displayName: users.displayName, timezone: users.timezone, expiresAt: sessions.expiresAt })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(eq(sessions.tokenHash, tokenHash))
        .limit(1);
      return row ? { user: { id: row.id, email: row.email, displayName: row.displayName, timezone: row.timezone }, expiresAt: row.expiresAt } : null;
    },
    async deleteSession(tokenHash) {
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    },
    async deleteSessionsExcept(userId, keepTokenHash) {
      await db.delete(sessions).where(keepTokenHash ? and(eq(sessions.userId, userId), ne(sessions.tokenHash, keepTokenHash)) : eq(sessions.userId, userId));
    },
    async setPassword(userId, passwordHash) {
      await db.update(users).set({ passwordHash }).where(eq(users.id, userId));
    },
    async createResetToken(tokenHash, userId, expiresAt) {
      await db.insert(passwordResetTokens).values({ tokenHash, userId, expiresAt });
    },
    async consumeResetToken(tokenHash) {
      const [row] = await db
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(passwordResetTokens.tokenHash, tokenHash), isNull(passwordResetTokens.usedAt), sql`${passwordResetTokens.expiresAt} > now()`))
        .returning({ userId: passwordResetTokens.userId });
      return row?.userId ?? null;
    },
    async deleteUser(userId) {
      await db.delete(users).where(eq(users.id, userId));
    },
    async updateProfile(userId, patch) {
      const [row] = await db.update(users).set(patch).where(eq(users.id, userId)).returning();
      return { id: row.id, email: row.email, displayName: row.displayName, timezone: row.timezone };
    },
    ensureWorkflow,
    async listStages(userId) {
      await ensureWorkflow(userId);
      return loadStages(db, userId);
    },
    async createStage(userId, input) {
      await ensureWorkflow(userId);
      const all = await loadStages(db, userId);
      const allowedNext = input.allowedNext == null ? null : [...new Set(input.allowedNext)];
      if (allowedNext && !allowedNext.every((id) => all.some((s) => s.id === id))) return "bad_allowed_next";
      const [row] = await db
        .insert(stages)
        .values({
          id: randomUUID(),
          userId,
          name: input.name,
          color: input.color,
          category: input.category,
          allowedNext,
          position: Math.max(-1, ...all.map((s) => s.position)) + 1,
        })
        .returning();
      return toStage(row);
    },
    async updateStage(userId, id, patch) {
      await ensureWorkflow(userId);
      const all = await loadStages(db, userId);
      if (!all.some((s) => s.id === id)) return "not_found";
      const allowedNext = patch.allowedNext == null ? patch.allowedNext : [...new Set(patch.allowedNext)];
      if (allowedNext && !allowedNext.every((sid) => all.some((s) => s.id === sid))) return "bad_allowed_next";
      const [row] = await db
        .update(stages)
        .set({ name: patch.name, color: patch.color, allowedNext })
        .where(and(eq(stages.id, id), eq(stages.userId, userId)))
        .returning();
      return toStage(row);
    },
    async reorderStages(userId, orderedIds) {
      await ensureWorkflow(userId);
      return db.transaction(async (tx) => {
        const all = await loadStages(tx, userId);
        if (orderedIds.length !== all.length || !orderedIds.every((id) => all.some((s) => s.id === id))) return "not_found" as const;
        for (const [position, id] of orderedIds.entries()) {
          await tx.update(stages).set({ position }).where(and(eq(stages.id, id), eq(stages.userId, userId)));
        }
        return loadStages(tx, userId);
      });
    },
    async deleteStage(userId, id, moveTo) {
      await ensureWorkflow(userId);
      return db.transaction(async (tx: Tx) => {
        const all = await loadStages(tx, userId);
        const stage = all.find((s) => s.id === id);
        if (!stage) return "not_found" as const;
        if ((stage.category === "done" || stage.category === "not_started") && !all.some((s) => s.id !== id && s.category === stage.category)) {
          return "last_of_category" as const;
        }
        const target = moveTo === undefined ? undefined : all.find((s) => s.id === moveTo && s.id !== id);
        if (moveTo !== undefined && !target) return "bad_move_to" as const;
        const inStage = await tx
          .select()
          .from(todos)
          .where(and(eq(todos.userId, userId), eq(todos.stageId, id)))
          .orderBy(asc(todos.position))
          .for("update");
        if (inStage.length > 0) {
          if (!target) return "needs_move_to" as const;
          const base = await nextPosition(tx, userId, target.id);
          for (const [i, row] of inStage.entries()) {
            await tx
              .update(todos)
              .set({ stageId: target.id, done: target.category === "done", completedAt: completedAtFor(target.category), position: base + i })
              .where(eq(todos.id, row.id));
          }
        }
        for (const other of all) {
          if (other.id !== id && other.allowedNext?.includes(id)) {
            await tx
              .update(stages)
              .set({ allowedNext: other.allowedNext.filter((sid) => sid !== id) })
              .where(eq(stages.id, other.id));
          }
        }
        await tx.delete(stages).where(and(eq(stages.id, id), eq(stages.userId, userId)));
        return true as const;
      });
    },
    async resolveStage(userId, nameOrId) {
      await ensureWorkflow(userId);
      const all = await loadStages(db, userId);
      const byId = all.find((s) => s.id === nameOrId);
      if (byId) return byId;
      const wanted = nameOrId.trim().toLowerCase();
      const named = all.filter((s) => s.name.toLowerCase() === wanted);
      return named.length > 1 ? "ambiguous" : (named[0] ?? null);
    },
    async listTodos(userId, opts = {}) {
      await ensureWorkflow(userId);
      const where = and(
        eq(todos.userId, userId),
        opts.listId ? eq(todos.listId, opts.listId) : undefined,
        opts.tags?.length ? arrayContains(todos.tags, opts.tags) : undefined,
        opts.q ? ilike(todos.title, `%${escapeLike(opts.q)}%`) : undefined,
        opts.priority?.length ? inArray(todos.priority, opts.priority) : undefined,
        opts.stageCategory?.length
          ? inArray(
              todos.stageId,
              db
                .select({ id: stages.id })
                .from(stages)
                .where(and(eq(stages.userId, userId), inArray(stages.category, opts.stageCategory))),
            )
          : undefined,
      );
      const zone = await zoneOf(userId);
      const rows = await db
        .select()
        .from(todos)
        .where(where)
        .orderBy(...orderFor(opts.sortBy, opts.sortDir, zone));
      return withAttachments(rows, zone);
    },
    async listTags(userId) {
      const rows = await db
        .selectDistinct({ tag: sql<string>`unnest(${todos.tags})` })
        .from(todos)
        .where(eq(todos.userId, userId));
      return rows.map((r) => r.tag).sort((a, b) => a.localeCompare(b));
    },
    async createTodo(userId, title, dueDate, listId, note, tags, stageId, startDate, effortHours, priority, opts) {
      if (listId && !(await ownsList(userId, listId))) return null;
      await ensureWorkflow(userId);
      const all = await loadStages(db, userId);
      const stage = stageId === undefined ? firstOf(all, "not_started") : all.find((s) => s.id === stageId);
      if (!stage) return null;
      const position = await nextPosition(db, userId, stage.id);
      const row = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(todos)
          .values({
            id: randomUUID(),
            userId,
            title,
            dueDate: dueDate ?? null,
            startDate: startDate ?? null,
            effortHours: effortParam(effortHours) ?? null,
            listId: listId ?? null,
            note: note ?? null,
            tags: tags ?? [],
            priority: priority ?? "none",
            stageId: stage.id,
            done: stage.category === "done",
            completedAt: stage.category === "done" ? new Date() : null,
            position,
          })
          .returning();
        await insertEvents(tx, created.id, userId, opts?.source ?? "user", [{ kind: "created", data: {} }]);
        return created;
      });
      return { ...toTodo(row, stage, await zoneOf(userId)), attachments: [] };
    },
    async updateTodo(userId, id, patch, opts) {
      if (patch.listId && !(await ownsList(userId, patch.listId))) return null;
      await ensureWorkflow(userId);
      const set = { title: patch.title, dueDate: patch.dueDate, startDate: patch.startDate, effortHours: effortParam(patch.effortHours), listId: patch.listId, note: patch.note, tags: patch.tags, priority: patch.priority };
      const result = await db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(todos)
          .where(and(eq(todos.id, id), eq(todos.userId, userId)))
          .for("update");
        if (!current) return null;
        if (patch.startDate !== undefined || patch.dueDate !== undefined) {
          const start = patch.startDate !== undefined ? patch.startDate : current.startDate;
          const due = patch.dueDate !== undefined ? patch.dueDate : current.dueDate;
          if (start && due && start > due) return "start_after_due" as const;
        }
        const all = await loadStages(tx, userId);
        let target: Stage | undefined;
        if (patch.stageId !== undefined) {
          target = all.find((s) => s.id === patch.stageId);
          if (!target) return null;
        } else if (patch.done === true && !current.done) {
          target = firstOf(all, "done");
        } else if (patch.done === false && current.done) {
          target = firstOf(all, "not_started");
        }
        let move = {};
        if (target && target.id !== current.stageId) {
          const from = all.find((s) => s.id === current.stageId);
          const refused = from ? stageMoveRefusal(from, target, all) : null;
          if (refused) return { refused };
          move = {
            stageId: target.id,
            done: target.category === "done",
            completedAt: completedAtFor(target.category),
            position: await nextPosition(tx, userId, target.id, id),
          };
        }
        if (Object.values(set).every((v) => v === undefined) && Object.keys(move).length === 0) return current;
        const events: EventDraft[] = target ? stageEvents(all.find((s) => s.id === current.stageId), target) : [];
        if (patch.priority !== undefined && patch.priority !== current.priority) events.push({ kind: "priority_changed", data: { from: toPriority(current.priority), to: patch.priority } });
        for (const field of ["startDate", "dueDate"] as const) {
          const next = patch[field];
          if (next !== undefined && next !== (current[field] ?? null)) events.push({ kind: "dates_changed", data: { field, from: current[field] ?? null, to: next } });
        }
        const oldEffort = current.effortHours == null ? null : Number(current.effortHours);
        if (patch.effortHours !== undefined && patch.effortHours !== oldEffort) events.push({ kind: "effort_changed", data: { from: oldEffort, to: patch.effortHours } });
        if (patch.tags !== undefined) {
          const before = new Set(current.tags ?? []);
          const after = new Set(patch.tags);
          const added = [...after].filter((t) => !before.has(t));
          const removed = [...before].filter((t) => !after.has(t));
          if (added.length > 0) events.push({ kind: "tags_changed", data: { added } });
          if (removed.length > 0) events.push({ kind: "tags_changed", data: { removed } });
        }
        if (patch.listId !== undefined && patch.listId !== (current.listId ?? null)) {
          const ids = [current.listId, patch.listId].filter((v): v is string => !!v);
          const named = ids.length ? await tx.select({ id: lists.id, name: lists.name }).from(lists).where(inArray(lists.id, ids)) : [];
          const nameOf = (id: string | null) => (id ? (named.find((l) => l.id === id)?.name ?? null) : null);
          events.push({ kind: "list_changed", data: { from: nameOf(current.listId ?? null), to: nameOf(patch.listId) } });
        }
        const [row] = await tx
          .update(todos)
          .set({ ...set, ...move })
          .where(and(eq(todos.id, id), eq(todos.userId, userId)))
          .returning();
        await insertEvents(tx, id, userId, opts?.source ?? "user", events);
        return row;
      });
      if (result === "start_after_due" || !result) return result;
      if ("refused" in result) return result;
      return (await withAttachments([result], await zoneOf(userId)))[0];
    },
    async moveTodos(userId, stageId, orderedIds, opts) {
      await ensureWorkflow(userId);
      const rows = await db.transaction(async (tx) => {
        const all = await loadStages(tx, userId);
        const target = all.find((s) => s.id === stageId);
        if (!target) return null;
        const owned =
          orderedIds.length === 0
            ? []
            : await tx
                .select()
                .from(todos)
                .where(and(eq(todos.userId, userId), inArray(todos.id, orderedIds)))
                .for("update");
        if (owned.length !== orderedIds.length) return null;
        for (const row of owned) {
          const from = all.find((s) => s.id === row.stageId);
          const refused = from ? stageMoveRefusal(from, target, all) : null;
          if (refused) return { refused };
        }
        const out: (typeof todos.$inferSelect)[] = [];
        for (const [position, id] of orderedIds.entries()) {
          const before = owned.find((r) => r.id === id);
          const [row] = await tx
            .update(todos)
            .set({ stageId: target.id, done: target.category === "done", completedAt: completedAtFor(target.category), position })
            .where(and(eq(todos.id, id), eq(todos.userId, userId)))
            .returning();
          await insertEvents(tx, id, userId, opts?.source ?? "user", stageEvents(all.find((s) => s.id === before?.stageId), target));
          out.push(row);
        }
        return out;
      });
      if (!rows || !Array.isArray(rows)) return rows;
      return withAttachments(rows, await zoneOf(userId));
    },
    async deleteTodo(userId, id) {
      const rows = await db
        .delete(todos)
        .where(and(eq(todos.id, id), eq(todos.userId, userId)))
        .returning({ id: todos.id });
      return rows.length > 0;
    },
    async getTodoStats(userId) {
      await ensureWorkflow(userId);
      const zone = await zoneOf(userId);
      const today = zoneDay(new Date(), zone);
      const windowStart = new Date(Date.parse(today) - (STATS_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
      const live = sql`${stages.category} <> 'cancelled'`;
      const [row] = await db
        .select({
          done: sql<number>`count(*) filter (where ${todos.done})::int`,
          total: sql<number>`count(*) filter (where ${live})::int`,
          overdue: sql<number>`count(*) filter (where ${live} and not ${todos.done} and ${todos.dueDate} < ${today}::date)::int`,
          plannedEffort: sql<number>`coalesce(sum(${todos.effortHours}), 0)::float8`,
          doneEffort: sql<number>`coalesce(sum(${todos.effortHours}) filter (where ${todos.done}), 0)::float8`,
          lateCount: sql<number>`count(*) filter (where ${live} and ${todos.done} and ${todos.completedAt} is not null and (${todos.completedAt} at time zone ${zone})::date > ${todos.dueDate})::int`,
        })
        .from(todos)
        .innerJoin(stages, eq(stages.id, todos.stageId))
        .where(eq(todos.userId, userId));
      const stageRows = await db
        .select({ stageId: stages.id, name: stages.name, color: stages.color, category: stages.category, n: count(todos.id) })
        .from(stages)
        .leftJoin(todos, eq(todos.stageId, stages.id))
        .where(eq(stages.userId, userId))
        .groupBy(stages.id)
        .orderBy(asc(stages.position));
      const byStage = stageRows.map((r) => ({ stageId: r.stageId, name: r.name, color: r.color, category: r.category as StageCategory, count: Number(r.n) }));
      const inCategory = (c: StageCategory) => byStage.filter((r) => r.category === c).reduce((n, r) => n + r.count, 0);
      const perDay = await db
        .select({
          date: sql<string>`to_char(${todos.completedAt} at time zone ${zone}, 'YYYY-MM-DD')`,
          n: sql<number>`count(*)::int`,
        })
        .from(todos)
        .where(
          and(
            eq(todos.userId, userId),
            eq(todos.done, true),
            sql`(${todos.completedAt} at time zone ${zone})::date >= ${windowStart}::date`,
          ),
        )
        .groupBy(sql`1`);
      const byDate = new Map(perDay.map((r) => [r.date, r.n]));
      const completedPerDay = Array.from({ length: STATS_DAYS }, (_, i) => {
        const date = new Date(Date.parse(today) - (STATS_DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10);
        return { date, count: byDate.get(date) ?? 0 };
      });
      return {
        counts: {
          byCategory: {
            backlog: inCategory("backlog"),
            notStarted: inCategory("not_started"),
            inProgress: inCategory("in_progress"),
            done: inCategory("done"),
            cancelled: inCategory("cancelled"),
          },
          total: row.total,
        },
        byStage,
        completionPercent: row.total === 0 ? 0 : Math.round((row.done / row.total) * 100),
        overdue: row.overdue,
        completedPerDay,
        effort: { planned: row.plannedEffort, done: row.doneEffort },
        lateCount: row.lateCount,
      };
    },
    async addAttachment(userId, todoId, contentType, data, opts) {
      return db.transaction(async (tx) => {
        const [todo] = await tx
          .select({ id: todos.id })
          .from(todos)
          .where(and(eq(todos.id, todoId), eq(todos.userId, userId)))
          .for("update");
        if (!todo) return "not_found";
        const [{ n }] = await tx.select({ n: count() }).from(todoAttachments).where(eq(todoAttachments.todoId, todoId));
        if (n >= MAX_ATTACHMENTS) return "limit";
        const [row] = await tx
          .insert(todoAttachments)
          .values({ id: randomUUID(), todoId, userId, contentType, size: data.length, data })
          .returning({
            id: todoAttachments.id,
            contentType: todoAttachments.contentType,
            size: todoAttachments.size,
            createdAt: todoAttachments.createdAt,
          });
        await insertEvents(tx, todoId, userId, opts?.source ?? "user", [{ kind: "attachment_added", data: { name: opts?.name ?? defaultAttachmentName(contentType) } }]);
        return toAttachment(row);
      });
    },
    async getAttachment(userId, todoId, attId) {
      const [row] = await db
        .select({ contentType: todoAttachments.contentType, data: todoAttachments.data })
        .from(todoAttachments)
        .where(and(eq(todoAttachments.id, attId), eq(todoAttachments.todoId, todoId), eq(todoAttachments.userId, userId)))
        .limit(1);
      return row ? { contentType: row.contentType as Attachment["contentType"], data: row.data } : null;
    },
    async removeAttachment(userId, todoId, attId, opts) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .delete(todoAttachments)
          .where(and(eq(todoAttachments.id, attId), eq(todoAttachments.todoId, todoId), eq(todoAttachments.userId, userId)))
          .returning({ id: todoAttachments.id, contentType: todoAttachments.contentType });
        if (rows.length === 0) return false;
        await insertEvents(tx, todoId, userId, opts?.source ?? "user", [{ kind: "attachment_removed", data: { name: opts?.name ?? defaultAttachmentName(rows[0].contentType) } }]);
        return true;
      });
    },
    async createAttachmentLink(userId, todoId, attId) {
      const [att] = await db
        .select({ id: todoAttachments.id })
        .from(todoAttachments)
        .where(and(eq(todoAttachments.id, attId), eq(todoAttachments.todoId, todoId), eq(todoAttachments.userId, userId)))
        .limit(1);
      if (!att) return null;
      await db.delete(attachmentLinks).where(sql`${attachmentLinks.expiresAt} <= now()`);
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + ATTACHMENT_LINK_TTL_MS);
      await db.insert(attachmentLinks).values({ tokenHash: createHash("sha256").update(token).digest("hex"), attachmentId: att.id, userId, expiresAt });
      return { token, expiresAt: expiresAt.toISOString() };
    },
    async resolveAttachmentLink(token) {
      const [row] = await db
        .select({ contentType: todoAttachments.contentType, data: todoAttachments.data })
        .from(attachmentLinks)
        .innerJoin(todoAttachments, eq(todoAttachments.id, attachmentLinks.attachmentId))
        .where(and(eq(attachmentLinks.tokenHash, createHash("sha256").update(token).digest("hex")), sql`${attachmentLinks.expiresAt} > now()`))
        .limit(1);
      return row ? { contentType: row.contentType as Attachment["contentType"], data: row.data } : null;
    },
    async listAnnotations(userId, view) {
      const rows = await db
        .select()
        .from(todoAnnotations)
        .where(and(eq(todoAnnotations.userId, userId), eq(todoAnnotations.view, view)))
        .orderBy(todoAnnotations.createdAt, todoAnnotations.id);
      return rows.map(toAnnotation);
    },
    async upsertAnnotation(userId, todoId, view, body, source = "user") {
      const [todo] = await db
        .select({ id: todos.id })
        .from(todos)
        .where(and(eq(todos.id, todoId), eq(todos.userId, userId)))
        .limit(1);
      if (!todo) return null;
      try {
        const [row] = await db
          .insert(todoAnnotations)
          .values({ id: randomUUID(), userId, todoId, view, body, source })
          .onConflictDoUpdate({
            target: [todoAnnotations.userId, todoAnnotations.todoId, todoAnnotations.view],
            set: { body, source, updatedAt: sql`now()` },
          })
          .returning();
        return toAnnotation(row);
      } catch (err) {
        // The todo was deleted between the ownership check and the insert.
        if ((err as { code?: string }).code === FOREIGN_KEY_VIOLATION) return null;
        throw err;
      }
    },
    async deleteAnnotation(userId, todoId, view) {
      const rows = await db
        .delete(todoAnnotations)
        .where(and(eq(todoAnnotations.userId, userId), eq(todoAnnotations.todoId, todoId), eq(todoAnnotations.view, view)))
        .returning({ id: todoAnnotations.id });
      return rows.length > 0;
    },
    async createApiKey(userId, name, tokenHash, prefix) {
      const [row] = await db.insert(apiKeys).values({ id: randomUUID(), userId, name, tokenHash, prefix }).returning();
      return toApiKey(row);
    },
    async listApiKeys(userId) {
      const rows = await db
        .select()
        .from(apiKeys)
        .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
        .orderBy(desc(apiKeys.createdAt));
      return rows.map(toApiKey);
    },
    async revokeApiKey(userId, id) {
      const rows = await db
        .update(apiKeys)
        .set({ revokedAt: new Date() })
        .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
        .returning({ id: apiKeys.id });
      return rows.length > 0;
    },
    async findApiKeyUser(tokenHash) {
      const [key] = await db
        .update(apiKeys)
        .set({ lastUsedAt: new Date() })
        .where(and(eq(apiKeys.tokenHash, tokenHash), isNull(apiKeys.revokedAt)))
        .returning({ userId: apiKeys.userId });
      if (!key) return null;
      const [row] = await db.select().from(users).where(eq(users.id, key.userId)).limit(1);
      return row ? { id: row.id, email: row.email, displayName: row.displayName, timezone: row.timezone } : null;
    },
    async addTodoNote(userId, todoId, body, source) {
      return db.transaction(async (tx) => {
        const [todo] = await tx
          .select({ note: todos.note })
          .from(todos)
          .where(and(eq(todos.id, todoId), eq(todos.userId, userId)))
          .for("update");
        if (!todo) return null;
        const next = todo.note ? `${todo.note}\n\n${body}` : body;
        if (next.length > NOTE_MAX_LENGTH) throw new Error(NOTE_TOO_LONG);
        await tx.update(todos).set({ note: next }).where(eq(todos.id, todoId));
        return { id: randomUUID(), body, source, createdAt: new Date().toISOString() };
      });
    },
    async getTodoDetail(userId, todoId) {
      const found = await readableTodo(userId, todoId);
      if (!found) return null;
      if (found.access === "shared") {
        const [todo] = await withAttachments([found.row], await zoneOf(userId));
        const { notes: _notes, ...rest } = todo;
        return { ...rest, tags: [], annotationCount: 0, access: "shared" };
      }
      const [todo] = await withAttachments([found.row], await zoneOf(userId));
      const [{ n }] = await db
        .select({ n: count() })
        .from(todoAnnotations)
        .where(and(eq(todoAnnotations.userId, userId), eq(todoAnnotations.todoId, todoId)));
      return { ...todo, annotationCount: n, access: "owner" };
    },
    async listThread(userId, todoId) {
      if (!(await readableTodo(userId, todoId))) return null;
      const comments = await db.select().from(todoComments).where(eq(todoComments.todoId, todoId));
      const events = await db.select().from(todoEvents).where(eq(todoEvents.todoId, todoId));
      const legacy = await db.select().from(todoNotes).where(eq(todoNotes.todoId, todoId));
      const items: ThreadItem[] = [
        ...comments.map((r) => ({ type: "comment" as const, ...toComment(r) })),
        ...legacy.map((r) => ({ type: "comment" as const, id: r.id, body: r.body, source: r.source as NoteSource, createdAt: r.createdAt.toISOString(), editedAt: null })),
        ...events.map((r) => ({ type: "activity" as const, ...toActivity(r) })),
      ];
      return items.sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
    },
    async addComment(userId, todoId, body, source = "user") {
      if (!(await ownsTodo(db, userId, todoId))) return null;
      try {
        const [row] = await db.insert(todoComments).values({ id: randomUUID(), todoId, userId, body, source }).returning();
        return toComment(row);
      } catch (err) {
        if ((err as { code?: string }).code === FOREIGN_KEY_VIOLATION) return null;
        throw err;
      }
    },
    async updateComment(userId, todoId, commentId, body) {
      const [row] = await db
        .update(todoComments)
        .set({ body, editedAt: sql`now()` })
        .where(and(eq(todoComments.id, commentId), eq(todoComments.todoId, todoId), eq(todoComments.userId, userId)))
        .returning();
      return row ? toComment(row) : null;
    },
    async deleteComment(userId, todoId, commentId) {
      const rows = await db
        .delete(todoComments)
        .where(and(eq(todoComments.id, commentId), eq(todoComments.todoId, todoId), eq(todoComments.userId, userId)))
        .returning({ id: todoComments.id });
      return rows.length > 0;
    },
    async listLists(userId) {
      const rows = await db.select().from(lists).where(eq(lists.userId, userId)).orderBy(desc(lists.createdAt));
      return Promise.all(rows.map(async (row) => toList(row, await shareCountOf(row.id))));
    },
    async createList(userId, name) {
      const [row] = await db.insert(lists).values({ id: randomUUID(), userId, name }).returning();
      return toList(row, 0);
    },
    async renameList(userId, id, name) {
      const [row] = await db
        .update(lists)
        .set({ name })
        .where(and(eq(lists.id, id), eq(lists.userId, userId)))
        .returning();
      return row ? toList(row, await shareCountOf(row.id)) : null;
    },
    async deleteList(userId, id) {
      const rows = await db
        .delete(lists)
        .where(and(eq(lists.id, id), eq(lists.userId, userId)))
        .returning({ id: lists.id });
      return rows.length > 0;
    },
    async listShares(userId, listId) {
      if (!(await ownsList(userId, listId))) return null;
      const real = await db
        .select({ id: users.id, email: users.email })
        .from(listShares)
        .innerJoin(users, eq(users.id, listShares.userId))
        .where(eq(listShares.listId, listId));
      const invites = await db.select({ id: listInvites.id, email: listInvites.email }).from(listInvites).where(eq(listInvites.listId, listId));
      return [...real, ...invites];
    },
    async addInvite(userId, listId, email) {
      if (!(await ownsList(userId, listId))) return false;
      await db.insert(listInvites).values({ id: randomUUID(), listId, email }).onConflictDoNothing();
      return true;
    },
    async addShare(userId, listId, recipientId) {
      if (!(await ownsList(userId, listId))) return false;
      await db.insert(listShares).values({ listId, userId: recipientId }).onConflictDoNothing();
      return true;
    },
    async removeShare(userId, listId, recipientId) {
      if (!(await ownsList(userId, listId))) return false;
      const rows = await db
        .delete(listShares)
        .where(and(eq(listShares.listId, listId), eq(listShares.userId, recipientId)))
        .returning({ id: listShares.listId });
      if (rows.length > 0) return true;
      const invites = await db
        .delete(listInvites)
        .where(and(eq(listInvites.listId, listId), eq(listInvites.id, recipientId)))
        .returning({ id: listInvites.id });
      return invites.length > 0;
    },
    async listSharedLists(userId) {
      return db
        .select({ id: lists.id, name: lists.name, ownerEmail: users.email })
        .from(listShares)
        .innerJoin(lists, eq(lists.id, listShares.listId))
        .innerJoin(users, eq(users.id, lists.userId))
        .where(eq(listShares.userId, userId))
        .orderBy(desc(listShares.createdAt));
    },
    async listSubtasks(userId, todoId) {
      if (!(await ownsTodo(db, userId, todoId))) return null;
      const rows = await db.select().from(todoSubtasks).where(eq(todoSubtasks.todoId, todoId)).orderBy(todoSubtasks.position, todoSubtasks.id);
      return rows.map(toSubtask);
    },
    async addSubtask(userId, todoId, title) {
      return db.transaction(async (tx) => {
        const [todo] = await tx
          .select({ id: todos.id })
          .from(todos)
          .where(and(eq(todos.id, todoId), eq(todos.userId, userId)))
          .for("update");
        if (!todo) return "not_found";
        const [{ n, max }] = await tx
          .select({ n: count(), max: sql<number | null>`max(${todoSubtasks.position})` })
          .from(todoSubtasks)
          .where(eq(todoSubtasks.todoId, todoId));
        if (n >= MAX_SUBTASKS) return "limit";
        const [row] = await tx
          .insert(todoSubtasks)
          .values({ id: randomUUID(), todoId, title, position: max == null ? 0 : max + 1 })
          .returning();
        return toSubtask(row);
      });
    },
    async updateSubtask(userId, todoId, subtaskId, patch, opts) {
      return db.transaction(async (tx) => {
        const [todo] = await tx
          .select({ id: todos.id })
          .from(todos)
          .where(and(eq(todos.id, todoId), eq(todos.userId, userId)))
          .for("update");
        if (!todo) return null;
        const siblings = await tx.select().from(todoSubtasks).where(eq(todoSubtasks.todoId, todoId)).orderBy(todoSubtasks.position, todoSubtasks.id);
        const current = siblings.find((r) => r.id === subtaskId);
        if (!current) return null;
        if (patch.title !== undefined || patch.done !== undefined) {
          await tx.update(todoSubtasks).set({ title: patch.title, done: patch.done }).where(eq(todoSubtasks.id, subtaskId));
          if (patch.done !== undefined && patch.done !== current.done) {
            await insertEvents(tx, todoId, userId, opts?.source ?? "user", [{ kind: "subtask_ticked", data: { title: patch.title ?? current.title, done: patch.done } }]);
          }
        }
        if (patch.position !== undefined) {
          const order = siblings.filter((r) => r.id !== subtaskId);
          order.splice(Math.min(patch.position, order.length), 0, current);
          for (const [position, row] of order.entries()) {
            if (row.position !== position) await tx.update(todoSubtasks).set({ position }).where(eq(todoSubtasks.id, row.id));
          }
        }
        const [row] = await tx.select().from(todoSubtasks).where(eq(todoSubtasks.id, subtaskId));
        return toSubtask(row);
      });
    },
    async deleteSubtask(userId, todoId, subtaskId) {
      return db.transaction(async (tx) => {
        const [todo] = await tx
          .select({ id: todos.id })
          .from(todos)
          .where(and(eq(todos.id, todoId), eq(todos.userId, userId)))
          .for("update");
        if (!todo) return false;
        const removed = await tx
          .delete(todoSubtasks)
          .where(and(eq(todoSubtasks.id, subtaskId), eq(todoSubtasks.todoId, todoId)))
          .returning({ id: todoSubtasks.id });
        if (removed.length === 0) return false;
        const rest = await tx.select().from(todoSubtasks).where(eq(todoSubtasks.todoId, todoId)).orderBy(todoSubtasks.position, todoSubtasks.id);
        for (const [position, row] of rest.entries()) {
          if (row.position !== position) await tx.update(todoSubtasks).set({ position }).where(eq(todoSubtasks.id, row.id));
        }
        return true;
      });
    },
    async getAppearance(userId) {
      const [row] = await db.select().from(userAppearance).where(eq(userAppearance.userId, userId));
      return toAppearance(row);
    },
    async setAppearance(userId, patch) {
      const set: Partial<typeof userAppearance.$inferInsert> = { ...patch, updatedAt: new Date() };
      if (patch.wallpaper && patch.wallpaper !== "custom") {
        set.seed = null;
        set.customWebp = null;
      }
      const [row] = await db
        .insert(userAppearance)
        .values({ userId, ...set })
        .onConflictDoUpdate({ target: userAppearance.userId, set })
        .returning();
      return toAppearance(row);
    },
    async setWallpaper(userId, upload) {
      const set = upload
        ? { wallpaper: "custom", seed: upload.seed, customWebp: upload.webp, updatedAt: new Date() }
        : { wallpaper: "dusk", seed: null, customWebp: null, updatedAt: new Date() };
      const [row] = await db
        .insert(userAppearance)
        .values({ userId, ...set })
        .onConflictDoUpdate({ target: userAppearance.userId, set })
        .returning();
      return toAppearance(row);
    },
    async getWallpaper(userId) {
      const [row] = await db.select({ webp: userAppearance.customWebp, wallpaper: userAppearance.wallpaper }).from(userAppearance).where(eq(userAppearance.userId, userId));
      return row && row.wallpaper === "custom" ? row.webp : null;
    },
    async listSavedFilters(userId) {
      const rows = await db.select().from(savedFilters).where(eq(savedFilters.userId, userId)).orderBy(desc(savedFilters.createdAt), asc(savedFilters.id));
      return rows.map(toSavedFilter);
    },
    async createSavedFilter(userId, input) {
      const { name, ...filter } = input;
      try {
        const [row] = await db.insert(savedFilters).values({ id: randomUUID(), userId, name, filter }).returning();
        return toSavedFilter(row);
      } catch (err) {
        if ((err as { code?: string }).code === UNIQUE_VIOLATION) return "duplicate";
        throw err;
      }
    },
    async renameSavedFilter(userId, id, name) {
      try {
        const [row] = await db
          .update(savedFilters)
          .set({ name })
          .where(and(eq(savedFilters.id, id), eq(savedFilters.userId, userId)))
          .returning();
        return row ? toSavedFilter(row) : null;
      } catch (err) {
        if ((err as { code?: string }).code === UNIQUE_VIOLATION) return "duplicate";
        throw err;
      }
    },
    async deleteSavedFilter(userId, id) {
      const rows = await db
        .delete(savedFilters)
        .where(and(eq(savedFilters.id, id), eq(savedFilters.userId, userId)))
        .returning({ id: savedFilters.id });
      return rows.length > 0;
    },
    async findSavedFilterByName(userId, name) {
      const [row] = await db
        .select()
        .from(savedFilters)
        .where(and(eq(savedFilters.userId, userId), sql`lower(${savedFilters.name}) = lower(${name})`))
        .limit(1);
      return row ? toSavedFilter(row) : null;
    },
    async listSharedTodos(userId, listId) {
      const [share] = await db
        .select({ listId: listShares.listId })
        .from(listShares)
        .where(and(eq(listShares.listId, listId), eq(listShares.userId, userId)))
        .limit(1);
      if (!share) return null;
      const [list] = await db.select({ userId: lists.userId }).from(lists).where(eq(lists.id, listId)).limit(1);
      if (list) await ensureWorkflow(list.userId);
      const rows = await db.select().from(todos).where(eq(todos.listId, listId)).orderBy(desc(todos.createdAt));
      return (await withStages(rows, await zoneOf(userId))).map((todo) => ({ ...todo, tags: [] }));
    },
  };
}
