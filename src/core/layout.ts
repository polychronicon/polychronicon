// Timeline layout: left-to-right, time axis through the middle, branches stacked in lanes.
//
// x: dated entries sit exactly at their date (x = (day - origin) * pxPerDay).
//    Undated entries sit between their nearest dated ancestor and descendant, spread by
//    how many steps away they are; with no dated neighbours they are spaced by order.
//    One without a connection either stands in a row before the first date; see `looseRow`.
// y: lanes above and below the axis. Connected cards that follow each other form a line, and a
//    line has one row; see `placeLanes`.

import type { Graph } from './graph';
import { nearestDates, topoOrder } from './graph';
import type { ManualPos, Room } from './model';

export const CARD_W = 200;
export const CARD_H = 72;
export const ROW_H = 100;
export const AXIS_HALF = 42;
export const H_GAP = 56;
export const STEP_PX = CARD_W + 70;
export const MIN_ORDER_GAP = 36;

// ---------------------------------------------------------------- time scale
//
// 'true' scale: x is strictly proportional to time.
// 'compact' scale: piecewise-linear through every date in use. Each gap between two
// consecutive dates gets its true width, but above MAX_GAP_PX it grows slowly (long empty stretches of
// history are compressed; the axis shows how much time each compressed gap covers). It makes no room
// for cards: those that have none at their dates are shown side by side (sideBySide.ts).
// 'room' scale ("Room for the lines"): long stretches keep their true width, but no gap is narrower than a card,
// so a sequence of dated events never piles up.

export type ScaleMode = 'compact' | 'true' | 'room';
export const MAX_GAP_PX = 520;
export const MIN_DATED_GAP_PX = CARD_W + H_GAP;

export interface Segment {
  d0: number;
  d1: number;
  x0: number;
  x1: number;
  compressed: boolean;
}

export interface TimeScale {
  mode: ScaleMode;
  pxPerDay: number;
  originDay: number;
  /** the last date in use; null when there is none */
  lastDay: number | null;
  segments: Segment[];
  dayToX(d: number): number;
  xToDay(x: number): number;
}

/** Width of a gap that would be `lin` pixels at true scale: long gaps grow slowly, so zooming still opens them up. */
export const compressGap = (lin: number) => (lin <= MAX_GAP_PX ? lin : MAX_GAP_PX * Math.pow(lin / MAX_GAP_PX, 0.25));

/** `minGaps`: the room for cards without a date. `wide`: also the compact scale makes room, as it did up to 1.0.1 */
export function makeTimeScale(days: number[], pxPerDay: number, mode: ScaleMode, minGaps?: Map<string, number>, wide = mode === 'room'): TimeScale {
  const uniq = [...new Set(days)].sort((a, b) => a - b);
  const originDay = uniq[0] ?? 0;
  const segments: Segment[] = [];
  if (mode !== 'true') {
    const widths = uniq.slice(1).map((d1, i) => {
      const lin = (d1 - uniq[i]) * pxPerDay;
      return Math.max(wide ? MIN_DATED_GAP_PX : 0, mode === 'compact' ? compressGap(lin) : lin);
    });
    // Room for undated cards between two dates, also when other dates lie between those. Short stretches first.
    const at = new Map(uniq.map((d, i) => [d, i]));
    const rooms = [...((wide && minGaps) || [])].flatMap(([key, width]) => {
      const [from, to] = key.split('|').map((d) => at.get(Number(d))!);
      return from < to ? [{ from, to, width }] : [];
    });
    for (const { from, to, width } of rooms.sort((a, b) => a.to - a.from - (b.to - b.from) || a.from - b.from)) {
      const short = width - widths.slice(from, to).reduce((sum, w) => sum + w, 0);
      for (let i = from; short > 0 && i < to; i++) widths[i] += short / (to - from);
    }
    let x = 0;
    widths.forEach((w, i) => {
      const d0 = uniq[i];
      const d1 = uniq[i + 1];
      // marked as shortened only when it is narrower than in the true scale: room for cards can make it wider
      segments.push({ d0, d1, x0: x, x1: x + w, compressed: w < (d1 - d0) * pxPerDay });
      x += w;
    });
  }
  const lastDay = uniq[uniq.length - 1] ?? originDay;
  const lastX = segments.length ? segments[segments.length - 1].x1 : 0;
  const dayToX = (d: number) => {
    if (mode === 'true' || !segments.length) return (d - originDay) * pxPerDay;
    if (d <= originDay) return (d - originDay) * pxPerDay;
    if (d >= lastDay) return lastX + (d - lastDay) * pxPerDay;
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (segments[mid].d1 < d) lo = mid + 1;
      else hi = mid;
    }
    const s = segments[lo];
    return s.x0 + ((d - s.d0) / (s.d1 - s.d0)) * (s.x1 - s.x0);
  };
  const xToDay = (x: number) => {
    if (mode === 'true' || !segments.length) return originDay + x / pxPerDay;
    if (x <= 0) return originDay + x / pxPerDay;
    if (x >= lastX) return lastDay + (x - lastX) / pxPerDay;
    const s = segments.find((g) => x <= g.x1) ?? segments[segments.length - 1];
    return s.d0 + ((x - s.x0) / (s.x1 - s.x0)) * (s.d1 - s.d0);
  };
  return { mode, pxPerDay, originDay, lastDay: uniq.length ? lastDay : null, segments, dayToX, xToDay };
}

