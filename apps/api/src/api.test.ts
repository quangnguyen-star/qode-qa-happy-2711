import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { DEFAULT_STAGES, MAX_SUBTASKS, stageMoveRefusal, type Activity, type Annotation, type ApiKey, type Attachment, type Comment, type List, type SavedFilter, type SortDir, type SortKey, type Stage, type Subtask, type ThreadItem, type TodoNote, type Todo, type TodoStats } from "@scaffold/shared";
import { createApp } from "./app";
import { hashToken } from "./auth";
import { ATTACHMENT_LINK_TTL_MS, DEFAULT_APPEARANCE, defaultSortDir, type Appearance, NOTE_TOO_LONG, type Store, toAppearance, type UserRecord } from "./store";

// Generated per run so no credential-shaped literal lives in the file.
const validPassword = randomUUID();
const otherPassword = randomUUID();

type StoredTodo = Todo & { userId: string; completedAt: Date | null };

function memoryStore() {
  const users: UserRecord[] = [];
  const sessions = new Map<string, { userId: string; expiresAt: Date }>();
  const todos: StoredTodo[] = [];
  const lists: { id: string; userId: string; name: string; createdAt: string }[] = [];
  const apiKeys: (ApiKey & { userId: string; tokenHash: string; revoked: boolean })[] = [];
  const notes: (TodoNote & { todoId: string })[] = [];
  const links = new Map<string, { attId: string; expiresAt: number }>();
  const annotations: Annotation[] = [];
  const annotationOwners = new Map<string, string>();
  const findAnnotation = (userId: string, todoId: string, view: string) =>
    annotations.findIndex((a) => annotationOwners.get(a.id) === userId && a.todoId === todoId && a.view === view);
  let shares: { listId: string; userId: string }[] = [];
let invites: { id: string; listId: string; email: string }[] = [];
  const comments: (Comment & { todoId: string; userId: string })[] = [];
  const events: (Activity & { todoId: string })[] = [];
  const logEvents = (todoId: string, source: Activity["source"], drafts: Pick<Activity, "kind" | "data">[]) => {
    for (const d of drafts) events.push({ id: randomUUID(), todoId, source, createdAt: new Date((stamp += 1)).toISOString(), ...d });
  };
  const stageEventsOf = (from: Stage | undefined, to: Stage): Pick<Activity, "kind" | "data">[] => {
    if (!from || from.id === to.id) return [];
    const out: Pick<Activity, "kind" | "data">[] = [{ kind: "stage_moved", data: { from: from.name, to: to.name } }];
    if (from.category !== "done" && to.category === "done") out.push({ kind: "done", data: {} });
    if (from.category === "done" && to.category !== "done") out.push({ kind: "reopened", data: {} });
    return out;
  };
  const readable = (userId: string, todoId: string) => {
    const t = todos.find((x) => x.id === todoId);
    if (!t) return null;
    if (t.userId === userId) return { t, access: "owner" as const };
    return t.listId && shares.some((x) => x.listId === t.listId && x.userId === userId) ? { t, access: "shared" as const } : null;
  };
  const owns = (userId: string, id: string) => lists.some((l) => l.id === id && l.userId === userId);
  const asList = (l: (typeof lists)[number]): List => ({
    id: l.id,
    name: l.name,
    createdAt: l.createdAt,
    shareCount: shares.filter((x) => x.listId === l.id).length,
  });
  const atts: { todoId: string; userId: string; contentType: Attachment["contentType"]; data: Buffer; meta: Attachment }[] = [];
  const stageRows: (Stage & { userId: string })[] = [];
  const stagesOf = (userId: string): Stage[] => {
    if (!stageRows.some((s) => s.userId === userId)) {
      DEFAULT_STAGES.forEach((d, i) => stageRows.push({ id: randomUUID(), userId, position: i, allowedNext: null, ...d }));
    }
    return stageRows
      .filter((s) => s.userId === userId)
      .sort((a, b) => a.position - b.position)
      .map(({ userId: _userId, ...stage }) => ({ ...stage }));
  };
  const firstOf = (userId: string, category: Stage["category"]) => stagesOf(userId).find((s) => s.category === category);
  const nextPos = (userId: string, stageId: string, excludeId?: string) =>
    Math.max(-1, ...todos.filter((t) => t.userId === userId && t.stageId === stageId && t.id !== excludeId).map((t) => t.position)) + 1;
  const place = (t: StoredTodo, stage: Stage) => {
    const wasDone = t.done;
    t.stageId = stage.id;
    t.stage = { id: stage.id, name: stage.name, color: stage.color, category: stage.category };
    t.done = stage.category === "done";
    if (!t.done) t.completedAt = null;
    else if (!wasDone) t.completedAt = new Date();
    t.endDate = t.done ? (t.completedAt?.toISOString().slice(0, 10) ?? null) : null;
  };
  const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
  const strip = ({ userId: _userId, completedAt: _completedAt, ...todo }: StoredTodo): Todo => todo;
  const subtasks: (Subtask & { todoId: string })[] = [];
  const subtasksOf = (todoId: string): Subtask[] =>
    subtasks
      .filter((x) => x.todoId === todoId)
      .sort((a, b) => a.position - b.position)
      .map(({ todoId: _todoId, ...sub }) => ({ ...sub }));
  const renumber = (todoId: string, order: (typeof subtasks)[number][]) => {
    order.forEach((x, i) => {
      x.position = i;
    });
    subtasks.splice(0, subtasks.length, ...subtasks.filter((x) => x.todoId !== todoId), ...order);
  };
  const appearanceRows = new Map<string, Appearance & { webp: Buffer | null; version: number }>();
  const appearanceOf = (userId: string): Appearance => {
    const row = appearanceRows.get(userId);
    if (!row) return { ...DEFAULT_APPEARANCE };
    const custom = row.wallpaper === "custom" && row.webp !== null;
    return { style: row.style, wallpaper: row.wallpaper === ("forest" as string) ? "mist" : row.wallpaper, blur: row.blur, mode: row.mode, theme: row.theme, seed: custom ? row.seed : null, customVersion: custom ? row.version : null };
  };
  const savedFilters: (SavedFilter & { userId: string })[] = [];
  const asFilter = ({ userId: _userId, ...filter }: (typeof savedFilters)[number]): SavedFilter => filter;
  const nameTaken = (userId: string, name: string, exceptId?: string) =>
    savedFilters.some((f) => f.userId === userId && f.id !== exceptId && f.name.toLowerCase() === name.toLowerCase());
  let stamp = Date.now();
  const withAtts = (t: StoredTodo): Todo => {
    const subs = subtasksOf(t.id);
    return {
      ...strip(t),
      subtasks: subs,
      subtaskCount: subs.length,
      subtasksDone: subs.filter((x) => x.done).length,
      attachments: atts.filter((a) => a.todoId === t.id).map((a) => a.meta),
    };
  };
  const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };
  const sortKeyOf = (t: StoredTodo, sortBy: SortKey): string | null => {
    if (sortBy === "priority") return String(PRIORITY_RANK[t.priority]);
    if (sortBy === "title") return t.title.toLowerCase();
    return t[sortBy];
  };
  const compareTodos = (sortBy: SortKey, dir: SortDir) => (a: StoredTodo, b: StoredTodo) => {
    const x = sortKeyOf(a, sortBy);
    const y = sortKeyOf(b, sortBy);
    if (x !== y) {
      if (x === null) return 1;
      if (y === null) return -1;
      return (x < y ? -1 : 1) * (dir === "asc" ? 1 : -1);
    }
    return a.createdAt === b.createdAt ? (a.id < b.id ? -1 : 1) : a.createdAt < b.createdAt ? 1 : -1;
  };
  const store: Store = {
    async createUser(email, passwordHash) {
      if (users.some((u) => u.email === email)) return null;
      const u: UserRecord = { id: randomUUID(), email, displayName: null, timezone: null, passwordHash };
      users.push(u);
      return { id: u.id, email: u.email, displayName: u.displayName, timezone: u.timezone };
    },
    async findUserByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async createSession(tokenHash, userId, expiresAt) {
      sessions.set(tokenHash, { userId, expiresAt });
    },
    async findSessionUser(tokenHash) {
      const s = sessions.get(tokenHash);
      const u = s && users.find((x) => x.id === s.userId);
      return s && u ? { user: { id: u.id, email: u.email, displayName: u.displayName, timezone: u.timezone }, expiresAt: s.expiresAt } : null;
    },
    async deleteSession(tokenHash) {
      sessions.delete(tokenHash);
    },
    async deleteSessionsExcept(userId, keep) {
      for (const [hash, s] of sessions) if (s.userId === userId && hash !== keep) sessions.delete(hash);
    },
    async setPassword(userId, passwordHash) {
      const u = users.find((x) => x.id === userId);
      if (u) u.passwordHash = passwordHash;
    },
    async createResetToken() {},
    async consumeResetToken() {
      return null;
    },
    async deleteUser(userId) {
      const at = users.findIndex((x) => x.id === userId);
      if (at >= 0) users.splice(at, 1);
      for (const [hash, s] of sessions) if (s.userId === userId) sessions.delete(hash);
    },
    async updateProfile(userId, patch) {
      const u = users.find((x) => x.id === userId);
      if (!u) throw new Error("no such user");
      Object.assign(u, patch);
      return { id: u.id, email: u.email, displayName: u.displayName, timezone: u.timezone };
    },
    async ensureWorkflow(userId) {
      stagesOf(userId);
    },
    async listStages(userId) {
      return stagesOf(userId);
    },
    async createStage(userId, input) {
      const all = stagesOf(userId);
      if (input.allowedNext && !input.allowedNext.every((id) => all.some((s) => s.id === id))) return "bad_allowed_next";
      const stage = {
        id: randomUUID(),
        userId,
        name: input.name,
        color: input.color,
        category: input.category,
        allowedNext: input.allowedNext ?? null,
        position: Math.max(-1, ...all.map((s) => s.position)) + 1,
      };
      stageRows.push(stage);
      return stagesOf(userId).find((s) => s.id === stage.id) as Stage;
    },
    async updateStage(userId, id, patch) {
      const all = stagesOf(userId);
      const row = stageRows.find((s) => s.id === id && s.userId === userId);
      if (!row) return "not_found";
      if (patch.allowedNext && !patch.allowedNext.every((sid) => all.some((s) => s.id === sid))) return "bad_allowed_next";
      if (patch.name !== undefined) row.name = patch.name;
      if (patch.color !== undefined) row.color = patch.color;
      if (patch.allowedNext !== undefined) row.allowedNext = patch.allowedNext;
      for (const t of todos) if (t.stageId === id) t.stage = { id, name: row.name, color: row.color, category: row.category };
      return stagesOf(userId).find((s) => s.id === id) as Stage;
    },
    async reorderStages(userId, orderedIds) {
      const all = stagesOf(userId);
      if (!sameIds(orderedIds, all.map((s) => s.id))) return "not_found";
      orderedIds.forEach((id, i) => {
        const row = stageRows.find((s) => s.id === id);
        if (row) row.position = i;
      });
      return stagesOf(userId);
    },
    async deleteStage(userId, id, moveTo) {
      const all = stagesOf(userId);
      const stage = all.find((s) => s.id === id);
      if (!stage) return "not_found";
      if ((stage.category === "done" || stage.category === "not_started") && !all.some((s) => s.id !== id && s.category === stage.category)) {
        return "last_of_category";
      }
      const target = moveTo === undefined ? undefined : all.find((s) => s.id === moveTo && s.id !== id);
      if (moveTo !== undefined && !target) return "bad_move_to";
      const inStage = todos.filter((t) => t.userId === userId && t.stageId === id).sort((a, b) => a.position - b.position);
      if (inStage.length > 0) {
        if (!target) return "needs_move_to";
        const base = nextPos(userId, target.id);
        inStage.forEach((t, i) => {
          place(t, target);
          t.position = base + i;
        });
      }
      for (const row of stageRows) if (row.userId === userId && row.allowedNext) row.allowedNext = row.allowedNext.filter((sid) => sid !== id);
      stageRows.splice(stageRows.findIndex((s) => s.id === id), 1);
      return true;
    },
    async resolveStage(userId, nameOrId) {
      const all = stagesOf(userId);
      const byId = all.find((s) => s.id === nameOrId);
      if (byId) return byId;
      const named = all.filter((s) => s.name.toLowerCase() === nameOrId.trim().toLowerCase());
      return named.length > 1 ? "ambiguous" : (named[0] ?? null);
    },
    async listTodos(userId, opts = {}) {
      stagesOf(userId);
      const q = opts.q?.toLowerCase();
      return todos
        .filter(
          (t) =>
            t.userId === userId &&
            (opts.listId === undefined || t.listId === opts.listId) &&
            (opts.tags ?? []).every((tag) => t.tags.includes(tag)) &&
            (q === undefined || t.title.toLowerCase().includes(q)) &&
            (!opts.priority?.length || opts.priority.includes(t.priority)) &&
            (!opts.stageCategory?.length || opts.stageCategory.includes(t.stage.category)),
        )
        .sort(compareTodos(opts.sortBy ?? "createdAt", opts.sortDir ?? defaultSortDir(opts.sortBy)))
        .map(withAtts);
    },
    async listTags(userId) {
      return [...new Set(todos.filter((t) => t.userId === userId).flatMap((t) => t.tags))].sort();
    },
    async createTodo(userId, title, dueDate, listId, note, tags, stageId, startDate, effortHours, priority, opts) {
      if (listId && !owns(userId, listId)) return null;
      const stage = stageId === undefined ? firstOf(userId, "not_started") : stagesOf(userId).find((s) => s.id === stageId);
      if (!stage) return null;
      const t: StoredTodo = {
        id: randomUUID(),
        userId,
        title,
        done: false,
        completedAt: null,
        stageId: stage.id,
        stage: { id: stage.id, name: stage.name, color: stage.color, category: stage.category },
        position: nextPos(userId, stage.id),
        createdAt: new Date((stamp += 1)).toISOString(),
        priority: priority ?? "none",
        subtaskCount: 0,
        subtasksDone: 0,
        dueDate: dueDate ?? null,
        startDate: startDate ?? null,
        effortHours: effortHours ?? null,
        endDate: null,
        listId: listId ?? null,
        note: note ?? null,
        tags: tags ?? [],
      };
      place(t, stage);
      todos.push(t);
      logEvents(t.id, opts?.source ?? "user", [{ kind: "created", data: {} }]);
      return withAtts(t);
    },
    async updateTodo(userId, id, patch, opts) {
      const t = todos.find((x) => x.id === id && x.userId === userId);
      if (!t) return null;
      if (patch.listId && !owns(userId, patch.listId)) return null;
      const start = patch.startDate !== undefined ? patch.startDate : t.startDate;
      const due = patch.dueDate !== undefined ? patch.dueDate : t.dueDate;
      if (start && due && start > due) return "start_after_due";
      const all = stagesOf(userId);
      let target: Stage | undefined;
      if (patch.stageId !== undefined) {
        target = all.find((s) => s.id === patch.stageId);
        if (!target) return null;
      } else if (patch.done === true && !t.done) target = firstOf(userId, "done");
      else if (patch.done === false && t.done) target = firstOf(userId, "not_started");
      const drafts: Pick<Activity, "kind" | "data">[] = [];
      if (target && target.id !== t.stageId) {
        const from = all.find((s) => s.id === t.stageId);
        const refused = from ? stageMoveRefusal(from, target, all) : null;
        if (refused) return { refused };
        drafts.push(...stageEventsOf(from, target));
        t.position = nextPos(userId, target.id, id);
        place(t, target);
      }
      if (patch.priority !== undefined && patch.priority !== t.priority) drafts.push({ kind: "priority_changed", data: { from: t.priority, to: patch.priority } });
      for (const field of ["startDate", "dueDate"] as const) {
        const next = patch[field];
        if (next !== undefined && next !== t[field]) drafts.push({ kind: "dates_changed", data: { field, from: t[field], to: next } });
      }
      if (patch.effortHours !== undefined && patch.effortHours !== t.effortHours) drafts.push({ kind: "effort_changed", data: { from: t.effortHours, to: patch.effortHours } });
      logEvents(t.id, opts?.source ?? "user", drafts);
      if (patch.listId !== undefined) t.listId = patch.listId;
      if (patch.effortHours !== undefined) t.effortHours = patch.effortHours;
      if (patch.dueDate !== undefined) t.dueDate = patch.dueDate;
      if (patch.startDate !== undefined) t.startDate = patch.startDate;
      if (patch.title !== undefined) t.title = patch.title;
      if (patch.priority !== undefined) t.priority = patch.priority;
      if (patch.note !== undefined) t.note = patch.note;
      if (patch.tags !== undefined) t.tags = patch.tags;
      return withAtts(t);
    },
    async moveTodos(userId, stageId, orderedIds, opts) {
      const all = stagesOf(userId);
      const target = all.find((s) => s.id === stageId);
      const rows = orderedIds.map((id) => todos.find((x) => x.id === id && x.userId === userId));
      if (!target || rows.some((r) => !r)) return null;
      for (const t of rows as StoredTodo[]) {
        const from = all.find((s) => s.id === t.stageId);
        const refused = from ? stageMoveRefusal(from, target, all) : null;
        if (refused) return { refused };
      }
      return (rows as StoredTodo[]).map((t, i) => {
        logEvents(t.id, opts?.source ?? "user", stageEventsOf(all.find((s) => s.id === t.stageId), target));
        place(t, target);
        t.position = i;
        return withAtts(t);
      });
    },
    async deleteTodo(userId, id) {
      const i = todos.findIndex((x) => x.id === id && x.userId === userId);
      if (i < 0) return false;
      todos.splice(i, 1);
      for (let j = atts.length - 1; j >= 0; j--) if (atts[j].todoId === id) atts.splice(j, 1);
      for (let j = annotations.length - 1; j >= 0; j--) if (annotations[j].todoId === id) annotations.splice(j, 1);
      for (let j = subtasks.length - 1; j >= 0; j--) if (subtasks[j].todoId === id) subtasks.splice(j, 1);
      for (let j = comments.length - 1; j >= 0; j--) if (comments[j].todoId === id) comments.splice(j, 1);
      for (let j = events.length - 1; j >= 0; j--) if (events[j].todoId === id) events.splice(j, 1);
      return true;
    },
    async getTodoStats(userId) {
      const all = stagesOf(userId);
      const mine = todos.filter((t) => t.userId === userId);
      const live = mine.filter((t) => t.stage.category !== "cancelled");
      const today = new Date().toISOString().slice(0, 10);
      const done = mine.filter((t) => t.done).length;
      const inCategory = (c: Stage["category"]) => mine.filter((t) => t.stage.category === c).length;
      return {
        counts: {
          byCategory: {
            backlog: inCategory("backlog"),
            notStarted: inCategory("not_started"),
            inProgress: inCategory("in_progress"),
            done: inCategory("done"),
            cancelled: inCategory("cancelled"),
          },
          total: live.length,
        },
        byStage: all.map((s) => ({ stageId: s.id, name: s.name, color: s.color, category: s.category, count: mine.filter((t) => t.stageId === s.id).length })),
        completionPercent: live.length === 0 ? 0 : Math.round((done / live.length) * 100),
        overdue: live.filter((t) => !t.done && t.dueDate !== null && t.dueDate < today).length,
        effort: {
          planned: mine.reduce((n, t) => n + (t.effortHours ?? 0), 0),
          done: mine.filter((t) => t.done).reduce((n, t) => n + (t.effortHours ?? 0), 0),
        },
        lateCount: live.filter((t) => t.done && t.dueDate !== null && t.endDate !== null && t.endDate > t.dueDate).length,
        completedPerDay: Array.from({ length: 14 }, (_, i) => {
          const date = new Date(Date.parse(today) - (13 - i) * 86_400_000).toISOString().slice(0, 10);
          return { date, count: mine.filter((t) => t.done && t.completedAt?.toISOString().slice(0, 10) === date).length };
        }),
      };
    },
    async addAttachment(userId, todoId, contentType, data) {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return "not_found";
      if (atts.filter((a) => a.todoId === todoId).length >= 3) return "limit";
      const meta: Attachment = { id: randomUUID(), contentType, size: data.length, createdAt: new Date().toISOString() };
      atts.push({ todoId, userId, contentType, data, meta });
      return meta;
    },
    async getAttachment(userId, todoId, attId) {
      const a = atts.find((x) => x.meta.id === attId && x.todoId === todoId && x.userId === userId);
      return a ? { contentType: a.contentType, data: a.data } : null;
    },
    async removeAttachment(userId, todoId, attId) {
      const i = atts.findIndex((x) => x.meta.id === attId && x.todoId === todoId && x.userId === userId);
      if (i < 0) return false;
      atts.splice(i, 1);
      return true;
    },
    async createAttachmentLink(userId, todoId, attId) {
      const a = atts.find((x) => x.meta.id === attId && x.todoId === todoId && x.userId === userId);
      if (!a) return null;
      const token = randomUUID();
      const expiresAt = Date.now() + ATTACHMENT_LINK_TTL_MS;
      links.set(token, { attId, expiresAt });
      return { token, expiresAt: new Date(expiresAt).toISOString() };
    },
    async resolveAttachmentLink(token) {
      const link = links.get(token);
      if (!link || link.expiresAt <= Date.now()) return null;
      const a = atts.find((x) => x.meta.id === link.attId);
      return a ? { contentType: a.contentType, data: a.data } : null;
    },
    async listAnnotations(userId, view) {
      return annotations.filter((a) => annotationOwners.get(a.id) === userId && a.view === view);
    },
    async upsertAnnotation(userId, todoId, view, body, source = "user") {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return null;
      const now = new Date().toISOString();
      const existing = annotations[findAnnotation(userId, todoId, view)];
      if (existing) {
        existing.body = body;
        existing.source = source;
        existing.updatedAt = now;
        return existing;
      }
      const created: Annotation = { id: randomUUID(), todoId, view, body, source, createdAt: now, updatedAt: now };
      annotations.push(created);
      annotationOwners.set(created.id, userId);
      return created;
    },
    async deleteAnnotation(userId, todoId, view) {
      const i = findAnnotation(userId, todoId, view);
      if (i < 0) return false;
      annotations.splice(i, 1);
      return true;
    },
    async listSubtasks(userId, todoId) {
      return todos.some((x) => x.id === todoId && x.userId === userId) ? subtasksOf(todoId) : null;
    },
    async addSubtask(userId, todoId, title) {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return "not_found";
      const existing = subtasksOf(todoId);
      if (existing.length >= MAX_SUBTASKS) return "limit";
      const sub = { id: randomUUID(), todoId, title, done: false, position: existing.length };
      subtasks.push(sub);
      return { id: sub.id, title, done: false, position: sub.position };
    },
    async updateSubtask(userId, todoId, subtaskId, patch, opts) {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return null;
      const siblings = subtasks.filter((x) => x.todoId === todoId).sort((a, b) => a.position - b.position);
      const sub = siblings.find((x) => x.id === subtaskId);
      if (!sub) return null;
      if (patch.title !== undefined) sub.title = patch.title;
      if (patch.done !== undefined && patch.done !== sub.done) {
        logEvents(todoId, opts?.source ?? "user", [{ kind: "subtask_ticked", data: { title: patch.title ?? sub.title, done: patch.done } }]);
      }
      if (patch.done !== undefined) sub.done = patch.done;
      if (patch.position !== undefined) {
        const order = siblings.filter((x) => x.id !== subtaskId);
        order.splice(Math.min(patch.position, order.length), 0, sub);
        renumber(todoId, order);
      }
      return { id: sub.id, title: sub.title, done: sub.done, position: sub.position };
    },
    async deleteSubtask(userId, todoId, subtaskId) {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return false;
      const siblings = subtasks.filter((x) => x.todoId === todoId).sort((a, b) => a.position - b.position);
      if (!siblings.some((x) => x.id === subtaskId)) return false;
      renumber(todoId, siblings.filter((x) => x.id !== subtaskId));
      return true;
    },
    async getAppearance(userId) {
      return appearanceOf(userId);
    },
    async setAppearance(userId, patch) {
      const row = appearanceRows.get(userId) ?? { ...DEFAULT_APPEARANCE, webp: null as Buffer | null, version: 0 };
      Object.assign(row, patch);
      if (patch.wallpaper && patch.wallpaper !== "custom") Object.assign(row, { seed: null, webp: null });
      row.version += 1;
      appearanceRows.set(userId, row);
      return appearanceOf(userId);
    },
    async setWallpaper(userId, upload) {
      const row = appearanceRows.get(userId) ?? { ...DEFAULT_APPEARANCE, webp: null as Buffer | null, version: 0 };
      Object.assign(row, upload ? { wallpaper: "custom", seed: upload.seed, webp: upload.webp } : { wallpaper: "dusk", seed: null, webp: null });
      row.version += 1;
      appearanceRows.set(userId, row);
      return appearanceOf(userId);
    },
    async getWallpaper(userId) {
      const row = appearanceRows.get(userId);
      return row?.wallpaper === "custom" ? row.webp : null;
    },
    async listSavedFilters(userId) {
      return savedFilters
        .filter((f) => f.userId === userId)
        .map(asFilter)
        .reverse();
    },
    async createSavedFilter(userId, input) {
      if (nameTaken(userId, input.name)) return "duplicate";
      const row = { ...input, id: randomUUID(), userId };
      savedFilters.push(row);
      return asFilter(row);
    },
    async renameSavedFilter(userId, id, name) {
      const row = savedFilters.find((f) => f.id === id && f.userId === userId);
      if (!row) return null;
      if (nameTaken(userId, name, id)) return "duplicate";
      row.name = name;
      return asFilter(row);
    },
    async deleteSavedFilter(userId, id) {
      const i = savedFilters.findIndex((f) => f.id === id && f.userId === userId);
      if (i < 0) return false;
      savedFilters.splice(i, 1);
      return true;
    },
    async findSavedFilterByName(userId, name) {
      const row = savedFilters.find((f) => f.userId === userId && f.name.toLowerCase() === name.toLowerCase());
      return row ? asFilter(row) : null;
    },
    async createApiKey(userId, name, tokenHash, prefix) {
      const key = { id: randomUUID(), name, prefix, createdAt: new Date().toISOString(), lastUsedAt: null };
      apiKeys.push({ ...key, userId, tokenHash, revoked: false });
      return key;
    },
    async listApiKeys(userId) {
      return apiKeys
        .filter((k) => k.userId === userId && !k.revoked)
        .map(({ id, name, prefix, createdAt, lastUsedAt }) => ({ id, name, prefix, createdAt, lastUsedAt }))
        .reverse();
    },
    async revokeApiKey(userId, id) {
      const k = apiKeys.find((x) => x.id === id && x.userId === userId && !x.revoked);
      if (!k) return false;
      k.revoked = true;
      return true;
    },
    async findApiKeyUser(tokenHash) {
      const k = apiKeys.find((x) => x.tokenHash === tokenHash && !x.revoked);
      const u = k && users.find((x) => x.id === k.userId);
      if (!k || !u) return null;
      k.lastUsedAt = new Date().toISOString();
      return { id: u.id, email: u.email, displayName: u.displayName, timezone: u.timezone };
    },
    async addTodoNote(userId, todoId, body, source) {
      const t = todos.find((x) => x.id === todoId && x.userId === userId);
      if (!t) return null;
      const next = t.note ? `${t.note}\n\n${body}` : body;
      if (next.length > 2000) throw new Error(NOTE_TOO_LONG);
      t.note = next;
      return { id: randomUUID(), body, source, createdAt: new Date().toISOString() };
    },
    async getTodoDetail(userId, todoId) {
      const found = readable(userId, todoId);
      if (!found) return null;
      const detail = withAtts(found.t);
      if (found.access === "shared") {
        const { notes: _notes, ...rest } = detail;
        return { ...rest, tags: [], annotationCount: 0, access: "shared" };
      }
      const annotationCount = annotations.filter((a) => annotationOwners.get(a.id) === userId && a.todoId === todoId).length;
      return { ...detail, annotationCount, access: "owner" };
    },
    async listThread(userId, todoId) {
      if (!readable(userId, todoId)) return null;
      const items: ThreadItem[] = [
        ...comments.filter((c) => c.todoId === todoId).map(({ todoId: _t, userId: _u, ...c }) => ({ type: "comment" as const, ...c })),
        ...notes.filter((n) => n.todoId === todoId).map((n) => ({ type: "comment" as const, id: n.id, body: n.body, source: n.source, createdAt: n.createdAt, editedAt: null })),
        ...events.filter((e) => e.todoId === todoId).map(({ todoId: _t, ...e }) => ({ type: "activity" as const, ...e })),
      ];
      return items.sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
    },
    async addComment(userId, todoId, body, source = "user") {
      if (!todos.some((x) => x.id === todoId && x.userId === userId)) return null;
      const c = { id: randomUUID(), todoId, userId, body, source, createdAt: new Date((stamp += 1)).toISOString(), editedAt: null };
      comments.push(c);
      return { id: c.id, body, source, createdAt: c.createdAt, editedAt: null };
    },
    async updateComment(userId, todoId, commentId, body) {
      const c = comments.find((x) => x.id === commentId && x.todoId === todoId && x.userId === userId);
      if (!c) return null;
      c.body = body;
      c.editedAt = new Date((stamp += 1)).toISOString();
      return { id: c.id, body: c.body, source: c.source, createdAt: c.createdAt, editedAt: c.editedAt };
    },
    async deleteComment(userId, todoId, commentId) {
      const i = comments.findIndex((x) => x.id === commentId && x.todoId === todoId && x.userId === userId);
      if (i < 0) return false;
      comments.splice(i, 1);
      return true;
    },
    async listLists(userId) {
      return lists.filter((l) => l.userId === userId).map(asList);
    },
    async createList(userId, name) {
      const l = { id: randomUUID(), userId, name, createdAt: new Date().toISOString() };
      lists.push(l);
      return asList(l);
    },
    async renameList(userId, id, name) {
      const l = lists.find((x) => x.id === id && x.userId === userId);
      if (!l) return null;
      l.name = name;
      return asList(l);
    },
    async deleteList(userId, id) {
      const i = lists.findIndex((x) => x.id === id && x.userId === userId);
      if (i < 0) return false;
      lists.splice(i, 1);
      shares = shares.filter((x) => x.listId !== id);
      invites = invites.filter((x) => x.listId !== id);
      for (const t of todos) if (t.listId === id) t.listId = null;
      return true;
    },
    async listShares(userId, listId) {
      if (!owns(userId, listId)) return null;
      return [
        ...shares
          .filter((x) => x.listId === listId)
          .map((x) => ({ id: x.userId, email: users.find((u) => u.id === x.userId)?.email ?? "" })),
        ...invites.filter((x) => x.listId === listId).map((x) => ({ id: x.id, email: x.email })),
      ];
    },
    async addInvite(userId, listId, email) {
      if (!owns(userId, listId)) return false;
      if (!invites.some((x) => x.listId === listId && x.email === email)) {
        invites.push({ id: `inv-${invites.length + 1}`, listId, email });
      }
      return true;
    },
    async addShare(userId, listId, recipientId) {
      if (!owns(userId, listId)) return false;
      if (!shares.some((x) => x.listId === listId && x.userId === recipientId)) {
        shares.push({ listId, userId: recipientId });
      }
      return true;
    },
    async removeShare(userId, listId, recipientId) {
      if (!owns(userId, listId)) return false;
      const before = shares.length + invites.length;
      shares = shares.filter((x) => !(x.listId === listId && x.userId === recipientId));
      invites = invites.filter((x) => !(x.listId === listId && x.id === recipientId));
      return shares.length + invites.length < before;
    },
    async listSharedLists(userId) {
      return shares
        .filter((x) => x.userId === userId)
        .flatMap((x) => {
          const l = lists.find((y) => y.id === x.listId);
          const owner = l && users.find((u) => u.id === l.userId);
          return l && owner ? [{ id: l.id, name: l.name, ownerEmail: owner.email }] : [];
        });
    },
    async listSharedTodos(userId, listId) {
      if (!shares.some((x) => x.listId === listId && x.userId === userId)) return null;
      return todos.filter((t) => t.listId === listId).map((t) => ({ ...strip(t), tags: [] }));
    },
  };
  return { store, users, sessions, atts, apiKeys, notes };
}

