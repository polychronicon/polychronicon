// Timeline layout: left-to-right, time axis through the middle, branches stacked in lanes.
//
// x: dated entries sit exactly at their date (x = (day - origin) * pxPerDay).
//    Undated entries sit between their nearest dated ancestor and descendant, spread by
//    how many steps away they are; with no dated neighbours they are spaced by order.
// y: lanes above and below the axis. An entry prefers its first parent's lane; the first
//    child continues a parent's lane, later children branch to the nearest free lane.

import type { Graph } from './graph';
import { topoOrder } from './graph';
import type { ManualPos } from './model';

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
// consecutive dates gets its true width, but never less than a card (so a sequence of
// dated events never piles up) and never more than MAX_GAP_PX (long empty stretches of
// history are compressed; the axis shows how much time each compressed gap covers).

export type ScaleMode = 'compact' | 'true';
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
  segments: Segment[];
  dayToX(d: number): number;
  xToDay(x: number): number;
  /** local pixels per day at a given day (for choosing tick granularity) */
  localPx(d: number): number;
}

/** Width of a gap that would be `lin` pixels at true scale: long gaps grow slowly, so zooming still opens them up. */
export function compressGap(lin: number, minW = MIN_DATED_GAP_PX): number {
  const w = lin <= MAX_GAP_PX ? lin : MAX_GAP_PX * Math.pow(lin / MAX_GAP_PX, 0.25);
  return Math.max(minW, w);
}

