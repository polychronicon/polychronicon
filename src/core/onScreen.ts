// Cards may run out of the window at the sides, never at the top or bottom. Where a jump to a level ends on the screen, which cards are
// cut off there, and when Compact stands in for the view that the writer chose. docs/handover/2026-12-31-stay-on-screen.md

import { type AxisAlign, CARD_H, CARD_W, type LayoutResult, type ScaleMode } from './layout';

type Cards = LayoutResult['pos'];

/** The timeline on the screen, in screen pixels. */
export interface Screen {
  w: number;
  h: number;
  /** the zoom of the view itself, not of time */
  scale: number;
  /** the place of the line of years. In free placement it is 'middle': there the cards do not belong to the line */
  align: AxisAlign;
  /** how far a line at the top or bottom is from that edge */
  edge: number;
  /** the room beside the line that the layout keeps free of cards, in pixels of the drawing */
  axisHalf: number;
}

export interface Landing {
  x: number;
  y: number;
  /** the cards across the width shown that are out at the top or bottom, also in part */
  cut: string[];
}

/** What a jump holds on to: the card whose middle is nearest to the middle of the window, in view or not. `v`: where the view is. */
export function nearestCard(cards: Cards, v: { x: number; y: number; scale: number }, { w, h }: { w: number; h: number }): string | undefined {
  const off = (q: { x: number; y: number }) => Math.hypot((q.x + CARD_W / 2) * v.scale + v.x - w / 2, (q.y + CARD_H / 2) * v.scale + v.y - h / 2);
  return [...cards].sort(([, a], [, b]) => off(a) - off(b))[0]?.[0];
}

/** half a pixel is no cut */
const SLACK = 0.5;

/**
 * Where the view is after a jump that holds on to the card `id`, which was at the height `wasY` of the drawing with the view at
 * `viewY`. The card comes to the middle sideways and keeps its height on the screen, as far as it is then fully in view. When cards
 * would be cut off and all of them fit, the view moves up or down as little as it takes. When they don't fit, it stays.
 */
export function landing(cards: Cards, id: string, wasY: number, viewY: number, s: Screen): Landing {
  const { x: cardX, y: cardY } = cards.get(id)!;
  // a line at the top or bottom stays there, over the cards
  const band = s.edge + s.axisHalf * s.scale;
  const from = s.align === 'top' ? band : 0;
  const to = s.h - (s.align === 'bottom' ? band : 0);
  const high = CARD_H * s.scale;

  const x = s.w / 2 - (cardX + CARD_W / 2) * s.scale;
  let y = Math.max(from, Math.min(wasY * s.scale + viewY, to - high)) - cardY * s.scale;
  // the cards can go under such a line, but not away from it
  if (s.align === 'top') y = Math.min(y, s.edge);
  if (s.align === 'bottom') y = Math.max(y, s.h - s.edge);

  const across = [...cards].filter(([, q]) => (q.x + CARD_W) * s.scale + x > SLACK && q.x * s.scale + x < s.w - SLACK);
  let [top, bottom] = [Infinity, -Infinity];
  for (const [, q] of across) {
    top = Math.min(top, q.y * s.scale + y);
    bottom = Math.max(bottom, q.y * s.scale + y + high);
  }
  if (bottom - top <= to - from + SLACK) return { x, y: y + (top < from ? from - top : Math.min(0, to - bottom)), cut: [] };
  return { x, y, cut: across.filter(([, q]) => q.y * s.scale + y < from - SLACK || q.y * s.scale + y + high > to + SLACK).map(([k]) => k) };
}

/**
 * The view that a level is shown in, and where it lands. That is the one the writer chose, unless cards are cut off there and fewer in
 * Compact. `at`: where a view lands at that level.
 */
export function viewAt(chosen: ScaleMode, at: (mode: ScaleMode) => Landing): { mode: ScaleMode; landing: Landing } {
  const own = at(chosen);
  if (chosen !== 'compact' && own.cut.length) {
    const compact = at('compact');
    if (compact.cut.length < own.cut.length) return { mode: 'compact', landing: compact };
  }
  return { mode: chosen, landing: own };
}

/**
 * From which level on a view cuts off no card: the widest one that fits together with all closer ones. Null when the closest does not
 * fit. `levels` go from the closest to the widest, as `scalesOf` gives them.
 */
export function fitsFrom<T>(levels: T[], fits: (level: T) => boolean): T | null {
  const no = levels.findIndex((level) => !fits(level));
  return levels[(no < 0 ? levels.length : no) - 1] ?? null;
}
