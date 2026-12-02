/** Past this many px the page runs under the sticky band, which turns translucent over it. */
export const UNDER_PX = 4;
/** The band folds away once the page has scrolled past this many px, and the fold must still leave this much to scroll. */
export const SCROLLED_PAST_PX = 48;
/** The band opens again once the page is back within this many px of its top. */
export const AT_TOP_PX = 2;

/** The two heights that say what folding gives back to the page, in px. */
export interface BandHeights {
  /** The band as it is open. Equal to `foldedHeight` when the band is already folded or collapsed by preference. */
  openHeight: number;
  /** The band folded to its head row. */
  foldedHeight: number;
}

export interface BandFoldInput extends BandHeights {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

/**
 * Whether the page may fold the band away. Folding hands the band's height difference to the page: a scroller below
 * the band grows by it, a band inside the scroller stops being scrolled past, and either way the overflow shrinks by
 * `openHeight - foldedHeight`. If less than SCROLLED_PAST_PX is left, the browser clamps `scrollTop` back into the
 * reopen zone and the band would open again, over and over. So it folds only when the page keeps scrolling after it.
 * Decided from measured sizes alone, so it holds for the band as it sits now, sticky inside the scroller.
 */
export function canAutoFold({ scrollTop, scrollHeight, clientHeight, openHeight, foldedHeight }: BandFoldInput): boolean {
  return scrollTop > SCROLLED_PAST_PX && scrollHeight - clientHeight > openHeight - foldedHeight + SCROLLED_PAST_PX;
}
