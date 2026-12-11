import type {
  Activity,
  Comment,
  CreateSavedFilter,
  Credentials,
  Health,
  Priority,
  SavedFilter,
  SortDir,
  SortKey,
  Subtask,
  ThreadItem,
  Todo,
  TodoDetail,
  User,
} from "@scaffold/shared";

import type { Appearance as AppearanceState } from "@/lib/appearance";
import { browserTimeZone } from "@/lib/format";

export type { Activity, Comment, Priority, SavedFilter, SortDir, SortKey, Subtask, ThreadItem, TodoDetail };
export type { Appearance as AppearanceState } from "@/lib/appearance";
export type AppearancePatch = Partial<Pick<AppearanceState, "style" | "wallpaper" | "blur" | "mode" | "theme">>;
export type TodoAccess = TodoDetail["access"];

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public todoCount?: number,
    public retryAfterSec?: number,
  ) {
    super(message);
  }
}

export const SESSION_EXPIRED_EVENT = "session-expired";

// A 401 on a signed-in endpoint means the session is gone. Fire one event per
// expiry (re-armed by the next successful response) so parallel failing
// requests do not stack toasts and redirects.
let sessionExpiredFired = false;

function isAuthEndpoint(path: string): boolean {
  return path.startsWith("/api/auth/") && path !== "/api/auth/password";
}

function noteResponse(path: string, res: Response) {
  if (res.ok) {
    sessionExpiredFired = false;
  } else if (res.status === 401 && !isAuthEndpoint(path) && !sessionExpiredFired) {
    sessionExpiredFired = true;
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      "X-Timezone": browserTimeZone() ?? "UTC",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  noteResponse(path, res);
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!res.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : res.status === 429
          ? `You're making requests too quickly. Try again in ${res.headers.get("Retry-After") ?? "a few"} seconds.`
          : `Request failed (${res.status})`;
    const todoCount =
      body && typeof body === "object" && "todoCount" in body && typeof body.todoCount === "number"
        ? body.todoCount
        : undefined;
    const retryAfterSec =
      body && typeof body === "object" && "retryAfterSec" in body && typeof body.retryAfterSec === "number"
        ? body.retryAfterSec
        : undefined;
    throw new ApiError(res.status, message, todoCount, retryAfterSec);
  }
  return body as T;
}

async function uploadRequest(path: string, file: File): Promise<Attachment> {
  const res = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": file.type },
    body: file,
  });
  noteResponse(path, res);
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }
  return body as Attachment;
}

export const attachmentUrl = (todoId: string, attId: string) =>
  `/api/todos/${encodeURIComponent(todoId)}/attachments/${encodeURIComponent(attId)}`;

const json = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

function unwrapUser(body: User | { user: User }): User {
  return "user" in body ? body.user : body;
}

// Matches the frozen contract; replace with the shared User once it carries displayName.
// Matches the frozen contract; replace with the shared Todo once it carries dueDate.
export type DueTodo = Todo & {
  dueDate: string | null;
  startDate: string | null;
  effortHours?: number | null;
  endDate?: string | null;
  listId?: string | null;
  note?: string | null;
  notes?: TodoNote[];
  attachments?: Attachment[];
  tags?: string[];
  position: number;
  priority?: Priority;
  subtaskCount?: number;
  subtasksDone?: number;
  subtasks?: Subtask[];
  stageId?: string;
  stage?: TodoStage;
};

export type StageCategory = "backlog" | "not_started" | "in_progress" | "done" | "cancelled";
export type Stage = {
  id: string;
  name: string;
  color: string;
  position: number;
  category: StageCategory;
  allowedNext: string[] | null;
};
export type TodoStage = { id: string; name: string; color: string; category: StageCategory };
export type StageInput = {
  name: string;
  color: string;
  category: StageCategory;
  allowedNext?: string[] | null;
};
export type StagePatch = { name?: string; color?: string; allowedNext?: string[] | null };
export type MoveTodos = { stageId: string; orderedIds: string[] };
export type StageCounts = {
  byCategory: { backlog: number; notStarted: number; inProgress: number; done: number; cancelled: number };
  total: number;
};
export type StageStat = TodoStage & { stageId: string; count: number };

