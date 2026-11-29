import { useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Tag } from "@/components/ui/tag";
import { useAutoCommit } from "@/lib/useTodoPanel";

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
  const input = useRef<HTMLInputElement>(null);
  const fieldId = `tag-input-${title.replace(/\W+/g, "-")}${scope ? `-${scope.replace(/\W+/g, "-")}` : ""}`;

  // Handled means the draft was added or was a duplicate or was empty.
  function add(focusOnError = true): boolean {
    const tag = normalizeTag(draft);
    const problem = !tag
      ? "Enter a tag"
      : tag.length > TAG_MAX_LENGTH
        ? `Tags can be at most ${TAG_MAX_LENGTH} characters`
        : null;
    if (problem) {
      setError(problem);
      if (focusOnError) input.current?.focus();
      return false;
    }
    if (tags.includes(tag)) {
      setDraft("");
      setError(null);
      return true;
    }
    if (tags.length >= TAG_MAX_COUNT) {
      setError(`A todo can have at most ${TAG_MAX_COUNT} tags`);
      if (focusOnError) input.current?.focus();
      return false;
    }
    setError(null);
    setDraft("");
    onChange([...tags, tag]);
    return true;
  }

  // Typed-but-unsubmitted text is committed on blur and on panel close, never on idle (a half-typed tag is not a tag).
  const { flush } = useAutoCommit(() => (draft.trim() === "" ? true : add(false)), { idle: false });

  const errorId = error ? `${fieldId}-error` : undefined;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((tag) => (
          <Tag key={tag} data-testid="todo-tag">
            {tag}
            <button
              type="button"
              className="link"
              data-testid="todo-tag-remove"
              aria-label={`Remove tag ${tag} from "${title}"${sfx}`}
              onClick={() => onChange(tags.filter((t) => t !== tag))}
            >
              <Icon name="close" size={12} />
            </button>
          </Tag>
        ))}
        <Input
          ref={input}
          id={fieldId}
          sm
          data-testid="todo-tag-input"
          className="h-7 w-32 max-w-full pointer-coarse:min-h-11"
          aria-label={`Add tag to "${title}"${sfx}`}
          aria-describedby={errorId}
          aria-invalid={error ? true : undefined}
          placeholder="Add tag"
          value={draft}
          onBlur={() => void flush()}
          onChange={(e) => {
            setDraft(e.target.value);
            if (e.target.value.trim().length <= TAG_MAX_LENGTH && error === "Enter a tag") setError(null);
            if (normalizeTag(e.target.value).length <= TAG_MAX_LENGTH && error?.startsWith("Tags can")) setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
      </div>
      {error && (
        <p id={errorId} className="err">
          {error}
        </p>
      )}
    </div>
  );
}
