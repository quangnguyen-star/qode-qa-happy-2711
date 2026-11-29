import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { isPageSize, PAGE_SIZES, pageMarks, rangeLabel, type PageSize, type PageWindow } from "@/lib/pager";

/** The List page's pager: the range shown, previous / next with numbered pages, and the page size. */
export function TodoPager({
  pages,
  total,
  doneHidden,
  size,
  onPage,
  onSize,
}: {
  pages: PageWindow;
  total: number;
  /** Done todos held back by Hide done; named in the range text while there are any. */
  doneHidden: number;
  size: PageSize;
  onPage: (page: number) => void;
  onSize: (size: PageSize) => void;
}) {
  const { page, pageCount } = pages;
  return (
    <nav className="lh-pager" aria-label="Todo pages">
      <span className="lh-small">{rangeLabel(pages, total, doneHidden)}</span>
      <div className="lh-pager-r">
        {pageCount > 1 && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous page"
              title="Previous page"
              disabled={page <= 1}
              onClick={() => onPage(page - 1)}
            >
              <Icon name="chevron_left" size={16} />
            </Button>
            {pageMarks(page, pageCount).map((mark, i) =>
              mark === "gap" ? (
                <span key={`gap-${i}`} className="lh-pgap">
                  {"…"}
                </span>
              ) : (
                <button
                  key={mark}
                  type="button"
                  className={`lh-pnum${mark === page ? " on" : ""}`}
                  aria-current={mark === page ? "page" : undefined}
                  onClick={() => onPage(mark)}
                >
                  {mark}
                </button>
              ),
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next page"
              title="Next page"
              disabled={page >= pageCount}
              onClick={() => onPage(page + 1)}
            >
              <Icon name="chevron_right" size={16} />
            </Button>
          </>
        )}
        <select
          className="inp sm"
          aria-label="Todos per page"
          value={String(size)}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (isPageSize(next)) onSize(next);
          }}
        >
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n} / page
            </option>
          ))}
        </select>
      </div>
    </nav>
  );
}
