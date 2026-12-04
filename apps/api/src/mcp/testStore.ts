import type { Store } from "../store";
import type { ToolCtx } from "./registry";

type Activity = { todoId: string; kind: string; source: string };
type Todo = { id: string; userId: string; title: string; tags: string[]; listId: string | null };

/** In-memory stand-in for the list, tag and delete store methods; user-a owns list "l-a", user-b owns "l-b" shared with user-a. */
export function fakeStore() {
  const todos: Todo[] = [
    { id: "t-a", userId: "user-a", title: "Write report", tags: [], listId: null },
    { id: "t-b", userId: "user-b", title: "Review plan", tags: ["work"], listId: "l-b" },
  ];
  const lists = [
    { id: "l-a", userId: "user-a", name: "Home" },
    { id: "l-b", userId: "user-b", name: "Work" },
  ];
  const activity: Activity[] = [];
  const appearance = new Map<string, { style: string; wallpaper: string; blur: boolean; mode: string; theme: string | null; seed: string | null; webp: Buffer | null }>();
  const appearanceOf = (userId: string) => {
    const row = appearance.get(userId);
    const custom = row?.wallpaper === "custom" && row.webp !== null;
    return { style: row?.style ?? "solid", wallpaper: (row?.wallpaper === "forest" ? "mist" : row?.wallpaper) ?? "dusk", blur: row?.blur ?? true, mode: row?.mode ?? "dark", theme: row ? row.theme : "dusk-solid", seed: custom ? row.seed : null, customVersion: custom ? 1 : null };
  };
  const store = {
    async getAppearance(userId: string) {
      return appearanceOf(userId);
    },
    async setAppearance(userId: string, patch: { style?: string; wallpaper?: string; blur?: boolean; mode?: string; theme?: string | null }) {
      const row = appearance.get(userId) ?? { style: "solid", wallpaper: "dusk", blur: true, mode: "dark", theme: "dusk-solid" as string | null, seed: null, webp: null };
      Object.assign(row, patch);
      if (patch.wallpaper && patch.wallpaper !== "custom") Object.assign(row, { seed: null, webp: null });
      appearance.set(userId, row);
      return appearanceOf(userId);
    },
    async setWallpaper(userId: string, upload: { webp: Buffer; seed: string } | null) {
      const row = appearance.get(userId) ?? { style: "solid", wallpaper: "dusk", blur: true, mode: "dark", theme: "dusk-solid" as string | null, seed: null, webp: null };
      Object.assign(row, upload ? { wallpaper: "custom", seed: upload.seed, webp: upload.webp } : { wallpaper: "dusk", seed: null, webp: null });
      appearance.set(userId, row);
      return appearanceOf(userId);
    },
    async getWallpaper(userId: string) {
      const row = appearance.get(userId);
      return row?.wallpaper === "custom" ? row.webp : null;
    },
    async listLists(userId: string) {
      return lists.filter((l) => l.userId === userId).map((l) => ({ id: l.id, name: l.name, createdAt: "", shareCount: 0 }));
    },
    async listSharedLists(userId: string) {
      return userId === "user-a" ? [{ id: "l-b", name: "Work", ownerEmail: "b@example.com" }] : [];
    },
    async createList(userId: string, name: string) {
      const id = `l-${lists.length}`;
      lists.push({ id, userId, name });
      return { id, name, createdAt: "", shareCount: 0 };
    },
    async renameList(userId: string, id: string, name: string) {
      const l = lists.find((x) => x.id === id && x.userId === userId);
      if (!l) return null;
      l.name = name;
      return { id, name, createdAt: "", shareCount: 0 };
    },
    async deleteList(userId: string, id: string) {
      const i = lists.findIndex((x) => x.id === id && x.userId === userId);
      if (i < 0) return false;
      lists.splice(i, 1);
      for (const t of todos) if (t.listId === id) t.listId = null;
      return true;
    },
    async listTodos(userId: string, opts: { tags?: string[]; q?: string } = {}) {
      return todos.filter((t) => t.userId === userId && (opts.tags ?? []).every((tag) => t.tags.includes(tag)) && (!opts.q || t.title.toLowerCase().includes(opts.q.toLowerCase())));
    },
    async listSharedTodos(userId: string, listId: string) {
      return userId === "user-a" && listId === "l-b" ? todos.filter((t) => t.listId === "l-b") : null;
    },
    async listTags(userId: string) {
      return [...new Set(todos.filter((t) => t.userId === userId).flatMap((t) => t.tags))].sort((a, b) => a.localeCompare(b));
    },
    async getTodoDetail(userId: string, id: string) {
      const t = todos.find((x) => x.id === id && x.userId === userId);
      return t ? { ...t, access: "owner" as const } : null;
    },
    async updateTodo(userId: string, id: string, patch: { tags?: string[]; listId?: string | null }, opts?: { source?: string }) {
      const t = todos.find((x) => x.id === id && x.userId === userId);
      if (!t) return null;
      if (patch.listId && !lists.some((l) => l.id === patch.listId && l.userId === userId)) return null;
      if (patch.tags) {
        t.tags = patch.tags;
        activity.push({ todoId: id, kind: "tags_changed", source: opts?.source ?? "user" });
      }
      if (patch.listId !== undefined) {
        t.listId = patch.listId;
        activity.push({ todoId: id, kind: "list_changed", source: opts?.source ?? "user" });
      }
      return { ...t };
    },
    async deleteTodo(userId: string, id: string) {
      const i = todos.findIndex((x) => x.id === id && x.userId === userId);
      if (i < 0) return false;
      todos.splice(i, 1);
      return true;
    },
  };
  const ctx: ToolCtx = { store: store as unknown as Store, userId: "user-a" };
  return { ctx, todos, lists, activity };
}

export type Fake = ReturnType<typeof fakeStore>;

export async function call(ctx: Fake["ctx"], name: string, args: Record<string, unknown>) {
  const tool = (await import("./registry")).findTool(name);
  if (!tool) throw new Error(`no tool ${name}`);
  const res = await tool.handler(ctx, args);
  return { isError: res.isError ?? false, body: JSON.parse(res.content[0].text) };
}
