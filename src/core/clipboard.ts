// Copy and paste of entries (with the connections between them).
//
// The clipboard holds plain JSON so a copy can be pasted into another project, or even
// survive a restart. Plain text from elsewhere pastes as a new entry.

import { dateGroups, systemOf } from './cal/system';
import { carryDate, type OwnDate, ownDate } from './dates';
import { ROW_H } from './layout';
import { remapLinks } from './links';
import { type Entry, isTimeTag, makeId, type ManualPos, newEntry, type Project, readType, type Tag } from './model';
import { isFormat } from './oldName';
import { connect, type OpResult } from './ops';

export const CLIP_FORMAT = 'polychronicon-clipboard';

export interface ClipEntry {
  key: string;
  title: string;
  type: Entry['type'];
  image?: string;
  category?: string;
  tags: Tag[];
  /** the dates in `tags` that can be read, by the id of their calendar: another project can read the same tags in another way */
  own?: Record<string, OwnDate>;
  body: string;
  extra?: Record<string, unknown>;
  /** the entry's id where it was copied from, so links between copied entries follow the copies */
  src?: string;
  /** position relative to the leftmost copied entry (canvas px and lanes) */
  dx: number;
  dlane: number;
  /** in free placement: how far it is below the leftmost one, in px */
  dy?: number;
  /** it stands off its date, and so does a copy */
  offDate?: true;
}

export interface Clip {
  format: typeof CLIP_FORMAT;
  version: 1;
  sourceRoot: string;
  entries: ClipEntry[];
  links: { from: string; to: string; note: string }[];
  /** names of the calendars dates were written in (id → name), to remap them in another project */
  calendars?: Record<string, string>;
}

export function copyEntries(
  p: Project,
  ids: string[],
  /** `y` only in free placement */
  pos: Map<string, { x: number; lane: number; y?: number }>,
  sourceRoot: string,
): Clip | null {
  const list = ids.filter((id) => p.entries[id]);
  if (!list.length) return null;
  list.sort((a, b) => (pos.get(a)?.x ?? 0) - (pos.get(b)?.x ?? 0) || (pos.get(a)?.lane ?? 0) - (pos.get(b)?.lane ?? 0));
  const base: { x: number; lane: number; y?: number } = pos.get(list[0]) ?? { x: 0, lane: 0 };
  const sys = systemOf(p);
  const keys = new Map(list.map((id, i) => [id, `k${i}`]));
  const entries: ClipEntry[] = list.map((id) => {
    const e = p.entries[id];
    const q = pos.get(id) ?? base;
    const c: ClipEntry = {
      key: keys.get(id)!,
      title: e.title,
      type: e.type,
      // dates in the main calendar are written with its id, so they survive a paste elsewhere
      tags: e.tags.map((t) => (isTimeTag(t) && !t.calendar && p.calendars[0] ? { ...t, calendar: p.calendars[0].id } : { ...t })),
      body: e.body,
      src: id,
      dx: q.x - base.x,
      dlane: q.lane - base.lane,
    };
    if (q.y !== undefined && base.y !== undefined) {
      c.dy = q.y - base.y;
      c.dlane = Math.round(c.dy / ROW_H);
    }
    const own = dateGroups(e.tags, sys.mainId).flatMap((g) => {
      const eng = sys.engine(g.calendar);
      const date = eng && ownDate(eng, g.tags);
      return date ? [[g.calendar, date] as const] : [];
    });
    if (own.length) c.own = Object.fromEntries(own);
    if (p.manual[id]?.offDate) c.offDate = true;
    if (e.image) c.image = e.image;
    if (e.category) c.category = e.category;
    if (e.extra) c.extra = structuredClone(e.extra);
    return c;
  });
  const links = p.links
    .filter((l) => keys.has(l.source) && keys.has(l.target))
    .map((l) => ({ from: keys.get(l.source)!, to: keys.get(l.target)!, note: l.note }));
  const calendars: Record<string, string> = {};
  for (const c of p.calendars) calendars[c.id] = c.name;
  return { format: CLIP_FORMAT, version: 1, sourceRoot, entries, links, calendars };
}

