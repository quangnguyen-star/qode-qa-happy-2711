export const TOUR_EVENT = "app:start-tour";

export type TourStatus = "done" | "skipped";

export type TourStep = { anchor: string; title: string; body: string };

export const TOUR_STEPS: TourStep[] = [
  { anchor: "add-todo", title: "Add a todo", body: "Type a title and press Add. Dates, effort, notes and tags are optional." },
  { anchor: "filters", title: "Find things fast", body: "Search by title and narrow the list by tag, priority or stage." },
  { anchor: "lists-panel", title: "Organise with lists", body: "Group todos into lists and switch between them here." },
  { anchor: "view-switcher", title: "Switch views", body: "Move between the list, board, timeline and progress views." },
  { anchor: "todo-item", title: "Open a todo", body: "Open a todo to see its details, subtasks and activity." },
];

const storageKey = (userId: string) => `tour:v1:${userId}`;

export function getTourStatus(userId: string): TourStatus | null {
  try {
    const v = window.localStorage.getItem(storageKey(userId));
    return v === "done" || v === "skipped" ? v : null;
  } catch {
    return null;
  }
}

export function setTourStatus(userId: string, status: TourStatus): void {
  try {
    window.localStorage.setItem(storageKey(userId), status);
  } catch {
    // Storage unavailable: the tour may show again, which is harmless.
  }
}

export function findAnchor(anchor: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${anchor}"]`);
}

// Steps whose anchor is present in the page right now, in document order (top to bottom).
export function availableSteps(): TourStep[] {
  return TOUR_STEPS.flatMap((step) => {
    const el = findAnchor(step.anchor);
    return el ? [{ step, el }] : [];
  })
    .sort((a, b) => {
      if (a.el === b.el) return 0;
      return a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    })
    .map((x) => x.step);
}
