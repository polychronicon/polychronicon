// How far the compact scale zooms out: to where every stretch between two dates is as narrow as the cards allow. Further out only the
// axis outside the dates changes. docs/handover/2026-12-30-zoom-limit.md
import { CARD_W, type LayoutResult } from './layout';

export interface ZoomInput {
  /** the layout at so many pixels per day, in the compact scale */
  layoutAt: (px: number) => LayoutResult;
  /** the widest zoom out and in that there are */
  min: number;
  max: number;
}

/** Is nothing between the dates wider at `px` than at the zoom furthest out? */
function narrowest({ layoutAt, min }: ZoomInput): (px: number) => boolean {
  const floor = layoutAt(min).scale.segments;
  return (px) => layoutAt(px).scale.segments.every((s, i) => Math.abs(s.x1 - floor[i].x1) < 0.5);
}

/** The largest zoom in [lo, hi] that `ok` takes. It takes `lo` and not `hi`. */
function last(lo: number, hi: number, ok: (px: number) => boolean): number {
  while (hi / lo > 1.001) {
    const mid = Math.sqrt(lo * hi);
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** from the left edge of the first card to the right edge of the last */
function widthAt({ layoutAt }: ZoomInput, px: number): number {
  const xs = [...layoutAt(px).pos.values()].map((q) => q.x);
  return xs.length ? Math.max(...xs) + CARD_W - Math.min(...xs) : 0;
}

/** The limit, one and the same number for the wheel and for "Fit". */
const limitOf = ({ min, max }: ZoomInput, at: (px: number) => boolean) => last(min, max, at);

/**
 * The zoom after a step from `now`; `zoom` is the step. Out, it stops at the limit, and from there or beyond it nothing happens. In,
 * from beyond the limit, it counts from the limit. Where no zoom changes anything between the dates, as with one date, there is no limit.
 */
export function zoomStep(input: ZoomInput, now: number, zoom: (px: number) => number): number {
  const want = zoom(now);
  const at = narrowest(input);
  if (!at(want) || at(input.max)) return want;
  // at the limit or beyond it: known without looking for it, which would take many layouts for each step of a trackpad
  if (want <= now && at(now)) return now;
  const limit = limitOf(input, at);
  return want > now ? zoom(limit) : Math.max(want, limit); // `now` is further in than the limit here
}

/**
 * The zoom for "Fit": `now`, or as far out as it takes for all cards to be within `width` (in the timeline's own units), but not
 * beyond the limit.
 */
export function zoomToShow(input: ZoomInput, now: number, width: number): number {
  const wide = (px: number) => widthAt(input, px);
  const at = narrowest(input);
  if (wide(now) <= width || at(now)) return now;
  const limit = limitOf(input, at);
  return wide(limit) > width ? limit : last(limit, now, (px) => wide(px) <= width);
}

/**
 * The zoom for "Fit" with room for the lines, further in or out: as far in as the cards are still within `width`. When they are wider
 * also where they stand as close as they can, it is the zoom from which that is so: further out only the marks change. Null: no zoom
 * changes anything between the dates, as with one date.
 */
export function zoomToWidth(input: ZoomInput, width: number): number | null {
  const at = narrowest(input);
  if (at(input.max)) return null;
  const limit = limitOf(input, at);
  return widthAt(input, limit) > width ? limit : last(limit, input.max, (px) => widthAt(input, px) <= width);
}
