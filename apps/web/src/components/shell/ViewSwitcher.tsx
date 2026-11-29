import { useEffect, useState, type KeyboardEvent } from "react";
import { Link } from "wouter";
import { Icon, type IconName } from "@/components/ui/icon";

export const TODO_VIEWS = [
  { href: "/", label: "List", icon: "checklist" },
  { href: "/board", label: "Board", icon: "view_kanban" },
  { href: "/timeline", label: "Timeline", icon: "view_timeline" },
] as const satisfies readonly { href: string; label: string; icon: IconName }[];

export type TodoViewHref = (typeof TODO_VIEWS)[number]["href"];

export const LAST_TODO_VIEW_KEY = "shell:todo-view:v1";

/** Whether this path is one of the three views of the Todos tab. */
export function isTodoView(location: string): location is TodoViewHref {
  return TODO_VIEWS.some((view) => view.href === location);
}

function readLastTodoView(): TodoViewHref {
  try {
    const stored = localStorage.getItem(LAST_TODO_VIEW_KEY);
    return stored !== null && isTodoView(stored) ? stored : "/";
  } catch {
    return "/";
  }
}

/** Where the Todos nav item goes: the todo view the user was last on, kept across reloads. The list until there is one. */
export function useLastTodoView(location: string): TodoViewHref {
  const [last, setLast] = useState(readLastTodoView);
  const current = isTodoView(location) ? location : null;
  useEffect(() => {
    if (!current) return;
    setLast(current);
    try {
      localStorage.setItem(LAST_TODO_VIEW_KEY, current);
    } catch {
      /* the view is remembered for this session only */
    }
  }, [current]);
  return current ?? last;
}

/** Arrow keys and Home/End move focus between the tabs; Enter on a tab follows its link. */
function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
  const at = tabs.findIndex((tab) => tab === document.activeElement);
  if (at < 0) return;
  const step = e.key === "ArrowRight" ? 1 : -1;
  const to = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (at + step + tabs.length) % tabs.length;
  e.preventDefault();
  tabs[to]?.focus();
}

/** List, Board and Timeline as tabs above the page. Each tab is a link, so the view has its own address. */
export function ViewSwitcher({ location }: { location: string }) {
  return (
    <div className="view-row">
      <div role="tablist" aria-label="Todo views" className="vseg" data-testid="view-switcher" onKeyDown={moveFocus}>
        {TODO_VIEWS.map((view) => {
          const on = view.href === location;
          return (
            <Link key={view.href} href={view.href} role="tab" aria-selected={on} className={on ? "on" : undefined}>
              <Icon name={view.icon} size={16} />
              {view.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