export type NoteSource = "user" | "claude";
export type TodoNote = { id: string; body: string; source: NoteSource; createdAt: string };

// Local copy of the frozen API keys contract (key is only present on the create response).
export type ApiKey = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};
export type CreatedApiKey = ApiKey & { key: string };

export type McpTool = {
  name: string;
  description: string;
  parameters: {
    type?: string;
    properties?: Record<string, { type?: string | string[] }>;
    required?: string[];
  };
};

export type PlanningPatch = {
  startDate?: string | null;
  dueDate?: string | null;
  effortHours?: number | null;
};

export type SubtaskPatch = { title?: string; done?: boolean; position?: number };

export type TodoFilters = {
  listId?: string;
  tags?: string[];
  q?: string;
  priority?: Priority[];
  stageCategory?: StageCategory[];
  sortBy?: SortKey;
  sortDir?: SortDir;
};

export type SavedFilterInput = CreateSavedFilter;

// Local copy of the frozen attachments contract until the shared type lands on main.
export type Attachment = {
  id: string;
  contentType: "image/png" | "image/jpeg";
  size: number;
  createdAt: string;
};

// Local copies of the frozen lists contract until the shared types land on main.
export type List = { id: string; name: string; createdAt: string; shareCount: number };
export type SharedList = { id: string; name: string; ownerEmail: string };
export type ListShare = { id: string; email: string };

// Local copy of the frozen annotations contract until the shared type lands on main.
export type AnnotationView = "list" | "board" | "timeline" | "progress";
export type Annotation = {
  id: string;
  todoId: string;
  view: AnnotationView;
  body: string;
  source?: NoteSource;
  createdAt: string;
  updatedAt: string;
};

export type TodoStats = {
  counts: StageCounts;
  completionPercent: number;
  overdue: number;
  completedPerDay: { date: string; count: number }[];
  effort: { planned: number; done: number };
  lateCount: number;
  byStage?: StageStat[];
};

export type ProfileUser = User & { displayName?: string | null };

// Matches the frozen contract of GET /api/version; replace with a shared type once @scaffold/shared carries it.
export type ApiVersion = { version: string };