/** Where a place is on the canvas. */
export function placeX(scale: TimeScale, m: Pick<ManualPos, 'tDay' | 'dx'>): number {
  if (m.dx === undefined) return scale.dayToX(m.tDay);
  if (scale.lastDay === null) return m.dx;
  return m.dx + scale.dayToX(Math.min(scale.lastDay, Math.max(scale.originDay, m.tDay)));
}

/** The place at `x`: a moment between the first and the last date, and a distance to the nearest of those outside. */
export function placeAt(scale: TimeScale, x: number): Pick<ManualPos, 'tDay' | 'dx'> {
  if (scale.lastDay === null) return { tDay: 0, dx: x };
  const end = scale.dayToX(scale.lastDay);
  if (x < 0) return { tDay: scale.originDay, dx: x };
  if (x > end) return { tDay: scale.lastDay, dx: x - end };
  return { tDay: scale.xToDay(x) };
}

/** The zoom at which all dates fit in the true scale, in a window `width` wide. Null: there are no two dates. */
export function zoomToFit(days: number[], width: number): number | null {
  const span = days.length > 1 ? Math.max(...days) - Math.min(...days) : 0;
  return span > 0 ? Math.min(300, Math.max(1e-7, (width * 0.8 - CARD_W) / span)) : null;
}

export interface NodePos {
  x: number;
  y: number;
  lane: number;
  /** its own row, when it is shown in another one because the rows do not fit in the window. This is what is saved */
  ownLane?: number;
  dated: boolean;
  /** where a card with a date stands when it is at that date */
  dateX?: number;
  /** where its place is. It can stand further right, when there is no room beside a card before it at this zoom. This is what is saved */
  own: number;
  /** what does not fit about its place: it is off its date, or on the wrong side of a card that it is connected with */
  wrong?: { kind: 'date' } | { kind: 'before' | 'after'; other: string };
  /** its place was no longer right after a change of dates, and is worked out anew (`stoodRight`) */
  moved?: boolean;
  /** placed by hand or pinned: it stepped aside from its own place. A card that stands at its place is drawn over it */
  stepped?: boolean;
  /** keeps its own spot instead of being auto-arranged */
  held?: boolean;
  /** explicitly excluded from auto-arrange */
  pinned?: boolean;
}

export interface LayoutInput {
  graph: Graph;
  dayOf: (id: string) => number | null;
  pxPerDay: number;
  autoLayout: boolean;
  manual: Record<string, ManualPos>;
  scaleMode?: ScaleMode;
  /** half-height of the clear band around the time axis, in canvas units */
  axisHalf?: number;
  axisAlign?: AxisAlign;
  /** place the cards as version 1.0.1 did, to take over where they stand */
  asBefore?: boolean;
  /** leave all cards in one row: for asking where they stand sideways at many zooms, which the rows take most of the time of */
  xOnly?: boolean;
  /** the compact scale with room for the cards, as it was when the places of 1.0.1 were taken over. The cards stand by that then */
  wide?: boolean;
  /** the rows in the compact scale, when they are known: they are the same at every zoom */
  rows?: Rows;
  /** cards without a date that stood on the right side of the cards they are connected with: one that no longer does goes there */
  stoodRight?: Set<string>;
  /** by hand: the room on the line as it was when connections last changed. Without it, it is worked out from the connections */
  room?: Room[];
}

/** The compact scale: all cards in the order of time, and the row of each. */
export interface Rows {
  order: string[];
  lanes: Map<string, number>;
}

export interface LayoutResult {
  pos: Map<string, NodePos>;
  originDay: number;
  hasDates: boolean;
  scale: TimeScale;
  /** the cards stand at the places of free placement (`shownLayout`) */
  free?: true;
  /** in the compact scale: all cards in the order of time, which is the same at every zoom */
  order?: string[];
  /** how many rows there is height for, when cards are shown side by side */
  fits?: number;
}

export function laneToY(lane: number, axisHalf = AXIS_HALF): number {
  return lane >= 0 ? axisHalf + lane * ROW_H : -axisHalf - CARD_H - (-lane - 1) * ROW_H;
}

export function yToLane(y: number, axisHalf = AXIS_HALF): number {
  const center = y + CARD_H / 2;
  if (center >= 0) return Math.max(0, Math.round((y - axisHalf) / ROW_H));
  return -Math.max(1, Math.round((-axisHalf - CARD_H - y) / ROW_H) + 1);
}

export function originOf(ids: string[], dayOf: (id: string) => number | null): number {
  let min: number | null = null;
  for (const id of ids) {
    const d = dayOf(id);
    if (d !== null && (min === null || d < min)) min = d;
  }
  return min ?? 0;
}

