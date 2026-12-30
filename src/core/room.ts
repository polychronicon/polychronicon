// "Room for the lines": the smallest zoom at which the lines between connected cards need no extra bends.
// docs/handover/2026-12-30-room-for-lines.md
import { CARD_W, type LayoutResult } from './layout';
import { needsMoreBends } from './lines';

/** The browser can't place anything beyond about 33 million pixels. */
export const FARTHEST = 33_000_000;

export interface RoomInput {
  /** the two ends of every line on the timeline */
  lines: [string, string][];
  dayOf: (id: string) => number | null;
  /** the layout at so many pixels per day */
  layoutAt: (px: number) => LayoutResult;
  /** the zoom of the view itself: a card is this much further out on the screen */
  scale: number;
  /** the widest zoom there is */
  max: number;
}

/** How many lines keep their bends, by why no zoom helps them. */
export interface Left {
  sameDate: number;
  noDate: number;
  /** the zoom would have to put cards farther out than the browser can */
  tooFar: number;
  /** where the cards were put by hand */
  place: number;
}

/** The lines that need more bends, without those between two cards at one date: no zoom moves those apart. */
function crowded({ lines, dayOf }: RoomInput, { pos }: LayoutResult): { bent: [string, string][]; sameDate: number } {
  let sameDate = 0;
  const bent = lines.filter(([a, b]) => {
    const s = pos.get(a);
    const t = pos.get(b);
    if (!s || !t || !needsMoreBends(s, t)) return false;
    const day = dayOf(a);
    if (day === null || day !== dayOf(b) || s.wrong?.kind === 'date' || t.wrong?.kind === 'date') return true;
    sameDate++;
    return false;
  });
  return { bent, sameDate };
}

/** The widest zoom, up to `max`, at which the browser can still place every card. */
function top({ layoutAt, scale, max }: RoomInput, from: number): number {
  const fits = (px: number) => [...layoutAt(px).pos.values()].every((q) => (Math.abs(q.x) + CARD_W) * Math.max(1, scale) < FARTHEST);
  if (fits(max)) return max;
  let [lo, hi] = [from, max];
  while (hi / lo > 1.001) {
    const mid = Math.sqrt(lo * hi);
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** How many lines keep their bends at the widest zoom: to see whether one scale frees more than another. */
export function fewestBends(input: RoomInput, from: number): number {
  const { bent, sameDate } = crowded(input, input.layoutAt(top(input, from)));
  return bent.length + sameDate;
}

/**
 * The smallest zoom from `from` on that frees the most lines. It never zooms out. Rows change with the zoom, so more zoom is not always
 * better: the zoom is doubled step by step, and then narrowed down below the first step that does best.
 */
export function findRoom(input: RoomInput, from: number): { px: number; left: Left } {
  const most = Math.max(from, top(input, from));
  const count = (px: number) => crowded(input, input.layoutAt(px)).bent.length;
  let [px, best, below] = [from, count(from), from];
  for (let last = from; best > 0 && last < most; ) {
    const next = Math.min(most, last * 2);
    const n = count(next);
    if (n < best) [px, best, below] = [next, n, last];
    last = next;
  }
  while (px / below > 1.001) {
    const mid = Math.sqrt(px * below);
    if (count(mid) <= best) px = mid;
    else below = mid;
  }
  const { bent, sameDate } = crowded(input, input.layoutAt(px));
  const left: Left = { sameDate, noDate: 0, tooFar: 0, place: 0 };
  for (const [a, b] of bent) {
    if (input.dayOf(a) === null || input.dayOf(b) === null) left.noDate++;
    else if (most < input.max) left.tooFar++;
    else left.place++;
  }
  return { px, left };
}

/** One line for the writer about what is left; null when nothing is. */
export function leftText(left: Left): string | null {
  const why = [
    [left.sameDate, 'between cards of the same date'],
    [left.noDate, 'to a card without a date'],
    [left.tooFar, 'too far apart to zoom further'],
    [left.place, 'because of where the cards were put'],
  ] as const;
  const some = why.filter(([n]) => n);
  if (!some.length) return null;
  const all = some.reduce((sum, [n]) => sum + n, 0);
  const head = all === 1 ? '1 line still bends' : `${all} lines still bend`;
  return some.length === 1 ? `${head}: ${some[0][1]}.` : `${head}: ${some.map(([n, what]) => `${n} ${what}`).join(', ')}.`;
}
