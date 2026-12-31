// How far the compact scale zooms out: to where the cards stand as close as they can, and at least to the widest level that a jump goes to.
// Further out nothing changes that could be seen. docs/designs/compact-side-by-side.md
import { CARD_W, type LayoutResult } from './layout';

export interface ZoomInput {
  /** the layout at so many pixels per day */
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

/** Do the cards stand as close as they can at `px`? The last bit of the way, which hardly shows, takes many steps, and is left out. */
function closest(input: ZoomInput): (px: number) => boolean {
  const floor = widthAt(input, input.min) * 1.02;
  return (px) => widthAt(input, px) <= floor;
}

/**
 * The zoom after a step from `now` in the compact scale; `zoom` is the step. `widest`: the zoom of the widest level that a jump goes to.
 * Out, it stops there, or later when the cards still come closer. From there or beyond it nothing happens. In, from beyond the limit, it
 * counts from the limit.
 */
export function zoomStep(input: ZoomInput, widest: number, now: number, zoom: (px: number) => number): number {
  const want = zoom(now);
  if (Math.min(want, now) >= widest) return want;
  const close = closest(input);
  // at the limit or beyond it: known without looking for it, which would take many layouts for each step of a trackpad
  if (!close(now)) return want >= now || !close(want) ? want : Math.min(widest, last(want, now, close));
  if (want <= now) return now > widest ? Math.max(want, widest) : now;
  return zoom(Math.min(widest, close(input.max) ? input.max : last(now, input.max, close)));
}

/**
 * The zoom for "Fit" in the compact scale: `now`, or as far out as it takes for all cards to be within `width` (in the timeline's own
 * units), but not further than they come closer.
 */
export function zoomToShow(input: ZoomInput, now: number, width: number): number {
  const wide = (px: number) => widthAt(input, px);
  const close = closest(input);
  if (wide(now) <= width || close(now)) return now;
  const limit = last(input.min, now, close);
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
  const limit = last(input.min, input.max, at);
  return widthAt(input, limit) > width ? limit : last(limit, input.max, (px) => widthAt(input, px) <= width);
}
