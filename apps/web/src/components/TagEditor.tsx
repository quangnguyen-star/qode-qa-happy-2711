import { useState } from "react";
import { Input } from "@/components/ui/input";

export const TAG_MAX_LENGTH = 30;
export const TAG_MAX_COUNT = 10;

export function normalizeTag(raw: string): string {
  return raw.trim().toLowerCase();
}

export function TagEditor({
  title,
  tags,
  onChange,
  scope,
}: {
  title: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  scope?: string;
}) {
  const sfx = scope ? ` in ${scope}` : "";
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  function add() {
    const tag = normalizeTag(draft);
    if (!tag) return;
    if (tag.length > TAG_MAX_LENGTH) {
      setError(`Tags can be at most ${TAG_MAX_LENGTH} characters`);
      return;
    }
    if (tags.includes(tag)) {
      setDraft("");
      setError(null);
      return;
    }
    if (tags.length >= TAG_MAX_COUNT) {
      setError(`A todo can have at most ${TAG_MAX_COUNT} tags`);
      return;
    }
    setError(null);
    setDraft("");
    onChange([...tags, tag]);
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {tags.map((tag) => (
          <span
            key={tag}
            data-testid="todo-tag"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--color-input)] px-2 py-0.5 text-xs"
          >
            {tag}
            <button
              type="button"
              className="inline-flex size-5 items-center justify-center rounded-full pointer-coarse:size-11"
              data-testid="todo-tag-remove"
              aria-label={`Remove tag ${tag} from "${title}"${sfx}`}
              onClick={() => onChange(tags.filter((t) => t !== tag))}
            >
              ×
            </button>
          </span>
        ))}
        <Input
          data-testid="todo-tag-input"
          className="h-7 w-32 max-w-full text-xs pointer-coarse:min-h-11"
          aria-label={`Add tag to "${title}"${sfx}`}
          placeholder="Add tag"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
      </div>
      {error && (
        <p role="alert" className="text-xs text-[var(--color-destructive)]">
          {error}
        </p>
      )}
    </div>
  );
}
