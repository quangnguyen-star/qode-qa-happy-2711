import { randomUUID } from "node:crypto";
import { and, arrayContains, count, desc, eq, ilike, inArray, isNull, ne, sql } from "drizzle-orm";
import { apiKeys, db, listShares, lists, sessions, todoAnnotations, todoNotes, todoAttachments, todos, users } from "@scaffold/db";
import type { Annotation, AnnotationView, ApiKey, Attachment, NoteSource, TodoNote, List, ListShare, SharedList, Todo, TodoStats, TodoStatus, User } from "@scaffold/shared";

export const MAX_ATTACHMENTS = 3;

export interface TodoFilter {
  listId?: string;
  tags?: string[];
  q?: string;
}

/** Escapes LIKE wildcards and the escape character so `q` matches literally. */
export const escapeLike = (q: string) => q.replace(/[\\%_]/g, "\\$&");

export type AddAttachmentResult = Attachment | "not_found" | "limit";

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
  updateDisplayName(userId: string, displayName: string): Promise<User>;
  /** Filters AND together: `tags` are all required (normalised), `q` is a literal case-insensitive title substring. */
  listTodos(userId: string, opts?: TodoFilter): Promise<Todo[]>;
  /** The user's distinct tags, sorted. */
  listTags(userId: string): Promise<string[]>;
  /** Null when `listId` is not one of the user's own lists. */
  createTodo(
    userId: string,
    title: string,
    dueDate?: string | null,
    listId?: string | null,
    note?: string | null,
    tags?: string[],
    status?: TodoStatus,
    startDate?: string | null,
    effortHours?: number | null,
  ): Promise<Todo | null>;
  /** Null when the todo, or a target `listId`, is not the user's; "start_after_due" when the merged dates are out of order. */
  updateTodo(
    userId: string,
    id: string,
    patch: { done?: boolean; dueDate?: string | null; startDate?: string | null; effortHours?: number | null; listId?: string | null; note?: string | null; tags?: string[]; status?: TodoStatus; title?: string },
  ): Promise<Todo | "start_after_due" | null>;
  /** Sets `status` and position=index for each id, atomically. Null (and no change) when any id is not the user's. */
  moveTodos(userId: string, status: TodoStatus, orderedIds: string[]): Promise<Todo[] | null>;
  deleteTodo(userId: string, id: string): Promise<boolean>;
  /** Aggregates over all of the user's todos; days are UTC and `completedPerDay` is the last 14, oldest first, zero-filled. */
  getTodoStats(userId: string): Promise<TodoStats>;
  /** "not_found" unless the todo is the user's; "limit" when it already has MAX_ATTACHMENTS (checked atomically). */
  addAttachment(
    userId: string,
    todoId: string,
    contentType: Attachment["contentType"],
    data: Buffer,
  ): Promise<AddAttachmentResult>;
  /** Null unless the attachment belongs to one of the user's own todos. */
  getAttachment(
    userId: string,
    todoId: string,
    attId: string,
  ): Promise<{ contentType: Attachment["contentType"]; data: Buffer } | null>;
  removeAttachment(userId: string, todoId: string, attId: string): Promise<boolean>;
  /** The user's own annotations for one view. */
  listAnnotations(userId: string, view: AnnotationView): Promise<Annotation[]>;
  /** Creates or updates the single annotation for (user, todo, view). Null unless the todo is the user's. */
  upsertAnnotation(userId: string, todoId: string, view: AnnotationView, body: string, source?: NoteSource): Promise<Annotation | null>;
  deleteAnnotation(userId: string, todoId: string, view: AnnotationView): Promise<boolean>;
  /** Stores only the hash; the caller keeps the plaintext token. */
  createApiKey(userId: string, name: string, tokenHash: string, prefix: string): Promise<ApiKey>;
  /** Active keys only, newest first. */
  listApiKeys(userId: string): Promise<ApiKey[]>;
  /** False when the key is not the user's or is already revoked. */
  revokeApiKey(userId: string, id: string): Promise<boolean>;
  /** Null for an unknown or revoked key; stamps last_used_at. */
  findApiKeyUser(tokenHash: string): Promise<User | null>;
  /** Null unless the todo is the user's. */
  addTodoNote(userId: string, todoId: string, body: string, source: NoteSource): Promise<TodoNote | null>;
  listLists(userId: string): Promise<List[]>;
  createList(userId: string, name: string): Promise<List>;
  renameList(userId: string, id: string, name: string): Promise<List | null>;
  /** Todos in the list keep existing with listId null; shares are removed. */
  deleteList(userId: string, id: string): Promise<boolean>;
  /** Null unless `userId` owns the list. */
  listShares(userId: string, listId: string): Promise<ListShare[] | null>;
  /** False unless `userId` owns the list. Re-adding an existing recipient succeeds. */
  addShare(userId: string, listId: string, recipientId: string): Promise<boolean>;
  removeShare(userId: string, listId: string, recipientId: string): Promise<boolean>;
  listSharedLists(userId: string): Promise<SharedList[]>;
  /** Null unless `userId` is a recipient of the list. */
  listSharedTodos(userId: string, listId: string): Promise<Todo[] | null>;
}