export function serializeClip(c: Clip): string {
  return JSON.stringify(c);
}

/** Our own clipboard data, or plain text turned into a single entry, or null. */
export function parseClip(text: string | null | undefined): Clip | null {
  if (!text || !text.trim()) return null;
  try {
    const j = JSON.parse(text);
    if (j && isFormat(j.format, CLIP_FORMAT) && Array.isArray(j.entries)) return { ...j, format: CLIP_FORMAT, entries: j.entries.map((e: ClipEntry) => ({ ...e, type: readType(e.type) })) };
  } catch {
    /* not ours */
  }
  return textToClip(text);
}

export function textToClip(text: string): Clip | null {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const first = lines.findIndex((l) => l.trim());
  if (first < 0) return null;
  let title = lines[first].trim().replace(/^#+\s*/, '');
  if (title.length > 120) title = title.slice(0, 117) + '…';
  const body = lines.slice(first + 1).join('\n').replace(/^\n+/, '');
  return {
    format: CLIP_FORMAT,
    version: 1,
    sourceRoot: '',
    entries: [{ key: 'k0', title, type: 'scene', tags: [], body, dx: 0, dlane: 0 }],
    links: [],
  };
}

export interface PasteOptions {
  /** connect this entry to the first entries of the pasted group */
  after?: string;
  /** where to put the group: canvas x of its leftmost entry and its lane; and `y` in free placement */
  at?: { x: number; lane: number; y?: number };
  /** the place at a canvas x. Without it only the free place is known, and `keepPlaces` finds the other. */
  placeAt?: (x: number) => Pick<ManualPos, 'tDay' | 'dx'>;
  /** image paths to swap (when pasting into another project) */
  imageMap?: Record<string, string | null>;
}

export type PasteResult = (OpResult & { ok: true; ids: string[]; skipped: string[] }) | { ok: false; reason: string };

/** A date's calendar in the target project: same id, else a calendar with the same name. When neither
 *  exists the reference is kept, so the entry shows the date as unplaceable instead of silently moving it. */
function remapCalendar(p: Project, clip: Clip, t: Tag): Tag {
  if (!t.calendar) return { ...t };
  const main = p.calendars[0]?.id;
  let id = t.calendar;
  if (!p.calendars.some((c) => c.id === id)) {
    const name = clip.calendars?.[id];
    id = p.calendars.find((c) => name !== undefined && c.name === name)?.id ?? id;
  }
  const out: Tag = { type: t.type, value: t.value };
  if (id && id !== main) out.calendar = id;
  if (t.entry) out.entry = t.entry;
  if (t.era) out.era = t.era;
  if (t.typed) out.typed = true;
  return out;
}

/** The tags of a copied entry for this project. Its dates keep their own year, whatever the eras are here. */
function carryTags(p: Project, clip: Clip, c: ClipEntry): Tag[] {
  const sys = systemOf(p);
  const done = new Set<string>();
  return c.tags.flatMap((t) => {
    const own = isTimeTag(t) && t.calendar ? c.own?.[t.calendar] : undefined;
    if (!Number.isInteger(own?.year)) return [remapCalendar(p, clip, t)];
    if (done.has(t.calendar!)) return [];
    done.add(t.calendar!);
    const tags = c.tags.filter((x) => isTimeTag(x) && x.calendar === t.calendar).map((x) => remapCalendar(p, clip, x));
    const eng = sys.engine(tags[0].calendar);
    return eng ? carryDate(tags, own!, eng) : tags;
  });
}

export function pasteClip(p: Project, clip: Clip, opts: PasteOptions = {}): PasteResult {
  if (!clip.entries.length) return { ok: false, reason: 'Nothing to paste.' };
  const idOf = new Map<string, string>();
  const entries = { ...p.entries };
  const manual = { ...p.manual };
  const free = { ...p.free };
  const categories = [...p.categories];
  const time = Date.now();
  for (const [i, c] of clip.entries.entries()) {
    // a thousandth of a second apart, so that they keep their order
    const now = new Date(time + i).toISOString();
    const e = newEntry(c.title, c.type);
    e.tags = carryTags(p, clip, c);
    e.body = c.body;
    e.created = now;
    e.updated = now;
    let image = c.image;
    if (image && opts.imageMap && image in opts.imageMap) image = opts.imageMap[image] ?? undefined;
    if (image) e.image = image;
    if (c.extra) e.extra = structuredClone(c.extra);
    if (c.category) {
      e.category = c.category;
      if (!categories.includes(c.category)) categories.push(c.category);
    }
    entries[e.id] = e;
    idOf.set(c.key, e.id);
    if (opts.at && opts.placeAt) manual[e.id] = { ...opts.placeAt(opts.at.x + c.dx), lane: opts.at.lane + c.dlane, ...(c.offDate ? { offDate: true } : {}) };
    if (opts.at?.y !== undefined) free[e.id] = { x: Math.round(opts.at.x + c.dx), y: Math.round(opts.at.y + (c.dy ?? c.dlane * ROW_H)) };
  }
  // Links in the text and tags that point at another copied entry now point at its copy.
  const newOf = new Map<string, string>();
  for (const c of clip.entries) if (c.src) newOf.set(c.src, idOf.get(c.key)!);
  if (newOf.size)
    for (const id of idOf.values()) {
      const e = entries[id];
      e.body = remapLinks(e.body, newOf);
      e.tags = e.tags.map((t) => (t.entry && newOf.has(t.entry) ? { ...t, entry: newOf.get(t.entry) } : t));
    }
  let next: Project = { ...p, entries, manual, categories, ...(p.free || opts.at?.y !== undefined ? { free } : {}) };
  const skipped: string[] = [];
  for (const l of clip.links) {
    const s = idOf.get(l.from);
    const t = idOf.get(l.to);
    if (!s || !t) continue;
    const r = connect(next, s, t, l.note);
    if (r.ok) next = r.project;
    else skipped.push(r.reason);
  }
  if (opts.after && p.entries[opts.after]) {
    const hasPred = new Set(clip.links.map((l) => l.to));
    for (const c of clip.entries) {
      if (hasPred.has(c.key)) continue;
      const r = connect(next, opts.after, idOf.get(c.key)!);
      if (r.ok) next = r.project;
      else skipped.push(r.reason);
    }
  }
  return { ok: true, project: next, ids: clip.entries.map((c) => idOf.get(c.key)!), skipped };
}

/** Put a new entry in the middle of a connection: A → B becomes A → new → B. */
export function insertOnLink(p: Project, linkId: string, title = 'New entry'): OpResult {
  const l = p.links.find((x) => x.id === linkId);
  if (!l) return { ok: false, reason: 'That connection no longer exists.' };
  const src = p.entries[l.source];
  const e = newEntry(title, src?.type ?? 'scene');
  const links = p.links.filter((x) => x.id !== linkId);
  links.push({ id: makeId('l'), source: l.source, target: e.id, note: l.note });
  links.push({ id: makeId('l'), source: e.id, target: l.target, note: '' });
  return { ok: true, project: { ...p, entries: { ...p.entries, [e.id]: e }, links }, id: e.id };
}

/** Change the type of several entries at once. */
export function setTypes(p: Project, ids: string[], type: Entry['type']): OpResult {
  const entries = { ...p.entries };
  const now = new Date().toISOString();
  for (const id of ids) if (entries[id] && entries[id].type !== type) entries[id] = { ...entries[id], type, updated: now };
  return { ok: true, project: { ...p, entries } };
}

