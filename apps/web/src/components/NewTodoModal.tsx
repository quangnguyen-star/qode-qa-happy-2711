import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Tag } from "@/components/ui/tag";
import { NOTE_MAX } from "@/components/NoteEditor";
import { EFFORT_ERROR, END_BEFORE_START_ERROR, parseEffort } from "@/components/PlanningFields";
import { normalizeTag, TAG_MAX_COUNT, TAG_MAX_LENGTH } from "@/components/TagEditor";
import { api } from "@/lib/api";
import { useDraft } from "@/lib/drafts";
import { FIELD_LABELS } from "@/lib/format";
import { useSaveFailed } from "@/lib/use-save-failed";

const TODOS_KEY = ["todos"] as const;
const TAGS_KEY = ["tags"] as const;

export const TITLE_REQUIRED = "Title is required";
export const TAG_HINT = "Enter or comma adds a tag · Backspace on an empty field removes the last one";
const tagTooLong = `Tags can be at most ${TAG_MAX_LENGTH} characters`;
const tagLimit = `A todo can have at most ${TAG_MAX_COUNT} tags`;

export interface NewTodoErrors {
  title?: string;
  start?: string;
  effort?: string;
}

export function validateNewTodo(title: string, start: string, due: string, effortText: string): NewTodoErrors {
  const next: NewTodoErrors = {};
  if (!title.trim()) next.title = TITLE_REQUIRED;
  if (start && due && start > due) next.start = END_BEFORE_START_ERROR;
  if (parseEffort(effortText) === undefined) next.effort = EFFORT_ERROR;
  return next;
}

/** The tags held in the comma-joined draft: normalised, without blanks or repeats. */
export function parseTags(draft: string): string[] {
  return [...new Set(draft.split(",").map(normalizeTag).filter(Boolean))];
}

/** Adds typed tags to the list in order. Stops at the first one that is too long or over the limit, and says why. */
export function mergeTags(current: string[], typed: string[]): { tags: string[]; error?: string } {
  const tags = [...current];
  for (const raw of typed) {
    const tag = normalizeTag(raw);
    if (!tag || tags.includes(tag)) continue;
    if (tag.length > TAG_MAX_LENGTH) return { tags, error: tagTooLong };
    if (tags.length >= TAG_MAX_COUNT) return { tags, error: tagLimit };
    tags.push(tag);
  }
  return { tags };
}

interface NewTodoValues {
  title: string;
  dueDate?: string;
  startDate?: string;
  effortHours?: number;
  note?: string;
  tags?: string[];
}

/**
 * The New todo dialog: title, dates, effort, description and tags. Mount it while it is open. What was typed lives in
 * session drafts, so closing without adding keeps it for the next time; a successful add clears it and closes.
 * With a list selected the todo is added to that list.
 */
