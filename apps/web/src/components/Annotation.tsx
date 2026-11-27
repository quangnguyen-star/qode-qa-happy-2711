import { useEffect, useRef, useState } from "react";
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
  const annotation = annotationFor(todoId);
  const [mode, setMode] = useState<Mode>("closed");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);

  const close = () => {
    setMode("closed");
    setError(null);
  };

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
    if (!body) return setError("Annotation cannot be empty.");
    if (body.length > ANNOTATION_MAX) {
      return setError(`Annotation must be at most ${ANNOTATION_MAX} characters.`);
    }
    try {
      await save.mutateAsync({ todoId, body });
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the annotation.");
    }
  };

  const onDelete = async () => {
    try {
      await remove.mutateAsync(todoId);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the annotation.");
    }
  };

  const errorEl = error && (
    <p role="alert" data-testid="annotation-error" className="text-xs text-red-600">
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
      <button
        type="button"
        data-testid="annotate-button"
        aria-label={`Annotate "${todoTitle}"`}
        aria-expanded={mode !== "closed"}
        className="rounded border px-1.5 py-0.5 text-xs"
        onClick={onAnnotate}
      >
        Annotate
      </button>
      {annotation && (
        <button
          type="button"
          data-testid="annotation-marker"
          aria-label={`Annotation for "${todoTitle}"`}
          className="rounded border px-1.5 py-0.5 text-xs"
          onClick={onMarker}
        >
          Note
        </button>
      )}
      {annotation?.source === "claude" && (
        <span
          data-testid={`annotation-claude-${annotation.id}`}
          className="rounded border px-1.5 py-0.5 text-xs"
        >
          via Claude
        </span>
      )}
      {mode === "note" && annotation && (
        <div
          role="group"
          data-testid="annotation-note"
          aria-label={`Note for "${todoTitle}"`}
          className="absolute left-0 top-full z-20 mt-1 w-64 space-y-2 rounded border bg-white p-2 text-sm shadow"
        >
          <p className="whitespace-pre-wrap break-words">{annotation.body}</p>
          {errorEl}
          <div className="flex gap-2">
            <button
              type="button"
              data-testid="annotation-edit"
              aria-label={`Edit annotation for "${todoTitle}"`}
              className="rounded border px-1.5 py-0.5 text-xs"
              onClick={openEditor}
            >
              Edit
            </button>
            <button
              type="button"
              data-testid="annotation-delete"
              aria-label={`Delete annotation for "${todoTitle}"`}
              className="rounded border px-1.5 py-0.5 text-xs"
              disabled={remove.isPending}
              onClick={onDelete}
            >
              Delete
            </button>
          </div>
        </div>
      )}
      {mode === "editor" && (
        <div
          role="group"
          data-testid="annotation-editor"
          aria-label={`Annotation editor for "${todoTitle}"`}
          className="absolute left-0 top-full z-20 mt-1 w-64 space-y-2 rounded border bg-white p-2 text-sm shadow"
        >
          <textarea
            data-testid="annotation-input"
            aria-label={`Annotation text for "${todoTitle}"`}
            className="w-full rounded border p-1"
            rows={3}
            value={draft}
            autoFocus
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
          />
          <p className="text-xs text-gray-500">
            {draft.length}/{ANNOTATION_MAX}
          </p>
          {errorEl}
          <div className="flex gap-2">
            <button
              type="button"
              data-testid="annotation-save"
              aria-label={`Save annotation for "${todoTitle}"`}
              className="rounded border px-1.5 py-0.5 text-xs"
              disabled={save.isPending}
              onClick={onSave}
            >
              Save
            </button>
            <button
              type="button"
              data-testid="annotation-cancel"
              aria-label={`Cancel annotation for "${todoTitle}"`}
              className="rounded border px-1.5 py-0.5 text-xs"
              onClick={close}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </span>
  );
}
