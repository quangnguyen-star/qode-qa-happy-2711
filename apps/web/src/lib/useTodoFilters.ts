import { useState, useSyncExternalStore } from "react";
import type { Priority, SavedFilter, SortDir, SortKey, Stage, StageCategory, TodoFilters } from "@/lib/api";

const SEARCH_DEBOUNCE_MS = 250;

export type DueFilter = "overdue" | "today";

function toggled<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/**
 * True while a Done-category stage is being filtered for. Done todos are then what the user asked to see, so the
 * list shows them whatever Hide done says.
 */
export function filtersDone(stageIds: string[], stageCategory: StageCategory[], stages: Stage[]): boolean {
  return (
    stageCategory.includes("done") || stageIds.some((id) => stages.find((s) => s.id === id)?.category === "done")
  );
}

type FilterState = {
  selectedTags: string[];
  searchInput: string;
  search: string;
  priority: Priority[];
  stageCategory: StageCategory[];
  stageIds: string[];
  due: DueFilter | null;
  sortBy: SortKey | null;
  sortDir: SortDir;
};

const EMPTY: FilterState = {
  selectedTags: [],
  searchInput: "",
  search: "",
  priority: [],
  stageCategory: [],
  stageIds: [],
  due: null,
  sortBy: null,
  sortDir: "asc",
};

// One set for every todo view, kept for the whole session: List, Board and Timeline unmount when the view switches,
// so the state lives here rather than in each page ("Search and filters carry over between views").
let state: FilterState = EMPTY;
const listeners = new Set<() => void>();
let searchTimer: ReturnType<typeof setTimeout> | undefined;

function set(patch: Partial<FilterState> | ((cur: FilterState) => Partial<FilterState>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Back to no search, filters or sort. Tests call it between cases; the session keeps one set otherwise. */
export function resetTodoFilters() {
  clearTimeout(searchTimer);
  state = EMPTY;
  for (const l of listeners) l();
}

function setSearchInput(value: string) {
  set({ searchInput: value });
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    if (state.search !== state.searchInput.trim()) set({ search: state.searchInput.trim() });
  }, SEARCH_DEBOUNCE_MS);
}

// Filter and sort state shared by the list, the board and the timeline. A null sortBy means no sort was
// chosen, so manual order stays.
export function useTodoFilters() {
  // A link to ?due=overdue (the band, a notification) opens on the overdue filter. Read once, before the first
  // render reads the store, so the first request already carries it; no other view is subscribed at that moment.
  useState(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("due") === "overdue") {
      state = { ...state, due: "overdue" };
    }
    return null;
  });
  const cur = useSyncExternalStore(subscribe, () => state, () => state);
  const { selectedTags, searchInput, search, priority, stageCategory, stageIds, due, sortBy, sortDir } = cur;

  const filters: TodoFilters = {
    tags: selectedTags,
    q: search,
    priority,
    stageCategory,
    ...(sortBy ? { sortBy, sortDir } : {}),
  };

  return {
    filters,
    selectedTags,
    setSelectedTags: (next: string[] | ((cur: string[]) => string[])) =>
      set((s) => ({ selectedTags: typeof next === "function" ? next(s.selectedTags) : next })),
    toggleTag: (tag: string) => set((s) => ({ selectedTags: toggled(s.selectedTags, tag) })),
    searchInput,
    setSearchInput,
    search,
    priority,
    togglePriority: (p: Priority) => set((s) => ({ priority: toggled(s.priority, p) })),
    stageCategory,
    toggleStageCategory: (c: StageCategory) => set((s) => ({ stageCategory: toggled(s.stageCategory, c) })),
    stageIds,
    toggleStageId: (id: string) => set((s) => ({ stageIds: toggled(s.stageIds, id) })),
    due,
    toggleDue: (d: DueFilter) => set((s) => ({ due: s.due === d ? null : d })),
    sortBy,
    sortDir,
    setSort: (key: SortKey | null, dir: SortDir) => set({ sortBy: key, sortDir: dir }),
    active:
      selectedTags.length > 0 ||
      search !== "" ||
      priority.length > 0 ||
      stageCategory.length > 0 ||
      stageIds.length > 0 ||
      due !== null,
    clear: () => {
      clearTimeout(searchTimer);
      set({ stageIds: [], due: null, selectedTags: [], searchInput: "", search: "", priority: [], stageCategory: [] });
    },
    apply: (f: SavedFilter) => {
      clearTimeout(searchTimer);
      set({
        stageIds: [],
        due: null,
        selectedTags: f.tags,
        searchInput: f.q,
        search: f.q.trim(),
        priority: f.priority,
        stageCategory: f.stageCategory,
        sortBy: f.sortBy,
        sortDir: f.sortDir,
      });
    },
  };
}
