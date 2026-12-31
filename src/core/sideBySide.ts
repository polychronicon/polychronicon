// Compact: cards that have no room at their dates stand side by side: docs/designs/compact-side-by-side.md
//
// What is worked out here is only drawn, and never saved. `own` of a card is its place on the line, and `x` is where it is shown.
import type { Graph } from './graph';
import { type AxisAlign, AXIS_HALF, CARD_H, CARD_W, clampLane, H_GAP, type LayoutResult, laneToY, MIN_DATED_GAP_PX, MIN_ORDER_GAP, type NodePos, placeAt, ROW_H, STEP_PX, yToLane } from './layout';
import type { ManualPos } from './model';

/** Does the layout show cards beside their own places? */
export const isSideBySide = (l: LayoutResult) => l.scale.mode === 'compact' && !l.free;

/** Between the line of years and the first row in the compact scale: with less, the lines to the dates would lie almost flat. */
export const ROOM_FOR_LINES = 72;
/** This close to its date, in screen px, a dragged card catches on it. */
export const CATCH = 24;
/** From here on the line from a card to its date is drawn in full, in screen px. It fades towards `CATCH`. */
const FAR = 120;

/** How many rows of cards fit in `height`, which is without the line of years and what is beside it. At least one. */
export const rowsIn = (height: number) => Math.max(1, Math.floor((height + ROW_H - CARD_H) / ROW_H));

/** the number of rows above and below the line, up to the outermost card */
const extent = (lanes: number[]) => ({ above: Math.max(0, ...lanes.map((n) => -n)), below: Math.max(0, ...lanes.map((n) => n + 1)) });

/** Cards at least as far apart as they are wide, in the order they have, with the smallest sum of the squared distances to where they want to be. */
function spread(want: number[]): number[] {
  // Cards that are too close form a group, which stands around the middle of their places.
  const groups: { sum: number; n: number }[] = [];
  const mean = (g: { sum: number; n: number }) => g.sum / g.n;
  want.forEach((w, i) => {
    let g = { sum: w - i * MIN_DATED_GAP_PX, n: 1 };
    while (groups.length && mean(groups[groups.length - 1]) > mean(g)) {
      const before = groups.pop()!;
      g = { sum: before.sum + g.sum, n: before.n + g.n };
    }
    groups.push(g);
  });
  return groups.flatMap((g) => Array<number>(g.n).fill(mean(g))).map((x, i) => x + i * MIN_DATED_GAP_PX);
}

/**
 * The layout with its cards side by side where they have no room at their places, as it is shown. `fits`: how many rows there is height for.
 * When there are more, the outermost row of the side with more of them is shown with the next one, until they fit.
 */
export function sideBySide(l: LayoutResult, graph: Graph, axisHalf = AXIS_HALF, fits?: number): LayoutResult {
  const order = l.order!;
  const { above, below } = extent([...l.pos.values()].map((q) => q.lane));
  let [up, down] = [above, below];
  // one row on each side of the line stays
  if (fits !== undefined) while (up + down > fits && Math.max(up, down) > 1) up > down ? up-- : down--;
  const lane = (id: string) => Math.max(-up, Math.min(down - 1, l.pos.get(id)!.lane));

  const rows = new Map<number, string[]>();
  for (const id of order) {
    if (!rows.has(lane(id))) rows.set(lane(id), []);
    rows.get(lane(id))!.push(id);
  }
  // what has to be left of a card, and by how much: the one before it in its row, and those that it follows
  const before = new Map<string, [string, number][]>(order.map((id) => [id, []]));
  const right = new Map<string, number>();
  for (const row of rows.values())
    spread(row.map((id) => l.pos.get(id)!.own)).forEach((x, i) => {
      right.set(row[i], x);
      if (i) before.get(row[i])!.push([row[i - 1], MIN_DATED_GAP_PX]);
    });
  const nth = new Map(order.map((id, i) => [id, i]));
  for (const id of order) for (const p of graph.preds.get(id)!) if (nth.get(p)! < nth.get(id)!) before.get(id)!.push([p, MIN_ORDER_GAP]);

  // Across rows: once only to the right, once only to the left. Both keep all distances, and so does the middle of the two.
  const left = new Map(right);
  for (const id of order) right.set(id, Math.max(right.get(id)!, ...before.get(id)!.map(([p, gap]) => right.get(p)! + gap)));
  for (const id of [...order].reverse()) for (const [p, gap] of before.get(id)!) left.set(p, Math.min(left.get(p)!, left.get(id)! - gap));

  const pos = new Map<string, NodePos>();
  for (const [id, q] of l.pos) {
    const n = lane(id);
    pos.set(id, { ...q, x: (right.get(id)! + left.get(id)!) / 2, y: laneToY(n, axisHalf), lane: n, ...(n === q.lane ? {} : { ownLane: q.lane }) });
  }
  return { ...l, pos, ...(fits === undefined ? {} : { fits }) };
}