async function stageByName(app: ReturnType<typeof createApp>, cookie: string, name: string): Promise<Stage> {
  const list = (await request(app).get("/api/stages").set("Cookie", cookie)).body as Stage[];
  const found = list.find((s) => s.name === name);
  if (!found) throw new Error(`no stage ${name}`);
  return found;
}

async function signup(app: ReturnType<typeof createApp>, email: string, password: string = validPassword) {
  const res = await request(app).post("/api/auth/signup").send({ email, password });
  const cookie = (res.headers["set-cookie"] as unknown as string[] | undefined)?.[0]?.split(";")[0] ?? "";
  return { res, cookie };
}

describe("auth", () => {
  it("signs up, logs in and returns the current user without leaking the password", async () => {
    const { store, users } = memoryStore();
    const app = createApp(store);
    const { res, cookie } = await signup(app, "  Ann@Example.com ");
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), email: "ann@example.com", displayName: null, timezone: null });
    expect(JSON.stringify(res.body)).not.toContain("password");
    expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly/i);
    expect(res.headers["set-cookie"][0]).toMatch(/SameSite=Lax/i);
    expect(users[0].passwordHash).not.toContain(validPassword);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "ANN@example.com", password: validPassword });
    expect(login.status).toBe(200);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe("ann@example.com");
  });

  it("rejects duplicate email, bad input and wrong password", async () => {
    const app = createApp(memoryStore().store);
    await signup(app, "a@example.com");
    expect((await signup(app, "A@example.com")).res.status).toBe(409);
    expect((await signup(app, "nope", validPassword)).res.status).toBe(400);
    expect((await signup(app, "b@example.com", "short")).res.status).toBe(400);
    const bad = await request(app).post("/api/auth/login").send({ email: "a@example.com", password: otherPassword });
    expect(bad.status).toBe(401);
    expect(bad.body).toEqual({ error: "Invalid email or password" });
    const unknown = await request(app)
      .post("/api/auth/login")
      .send({ email: "zzz@example.com", password: validPassword });
    expect(unknown.status).toBe(401);
  });

  it("401s on missing, unknown and expired sessions, and logout invalidates", async () => {
    const { store, sessions } = memoryStore();
    const app = createApp(store);
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Cookie", "sid=bogus")).status).toBe(401);

    const { cookie } = await signup(app, "a@example.com");
    const out = await request(app).post("/api/auth/logout").set("Cookie", cookie);
    expect(out.status).toBe(204);
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie)).status).toBe(401);

    const second = await signup(app, "b@example.com");
    for (const s of sessions.values()) s.expiresAt = new Date(Date.now() - 1000);
    expect((await request(app).get("/api/auth/me").set("Cookie", second.cookie)).status).toBe(401);
  });
});

