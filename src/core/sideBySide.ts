// Compact: cards that have no room at their dates stand side by side: docs/designs/compact-side-by-side.md
//
// What is worked out here is only drawn, and never saved. `own` of a card is its place on the line, and `x` is where it is shown.
import { type AxisAlign, CARD_W, clampLane, H_GAP, type LayoutResult, type NodePos, placeAt, STEP_PX, yToLane } from './layout';
import type { ManualPos } from './model';

/** Does the layout show cards beside their own places? */
export const isSideBySide = (l: LayoutResult) => l.scale.mode === 'compact' && !l.free;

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
    const row = clampLane(yToLane(y, axisHalf), align);
    const lane = was?.ownLane !== undefined && row === was.lane ? was.ownLane : row; // only shown in this row, so it keeps its own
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
