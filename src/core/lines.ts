// How the line between two cards runs: docs/handover/2026-12-29-lines.md
//
// Cards beside each other: from the side of the first to the side of the second that faces it. Cards above each other: from the
// bottom or top of the first to the top or bottom of the second, and round beside them when a card is in the way. Cards in one row
// with no room between them: below both of them. Cards in one row with another card between them: round that card, in the room between
// two rows (`aroundCards`, docs/handover/2026-12-31-line-round-a-card.md).
import { CARD_H, CARD_W } from './layout';

/** The top left corner of a card. */
export interface Spot {
  x: number;
  y: number;
}
type Point = [number, number];
export type Curve = [Point, Point, Point, Point];

export interface Line {
  d: string;
  /** where the point of the line is */
  mx: number;
  my: number;
  /** the four points of the curve: the start, two that pull it, and the end, where the arrow is */
  curve: Curve;
  /** how far along the curve the point is, from 0 to 1 */
  part: number;
  /** a line round the cards of a row: the bends before and after `curve`, which is then only the level stretch with the point on it */
  ends?: [Curve, Curve];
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
/** How far from a row a line runs that goes round its cards. Between two rows there is 28: these two stay off both, and apart. */
const TRACKS = [14, 21];
/** The bends at the ends of such a line are this wide. */
const BEND = 10;
/** A level stretch stays at least this far from cards. */
const OFF = 3;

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
  const [mx, my] = at(curve, point);
  return { d: pathOf(curve), mx, my, curve, part: point };
}

const pathOf = ([a, b, c, d]: Curve) => `M ${a[0]} ${a[1]} C ${b[0]} ${b[1]}, ${c[0]} ${c[1]}, ${d[0]} ${d[1]}`;

/** The two curves that a curve is made of, before and after half way. */
function halves([a, b, c, d]: Curve): [Curve, Curve] {
  const mid = (p: Point, q: Point): Point => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const [ab, bc, cd] = [mid(a, b), mid(b, c), mid(c, d)];
  const [abc, bcd] = [mid(ab, bc), mid(bc, cd)];
  const half = mid(abc, bcd);
  return [[a, ab, abc, half], [half, bcd, cd, d]];
}

/**
 * The `d` of a path for the part of a curve that lies between `from` and `to` sideways, with its shape as it is; '' when nothing of it
 * lies there. A curve that lies there as a whole gives the `d` of its line. The browser can draw no line that runs very far, and one
 * such line can take all others with it: `Timeline.tsx` draws each line as far as this from where it begins to count.
 */
export function pathBetween(curve: Curve, from: number, to: number, ends?: Line['ends']): string {
  let d = '';
  let end: Point | undefined;
  const add = (part: Curve) => {
    const xs = part.map((p) => p[0]);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    if (right < from || left > to) return;
    if (left >= from && right <= to) {
      const whole = pathOf(part);
      d += !d ? whole : end![0] === part[0][0] && end![1] === part[0][1] ? whole.slice(whole.indexOf(' C')) : ` ${whole}`;
      end = part[3];
      return;
    }
    // What is left over at an end of the stretch is narrower than a pixel, however long the line is: nothing of it can be seen.
    if (right - left < 1) return;
    for (const half of halves(part)) add(half);
  };
  for (const part of ends ? [ends[0], curve, ends[1]] : [curve]) add(part);
  return d;
}

/** A straight line, as a curve. */
export function straight([ax, ay]: Point, [bx, by]: Point): Curve {
  return [[ax, ay], [(2 * ax + bx) / 3, (2 * ay + by) / 3], [(ax + 2 * bx) / 3, (ay + 2 * by) / 3], [bx, by]];
}

/** A point nearer to a card than this lies on it: the point is 12 to 21 wide, and may touch a card. */
const COVER = 7;
/** A point that has to move gets this much room, when it is to be had this close by (`FURTHER`). */
const ROOM = 12;
const FURTHER = 24;
/** Points that have to move keep this far from other points. */
const POINTS = 18;
/** The steps of the search along a line. */
const STEP = 3;
/** Cells that are wider and higher than a card with its room, so that a card is in four of them at most. */
const CELL_W = CARD_W + 56;
const CELL_H = CARD_H + 56;