describe("todos", () => {
  it("requires a session", async () => {
    const app = createApp(memoryStore().store);
    expect((await request(app).get("/api/todos")).status).toBe(401);
    expect((await request(app).post("/api/todos").send({ title: "x" })).status).toBe(401);
  });

  it("rejects empty and oversized titles", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    for (const title of ["", "   ", "x".repeat(201)]) {
      const res = await request(app).post("/api/todos").set("Cookie", cookie).send({ title });
      expect(res.status).toBe(400);
    }
  });

  it("creates, lists newest first, patches and deletes own todos", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const first = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "first" });
    expect(first.status).toBe(201);
    await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "second" });
    const list = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(list.body.map((t: Todo) => t.title)).toEqual(["second", "first"]);
    const patched = await request(app).patch(`/api/todos/${first.body.id}`).set("Cookie", cookie).send({ done: true });
    expect(patched.status).toBe(200);
    expect(patched.body.done).toBe(true);
    expect((await request(app).delete(`/api/todos/${first.body.id}`).set("Cookie", cookie)).status).toBe(204);
  });

  it("renames a todo through PATCH and rejects a blank or over-long title", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const todo = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "before" });
    const renamed = await request(app).patch(`/api/todos/${todo.body.id}`).set("Cookie", cookie).send({ title: "  after  " });
    expect(renamed.status).toBe(200);
    expect(renamed.body.title).toBe("after");
    expect((await request(app).patch(`/api/todos/${todo.body.id}`).set("Cookie", cookie).send({ title: "   " })).status).toBe(400);
    expect((await request(app).patch(`/api/todos/${todo.body.id}`).set("Cookie", cookie).send({ title: "x".repeat(201) })).status).toBe(400);
  });

  it("isolates users: another user's todo is 404 and never listed", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com");
    const todo = await request(app).post("/api/todos").set("Cookie", a.cookie).send({ title: "secret" });
    expect((await request(app).get("/api/todos").set("Cookie", b.cookie)).body).toEqual([]);
    const patch = await request(app).patch(`/api/todos/${todo.body.id}`).set("Cookie", b.cookie).send({ done: true });
    expect(patch.status).toBe(404);
    expect((await request(app).delete(`/api/todos/${todo.body.id}`).set("Cookie", b.cookie)).status).toBe(404);
    expect((await request(app).get("/api/todos").set("Cookie", a.cookie)).body).toHaveLength(1);
  });
});

describe("todo due dates", () => {
  it("sets, clears and preserves the due date; rejects bad input", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const plain = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "plain" });
    expect(plain.body.dueDate).toBeNull();
    const made = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "x", dueDate: "2026-12-01" });
    expect(made.status).toBe(201);
    expect(made.body.dueDate).toBe("2026-12-01");
    const list = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(list.body.find((t: Todo) => t.id === made.body.id).dueDate).toBe("2026-12-01");
    const done = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ done: true });
    expect(done.body.dueDate).toBe("2026-12-01");
    const cleared = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ dueDate: null });
    expect(cleared.body.dueDate).toBeNull();
    expect(cleared.body.done).toBe(true);
    for (const body of [{ dueDate: "2026-13-45" }, { dueDate: "tomorrow" }, {}]) {
      const res = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send(body);
      expect(res.status).toBe(400);
    }
  });
});

describe("todo effort and end date", () => {
  const post = (app: ReturnType<typeof createApp>, cookie: string, body: object) =>
    request(app).post("/api/todos").set("Cookie", cookie).send(body);

  it("accepts 0, 999 and one decimal, rejects the rest, and clears with null", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    for (const effortHours of [0, 999, 0.3, 12.5]) {
      const res = await post(app, cookie, { title: "x", effortHours });
      expect(res.status).toBe(201);
      expect(res.body.effortHours).toBe(effortHours);
    }
    expect((await post(app, cookie, { title: "none" })).body.effortHours).toBeNull();
    const made = await post(app, cookie, { title: "y", effortHours: 2 });
    for (const effortHours of [-1, 1000, "abc", 1.25]) {
      for (const res of [
        await post(app, cookie, { title: "z", effortHours }),
        await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ effortHours }),
      ]) {
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "Effort must be between 0 and 999 hours" });
      }
    }
    const patched = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ effortHours: 7.5 });
    expect(patched.body.effortHours).toBe(7.5);
    const cleared = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ effortHours: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.effortHours).toBeNull();
  });

  it("sets endDate when done, clears it on reopen, and ignores a written endDate", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const today = new Date().toISOString().slice(0, 10);
    const made = await post(app, cookie, { title: "x", endDate: "2000-01-01" });
    expect(made.body.endDate).toBeNull();
    const url = `/api/todos/${made.body.id}`;
    const done = await request(app).patch(url).set("Cookie", cookie).send({ done: true, endDate: "2000-01-01" });
    expect(done.body.endDate).toBe(today);
    const listed = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(listed.body.find((t: Todo) => t.id === made.body.id).endDate).toBe(today);
    const reopened = await request(app).patch(url).set("Cookie", cookie).send({ done: false });
    expect(reopened.body.endDate).toBeNull();
  });

  it("reports late todos and summed effort in the stats", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    await post(app, cookie, { title: "late", dueDate: "2000-01-01", stageId: (await stageByName(app, cookie, "Done")).id, effortHours: 2.5 });
    await post(app, cookie, { title: "on time", dueDate: "2999-01-01", stageId: (await stageByName(app, cookie, "Done")).id, effortHours: 1 });
    await post(app, cookie, { title: "no due", stageId: (await stageByName(app, cookie, "Done")).id });
    await post(app, cookie, { title: "open", effortHours: 4 });
    const stats = (await request(app).get("/api/todos/stats").set("Cookie", cookie)).body as TodoStats;
    expect(stats.lateCount).toBe(1);
    expect(stats.effort).toEqual({ planned: 7.5, done: 3.5 });
  });
});

