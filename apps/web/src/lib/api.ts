import type { Credentials, Health, Todo, User } from "@scaffold/shared";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json", ...init.headers } : init?.headers,
  });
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
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

function unwrapUser(body: User | { user: User }): User {
  return "user" in body ? body.user : body;
}

// Matches the frozen contract; replace with the shared User once it carries displayName.
export type ProfileUser = User & { displayName?: string | null };

// Typed API client. Types come from @scaffold/shared, so a contract change
// surfaces as a type error on both sides.
export const api = {
  health: () => request<Health>("/api/health"),
  signup: (c: Credentials) =>
    request<User | { user: User }>("/api/auth/signup", json("POST", c)).then(unwrapUser),
  login: (c: Credentials) =>
    request<User | { user: User }>("/api/auth/login", json("POST", c)).then(unwrapUser),
  logout: () => request<void>("/api/auth/logout", json("POST")),
  me: () => request<User | { user: User }>("/api/auth/me").then(unwrapUser),
  updateProfile: (displayName: string) =>
    request<ProfileUser>("/api/auth/profile", json("PATCH", { displayName })),
  listTodos: () => request<Todo[]>("/api/todos"),
  addTodo: (title: string) => request<Todo>("/api/todos", json("POST", { title })),
  setTodoDone: (id: string, done: boolean) =>
    request<Todo>(`/api/todos/${id}`, json("PATCH", { done })),
  deleteTodo: (id: string) => request<void>(`/api/todos/${id}`, json("DELETE")),
};
