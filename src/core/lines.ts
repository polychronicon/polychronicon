// How the line between two cards runs: docs/handover/2026-12-29-lines.md
//
// Cards beside each other: from the side of the first to the side of the second that faces it. Cards above each other: from the
// bottom or top of the first to the top or bottom of the second, and round beside them when a card is in the way. Cards in one row
// with no room between them: below both of them.
import { CARD_H, CARD_W } from './layout';

/** The top left corner of a card. */
export interface Spot {
  x: number;
  y: number;
}
type Point = [number, number];
type Curve = [Point, Point, Point, Point];

export interface Line {
  d: string;
  /** where the point of the line is */
  mx: number;
  my: number;
  /** the four points of the curve: the start, two that pull it, and the end, where the arrow is */
  curve: Curve;
}

/** Cards in one row that are closer than this have no room for a line between them. */
const APART = 32;
/** Rows closer than this, as while a card is dragged, count as one. */
const NEAR = 16;
/** A line leaves the top or bottom of a card at least this far from its corners. */
const INSET = 24;
/** The length of the arrow head (the marker in `Timeline.tsx`). */
const ARROW = 12;
/** How far a line goes round beside cards: the first of these that is clear. */
const ROUND = [20, 44, 72];
/** How far a line goes round below two cards in one row. */
const UNDER = 18;

const oneRow = (s: Spot, t: Spot) => Math.abs(t.y - s.y) < CARD_H + NEAR;

/**
 * Does the line between these cards need more bends than normal? Normal is one S from side to side, which takes cards that stand
 * beside each other. Zooming in the time moves cards of different dates apart, but never two of the same date.
 */
export function needsMoreBends(s: Spot, t: Spot): boolean {
  const gap = Math.max(t.x - s.x - CARD_W, s.x - t.x - CARD_W);
  return gap < (oneRow(s, t) ? APART : 0);
}

function at([a, b, c, d]: Curve, t: number): Point {
  const u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [w[0] * a[0] + w[1] * b[0] + w[2] * c[0] + w[3] * d[0], w[0] * a[1] + w[1] * b[1] + w[2] * c[1] + w[3] * d[1]];
}

function cubic(curve: Curve, point = 0.5): Line {
  const [a, b, c, d] = curve;
  const [mx, my] = at(curve, point);
  return { d: `M ${a[0]} ${a[1]} C ${b[0]} ${b[1]}, ${c[0]} ${c[1]}, ${d[0]} ${d[1]}`, mx, my, curve };
}

/** A level S from one place to another, to the right (`way` 1) or to the left (-1). */
function level(sx: number, sy: number, tx: number, ty: number, way: 1 | -1): Line {
  const dx = way * Math.max(50, Math.abs(tx - sx) / 2);
  return cubic([[sx, sy], [sx + dx, sy], [tx - dx, ty], [tx, ty]]);
}

/** From the right side of a card to a place: the pointer, while a connection is being made. */
export function lineTo(from: Spot, tx: number, ty: number): Line {
  return level(from.x + CARD_W, from.y + CARD_H / 2, tx, ty, 1);
}

/** Does the line stay off these cards, with `margin` to spare? */
function clear(curve: Curve, cards: Spot[], margin: number): boolean {
  const xs = curve.map((p) => p[0]);
  const ys = curve.map((p) => p[1]);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const near = cards.filter((c) => c.x - margin < right && c.x + CARD_W + margin > left && c.y - margin < bottom && c.y + CARD_H + margin > top);
  if (!near.length) return true;
  const steps = Math.ceil((right - left + bottom - top) / 12);
  for (let i = 0; i <= steps; i++) {
    const [x, y] = at(curve, i / steps);
    if (near.some((c) => x > c.x - margin && x < c.x + CARD_W + margin && y > c.y - margin && y < c.y + CARD_H + margin)) return false;
  }
  return true;
}

/** From the bottom of the upper card to the top of the lower one, or the other way up. */
function between(s: Spot, t: Spot, slot: number): Line {
  const down = t.y > s.y;
  const sy = down ? s.y + CARD_H : s.y;
  const ty = down ? t.y : t.y + CARD_H;
  // straight where the cards share enough of their width: in the middle of what they share
  const middle = (s.x + t.x + CARD_W) / 2;
  const on = (c: Spot) => Math.min(Math.max(middle, c.x + INSET), c.x + CARD_W - INSET) + slot * 24;
  const curve: Curve = [[on(s), sy], [on(s), (sy + ty) / 2], [on(t), (sy + ty) / 2], [on(t), ty]];
  // the point is half way to the arrow head, so that both are seen between cards in neighbouring rows
  const part = 0.5 - ARROW / 2 / Math.abs(ty - sy);
  let [from, to] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const t2 = (from + to) / 2;
    if (1.5 * t2 * (1 - t2) + t2 * t2 * t2 < part) from = t2;
    else to = t2;
  }
  return cubic(curve, from);
}

/** From the side of one card round to the same side of the other: right (`way` 1) or left (-1). */
function beside(s: Spot, t: Spot, way: 1 | -1, out: number, slot: number): Line {
  const side = (c: Spot) => (way > 0 ? c.x + CARD_W : c.x);
  const far = way > 0 ? Math.max(side(s), side(t)) : Math.min(side(s), side(t));
  // a curve comes three quarters of the way to the points that pull it
  const pull = far + (way * (out + slot * 14) * 4) / 3;
  const sy = s.y + CARD_H / 2 + slot * 14;
  const ty = t.y + CARD_H / 2 + slot * 14;
  return cubic([[side(s), sy], [pull, sy], [pull, ty], [side(t), ty]]);
}

/** From the bottom of one card to the bottom of the other (`way` 1), or over the top (-1). */
function under(s: Spot, t: Spot, way: 1 | -1, slot: number): Line {
  const side = (c: Spot) => (way > 0 ? c.y + CARD_H : c.y);
  const far = way > 0 ? Math.max(side(s), side(t)) : Math.min(side(s), side(t));
  const pull = far + (way * (UNDER + slot * 6) * 4) / 3;
  const sx = s.x + CARD_W / 2 + slot * 24;
  const tx = t.x + CARD_W / 2 + slot * 24;
  return cubic([[sx, side(s)], [sx, pull], [tx, pull], [tx, side(t)]]);
}

/**
 * The line from the card at `s` to the card at `t`. `others` are the cards that a line round close cards stays off. Of several
 * lines between the same two cards, `slot` says which one this is, counted from the middle: -0.5 and 0.5 for two.
 */
export function lineBetween(s: Spot, t: Spot, others: Spot[] = [], slot = 0): Line {
  if (!needsMoreBends(s, t)) {
    const way = t.x > s.x ? 1 : -1;
    const lift = CARD_H / 2 + slot * 14;
    return level(way > 0 ? s.x + CARD_W : s.x, s.y + lift, way > 0 ? t.x : t.x + CARD_W, t.y + lift, way);
  }
  // the first way that passes behind no card; when there is none, the first way
  const first = (ways: (() => Line)[]) => {
    for (const way of ways) {
      const line = way();
      if (clear(line.curve, others, 4) && clear(line.curve, [s, t], -1)) return line;
    }
    return ways[0]();
  };
  if (oneRow(s, t)) return first([() => under(s, t, 1, slot), () => under(s, t, -1, slot)]);
  // round the side from which the arrow points towards where the second card stands
  const way = t.x >= s.x ? -1 : 1;
  const round = ROUND.flatMap((out) => [() => beside(s, t, way, out, slot), () => beside(s, t, way === 1 ? -1 : 1, out, slot)]);
  return first([() => between(s, t, slot), ...round]);
}
