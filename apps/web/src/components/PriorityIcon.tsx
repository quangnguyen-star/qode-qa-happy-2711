import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { useRef, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { api, type DueTodo, type Priority } from "@/lib/api";
import { TODO_PRIORITY_FAILED } from "@/lib/messages";
import { patchCached, patchTodo } from "@/lib/optimistic";

export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "None",
};
const LEVELS: Priority[] = ["urgent", "high", "medium", "low", "none"];
const COLOR: Record<Priority, string> = {
  urgent: "text-[var(--color-destructive)]",
  high: "text-[var(--color-warning)]",
  medium: "text-[var(--color-info)]",
  low: "text-[var(--color-success)]",
  none: "text-[var(--color-muted-foreground)]",
};

export function PriorityIcon({
  todoId,
  title,
  priority,
  scope,
  showLabel = false,
  variant = "flag",
}: {
  todoId: string;
  title: string;
  priority: Priority | undefined;
  scope?: string;
  showLabel?: boolean;
  /** "dot" is the List page's 8px priority dot (styled in pages/launcher.css). */
  variant?: "flag" | "dot";
}) {
  const sfx = scope ? ` in ${scope}` : "";
  const tid = scope ? `-${scope}` : "";
  const level = priority ?? "none";
  const queryClient = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const set = useMutation({
    mutationFn: (p: Priority) => api.setTodoPriority(todoId, p),
    onMutate: (p) => {
      setError(null);
      return patchCached<DueTodo[]>(queryClient, ["todos"], patchTodo<DueTodo>(todoId, { priority: p }));
    },
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["todo"] });
      return queryClient.invalidateQueries({ queryKey: ["todos"] });
    },
    onError: (err: Error, _p, rollback) => {
      rollback?.();
      setError(err.message);
      toast.show({ message: TODO_PRIORITY_FAILED, tone: "error" });
    },
  });

  return (
    <span
      className="relative inline-flex shrink-0 items-center gap-2"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        data-testid={`priority-icon-${todoId}${tid}`}
        aria-label={`Priority of "${title}"${sfx}: ${PRIORITY_LABEL[level]}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-hit-area={variant === "dot" ? true : undefined}
        className={
          variant === "dot"
            ? "lh-prio focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
            : `inline-flex h-6 w-6 items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] pointer-coarse:h-11 pointer-coarse:w-11 ${COLOR[level]}`
        }
        onClick={() => setOpen((o) => !o)}
      >
        {variant === "dot" ? (
          <span aria-hidden="true" className="lh-flag" data-priority={level} />
        ) : (
          <Flag
            aria-hidden="true"
            className="h-4 w-4"
            fill={level === "none" ? "none" : "currentColor"}
          />
        )}
      </button>
      {showLabel && (
        <span aria-hidden="true" className="text-sm text-[var(--color-foreground)]">
          {PRIORITY_LABEL[level]}
        </span>
      )}
      {open && (
        <span
          role="menu"
          aria-label={`Set priority of "${title}"${sfx}`}
          className={`absolute ${variant === "dot" ? "right-0" : "left-0"} top-7 z-30 flex w-28 flex-col rounded-md border border-[var(--color-input)] bg-[var(--color-background)] p-1 text-sm text-[var(--color-foreground)] shadow`}
        >
          {LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              role="menuitemradio"
              aria-checked={l === level}
              data-testid={`priority-option-${todoId}-${l}${tid}`}
              aria-label={`Set priority of "${title}"${sfx} to ${PRIORITY_LABEL[l]}`}
              className="rounded px-2 py-1 text-left hover:bg-[var(--color-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] pointer-coarse:min-h-11"
              onClick={() => {
                setOpen(false);
                if (l !== level) set.mutate(l);
              }}
            >
              {PRIORITY_LABEL[l]}
            </button>
          ))}
        </span>
      )}
      {error && (
        <span role="alert" className="text-xs text-[var(--color-destructive)]">
          {error}
        </span>
      )}
    </span>
  );
}
