import { FIELD_LABELS, formatDateTime } from "@/lib/format";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Note } from "@/components/Note";
import { useConfirmDelete } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useUndoableDelete } from "@/components/ui/use-undoable-delete";
import { useToast } from "@/components/ui/toast";
import { api, type Activity, type Comment } from "@/lib/api";
import { useDraft } from "@/lib/drafts";
import { COMMENT_POST_FAILED } from "@/lib/messages";

const COMMENT_MAX = 2000;
const COMMENT_LABEL = "Comment";
const threadKey = (id: string) => ["todo", id, "thread"] as const;

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "none" : String(v));

const tagList = (v: unknown) => (Array.isArray(v) ? v.join(", ") : show(v));
const listName = (v: unknown) => (v === null || v === undefined || v === "" ? "No list" : String(v));

const DATE_FIELDS: Record<string, string> = {
  startDate: FIELD_LABELS.startDate,
  start: FIELD_LABELS.startDate,
  dueDate: FIELD_LABELS.dueDate,
  due: FIELD_LABELS.dueDate,
  endDate: FIELD_LABELS.endDate,
  end: FIELD_LABELS.endDate,
};

export function describeActivity(a: Activity): string {
  const d = a.data as Record<string, unknown>;
  switch (a.kind) {
    case "created":
      return "Created";
    case "stage_moved":
      return `Moved from ${show(d.from)} -> ${show(d.to)}`;
    case "done":
      return "Marked done";
    case "reopened":
      return "Reopened";
    case "priority_changed":
      return `Priority changed from ${show(d.from)} to ${show(d.to)}`;
    case "dates_changed": {
      const field = String(d.field ?? "");
      const label = DATE_FIELDS[field] ?? "Date";
      return `${label} changed from ${show(d.from)} to ${show(d.to)}`;
    }
    case "effort_changed":
      return `Effort changed from ${show(d.from)} to ${show(d.to)}`;
    case "subtask_ticked":
      return `${d.done ? "Ticked" : "Unticked"} subtask ${show(d.title)}`;
    case "tags_changed":
      return d.added !== undefined ? `Added tag ${tagList(d.added)}` : `Removed tag ${tagList(d.removed)}`;
    case "list_changed":
      return `Moved from list ${listName(d.from)} to list ${listName(d.to)}`;
    case "attachment_added":
      return `Added attachment ${show(d.name)}`;
    case "attachment_removed":
      return `Removed attachment ${show(d.name)}`;
    default:
      return "Updated";
  }
}

function formatTime(iso: string): string {
  return formatDateTime(iso) || iso;
}

function ViaClaude({ source }: { source: string }) {
  if (source !== "claude") return null;
  return <span className="pill">via Claude</span>;
}

function validate(body: string): string | null {
  if (body.trim() === "") return "Comment cannot be empty";
  if (body.length > COMMENT_MAX) return `Comment must be at most ${COMMENT_MAX} characters`;
  return null;
}