// Typed API client. Types come from @scaffold/shared, so a contract change
// surfaces as a type error on both sides.
export const api = {
  health: () => request<Health>("/api/health"),
  version: () => request<ApiVersion>("/api/version"),
  signup: (c: Credentials) =>
    request<User | { user: User }>("/api/auth/signup", json("POST", c)).then(unwrapUser),
  login: (c: Credentials) =>
    request<User | { user: User }>("/api/auth/login", json("POST", c)).then(unwrapUser),
  logout: () => request<void>("/api/auth/logout", json("POST")),
  forgotPassword: (email: string) =>
    request<{ ok: true }>("/api/auth/forgot", json("POST", { email })),
  resetPassword: (token: string, password: string) =>
    request<void>("/api/auth/reset", json("POST", { token, password })),
  changePassword: (current: string, next: string) =>
    request<void>("/api/auth/password", json("POST", { current, next })),
  deleteAccount: (email: string) => request<void>("/api/account", json("DELETE", { email })),
  me: () => request<User | { user: User }>("/api/auth/me").then(unwrapUser),
  updateProfile: (displayName: string) =>
    request<ProfileUser>("/api/auth/profile", json("PATCH", { displayName })),
  listTodos: (opts: TodoFilters = {}) => {
    const params = new URLSearchParams();
    if (opts.listId) params.set("listId", opts.listId);
    if (opts.tags && opts.tags.length > 0) params.set("tags", opts.tags.join(","));
    if (opts.q && opts.q.trim()) params.set("q", opts.q.trim());
    if (opts.priority && opts.priority.length > 0) params.set("priority", opts.priority.join(","));
    if (opts.stageCategory && opts.stageCategory.length > 0) params.set("stageCategory", opts.stageCategory.join(","));
    if (opts.sortBy) params.set("sortBy", opts.sortBy);
    if (opts.sortDir) params.set("sortDir", opts.sortDir);
    const qs = params.toString();
    return request<DueTodo[]>(qs ? `/api/todos?${qs}` : "/api/todos");
  },
  getTodoStats: () => request<TodoStats>("/api/todos/stats"),
  listTags: () => request<string[]>("/api/tags"),
  setTodoTags: (id: string, tags: string[]) =>
    request<DueTodo>(`/api/todos/${id}`, json("PATCH", { tags })),
  setTodoList: (id: string, listId: string | null) =>
    request<DueTodo>(`/api/todos/${id}`, json("PATCH", { listId })),
  listLists: () => request<List[]>("/api/lists"),
  createList: (name: string) => request<List>("/api/lists", json("POST", { name })),
  renameList: (id: string, name: string) =>
    request<List>(`/api/lists/${id}`, json("PATCH", { name })),
  deleteList: (id: string) => request<void>(`/api/lists/${id}`, json("DELETE")),
  listShares: (id: string) => request<ListShare[]>(`/api/lists/${id}/shares`),
  shareList: (id: string, email: string) =>
    request<{ message: string }>(`/api/lists/${id}/shares`, json("POST", { email })),
  unshareList: (id: string, shareId: string) =>
    request<void>(`/api/lists/${id}/shares/${shareId}`, json("DELETE")),
  sharedLists: () => request<SharedList[]>("/api/shared-lists"),
  sharedListTodos: (id: string) => request<DueTodo[]>(`/api/shared-lists/${id}/todos`),
  addTodo: (title: string, dueDate?: string, note?: string, tags?: string[], stageId?: string,
    startDate?: string,
    effortHours?: number,
    listId?: string,
  ) =>
    request<DueTodo>(
      "/api/todos",
      json("POST", {
        title,
        ...(listId ? { listId } : {}),
        ...(stageId ? { stageId } : {}),
        ...(startDate ? { startDate } : {}),
        ...(effortHours !== undefined ? { effortHours } : {}),
        ...(dueDate ? { dueDate } : {}), ...(note ? { note } : {}),
        ...(tags && tags.length > 0 ? { tags } : {}),
      }),
    ),
  moveBoard: (stageId: string, orderedIds: string[]) =>
    request<DueTodo[]>("/api/todos/board", json("PUT", { stageId, orderedIds })),
  setTodoNote: (id: string, note: string | null) =>
    request<DueTodo>(`/api/todos/${id}`, json("PATCH", { note })),
  setTodoStage: (id: string, stageId: string) =>
    request<DueTodo>(`/api/todos/${id}`, json("PATCH", { stageId })),
  setTodoDone: (id: string, done: boolean) =>
    request<DueTodo>(`/api/todos/${id}`, json("PATCH", { done })),
  setTodoDueDate: (id: string, dueDate: string | null) =>
    request<DueTodo>(`/api/todos/${id}`, json("PATCH", { dueDate })),
  setTodoDates: (id: string, dates: PlanningPatch) =>
    request<DueTodo>(`/api/todos/${id}`, json("PATCH", dates)),
  uploadAttachment: (todoId: string, file: File) =>
    uploadRequest(`/api/todos/${encodeURIComponent(todoId)}/attachments`, file),
  deleteAttachment: (todoId: string, attId: string) =>
    request<void>(attachmentUrl(todoId, attId), json("DELETE")),
  listAnnotations: (view: AnnotationView) =>
    request<Annotation[]>(`/api/annotations?view=${encodeURIComponent(view)}`),
  saveAnnotation: (todoId: string, view: AnnotationView, body: string) =>
    request<Annotation>(
      `/api/annotations/${encodeURIComponent(todoId)}/${view}`,
      json("PUT", { body }),
    ),
  deleteAnnotation: (todoId: string, view: AnnotationView) =>
    request<void>(`/api/annotations/${encodeURIComponent(todoId)}/${view}`, json("DELETE")),
  listApiKeys: () => request<ApiKey[]>("/api/keys"),
  createApiKey: (name: string) => request<CreatedApiKey>("/api/keys", json("POST", { name })),
  deleteApiKey: (id: string) => request<void>(`/api/keys/${encodeURIComponent(id)}`, json("DELETE")),
  listStages: () => request<Stage[]>("/api/stages"),
  createStage: (input: StageInput) => request<Stage>("/api/stages", json("POST", input)),
  updateStage: (id: string, patch: StagePatch) =>
    request<Stage>(`/api/stages/${encodeURIComponent(id)}`, json("PATCH", patch)),
  reorderStages: (orderedIds: string[]) =>
    request<Stage[]>("/api/stages/order", json("PUT", { orderedIds })),
  deleteStage: (id: string, moveTo?: string) =>
    request<void>(
      `/api/stages/${encodeURIComponent(id)}${moveTo ? `?moveTo=${encodeURIComponent(moveTo)}` : ""}`,
      json("DELETE"),
    ),
  setTodoPriority: (id: string, priority: Priority) =>
    request<DueTodo>(`/api/todos/${encodeURIComponent(id)}`, json("PATCH", { priority })),
  listSubtasks: (todoId: string) =>
    request<Subtask[]>(`/api/todos/${encodeURIComponent(todoId)}/subtasks`),
  addSubtask: (todoId: string, title: string) =>
    request<Subtask>(`/api/todos/${encodeURIComponent(todoId)}/subtasks`, json("POST", { title })),
  updateSubtask: (todoId: string, subtaskId: string, patch: SubtaskPatch) =>
    request<Subtask>(
      `/api/todos/${encodeURIComponent(todoId)}/subtasks/${encodeURIComponent(subtaskId)}`,
      json("PATCH", patch),
    ),
  deleteSubtask: (todoId: string, subtaskId: string) =>
    request<void>(
      `/api/todos/${encodeURIComponent(todoId)}/subtasks/${encodeURIComponent(subtaskId)}`,
      json("DELETE"),
    ),
  listSavedFilters: () => request<SavedFilter[]>("/api/saved-filters"),
  createSavedFilter: (input: SavedFilterInput) =>
    request<SavedFilter>("/api/saved-filters", json("POST", input)),
  renameSavedFilter: (id: string, name: string) =>
    request<SavedFilter>(`/api/saved-filters/${encodeURIComponent(id)}`, json("PATCH", { name })),
  deleteSavedFilter: (id: string) =>
    request<void>(`/api/saved-filters/${encodeURIComponent(id)}`, json("DELETE")),
  setTodoTitle: (id: string, title: string) =>
    request<DueTodo>(`/api/todos/${encodeURIComponent(id)}`, json("PATCH", { title })),
  getTodoDetail: (id: string) =>
    request<TodoDetail>(`/api/todos/${encodeURIComponent(id)}`),
  listThread: (id: string) =>
    request<ThreadItem[]>(`/api/todos/${encodeURIComponent(id)}/thread`),
  addComment: (id: string, body: string) =>
    request<Comment>(`/api/todos/${encodeURIComponent(id)}/comments`, json("POST", { body })),
  updateComment: (id: string, commentId: string, body: string) =>
    request<Comment>(
      `/api/todos/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
      json("PATCH", { body }),
    ),
  deleteComment: (id: string, commentId: string) =>
    request<void>(
      `/api/todos/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
      json("DELETE"),
    ),
  getAppearance: () => request<AppearanceState>("/api/appearance"),
  putAppearance: (patch: AppearancePatch) => request<AppearanceState>("/api/appearance", json("PUT", patch)),
  putWallpaper: (blob: Blob, seed: string) =>
    request<AppearanceState>("/api/appearance/wallpaper", {
      method: "PUT",
      body: blob,
      headers: { "Content-Type": "image/webp", "X-Seed": seed },
    }),
  deleteWallpaper: () => request<void>("/api/appearance/wallpaper", json("DELETE")),
  listMcpTools: () => request<McpTool[]>("/api/mcp-tools"),
  deleteTodo: (id: string) => request<void>(`/api/todos/${id}`, json("DELETE")),
};
