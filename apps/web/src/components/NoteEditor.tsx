import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Note } from "@/components/Note";
import { Field } from "@/components/ui/field";
import type { DueTodo } from "@/lib/api";

export const NOTE_MAX = 2000;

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
    <div className="space-y-2">
      {!inline && todo.note && <Note source={todo.note} />}
      {todo.notes?.map((n) => (
        <div key={n.id} data-testid={`todo-appended-note-${n.id}${scope ? `-${scope}` : ""}`} className="space-y-1">
          {n.source === "claude" && (
            <span
              data-testid={`todo-note-claude-${n.id}${scope ? `-${scope}` : ""}`}
              className="rounded border px-1.5 py-0.5 text-xs"
            >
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
        <div className="space-y-2">
          <Field id={`${fieldId}-note`} label="Description" hint={`Up to ${NOTE_MAX} characters`}>
            <textarea
              data-testid={inline ? `todo-note-input-${scope}` : "todo-note-input"}
              aria-label={`Description for "${todo.title}"${sfx}`}
              className="w-full rounded-md border border-[var(--color-input)] bg-transparent p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
              rows={4}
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
            <p role="alert" className="text-sm text-[var(--color-destructive)]">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
