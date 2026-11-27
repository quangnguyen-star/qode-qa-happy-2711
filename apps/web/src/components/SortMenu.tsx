import type { SortDir, SortKey } from "@/lib/api";

export const SORT_LABELS: Record<SortKey, string> = {
  priority: "Priority",
  dueDate: "Due date",
  endDate: "End date",
  createdAt: "Created",
  title: "Title",
};

const selectClass = "h-9 max-w-full rounded-md border border-[var(--color-input)] bg-transparent px-2 text-sm pointer-coarse:min-h-11";

export function SortMenu({
  sortBy,
  sortDir,
  onChange,
}: {
  sortBy: SortKey | null;
  sortDir: SortDir;
  onChange: (key: SortKey | null, dir: SortDir) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="sort-key" className="text-sm font-medium">
        Sort by
      </label>
      <select
        id="sort-key"
        data-testid="sort-key"
        className={selectClass}
        value={sortBy ?? ""}
        onChange={(e) => onChange((e.target.value || null) as SortKey | null, sortDir)}
      >
        <option value="">Manual order</option>
        {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
          <option key={k} value={k}>
            {SORT_LABELS[k]}
          </option>
        ))}
      </select>
      <label htmlFor="sort-dir" className="text-sm font-medium">
        Sort direction
      </label>
      <select
        id="sort-dir"
        data-testid="sort-dir"
        className={selectClass}
        value={sortDir}
        disabled={sortBy === null}
        onChange={(e) => onChange(sortBy, e.target.value as SortDir)}
      >
        <option value="asc">Ascending</option>
        <option value="desc">Descending</option>
      </select>
    </div>
  );
}