/**
 * The scale starts at the earliest date, so a date that comes, goes or changes can move every card in the drawing. This is how far
 * the view has to move along (in canvas units), so that a dated card near `middle` stays where it is on the screen.
 */
export function keepInPlace(was: LayoutResult, now: LayoutResult, middle: number): number {
  if (was.free || now.free) return 0; // those places are no dates
  const a = was.scale;
  const b = now.scale;
  if (a.mode !== b.mode || a.pxPerDay !== b.pxPerDay) return 0; // zooming and switching the scale move the view themselves
  if (a.originDay === b.originDay && a.segments.length === b.segments.length && a.segments.every((s, i) => s.d1 === b.segments[i].d1 && s.x1 === b.segments[i].x1)) return 0;
  const both = [...now.pos].flatMap(([id, q]) => (was.pos.has(id) ? [{ p: was.pos.get(id)!, q }] : []));
  // best a card whose date stayed; when the only date is new or changed, that card itself; without any date, any card
  const atDate = (q: NodePos) => q.dated && q.wrong?.kind !== 'date'; // also when it is shown beside it
  const stayed = both.filter(({ p, q }) => atDate(p) && atDate(q) && Math.abs(a.xToDay(p.dateX!) - b.xToDay(q.dateX!)) < 1e-3);
  const dated = both.filter(({ q }) => q.dated);
  const off = (x: number) => Math.abs(x + CARD_W / 2 - middle);
  const [best] = (stayed.length ? stayed : dated.length ? dated : both).sort((m, n) => off(m.p.x) - off(n.p.x));
  return best ? best.p.x - best.q.x : 0;
}

/**
 * Horizontal positions only (auto mode). `own`: the same as moments, so cards between two dates that are too close at this zoom
 * stand between them there. `tight`: those cards.
 */
function computeX(input: LayoutInput, order: string[], scale: TimeScale): { xs: Map<string, number>; own: Map<string, number>; tight: Set<string> } {
  const { graph, dayOf } = input;
  const xs = new Map<string, number>();
  const own = new Map<string, number>();
  const tight = new Set<string>();
  const dayX = (d: number) => scale.dayToX(d);

  // Forward pass: nearest dated ancestor (by x) and steps from it; or rank from a root.
  const fwd = new Map<string, { ax: number | null; steps: number }>();
  for (const id of order) {
    const d = dayOf(id);
    if (d !== null) {
      fwd.set(id, { ax: dayX(d), steps: 0 });
      continue;
    }
    let best: { ax: number | null; steps: number } | null = null;
    for (const p of graph.preds.get(id)!) {
      const f = fwd.get(p)!;
      const cand = { ax: f.ax, steps: f.steps + 1 };
      if (!best) best = cand;
      else if (cand.ax !== null && best.ax === null) best = cand;
      else if (cand.ax !== null && best.ax !== null) {
        if (cand.ax > best.ax || (cand.ax === best.ax && cand.steps > best.steps)) best = cand;
      } else if (cand.ax === null && best.ax === null && cand.steps > best.steps) best = cand;
    }
    fwd.set(id, best ?? { ax: null, steps: 0 });
  }
  // Backward pass: nearest dated descendant and steps to it.
  const bwd = new Map<string, { bx: number | null; steps: number }>();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i];
    const d = dayOf(id);
    if (d !== null) {
      bwd.set(id, { bx: dayX(d), steps: 0 });
      continue;
    }
    let best: { bx: number | null; steps: number } = { bx: null, steps: 0 };
    const from = fwd.get(id)!.ax ?? -Infinity;
    const next = graph.succs.get(id)!.map((s) => bwd.get(s)!).filter((b) => b.bx !== null);
    // one that goes against the dates counts only where there is no other
    for (const b of next.some((x) => x.bx! >= from) ? next.filter((x) => x.bx! >= from) : next) {
      if (b.bx === null) continue;
      if (best.bx === null || b.bx < best.bx || (b.bx === best.bx && b.steps + 1 > best.steps)) best = { bx: b.bx, steps: b.steps + 1 };
    }
    bwd.set(id, best);
  }
  for (const id of order) {
    const d = dayOf(id);
    if (d !== null) {
      xs.set(id, dayX(d));
      own.set(id, dayX(d));
      continue;
    }
    const f = fwd.get(id)!;
    const b = bwd.get(id)!;
    let x: number;
    let at: number | null = null;
    if (f.ax !== null && b.bx !== null) {
      const span = b.bx - f.ax;
      x = span >= (f.steps + b.steps) * MIN_ORDER_GAP ? f.ax + (span * f.steps) / (f.steps + b.steps) : f.ax + f.steps * MIN_ORDER_GAP;
      if (span >= 0 && span < (f.steps + b.steps) * MIN_ORDER_GAP) {
        at = f.ax + (span * f.steps) / (f.steps + b.steps);
        tight.add(id);
      }
    } else if (f.ax !== null) x = f.ax + f.steps * STEP_PX;
    else if (b.bx !== null) x = b.bx - b.steps * STEP_PX;
    else x = f.steps * STEP_PX;
    own.set(id, Math.max(at ?? x, ...graph.preds.get(id)!.map((p) => (dayOf(p) === null ? own.get(p)! : -Infinity))));
    // Never left of a predecessor.
    for (const p of graph.preds.get(id)!) {
      const px = xs.get(p);
      if (px !== undefined && x < px + MIN_ORDER_GAP) x = px + MIN_ORDER_GAP;
    }
    xs.set(id, x);
  }
  return { xs, own, tight };
}