describe("todo notes", () => {
  it("round-trips, clears and normalizes the note; rejects oversize", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const plain = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "plain" });
    expect(plain.body.note).toBeNull();
    const made = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "x", note: "**bold**" });
    expect(made.status).toBe(201);
    const list = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(list.body.find((t: Todo) => t.id === made.body.id).note).toBe("**bold**");
    const blank = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ note: "  " });
    expect(blank.body.note).toBeNull();
    await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ note: "hi" });
    const cleared = await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ note: null });
    expect(cleared.body.note).toBeNull();
    const long = "a".repeat(2001);
    expect((await request(app).patch(`/api/todos/${made.body.id}`).set("Cookie", cookie).send({ note: long })).status).toBe(400);
    expect((await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "y", note: long })).status).toBe(400);
  });
});

describe("profile", () => {
  it("trims and saves the display name, and /me reflects it", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "ada@example.com");
    const res = await request(app).patch("/api/auth/profile").set("Cookie", cookie).send({ displayName: "  Ada " });
    expect(res.status).toBe(200);
    expect(res.body.displayName).toBe("Ada");
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.body.displayName).toBe("Ada");
  });

  it("rejects empty, whitespace-only, over-long and missing names", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "ada@example.com");
    for (const body of [{ displayName: "" }, { displayName: "   " }, { displayName: "x".repeat(51) }, {}]) {
      const res = await request(app).patch("/api/auth/profile").set("Cookie", cookie).send(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Enter a display name of 1–50 characters or a timezone" });
    }
  });

  it("accepts a timezone alone and rejects an unknown zone", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "ada@example.com");
    const ok = await request(app).patch("/api/auth/profile").set("Cookie", cookie).send({ timezone: "Pacific/Auckland" });
    expect(ok.status).toBe(200);
    expect(ok.body.timezone).toBe("Pacific/Auckland");
    const bad = await request(app).patch("/api/auth/profile").set("Cookie", cookie).send({ timezone: "Mars/Base" });
    expect(bad.status).toBe(400);
  });

  it("saves the zone from X-Timezone on the first request with a new one and ignores invalid values", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "ada@example.com");
    const bad = await request(app).get("/api/auth/me").set("Cookie", cookie).set("X-Timezone", "Not/AZone");
    expect(bad.status).toBe(200);
    expect(bad.body.timezone).toBeNull();
    const first = await request(app).get("/api/auth/me").set("Cookie", cookie).set("X-Timezone", "Pacific/Auckland");
    expect(first.body.timezone).toBe("Pacific/Auckland");
    const later = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(later.body.timezone).toBe("Pacific/Auckland");
  });

  it("requires a session", async () => {
    const app = createApp(memoryStore().store);
    const res = await request(app).patch("/api/auth/profile").send({ displayName: "Ada" });
    expect(res.status).toBe(401);
  });

  it("never changes another user's display name", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com");
    await request(app).patch("/api/auth/profile").set("Cookie", a.cookie).send({ displayName: "Alice", id: b.res.body.id });
    expect((await request(app).get("/api/auth/me").set("Cookie", b.cookie)).body.displayName).toBeNull();
    expect((await request(app).get("/api/auth/me").set("Cookie", a.cookie)).body.displayName).toBe("Alice");
  });
});

describe("lists and sharing", () => {
  async function setup() {
    const app = createApp(memoryStore().store);
    const owner = await signup(app, "owner@example.com");
    const rec = await signup(app, "rec@example.com");
    const other = await signup(app, "other@example.com");
    const list = (await request(app).post("/api/lists").set("Cookie", owner.cookie).send({ name: "Groceries" })).body;
    return { app, owner, rec, other, list };
  }
  const share = (app: ReturnType<typeof createApp>, cookie: string, id: string, email: string) =>
    request(app).post(`/api/lists/${id}/shares`).set("Cookie", cookie).send({ email });

  it("creates a list that appears in GET and requires sign-in", async () => {
    const { app, owner, list } = await setup();
    expect(list).toMatchObject({ name: "Groceries", shareCount: 0 });
    const res = await request(app).get("/api/lists").set("Cookie", owner.cookie);
    expect(res.body.map((l: List) => l.id)).toEqual([list.id]);
    expect((await request(app).get("/api/lists")).status).toBe(401);
    expect((await request(app).post("/api/lists").set("Cookie", owner.cookie).send({ name: " " })).status).toBe(400);
  });

  it("moves a todo into an own list and filters by listId, but not into another user's list", async () => {
    const { app, owner, other, list } = await setup();
    const todo = (await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "milk" })).body;
    expect(todo.listId).toBeNull();
    const moved = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", owner.cookie).send({ listId: list.id });
    expect(moved.body.listId).toBe(list.id);
    const filtered = await request(app).get(`/api/todos?listId=${list.id}`).set("Cookie", owner.cookie);
    expect(filtered.body).toHaveLength(1);

    const theirs = (await request(app).post("/api/lists").set("Cookie", other.cookie).send({ name: "Theirs" })).body;
    const bad = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", owner.cookie).send({ listId: theirs.id });
    expect(bad.status).toBe(404);
    const after = await request(app).get("/api/todos").set("Cookie", owner.cookie);
    expect(after.body[0].listId).toBe(list.id);
  });

  it("gives a recipient read-only access and nothing else", async () => {
    const { app, owner, rec, list } = await setup();
    const todo = (
      await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "milk", listId: list.id })
    ).body;
    expect((await share(app, owner.cookie, list.id, "rec@example.com")).status).toBe(200);

    const shared = await request(app).get("/api/shared-lists").set("Cookie", rec.cookie);
    expect(shared.body).toEqual([{ id: list.id, name: "Groceries", ownerEmail: "owner@example.com" }]);
    const todos = await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", rec.cookie);
    expect(todos.body.map((t: Todo) => t.id)).toEqual([todo.id]);
    expect((await request(app).get("/api/todos").set("Cookie", rec.cookie)).body).toEqual([]);

    const c = { Cookie: rec.cookie };
    expect((await request(app).patch(`/api/todos/${todo.id}`).set(c).send({ done: true })).status).toBe(404);
    expect((await request(app).delete(`/api/todos/${todo.id}`).set(c)).status).toBe(404);
    expect((await request(app).patch(`/api/lists/${list.id}`).set(c).send({ name: "x" })).status).toBe(404);
    expect((await request(app).delete(`/api/lists/${list.id}`).set(c)).status).toBe(404);
    expect((await request(app).get(`/api/lists/${list.id}/shares`).set(c)).status).toBe(404);
    expect((await share(app, rec.cookie, list.id, "other@example.com")).status).toBe(404);
    expect((await request(app).delete(`/api/lists/${list.id}/shares/${rec.res.body.id}`).set(c)).status).toBe(404);
    const unchanged = await request(app).get("/api/todos").set("Cookie", owner.cookie);
    expect(unchanged.body[0]).toMatchObject({ done: false });
  });

  it("returns 404 to a recipient straight after unsharing", async () => {
    const { app, owner, rec, list } = await setup();
    await share(app, owner.cookie, list.id, "rec@example.com");
    const shares = await request(app).get(`/api/lists/${list.id}/shares`).set("Cookie", owner.cookie);
    expect(shares.body).toEqual([{ id: rec.res.body.id, email: "rec@example.com" }]);
    const del = await request(app).delete(`/api/lists/${list.id}/shares/${rec.res.body.id}`).set("Cookie", owner.cookie);
    expect(del.status).toBe(204);
    expect((await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", rec.cookie)).status).toBe(404);
    expect((await request(app).get("/api/shared-lists").set("Cookie", rec.cookie)).body).toEqual([]);
  });

  it("hides the list from a third user entirely", async () => {
    const { app, owner, other, list } = await setup();
    await share(app, owner.cookie, list.id, "rec@example.com");
    const c = { Cookie: other.cookie };
    expect((await request(app).get(`/api/shared-lists/${list.id}/todos`).set(c)).status).toBe(404);
    expect((await request(app).get(`/api/lists/${list.id}/shares`).set(c)).status).toBe(404);
    expect((await request(app).patch(`/api/lists/${list.id}`).set(c).send({ name: "x" })).status).toBe(404);
    expect((await request(app).delete(`/api/lists/${list.id}`).set(c)).status).toBe(404);
    expect((await share(app, other.cookie, list.id, "rec@example.com")).status).toBe(404);
    expect((await request(app).get("/api/lists").set(c)).body).toEqual([]);
  });

  it("answers identically for registered and unregistered emails", async () => {
    const { app, owner, list } = await setup();
    const known = await share(app, owner.cookie, list.id, "rec@example.com");
    const unknown = await share(app, owner.cookie, list.id, "nobody@example.com");
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual({ message: "If this person has an account, they'll see the list" });
    expect(known.body).toEqual(unknown.body);
    expect((await share(app, owner.cookie, list.id, "rec@example.com")).body).toEqual(known.body);
  });

  it("stores unknown emails as inert invites: listed, removable, no access, no auto-grant", async () => {
    const { app, owner, list } = await setup();
    await share(app, owner.cookie, list.id, "later@example.com");
    const listed = (await request(app).get(`/api/lists/${list.id}/shares`).set("Cookie", owner.cookie)).body;
    expect(listed).toEqual([{ id: expect.any(String), email: "later@example.com" }]);
    expect((await request(app).get("/api/lists").set("Cookie", owner.cookie)).body[0].shareCount).toBe(0);

    const later = await signup(app, "later@example.com");
    expect((await request(app).get("/api/shared-lists").set("Cookie", later.cookie)).body).toEqual([]);
    expect((await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", later.cookie)).status).toBe(404);

    const del = await request(app).delete(`/api/lists/${list.id}/shares/${listed[0].id}`).set("Cookie", owner.cookie);
    expect(del.status).toBe(204);
    expect((await request(app).get(`/api/lists/${list.id}/shares`).set("Cookie", owner.cookie)).body).toEqual([]);
  });

  it("keeps malformed, self and unknown-list errors independent of accounts", async () => {
    const { app, owner, list } = await setup();
    expect((await share(app, owner.cookie, list.id, "not-an-email")).status).toBe(400);
    expect((await share(app, owner.cookie, list.id, "owner@example.com")).status).toBe(400);
    expect((await share(app, owner.cookie, "missing", "nobody@example.com")).status).toBe(404);
    expect((await share(app, owner.cookie, "missing", "rec@example.com")).status).toBe(404);
    const lists = await request(app).get("/api/lists").set("Cookie", owner.cookie);
    expect(lists.body[0].shareCount).toBe(0);
  });

  it("deleting a list keeps its todos with listId null and drops its shares", async () => {
    const { app, owner, rec, list } = await setup();
    await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "milk", listId: list.id });
    await share(app, owner.cookie, list.id, "rec@example.com");
    expect((await request(app).delete(`/api/lists/${list.id}`).set("Cookie", owner.cookie)).status).toBe(204);
    const todos = await request(app).get("/api/todos").set("Cookie", owner.cookie);
    expect(todos.body).toHaveLength(1);
    expect(todos.body[0].listId).toBeNull();
    expect((await request(app).get("/api/shared-lists").set("Cookie", rec.cookie)).body).toEqual([]);
  });
});

