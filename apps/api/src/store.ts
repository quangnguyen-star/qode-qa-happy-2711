import { randomUUID } from "node:crypto";
import { and, count, desc, eq } from "drizzle-orm";
import { db, listShares, lists, sessions, todos, users } from "@scaffold/db";
import type { List, ListShare, SharedList, Todo, User } from "@scaffold/shared";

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
  listTodos(userId: string, listId?: string): Promise<Todo[]>;
  /** Null when `listId` is not one of the user's own lists. */
  createTodo(
    userId: string,
    title: string,
    dueDate?: string | null,
    listId?: string | null,
    note?: string | null,
  ): Promise<Todo | null>;
  /** Null when the todo, or a target `listId`, is not the user's. */
  updateTodo(
    userId: string,
    id: string,
    patch: { done?: boolean; dueDate?: string | null; listId?: string | null; note?: string | null },
  ): Promise<Todo | null>;
  deleteTodo(userId: string, id: string): Promise<boolean>;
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

function toTodo(row: typeof todos.$inferSelect): Todo {
  return {
    id: row.id,
    title: row.title,
    done: row.done,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    dueDate: row.dueDate ?? null,
    listId: row.listId ?? null,
    note: row.note ?? null,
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

const UNIQUE_VIOLATION = "23505";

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
    async listTodos(userId, listId) {
      const where = listId
        ? and(eq(todos.userId, userId), eq(todos.listId, listId))
        : eq(todos.userId, userId);
      const rows = await db.select().from(todos).where(where).orderBy(desc(todos.createdAt));
      return rows.map(toTodo);
    },
    async createTodo(userId, title, dueDate, listId, note) {
      if (listId && !(await ownsList(userId, listId))) return null;
      const [row] = await db
        .insert(todos)
        .values({ id: randomUUID(), userId, title, dueDate: dueDate ?? null, listId: listId ?? null, note: note ?? null })
        .returning();
      return toTodo(row);
    },
    async updateTodo(userId, id, patch) {
      if (patch.listId && !(await ownsList(userId, patch.listId))) return null;
      const set = { done: patch.done, dueDate: patch.dueDate, listId: patch.listId, note: patch.note };
      if (Object.values(set).every((v) => v === undefined)) {
        const [row] = await db
          .select()
          .from(todos)
          .where(and(eq(todos.id, id), eq(todos.userId, userId)))
          .limit(1);
        return row ? toTodo(row) : null;
      }
      const [row] = await db
        .update(todos)
        .set(set)
        .where(and(eq(todos.id, id), eq(todos.userId, userId)))
        .returning();
      return row ? toTodo(row) : null;
    },
    async deleteTodo(userId, id) {
      const rows = await db
        .delete(todos)
        .where(and(eq(todos.id, id), eq(todos.userId, userId)))
        .returning({ id: todos.id });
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
      return rows.map(toTodo);
    },
  };
}