/** Which of these cards are near a place, without going through all of them. */
function grid<T extends Spot>(items: T[], reach: number, w: number, h: number) {
  const cells = new Map<string, T[]>();
  const add = (item: T) => {
    for (let i = Math.floor((item.x - reach) / CELL_W); i <= Math.floor((item.x + w + reach) / CELL_W); i++)
      for (let j = Math.floor((item.y - reach) / CELL_H); j <= Math.floor((item.y + h + reach) / CELL_H); j++) {
        const cell = cells.get(`${i} ${j}`);
        if (cell) cell.push(item);
        else cells.set(`${i} ${j}`, [item]);
      }
  };
  items.forEach(add);
  return { add, near: (x: number, y: number): T[] => cells.get(`${Math.floor(x / CELL_W)} ${Math.floor(y / CELL_H)}`) ?? [] };
}

/** How fast a curve moves at `t`. */
function speed([a, b, c, d]: Curve, t: number): number {
  const u = 1 - t;
  const along = (k: 0 | 1) => 3 * (u * u * (b[k] - a[k]) + 2 * u * t * (c[k] - b[k]) + t * t * (d[k] - c[k]));
  return Math.hypot(along(0), along(1));
}

/**
 * A point that lies on a card moves along its own line to the nearest spot that no card covers, and off the arrow head. The line
 * stays as it is, and so does a point that is free. When no spot is free, the point stays where it was. Points that move also keep
 * off the other points, where the line has room for that. The window plays no part, so the points stay put while it moves.
 */