describe("todo attachments", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from("pngdata")]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("jpegdata")]);

  async function setup() {
    const mem = memoryStore();
    const app = createApp(mem.store);
    const owner = await signup(app, "owner@example.com");
    const other = await signup(app, "other@example.com");
    const rec = await signup(app, "rec@example.com");
    const list = (await request(app).post("/api/lists").set("Cookie", owner.cookie).send({ name: "L" })).body;
    const todo = (await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "t", listId: list.id })).body;
    await request(app).post(`/api/lists/${list.id}/shares`).set("Cookie", owner.cookie).send({ email: "rec@example.com" });
    return { ...mem, app, owner, other, rec, list, todo };
  }
  const upload = (app: ReturnType<typeof createApp>, cookie: string, id: string, type: string, body: Buffer) =>
    request(app).post(`/api/todos/${id}/attachments`).set("Cookie", cookie).set("Content-Type", type).send(body);

  it("stores PNG and JPEG, lists them on the todo and serves the bytes with safe headers", async () => {
    const { app, owner, todo } = await setup();
    const a = await upload(app, owner.cookie, todo.id, "image/png", png);
    expect(a.status).toBe(201);
    expect(a.body).toEqual({ id: expect.any(String), contentType: "image/png", size: png.length, createdAt: expect.any(String) });
    expect((await upload(app, owner.cookie, todo.id, "image/jpeg", jpeg)).status).toBe(201);

    const todos = await request(app).get("/api/todos").set("Cookie", owner.cookie);
    expect(todos.body[0].attachments).toHaveLength(2);
    expect(JSON.stringify(todos.body)).not.toContain("pngdata");

    const got = await request(app)
      .get(`/api/todos/${todo.id}/attachments/${a.body.id}`)
      .set("Cookie", owner.cookie)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(got.status).toBe(200);
    expect(got.body.equals(png)).toBe(true);
    expect(got.headers["content-type"]).toBe("image/png");
    expect(got.headers["x-content-type-options"]).toBe("nosniff");
    expect(got.headers["cache-control"]).toBe("private, max-age=0, must-revalidate");
    expect(got.headers["content-disposition"]).toBe("inline");
  });

  it("returns attachments on create and patch responses", async () => {
    const { app, owner, todo } = await setup();
    expect(todo.attachments).toEqual([]);
    await upload(app, owner.cookie, todo.id, "image/png", png);
    const patched = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", owner.cookie).send({ done: true });
    expect(patched.body.attachments).toHaveLength(1);
  });

  it("rejects a 4th image with 409", async () => {
    const { app, owner, todo, atts } = await setup();
    for (let i = 0; i < 3; i++) expect((await upload(app, owner.cookie, todo.id, "image/png", png)).status).toBe(201);
    const res = await upload(app, owner.cookie, todo.id, "image/jpeg", jpeg);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "A todo can have at most 3 images" });
    expect(atts).toHaveLength(3);
  });

  it("rejects wrong type, spoofed bytes, empty and oversize bodies with a JSON error and stores nothing", async () => {
    const { app, owner, todo, atts } = await setup();
    const wrong = await upload(app, owner.cookie, todo.id, "image/gif", png);
    expect(wrong.status).toBe(415);
    expect(wrong.body.error).toEqual(expect.any(String));
    expect((await upload(app, owner.cookie, todo.id, "application/json", Buffer.from("{}"))).status).toBe(415);
    expect((await upload(app, owner.cookie, todo.id, "image/png", jpeg)).status).toBe(400);
    expect((await upload(app, owner.cookie, todo.id, "image/png", Buffer.from("not an image"))).status).toBe(400);
    const empty = await upload(app, owner.cookie, todo.id, "image/png", Buffer.alloc(0));
    expect(empty.status).toBe(400);
    expect(empty.body.error).toEqual(expect.any(String));
    const big = await upload(app, owner.cookie, todo.id, "image/png", Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)]));
    expect(big.status).toBe(413);
    expect(big.body.error).toEqual(expect.any(String));
    expect(atts).toHaveLength(0);
  });

  it("accepts an image just under 2 MB, past the global JSON limit", async () => {
    const { app, owner, todo } = await setup();
    const body = Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024 - png.length - 1)]);
    expect(body.length).toBeLessThan(2 * 1024 * 1024);
    const res = await upload(app, owner.cookie, todo.id, "image/png", body);
    expect(res.status).toBe(201);
    expect(res.body.size).toBe(body.length);
  });

  it("hides attachments from other users, anonymous callers and shared-list recipients", async () => {
    const { app, owner, other, rec, todo, list } = await setup();
    const a = (await upload(app, owner.cookie, todo.id, "image/png", png)).body;
    const url = `/api/todos/${todo.id}/attachments/${a.id}`;
    for (const c of [other.cookie, rec.cookie]) {
      expect((await request(app).get(url).set("Cookie", c)).status).toBe(404);
      expect((await request(app).delete(url).set("Cookie", c)).status).toBe(404);
      expect((await upload(app, c, todo.id, "image/png", png)).status).toBe(404);
    }
    expect((await request(app).get(url)).status).toBe(401);
    expect((await request(app).delete(url)).status).toBe(401);
    const shared = await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", rec.cookie);
    expect(shared.status).toBe(200);
    expect(shared.body[0]).not.toHaveProperty("attachments");
  });

  it("deletes an attachment, and deleting the todo removes its attachments", async () => {
    const { app, owner, todo, atts } = await setup();
    const a = (await upload(app, owner.cookie, todo.id, "image/png", png)).body;
    await upload(app, owner.cookie, todo.id, "image/png", png);
    const url = `/api/todos/${todo.id}/attachments/${a.id}`;
    expect((await request(app).delete(url).set("Cookie", owner.cookie)).status).toBe(204);
    expect((await request(app).get(url).set("Cookie", owner.cookie)).status).toBe(404);
    expect(atts).toHaveLength(1);
    await request(app).delete(`/api/todos/${todo.id}`).set("Cookie", owner.cookie);
    expect(atts).toHaveLength(0);
  });
});

describe("tags and search", () => {
  const setup = async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "tags@example.com");
    const make = async (body: object, c = cookie) => (await request(app).post("/api/todos").set("Cookie", c).send(body)).body as Todo;
    const titles = async (qs: string, c = cookie) =>
      ((await request(app).get(`/api/todos${qs}`).set("Cookie", c)).body as Todo[]).map((t) => t.title);
    return { app, cookie, make, titles };
  };

  it("creates, patches, normalises and dedupes tags", async () => {
    const { app, cookie, make } = await setup();
    const plain = await make({ title: "plain" });
    expect(plain.tags).toEqual([]);
    const t = await make({ title: "a", tags: [" Home ", "HOME", "urgent"] });
    expect(t.tags).toEqual(["home", "urgent"]);
    const patched = await request(app).patch(`/api/todos/${t.id}`).set("Cookie", cookie).send({ tags: ["Work"] });
    expect(patched.status).toBe(200);
    expect(patched.body.tags).toEqual(["work"]);
    const cleared = await request(app).patch(`/api/todos/${t.id}`).set("Cookie", cookie).send({ tags: [] });
    expect(cleared.body.tags).toEqual([]);
  });

  it("rejects bad tag input with JSON 400s", async () => {
    const { app, cookie, make } = await setup();
    const t = await make({ title: "a" });
    const tooMany = Array.from({ length: 11 }, (_, i) => `t${i}`);
    for (const tags of [["x".repeat(31)], tooMany, [""], ["  "], "home", [1]]) {
      const post = await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "b", tags });
      expect(post.status).toBe(400);
      expect(post.body.error).toEqual(expect.any(String));
      const patch = await request(app).patch(`/api/todos/${t.id}`).set("Cookie", cookie).send({ tags });
      expect(patch.status).toBe(400);
    }
    for (const qs of [`?tags=${"x".repeat(31)}`, `?tags=${tooMany.join(",")}`, `?q=${"x".repeat(201)}`, "?q=a&q=b", "?tags[]=a", "?listId=a&listId=b"]) {
      const res = await request(app).get(`/api/todos${qs}`).set("Cookie", cookie);
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual(expect.any(String));
    }
  });

  it("filters by one tag, all tags, q and combinations; empty params mean no filter", async () => {
    const { cookie, make, titles } = await setup();
    await make({ title: "Buy milk", tags: ["home", "urgent"] });
    await make({ title: "Call mum", tags: ["home"] });
    await make({ title: "Milkshake", tags: ["work"] });
    expect(await titles("?tags=home")).toEqual(["Call mum", "Buy milk"]);
    expect(await titles("?tags=Home,URGENT")).toEqual(["Buy milk"]);
    expect(await titles("?tags=home,work")).toEqual([]);
    expect(await titles("?q=MILK")).toEqual(["Milkshake", "Buy milk"]);
    expect(await titles("?q=milk&tags=home")).toEqual(["Buy milk"]);
    expect(await titles("?q=%20milk%20&tags=")).toEqual(["Milkshake", "Buy milk"]);
    expect(await titles("?q=&tags=")).toHaveLength(3);
    expect(cookie).toBeTruthy();
  });

  it("keeps tags off shared-list views while the owner still sees them", async () => {
    const { app, cookie, make } = await setup();
    const rec = await signup(app, "rec-tags@example.com");
    const list = (await request(app).post("/api/lists").set("Cookie", cookie).send({ name: "Shared" })).body as List;
    const todo = await make({ title: "tagged", listId: list.id, tags: ["private"] });
    const share = await request(app).post(`/api/lists/${list.id}/shares`).set("Cookie", cookie).send({ email: "rec-tags@example.com" });
    expect(share.status).toBeLessThan(300);
    const shared = await request(app).get(`/api/shared-lists/${list.id}/todos`).set("Cookie", rec.cookie);
    expect(shared.status).toBe(200);
    expect(shared.body.map((t: Todo) => t.id)).toEqual([todo.id]);
    for (const t of shared.body as Todo[]) expect(t.tags).toEqual([]);
    expect(JSON.stringify(shared.body)).not.toContain("private");
    const own = await request(app).get("/api/todos").set("Cookie", cookie);
    expect(own.body.find((t: Todo) => t.id === todo.id).tags).toEqual(["private"]);
  });

  it("lists the caller's distinct sorted tags and never leaks another user's todos", async () => {
    const { app, cookie, make, titles } = await setup();
    const other = await signup(app, "other@example.com");
    await make({ title: "mine", tags: ["b", "a"] });
    await make({ title: "mine too", tags: ["a"] });
    await make({ title: "theirs", tags: ["a", "secret"] }, other.cookie);
    expect((await request(app).get("/api/tags").set("Cookie", cookie)).body).toEqual(["a", "b"]);
    expect((await request(app).get("/api/tags").set("Cookie", other.cookie)).body).toEqual(["a", "secret"]);
    expect(await titles("?tags=secret")).toEqual([]);
    expect(await titles("?q=theirs")).toEqual([]);
    expect(await titles("?tags=a")).toEqual(["mine too", "mine"]);
    expect((await request(app).get("/api/tags")).status).toBe(401);
  });
});

describe("todo stats", () => {
  const stats = async (app: ReturnType<typeof createApp>, cookie: string) =>
    (await request(app).get("/api/todos/stats").set("Cookie", cookie)).body as TodoStats;
  const add = (app: ReturnType<typeof createApp>, cookie: string, body: object) =>
    request(app).post("/api/todos").set("Cookie", cookie).send(body);

  it("requires a session", async () => {
    const app = createApp(memoryStore().store);
    expect((await request(app).get("/api/todos/stats")).status).toBe(401);
  });

  it("is all zeros with 14 zero-filled days for a new user", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const s = await stats(app, cookie);
    expect(s.counts).toEqual({ byCategory: { backlog: 0, notStarted: 0, inProgress: 0, done: 0, cancelled: 0 }, total: 0 });
    expect(s.byStage.map((r) => r.name)).toEqual(["To do", "In progress", "Done"]);
    expect(s.completionPercent).toBe(0);
    expect(s.overdue).toBe(0);
    expect(s.completedPerDay).toHaveLength(14);
    expect(s.completedPerDay.every((d) => d.count === 0)).toBe(true);
    expect(s.completedPerDay[13].date).toBe(new Date().toISOString().slice(0, 10));
    expect(s.completedPerDay[0].date < s.completedPerDay[13].date).toBe(true);
  });

  it("counts categories and rounds the completion percent", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const doneId = (await stageByName(app, cookie, "Done")).id;
    const doingId = (await stageByName(app, cookie, "In progress")).id;
    for (const stageId of [undefined, undefined, doingId, doneId]) await add(app, cookie, { title: "t", stageId });
    await add(app, cookie, { title: "d", stageId: doneId });
    await add(app, cookie, { title: "d", stageId: doneId });
    const s = await stats(app, cookie);
    expect(s.counts).toEqual({ byCategory: { backlog: 0, notStarted: 2, inProgress: 1, done: 3, cancelled: 0 }, total: 6 });
    expect(s.byStage.map((r) => r.count)).toEqual([2, 1, 3]);
    expect(s.completionPercent).toBe(50);
    expect(s.completedPerDay[13].count).toBe(3);
  });

  it("overdue excludes done todos and future due dates", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    await add(app, cookie, { title: "late", dueDate: "2000-01-01" });
    await add(app, cookie, { title: "late but done", dueDate: "2000-01-01", stageId: (await stageByName(app, cookie, "Done")).id });
    await add(app, cookie, { title: "later", dueDate: "2999-01-01" });
    expect((await stats(app, cookie)).overdue).toBe(1);
  });

  it("excludes another user's todos", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com", otherPassword);
    await add(app, b.cookie, { title: "theirs", stageId: (await stageByName(app, b.cookie, "Done")).id, dueDate: "2000-01-01" });
    const s = await stats(app, a.cookie);
    expect(s.counts.total).toBe(0);
    expect(s.completedPerDay.every((d) => d.count === 0)).toBe(true);
  });

  it("completing then un-completing moves the chart count", async () => {
    const app = createApp(memoryStore().store);
    const { cookie } = await signup(app, "a@example.com");
    const { id } = (await add(app, cookie, { title: "t" })).body as Todo;
    expect((await stats(app, cookie)).completedPerDay[13].count).toBe(0);
    await request(app).patch(`/api/todos/${id}`).set("Cookie", cookie).send({ done: true });
    expect((await stats(app, cookie)).completedPerDay[13].count).toBe(1);
    await request(app).patch(`/api/todos/${id}`).set("Cookie", cookie).send({ done: false });
    expect((await stats(app, cookie)).completedPerDay[13].count).toBe(0);
    await request(app).put("/api/todos/board").set("Cookie", cookie).send({ stageId: (await stageByName(app, cookie, "Done")).id, orderedIds: [id] });
    expect((await stats(app, cookie)).completedPerDay[13].count).toBe(1);
  });
});

