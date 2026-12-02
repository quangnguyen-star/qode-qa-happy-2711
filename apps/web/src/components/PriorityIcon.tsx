import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Flag } from "@/components/ui/flag";
import { Icon } from "@/components/ui/icon";
import { MenuItem, Popover } from "@/components/ui/popover";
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
// The design's 112px menu is a content-box width, so the 4px of popover padding sits outside it.
const MENU_WIDTH = 120;

export function PriorityIcon({
  todoId,
  title,
  priority,
  scope,
  showLabel = false,
}: {
  todoId: string;
  title: string;
  priority: Priority | undefined;
  scope?: string;
  showLabel?: boolean;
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

  const triggerProps = {
    ref: trigger,
    "data-testid": `priority-icon-${todoId}${tid}`,
    "aria-label": `Priority of "${title}"${sfx}: ${PRIORITY_LABEL[level]}`,
    "aria-haspopup": "menu" as const,
    "aria-expanded": open,
    onClick: () => setOpen((o) => !o),
  };

  return (
    <span className="relative inline-flex shrink-0 items-center gap-1.5">
      {showLabel ? (
        // With its label the whole chip is the control, so the word is as clickable as the flag.
        <button type="button" data-priority={level} className="btn sm out prio-pick pointer-coarse:min-h-11" {...triggerProps}>
          <Icon name="flag" size={16} filled={level !== "none"} className={`p-${level}`} />
          <span>{PRIORITY_LABEL[level]}</span>
          <Icon name="keyboard_arrow_down" size={16} className="prio-caret" />
        </button>
      ) : (
        <Flag
          priority={level}
          className="pointer-coarse:h-11 pointer-coarse:w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
          {...triggerProps}
        />
      )}
      {open && (
        <Popover
          role="menu"
          aria-label={`Set priority of "${title}"${sfx}`}
          style={{ top: showLabel ? 36 : 30, left: 0, width: MENU_WIDTH }}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
        >
          {LEVELS.map((l) => (
            <MenuItem
              key={l}
              role="menuitemradio"
              aria-checked={l === level}
              on={l === level}
              data-testid={`priority-option-${todoId}-${l}${tid}`}
              aria-label={`Set priority of "${title}"${sfx} to ${PRIORITY_LABEL[l]}`}
              onClick={() => {
                setOpen(false);
                if (l !== level) set.mutate(l);
              }}
            >
              {PRIORITY_LABEL[l]}
            </MenuItem>
          ))}
        </Popover>
      )}
      {error && (
        <span role="alert" className="text-xs text-[var(--color-destructive)]">
          {error}
        </span>
      )}
    </span>
  );
}