export function makeTimeScale(days: number[], pxPerDay: number, mode: ScaleMode, minGaps?: Map<string, number>): TimeScale {
  const uniq = [...new Set(days)].sort((a, b) => a - b);
  const originDay = uniq[0] ?? 0;
  const segments: Segment[] = [];
  if (mode === 'compact') {
    let x = 0;
    for (let i = 0; i + 1 < uniq.length; i++) {
      const d0 = uniq[i];
      const d1 = uniq[i + 1];
      const lin = (d1 - d0) * pxPerDay;
      const w = compressGap(lin, Math.max(MIN_DATED_GAP_PX, minGaps?.get(`${d0}|${d1}`) ?? 0));
      segments.push({ d0, d1, x0: x, x1: x + w, compressed: lin > MAX_GAP_PX });
      x += w;
    }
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
  const localPx = (d: number) => {
    if (mode === 'true' || !segments.length || d < originDay || d > lastDay) return pxPerDay;
    const s = segments.find((g) => d <= g.d1) ?? segments[segments.length - 1];
    return (s.x1 - s.x0) / Math.max(1e-9, s.d1 - s.d0);
  };
  return { mode, pxPerDay, originDay, segments, dayToX, xToDay, localPx };
}

export interface NodePos {
  x: number;
  y: number;
  lane: number;
  dated: boolean;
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
}

export interface LayoutResult {
  pos: Map<string, NodePos>;
  originDay: number;
  hasDates: boolean;
  scale: TimeScale;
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

/** Horizontal positions only (auto mode). */
export function computeX(input: LayoutInput, order: string[], scale: TimeScale): Map<string, number> {
  const { graph, dayOf } = input;
  const xs = new Map<string, number>();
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
    for (const s of graph.succs.get(id)!) {
      const b = bwd.get(s)!;
      if (b.bx === null) continue;
      if (best.bx === null || b.bx < best.bx || (b.bx === best.bx && b.steps + 1 > best.steps)) best = { bx: b.bx, steps: b.steps + 1 };
    }
    bwd.set(id, best);
  }
  for (const id of order) {
    const d = dayOf(id);
    if (d !== null) {
      xs.set(id, dayX(d));
      continue;
    }
    const f = fwd.get(id)!;
    const b = bwd.get(id)!;
    let x: number;
    if (f.ax !== null && b.bx !== null) {
      const span = b.bx - f.ax;
      x = span >= (f.steps + b.steps) * MIN_ORDER_GAP ? f.ax + (span * f.steps) / (f.steps + b.steps) : f.ax + f.steps * MIN_ORDER_GAP;
    } else if (f.ax !== null) x = f.ax + f.steps * STEP_PX;
    else if (b.bx !== null) x = b.bx - b.steps * STEP_PX;
    else x = f.steps * STEP_PX;
    // Never left of a predecessor.
    for (const p of graph.preds.get(id)!) {
      const px = xs.get(p);
      if (px !== undefined && x < px + MIN_ORDER_GAP) x = px + MIN_ORDER_GAP;
    }
    xs.set(id, x);
  }
  return xs;
}

/**
 * Room needed between two consecutive dates so that undated entries strung between
 * them get a card's width each (compact scale only). Keyed "fromDay|toDay".
 */
function undatedRoom(graph: Graph, order: string[], dayOf: (id: string) => number | null): Map<string, number> {
  const fwd = new Map<string, { day: number | null; steps: number }>();
  for (const id of order) {
    const d = dayOf(id);
    if (d !== null) { fwd.set(id, { day: d, steps: 0 }); continue; }
    let best = { day: null as number | null, steps: 0 };
    for (const p of graph.preds.get(id)!) {
      const f = fwd.get(p)!;
      if (f.day === null) continue;
      if (best.day === null || f.day > best.day || (f.day === best.day && f.steps + 1 > best.steps)) best = { day: f.day, steps: f.steps + 1 };
    }
    fwd.set(id, best);
  }
  const bwd = new Map<string, { day: number | null; steps: number }>();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i];
    const d = dayOf(id);
    if (d !== null) { bwd.set(id, { day: d, steps: 0 }); continue; }
    let best = { day: null as number | null, steps: 0 };
    for (const s of graph.succs.get(id)!) {
      const b = bwd.get(s)!;
      if (b.day === null) continue;
      if (best.day === null || b.day < best.day || (b.day === best.day && b.steps + 1 > best.steps)) best = { day: b.day, steps: b.steps + 1 };
    }
    bwd.set(id, best);
  }
  const room = new Map<string, number>();
  for (const id of order) {
    const f = fwd.get(id)!;
    const b = bwd.get(id)!;
    if (dayOf(id) !== null || f.day === null || b.day === null) continue;
    const key = `${f.day}|${b.day}`;
    room.set(key, Math.max(room.get(key) ?? 0, (f.steps + b.steps) * (CARD_W + H_GAP)));
  }
  return room;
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

