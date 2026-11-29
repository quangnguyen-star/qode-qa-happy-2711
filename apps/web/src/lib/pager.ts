export const PAGE_SIZES = [10, 20, 50] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 10;

export type PageMark = number | "gap";

export interface PageWindow {
  /** The page shown, clamped into 1..pageCount. */
  page: number;
  pageCount: number;
  /** First and last item shown, 1-based; both 0 when there is nothing to show. */
  from: number;
  to: number;
  /** Slice bounds into the list: [start, end). */
  start: number;
  end: number;
}

/** Client-side paging over a loaded list. A page past the end (the list shrank) falls back to the last one. */
export function pageWindow(total: number, size: number, page: number): PageWindow {
  const pageCount = Math.max(1, Math.ceil(total / size));
  const shown = Math.min(Math.max(1, page), pageCount);
  const start = (shown - 1) * size;
  const end = Math.min(total, start + size);
  return { page: shown, pageCount, from: total === 0 ? 0 : start + 1, to: end, start, end };
}

/** The first, the last and the neighbours of the current page; every skipped run is one "gap". */
export function pageMarks(page: number, pageCount: number): PageMark[] {
  const marks: PageMark[] = [];
  for (let n = 1; n <= pageCount; n++) {
    if (n === 1 || n === pageCount || Math.abs(n - page) <= 1) marks.push(n);
    else if (marks[marks.length - 1] !== "gap") marks.push("gap");
  }
  return marks;
}

/** "{a}–{b} of {n}", with ", {k} done hidden" appended while done todos are held back. */
export function rangeLabel(pages: Pick<PageWindow, "from" | "to">, total: number, doneHidden: number): string {
  const range = `${pages.from}–${pages.to} of ${total}`;
  return doneHidden > 0 ? `${range}, ${doneHidden} done hidden` : range;
}

export function isPageSize(n: number): n is PageSize {
  return (PAGE_SIZES as readonly number[]).includes(n);
}