/**
 * Where cards without a date and without a connection stand by themselves: side by side before the first date, the one that was made
 * last next to it. Without any date they begin where the line does. `loose`: in the order in which they were made. `taken`: where
 * cards are that were put in the row, which the others leave free.
 */
function looseRow(loose: string[], taken: number[], hasDates: boolean): Map<string, number> {
  const spots: number[] = [];
  for (let k = hasDates ? 1 : 0; spots.length < loose.length; k++) {
    const x = (hasDates ? -k : k) * STEP_PX;
    if (!taken.some((t) => Math.abs(t - x) < CARD_W + H_GAP)) spots.push(x);
  }
  if (hasDates) spots.reverse();
  return new Map(loose.map((id, i) => [id, spots[i]]));
}

/**
 * Room needed between two consecutive dates so that undated entries strung between
 * them get a card's width each (compact scale only): for each of those, the dated entries around it and how many cards share the stretch.
 */
export function roomNeeds(graph: Graph, order: string[], dayOf: (id: string) => number | null): { card: string; room: Room }[] {
  const fwd = new Map<string, { day: number | null; steps: number; by?: string }>();
  for (const id of order) {
    const d = dayOf(id);
    if (d !== null) { fwd.set(id, { day: d, steps: 0, by: id }); continue; }
    let best: { day: number | null; steps: number; by?: string } = { day: null, steps: 0 };
    for (const p of graph.preds.get(id)!) {
      const f = fwd.get(p)!;
      if (f.day === null) continue;
      if (best.day === null || f.day > best.day || (f.day === best.day && f.steps + 1 > best.steps)) best = { day: f.day, steps: f.steps + 1, by: f.by };
    }
    fwd.set(id, best);
  }
  const bwd = new Map<string, { day: number | null; steps: number; by?: string }>();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i];
    const d = dayOf(id);
    if (d !== null) { bwd.set(id, { day: d, steps: 0, by: id }); continue; }
    let best: { day: number | null; steps: number; by?: string } = { day: null, steps: 0 };
    const from = fwd.get(id)!.day ?? -Infinity;
    for (const s of graph.succs.get(id)!) {
      const b = bwd.get(s)!;
      if (b.day === null || b.day < from) continue; // between two dates that clash there is no room to make
      if (best.day === null || b.day < best.day || (b.day === best.day && b.steps + 1 > best.steps)) best = { day: b.day, steps: b.steps + 1, by: b.by };
    }
    bwd.set(id, best);
  }
  return order.flatMap((id) => {
    const f = fwd.get(id)!;
    const b = bwd.get(id)!;
    if (dayOf(id) !== null || f.day === null || b.day === null || f.day >= b.day) return [];
    return [{ card: id, room: [f.by!, b.by!, f.steps + b.steps] as Room }];
  });
}

/** Is this a line of the room? A file can hold anything: what is not, asks for nothing. */
export const isRoom = (line: unknown): line is Room =>
  Array.isArray(line) && typeof line[0] === 'string' && typeof line[1] === 'string' && Number.isInteger(line[2]) && line[2] > 0 && line[2] <= 10_000;

/** The width of each stretch between two dates that `room` asks for. Keyed "fromDay|toDay". One whose ends have no dates in order asks for none. */
export function roomWidths(room: Room[], dayOf: (id: string) => number | null): Map<string, number> {
  const widths = new Map<string, number>();
  for (const [from, to, cards] of room.filter(isRoom)) {
    const [a, b] = [dayOf(from), dayOf(to)];
    if (a === null || b === null || a >= b) continue;
    const key = `${a}|${b}`;
    widths.set(key, Math.max(widths.get(key) ?? 0, cards * (CARD_W + H_GAP)));
  }
  return widths;
}

export type AxisAlign = 'top' | 'middle' | 'bottom';

/** Lanes allowed for an axis alignment: top = only below the axis, bottom = only above. */
export function clampLane(lane: number, align: AxisAlign = 'middle'): number {
  if (align === 'top') return Math.max(0, lane);
  if (align === 'bottom') return Math.min(-1, lane);
  return lane;
}

/**
 * A stored lane seen under an alignment: a card that sat on the side that is now hidden is
 * mirrored to the open side (row 1 above ↔ row 1 below), keeping the rows' order.
 */
export function mirrorLane(lane: number, align: AxisAlign = 'middle'): number {
  if (align === 'top' && lane < 0) return -lane - 1;
  if (align === 'bottom' && lane >= 0) return -lane - 1;
  return lane;
}

const allowed = (lane: number, align: AxisAlign) => lane === clampLane(lane, align);

