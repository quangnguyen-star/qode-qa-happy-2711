import { useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { useDismiss } from "@/components/FilterBar";
import { FIELD_LABELS } from "@/lib/format";
import type { SortDir, SortKey } from "@/lib/api";
import "@/pages/list.css";

export const SORT_OPTIONS: Record<SortKey, string> = {
  priority: "Priority",
  dueDate: FIELD_LABELS.dueDate,
  endDate: FIELD_LABELS.endDate,
  createdAt: "Created",
  title: "Title",
};

export function SortMenu({
  sortBy,
  sortDir,
  onChange,
  compact = false,
}: {
  sortBy: SortKey | null;
  sortDir: SortDir;
  onChange: (key: SortKey | null, dir: SortDir) => void;
  /** An icon button that opens the two selects in a popover (the older List header). */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useDismiss(open, () => setOpen(false));
  const group = (
    <div role="group" aria-label="Sort todos" className="fb-sort">
      <label htmlFor="sort-key" className="sr-only">
        Sort by
      </label>
      <select
        id="sort-key"
        data-testid="sort-key"
        className="inp sm"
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
        className="inp sm"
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
    <div ref={wrapRef} className="fb-anchor">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        data-testid="sort-menu-toggle"
        aria-label="Sort"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <ArrowUpDown aria-hidden="true" size={16} />
      </Button>
      {open && (
        <Popover pad className="fb-pop fb-pop-end">
          {group}
        </Popover>
      )}
    </div>
  );
}
