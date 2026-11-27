import { useCallback } from "react";
import type { MouseEvent } from "react";
import { useLocation, useSearch } from "wouter";

export const TODO_PARAM = "todo";
const DRAG_GRACE_MS = 300;
const INNER_CONTROL = "button, input, select, textarea, a, label, summary, [role='menu'], [data-no-panel]";

let opener: HTMLElement | null = null;
let lastDragAt = 0;

// A drag ends with a pointer release that some browsers still report as a click; call this
// when a drag starts or ends so that click does not open the panel.
export function markDragged() {
  lastDragAt = Date.now();
}

function findOpener(root: ParentNode, id: string): HTMLElement | null {
  const all = root.querySelectorAll<HTMLElement>("[data-open-todo]");
  return Array.from(all).find((el) => el.dataset.openTodo === id) ?? null;
}

function openerFor(id: string): HTMLElement | null {
  if (opener?.isConnected) return opener;
  return findOpener(document, id);
}

// URL state for the todo side panel: ?todo=<id>, other params untouched.
export function useTodoPanel() {
  const [location, navigate] = useLocation();
  const search = useSearch();
  const openId = new URLSearchParams(search).get(TODO_PARAM);

  const go = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(window.location.search);
      if (id) params.set(TODO_PARAM, id);
      else params.delete(TODO_PARAM);
      const qs = params.toString();
      navigate(qs ? `${location}?${qs}` : location);
    },
    [location, navigate],
  );

  const open = useCallback(
    (id: string, from?: HTMLElement | null) => {
      opener = from ?? null;
      go(id);
    },
    [go],
  );

  const close = useCallback(() => {
    const id = openId;
    go(null);
    if (id) {
      const el = openerFor(id);
      opener = null;
      requestAnimationFrame(() => el?.focus());
    }
  }, [go, openId]);

  // Click handler for a row, card or bar. Clicks on inner controls and drags are ignored.
  const rowProps = useCallback(
    (id: string) => ({
      "data-todo-id": id,
      onClick: (e: MouseEvent<HTMLElement>) => {
        if (Date.now() - lastDragAt < DRAG_GRACE_MS) return;
        const target = e.target as HTMLElement;
        if (target.closest(INNER_CONTROL)) return;
        open(id, findOpener(e.currentTarget, id));
      },
    }),
    [open],
  );

  return { openId, open, close, rowProps };
}