/**
 * The row of every card. `docs/handover/2026-12-29-auto-arrange.md` has these rules in full.
 *
 * 1. A card placed by hand (`heldLane`) keeps its row, unless it would cover another one placed by hand. Where it is only the small step
 *    of one that makes it cover one at its own place, both keep their row (`byStep`). Pinned cards choose before the others (`first`).
 * 2. Connected cards that follow each other form a line, and a line has one row. Of several cards after one card, the
 *    earliest goes on in its line; the others begin lines of their own. A card after several goes on in the line that began first.
 * 3. A line takes the nearest row that no other line uses in that time: nearest to the axis, or to the card it branches off from.
 *    Lines that begin first choose first. Below comes before above.
 *    With the same beginning, a branch comes before a line of its own, so that it stays beside the card it comes from.
 * 4. A card steps out of the row of its line only where it has no room beside another card: to the first row with room, away
 *    from the axis. The next card that has room is back in the row.
 * 5. Loose cards come last, from left to right, each in the nearest row to the axis with room, and never on a connection.
 * 6. A connection against the dates (`back`) does not make a line. Its two ends get different rows, or other cards could stand on it.
 */
function placeLanes(
  graph: Graph, order: string[], xs: Map<string, number>, heldLane: (id: string) => number | null, align: AxisAlign, back: (p: string, id: string) => boolean,
  byStep: (a: string, b: string) => boolean, first: (id: string) => boolean,
): Map<string, number> {
  const W = CARD_W + H_GAP;
  const lanes = new Map<string, number>();
  const held = (id: string) => heldLane(id) !== null;
  const rank = new Map(order.map((id, i) => [id, i]));
  const root = (id: string) => +!graph.preds.get(id)!.length;
  const sorted = [...order].sort((a, b) => xs.get(a)! - xs.get(b)! || root(a) - root(b) || rank.get(a)! - rank.get(b)!);

  type Spans = Map<number, [number, number][]>;
  const byHand: Spans = new Map();
  const cards: Spans = new Map();
  const lines: Spans = new Map(); // from the first card of a line to its last, in its row
  const add = (spans: Spans, lane: number, from: number, to: number) => {
    if (!spans.has(lane)) spans.set(lane, []);
    spans.get(lane)!.push([from, to]);
  };
  const free = (spans: Spans, lane: number, from: number, to: number) => !spans.get(lane)?.some(([a, b]) => from < b - 0.5 && to > a + 0.5);
  /** The nearest row that will do, below before above. */
  const nearest = (want: number, ok: (lane: number) => boolean) => {
    for (let k = 0; ; k++) {
      if (allowed(want + k, align) && ok(want + k)) return want + k;
      if (allowed(want - k, align) && ok(want - k)) return want - k;
    }
  };
  const rootLane = align === 'bottom' ? -1 : 0;

  // 1. By hand, left to right. One that would land on another (e.g. after the axis moved to the top) moves to the nearest free row.
  const inRow = new Map<number, string[]>();
  for (const id of [...sorted].sort((a, b) => +first(b) - +first(a))) {
    if (!held(id)) continue;
    const x = xs.get(id)!;
    const lane = nearest(mirrorLane(heldLane(id)!, align), (l) => !inRow.get(l)?.some((other) => Math.abs(xs.get(other)! - x) < CARD_W + 8 && !byStep(id, other)));
    lanes.set(id, lane);
    add(byHand, lane, x, x + W);
    if (!inRow.has(lane)) inRow.set(lane, []);
    inRow.get(lane)!.push(id);
  }

  // 2. Lines, in the order in which they begin.
  const all: string[][] = [];
  const lineOf = new Map<string, number>();
  for (const id of sorted) {
    let line = -1;
    for (const p of graph.preds.get(id)!) {
      const l = lineOf.get(p);
      if (l !== undefined && all[l][all[l].length - 1] === p && (line < 0 || l < line)) line = l;
    }
    if (line < 0) line = all.push([]) - 1;
    all[line].push(id);
    lineOf.set(id, line);
  }
  const loose = (id: string) => !graph.preds.get(id)!.length && !graph.succs.get(id)!.length;

  // Cards placed by hand that follow each other in one row are a line there too.
  for (const line of all)
    line.forEach((id, i) => {
      const next = line[i + 1];
      if (next && held(id) && held(next) && lanes.get(id) === lanes.get(next)) add(lines, lanes.get(id)!, xs.get(id)!, xs.get(next)! + W);
    });

  // 3 and 4.
  const laneOfLine: (number | undefined)[] = [];
  all.forEach((line, n) => {
    const rest = line.filter((id) => !held(id));
    if (!rest.length || loose(line[0])) return;
    const from = xs.get(rest[0])!;
    const to = xs.get(rest[rest.length - 1])! + W;
    // Cards placed by hand at the beginning: the line goes on in the row of the last of them.
    const begin = line[line.indexOf(rest[0]) - 1];
    // Otherwise it stays near the card it branches off from, of several the one whose line began first.
    const parent = begin ?? graph.preds.get(rest[0])!.filter((p) => lanes.has(p)).sort((a, b) => lineOf.get(a)! - lineOf.get(b)!)[0];
    const near = parent === undefined ? rootLane : lanes.get(parent)!;
    // The row of the parent's own line would look as if this line went on from there.
    const avoid = begin === undefined && parent !== undefined ? laneOfLine[lineOf.get(parent)!] : undefined;
    const clash = new Set<number>();
    for (const id of rest) {
      for (const p of graph.preds.get(id)!) if (back(p, id) && lanes.has(p)) clash.add(lanes.get(p)!);
      for (const s of graph.succs.get(id)!) if (back(id, s) && lanes.has(s)) clash.add(lanes.get(s)!);
    }
    // In the row of the card before it, the connection between them has to be free as well.
    const start = (l: number) => (parent !== undefined && l === near ? Math.min(from, xs.get(parent)! + W) : from);
    const own = nearest(near, (l) => l !== avoid && !clash.has(l) && free(lines, l, start(l), to) && free(cards, l, start(l), to));
    laneOfLine[n] = own;
    for (const id of rest) {
      const x = xs.get(id)!;
      const fits = (l: number) => free(byHand, l, x, x + W) && free(cards, l, x, x + W);
      let lane = own;
      while (!fits(lane) || (lane !== own && !free(lines, lane, x, x + W))) lane += own < 0 ? -1 : 1;
      lanes.set(id, lane);
      add(cards, lane, x, x + W);
    }
    add(lines, own, start(own), to);
  });

  // 5. Loose cards, which stay off every connection that runs within a row.
  for (const id of order)
    for (const p of graph.preds.get(id)!) if (lanes.get(p) === lanes.get(id)) add(lines, lanes.get(id)!, Math.min(xs.get(p)!, xs.get(id)!), Math.max(xs.get(p)!, xs.get(id)!) + W);
  for (const id of sorted) {
    if (held(id) || !loose(id)) continue;
    const x = xs.get(id)!;
    const lane = nearest(rootLane, (l) => free(byHand, l, x, x + W) && free(cards, l, x, x + W) && free(lines, l, x, x + W));
    lanes.set(id, lane);
    add(cards, lane, x, x + W);
  }
  return lanes;
}

