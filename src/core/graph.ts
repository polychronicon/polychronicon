// Ordering rules for the timeline graph. Connections always point forward in
// logical order: no cycles, and never backwards in time.

import type { Link } from './model';

export interface Graph {
  ids: string[];
  preds: Map<string, string[]>;
  succs: Map<string, string[]>;
}

export function buildGraph(ids: string[], links: Link[]): Graph {
  const preds = new Map<string, string[]>();
  const succs = new Map<string, string[]>();
  for (const id of ids) {
    preds.set(id, []);
    succs.set(id, []);
  }
  for (const l of links) {
    if (!preds.has(l.target) || !succs.has(l.source)) continue;
    succs.get(l.source)!.push(l.target);
    preds.get(l.target)!.push(l.source);
  }
  return { ids, preds, succs };
}

/** Kahn topological sort. Nodes stuck in a cycle (should never happen) are appended at the end. */
export function topoOrder(g: Graph): string[] {
  const indeg = new Map<string, number>();
  for (const id of g.ids) indeg.set(id, g.preds.get(id)!.length);
  const queue = g.ids.filter((id) => indeg.get(id) === 0);
  const out: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    out.push(id);
    for (const s of g.succs.get(id)!) {
      indeg.set(s, indeg.get(s)! - 1);
      if (indeg.get(s) === 0) queue.push(s);
    }
  }
  if (out.length < g.ids.length) for (const id of g.ids) if (!out.includes(id)) out.push(id);
  return out;
}

export function reachable(g: Graph, from: string, to: string): boolean {
  const seen = new Set<string>([from]);
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === to) return true;
    for (const s of g.succs.get(id) ?? []) if (!seen.has(s)) {
      seen.add(s);
      stack.push(s);
    }
  }
  return false;
}

/**
 * The connections that would close a circle, as a file can hold them after something was changed while the file of an entry
 * was missing. New ones are added at the end, so the newest stay and an older one is left out.
 */
export function inCircles(ids: string[], links: Link[]): Set<Link> {
  const out = new Set<Link>();
  const rank = new Map(topoOrder(buildGraph(ids, links)).map((id, i) => [id, i]));
  if (links.every((l) => rank.get(l.source)! < rank.get(l.target)!)) return out;
  const g = buildGraph(ids, []);
  for (const l of [...links].reverse()) {
    if (reachable(g, l.target, l.source)) out.add(l);
    else g.succs.get(l.source)!.push(l.target);
  }
  return out;
}

type DayOf = (id: string) => number | null;

/** Latest dated day among `id` and everything before it. */
export function latestUpstream(g: Graph, id: string, dayOf: DayOf, includeSelf = true): { day: number; id: string } | null {
  let best: { day: number; id: string } | null = null;
  const seen = new Set<string>();
  const stack = includeSelf ? [id] : [...(g.preds.get(id) ?? [])];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    const d = dayOf(n);
    if (d !== null) {
      if (!best || d > best.day) best = { day: d, id: n };
      continue; // anything earlier is already <= this by invariant
    }
    stack.push(...(g.preds.get(n) ?? []));
  }
  return best;
}

/** Earliest dated day among `id` and everything after it. */
export function earliestDownstream(g: Graph, id: string, dayOf: DayOf, includeSelf = true): { day: number; id: string } | null {
  let best: { day: number; id: string } | null = null;
  const seen = new Set<string>();
  const stack = includeSelf ? [id] : [...(g.succs.get(id) ?? [])];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    const d = dayOf(n);
    if (d !== null) {
      if (!best || d < best.day) best = { day: d, id: n };
      continue;
    }
    stack.push(...(g.succs.get(n) ?? []));
  }
  return best;
}

export type Check = { ok: true } | { ok: false; reason: string; conflictId?: string };

export function canConnect(g: Graph, links: Link[], source: string, target: string, dayOf: DayOf, nameOf: (id: string) => string): Check {
  if (source === target) return { ok: false, reason: 'An entry cannot connect to itself.' };
  if (links.some((l) => l.source === source && l.target === target)) return { ok: false, reason: 'These entries are already connected.' };
  if (reachable(g, target, source))
    return { ok: false, reason: `“${nameOf(target)}” already comes before “${nameOf(source)}”, so this connection would run backwards.` };
  const up = latestUpstream(g, source, dayOf);
  const down = earliestDownstream(g, target, dayOf);
  if (up && down && up.day > down.day) {
    const via = (up.id !== source || down.id !== target) ? ` (via “${nameOf(up.id)}” → “${nameOf(down.id)}”)` : '';
    return { ok: false, reason: `This would put a later date before an earlier one${via}.`, conflictId: down.id };
  }
  return { ok: true };
}

/** May entry `id` be given date `day` without breaking order with its connections? */
export function canSetDay(g: Graph, id: string, day: number | null, dayOf: DayOf, nameOf: (id: string) => string): Check {
  if (day === null) return { ok: true };
  const up = latestUpstream(g, id, dayOf, false);
  if (up && up.day > day) return { ok: false, reason: `That is earlier than “${nameOf(up.id)}”, which comes before it.`, conflictId: up.id };
  const down = earliestDownstream(g, id, dayOf, false);
  if (down && down.day < day) return { ok: false, reason: `That is later than “${nameOf(down.id)}”, which comes after it.`, conflictId: down.id };
  return { ok: true };
}
