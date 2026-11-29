import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import type { Priority, Stage, StageCategory } from "@/lib/api";
import type { DueFilter } from "@/lib/useTodoFilters";
import "@/pages/list.css";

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
  showDone,
  onShowDone,
  doneCount,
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
  /** Whether finished todos are listed. With `onShowDone` the row gets the Show done / Hide done chip. */
  showDone?: boolean;
  /** Called with the value the chip is asking for, so a setter or a plain toggle both work. */
  onShowDone?: (showDone: boolean) => void;
  /** Finished todos in the current list: "Show done (n)". Left out of the label when unknown. */
  doneCount?: number;
  /**
   * An older header form: Filters becomes an icon button, the quick Overdue and Show done chips are left to the page and
   * the search box lives in the popover. It stays mounted (visually hidden) while the popover is closed, so focusing it,
   * which the `/` shortcut does, opens the popover. Without it the bar is the design's filter row, search always shown.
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

  // A Done stage in the filter already asks for finished todos, so the chip has nothing left to switch.
  const doneStageFiltered =
    stageCategory.includes("done") || stageIds.some((id) => stages?.find((s) => s.id === id)?.category === "done");

  const searchInput = (
    <>
      <label htmlFor="todo-search" className={compact && open ? "fb-sec-t" : "sr-only"}>
        Search todos
      </label>
      <Input
        ref={searchRef}
        id="todo-search"
        type="search"
        data-testid="todo-search"
        className={compact ? "w-full" : "w-56 max-w-full"}
        placeholder="Search by title"
        value={search}
        tabIndex={compact && !open ? -1 : undefined}
        onFocus={compact ? () => setOpen(true) : undefined}
        onChange={(e) => onSearch(e.target.value)}
      />
    </>
  );

  const options = (
    <>
      {onPriority && (
        <div className="fb-sec">
          <p className="fb-sec-t">Priority</p>
          <div className="fb-chips" role="group" aria-label="Filter by priority">
            {PRIORITIES.map((p) => (
              <Chip
                key={p.value}
                data-testid={`priority-filter-${p.value}`}
                on={priority.includes(p.value)}
                onClick={() => onPriority(p.value)}
              >
                {p.label}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {onStageId && stages ? (
        <div className="fb-sec">
          <label htmlFor="stage-filter" className="fb-sec-t">
            Stage
          </label>
          <select
            id="stage-filter"
            data-testid="stage-filter"
            className="inp sm"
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
          <div className="fb-sec">
            <p className="fb-sec-t">Stage</p>
            <div className="fb-chips" role="group" aria-label="Filter by stage category">
              {CATEGORIES.map((c) => (
                <Chip
                  key={c.value}
                  data-testid={`category-filter-${c.value}`}
                  on={stageCategory.includes(c.value)}
                  onClick={() => onStageCategory(c.value)}
                >
                  {c.label}
                </Chip>
              ))}
            </div>
          </div>
        )
      )}
      {onDue && (
        <div className="fb-sec">
          <p className="fb-sec-t">Expected end</p>
          <div className="fb-chips" role="group" aria-label="Filter by expected end">
            {DUE_OPTIONS.map((d) => (
              <Chip key={d.value} data-testid={`due-filter-${d.value}`} on={due === d.value} onClick={() => onDue(d.value)}>
                {d.label}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {tags.length > 0 && (
        <div className="fb-sec">
          <p className="fb-sec-t">Tag</p>
          <div className="fb-chips" role="group" aria-label="Filter by tag">
            {tags.map((tag) => (
              <Chip key={tag} data-testid="tag-filter" on={selected.includes(tag)} onClick={() => onToggle(tag)}>
                {tag}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {active && (
        <Button type="button" variant="secondary" size="sm" data-testid="filters-clear" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </>
  );

  const filtersControl = (
    <div ref={wrapRef} className="fb-anchor">
      {compact ? (
        <Button
          ref={toggleRef}
          type="button"
          variant="ghost"
          size="icon-sm"
          data-testid="filters-popover-toggle"
          aria-label={`Filters${active ? ` (${chips.length})` : ""}`}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <SlidersHorizontal aria-hidden="true" size={16} />
          {active && (
            <span aria-hidden="true" className="fb-badge">
              {chips.length}
            </span>
          )}
        </Button>
      ) : (
        <Button
          ref={toggleRef}
          type="button"
          variant="secondary"
          size="sm"
          data-testid="filters-popover-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          Filters{active ? ` (${chips.length})` : ""}
        </Button>
      )}
      {compact ? (
        <div
          role={open ? "group" : undefined}
          aria-label={open ? "Filters" : undefined}
          data-testid={open ? "filters-popover" : undefined}
          className={open ? "pop pad fb-pop fb-pop-end" : "sr-only"}
        >
          <div className="fb-sec">{searchInput}</div>
          {open && options}
        </div>
      ) : (
        open && (
          <Popover pad role="group" aria-label="Filters" data-testid="filters-popover" className="fb-pop">
            {options}
          </Popover>
        )
      )}
    </div>
  );

  const activeRow = active && (
    <div className={compact ? "fb-active fb-compact" : "fb-active"} aria-label="Active filters" role="group">
      {chips.map((c) => (
        <Chip
          key={c.key}
          data-testid="filter-chip"
          data-filter-key={c.key}
          aria-label={`Remove filter ${c.label}`}
          className="gap-1"
          onClick={c.remove}
        >
          {c.label}
          <Icon name="close" size={13} />
        </Chip>
      ))}
      <Button type="button" variant="ghost" size="sm" data-testid="filters-clear-all" onClick={onClear}>
        Clear all
      </Button>
    </div>
  );

  if (compact) {
    return (
      <>
        <div className="fb-tools" data-tour="filters">
          {filtersControl}
          {children}
        </div>
        {activeRow}
      </>
    );
  }

  return (
    <div className="fb" data-tour="filters">
      <div className="fb-row">
        {onDue && (
          <Chip data-testid="quick-overdue" on={due === "overdue"} onClick={() => onDue("overdue")}>
            Overdue{overdueCount === undefined ? "" : ` (${overdueCount})`}
          </Chip>
        )}
        {onShowDone && (
          <Chip
            data-testid="show-done-toggle"
            on={showDone === true}
            disabled={doneStageFiltered}
            onClick={() => onShowDone(!showDone)}
          >
            <Icon name="check" size={14} className="mr-1.5" />
            {showDone ? "Hide done" : `Show done${doneCount === undefined ? "" : ` (${doneCount})`}`}
          </Chip>
        )}
        {searchInput}
        {filtersControl}
        {children}
      </div>
      {activeRow}
    </div>
  );
}
