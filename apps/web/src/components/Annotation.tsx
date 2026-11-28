import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import type { AnnotationView } from "../lib/api";
import { useAnnotations } from "../lib/useAnnotations";

export const ANNOTATION_MAX = 500;

type Mode = "closed" | "note" | "editor";

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/**
 * Per-todo annotation control. The wrapper carries `data-annotate-control` and stops
 * pointer, mouse, touch, click and key events from bubbling, so it can sit inside a
 * draggable Board card or a resizable Timeline bar without starting a drag or resize.
 * Views can rely on that attribute to recognise the control (e.g. to skip drag starts).
 */
export function AnnotateControl({
  todoId,
  todoTitle,
  view,
}: {
  todoId: string;
  todoTitle: string;
  view: AnnotationView;
}) {
  const { annotationFor, save, remove } = useAnnotations(view);
  const [hidden, setHidden] = useState(false);
  const annotation = hidden ? undefined : annotationFor(todoId);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<Mode>("closed");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);

  const close = () => {
    setMode("closed");
    setError(null);
    setFieldError(null);
  };

  const { remove: removeAnnotation } = useUndoableDelete({
    label: "Annotation",
    onHide: () => setHidden(true),
    onRestore: () => setHidden(false),
    commit: async () => {
      await remove.mutateAsync(todoId);
      setHidden(false);
    },
  });

  useEffect(() => {
    if (mode === "closed") return;
    const onPointerDown = (e: Event) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [mode]);

  const openEditor = () => {
    setDraft(annotation?.body ?? "");
    setError(null);
    setMode("editor");
  };

  const onAnnotate = () => {
    if (mode !== "closed") return close();
    if (annotation) {
      setError(null);
      setMode("note");
    } else {
      openEditor();
    }
  };

  const onMarker = () => {
    if (mode === "note") return close();
    setError(null);
    setMode("note");
  };

  const onSave = async () => {
    const body = draft.trim();
    const problem = !body
      ? "Annotation cannot be empty."
      : body.length > ANNOTATION_MAX
        ? `Annotation must be at most ${ANNOTATION_MAX} characters.`
        : null;
    if (problem) {
      setFieldError(problem);
      inputRef.current?.focus();
      return;
    }
    setFieldError(null);
    try {
      await save.mutateAsync({ todoId, body });
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the annotation.");
    }
  };

  const onDelete = () => {
    close();
    removeAnnotation();
  };

  const errorEl = error && (
    <p role="alert" data-testid="annotation-error" className="text-xs text-[var(--color-destructive)]">
      {error}
    </p>
  );

  return (
    <span
      ref={rootRef}
      data-annotate-control=""
      data-todo-id={todoId}
      className="relative inline-flex items-center gap-1"
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onClick={stop}
      onDoubleClick={stop}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && mode !== "closed") close();
      }}
    >
      <Button
        type="button"
        variant="secondary"
        size="sm"
        data-testid="annotate-button"
        aria-label={`Annotate "${todoTitle}"`}
        aria-expanded={mode !== "closed"}
        onClick={onAnnotate}
      >
        Annotate
      </Button>
      {annotation && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-testid="annotation-marker"
          aria-label={`Annotation for "${todoTitle}"`}
          onClick={onMarker}
        >
          Note
        </Button>
      )}
      {annotation?.source === "claude" && (
        <span
          data-testid={`annotation-claude-${annotation.id}`}
          className="rounded border border-[var(--color-input)] px-1.5 py-0.5 text-xs"
        >
          via Claude
        </span>
      )}
      {mode === "note" && annotation && (
        <div
          role="group"
          data-testid="annotation-note"
          aria-label={`Note for "${todoTitle}"`}
          className="absolute left-0 top-full z-20 mt-1 w-64 max-w-[calc(100vw-2rem)] space-y-2 rounded-lg border border-[var(--color-input)] bg-[var(--color-card)] p-3 text-sm text-[var(--color-card-foreground)] shadow-md"
        >
          <p className="whitespace-pre-wrap break-words">{annotation.body}</p>
          {errorEl}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="annotation-edit"
              aria-label={`Edit annotation for "${todoTitle}"`}
              onClick={openEditor}
            >
              Edit
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="annotation-delete"
              aria-label={`Delete annotation for "${todoTitle}"`}
              disabled={remove.isPending}
              onClick={onDelete}
            >
              Delete
            </Button>
          </div>
        </div>
      )}
      {mode === "editor" && (
        <div
          role="group"
          data-testid="annotation-editor"
          aria-label={`Annotation editor for "${todoTitle}"`}
          className="absolute left-0 top-full z-20 mt-1 w-64 max-w-[calc(100vw-2rem)] space-y-2 rounded-lg border border-[var(--color-input)] bg-[var(--color-card)] p-3 text-sm text-[var(--color-card-foreground)] shadow-md"
        >
          <Field id={`annotation-field-${todoId}`} label="Annotation" error={fieldError ?? undefined}>
            <textarea
              ref={inputRef}
              data-testid="annotation-input"
              aria-label={`Annotation text for "${todoTitle}"`}
              className="w-full rounded-md border border-[var(--color-input)] bg-transparent p-2 text-sm"
              rows={3}
              value={draft}
              autoFocus
              onChange={(e) => {
                setDraft(e.target.value);
                setError(null);
                const len = e.target.value.trim().length;
                if (len > 0 && len <= ANNOTATION_MAX) setFieldError(null);
              }}
            />
          </Field>
          <p className="text-xs text-[var(--color-muted-foreground)]">
            {draft.length}/{ANNOTATION_MAX}
          </p>
          {errorEl}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="annotation-save"
              aria-label={`Save annotation for "${todoTitle}"`}
              disabled={save.isPending}
              onClick={onSave}
            >
              Save
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="annotation-cancel"
              aria-label={`Cancel annotation for "${todoTitle}"`}
              onClick={close}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </span>
  );
}