export function NewTodoModal({ onClose, listId }: { onClose: () => void; listId?: string | null }) {
  const queryClient = useQueryClient();
  const saveFailed = useSaveFailed();
  const [title, setTitle] = useDraft("add-todo:title");
  const [dueDate, setDueDate] = useDraft("add-todo:due");
  const [startDate, setStartDate] = useDraft("add-todo:start");
  const [effort, setEffort] = useDraft("add-todo:effort");
  const [note, setNote] = useDraft("add-todo:note");
  const [tagDraft, setTagDraft] = useDraft("add-todo:tags");
  const [tagText, setTagText] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  const [errors, setErrors] = useState<NewTodoErrors>({});
  const titleRef = useRef<HTMLInputElement>(null);
  const effortRef = useRef<HTMLInputElement>(null);
  const tagRef = useRef<HTMLInputElement>(null);
  const tags = parseTags(tagDraft);

  const add = useMutation({
    mutationFn: (v: NewTodoValues) =>
      api.addTodo(v.title, v.dueDate, v.note, v.tags, undefined, v.startDate, v.effortHours, listId ?? undefined),
    onSuccess: () => {
      setTitle("");
      setDueDate("");
      setStartDate("");
      setEffort("");
      setNote("");
      setTagDraft("");
      void queryClient.invalidateQueries({ queryKey: TODOS_KEY });
      void queryClient.invalidateQueries({ queryKey: TAGS_KEY });
      onClose();
    },
    onError: (err, v) => {
      saveFailed("add the todo", () => add.mutate(v), err);
    },
  });

  // Clear a field's error as soon as its value is valid again; never add new ones before submit.
  function revalidate(t: string, start: string, due: string, effortText: string) {
    const next = validateNewTodo(t, start, due, effortText);
    setErrors((cur) => ({
      title: cur.title && next.title ? cur.title : undefined,
      start: cur.start && next.start ? cur.start : undefined,
      effort: cur.effort && next.effort ? cur.effort : undefined,
    }));
  }

  function setTags(next: string[]) {
    setTagDraft(next.join(","));
  }

  function onTagText(e: ChangeEvent<HTMLInputElement>) {
    const value = e.target.value;
    setTagError(null);
    if (!value.includes(",")) {
      setTagText(value);
      return;
    }
    // A comma ends a tag: everything before the last one is added, the rest stays in the field.
    const parts = value.split(",");
    const rest = parts.pop() ?? "";
    const merged = mergeTags(tags, parts);
    setTags(merged.tags);
    setTagError(merged.error ?? null);
    setTagText(merged.error ? value : rest);
  }

  function onTagKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      const merged = mergeTags(tags, [tagText]);
      setTagError(merged.error ?? null);
      if (merged.error) return;
      setTags(merged.tags);
      setTagText("");
    } else if (e.key === "Backspace" && tagText === "" && tags.length > 0) {
      e.preventDefault();
      setTags(tags.slice(0, -1));
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    // type=number reports "" for garbage, so prefer the raw typed text when available.
    const effortText = effortRef.current?.validity?.badInput ? "invalid" : effort;
    const found = validateNewTodo(title, startDate, dueDate, effortText);
    setErrors(found);
    const merged = mergeTags(tags, [tagText]);
    setTagError(merged.error ?? null);
    const firstInvalid = found.title
      ? titleRef.current
      : found.start
        ? document.getElementById("new-todo-start")
        : found.effort
          ? effortRef.current
          : merged.error
            ? tagRef.current
            : null;
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }
    add.mutate({
      title: title.trim(),
      dueDate: dueDate || undefined,
      startDate: startDate || undefined,
      effortHours: parseEffort(effortText) ?? undefined,
      note: note.trim() ? note : undefined,
      tags: merged.tags,
    });
  }

  return (
    <Modal onClose={onClose} labelledBy="new-todo-title" initialFocus={titleRef}>
      <div className="flex items-center justify-between">
        <h2 id="new-todo-title" className="h m-0 text-base font-semibold">
          New todo
        </h2>
        <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={16} />
        </Button>
      </div>
      <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-start gap-3">
        <div className="w-full">
          <Field id="todo-input" label="Title" error={errors.title}>
            <Input
              ref={titleRef}
              data-testid="todo-input"
              autoComplete="off"
              placeholder="What needs doing?"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                revalidate(e.target.value, startDate, dueDate, effort);
              }}
            />
          </Field>
        </div>
        <Field id="new-todo-start" label={FIELD_LABELS.startDate} error={errors.start}>
          <Input
            type="date"
            className="w-auto max-w-full"
            data-testid="new-todo-start-date"
            aria-label="New todo start date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              revalidate(title, e.target.value, dueDate, effort);
            }}
          />
        </Field>
        <Field id="new-todo-due" label={FIELD_LABELS.dueDate}>
          <Input
            type="date"
            className="w-auto max-w-full"
            data-testid="new-todo-due-date"
            aria-label="New todo expected end"
            value={dueDate}
            onChange={(e) => {
              setDueDate(e.target.value);
              revalidate(title, startDate, e.target.value, effort);
            }}
          />
        </Field>
        <Field id="new-todo-effort" label={FIELD_LABELS.effortHours} error={errors.effort}>
          <Input
            ref={effortRef}
            type="number"
            min={0}
            max={999}
            step={0.1}
            className="w-28"
            data-testid="new-todo-effort"
            aria-label="Planned effort (h)"
            placeholder="Planned effort (h)"
            value={effort}
            onChange={(e) => {
              setEffort(e.target.value);
              revalidate(title, startDate, dueDate, e.target.value);
            }}
          />
        </Field>
        <div className="w-full">
          <Field id="new-todo-note" label="Description">
            <textarea
              data-testid="new-todo-note"
              aria-label="New todo description"
              placeholder="Description (Markdown supported)"
              className="inp"
              rows={2}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </div>
        <div className="fld w-full">
          <label id="new-todo-tags-label" htmlFor="new-todo-tags">
            Tags
          </label>
          <div
            role="group"
            aria-labelledby="new-todo-tags-label"
            className="inp flex h-auto min-h-9 flex-wrap items-center gap-1.5 px-1.5 py-1 focus-within:border-[var(--primary)]"
          >
            {tags.map((tag) => (
              <Tag
                key={tag}
                data-testid={`new-todo-tag-${tag}`}
                removeLabel={`Remove tag ${tag}`}
                onRemove={() => setTags(tags.filter((t) => t !== tag))}
              >
                {tag}
              </Tag>
            ))}
            <input
              ref={tagRef}
              id="new-todo-tags"
              data-testid="new-todo-tags"
              aria-label="Add tag"
              aria-invalid={tagError ? true : undefined}
              aria-describedby={tagError ? "new-todo-tags-error" : "new-todo-tags-hint"}
              autoComplete="off"
              placeholder={tags.length ? "Add another tag" : "Type a tag, press Enter"}
              className="h-6.5 min-w-35 flex-1 border-0 bg-transparent p-0 text-sm text-inherit outline-none"
              value={tagText}
              onChange={onTagText}
              onKeyDown={onTagKeyDown}
            />
          </div>
          {tagError && (
            <p id="new-todo-tags-error" className="err">
              {tagError}
            </p>
          )}
          <p id="new-todo-tags-hint" className="hint">
            {TAG_HINT}
          </p>
        </div>
        <div className="flex w-full justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={add.isPending}>
            Add
          </Button>
        </div>
      </form>
    </Modal>
  );
}