export function freePoints<T extends Line>(lines: T[], cards: Spot[]): T[] {
  const byCard = grid(cards, ROOM, CARD_W, CARD_H);
  const free = (x: number, y: number, room: number) =>
    !byCard.near(x, y).some((c) => Math.hypot(Math.max(c.x - x, 0, x - c.x - CARD_W), Math.max(c.y - y, 0, y - c.y - CARD_H)) < room);
  const taken = grid<Spot>([], POINTS, 0, 0);
  const alone = (x: number, y: number) => !taken.near(x, y).some((p) => Math.hypot(p.x - x, p.y - y) < POINTS);

  // the points that stay come first: those that move keep off them
  const stays = lines.map((l) => !l.ends && free(l.mx, l.my, COVER));
  lines.forEach((l, i) => stays[i] && taken.add({ x: l.mx, y: l.my }));
  // lines round the same cards run close together, so their points stay only where no other point is
  lines.forEach((l, i) => {
    if (!l.ends || !free(l.mx, l.my, COVER) || !alone(l.mx, l.my)) return;
    stays[i] = true;
    taken.add({ x: l.mx, y: l.my });
  });
  return lines.map((line, i) => {
    if (stays[i]) return line;
    const end = line.curve[3];
    let [back, on] = [line.part, line.part];
    let found: Point | undefined; // the nearest free spot that no other point has
    let crowded: Point | undefined; // the nearest free spot
    let until = Infinity;
    for (let far = STEP; far <= until && (back > 0 || on < 1); far += STEP) {
      back -= Math.min(0.05, STEP / (speed(line.curve, Math.max(0, back)) || 1));
      on += Math.min(0.05, STEP / (speed(line.curve, Math.min(1, on)) || 1));
      for (const t of [back, on]) {
        if (t < 0 || t > 1) continue;
        const [x, y] = at(line.curve, t);
        if (!free(x, y, COVER) || Math.hypot(end[0] - x, end[1] - y) < ARROW + COVER) continue;
        crowded ??= [x, y];
        if (!alone(x, y)) continue;
        if (!found) until = far + FURTHER;
        found ??= [x, y];
        if (free(x, y, ROOM)) {
          found = [x, y];
          until = 0;
          break;
        }
      }
    }
    const spot = found ?? crowded;
    if (!spot) return line;
    taken.add({ x: spot[0], y: spot[1] });
    return { ...line, mx: spot[0], my: spot[1] };
  });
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

/** Does a level S pass behind this card? */
function passesBehind(curve: Curve, c: Spot): boolean {
  const [first, last] = curve[0][0] < curve[3][0] ? [0, 1] : [1, 0];
  const [left, right] = [Math.max(c.x, at(curve, first)[0]), Math.min(c.x + CARD_W, at(curve, last)[0])];
  if (left >= right) return false;
  // as in a row of cards at one height: whatever the line does between its ends, it is behind the card
  if (Math.min(curve[0][1], curve[3][1]) > c.y + 1 && Math.max(curve[0][1], curve[3][1]) < c.y + CARD_H - 1) return true;
  const height = (x: number) => {
    let [from, to] = [first, last];
    for (let i = 0; i < 30; i++) {
      const t = (from + to) / 2;
      if (at(curve, t)[0] < x) from = t;
      else to = t;
    }
    return at(curve, from)[1];
  };
  const [y1, y2] = [height(left), height(right)];
  return Math.min(y1, y2) < c.y + CARD_H && Math.max(y1, y2) > c.y;
}

/** Of the cards that reach into a box, the first one given for which `test` holds. */
export type Near = (x0: number, x1: number, y0: number, y1: number, test?: (c: Spot) => boolean) => Spot | undefined;

/** With many cards it is far too slow to ask each line about each card: this looks only at those that begin near the box. */
function nearby(cards: Spot[]): Near {
  const sorted = cards.map((c, i) => ({ c, i })).sort((a, b) => a.c.x - b.c.x);
  return (x0, x1, y0, y1, test) => {
    let [from, to] = [0, sorted.length];
    while (from < to) {
      const half = (from + to) >> 1;
      if (sorted[half].c.x + CARD_W <= x0) from = half + 1;
      else to = half;
    }
    let found: (typeof sorted)[number] | undefined;
    for (; from < sorted.length && sorted[from].c.x < x1; from++) {
      const { c, i } = sorted[from];
      if (c.y < y1 && c.y + CARD_H > y0 && (!found || i < found.i) && (!test || test(c))) found = sorted[from];
    }
    return found?.c;
  };
}

/**
 * A line between two cards of one row that passes behind a card between them can't be told from the lines between neighbours: it goes
 * round that card instead, below the row or above it. The side away from the line of years comes first, unless the other is shorter.
 * Lines that would lie on each other take different tracks while there are any, the short ones nearest to the cards. All other lines
 * stay as they were. `cards` are all cards that show, with `s` and `t` among them. `near` is there for the tests.
 */
export function aroundCards<T extends Line>(lines: { line: T; s: Spot; t: Spot }[], cards: Spot[], near = nearby(cards)): T[] {
  const out = lines.map((l) => l.line);
  const round = lines
    .map((l, i) => ({ ...l, i }))
    .filter(({ line, s, t }) => {
      if (!oneRow(s, t) || needsMoreBends(s, t)) return false;
      const [[ax, ay], , , [bx, by]] = line.curve;
      // a pixel to spare for what is lost in rounding
      return near(Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by) - 1, Math.max(ay, by) + 1, (c) => c !== s && c !== t && passesBehind(line.curve, c)) !== undefined;
    })
    .sort((a, b) => Math.abs(a.t.x - a.s.x) - Math.abs(b.t.x - b.s.x));
  const taken: { x0: number; x1: number; y: number }[] = [];
  for (const { line, s, t, i } of round) {
    const way = t.x > s.x ? 1 : -1;
    // a line leaves a card on one side of its middle and comes in on the other, so that an arrow lies on no line that goes on
    const from = s.x + CARD_W / 2 + way * INSET;
    const to = t.x + CARD_W / 2 - way * INSET;
    const [x0, x1] = [Math.min(from, to), Math.max(from, to)];
    const ways = (s.y >= 0 ? [1, -1] : [-1, 1])
      .flatMap((down) =>
        TRACKS.map((track) => {
          const edge = (c: Spot) => (down > 0 ? c.y + CARD_H : c.y);
          const start = down > 0 ? Math.max(edge(s), edge(t)) : Math.min(edge(s), edge(t));
          let y = start + down * track;
          // cards placed by hand can stand there too: then past them
          for (let hit; (hit = near(x0 - OFF, x1 + OFF, y - OFF, y + OFF)); ) y = edge(hit) + down * track;
          return { y, sy: edge(s), ty: edge(t), further: Math.abs(y - start) - track };
        }),
      )
      .sort((a, b) => a.further - b.further);
    const { y, sy, ty } = ways.find((w) => !taken.some((o) => Math.abs(o.y - w.y) < TRACKS[1] - TRACKS[0] && o.x0 < x1 && o.x1 > x0)) ?? ways[0];
    taken.push({ x0, x1, y });
    const [a, b]: Point[] = [[from + way * BEND, y], [to - way * BEND, y]];
    const ends: [Curve, Curve] = [
      [[from, sy], [from, (sy + 2 * y) / 3], [from + (way * BEND) / 3, y], a],
      [b, [to - (way * BEND) / 3, y], [to, (ty + 2 * y) / 3], [to, ty]],
    ];
    const curve = straight(a, b);
    out[i] = { ...line, ...cubic(curve), ends, d: pathBetween(curve, -Infinity, Infinity, ends) };
  }
  return out;
}