const statusOf = (row: Pick<typeof todos.$inferSelect, "done" | "inProgress">): TodoStatus =>
  row.done ? "done" : row.inProgress ? "in_progress" : "todo";

const flagsOf = (status: TodoStatus) => ({ done: status === "done", inProgress: status === "in_progress" });

export const STATS_DAYS = 14;

/** Completion stamp for a write that sets `status`: kept when the todo is already done, cleared when it is not done. */
const completedAtFor = (status: TodoStatus) =>
  status === "done" ? sql`case when ${todos.done} then ${todos.completedAt} else now() end` : null;

/** Effort as a typed numeric parameter; Postgres stores numeric(4,1) and hands it back as a string. */
const effortParam = (hours: number | null | undefined) =>
  hours == null ? hours : sql`${hours.toFixed(1)}::numeric(4,1)`;

/** Column predicate matching `statusOf`. */
const inColumn = (status: TodoStatus) =>
  status === "done"
    ? eq(todos.done, true)
    : and(eq(todos.done, false), eq(todos.inProgress, status === "in_progress"));

function toTodo(row: typeof todos.$inferSelect): Todo {
  return {
    id: row.id,
    title: row.title,
    done: row.done,
    status: statusOf(row),
    position: row.position,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    dueDate: row.dueDate ?? null,
    startDate: row.startDate ?? null,
    effortHours: row.effortHours == null ? null : Number(row.effortHours),
    endDate: row.done && row.completedAt ? row.completedAt.toISOString().slice(0, 10) : null,
    listId: row.listId ?? null,
    note: row.note ?? null,
    tags: row.tags ?? [],
  };
}

function toAttachment(row: Omit<typeof todoAttachments.$inferSelect, "data">): Attachment {
  return {
    id: row.id,
    contentType: row.contentType as Attachment["contentType"],
    size: row.size,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
  };
}

