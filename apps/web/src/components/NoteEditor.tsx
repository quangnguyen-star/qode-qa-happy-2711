import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Note } from "@/components/Note";
import { Field } from "@/components/ui/field";
import type { DueTodo } from "@/lib/api";

export const NOTE_MAX = 2000;
// The character count shows only once the draft is close to the cap.
const COUNT_FROM = NOTE_MAX - 200;
// Inline, the box grows with its text between these heights (in lines) instead of clipping it.
const MIN_ROWS = 3;
const MAX_ROWS = 14;

// The todo's `note` field, labelled "Description" in the UI. With `inline`, the textarea is
// always shown and saves on blur; a failed save keeps the draft and shows the error.
export function NoteEditor({
  todo,
  onSave,
  inline = false,
  scope,
}: {
  todo: Pick<DueTodo, "title" | "note" | "notes">;
  onSave: (note: string | null) => void | Promise<unknown>;
  inline?: boolean;
  scope?: string;
}) {
  const [editing, setEditing] = useState(inline);
  const [draft, setDraft] = useState(todo.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const sfx = scope ? ` in ${scope}` : "";
  const fieldId = useId();
  const box = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!inline || !el) return;
    const css = getComputedStyle(el);
    const line = parseFloat(css.lineHeight) || 20;
    const padY = parseFloat(css.paddingTop) + parseFloat(css.paddingBottom);
    const border = el.offsetHeight - el.clientHeight;
    const max = line * MAX_ROWS + padY;
    el.style.height = "auto";
    const content = el.scrollHeight;
    el.style.height = `${Math.ceil(Math.min(Math.max(content, line * MIN_ROWS + padY), max) + border)}px`;
    el.style.overflowY = content > max ? "auto" : "hidden";
  }, [draft, inline, editing]);

  async function save(note: string | null) {
    setError(null);
    if (!inline) {
      void onSave(note);
      setEditing(false);
      return;
    }
    try {
      await onSave(note);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }

  function saveOnBlur() {
    const next = draft.trim() === "" ? null : draft;
    if (next === (todo.note ?? null)) return;
    void save(next);
  }

  return (
    <div className="flex flex-col gap-2">
      {!inline && todo.note && <Note source={todo.note} />}
      {todo.notes?.map((n) => (
        <div
          key={n.id}
          data-testid={`todo-appended-note-${n.id}${scope ? `-${scope}` : ""}`}
          className="flex flex-col items-start gap-1"
        >
          {n.source === "claude" && (
            <span data-testid={`todo-note-claude-${n.id}${scope ? `-${scope}` : ""}`} className="pill">
              via Claude
            </span>
          )}
          <Note source={n.body} />
        </div>
      ))}
      {!inline && (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="todo-note-edit"
            aria-label={`${todo.note ? "Edit" : "Add"} description for "${todo.title}"${sfx}`}
            onClick={() => {
              setDraft(todo.note ?? "");
              setEditing(!editing);
            }}
          >
            {todo.note ? "Edit description" : "Add description"}
          </Button>
          {todo.note && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="todo-note-clear"
              aria-label={`Clear description for "${todo.title}"${sfx}`}
              onClick={() => void save(null)}
            >
              Clear
            </Button>
          )}
        </div>
      )}
      {editing && (
        <div className="flex flex-col gap-2">
          <Field
            id={`${fieldId}-note`}
            label="Description"
            hint={!inline ? `Up to ${NOTE_MAX} characters` : draft.length >= COUNT_FROM ? `${draft.length} / ${NOTE_MAX}` : undefined}
          >
            <textarea
              ref={box}
              data-testid={inline ? `todo-note-input-${scope}` : "todo-note-input"}
              aria-label={`Description for "${todo.title}"${sfx}`}
              className="inp w-full"
              rows={inline ? MIN_ROWS : 4}
              maxLength={NOTE_MAX}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={inline ? saveOnBlur : undefined}
            />
          </Field>
          {!inline && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="todo-note-save"
              aria-label={`Save description for "${todo.title}"${sfx}`}
              onClick={() => void save(draft.trim() === "" ? null : draft)}
            >
              Save
            </Button>
          )}
          {error && (
            <p role="alert" className="err">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
