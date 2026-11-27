import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function FilterBar({
  tags,
  selected,
  search,
  onSearch,
  onToggle,
  onClear,
}: {
  tags: string[];
  selected: string[];
  search: string;
  onSearch: (value: string) => void;
  onToggle: (tag: string) => void;
  onClear: () => void;
}) {
  const active = selected.length > 0 || search.trim() !== "";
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
