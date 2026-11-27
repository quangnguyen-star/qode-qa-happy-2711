import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db, sessions, todos, users } from "@scaffold/db";
import type { Todo, User } from "@scaffold/shared";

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
  listTodos(userId: string): Promise<Todo[]>;
  createTodo(userId: string, title: string, dueDate?: string | null): Promise<Todo>;
  updateTodo(userId: string, id: string, patch: { done?: boolean; dueDate?: string | null }): Promise<Todo | null>;
  deleteTodo(userId: string, id: string): Promise<boolean>;
}

function toTodo(row: typeof todos.$inferSelect): Todo {
  return {
    id: row.id,
    title: row.title,
    done: row.done,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    dueDate: row.dueDate ?? null,
  };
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
    async listTodos(userId) {
      const rows = await db.select().from(todos).where(eq(todos.userId, userId)).orderBy(desc(todos.createdAt));
      return rows.map(toTodo);
    },
    async createTodo(userId, title, dueDate) {
      const [row] = await db
        .insert(todos)
        .values({ id: randomUUID(), userId, title, dueDate: dueDate ?? null }).returning();
      return toTodo(row);
    },
    async updateTodo(userId, id, patch) {
      const [row] = await db
        .update(todos)
        .set({ done: patch.done, dueDate: patch.dueDate })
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
  };
}
