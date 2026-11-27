import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Priority, StageCategory } from "@/lib/api";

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

const chipClass = (on: boolean) =>
  `rounded-full border border-[var(--color-input)] px-2 py-0.5 text-xs ${on ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]" : ""}`;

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
}) {
  const active =
    selected.length > 0 || search.trim() !== "" || priority.length > 0 || stageCategory.length > 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="todo-search" className="text-sm">
          Search todos
        </label>
        <Input
          id="todo-search"
          type="search"
          data-testid="todo-search"
          className="w-48"
          placeholder="Search by title"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
        {active && (
          <Button type="button" variant="ghost" size="sm" data-testid="filters-clear" onClick={onClear}>
            Clear filters
          </Button>
        )}
      </div>
      {onPriority && (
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
      )}
      {onStageCategory && (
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
      )}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by tag">
          {tags.map((tag) => {
            const on = selected.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                data-testid="tag-filter"
                aria-pressed={on}
                className={`rounded-full border border-[var(--color-input)] px-2 py-0.5 text-xs ${on ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]" : ""}`}
                onClick={() => onToggle(tag)}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
