// Entry categories and grouping for the entry list.
//
// Each entry can have a user category. Entries without one are grouped by era: their own
// date's era, or for undated entries the era of the nearest dated entry before them on the
// timeline (or after, if nothing before is dated).

import { systemOf } from './cal/system';
import { buildGraph, topoOrder } from './graph';
import { type Entry, isTimeTag, type Project } from './model';
import { dayOfFn, type OpResult } from './ops';

export interface EraInfo {
  /** era name, '' when the date falls before every era, null when nothing nearby is dated */
  era: string | null;
  inferred: boolean;
}

export function entryEras(p: Project): Map<string, EraInfo> {
  const dayOf = dayOfFn(p);
  const g = buildGraph(Object.keys(p.entries), p.links);
  const order = topoOrder(g);
  const sys = systemOf(p);
  const calId = sys.pick(p.view.calendar);
  const eng = sys.engine(calId)!;
  // eras of the viewing calendar
  const eraOfDay = (d: number) => (eng.ok && !eng.isCount ? eng.eraAt(Math.floor(sys.local(calId, d)))?.name ?? '' : '');
  const out = new Map<string, EraInfo>();
  const fwd = new Map<string, string | null>();
  for (const id of order) {
    const d = dayOf(id);
    if (d !== null) fwd.set(id, eraOfDay(d));
    else {
      let best: string | null = null;
      for (const q of g.preds.get(id)!) if (fwd.get(q) !== null && fwd.get(q) !== undefined) best = fwd.get(q)!;
      fwd.set(id, best);
    }
  }
  const bwd = new Map<string, string | null>();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i];
    const d = dayOf(id);
    if (d !== null) bwd.set(id, eraOfDay(d));
    else {
      let best: string | null = null;
      for (const q of g.succs.get(id)!) if (bwd.get(q) !== null && bwd.get(q) !== undefined) best = bwd.get(q)!;
      bwd.set(id, best);
    }
  }
  for (const id of order) {
    if (dayOf(id) !== null) out.set(id, { era: fwd.get(id)!, inferred: false });
    else {
      const e = fwd.get(id) ?? bwd.get(id) ?? null;
      out.set(id, { era: e, inferred: e !== null });
    }
  }
  return out;
}

export interface Group {
  key: string;
  label: string;
  /** a user category (entries can be dropped onto it) */
  category?: string;
  /** an era group in category mode (dropping here clears the category) */
  eraFallback?: boolean;
  ids: string[];
}

export const GROUP_MODES = [
  { id: 'category', label: 'Category' },
  { id: 'era', label: 'Era' },
  { id: 'type', label: 'Type' },
  { id: 'none', label: 'Timeline order' },
] as const;

