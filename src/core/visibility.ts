// Which entries appear on the timeline. Hidden entries keep their place in the story's
// order: the cards on either side of a hidden one are joined by a "bridge", so the
// layout still keeps them in order (drawn as a dashed line).

import type { Link, Project } from './model';

export interface Bridge {
  id: string;
  source: string;
  target: string;
  /** hidden entries skipped on the shortest way between them */
  hidden: number;
}

export interface TimelineView {
  visible: string[];
  links: Link[];
  bridges: Bridge[];
}

/** The connections that a dashed line stands for: all that lead from its one card to the other past hidden entries only. */
export function linksBehind(p: Pick<Project, 'entries' | 'links'>, b: Bridge): string[] {
  const hidden = (id: string) => !!p.entries[id]?.hidden;
  const reach = (from: string, next: (id: string) => string[]) => {
    const seen = new Set([from]);
    for (const id of seen) for (const n of next(id)) if (hidden(n)) seen.add(n);
    return seen;
  };
  const after = reach(b.source, (id) => p.links.flatMap((l) => (l.source === id ? [l.target] : [])));
  const before = reach(b.target, (id) => p.links.flatMap((l) => (l.target === id ? [l.source] : [])));
  return p.links.filter((l) => after.has(l.source) && before.has(l.target)).map((l) => l.id);
}

let last: { entries: Project['entries']; links: Project['links']; view: TimelineView } | null = null;

export function timelineView(p: Pick<Project, 'entries' | 'links'>): TimelineView {
  if (last && last.entries === p.entries && last.links === p.links) return last.view;
  const shown = (id: string) => !!p.entries[id] && !p.entries[id].hidden;
  // In the order in which they were made. The order in `entries` changes when a project is opened again, and cards with the same date
  // would change places.
  const made = (id: string) => `${p.entries[id].created} ${id}`;
  const visible = Object.keys(p.entries).filter(shown).sort((a, b) => (made(a) < made(b) ? -1 : 1));
  const links = p.links.filter((l) => shown(l.source) && shown(l.target));
  const succ = new Map<string, string[]>();
  for (const l of p.links) {
    if (!p.entries[l.source] || !p.entries[l.target]) continue;
    if (!succ.has(l.source)) succ.set(l.source, []);
    succ.get(l.source)!.push(l.target);
  }
  const direct = new Set(links.map((l) => `${l.source}>${l.target}`));
  const bridges: Bridge[] = [];
  for (const s of visible) {
    // breadth-first through hidden entries only
    const seen = new Set<string>();
    let frontier = (succ.get(s) ?? []).filter((t) => !shown(t)).map((t) => ({ id: t, depth: 1 }));
    const found = new Map<string, number>();
    while (frontier.length) {
      const next: { id: string; depth: number }[] = [];
      for (const { id, depth } of frontier) {
        if (seen.has(id)) continue;
        seen.add(id);
        for (const t of succ.get(id) ?? []) {
          if (shown(t)) {
            if (!found.has(t)) found.set(t, depth);
          } else next.push({ id: t, depth: depth + 1 });
        }
      }
      frontier = next;
    }
    for (const [t, depth] of found) if (t !== s && !direct.has(`${s}>${t}`)) bridges.push({ id: `bridge:${s}>${t}`, source: s, target: t, hidden: depth });
  }
  const view = { visible, links, bridges };
  last = { entries: p.entries, links: p.links, view };
  return view;
}
