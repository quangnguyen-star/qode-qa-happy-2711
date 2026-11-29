import { useEffect, useState } from "react";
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

// Filter and sort state shared by the list and the board. A null sortBy means no sort was
// chosen, so manual order stays.
export function useTodoFilters() {
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState<Priority[]>([]);
  const [stageCategory, setStageCategory] = useState<StageCategory[]>([]);
  const [stageIds, setStageIds] = useState<string[]>([]);
  const [due, setDue] = useState<DueFilter | null>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("due") === "overdue" ? "overdue" : null,
  );
  const [sortBy, setSortBy] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [searchInput]);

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
    setSelectedTags,
    toggleTag: (tag: string) => setSelectedTags((cur) => toggled(cur, tag)),
    searchInput,
    setSearchInput,
    search,
    priority,
    togglePriority: (p: Priority) => setPriority((cur) => toggled(cur, p)),
    stageCategory,
    toggleStageCategory: (c: StageCategory) => setStageCategory((cur) => toggled(cur, c)),
    stageIds,
    toggleStageId: (id: string) => setStageIds((cur) => toggled(cur, id)),
    due,
    toggleDue: (d: DueFilter) => setDue((cur) => (cur === d ? null : d)),
    sortBy,
    sortDir,
    setSort: (key: SortKey | null, dir: SortDir) => {
      setSortBy(key);
      setSortDir(dir);
    },
    active:
      selectedTags.length > 0 ||
      search !== "" ||
      priority.length > 0 ||
      stageCategory.length > 0 ||
      stageIds.length > 0 ||
      due !== null,
    clear: () => {
      setStageIds([]);
      setDue(null);
      setSelectedTags([]);
      setSearchInput("");
      setSearch("");
      setPriority([]);
      setStageCategory([]);
    },
    apply: (f: SavedFilter) => {
      setStageIds([]);
      setDue(null);
      setSelectedTags(f.tags);
      setSearchInput(f.q);
      setSearch(f.q.trim());
      setPriority(f.priority);
      setStageCategory(f.stageCategory);
      setSortBy(f.sortBy);
      setSortDir(f.sortDir);
    },
  };
}