describe("stages", () => {
  const setup = async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com", otherPassword);
    return { app, a, b };
  };
  const addTodo = async (app: ReturnType<typeof createApp>, cookie: string, body: object = {}) =>
    (await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "t", ...body })).body as Todo;
  const create = (app: ReturnType<typeof createApp>, cookie: string, body: object) =>
    request(app).post("/api/stages").set("Cookie", cookie).send(body);

  it("provisions the three defaults on first access and starts todos in To do", async () => {
    const { app, a } = await setup();
    const list = (await request(app).get("/api/stages").set("Cookie", a.cookie)).body as Stage[];
    expect(list.map((s) => [s.name, s.category, s.allowedNext])).toEqual([
      ["To do", "not_started", null],
      ["In progress", "in_progress", null],
      ["Done", "done", null],
    ]);
    const todo = await addTodo(app, a.cookie);
    expect(todo.stage).toMatchObject({ name: "To do", category: "not_started" });
    expect(todo.stageId).toBe(list[0].id);
    expect((await request(app).get("/api/stages")).status).toBe(401);
  });

  it("creates, updates and reorders stages and validates the input", async () => {
    const { app, a } = await setup();
    const created = await create(app, a.cookie, { name: " Review ", color: "#ff0000", category: "in_progress" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: "Review", color: "#ff0000", category: "in_progress", allowedNext: null, position: 3 });
    expect((await create(app, a.cookie, { name: "", color: "#ff0000", category: "done" })).status).toBe(400);
    expect((await create(app, a.cookie, { name: "x", color: "red", category: "done" })).status).toBe(400);
    expect((await create(app, a.cookie, { name: "x", color: "#ff0000", category: "nope" })).status).toBe(400);
    expect((await create(app, a.cookie, { name: "x".repeat(41), color: "#ff0000", category: "done" })).status).toBe(400);
    const url = `/api/stages/${created.body.id}`;
    const renamed = await request(app).patch(url).set("Cookie", a.cookie).send({ name: "QA", color: "#00ff00" });
    expect(renamed.body).toMatchObject({ name: "QA", color: "#00ff00", category: "in_progress" });
    expect((await request(app).patch(url).set("Cookie", a.cookie).send({ category: "done" })).status).toBe(400);
    expect((await request(app).patch("/api/stages/nope").set("Cookie", a.cookie).send({ name: "x" })).status).toBe(404);
    const ids = ((await request(app).get("/api/stages").set("Cookie", a.cookie)).body as Stage[]).map((s) => s.id);
    const reversed = [...ids].reverse();
    const order = await request(app).put("/api/stages/order").set("Cookie", a.cookie).send({ orderedIds: reversed });
    expect(order.status).toBe(200);
    expect((order.body as Stage[]).map((s) => s.id)).toEqual(reversed);
    expect((await request(app).put("/api/stages/order").set("Cookie", a.cookie).send({ orderedIds: ids.slice(1) })).status).toBe(400);
  });

  it("rejects another user's stage ids everywhere", async () => {
    const { app, a, b } = await setup();
    const theirs = await stageByName(app, b.cookie, "Done");
    const todo = await addTodo(app, a.cookie);
    expect((await request(app).patch(`/api/stages/${theirs.id}`).set("Cookie", a.cookie).send({ name: "x" })).status).toBe(404);
    expect((await request(app).delete(`/api/stages/${theirs.id}`).set("Cookie", a.cookie)).status).toBe(404);
    expect((await create(app, a.cookie, { name: "x", color: "#ff0000", category: "backlog", allowedNext: [theirs.id] })).status).toBe(400);
    expect((await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", a.cookie).send({ stageId: theirs.id })).status).toBe(404);
    expect((await request(app).put("/api/todos/board").set("Cookie", a.cookie).send({ stageId: theirs.id, orderedIds: [todo.id] })).status).toBe(404);
    expect((await request(app).post("/api/todos").set("Cookie", a.cookie).send({ title: "x", stageId: theirs.id })).status).toBe(404);
  });

  it("sets done and endDate on a move into Done and clears them on reopening", async () => {
    const { app, a } = await setup();
    const todo = await addTodo(app, a.cookie);
    const doneStage = await stageByName(app, a.cookie, "Done");
    const todoStage = await stageByName(app, a.cookie, "To do");
    const url = `/api/todos/${todo.id}`;
    const done = await request(app).patch(url).set("Cookie", a.cookie).send({ stageId: doneStage.id });
    expect(done.body).toMatchObject({ done: true, stageId: doneStage.id, endDate: new Date().toISOString().slice(0, 10) });
    const reopened = await request(app).patch(url).set("Cookie", a.cookie).send({ stageId: todoStage.id });
    expect(reopened.body).toMatchObject({ done: false, endDate: null, stage: { category: "not_started" } });
    const ticked = await request(app).patch(url).set("Cookie", a.cookie).send({ done: true });
    expect(ticked.body).toMatchObject({ done: true, stageId: doneStage.id });
    const unticked = await request(app).patch(url).set("Cookie", a.cookie).send({ done: false });
    expect(unticked.body).toMatchObject({ done: false, stageId: todoStage.id, endDate: null });
  });

  it("excludes cancelled todos from totals, percent, overdue and late counts", async () => {
    const { app, a } = await setup();
    const cancelled = (await create(app, a.cookie, { name: "Dropped", color: "#444444", category: "cancelled" })).body as Stage;
    const doneStage = await stageByName(app, a.cookie, "Done");
    await addTodo(app, a.cookie, { stageId: doneStage.id });
    await addTodo(app, a.cookie, { stageId: cancelled.id, dueDate: "2000-01-01" });
    const s = (await request(app).get("/api/todos/stats").set("Cookie", a.cookie)).body as TodoStats;
    expect(s.counts.total).toBe(1);
    expect(s.counts.byCategory.cancelled).toBe(1);
    expect(s.completionPercent).toBe(100);
    expect(s.overdue).toBe(0);
    expect(s.byStage.find((r) => r.stageId === cancelled.id)?.count).toBe(1);
  });

  it("refuses the only Done or only Not started stage and moves todos when deleting another", async () => {
    const { app, a } = await setup();
    const doneStage = await stageByName(app, a.cookie, "Done");
    const todoStage = await stageByName(app, a.cookie, "To do");
    expect((await request(app).delete(`/api/stages/${doneStage.id}`).set("Cookie", a.cookie)).status).toBe(409);
    expect((await request(app).delete(`/api/stages/${todoStage.id}`).set("Cookie", a.cookie)).status).toBe(409);
    const doing = await stageByName(app, a.cookie, "In progress");
    const todo = await addTodo(app, a.cookie, { stageId: doing.id });
    const blocked = await request(app).delete(`/api/stages/${doing.id}`).set("Cookie", a.cookie);
    expect(blocked.status).toBe(409);
    expect(blocked.body).toMatchObject({ todoCount: 1 });
    expect((await request(app).delete(`/api/stages/${doing.id}?moveTo=${doing.id}`).set("Cookie", a.cookie)).status).toBe(400);
    expect((await request(app).delete(`/api/stages/${doing.id}?moveTo=nope`).set("Cookie", a.cookie)).status).toBe(400);
    expect((await request(app).delete(`/api/stages/${doing.id}?moveTo=${doneStage.id}`).set("Cookie", a.cookie)).status).toBe(204);
    const moved = ((await request(app).get("/api/todos").set("Cookie", a.cookie)).body as Todo[]).find((t) => t.id === todo.id);
    expect(moved).toMatchObject({ stageId: doneStage.id, done: true, endDate: new Date().toISOString().slice(0, 10) });
    expect(((await request(app).get("/api/stages").set("Cookie", a.cookie)).body as Stage[]).map((s) => s.name)).toEqual(["To do", "Done"]);
  });

  it("removes a deleted stage from other stages' allowedNext", async () => {
    const { app, a } = await setup();
    const extra = (await create(app, a.cookie, { name: "Extra", color: "#123456", category: "backlog" })).body as Stage;
    const todoStage = await stageByName(app, a.cookie, "To do");
    await request(app).patch(`/api/stages/${todoStage.id}`).set("Cookie", a.cookie).send({ allowedNext: [extra.id] });
    await request(app).delete(`/api/stages/${extra.id}`).set("Cookie", a.cookie);
    expect((await stageByName(app, a.cookie, "To do")).allowedNext).toEqual([]);
  });

  it("answers a disallowed move with 409 and the exact message on both PATCH and the board", async () => {
    const { app, a } = await setup();
    const todoStage = await stageByName(app, a.cookie, "To do");
    const doing = await stageByName(app, a.cookie, "In progress");
    const doneStage = await stageByName(app, a.cookie, "Done");
    await request(app).patch(`/api/stages/${todoStage.id}`).set("Cookie", a.cookie).send({ allowedNext: [doing.id] });
    const todo = await addTodo(app, a.cookie);
    const message = 'Moving from "To do" to "Done" is not allowed. Allowed moves from "To do": In progress.';
    const patched = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", a.cookie).send({ stageId: doneStage.id });
    expect(patched.status).toBe(409);
    expect(patched.body).toEqual({ error: message });
    const ticked = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", a.cookie).send({ done: true });
    expect(ticked.status).toBe(409);
    const board = await request(app).put("/api/todos/board").set("Cookie", a.cookie).send({ stageId: doneStage.id, orderedIds: [todo.id] });
    expect(board.status).toBe(409);
    expect(board.body).toEqual({ error: message });
    expect((await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", a.cookie).send({ stageId: doing.id })).status).toBe(200);
    await request(app).patch(`/api/stages/${doing.id}`).set("Cookie", a.cookie).send({ allowedNext: [] });
    const none = await request(app).patch(`/api/todos/${todo.id}`).set("Cookie", a.cookie).send({ stageId: doneStage.id });
    expect(none.body).toEqual({ error: 'Moving from "In progress" to "Done" is not allowed. Allowed moves from "In progress": none.' });
    const reorder = await request(app).put("/api/todos/board").set("Cookie", a.cookie).send({ stageId: doing.id, orderedIds: [todo.id] });
    expect(reorder.status).toBe(200);
  });
});

describe("annotations", () => {
  const put = (app: ReturnType<typeof createApp>, cookie: string, todoId: string, view: string, body: unknown) =>
    request(app).put(`/api/annotations/${todoId}/${view}`).set("Cookie", cookie).send({ body });
  const setup = async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "a@example.com");
    const b = await signup(app, "b@example.com", otherPassword);
    const todo = (await request(app).post("/api/todos").set("Cookie", a.cookie).send({ title: "t" })).body as Todo;
    return { app, a, b, todo };
  };

  it("requires a session", async () => {
    const app = createApp(memoryStore().store);
    expect((await request(app).get("/api/annotations?view=list")).status).toBe(401);
    expect((await request(app).put("/api/annotations/x/list").send({ body: "n" })).status).toBe(401);
    expect((await request(app).delete("/api/annotations/x/list")).status).toBe(401);
  });

  it("saves an annotation that only its owner sees", async () => {
    const { app, a, b, todo } = await setup();
    const saved = await put(app, a.cookie, todo.id, "board", "  remember this  ");
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ todoId: todo.id, view: "board", body: "remember this" });
    const mine = await request(app).get("/api/annotations?view=board").set("Cookie", a.cookie);
    expect(mine.body).toEqual([saved.body]);
    expect((await request(app).get("/api/annotations?view=list").set("Cookie", a.cookie)).body).toEqual([]);
    expect((await request(app).get("/api/annotations?view=board").set("Cookie", b.cookie)).body).toEqual([]);
  });

  it("404s for another user's todo and for a missing annotation", async () => {
    const { app, a, b, todo } = await setup();
    await put(app, a.cookie, todo.id, "list", "mine");
    expect((await put(app, b.cookie, todo.id, "list", "x")).status).toBe(404);
    expect((await request(app).delete(`/api/annotations/${todo.id}/list`).set("Cookie", b.cookie)).status).toBe(404);
    expect((await request(app).delete(`/api/annotations/${todo.id}/board`).set("Cookie", a.cookie)).status).toBe(404);
    expect((await request(app).delete(`/api/annotations/${todo.id}/list`).set("Cookie", a.cookie)).status).toBe(204);
  });

  it("updates in place on a second PUT", async () => {
    const { app, a, todo } = await setup();
    const first = await put(app, a.cookie, todo.id, "list", "one");
    await new Promise((r) => setTimeout(r, 5));
    const second = await put(app, a.cookie, todo.id, "list", "two");
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.body).toBe("two");
    expect(second.body.updatedAt > first.body.updatedAt).toBe(true);
    expect((await request(app).get("/api/annotations?view=list").set("Cookie", a.cookie)).body).toHaveLength(1);
  });

  it("rejects bad bodies and views", async () => {
    const { app, a, todo } = await setup();
    for (const body of ["x".repeat(501), "   ", "", 5, undefined]) {
      expect((await put(app, a.cookie, todo.id, "list", body)).status).toBe(400);
    }
    expect((await put(app, a.cookie, todo.id, "nope", "ok")).status).toBe(400);
    expect((await request(app).get("/api/annotations?view=nope").set("Cookie", a.cookie)).status).toBe(400);
    expect((await request(app).get("/api/annotations").set("Cookie", a.cookie)).status).toBe(400);
    expect((await put(app, a.cookie, todo.id, "list", "x".repeat(500))).status).toBe(200);
  });

  it("removes annotations when the todo is deleted", async () => {
    const { app, a, todo } = await setup();
    await put(app, a.cookie, todo.id, "list", "gone soon");
    await request(app).delete(`/api/todos/${todo.id}`).set("Cookie", a.cookie);
    expect((await request(app).get("/api/annotations?view=list").set("Cookie", a.cookie)).body).toEqual([]);
  });
});