/**
 * The row for something that is dropped at the height `y`. Side by side it is one that is shown: further out than the last one that fits
 * it would be in that one anyway.
 */
export function rowAt(l: LayoutResult, y: number, align: AxisAlign, axisHalf: number, without: Set<string> = new Set()): number {
  const row = clampLane(yToLane(y, axisHalf), align);
  if (!isSideBySide(l) || l.fits === undefined) return row;
  const { above, below } = extent([...l.pos].flatMap(([id, q]) => (without.has(id) ? [] : [q.lane])));
  return row < 0 ? Math.max(row, -Math.max(1, above, l.fits - below)) : Math.min(row, Math.max(1, below, l.fits - above) - 1);
}

/**
 * The line from a card to its date, on the screen; null when there is none to draw. `view` is where the cards stand on the screen, and
 * `axisY` the line of years. It begins at the point of the edge that is nearest to the date. `shown`: 0 is gone, 1 is in full.
 */
export function lineToDate(
  { x, y, dateX }: { x: number; y: number; dateX?: number },
  view: { x: number; y: number; scale: number },
  axisY: number,
  size: { w: number; h: number },
): { x1: number; y1: number; x2: number; y2: number; shown: number } | null {
  if (dateX === undefined) return null;
  const shown = Math.min(1, (Math.abs(x - dateX) * view.scale - CATCH) / (FAR - CATCH));
  if (shown <= 0) return null;
  const left = view.x + x * view.scale;
  const top = view.y + y * view.scale;
  const bottom = top + CARD_H * view.scale;
  if (top < axisY && bottom > axisY) return null; // the card lies on the line of years
  const x2 = view.x + dateX * view.scale; // a card that has room begins at its date
  const x1 = Math.max(left, Math.min(left + CARD_W * view.scale, x2));
  const y1 = top >= axisY ? top : bottom;
  const inSight = Math.max(x1, x2) >= 0 && Math.min(x1, x2) <= size.w && Math.max(y1, axisY) >= 0 && Math.min(y1, axisY) <= size.h;
  return inSight ? { x1, y1, x2, y2: axisY, shown } : null;
}

const offItsDate = (q: NodePos) => q.wrong?.kind === 'date';

/** The cards of a row that are shown, from left to right. */
const inRow = (l: LayoutResult, lane: number, without: Set<string>) =>
  [...l.pos].flatMap(([id, q]) => (q.lane === lane && !without.has(id) ? [q] : [])).sort((a, b) => a.x - b.x || a.own - b.own);

/**
 * The place on the line of a spot where something is dropped. Between two cards of the row it lies between their own places, as far
 * along as the spot is between the cards. Beside the last card it keeps the distance to it. `without`: cards that are on their way.
 */
export function placeOfSpot(l: LayoutResult, x: number, lane: number, without: Set<string> = new Set()): number {
  if (!isSideBySide(l)) return x;
  const row = inRow(l, lane, without);
  const after = row.findIndex((q) => q.x > x);
  if (!row.length) return x;
  if (after === 0) return row[0].own + x - row[0].x;
  if (after < 0) return row[row.length - 1].own + x - row[row.length - 1].x;
  const [a, b] = [row[after - 1], row[after]];
  return a.own + ((x - a.x) / (b.x - a.x)) * (b.own - a.own);
}

