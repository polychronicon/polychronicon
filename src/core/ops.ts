// Pure editing operations on a Project. Each returns a new Project (or an error).

import { changeLinks } from './aside';
import { buildGraph, canConnect, type Check } from './graph';
import { systemOf } from './cal/system';
import { removeFromNovels } from './novel';
import { type Meant, type Entry, type EntryType, isTimeTag, type Link, makeId, newEntry, type Project, startsOnTimeline, type Tag } from './model';

export type OpResult = { ok: true; project: Project; id?: string } | { ok: false; reason: string };

export function dayOfFn(p: Project) {
  const cache = new Map<string, number | null>();
  return (id: string): number | null => {
    if (cache.has(id)) return cache.get(id)!;
    const e = p.entries[id];
    const d = e ? (systemOf(p).entryDate(e)?.day ?? null) : null;
    cache.set(id, d);
    return d;
  };
}

export const nameOfFn = (p: Project) => (id: string) => p.entries[id]?.title || 'Untitled';

export function graphOf(p: Project) {
  return buildGraph(Object.keys(p.entries), p.links);
}

/** The project without some of what the writer said is meant. */
export function withoutMeant(p: Project, drop: (m: Meant) => boolean): Project {
  if (!p.meant?.some(drop)) return p;
  const { meant, ...rest } = p;
  const left = meant.filter((m) => !drop(m));
  return left.length ? { ...rest, meant: left } : rest;
}

function touch(e: Entry): Entry {
  return { ...e, updated: new Date().toISOString() };
}

function withEntry(p: Project, e: Entry): Project {
  return { ...p, entries: { ...p.entries, [e.id]: e } };
}

/** A new entry of a type; it starts off the timeline when the project says so for that type. */
export function typedEntry(p: Project, title: string, type: EntryType = 'scene'): Entry {
  const e = newEntry(title, type);
  if (!startsOnTimeline(p, type)) e.hidden = true;
  return e;
}

export function addEntry(p: Project, title = 'New entry', type: EntryType = 'scene'): OpResult {
  const e = typedEntry(p, title, type);
  return { ok: true, project: withEntry(p, e), id: e.id };
}

/** New entry directly after `afterId`, taking over its outgoing connections (inserted in sequence). */
export function addNext(p: Project, afterId: string, title = 'Next'): OpResult {
  const e = newEntry(title, p.entries[afterId]?.type ?? 'scene');
  const next = changeLinks(withEntry(p, e), (l) => (l.source === afterId ? { ...l, source: e.id } : l));
  next.links.push({ id: makeId('l'), source: afterId, target: e.id, note: '' });
  return { ok: true, project: next, id: e.id };
}

/** New entry after `fromId` on its own branch (existing connections untouched). */
export function addBranch(p: Project, fromId: string, title = 'Branch'): OpResult {
  const e = newEntry(title, p.entries[fromId]?.type ?? 'scene');
  const links = [...p.links, { id: makeId('l'), source: fromId, target: e.id, note: '' }];
  return { ok: true, project: { ...withEntry(p, e), links }, id: e.id };
}

/** New entry simultaneous with `withId`: same predecessors, same successors, same date. */
export function addParallel(p: Project, withId: string, title = 'Meanwhile'): OpResult {
  const src = p.entries[withId];
  const e = newEntry(title, src?.type ?? 'scene');
  e.tags = (src?.tags ?? []).filter(isTimeTag).map((t) => ({ ...t }));
  const links = [...p.links];
  for (const l of p.links) {
    if (l.target === withId) links.push({ id: makeId('l'), source: l.source, target: e.id, note: '' });
    if (l.source === withId) links.push({ id: makeId('l'), source: e.id, target: l.target, note: '' });
  }
  return { ok: true, project: { ...withEntry(p, e), links }, id: e.id };
}

export function updateEntry(p: Project, id: string, patch: Partial<Omit<Entry, 'id' | 'tags'>>): OpResult {
  const e = p.entries[id];
  if (!e) return { ok: false, reason: 'That entry no longer exists.' };
  return { ok: true, project: withEntry(p, touch({ ...e, ...patch })) };
}

/** Replace tags. A date that can't be read, or that goes against the connections, stays as it is written, and is a mistake (mistakes.ts). */
export function setTags(p: Project, id: string, tags: Tag[]): OpResult {
  const e = p.entries[id];
  if (!e) return { ok: false, reason: 'That entry no longer exists.' };
  return { ok: true, project: withEntry(p, touch({ ...e, tags })) };
}

/** Delete an entry, also from every novel. Its predecessors are joined to its successors so the line of events stays unbroken, also against the dates. */
export function deleteEntry(p: Project, id: string): OpResult {
  if (!p.entries[id]) return { ok: false, reason: 'That entry no longer exists.' };
  const entries = { ...p.entries };
  delete entries[id];
  const ins = p.links.filter((l) => l.target === id);
  const outs = p.links.filter((l) => l.source === id);
  let next: Project = { ...changeLinks(p, (l) => (l.source === id || l.target === id ? null : l)), entries };
  const manual = { ...next.manual };
  delete manual[id];
  next = { ...withoutMeant(next, (m) => m.on.includes(id)), manual, novels: removeFromNovels(p.novels, [id]) };
  for (const i of ins)
    for (const o of outs) {
      const r = connect(next, i.source, o.target);
      if (r.ok) next = r.project;
    }
  return { ok: true, project: next };
}

export function checkConnect(p: Project, source: string, target: string): Check {
  return canConnect(graphOf(p), p.links, source, target, nameOfFn(p));
}

export function connect(p: Project, source: string, target: string, note = ''): OpResult {
  const c = checkConnect(p, source, target);
  if (!c.ok) return c;
  const link: Link = { id: makeId('l'), source, target, note };
  return { ok: true, project: { ...p, links: [...p.links, link] }, id: link.id };
}

/**
 * Put the entry `id` in the middle of a connection, which goes from A to B: then A leads to it, and it leads to B. The old connection
 * becomes the one from A, with all that it holds; where that one is there already, its note gets the old one below it.
 */
export function putBetween(p: Project, linkId: string, id: string): OpResult {
  const old = p.links.find((l) => l.id === linkId);
  if (!old) return { ok: false, reason: 'That connection no longer exists.' };
  const { source, target } = old;
  if (id === source || id === target) return { ok: true, project: p };
  const rest = { ...p, links: p.links.filter((l) => l !== old) };
  const has = (a: string, b: string) => rest.links.find((l) => l.source === a && l.target === b);
  const first = has(source, id);
  const second = has(id, target);
  // the old connection is left out: the two new ones take its place
  for (const [there, a, b] of [[first, source, id], [second, id, target]] as const) {
    const c: Check = there ? { ok: true } : checkConnect(rest, a, b);
    if (!c.ok) return c;
  }
  const note = [first?.note, old.note].filter((n) => n?.trim()).join('\n\n');
  const links = p.links.flatMap((l) => (l === old ? (first ? [] : [{ ...old, target: id }]) : l === first && old.note.trim() ? [{ ...l, note }] : [l]));
  if (!second) links.push({ id: makeId('l'), source: id, target, note: '' });
  return { ok: true, project: { ...p, links } };
}

export function disconnect(p: Project, linkId: string): OpResult {
  return { ok: true, project: { ...p, links: p.links.filter((l) => l.id !== linkId) } };
}

export function setLinkNote(p: Project, linkId: string, note: string): OpResult {
  return { ok: true, project: { ...p, links: p.links.map((l) => (l.id === linkId ? { ...l, note } : l)) } };
}
