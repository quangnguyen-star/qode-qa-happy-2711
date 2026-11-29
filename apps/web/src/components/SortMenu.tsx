import { useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { useDismiss } from "@/components/FilterBar";
import { FIELD_LABELS } from "@/lib/format";
import type { SortDir, SortKey } from "@/lib/api";

export const SORT_OPTIONS: Record<SortKey, string> = {
  priority: "Priority",
  dueDate: FIELD_LABELS.dueDate,
  endDate: FIELD_LABELS.endDate,
  createdAt: "Created",
  title: "Title",
};

const selectClass = "h-9 max-w-full rounded-md border border-[var(--color-input)] bg-transparent px-2 text-sm pointer-coarse:min-h-11";

export function SortMenu({
  sortBy,
  sortDir,
  onChange,
  compact = false,
}: {
  sortBy: SortKey | null;
  sortDir: SortDir;
  onChange: (key: SortKey | null, dir: SortDir) => void;
  /** An icon button that opens the two selects in a popover (the List page header). */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useDismiss(open, () => setOpen(false));
  const group = (
    <div role="group" aria-label="Sort todos" className="flex flex-wrap items-center gap-2">
      <label htmlFor="sort-key" className="sr-only">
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
        {(Object.keys(SORT_OPTIONS) as SortKey[]).map((k) => (
          <option key={k} value={k}>
            {SORT_OPTIONS[k]}
          </option>
        ))}
      </select>
      <label htmlFor="sort-dir" className="sr-only">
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
  if (!compact) return group;
  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        className="lh-ib"
        data-testid="sort-menu-toggle"
        aria-label="Sort"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
      >
        <ArrowUpDown aria-hidden="true" />
      </button>
      {open && <div className="lh-pop card">{group}</div>}
    </div>
  );
}