function CommentItem({
  todoId,
  comment,
  canModify,
  onChanged,
}: {
  todoId: string;
  comment: Comment;
  canModify: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const [hidden, setHidden] = useState(false);
  const name = `${comment.body} (${comment.id})`;
  const { confirmDelete, dialog } = useConfirmDelete();
  const { remove } = useUndoableDelete({
    label: COMMENT_LABEL,
    onHide: () => setHidden(true),
    onRestore: () => setHidden(false),
    commit: async () => {
      await api.deleteComment(todoId, comment.id);
      await onChanged();
    },
  });

  async function run(call: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await call();
      await onChanged();
      after?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const problem = validate(draft);
    if (problem) {
      setError(problem);
      editRef.current?.focus();
      return;
    }
    void run(() => api.updateComment(todoId, comment.id, draft), () => setEditing(false));
  }

  return (
    <li data-testid={`thread-comment-${comment.id}`} hidden={hidden}>
      <div className="flex flex-col gap-1 rounded-xl bg-[var(--color-muted)] px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted-foreground)]">
          <time dateTime={comment.createdAt}>{formatTime(comment.createdAt)}</time>
          {comment.editedAt && <span data-testid={`thread-comment-edited-${comment.id}`}>edited</span>}
          <ViaClaude source={comment.source} />
        </div>
        {editing ? (
          <div className="flex flex-col gap-1">
            <Field id={`thread-comment-edit-field-${comment.id}`} label="Edit comment" error={error ?? undefined}>
              <textarea
                ref={editRef}
                data-testid={`thread-comment-edit-input-${comment.id}`}
                aria-label={`Edit comment ${comment.id}`}
                className="inp min-h-24 w-full"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (!validate(e.target.value)) setError(null);
                }}
              />
            </Field>
            <div className="flex gap-2">
              <Button type="button" variant="primary" size="sm" disabled={busy} data-testid={`thread-comment-save-${comment.id}`} aria-label={`Save comment ${comment.id}`} onClick={save}>
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid={`thread-comment-cancel-${comment.id}`}
                aria-label={`Cancel editing comment ${comment.id}`}
                onClick={() => {
                  setEditing(false);
                  setDraft(comment.body);
                  setError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Note source={comment.body} />
        )}
        {error && !editing && (
          <p role="alert" className="err">
            {error}. Your change was not saved - try again.
          </p>
        )}
        {canModify && !editing && (
          <div className="flex gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              title="Edit"
              data-testid={`thread-comment-edit-${comment.id}`}
              aria-label={`Edit comment: ${name}`}
              onClick={() => {
                setDraft(comment.body);
                setEditing(true);
              }}
            >
              <Icon name="edit" size={16} />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="del"
              title="Delete"
              disabled={busy}
              data-testid={`thread-comment-delete-${comment.id}`}
              aria-label={`Delete comment: ${name}`}
              onClick={() =>
                void confirmDelete({ label: COMMENT_LABEL }).then((ok) => {
                  if (ok) remove();
                })
              }
            >
              <Icon name="delete" size={16} />
            </Button>
          </div>
        )}
      </div>
      {dialog}
    </li>
  );
}

function Composer({
  todoId,
  onPosted,
  inputRef,
}: {
  todoId: string;
  onPosted: () => Promise<unknown>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const toast = useToast();
  const [body, setBody] = useDraft(`comment:${todoId}`);
  const [error, setError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const post = useMutation({
    mutationFn: (text: string) => api.addComment(todoId, text),
  });

  async function submit() {
    const problem = validate(body);
    if (problem) {
      setError(problem);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setPostError(null);
    try {
      await post.mutateAsync(body);
      await onPosted();
      setBody("");
    } catch (err) {
      setPostError(err instanceof Error ? err.message : "Request failed");
      toast.show({ message: COMMENT_POST_FAILED, tone: "error" });
    }
  }

  return (
    <form
      className="flex flex-col gap-1.5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Field id={`thread-composer-${todoId}`} label="New comment" error={error ?? undefined}>
        <textarea
          ref={inputRef}
          data-testid="thread-composer-input"
          aria-label="New comment"
          placeholder="Write a comment (Markdown supported)"
          className="inp min-h-24 w-full"
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            if (!validate(e.target.value)) setError(null);
          }}
        />
      </Field>
      {postError && (
        <p role="alert" data-testid="thread-composer-error" className="err">
          {postError}. Your comment was not posted - check it and try again.
        </p>
      )}
      <Button type="submit" variant="secondary" size="sm" className="self-start" data-testid="thread-composer-post" aria-label="Post comment" disabled={post.isPending}>
        <Icon name="send" size={14} />
        Post
      </Button>
    </form>
  );
}

export function TodoThread({ todoId, access }: { todoId: string; access: "owner" | "shared" }) {
  const queryClient = useQueryClient();
  const isOwner = access === "owner";
  const thread = useQuery({ queryKey: threadKey(todoId), queryFn: () => api.listThread(todoId), retry: false });
  const refresh = () => queryClient.invalidateQueries({ queryKey: threadKey(todoId) });
  const items = Array.isArray(thread.data) ? thread.data : [];
  const composer = useRef<HTMLTextAreaElement>(null);

  return (
    <div data-testid="todo-thread" className="flex flex-col gap-2.5">
      <h3 className="tp-thread-title">Thread</h3>
      {isOwner && <Composer todoId={todoId} onPosted={refresh} inputRef={composer} />}
      {thread.isLoading ? (
        <ListSkeleton rows={3} label="Loading thread" />
      ) : thread.isError ? (
        <ErrorNotice
          title="Could not load the thread"
          message="Check your connection, then try again."
          retry={() => void thread.refetch()}
        />
      ) : items.length === 0 ? (
        <div data-testid="thread-empty">
          <EmptyState
            title="No comments yet"
            body={isOwner ? "Start the conversation about this todo." : "Nothing has been said about this todo yet."}
            action={isOwner ? { label: "Write a comment", onClick: () => composer.current?.focus() } : undefined}
          />
        </div>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((item) =>
            item.type === "comment" ? (
              <CommentItem
                key={`c-${item.id}`}
                todoId={todoId}
                comment={item}
                canModify={isOwner && item.source === "user"}
                onChanged={refresh}
              />
            ) : (
              <li key={`a-${item.id}`} data-testid={`thread-activity-${item.id}`} className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted-foreground)]">
                <span>
                  {describeActivity(item)} · <time dateTime={item.createdAt}>{formatTime(item.createdAt)}</time>
                </span>
                <ViaClaude source={item.source} />
              </li>
            ),
          )}
        </ol>
      )}
    </div>
  );
}