/** the closest zoom there is: the order of time is told there, where a place beside a card is hardly any time away from it */
const CLOSEST = 300;

/** Does a card keep its own spot? See `held` in `layoutTimeline`. */
const holds = ({ graph, manual, autoLayout }: LayoutInput, id: string) =>
  !!manual[id] && (!autoLayout || !!manual[id].pinned || (!graph.preds.get(id)!.length && !graph.succs.get(id)!.length));

/**
 * The rows of the compact scale. They don't depend on the zoom: the cards are taken in the order of time, each with room for itself, so
 * close dates send no card out of the row of its line.
 */
export function rowsOf(input: LayoutInput): Rows {
  const { graph } = input;
  const topo = topoOrder(graph);
  const nth = new Map(topo.map((id, i) => [id, i]));
  const { pos } = layoutTimeline({ ...input, scaleMode: 'true', pxPerDay: CLOSEST, xOnly: true });
  const order = [...topo].sort((a, b) => pos.get(a)!.own - pos.get(b)!.own || nth.get(a)! - nth.get(b)!);
  const rank = new Map(order.map((id, i) => [id, i]));
  const lanes = placeLanes(
    graph, topo, new Map(order.map((id, i) => [id, i * MIN_DATED_GAP_PX])), (id) => (holds(input, id) ? input.manual[id].lane : null), input.axisAlign ?? 'middle',
    (p, id) => rank.get(p)! > rank.get(id)!, () => false, (id) => input.autoLayout && !!input.manual[id]?.pinned,
  );
  return { order, lanes };
}

