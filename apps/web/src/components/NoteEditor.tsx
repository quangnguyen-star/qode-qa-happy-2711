import { useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { Note } from "@/components/Note";
import { Icon, type IconName } from "@/components/ui/icon";
import type { DueTodo } from "@/lib/api";
import { continueList, insertLink, toggleList, toggleWrap, type TextEdit } from "@/lib/markdown-edit";

export const NOTE_MAX = 2000;
// The character count shows only once the draft is close to the cap.
const COUNT_FROM = NOTE_MAX - 200;
// The box grows with its text between these heights (in lines) instead of clipping it.
const MIN_ROWS = 3;
const MAX_ROWS = 14;

type Tool = { icon: IconName; label: string; keys: string; key?: string; apply: (v: string, s: number, e: number) => TextEdit };
const TOOLS: Tool[] = [
  { icon: "format_bold", label: "Bold", keys: "⌘B", key: "b", apply: (v, s, e) => toggleWrap(v, s, e, "**", "bold text") },
  { icon: "format_italic", label: "Italic", keys: "⌘I", key: "i", apply: (v, s, e) => toggleWrap(v, s, e, "_", "italic text") },
  { icon: "link", label: "Link", keys: "⌘K", key: "k", apply: insertLink },
  { icon: "format_list_bulleted", label: "Bulleted list", keys: "", apply: toggleList },
];

// The todo's `note`, labelled "Description". It reads as formatted text; clicking it (or Edit) opens the Markdown
// source with a small toolbar, and leaving the box saves and shows the formatted text again. An empty description
// opens straight in the editor. A failed save keeps the draft and the editor open, with the error.
export function NoteEditor({
  todo,
  onSave,
  scope,
}: {
  todo: Pick<DueTodo, "title" | "note" | "notes">;
  onSave: (note: string | null) => Promise<unknown>;
  scope?: string;
}) {
  const [draft, setDraft] = useState(todo.note ?? "");
  const [editing, setEditing] = useState(!todo.note);
  const [error, setError] = useState<string | null>(null);
  const sfx = scope ? ` in ${scope}` : "";
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  // Selection to restore after a toolbar edit, or "end" to put the caret at the end when the editor opens.
  const pendingSelection = useRef<[number, number] | "end" | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const css = getComputedStyle(el);
    const line = parseFloat(css.lineHeight) || 20;
    const padY = parseFloat(css.paddingTop) + parseFloat(css.paddingBottom);
    const border = el.offsetHeight - el.clientHeight;
    const max = line * MAX_ROWS + padY;
    el.style.height = "auto";
    const content = el.scrollHeight;
    el.style.height = `${Math.ceil(Math.min(Math.max(content, line * MIN_ROWS + padY), max) + border)}px`;
    el.style.overflowY = content > max ? "auto" : "hidden";

    const pending = pendingSelection.current;
    if (pending) {
      pendingSelection.current = null;
      el.focus();
      if (pending === "end") el.setSelectionRange(el.value.length, el.value.length);
      else el.setSelectionRange(pending[0], pending[1]);
    }
  }, [draft, editing]);

  function startEditing() {
    if (editButton.current?.matches(":disabled")) return;
    pendingSelection.current = "end";
    setEditing(true);
  }

  async function commit() {
    const next = draft.trim() === "" ? null : draft;
    if (next === (todo.note ?? null)) {
      setEditing(next === null);
      return;
    }
    setError(null);
    try {
      await onSave(next);
      setEditing(next === null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }

  function apply(edit: TextEdit) {
    if (edit.value.length > NOTE_MAX) return;
    pendingSelection.current = [edit.start, edit.end];
    setDraft(edit.value);
  }

  function run(tool: Tool) {
    const el = box.current;
    if (!el) return;
    apply(tool.apply(el.value, el.selectionStart, el.selectionEnd));
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    if (e.key === "Escape") {
      // Leave the editor, not the panel: the panel ignores an Escape that was already handled.
      e.preventDefault();
      el.blur();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const edit = continueList(el.value, el.selectionStart, el.selectionEnd);
      if (edit) {
        e.preventDefault();
        apply(edit);
      }
      return;
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    const tool = TOOLS.find((t) => t.key === e.key.toLowerCase());
    if (tool) {
      e.preventDefault();
      run(tool);
    }
  }

  // Focus moving to the toolbar stays inside the editor; anywhere else ends the edit.
  function onBlur(e: FocusEvent<HTMLDivElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    void commit();
  }

  function onViewClick(e: MouseEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("a")) return;
    if (window.getSelection()?.toString()) return;
    startEditing();
  }

  const nearCap = draft.length >= COUNT_FROM;

  return (
    <div className="flex flex-col gap-2">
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
      {editing ? (
        <div className="fld" onBlur={onBlur}>
          <label htmlFor={`${id}-note`}>Description</label>
          <div className="note-box">
            <div role="toolbar" aria-label={`Format description${sfx}`} className="note-tools">
              {TOOLS.map((t) => (
                <button
                  key={t.icon}
                  type="button"
                  className="note-tool"
                  aria-label={t.label}
                  title={t.keys ? `${t.label} (${t.keys})` : t.label}
                  // Keep the textarea's focus and selection while the button is pressed.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => run(t)}
                >
                  <Icon name={t.icon} size={16} />
                </button>
              ))}
              <span className="note-md" aria-hidden="true">
                Markdown
              </span>
            </div>
            <textarea
              ref={box}
              id={`${id}-note`}
              data-testid={scope ? `todo-note-input-${scope}` : "todo-note-input"}
              aria-label={`Description for "${todo.title}"${sfx}`}
              aria-describedby={nearCap || error ? `${id}-note-help` : undefined}
              aria-invalid={error ? true : undefined}
              className="inp w-full"
              rows={MIN_ROWS}
              maxLength={NOTE_MAX}
              placeholder="Add details, links or a list"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
            />
          </div>
          <div id={`${id}-note-help`}>
            {nearCap && <p className="hint">{`${draft.length} / ${NOTE_MAX}`}</p>}
            {error && (
              <p role="alert" className="err">
                {error}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="fld">
          <label htmlFor={`${id}-edit`}>Description</label>
          <div className="note-view">
            <div className="note-view-body" data-testid={scope ? `todo-note-view-${scope}` : "todo-note-view"} onClick={onViewClick}>
              <Note source={draft} />
            </div>
            <button
              ref={editButton}
              id={`${id}-edit`}
              type="button"
              className="btn sm ghost ib note-edit"
              aria-label={`Edit description for "${todo.title}"${sfx}`}
              title="Edit"
              onClick={startEditing}
            >
              <Icon name="edit" size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