export function layoutTimeline(input: LayoutInput): LayoutResult {
  const { graph, dayOf, pxPerDay, autoLayout, manual } = input;
  const align: AxisAlign = input.axisAlign ?? 'middle';
  const order = topoOrder(graph);
  const days = graph.ids.map(dayOf).filter((d): d is number => d !== null);
  const scale = makeTimeScale(days, pxPerDay, input.scaleMode ?? 'compact', undatedRoom(graph, order, dayOf));
  const axisHalf = input.axisHalf ?? AXIS_HALF;
  const originDay = scale.originDay;
  const hasDates = days.length > 0;
  const autoX = computeX(input, order, scale);

  // "Held" entries keep their own spot: everything placed by hand in manual mode, and in
  // auto mode the entries excluded from auto-arrange (pinned) plus loose, unconnected
  // entries that were put somewhere on purpose.
  const isLoose = (id: string) => !graph.preds.get(id)!.length && !graph.succs.get(id)!.length;
  const held = (id: string) => {
    const m = manual[id];
    if (!m) return false;
    return !autoLayout || !!m.pinned || isLoose(id);
  };

  // x in order: held entries from their spot or date, the rest from auto placement; never left of a predecessor.
  const xs = new Map<string, number>();
  for (const id of order) {
    const dated = dayOf(id) !== null;
    let x = held(id) && !dated ? scale.dayToX(manual[id].tDay) : autoX.get(id)!;
    for (const p of graph.preds.get(id)!) {
      const px = xs.get(p);
      if (px !== undefined && x < px + MIN_ORDER_GAP) x = px + MIN_ORDER_GAP;
    }
    xs.set(id, x);
  }
  // Undated held entries must also stay left of dated successors.
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i];
    if (!held(id) || dayOf(id) !== null) continue;
    for (const sId of graph.succs.get(id)!) {
      if (dayOf(sId) === null) continue;
      const sx = xs.get(sId)!;
      if (xs.get(id)! > sx - MIN_ORDER_GAP) {
        const lower = Math.max(-Infinity, ...graph.preds.get(id)!.map((q) => xs.get(q)! + MIN_ORDER_GAP));
        xs.set(id, Math.max(lower, sx - MIN_ORDER_GAP));
      }
    }
  }

  // Lanes. Held entries claim their lane first; the rest are packed around them.
  const occupied = new Map<number, [number, number][]>();
  const occupy = (lane: number, x: number) => {
    if (!occupied.has(lane)) occupied.set(lane, []);
    occupied.get(lane)!.push([x, x + CARD_W + H_GAP]);
  };
  const free = (lane: number, x: number) =>
    !(occupied.get(lane) ?? []).some(([a, b]) => x < b - 0.5 && x + CARD_W + H_GAP > a + 0.5);
  const lanes = new Map<string, number>();
  // Cards that keep their own spot go first, left to right. One that would land on another
  // (e.g. after the axis moved to the top) moves to the nearest free row instead.
  const touching = (lane: number, x: number) => (occupied.get(lane) ?? []).some(([a]) => Math.abs(a - x) < CARD_W + 8);
  const heldIds = order.filter(held).sort((a, b) => xs.get(a)! - xs.get(b)!);
  for (const id of heldIds) {
    const x = xs.get(id)!;
    const want = mirrorLane(manual[id].lane, align);
    let lane = want;
    if (touching(lane, x)) {
      for (let k = 1; k < 2000; k++) {
        if (allowed(want + k, align) && !touching(want + k, x)) { lane = want + k; break; }
        if (allowed(want - k, align) && !touching(want - k, x)) { lane = want - k; break; }
      }
    }
    lanes.set(id, lane);
    occupy(lane, x);
  }
  const rank = new Map(order.map((id, i) => [id, i]));
  const sorted = order.filter((id) => !held(id)).sort((a, b) => xs.get(a)! - xs.get(b)! || rank.get(a)! - rank.get(b)!);
  const parentLaneTaken = new Set<string>();
  const rootLane = align === 'bottom' ? -1 : 0;
  for (const id of sorted) {
    const x = xs.get(id)!;
    const primary = graph.preds.get(id)!.find((p) => lanes.has(p));
    let preferred = rootLane;
    let avoid: number | null = null;
    if (primary !== undefined) {
      preferred = lanes.get(primary)!;
      if (parentLaneTaken.has(primary)) avoid = preferred;
    }
    const ok = (l: number) => allowed(l, align) && l !== avoid && free(l, x);
    let lane = preferred;
    if (!ok(lane)) {
      for (let k = 1; k < 2000; k++) {
        if (ok(preferred + k)) { lane = preferred + k; break; }
        if (ok(preferred - k)) { lane = preferred - k; break; }
      }
    }
    if (primary !== undefined && lane === lanes.get(primary)) parentLaneTaken.add(primary);
    lanes.set(id, lane);
    occupy(lane, x);
  }

  const pos = new Map<string, NodePos>();
  for (const id of order) {
    const lane = lanes.get(id)!;
    pos.set(id, { x: xs.get(id)!, y: laneToY(lane, axisHalf), lane, dated: dayOf(id) !== null, held: held(id), pinned: !!manual[id]?.pinned });
  }
  return { pos, originDay, hasDates, scale };
}