describe("api keys", () => {
  it("returns the key once, lists without secrets, and revokes", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const a = await signup(app, "keya@example.com");
    const created = await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name: " laptop " });
    expect(created.status).toBe(201);
    expect(created.body.key).toMatch(/^tdk_[A-Za-z0-9_-]{43}$/);
    expect(created.body.name).toBe("laptop");
    expect(created.body.prefix).toBe(created.body.key.slice(0, 8));

    const list = await request(app).get("/api/keys").set("Cookie", a.cookie);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].lastUsedAt).toBeNull();
    expect(JSON.stringify(list.body)).not.toContain(created.body.key);
    expect(list.body[0]).not.toHaveProperty("key");
    expect(list.body[0]).not.toHaveProperty("tokenHash");

    expect((await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", a.cookie)).status).toBe(204);
    expect((await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", a.cookie)).status).toBe(404);
    expect((await request(app).get("/api/keys").set("Cookie", a.cookie)).body).toEqual([]);
  });

  it("rejects bad names and unauthenticated or key-authenticated callers", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "keyb@example.com");
    for (const name of ["", "   ", "x".repeat(61), 5]) {
      expect((await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name })).status).toBe(400);
    }
    expect((await request(app).get("/api/keys")).status).toBe(401);
    const created = await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name: "k" });
    const viaBearer = await request(app).get("/api/keys").set("Authorization", `Bearer ${created.body.key}`);
    expect(viaBearer.status).toBe(401);
  });

  it("does not let another user list or revoke a key", async () => {
    const app = createApp(memoryStore().store);
    const a = await signup(app, "keyc@example.com");
    const b = await signup(app, "keyd@example.com", otherPassword);
    const created = await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name: "k" });
    expect((await request(app).get("/api/keys").set("Cookie", b.cookie)).body).toEqual([]);
    expect((await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", b.cookie)).status).toBe(404);
    expect((await request(app).get("/api/keys").set("Cookie", a.cookie)).body).toHaveLength(1);
  });

  it("resolves a key to its user until it is revoked", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const a = await signup(app, "keye@example.com");
    const created = await request(app).post("/api/keys").set("Cookie", a.cookie).send({ name: "k" });
    const hash = hashToken(created.body.key);
    expect((await store.findApiKeyUser(hash))?.email).toBe("keye@example.com");
    expect((await request(app).get("/api/keys").set("Cookie", a.cookie)).body[0].lastUsedAt).not.toBeNull();
    await request(app).delete(`/api/keys/${created.body.id}`).set("Cookie", a.cookie);
    expect(await store.findApiKeyUser(hash)).toBeNull();
  });

  it("only adds notes to the user's own todos and stamps manual annotations as user", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const a = await signup(app, "keyf@example.com");
    const b = await signup(app, "keyg@example.com", otherPassword);
    const todo = (await request(app).post("/api/todos").set("Cookie", a.cookie).send({ title: "t" })).body as Todo;
    const aId = (await request(app).get("/api/auth/me").set("Cookie", a.cookie)).body.id as string;
    const bId = (await request(app).get("/api/auth/me").set("Cookie", b.cookie)).body.id as string;
    expect(await store.addTodoNote(bId, todo.id, "hi", "claude")).toBeNull();
    expect(await store.addTodoNote(aId, todo.id, "hi", "claude")).toMatchObject({ body: "hi", source: "claude" });
    const put = await request(app).put(`/api/annotations/${todo.id}/list`).set("Cookie", a.cookie).send({ body: "mine" });
    expect(put.body.source).toBe("user");
  });
});

describe("priority, sorting and filters", () => {
  const setup = async (email: string) => {
    const { store } = memoryStore();
    const app = createApp(store);
    const { cookie } = await signup(app, email);
    const make = async (body: Record<string, unknown>) => (await request(app).post("/api/todos").set("Cookie", cookie).send(body)).body as Todo;
    const list = async (query = "") => (await request(app).get(`/api/todos${query}`).set("Cookie", cookie)).body as Todo[];
    const titles = async (query = "") => (await list(query)).map((t) => t.title);
    return { app, cookie, make, list, titles };
  };

  it("defaults priority to none and accepts it on create and update", async () => {
    const { app, cookie, make } = await setup("prio1@example.com");
    const plain = await make({ title: "plain" });
    expect(plain).toMatchObject({ priority: "none", subtaskCount: 0, subtasksDone: 0 });
    const urgent = await make({ title: "urgent", priority: "urgent" });
    expect(urgent.priority).toBe("urgent");
    const patched = await request(app).patch(`/api/todos/${plain.id}`).set("Cookie", cookie).send({ priority: "low" });
    expect(patched.body.priority).toBe("low");
    expect((await request(app).patch(`/api/todos/${plain.id}`).set("Cookie", cookie).send({ priority: "huge" })).status).toBe(400);
    expect((await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "x", priority: "huge" })).status).toBe(400);
  });

  it("sorts by priority in both directions with a stable createdAt-desc tie break", async () => {
    const { make, titles } = await setup("prio2@example.com");
    for (const [title, priority] of [["n1", "none"], ["l1", "low"], ["u1", "urgent"], ["h1", "high"], ["m1", "medium"], ["h2", "high"]]) {
      await make({ title, priority });
    }
    expect(await titles("?sortBy=priority&sortDir=asc")).toEqual(["u1", "h2", "h1", "m1", "l1", "n1"]);
    expect(await titles("?sortBy=priority&sortDir=desc")).toEqual(["n1", "l1", "m1", "h2", "h1", "u1"]);
    expect(await titles()).toEqual(["h2", "m1", "h1", "u1", "l1", "n1"]);
  });

  it("sorts by dueDate, endDate, title and createdAt with missing dates always last", async () => {
    const { app, cookie, make, titles } = await setup("prio3@example.com");
    const b = await make({ title: "Bravo", dueDate: "2030-01-02" });
    await make({ title: "alpha", dueDate: "2030-01-01" });
    await make({ title: "Charlie" });
    await request(app).patch(`/api/todos/${b.id}`).set("Cookie", cookie).send({ done: true });
    expect(await titles("?sortBy=dueDate&sortDir=asc")).toEqual(["alpha", "Bravo", "Charlie"]);
    expect(await titles("?sortBy=dueDate&sortDir=desc")).toEqual(["Bravo", "alpha", "Charlie"]);
    expect(await titles("?sortBy=endDate&sortDir=asc")).toEqual(["Bravo", "Charlie", "alpha"]);
    expect(await titles("?sortBy=endDate&sortDir=desc")).toEqual(["Bravo", "Charlie", "alpha"]);
    expect(await titles("?sortBy=title&sortDir=asc")).toEqual(["alpha", "Bravo", "Charlie"]);
    expect(await titles("?sortBy=title&sortDir=desc")).toEqual(["Charlie", "Bravo", "alpha"]);
    expect(await titles("?sortBy=createdAt&sortDir=asc")).toEqual(["Bravo", "alpha", "Charlie"]);
    expect(await titles("?sortBy=createdAt&sortDir=desc")).toEqual(["Charlie", "alpha", "Bravo"]);
  });

  it("combines priority and stageCategory filters with tags and q", async () => {
    const { app, cookie, make, titles } = await setup("prio4@example.com");
    const doing = await stageByName(app, cookie, "In progress");
    await make({ title: "fix login", priority: "high", tags: ["web"], stageId: doing.id });
    await make({ title: "fix logout", priority: "urgent", tags: ["web"] });
    await make({ title: "fix billing", priority: "high", tags: ["api"], stageId: doing.id });
    await make({ title: "write docs", priority: "low" });
    expect(await titles("?priority=high,urgent&sortBy=title")).toEqual(["fix billing", "fix login", "fix logout"]);
    expect(await titles("?priority=high&stageCategory=in_progress&sortBy=title")).toEqual(["fix billing", "fix login"]);
    expect(await titles("?priority=high&stageCategory=in_progress&tags=web")).toEqual(["fix login"]);
    expect(await titles("?priority=high,urgent&q=LOG&sortBy=title")).toEqual(["fix login", "fix logout"]);
    expect(await titles("?stageCategory=done")).toEqual([]);
  });

  it("rejects invalid or repeated sort and filter parameters with 400", async () => {
    const { app, cookie } = await setup("prio5@example.com");
    for (const query of ["priority=huge", "priority=high,huge", "stageCategory=nope", "sortBy=color", "sortDir=up", "priority=a&priority=b", "sortBy[]=title", "priority[x]=high"]) {
      const res = await request(app).get(`/api/todos?${query}`).set("Cookie", cookie);
      expect(res.status, query).toBe(400);
    }
  });
});

describe("subtasks", () => {
  const setup = async (email: string) => {
    const { store } = memoryStore();
    const app = createApp(store);
    const { cookie } = await signup(app, email);
    const todo = (await request(app).post("/api/todos").set("Cookie", cookie).send({ title: "parent" })).body as Todo;
    const add = async (title: string) => (await request(app).post(`/api/todos/${todo.id}/subtasks`).set("Cookie", cookie).send({ title })).body as Subtask;
    const list = async () => (await request(app).get(`/api/todos/${todo.id}/subtasks`).set("Cookie", cookie)).body as Subtask[];
    return { app, cookie, todo, add, list };
  };

  it("adds, lists, edits and deletes subtasks and reports counts on the list response", async () => {
    const { app, cookie, todo, add, list } = await setup("sub1@example.com");
    const a = await add("one");
    await add("two");
    expect((await list()).map((s) => [s.title, s.position])).toEqual([["one", 0], ["two", 1]]);
    const ticked = await request(app).patch(`/api/todos/${todo.id}/subtasks/${a.id}`).set("Cookie", cookie).send({ done: true, title: "uno" });
    expect(ticked.body).toMatchObject({ title: "uno", done: true });
    const [row] = (await request(app).get("/api/todos").set("Cookie", cookie)).body as Todo[];
    expect(row).toMatchObject({ subtaskCount: 2, subtasksDone: 1 });
    expect((await request(app).delete(`/api/todos/${todo.id}/subtasks/${a.id}`).set("Cookie", cookie)).status).toBe(204);
    expect((await list()).map((s) => [s.title, s.position])).toEqual([["two", 0]]);
  });

  it("leaves done and the stage unchanged when every subtask is ticked", async () => {
    const { app, cookie, todo, add } = await setup("sub2@example.com");
    const a = await add("one");
    const b = await add("two");
    for (const s of [a, b]) await request(app).patch(`/api/todos/${todo.id}/subtasks/${s.id}`).set("Cookie", cookie).send({ done: true });
    const [after] = (await request(app).get("/api/todos").set("Cookie", cookie)).body as Todo[];
    expect(after).toMatchObject({ done: false, stageId: todo.stageId, subtaskCount: 2, subtasksDone: 2 });
  });

  it("keeps positions contiguous when a subtask is moved", async () => {
    const { app, cookie, todo, add, list } = await setup("sub3@example.com");
    const [a, , c] = [await add("a"), await add("b"), await add("c")];
    await request(app).patch(`/api/todos/${todo.id}/subtasks/${c.id}`).set("Cookie", cookie).send({ position: 0 });
    expect((await list()).map((s) => [s.title, s.position])).toEqual([["c", 0], ["a", 1], ["b", 2]]);
    await request(app).patch(`/api/todos/${todo.id}/subtasks/${a.id}`).set("Cookie", cookie).send({ position: 99 });
    expect((await list()).map((s) => [s.title, s.position])).toEqual([["c", 0], ["b", 1], ["a", 2]]);
  });

  it("validates input, caps at 50 and removes subtasks with their todo", async () => {
    const { app, cookie, todo, add, list } = await setup("sub4@example.com");
    const url = `/api/todos/${todo.id}/subtasks`;
    expect((await request(app).post(url).set("Cookie", cookie).send({ title: "  " })).status).toBe(400);
    expect((await request(app).post(url).set("Cookie", cookie).send({ title: "x".repeat(201) })).status).toBe(400);
    const first = await add("t0");
    expect((await request(app).patch(`${url}/${first.id}`).set("Cookie", cookie).send({})).status).toBe(400);
    for (let i = 1; i < 50; i++) await add(`t${i}`);
    expect((await request(app).post(url).set("Cookie", cookie).send({ title: "one too many" })).status).toBe(409);
    expect(await list()).toHaveLength(50);
    await request(app).delete(`/api/todos/${todo.id}`).set("Cookie", cookie);
    expect((await request(app).get(url).set("Cookie", cookie)).status).toBe(404);
  });

  it("answers 404 for unknown or foreign todos and subtasks", async () => {
    const { app, cookie, todo, add } = await setup("sub5@example.com");
    const other = await signup(app, "sub6@example.com", otherPassword);
    const sub = await add("mine");
    const base = `/api/todos/${todo.id}/subtasks`;
    expect((await request(app).get(base).set("Cookie", other.cookie)).status).toBe(404);
    expect((await request(app).post(base).set("Cookie", other.cookie).send({ title: "x" })).status).toBe(404);
    expect((await request(app).patch(`${base}/${sub.id}`).set("Cookie", other.cookie).send({ done: true })).status).toBe(404);
    expect((await request(app).delete(`${base}/${sub.id}`).set("Cookie", other.cookie)).status).toBe(404);
    expect((await request(app).get("/api/todos/missing/subtasks").set("Cookie", cookie)).status).toBe(404);
    expect((await request(app).patch(`${base}/missing`).set("Cookie", cookie).send({ done: true })).status).toBe(404);
    expect((await request(app).delete(`${base}/missing`).set("Cookie", cookie)).status).toBe(404);
  });
});

describe("saved filters", () => {
  const body = (name: string) => ({ name, tags: ["web"], q: "login", priority: ["high"], stageCategory: ["in_progress"], sortBy: "priority", sortDir: "asc" });

  it("creates, lists, renames and deletes a user's filters", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const { cookie } = await signup(app, "sf1@example.com");
    const created = await request(app).post("/api/saved-filters").set("Cookie", cookie).send(body("Focus"));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: "Focus", tags: ["web"], q: "login", priority: ["high"], stageCategory: ["in_progress"], sortBy: "priority", sortDir: "asc" });
    expect((await request(app).get("/api/saved-filters").set("Cookie", cookie)).body).toHaveLength(1);
    const renamed = await request(app).patch(`/api/saved-filters/${created.body.id}`).set("Cookie", cookie).send({ name: "Deep work" });
    expect(renamed.body.name).toBe("Deep work");
    expect((await request(app).delete(`/api/saved-filters/${created.body.id}`).set("Cookie", cookie)).status).toBe(204);
    expect((await request(app).get("/api/saved-filters").set("Cookie", cookie)).body).toEqual([]);
  });

  it("rejects duplicate names ignoring case with 409 and invalid bodies with 400", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const { cookie } = await signup(app, "sf2@example.com");
    await request(app).post("/api/saved-filters").set("Cookie", cookie).send(body("Focus"));
    expect((await request(app).post("/api/saved-filters").set("Cookie", cookie).send(body("FOCUS"))).status).toBe(409);
    const second = await request(app).post("/api/saved-filters").set("Cookie", cookie).send(body("Other"));
    expect((await request(app).patch(`/api/saved-filters/${second.body.id}`).set("Cookie", cookie).send({ name: "focus" })).status).toBe(409);
    expect((await request(app).post("/api/saved-filters").set("Cookie", cookie).send({ ...body("x"), sortBy: "color" })).status).toBe(400);
    expect((await request(app).post("/api/saved-filters").set("Cookie", cookie).send({ ...body("x"), priority: ["huge"] })).status).toBe(400);
    expect((await request(app).post("/api/saved-filters").set("Cookie", cookie).send(body("n".repeat(61)))).status).toBe(400);
  });

  it("treats another user's filter as missing and allows the same name for different users", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const a = await signup(app, "sf3@example.com");
    const b = await signup(app, "sf4@example.com", otherPassword);
    const created = await request(app).post("/api/saved-filters").set("Cookie", a.cookie).send(body("Focus"));
    expect((await request(app).post("/api/saved-filters").set("Cookie", b.cookie).send(body("Focus"))).status).toBe(201);
    expect((await request(app).patch(`/api/saved-filters/${created.body.id}`).set("Cookie", b.cookie).send({ name: "Mine" })).status).toBe(404);
    expect((await request(app).delete(`/api/saved-filters/${created.body.id}`).set("Cookie", b.cookie)).status).toBe(404);
    expect((await request(app).get("/api/saved-filters").set("Cookie", a.cookie)).body).toHaveLength(1);
  });
});