/** Group entries (given in timeline order) for the entry list. */
export function groupEntries(p: Project, order: string[], mode: string): Group[] {
  const entries = order.map((id) => p.entries[id]).filter((e): e is Entry => !!e);
  if (mode === 'none') return [{ key: 'all', label: 'All entries', ids: entries.map((e) => e.id) }];
  if (mode === 'type') {
    const labels: Record<Entry['type'], string> = { scene: 'Scenes', lore: 'Lore', map: 'Maps' };
    return (['scene', 'lore', 'map'] as const)
      .map((t) => ({ key: `type:${t}`, label: labels[t], ids: entries.filter((e) => e.type === t).map((e) => e.id) }))
      .filter((g) => g.ids.length);
  }
  if (mode.startsWith('tag:')) {
    const type = mode.slice(4);
    const groups = new Map<string, string[]>();
    const none: string[] = [];
    for (const e of entries) {
      const vals = e.tags.filter((t) => t.type === type && !isTimeTag(t)).map((t) => t.value);
      if (!vals.length) none.push(e.id);
      for (const v of new Set(vals)) groups.set(v, [...(groups.get(v) ?? []), e.id]);
    }
    const list: Group[] = [...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([v, ids]) => ({ key: `tag:${type}:${v}`, label: v, ids }));
    if (none.length) list.push({ key: `tag:${type}:`, label: `No ${type}`, ids: none });
    return list;
  }
  // era, or category with era as the fallback
  const eras = entryEras(p);
  const byEra = new Map<string, string[]>();
  const undated: string[] = [];
  const byCat = new Map<string, string[]>();
  for (const e of entries) {
    if (mode === 'category' && e.category) {
      byCat.set(e.category, [...(byCat.get(e.category) ?? []), e.id]);
      continue;
    }
    const info = eras.get(e.id);
    if (!info || info.era === null) undated.push(e.id);
    else byEra.set(info.era, [...(byEra.get(info.era) ?? []), e.id]);
  }
  const groups: Group[] = [];
  if (mode === 'category') for (const c of p.categories) groups.push({ key: `cat:${c}`, label: c, category: c, ids: byCat.get(c) ?? [] });
  const sys = systemOf(p);
  const eng = sys.engine(sys.pick(p.view.calendar))!;
  const eraList = eng.ok && !eng.isCount ? eng.sortedEras() : [];
  const noEras = !eraList.length;
  if (byEra.has('')) groups.push({ key: 'era:', label: noEras ? 'Dated' : 'Before the first era', eraFallback: true, ids: byEra.get('')! });
  for (const era of eraList)
    if (byEra.has(era.name)) groups.push({ key: `era:${era.name}`, label: era.name, eraFallback: true, ids: byEra.get(era.name)! });
  if (undated.length) groups.push({ key: 'era:?', label: 'Undated', eraFallback: true, ids: undated });
  return groups;
}

// ---- category edits ----------------------------------------------------------

const clean = (s: string) => s.trim().replace(/\s+/g, ' ');

export function addCategory(p: Project, name: string): OpResult {
  const n = clean(name);
  if (!n) return { ok: false, reason: 'A category needs a name.' };
  if (p.categories.some((c) => c.toLowerCase() === n.toLowerCase())) return { ok: false, reason: `There is already a category called “${n}”.` };
  return { ok: true, project: { ...p, categories: [...p.categories, n] } };
}

export function renameCategory(p: Project, from: string, to: string): OpResult {
  const n = clean(to);
  if (!n) return { ok: false, reason: 'A category needs a name.' };
  if (n !== from && p.categories.some((c) => c.toLowerCase() === n.toLowerCase())) return { ok: false, reason: `There is already a category called “${n}”.` };
  const entries = { ...p.entries };
  for (const [id, e] of Object.entries(entries)) if (e.category === from) entries[id] = { ...e, category: n };
  return { ok: true, project: { ...p, entries, categories: p.categories.map((c) => (c === from ? n : c)) } };
}

/** Remove a category; its entries go back to being grouped by era. */
export function deleteCategory(p: Project, name: string): OpResult {
  const entries = { ...p.entries };
  for (const [id, e] of Object.entries(entries))
    if (e.category === name) {
      const { category: _drop, ...rest } = e;
      entries[id] = rest;
    }
  return { ok: true, project: { ...p, entries, categories: p.categories.filter((c) => c !== name) } };
}

export function moveCategory(p: Project, name: string, dir: -1 | 1): OpResult {
  const i = p.categories.indexOf(name);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= p.categories.length) return { ok: true, project: p };
  const cats = [...p.categories];
  [cats[i], cats[j]] = [cats[j], cats[i]];
  return { ok: true, project: { ...p, categories: cats } };
}

/** Put entries in a category (null = back to their era). Creates the category if needed. */
export function setCategory(p: Project, ids: string[], category: string | null): OpResult {
  let next = p;
  const n = category === null ? null : clean(category);
  if (n && !next.categories.includes(n)) {
    const r = addCategory(next, n);
    if (!r.ok) return r;
    next = r.project;
  }
  const entries = { ...next.entries };
  const now = new Date().toISOString();
  for (const id of ids) {
    const e = entries[id];
    if (!e) continue;
    if (n) entries[id] = { ...e, category: n, updated: now };
    else {
      const { category: _drop, ...rest } = e;
      entries[id] = { ...rest, updated: now };
    }
  }
  return { ok: true, project: { ...next, entries } };
}
