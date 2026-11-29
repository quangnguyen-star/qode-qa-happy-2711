import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Priority, Stage, StageCategory } from "@/lib/api";
import type { DueFilter } from "@/lib/useTodoFilters";

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: "urgent", label: "Urgent" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "none", label: "No priority" },
];

const CATEGORIES: { value: StageCategory; label: string }[] = [
  { value: "backlog", label: "Backlog" },
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

const DUE_OPTIONS: { value: DueFilter; label: string }[] = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Expected end today" },
];

const chipClass = (on: boolean) =>
  `inline-flex min-h-8 items-center rounded-full border border-[var(--color-input)] px-3 text-xs pointer-coarse:min-h-11 ${on ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]" : ""}`;

const selectClass =
  "h-9 max-w-full rounded-md border border-[var(--color-input)] bg-transparent px-2 text-sm pointer-coarse:min-h-11";

export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, close]);
  return ref;
}

type ActiveChip = { key: string; label: string; remove: () => void };

export function FilterBar({
  tags,
  selected,
  search,
  onSearch,
  onToggle,
  onClear,
  priority = [],
  onPriority,
  stageCategory = [],
  onStageCategory,
  stages,
  stageIds = [],
  onStageId,
  due = null,
  onDue,
  overdueCount,
  compact = false,
  children,
}: {
  tags: string[];
  selected: string[];
  search: string;
  onSearch: (value: string) => void;
  onToggle: (tag: string) => void;
  onClear: () => void;
  priority?: Priority[];
  onPriority?: (priority: Priority) => void;
  stageCategory?: StageCategory[];
  onStageCategory?: (category: StageCategory) => void;
  stages?: Stage[];
  stageIds?: string[];
  onStageId?: (id: string) => void;
  due?: DueFilter | null;
  onDue?: (due: DueFilter) => void;
  overdueCount?: number;
  /**
   * The List page header: Filters becomes an icon button, the quick Overdue chip is left to the page and the search
   * box lives in the popover. It stays mounted (visually hidden) while the popover is closed, so focusing it, which
   * the `/` shortcut does, opens the popover.
   */
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useDismiss(open, () => {
    setOpen(false);
    if (compact && document.activeElement === searchRef.current) toggleRef.current?.focus();
  });

  const chips: ActiveChip[] = [];
  if (search.trim() !== "") chips.push({ key: "search", label: `Search: ${search.trim()}`, remove: () => onSearch("") });
  for (const tag of selected) chips.push({ key: `tag:${tag}`, label: `Tag: ${tag}`, remove: () => onToggle(tag) });
  for (const p of priority) {
    const label = PRIORITIES.find((x) => x.value === p)?.label ?? p;
    chips.push({ key: `priority:${p}`, label: `Priority: ${label}`, remove: () => onPriority?.(p) });
  }
  for (const c of stageCategory) {
    const label = CATEGORIES.find((x) => x.value === c)?.label ?? c;
    chips.push({ key: `category:${c}`, label: `Stage: ${label}`, remove: () => onStageCategory?.(c) });
  }
  for (const id of stageIds) {
    const name = stages?.find((s) => s.id === id)?.name ?? "Unknown stage";
    chips.push({ key: `stage:${id}`, label: `Stage: ${name}`, remove: () => onStageId?.(id) });
  }
  if (due) {
    const label = DUE_OPTIONS.find((x) => x.value === due)?.label ?? due;
    chips.push({ key: `due:${due}`, label, remove: () => onDue?.(due) });
  }
  const active = chips.length > 0;

  const searchInput = (
    <>
      <label htmlFor="todo-search" className={compact && open ? "text-xs font-medium" : "sr-only"}>
        Search todos
      </label>
      <Input
        ref={searchRef}
        id="todo-search"
        type="search"
        data-testid="todo-search"
        className={compact ? "w-full pointer-coarse:min-h-11" : "w-56 max-w-full pointer-coarse:min-h-11"}
        placeholder="Search by title"
        value={search}
        tabIndex={compact && !open ? -1 : undefined}
        onFocus={compact ? () => setOpen(true) : undefined}
        onChange={(e) => onSearch(e.target.value)}
      />
    </>
  );

  const filtersControl = (
    <div ref={wrapRef} className="relative">
      {compact ? (
        <button
          ref={toggleRef}
          type="button"
          className="lh-ib"
          data-testid="filters-popover-toggle"
          aria-label={`Filters${active ? ` (${chips.length})` : ""}`}
          aria-expanded={open}
          aria-haspopup="true"
          onClick={() => setOpen((v) => !v)}
        >
          <SlidersHorizontal aria-hidden="true" />
          {active && (
            <span aria-hidden="true" className="lh-badge">
              {chips.length}
            </span>
          )}
        </button>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-testid="filters-popover-toggle"
          aria-expanded={open}
          aria-haspopup="true"
          onClick={() => setOpen((v) => !v)}
        >
          Filters{active ? ` (${chips.length})` : ""}
        </Button>
      )}
      {(open || compact) && (
        <div
          role={open ? "group" : undefined}
          aria-label={open ? "Filters" : undefined}
          data-testid={open ? "filters-popover" : undefined}
          className={
            !open
              ? "sr-only"
              : compact
                ? "lh-pop card space-y-3"
                : "absolute left-0 z-20 mt-1 w-72 max-w-[90vw] space-y-3 rounded-md border border-[var(--color-input)] bg-[var(--color-background)] p-3 shadow-md"
          }
        >
          {compact && <div className="space-y-1">{searchInput}</div>}
          {open && (
            <>
              {onPriority && (
                <div className="space-y-1">
                  <p className="text-xs font-medium">Priority</p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by priority">
                    {PRIORITIES.map((p) => {
                      const on = priority.includes(p.value);
                      return (
                        <button
                          key={p.value}
                          type="button"
                          data-testid={`priority-filter-${p.value}`}
                          aria-pressed={on}
                          className={chipClass(on)}
                          onClick={() => onPriority(p.value)}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {onStageId && stages ? (
                <div className="space-y-1">
                  <label htmlFor="stage-filter" className="text-xs font-medium">
                    Stage
                  </label>
                  <select
                    id="stage-filter"
                    data-testid="stage-filter"
                    className={`${selectClass} w-full`}
                    value=""
                    onChange={(e) => e.target.value && !stageIds.includes(e.target.value) && onStageId(e.target.value)}
                  >
                    <option value="">Add a stage filter</option>
                    {CATEGORIES.map((c) => {
                      const inCategory = stages.filter((s) => s.category === c.value);
                      if (inCategory.length === 0) return null;
                      return (
                        <optgroup key={c.value} label={c.label}>
                          {inCategory.map((s) => (
                            <option key={s.id} value={s.id} disabled={stageIds.includes(s.id)}>
                              {s.name}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                </div>
              ) : (
                onStageCategory && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium">Stage</p>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by stage category">
                      {CATEGORIES.map((c) => {
                        const on = stageCategory.includes(c.value);
                        return (
                          <button
                            key={c.value}
                            type="button"
                            data-testid={`category-filter-${c.value}`}
                            aria-pressed={on}
                            className={chipClass(on)}
                            onClick={() => onStageCategory(c.value)}
                          >
                            {c.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )
              )}
              {onDue && (
                <div className="space-y-1">
                  <p className="text-xs font-medium">Expected end</p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by expected end">
                    {DUE_OPTIONS.map((d) => (
                      <button
                        key={d.value}
                        type="button"
                        data-testid={`due-filter-${d.value}`}
                        aria-pressed={due === d.value}
                        className={chipClass(due === d.value)}
                        onClick={() => onDue(d.value)}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {tags.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium">Tag</p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by tag">
                    {tags.map((tag) => {
                      const on = selected.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          data-testid="tag-filter"
                          aria-pressed={on}
                          className={chipClass(on)}
                          onClick={() => onToggle(tag)}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {active && (
                <Button type="button" variant="secondary" size="sm" data-testid="filters-clear" onClick={onClear}>
                  Clear filters
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );

  const activeRow = active && (
    <div className={compact ? "lh-active" : "flex flex-wrap items-center gap-2"} aria-label="Active filters" role="group">
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          data-testid="filter-chip"
          data-filter-key={c.key}
          aria-label={`Remove filter ${c.label}`}
          className={`${chipClass(true)} gap-1`}
          onClick={c.remove}
        >
          <span>{c.label}</span>
          <span aria-hidden="true">x</span>
        </button>
      ))}
      <Button type="button" variant="ghost" size="sm" data-testid="filters-clear-all" onClick={onClear}>
        Clear all
      </Button>
    </div>
  );

  if (compact) {
    return (
      <>
        <div className="lh-tools" data-tour="filters">
          {filtersControl}
          {children}
        </div>
        {activeRow}
      </>
    );
  }

  return (
    <div className="space-y-2" data-tour="filters">
      <div className="flex flex-wrap items-center gap-2">
        {onDue && (
          <button
            type="button"
            data-testid="quick-overdue"
            aria-pressed={due === "overdue"}
            className={chipClass(due === "overdue")}
            onClick={() => onDue("overdue")}
          >
            Overdue{overdueCount === undefined ? "" : ` (${overdueCount})`}
          </button>
        )}
        {searchInput}
        {filtersControl}
        {children}
      </div>
      {activeRow}
    </div>
  );
}