export function layoutTimeline(input: LayoutInput): LayoutResult {
  const { graph, dayOf, pxPerDay, autoLayout, manual } = input;
  const align: AxisAlign = input.axisAlign ?? 'middle';
  const order = topoOrder(graph);
  const days = graph.ids.map(dayOf).filter((d): d is number => d !== null);
  const room = (!autoLayout && !input.asBefore && Array.isArray(input.room) && input.room) || roomNeeds(graph, order, dayOf).map((n) => n.room);
  const mode = input.scaleMode ?? 'compact';
  const wide = mode === 'room' || !!input.wide || !!input.asBefore;
  /** the cards are at their own places here, and `sideBySide` shows them beside those */
  const rows = mode === 'compact' && !wide ? (input.rows ?? rowsOf(input)) : null;
  const scale = makeTimeScale(days, pxPerDay, mode, roomWidths(room, dayOf), wide);
  const axisHalf = input.axisHalf ?? AXIS_HALF;
  const originDay = scale.originDay;
  const hasDates = days.length > 0;
  const { xs: autoX, own: autoOwn, tight } = computeX(input, order, scale);

  // "Held" entries keep their own spot: everything placed by hand in manual mode, and in
  // auto mode the entries excluded from auto-arrange (pinned) plus loose, unconnected
  // entries that were put somewhere on purpose.
  const isLoose = (id: string) => !graph.preds.get(id)!.length && !graph.succs.get(id)!.length;
  const held = (id: string) => holds(input, id);

  if (!input.asBefore) {
    const loose = graph.ids.filter((id) => dayOf(id) === null && isLoose(id) && !held(id));
    // The row is the one nearest to the line. A hidden card keeps its spot there too.
    const inRow = Object.entries(manual).filter(([id, m]) => (!graph.preds.has(id) || (isLoose(id) && dayOf(id) === null)) && mirrorLane(m.lane, align) === clampLane(0, align));
    for (const [id, x] of looseRow(loose, inRow.map(([, m]) => placeX(scale, m)), hasDates)) {
      autoX.set(id, x);
      autoOwn.set(id, x);
    }
  }

  // The dates on both sides of a card. Where the one before is later than the one after, a connection runs against the dates.
  const { at, to } = nearestDates(graph, dayOf, order);
  const back = (p: string, id: string) => dayOf(id) !== null && (at.get(p)?.day ?? -Infinity) > dayOf(id)!;
  const inClash = (id: string) => (at.get(id)?.day ?? -Infinity) > (to.get(id)?.day ?? Infinity);

  // With auto-arrange on, only a card with a pin stays off its date.
  const offDate = (id: string) => dayOf(id) !== null && !!manual[id]?.offDate && !input.asBefore && (!autoLayout || !!manual[id].pinned);

  const xs = new Map<string, number>();
  const autoArranged = (id: string) => autoLayout && dayOf(id) === null && !held(id);
  const own = new Map<string, number>();
  const wrong = new Map<string, NodePos['wrong']>();
  const moved = new Set<string>();
  if (!input.asBefore) for (const id of order) own.set(id, ownPlace(id));

  /** A card without a date that was put before the date before it, or after the one after it: no room is made for it between the two. */
  const away = (id: string) => {
    if (autoLayout || input.asBefore || dayOf(id) !== null || !held(id)) return false;
    const [a, b, x] = [at.get(id), to.get(id), own.get(id)!];
    return (!!a && x < scale.dayToX(a.day) - 0.5) || (!!b && x > scale.dayToX(b.day) + 0.5);
  };

  // Where a card with a date stands when it is at that date: there, but never closer to a dated card before it than there is room for.
  // One with a later date does not push it: then it would stand off its date.
  const dateX = new Map<string, number>();
  const push = new Map<string, number>();
  for (const id of order) {
    const from = Math.max(-Infinity, ...graph.preds.get(id)!.filter((p) => !back(p, id)).map((p) => (push.get(p) ?? -Infinity) + MIN_ORDER_GAP));
    if (dayOf(id) !== null) dateX.set(id, Math.max(autoX.get(id)!, from));
    push.set(id, dateX.get(id) ?? (away(id) ? from - MIN_ORDER_GAP : from));
  }

  if (rows) {
    keepInOrder(rows);
    for (const id of order) xs.set(id, own.get(id)!);
    for (const id of dateX.keys()) dateX.set(id, autoX.get(id)!);
  } else if (input.asBefore) placeAsBefore();
  else for (const id of order) xs.set(id, place(id));

  function place(id: string): number {
    const at = own.get(id)!;
    if (dateX.has(id)) return offDate(id) ? at : dateX.get(id)!;
    // Beside a card that had to make room, on the same side of it as in time. One put there by hand or pinned, before that card, stays,
    // also where it has no sign because the dates around it clash.
    const preds = wrong.has(id) ? [] : graph.preds.get(id)!.filter((p) => !offDate(p) && ((autoLayout && !manual[id]?.pinned) || at >= own.get(p)! - 0.5) && (tight.has(id) || autoArranged(id) || xs.get(p)! > own.get(p)!));
    return Math.max(autoArranged(id) ? autoX.get(id)! : at, ...preds.map((p) => xs.get(p)! + MIN_ORDER_GAP));
  }

  /** Sides are told by the places themselves and not by where the cards stand, so that nothing is wrong at one zoom and right at another. */
  function ownPlace(id: string): number {
    if (dayOf(id) !== null) {
      if (!offDate(id)) return autoX.get(id)!;
      wrong.set(id, { kind: 'date' });
      return placeX(scale, manual[id]);
    }
    const preds = graph.preds.get(id)!;
    const lo = Math.max(-Infinity, ...preds.map((p) => own.get(p)!));
    const auto = autoOwn.get(id)!;
    if (held(id)) {
      const x = placeX(scale, manual[id]);
      // A card off its date has a mark of its own, so it makes no other card wrong.
      const before = preds.find((p) => !offDate(p) && x < own.get(p)! - 0.5);
      const after = graph.succs.get(id)!.find((s) => dayOf(s) !== null && !offDate(s) && x > autoX.get(s)! + 0.5);
      const other = before ?? after;
      // Between two dates that clash there is no right side: the connection has the sign.
      if (other === undefined || inClash(id)) return x;
      if (!input.stoodRight?.has(id)) {
        wrong.set(id, { kind: before ? 'before' : 'after', other });
        return x;
      }
      moved.add(id);
    } else if (autoLayout) return Math.max(auto, lo);
    // Without a place of its own: as auto-arrange has it, unless the cards around it were put somewhere else. Then beside those.
    // A date before it that follows it says nothing about its place.
    const hi = Math.min(Infinity, ...graph.succs.get(id)!.filter((s) => !back(id, s)).map((s) => (dayOf(s) !== null && !offDate(s) ? autoX.get(s)! : manual[s] ? placeX(scale, manual[s]) : Infinity)));
    if (auto >= lo && auto <= hi && (tight.has(id) || (auto > lo && auto < hi))) return auto;
    if (hi > lo && lo > -Infinity && hi < Infinity) return (lo + hi) / 2;
    return lo > -Infinity ? lo + STEP_PX : hi - STEP_PX;
  }

  /**
   * A card that has no saved place stands a step beside another one, which is many years far out. Where that is past the next card of its
   * row, such cards share the way between the two that they stand between. The row of loose cards has its own places.
   */
  function keepInOrder({ order: all, lanes }: Rows) {
    const byRow = new Map<number, string[]>();
    for (const id of all) if (held(id) || !isLoose(id) || dayOf(id) !== null) byRow.set(lanes.get(id)!, [...(byRow.get(lanes.get(id)!) ?? []), id]);
    const free = (id: string) => dayOf(id) === null && (!held(id) || moved.has(id));
    for (const row of byRow.values())
      for (let i = 0; i < row.length; i++) {
        if (!free(row[i])) continue;
        let end = i;
        while (end < row.length && free(row[end])) end++;
        const [from, to] = [i ? own.get(row[i - 1])! : null, end < row.length ? own.get(row[end])! : null];
        const between = row.slice(i, end);
        const past = between.some((id) => (from !== null && own.get(id)! < from) || (to !== null && own.get(id)! > to));
        if (past && from !== null && to !== null) between.forEach((id, n) => own.set(id, from + ((to - from) * (n + 1)) / (between.length + 1)));
        else if (past) between.forEach((id, n) => own.set(id, from !== null ? from + (n + 1) * STEP_PX : to! - (between.length - n) * STEP_PX));
        i = end;
      }
  }

  /** Up to 1.0.1 a card was never left of one before it, whatever its place or its date. */
  function placeAsBefore() {
    for (const id of order) {
      let x = held(id) && dayOf(id) === null ? placeX(scale, manual[id]) : autoX.get(id)!;
      for (const p of graph.preds.get(id)!) x = Math.max(x, (xs.get(p) ?? -Infinity) + MIN_ORDER_GAP);
      own.set(id, held(id) ? x : autoOwn.get(id)!);
      xs.set(id, x);
    }
    for (const id of [...order].reverse()) {
      if (!held(id) || dayOf(id) !== null) continue;
      for (const s of graph.succs.get(id)!) {
        if (dayOf(s) === null || xs.get(id)! <= xs.get(s)! - MIN_ORDER_GAP) continue;
        const lower = Math.max(-Infinity, ...graph.preds.get(id)!.map((q) => xs.get(q)! + MIN_ORDER_GAP));
        xs.set(id, Math.max(lower, xs.get(s)! - MIN_ORDER_GAP));
        own.set(id, xs.get(id)!);
      }
    }
  }

  // With auto-arrange on, only a pinned card was placed by hand; a card without a pin makes way for it.
  const pinned = (id: string) => autoLayout && !!manual[id]?.pinned;
  const placed = (id: string) => !input.asBefore && (!autoLayout || pinned(id));
  const stepped = (id: string) => placed(id) && Math.abs(xs.get(id)! - own.get(id)!) > 0.5;
  // Of two cards placed by hand one stands at its place and one stepped aside, and at their places they would not cover each other.
  const byStep = (a: string, b: string) => placed(a) && placed(b) && stepped(a) !== stepped(b) && Math.abs(own.get(a)! - own.get(b)!) >= CARD_W + 8;
  const lanes = rows ? rows.lanes : input.xOnly ? new Map(order.map((id) => [id, 0])) : placeLanes(graph, order, xs, (id) => (held(id) ? manual[id].lane : null), align, input.asBefore ? () => false : back, byStep, input.asBefore ? () => false : pinned);

  const pos = new Map<string, NodePos>();
  for (const id of order) {
    const lane = lanes.get(id)!;
    const node: NodePos = { x: xs.get(id)!, own: own.get(id)!, y: laneToY(lane, axisHalf), lane, dated: dateX.has(id), held: held(id), pinned: !!manual[id]?.pinned };
    if (dateX.has(id)) node.dateX = dateX.get(id);
    if (wrong.has(id)) node.wrong = wrong.get(id);
    if (moved.has(id)) node.moved = true;
    if (stepped(id)) node.stepped = true;
    pos.set(id, node);
  }
  return { pos, originDay, hasDates, scale, ...(rows ? { order: rows.order } : {}) };
}
