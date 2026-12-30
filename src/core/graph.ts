// Ordering rules for the timeline graph. Connections never run in a circle. They can run back in time: that is a mistake, which
// mistakes.ts finds.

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

export interface Nearest {
  day: number;
  id: string;
}

/**
 * For every entry the date before it that counts, `at`: its own, or else the latest of those that the entries before it have. And the
 * other way round, `to`: its own, or else the earliest of what follows. Both stop at the nearest entry with a date.
 */
export function nearestDates(g: Graph, dayOf: DayOf, order = topoOrder(g)): { at: Map<string, Nearest | null>; to: Map<string, Nearest | null> } {
  const pass = (ids: string[], next: Map<string, string[]>, better: (a: number, b: number) => boolean) => {
    const out = new Map<string, Nearest | null>();
    for (const id of ids) {
      const day = dayOf(id);
      let best: Nearest | null = day === null ? null : { day, id };
      if (day === null)
        for (const n of next.get(id)!) {
          const x = out.get(n);
          if (x && (!best || better(x.day, best.day))) best = x;
        }
      out.set(id, best);
    }
    return out;
  };
  return { at: pass(order, g.preds, (a, b) => a > b), to: pass([...order].reverse(), g.succs, (a, b) => a < b) };
}

/** The latest date just before `id`, past entries without one. */
export function latestUpstream(g: Graph, id: string, dayOf: DayOf, includeSelf = true): Nearest | null {
  return nearest(g.preds, id, dayOf, includeSelf, (a, b) => a > b);
}

/** The earliest date just after `id`, past entries without one. */
export function earliestDownstream(g: Graph, id: string, dayOf: DayOf, includeSelf = true): Nearest | null {
  return nearest(g.succs, id, dayOf, includeSelf, (a, b) => a < b);
}

function nearest(next: Map<string, string[]>, id: string, dayOf: DayOf, includeSelf: boolean, better: (a: number, b: number) => boolean): Nearest | null {
  let best: Nearest | null = null;
  const seen = new Set<string>();
  const stack = includeSelf ? [id] : [...(next.get(id) ?? [])];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    const d = dayOf(n);
    if (d === null) stack.push(...(next.get(n) ?? []));
    else if (!best || better(d, best.day)) best = { day: d, id: n };
  }
  return best;
}

export type Check = { ok: true } | { ok: false; reason: string; conflictId?: string };

/** May these be connected? A date never stands in the way: see `orderReason` in mistakes.ts. */
export function canConnect(g: Graph, links: Link[], source: string, target: string, nameOf: (id: string) => string): Check {
  if (source === target) return { ok: false, reason: 'An entry cannot connect to itself.' };
  if (links.some((l) => l.source === source && l.target === target)) return { ok: false, reason: 'These entries are already connected.' };
  if (reachable(g, target, source)) return { ok: false, reason: `“${nameOf(target)}” already comes before “${nameOf(source)}”, so this connection would close a circle.` };
  return { ok: true };
}

/** Does the date `day` of the entry `id` fit the connections? Asked only when a split is redone; other dates are taken as they are. */
export function canSetDay(g: Graph, id: string, day: number | null, dayOf: DayOf, nameOf: (id: string) => string): Check {
  if (day === null) return { ok: true };
  const up = latestUpstream(g, id, dayOf, false);
  if (up && up.day > day) return { ok: false, reason: `That is earlier than “${nameOf(up.id)}”, which comes before it.`, conflictId: up.id };
  const down = earliestDownstream(g, id, dayOf, false);
  if (down && down.day < day) return { ok: false, reason: `That is later than “${nameOf(down.id)}”, which comes after it.`, conflictId: down.id };
  return { ok: true };
}