/** Owner-facing todos carry their attachment metadata, fetched with one query for all the ids. */
async function withAttachments(rows: (typeof todos.$inferSelect)[]): Promise<Todo[]> {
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
  return rows.map((row) => ({
    ...toTodo(row),
    attachments: atts.filter((a) => a.todoId === row.id).map(toAttachment),
    notes: notes.filter((n) => n.todoId === row.id).map(toTodoNote),
  }));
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

async function shareCountOf(listId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(listShares).where(eq(listShares.listId, listId));
  return row?.n ?? 0;
}

type Db = Pick<typeof db, "select">;

/** Next position at the bottom of the user's column. */
async function nextPosition(tx: Db, userId: string, status: TodoStatus, excludeId?: string): Promise<number> {
  const [row] = await tx
    .select({ max: sql<number | null>`max(${todos.position})` })
    .from(todos)
    .where(and(eq(todos.userId, userId), inColumn(status), excludeId ? ne(todos.id, excludeId) : undefined));
  return row?.max == null ? 0 : row.max + 1;
}

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

export function createDbStore(): Store {
  return {
    async createUser(email, passwordHash) {
      try {
        const [row] = await db.insert(users).values({ id: randomUUID(), email, passwordHash }).returning();
        return { id: row.id, email: row.email, displayName: row.displayName };
      } catch (err) {
        if ((err as { code?: string }).code === UNIQUE_VIOLATION) return null;
        throw err;
      }
    },
    async findUserByEmail(email) {
      const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      return row ? { id: row.id, email: row.email, displayName: row.displayName, passwordHash: row.passwordHash } : null;
    },
    async createSession(tokenHash, userId, expiresAt) {
      await db.insert(sessions).values({ tokenHash, userId, expiresAt });
    },
    async findSessionUser(tokenHash) {
      const [row] = await db
        .select({ id: users.id, email: users.email, displayName: users.displayName, expiresAt: sessions.expiresAt })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(eq(sessions.tokenHash, tokenHash))
        .limit(1);
      return row ? { user: { id: row.id, email: row.email, displayName: row.displayName }, expiresAt: row.expiresAt } : null;
    },
    async deleteSession(tokenHash) {
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    },
    async updateDisplayName(userId, displayName) {
      const [row] = await db.update(users).set({ displayName }).where(eq(users.id, userId)).returning();
      return { id: row.id, email: row.email, displayName: row.displayName };
    },
    async listTodos(userId, opts = {}) {
      const where = and(
        eq(todos.userId, userId),
        opts.listId ? eq(todos.listId, opts.listId) : undefined,
        opts.tags?.length ? arrayContains(todos.tags, opts.tags) : undefined,
        opts.q ? ilike(todos.title, `%${escapeLike(opts.q)}%`) : undefined,
      );
      const rows = await db.select().from(todos).where(where).orderBy(desc(todos.createdAt));
      return withAttachments(rows);
    },
    async listTags(userId) {
      const rows = await db
        .selectDistinct({ tag: sql<string>`unnest(${todos.tags})` })
        .from(todos)
        .where(eq(todos.userId, userId));
      return rows.map((r) => r.tag).sort();
    },
    async createTodo(userId, title, dueDate, listId, note, tags, status = "todo", startDate, effortHours) {
      if (listId && !(await ownsList(userId, listId))) return null;
      const position = await nextPosition(db, userId, status);
      const [row] = await db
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
          ...flagsOf(status),
          completedAt: status === "done" ? new Date() : null,
          position,
        })
        .returning();
      return { ...toTodo(row), attachments: [] };
    },
    async updateTodo(userId, id, patch) {
      if (patch.listId && !(await ownsList(userId, patch.listId))) return null;
      const target: TodoStatus | undefined = patch.status ?? (patch.done === undefined ? undefined : patch.done ? "done" : "todo");
      const set = { title: patch.title, dueDate: patch.dueDate, startDate: patch.startDate, effortHours: effortParam(patch.effortHours), listId: patch.listId, note: patch.note, tags: patch.tags };
      if (!target && Object.values(set).every((v) => v === undefined)) {
        const [row] = await db
          .select()
          .from(todos)
          .where(and(eq(todos.id, id), eq(todos.userId, userId)))
          .limit(1);
        return row ? (await withAttachments([row]))[0] : null;
      }
      const result = await db.transaction(async (tx) => {
        if (patch.startDate !== undefined || patch.dueDate !== undefined) {
          const [current] = await tx
            .select({ startDate: todos.startDate, dueDate: todos.dueDate })
            .from(todos)
            .where(and(eq(todos.id, id), eq(todos.userId, userId)))
            .for("update");
          if (!current) return null;
          const start = patch.startDate !== undefined ? patch.startDate : current.startDate;
          const due = patch.dueDate !== undefined ? patch.dueDate : current.dueDate;
          if (start && due && start > due) return "start_after_due" as const;
        }
        const move = target ? { ...flagsOf(target), completedAt: completedAtFor(target), position: await nextPosition(tx, userId, target, id) } : {};
        return tx
          .update(todos)
          .set({ ...set, ...move })
          .where(and(eq(todos.id, id), eq(todos.userId, userId)))
          .returning()
          .then(([row]) => row ?? null);
      });
      if (result === "start_after_due") return result;
      return result ? (await withAttachments([result]))[0] : null;
    },
    async moveTodos(userId, status, orderedIds) {
      const rows = await db.transaction(async (tx) => {
        if (orderedIds.length > 0) {
          const owned = await tx
            .select({ id: todos.id })
            .from(todos)
            .where(and(eq(todos.userId, userId), inArray(todos.id, orderedIds)))
            .for("update");
          if (owned.length !== orderedIds.length) return null;
        }
        const out: (typeof todos.$inferSelect)[] = [];
        for (const [position, id] of orderedIds.entries()) {
          const [row] = await tx
            .update(todos)
            .set({ ...flagsOf(status), completedAt: completedAtFor(status), position })
            .where(and(eq(todos.id, id), eq(todos.userId, userId)))
            .returning();
          out.push(row);
        }
        return out;
      });
      return rows ? withAttachments(rows) : null;
    },
    async deleteTodo(userId, id) {
      const rows = await db
        .delete(todos)
        .where(and(eq(todos.id, id), eq(todos.userId, userId)))
        .returning({ id: todos.id });
      return rows.length > 0;
    },
    async getTodoStats(userId) {
      const today = new Date().toISOString().slice(0, 10);
      const windowStart = new Date(Date.parse(today) - (STATS_DAYS - 1) * 86_400_000).toISOString();
      const [row] = await db
        .select({
          todo: sql<number>`count(*) filter (where not ${todos.done} and not ${todos.inProgress})::int`,
          inProgress: sql<number>`count(*) filter (where not ${todos.done} and ${todos.inProgress})::int`,
          done: sql<number>`count(*) filter (where ${todos.done})::int`,
          total: sql<number>`count(*)::int`,
          overdue: sql<number>`count(*) filter (where not ${todos.done} and ${todos.dueDate} < ${today}::date)::int`,
          plannedEffort: sql<number>`coalesce(sum(${todos.effortHours}), 0)::float8`,
          doneEffort: sql<number>`coalesce(sum(${todos.effortHours}) filter (where ${todos.done}), 0)::float8`,
          lateCount: sql<number>`count(*) filter (where ${todos.done} and ${todos.completedAt} is not null and (${todos.completedAt} at time zone 'UTC')::date > ${todos.dueDate})::int`,
        })
        .from(todos)
        .where(eq(todos.userId, userId));
      const perDay = await db
        .select({
          date: sql<string>`to_char(${todos.completedAt} at time zone 'UTC', 'YYYY-MM-DD')`,
          n: sql<number>`count(*)::int`,
        })
        .from(todos)
        .where(
          and(
            eq(todos.userId, userId),
            eq(todos.done, true),
            sql`${todos.completedAt} >= ${windowStart}::timestamptz`,
          ),
        )
        .groupBy(sql`1`);
      const byDate = new Map(perDay.map((r) => [r.date, r.n]));
      const completedPerDay = Array.from({ length: STATS_DAYS }, (_, i) => {
        const date = new Date(Date.parse(today) - (STATS_DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10);
        return { date, count: byDate.get(date) ?? 0 };
      });
      return {
        counts: { todo: row.todo, inProgress: row.inProgress, done: row.done, total: row.total },
        completionPercent: row.total === 0 ? 0 : Math.round((row.done / row.total) * 100),
        overdue: row.overdue,
        completedPerDay,
        effort: { planned: row.plannedEffort, done: row.doneEffort },
        lateCount: row.lateCount,
      };
    },
    async addAttachment(userId, todoId, contentType, data) {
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
    async removeAttachment(userId, todoId, attId) {
      const rows = await db
        .delete(todoAttachments)
        .where(and(eq(todoAttachments.id, attId), eq(todoAttachments.todoId, todoId), eq(todoAttachments.userId, userId)))
        .returning({ id: todoAttachments.id });
      return rows.length > 0;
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
      return row ? { id: row.id, email: row.email, displayName: row.displayName } : null;
    },
    async addTodoNote(userId, todoId, body, source) {
      const [todo] = await db
        .select({ id: todos.id })
        .from(todos)
        .where(and(eq(todos.id, todoId), eq(todos.userId, userId)))
        .limit(1);
      if (!todo) return null;
      try {
        const [row] = await db.insert(todoNotes).values({ id: randomUUID(), todoId, userId, body, source }).returning();
        return toTodoNote(row);
      } catch (err) {
        if ((err as { code?: string }).code === FOREIGN_KEY_VIOLATION) return null;
        throw err;
      }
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
      return db
        .select({ userId: users.id, email: users.email })
        .from(listShares)
        .innerJoin(users, eq(users.id, listShares.userId))
        .where(eq(listShares.listId, listId));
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
      return rows.length > 0;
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
    async listSharedTodos(userId, listId) {
      const [share] = await db
        .select({ listId: listShares.listId })
        .from(listShares)
        .where(and(eq(listShares.listId, listId), eq(listShares.userId, userId)))
        .limit(1);
      if (!share) return null;
      const rows = await db.select().from(todos).where(eq(todos.listId, listId)).orderBy(desc(todos.createdAt));
      return rows.map((row) => ({ ...toTodo(row), tags: [] }));
    },
  };
}