/** The place on the line for something that comes after a card: a step further, or halfway to the next card of its row. */
export function placeAfter(l: LayoutResult, id: string): number {
  const q = l.pos.get(id)!;
  if (!isSideBySide(l)) return q.x + STEP_PX;
  const next = Math.min(...inRow(l, q.lane, new Set([id])).flatMap((o) => (o.own > q.own ? [o.own] : [])));
  return next - q.own < CARD_W + H_GAP + STEP_PX ? (q.own + next) / 2 : q.own + STEP_PX;
}

export interface Move {
  id: string;
  x: number;
  y: number;
  /** dropped away from its date */
  offDate: boolean;
  /** not moved sideways: its place on the line stays, also when it is shown beside it */
  still?: boolean;
}

/**
 * Where a card is while it is dragged by `dx` and `dy`; `anchor` is the one that the pointer holds, and `ids` are all that are dragged.
 * Near its date a card catches on it, or every drag up or down would put it a little off. When several are dragged, the one that is held
 * decides that for all, so that they keep their distances. `near` tells whether a distance is that small.
 */
export function dragTo(l: LayoutResult, { anchor, ids }: { anchor: string; ids: string[] }, id: string, dx: number, dy: number, near: (dx: number) => boolean): Omit<Move, 'id'> {
  const o = l.pos.get(id)!;
  const held = l.pos.get(anchor) ?? o;
  const y = o.y + dy;
  // Side by side a card can stand far from its date. Only a move sideways takes it off, and one that is off goes back when it is near.
  if (isSideBySide(l) && near(dx) && !(offItsDate(held) && near(held.x + dx - held.dateX!))) return { x: o.x, y, offDate: offItsDate(o), still: true };
  if (held.dateX !== undefined) {
    if (near(held.x + dx - held.dateX)) dx = held.dateX - held.x;
  } else if (near(dx) && ids.some((i) => l.pos.get(i)?.dateX !== undefined)) dx = 0;
  const x = o.x + dx;
  if (o.dateX === undefined) return { x, y, offDate: false };
  // each stands at another distance from its date there, so each catches on its own
  const offDate = isSideBySide(l) ? !near(x - o.dateX) : Math.abs(x - o.dateX) > 0.5;
  return { x: offDate ? x : o.dateX, y, offDate };
}

/** The places of cards that were dragged, as they are saved. `manual`: the places before, `auto`: auto-arrange is on. */
export function placesOfDrop(l: LayoutResult, manual: Record<string, ManualPos>, moves: Move[], { auto, align, axisHalf }: { auto: boolean; align: AxisAlign; axisHalf: number }): Record<string, ManualPos> {
  const out = { ...manual };
  const dragged = new Set(moves.map((m) => m.id));
  for (const { id, x, y, offDate, still } of moves) {
    const was = l.pos.get(id);
    const m = manual[id];
    const row = rowAt(l, y, align, axisHalf, dragged);
    // only shown in this row, or pulled further out than there is one: it keeps its own
    const own = was?.ownLane;
    const lane = own !== undefined && own < 0 === row < 0 && (row === was!.lane || Math.abs(clampLane(yToLane(y, axisHalf), align)) > Math.abs(row)) ? own : row;
    // not moved sideways: the place it has, to the last digit
    const at =
      still && was
        ? was.held && m
          ? { tDay: m.tDay, ...(m.dx === undefined ? {} : { dx: m.dx }) }
          : placeAt(l.scale, was.own)
        : placeAt(l.scale, was?.dateX !== undefined && !offDate ? was.dateX : placeOfSpot(l, x, row, dragged));
    out[id] = { ...at, lane, ...(auto || m?.pinned ? { pinned: true } : {}), ...(offDate ? { offDate: true } : {}) };
  }
  return out;
}