describe("todo detail, comments and activity", () => {
  const setup = async () => {
    const app = createApp(memoryStore().store);
    const owner = await signup(app, "cowner@example.com");
    const rec = await signup(app, "crec@example.com", otherPassword);
    const stranger = await signup(app, "cstranger@example.com", otherPassword);
    const list = (await request(app).post("/api/lists").set("Cookie", owner.cookie).send({ name: "Shared" })).body;
    await request(app).post(`/api/lists/${list.id}/shares`).set("Cookie", owner.cookie).send({ email: "crec@example.com" });
    const todo = (await request(app).post("/api/todos").set("Cookie", owner.cookie).send({ title: "t", listId: list.id, priority: "high" })).body as Todo;
    const stages = (await request(app).get("/api/stages").set("Cookie", owner.cookie)).body as Stage[];
    const thread = async (cookie: string) => (await request(app).get(`/api/todos/${todo.id}/thread`).set("Cookie", cookie)).body as ThreadItem[];
    return { app, owner, rec, stranger, todo, stages, thread };
  };

  it("logs only real changes, with the done and reopened events", async () => {
    const { app, owner, todo, stages, thread } = await setup();
    const patch = (body: object) => request(app).patch(`/api/todos/${todo.id}`).set("Cookie", owner.cookie).send(body);
    const kinds = () => thread(owner.cookie).then((items) => items.flatMap((i) => (i.type === "activity" ? [i.kind] : [])));
    expect(await kinds()).toEqual(["created"]);

    await patch({ priority: "urgent" });
    await patch({ priority: "urgent", title: "renamed", tags: ["x"], note: "d" });
    const changes = (await thread(owner.cookie)).filter((i) => i.type === "activity" && i.kind === "priority_changed");
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ source: "user", data: { from: "high", to: "urgent" } });

    await patch({ dueDate: "2030-01-02", effortHours: 3 });
    expect(await kinds()).toEqual(expect.arrayContaining(["dates_changed", "effort_changed"]));

    const done = stages.find((s) => s.category === "done");
    const open = stages.find((s) => s.category === "not_started");
    const before = (await kinds()).length;
    await patch({ stageId: done?.id });
    expect((await kinds()).length).toBe(before + 2);
    expect((await kinds()).slice(0, 2).sort()).toEqual(["done", "stage_moved"]);
    await patch({ stageId: open?.id });
    expect((await kinds()).slice(0, 2).sort()).toEqual(["reopened", "stage_moved"]);
    await patch({ stageId: open?.id });
    expect((await kinds()).length).toBe(before + 4);
  });

  it("logs subtask ticks once", async () => {
    const { app, owner, todo, thread } = await setup();
    const sub = (await request(app).post(`/api/todos/${todo.id}/subtasks`).set("Cookie", owner.cookie).send({ title: "step" })).body;
    await request(app).patch(`/api/todos/${todo.id}/subtasks/${sub.id}`).set("Cookie", owner.cookie).send({ done: true });
    await request(app).patch(`/api/todos/${todo.id}/subtasks/${sub.id}`).set("Cookie", owner.cookie).send({ done: true });
    const ticks = (await thread(owner.cookie)).filter((i) => i.type === "activity" && i.kind === "subtask_ticked");
    expect(ticks).toHaveLength(1);
    expect(ticks[0]).toMatchObject({ data: { title: "step", done: true } });
  });

  it("supports comment create, edit and delete by the author", async () => {
    const { app, owner, todo, thread } = await setup();
    const url = `/api/todos/${todo.id}/comments`;
    expect((await request(app).post(url).set("Cookie", owner.cookie).send({ body: "" })).status).toBe(400);
    expect((await request(app).post(url).set("Cookie", owner.cookie).send({ body: "x".repeat(2001) })).status).toBe(400);
    const created = await request(app).post(url).set("Cookie", owner.cookie).send({ body: "first" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ body: "first", source: "user", editedAt: null });
    const edited = await request(app).patch(`${url}/${created.body.id}`).set("Cookie", owner.cookie).send({ body: "second" });
    expect(edited.status).toBe(200);
    expect(edited.body.body).toBe("second");
    expect(edited.body.editedAt).not.toBeNull();
    expect((await thread(owner.cookie))[0]).toMatchObject({ type: "comment", body: "second" });
    expect((await request(app).delete(`${url}/${created.body.id}`).set("Cookie", owner.cookie)).status).toBe(204);
    expect((await request(app).delete(`${url}/${created.body.id}`).set("Cookie", owner.cookie)).status).toBe(404);
  });

  it("lets a recipient read but not comment, and hides the todo from strangers", async () => {
    const { app, owner, rec, stranger, todo } = await setup();
    const url = `/api/todos/${todo.id}/comments`;
    const created = await request(app).post(url).set("Cookie", owner.cookie).send({ body: "hi" });
    expect((await request(app).get(`/api/todos/${todo.id}`).set("Cookie", rec.cookie)).status).toBe(200);
    expect((await request(app).get(`/api/todos/${todo.id}/thread`).set("Cookie", rec.cookie)).status).toBe(200);
    expect((await request(app).post(url).set("Cookie", rec.cookie).send({ body: "no" })).status).toBe(403);
    expect((await request(app).patch(`${url}/${created.body.id}`).set("Cookie", rec.cookie).send({ body: "no" })).status).toBe(404);
    expect((await request(app).delete(`${url}/${created.body.id}`).set("Cookie", rec.cookie)).status).toBe(404);
    expect((await request(app).get(`/api/todos/${todo.id}`).set("Cookie", stranger.cookie)).status).toBe(404);
    expect((await request(app).get(`/api/todos/${todo.id}/thread`).set("Cookie", stranger.cookie)).status).toBe(404);
    expect((await request(app).post(url).set("Cookie", stranger.cookie).send({ body: "no" })).status).toBe(404);
  });

  it("returns the detail with access and the owner's annotation count", async () => {
    const { app, owner, rec, todo } = await setup();
    await request(app).put(`/api/annotations/${todo.id}/list`).set("Cookie", owner.cookie).send({ body: "a" });
    await request(app).put(`/api/annotations/${todo.id}/board`).set("Cookie", owner.cookie).send({ body: "b" });
    const mine = await request(app).get(`/api/todos/${todo.id}`).set("Cookie", owner.cookie);
    expect(mine.body).toMatchObject({ id: todo.id, access: "owner", annotationCount: 2, subtasks: [], attachments: [] });
    const theirs = await request(app).get(`/api/todos/${todo.id}`).set("Cookie", rec.cookie);
    expect(theirs.body).toMatchObject({ id: todo.id, access: "shared", annotationCount: 0 });
  });

  it("appends notes to the description and refuses to overflow it", async () => {
    const { store } = memoryStore();
    const app = createApp(store);
    const a = await signup(app, "cnote@example.com");
    const id = (await request(app).get("/api/auth/me").set("Cookie", a.cookie)).body.id as string;
    const todo = (await request(app).post("/api/todos").set("Cookie", a.cookie).send({ title: "t", note: "base" })).body as Todo;
    await store.addTodoNote(id, todo.id, "more", "claude");
    expect((await store.getTodoDetail(id, todo.id))?.note).toBe("base\n\nmore");
    await expect(store.addTodoNote(id, todo.id, "x".repeat(2000), "claude")).rejects.toThrow(NOTE_TOO_LONG);
    expect((await store.getTodoDetail(id, todo.id))?.note).toBe("base\n\nmore");
  });
});

describe("appearance", () => {
  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(32)]);

  async function user() {
    const { store } = memoryStore();
    const app = createApp(store);
    const { cookie } = await signup(app, `${randomUUID()}@example.com`);
    return { app, cookie };
  }

  it("requires a signed-in user", async () => {
    const { app } = await user();
    expect((await request(app).get("/api/appearance")).status).toBe(401);
    expect((await request(app).put("/api/appearance/wallpaper").set("Content-Type", "image/webp").send(webp)).status).toBe(401);
  });

  it("defaults for a new user", async () => {
    const { app, cookie } = await user();
    const res = await request(app).get("/api/appearance").set("Cookie", cookie);
    expect(res.body).toEqual({ style: "solid", wallpaper: "dusk", blur: true, mode: "dark", theme: "dusk-solid", seed: null, customVersion: null });
  });

  it("updates valid fields and rejects bad values", async () => {
    const { app, cookie } = await user();
    const ok = await request(app).put("/api/appearance").set("Cookie", cookie).send({ style: "glass", blur: false });
    expect(ok.body).toMatchObject({ style: "glass", wallpaper: "dusk", blur: false });
    for (const body of [{ style: "neon" }, { wallpaper: "mars" }, { blur: "yes" }, { wallpaper: "custom" }, { mode: "sepia" }, { theme: "nope" }, { theme: 5 }, { other: 1 }]) {
      expect((await request(app).put("/api/appearance").set("Cookie", cookie).send(body)).status).toBe(400);
    }
    expect((await request(app).get("/api/appearance").set("Cookie", cookie)).body.style).toBe("glass");
  });

  it("persists mode and theme, and accepts a null theme", async () => {
    const { app, cookie } = await user();
    const put = (body: object) => request(app).put("/api/appearance").set("Cookie", cookie).send(body);
    expect((await put({ mode: "light" })).body).toMatchObject({ mode: "light", theme: "dusk-solid" });
    expect((await put({ theme: "neon-glass", wallpaper: "neon" })).body).toMatchObject({ mode: "light", theme: "neon-glass", wallpaper: "neon" });
    expect((await request(app).get("/api/appearance").set("Cookie", cookie)).body).toMatchObject({ mode: "light", theme: "neon-glass" });
    expect((await put({ theme: null })).body.theme).toBeNull();
  });

  it("maps a stored legacy forest wallpaper to mist", () => {
    const row = { userId: "u", style: "solid", wallpaper: "forest", blur: true, mode: "dark", theme: null, seed: null, customWebp: null, updatedAt: null };
    expect(toAppearance(row).wallpaper).toBe("mist");
  });

  it("stores an uploaded wallpaper and serves it immutably", async () => {
    const { app, cookie } = await user();
    const up = await request(app).put("/api/appearance/wallpaper").set("Cookie", cookie).set("Content-Type", "image/webp").set("X-Seed", "#1A2b3c").send(webp);
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ wallpaper: "custom", seed: "#1a2b3c", customVersion: expect.any(Number) });
    const get = await request(app).get(`/api/appearance/wallpaper?v=${up.body.customVersion}`).set("Cookie", cookie).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(get.status).toBe(200);
    expect(get.headers["cache-control"]).toBe("private, max-age=31536000, immutable");
    expect(get.body.equals(webp)).toBe(true);
  });

  it("refuses wrong types, bad bytes, bad seeds and oversize bodies", async () => {
    const { app, cookie } = await user();
    const put = () => request(app).put("/api/appearance/wallpaper").set("Cookie", cookie);
    expect((await put().set("Content-Type", "image/png").set("X-Seed", "#000000").send(webp)).status).toBe(415);
    expect((await put().set("Content-Type", "image/webp").set("X-Seed", "#000000").send(Buffer.from("not an image at all"))).status).toBe(415);
    expect((await put().set("Content-Type", "image/webp").set("X-Seed", "red").send(webp)).status).toBe(400);
    const big = Buffer.concat([webp, Buffer.alloc(601 * 1024)]);
    expect((await put().set("Content-Type", "image/webp").set("X-Seed", "#000000").send(big)).status).toBe(413);
    expect((await request(app).get("/api/appearance/wallpaper").set("Cookie", cookie)).status).toBe(404);
  });

  it("resets to a preset on delete and when a preset is chosen", async () => {
    const { app, cookie } = await user();
    const upload = () => request(app).put("/api/appearance/wallpaper").set("Cookie", cookie).set("Content-Type", "image/webp").set("X-Seed", "#000000").send(webp);
    await upload();
    const del = await request(app).delete("/api/appearance/wallpaper").set("Cookie", cookie);
    expect(del.body).toMatchObject({ wallpaper: "dusk", seed: null, customVersion: null });
    expect((await request(app).get("/api/appearance/wallpaper").set("Cookie", cookie)).status).toBe(404);
    await upload();
    const preset = await request(app).put("/api/appearance").set("Cookie", cookie).send({ wallpaper: "dusk" });
    expect(preset.body).toMatchObject({ wallpaper: "dusk", seed: null, customVersion: null });
    expect((await request(app).get("/api/appearance/wallpaper").set("Cookie", cookie)).status).toBe(404);
  });
});
