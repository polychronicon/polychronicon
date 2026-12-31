// What is different between an earlier version of the project and the project now, and putting something of it back. Both are whole
// projects here: `then` is made of the texts in `.history`, see versionFiles.ts.

import { bringBack, type Put, putBack } from './aside';
import { compile } from './cal/engine';
import { entriesAfter, keepErasAtFirst } from './cal/projectOps';
import { CalSystem, dateGroups, systemOf } from './cal/system';
import type { CalendarDef, CalendarMatch, DateParts, Structure } from './cal/types';
import { sameContent } from './conflicts';
import { noteMain, waitingIds } from './damaged';
import { parseProject, serializeProject } from './format';
import { docToMarkdown, markdownToDoc } from './markdown';
import { isRoom } from './layout';
import { type Aside, type Damaged, type Entry, isTimeTag, type Link, type ManualPos, type Novel, type NovelItem, type Project, type Tag } from './model';
import { checkConnect } from './ops';
import { layoutOf, placeFreely, withItsLine } from './places';
import { type Files, forHistory, storedName, sumOf } from './versionFiles';

/** `gone`: it was there then, and is not now. `new`: the other way round. */
export type How = 'changed' | 'gone' | 'new';
export interface Difference {
  kind: 'entry' | 'novel' | 'timeline' | 'settings';
  /** of the entry or the novel; '' for the other two, of which there is one */
  id: string;
  title: string;
  how: How;
}

/**
 * The project of a version. `names`: the names under which its texts are kept, by the path of the file, `now`: the files of the project now,
 * as `forHistory` gives them. Only texts that are different now are read. `missing`: the paths of texts that are not there, or not whole, or of
 * files that were damaged when the version was made. With one of those, the version can't be restored as a whole (`canGoBack`).
 */
export async function projectThen(names: Record<string, string>, now: Files, read: (names: string[]) => Promise<Record<string, string | null>>): Promise<{ then: Project; missing: string[] }> {
  const files: Files = {};
  const wanted: string[] = [];
  for (const [path, name] of Object.entries(names)) {
    if (path in now && storedName(path, await sumOf(now[path])) === name) files[path] = now[path];
    else wanted.push(name);
  }
  const texts = wanted.length ? await read(wanted) : {};
  const missing: string[] = [];
  for (const [path, name] of Object.entries(names)) {
    if (path in files) continue;
    if (typeof texts[name] === 'string') files[path] = texts[name];
    else missing.push(path);
  }
  const then = parseProject({ 'project.json': now['project.json'], ...files });
  // one that was there from another file is not missing
  const isThere = (d: Damaged) => (d.path.startsWith('novels/') ? then.novels.some((n) => n.id === d.id) : !!then.entries[d.id]);
  return { then, missing: [...missing, ...(then.damaged ?? []).filter((d) => !isThere(d)).map((d) => d.path)] };
}

/**
 * May a version be restored as a whole? Not when something of it is not known: what is missing in it would go away now. Its other entries and
 * novels can be restored, one by one.
 */
export const canGoBack = (missing: string[]) => !missing.length;

/** the id in the name of the file of an entry or a novel */
export const idOfPath = (path: string) => /--([^/]+)\.(?:md|json)$/.exec(path)?.[1] ?? '';

const titled = (s: string) => s.trim() || 'Untitled';
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What is in the settings of a project, apart from how it is shown. The writer never sees the eras by which saved dates are read. */
const settingsOf = (p: Project) => {
  const { name, calendars, matches, tagTypes, tagColors, typeDefaults, categories } = JSON.parse(forHistory(serializeProject({ ...p, entries: {}, novels: [], links: [], manual: {} }))['project.json']);
  return { name, calendars: (calendars as CalendarDef[]).map(({ erasAtFirst, ...c }) => c), matches, tagTypes, tagColors, typeDefaults, categories };
};

/** The settings of a project to read: every year in its calendars as the writer sees it in the calendar window. */
function settingsToRead(p: Project) {
  const all = settingsOf(p);
  const side = (id: string, d?: DateParts) => {
    const c = p.calendars.find((x) => x.id === id);
    return d && c ? { ...d, year: compile(c).yearLabelOfYear(d.year, false) } : d;
  };
  const matches = (all.matches as CalendarMatch[]).map((m) => ({ ...m, ...(m.aDate ? { aDate: side(m.a, m.aDate) } : {}), ...(m.bDate ? { bDate: side(m.b, m.bDate) } : {}) }));
  return { ...all, calendars: all.calendars.map(calendarToRead), matches };
}

function calendarToRead(c: CalendarDef) {
  const cal = compile(c);
  if (cal.isCount) return c;
  const year = (y: number) => cal.yearLabelOfYear(y, false);
  const of = <T extends { year: number } | undefined>(d: T) => d && { ...d, year: year(d.year) };
  const some = <K extends string>(x: Partial<Record<K, number>>, keys: K[]) => Object.fromEntries(keys.filter((k) => x[k] !== undefined).map((k) => [k, year(x[k]!)]));
  const structure = (s: Structure) => ({
    ...s,
    rules: s.rules.map((r) => ({
      ...r,
      ...some(r, ['from', 'until']),
      offset: r.kind === 'cycle' ? year(r.offset + 1) : year(r.offset),
      except: r.except.map((e) => ({ ...e, offset: year(e.offset) })),
      years: r.years.map(year),
    })),
  });
  return {
    ...c,
    structure: structure(c.structure),
    reforms: c.reforms.map((f) => ({ ...f, after: of(f.after), from: of(f.from), structure: structure(f.structure) })),
    eras: c.eras.map((e) => ({ ...e, start: e.start && of(e.start), ...(e.end ? { end: e.end === 'never' ? e.end : of(e.end) } : {}) })),
    ...(c.yearOne === undefined ? {} : { yearOne: `year ${c.yearOne} of the first count` }),
    yearNames: c.yearNames.map(of),
    festivals: c.festivals.map((f) => ({ ...f, ...some(f, ['from', 'until']), offset: year(f.offset) })),
    inUse: { ...(c.inUse.from ? { from: of(c.inUse.from) } : {}), ...(c.inUse.until ? { until: of(c.inUse.until) } : {}) },
  };
}

/** also what is set aside because an entry is missing */
const timelineOf = (p: Project) => ({
  links: putBack(p.links, p.aside?.links, (l) => l.id),
  manual: putBack(Object.entries(p.manual), p.aside?.manual, ([id]) => id),
  auto: p.view.autoLayout,
  free: p.free && putBack(Object.entries(p.free), p.aside?.free, ([id]) => id),
  freely: !!p.view.free,
});

/** Would the years stand elsewhere in `p` with the room on the line that `other` has written down? */
function roomApart(p: Project, other: Project): boolean {
  if (!p.room && !other.room) return false;
  // With room for the lines, far out: there every stretch is as narrow as it can be, so the room shows wherever it can show at any zoom.
  const line = (room: Project['room']) =>
    layoutOf({ ...p, room, view: { ...p.view, scaleMode: 'room', autoLayout: other.view.autoLayout } }, { pxPerDay: 1e-7 }).scale.segments.map((s) => s.x1 - s.x0);
  return !same(line(p.room), line(other.room));
}

/** `missing`: paths of files that are not known of `then`, so nothing is said about them */
export function differencesBetween(then: Project, now: Project, missing: string[] = []): Difference[] {
  const out: Difference[] = [];
  const compare = <T extends { id: string }>(kind: 'entry' | 'novel', before: Record<string, T>, after: Record<string, T>, equal: (a: T, b: T) => boolean, title: (x: T) => string) => {
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const [a, b] = [before[id], after[id]];
      if (a && b && equal(a, b)) continue;
      out.push({ kind, id, title: titled(title(b ?? a)), how: !a ? 'new' : !b ? 'gone' : 'changed' });
    }
  };
  compare<Entry>('entry', then.entries, now.entries, (a, b) => a === b || sameContent(a, b), (e) => e.title);
  const byId = (p: Project) => Object.fromEntries(p.novels.map((n) => [n.id, n]));
  compare<Novel>('novel', byId(then), byId(now), (a, b) => a.name === b.name && same(a.contents, b.contents), (n) => n.name);
  const order = { gone: 0, changed: 1, new: 2 };
  out.sort((a, b) => (a.kind === b.kind ? order[a.how] - order[b.how] || a.title.localeCompare(b.title) : a.kind === 'entry' ? -1 : 1));
  if (!same(timelineOf(then), timelineOf(now)) || roomApart(then, now)) out.push({ kind: 'timeline', id: '', title: 'Connections and places on the timeline', how: 'changed' });
  if (!same(settingsOf(then), settingsOf(now))) out.push({ kind: 'settings', id: '', title: 'Name, calendars, tag types and categories', how: 'changed' });
  if (!missing.length) return out;
  const unknown = new Set(missing.map((x) => (x === 'timeline.json' ? 'timeline ' : x === 'project.json' ? 'settings ' : `${x.startsWith('novels/') ? 'novel' : 'entry'} ${idOfPath(x)}`)));
  return out.filter((d) => !unknown.has(`${d.kind} ${d.id}`));
}

// ---- as text, to be shown beside each other --------------------------------------

/** Markdown that shows exactly these lines. */
function paragraphs(lines: string[]): string {
  const { schema } = markdownToDoc('x').type;
  return docToMarkdown(schema.node('doc', null, lines.map((x) => schema.node('paragraph', null, x ? [schema.text(x)] : []))));
}

/** every value in it on a line of its own, behind the words that lead to it */
function linesOf(value: unknown, at: string): string[] {
  if (value === null || typeof value !== 'object') return [`${at}: ${value === '' ? '(empty)' : String(value)}`];
  const plain = Array.isArray(value) && value.every((x) => typeof x !== 'object');
  if (plain) return value.length ? [`${at}: ${value.join(', ')}`] : [];
  return Object.entries(value).flatMap(([k, v]) => linesOf(v, `${at} › ${Array.isArray(value) ? ((v as { name?: unknown })?.name ?? +k + 1) : k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}`));
}

/** What this is in one of the two projects, as Markdown. Null: it is not there. The titles of scenes and connections come from the other project when they are not in this one. */
export function textOf(d: Difference, p: Project, other: Project): string | null {
  const title = (id: string) => titled((p.entries[id] ?? other.entries[id])?.title ?? `(an entry that is missing: ${id})`);
  if (d.kind === 'entry') return p.entries[d.id]?.body ?? null;
  if (d.kind === 'novel') {
    const novel = p.novels.find((n) => n.id === d.id);
    if (!novel) return null;
    return paragraphs([`Name: ${titled(novel.name)}`, ...novel.contents.map((x) => ('chapter' in x ? `Chapter: ${titled(x.title)}` : title(x.scene)))]);
  }
  if (d.kind === 'timeline') {
    const there = new Set(other.links.map((l) => l.id)); // those that both have come first and in one order, so that they stand beside each other
    const links = [...p.links].sort((a, b) => +there.has(b.id) - +there.has(a.id) || a.id.localeCompare(b.id));
    const places = Object.keys(p.manual).filter((id) => !same(p.manual[id], other.manual[id]));
    const free = Object.keys(p.free ?? {}).filter((id) => !same(p.free![id], other.free?.[id]));
    return paragraphs([
      ...(p.free || other.free || p.view.free || other.view.free ? [`Free placement: ${p.view.free ? 'yes' : 'no'}`] : []),
      `Cards arrange themselves: ${p.view.autoLayout ? 'yes' : 'no'}`,
      ...links.map((l) => `${title(l.source)} → ${title(l.target)}${l.note.trim() ? ` · ${l.note.replace(/\s+/g, ' ').trim()}` : ''}`),
      ...places.sort().map((id) => `Place of its own: ${title(id)}${other.manual[id] ? ', somewhere else' : ''}`),
      ...free.sort().map((id) => `Free place: ${title(id)}${other.free?.[id] ? ', somewhere else' : ''}`),
      ...(!roomApart(p, other) ? [] : p.room ? p.room.filter(isRoom).map(([a, b, n]) => `Room on the line: ${n} between ${title(a)} and ${title(b)}`) : ['Room on the line: as the connections ask']),
    ]);
  }
  return paragraphs(Object.entries(settingsToRead(p)).flatMap(([k, v]) => linesOf(v, { name: 'Name', calendars: 'Calendar', matches: 'Match', tagTypes: 'Tag types', tagColors: 'Colour of a tag type', typeDefaults: 'New entries', categories: 'Categories' }[k]!)));
}


// ---- putting it back ----------------------------------------------------------------

export interface Chosen {
  entries: string[];
  novels: string[];
  timeline?: boolean;
  settings?: boolean;
}
export interface Restored {
  project: Project;
  /** connections of then that can't be made now, because they would close a circle */
  refused: number;
  /** the names of the calendars that came back because a restored date is written in them */
  came: string[];
}

const pair = (l: Link) => `${l.source} ${l.target}`;

/** Add connections, except those that are there and those that are not possible now. */
function withLinks(p: Project, links: Link[]): { project: Project; refused: number } {
  let refused = 0;
  for (const l of links) {
    if (!p.entries[l.source] || !p.entries[l.target] || p.links.some((x) => pair(x) === pair(l))) continue;
    if (!checkConnect(p, l.source, l.target).ok) refused++;
    else p = { ...p, links: [...p.links, p.links.some((x) => x.id === l.id) ? { ...l, id: `${l.id}b` } : l] };
  }
  return { project: p, refused };
}

/** where a calendar that is not in the project any more was looked through, the first one is */
function withCalendars(p: Project): Project {
  const has = (id?: string) => p.calendars.some((c) => c.id === id);
  const { prevCalendar, ...view } = p.view;
  return { ...p, view: { ...view, calendar: has(view.calendar) ? view.calendar : p.calendars[0].id, ...(prevCalendar && has(prevCalendar) ? { prevCalendar } : {}) } };
}

/**
 * `p` for a project in which `to` has its calendars. A date without the name of a calendar belongs to the main one, and a place on the
 * timeline counts its days. So when the main one of `to` is another, every date is given the name it needs, and every place moves to the
 * same moment. A calendar that is not in `to` is not named: its dates stay without a name.
 */
function underMain(p: Project, to: Project): Project {
  const [from, main] = [p.calendars[0].id, to.calendars[0].id];
  if (from === main) return p;
  const tag = (t: Tag): Tag => {
    if (!isTimeTag(t)) return t;
    if (!t.calendar) return { ...t, calendar: from };
    if (t.calendar !== main) return t;
    const { calendar: _, ...rest } = t;
    return rest;
  };
  const named = to.calendars.some((c) => c.id === from);
  const entries = !named ? p.entries : Object.fromEntries(Object.entries(p.entries).map(([id, e]) => [id, e.tags.some(isTimeTag) ? { ...e, tags: e.tags.map(tag) } : e]));
  // by the matches of `to`, or else by those of `p`
  const there = systemOf(to);
  const shift = there.status.get(from) === 'matched' ? there.epoch.get(from)! : -(systemOf(p).epoch.get(main) ?? 0);
  const moved = (m: ManualPos) => ({ ...m, tDay: m.tDay + shift });
  const manual = Object.fromEntries(Object.entries(p.manual).map(([id, m]) => [id, moved(m)]));
  const aside = p.aside && { ...p.aside, manual: p.aside.manual.map(({ item: [id, m], after }): Put<[string, ManualPos]> => ({ item: [id, moved(m)], after })) };
  return { ...p, entries, manual, ...(aside ? { aside } : {}) };
}

/**
 * An old text of an entry, saved while `main` was the main calendar, as it reads in `p`. Unchanged when that is not known. The calendar need
 * not be in `p`: it comes back with the entry.
 */
export function asReadIn<T extends Entry>(p: Project, e: T, main: string | null): T {
  if (!main || main === p.calendars[0].id) return e;
  const from = { ...p.calendars[0], id: main }; // only its id counts here
  return underMain({ ...p, calendars: [from], entries: { [e.id]: e }, manual: {}, aside: undefined }, { ...p, calendars: [p.calendars[0], from] }).entries[e.id] as T;
}

/**
 * What the row of such a text says about its dates: the calendar of then, for those that don't name one, when it is not the main one now.
 * "some" when the text also has a date that names another calendar.
 */
export function datesReadAs(p: Project, e: Entry, main: string | null, older: CalendarDef[] = []): string | undefined {
  const then = [...older, ...p.calendars].find((c) => c.id === main); // by the name that it had then
  const dates = e.tags.filter((t) => isTimeTag(t) && t.value.trim());
  if (!then || then.id === p.calendars[0].id || !dates.some((t) => !t.calendar)) return undefined;
  return `${dates.some((t) => t.calendar && t.calendar !== then.id) ? 'some ' : ''}dates in ${then.name}`;
}

const sceneOf = (x: NovelItem) => ('scene' in x ? x.scene : null);

/**
 * The calendars of `then` in which dates of these entries are written and that are not in `p`, at the end of its list. One with the name of
 * another calendar gets "(restored)" behind it, or they could not be told apart.
 */
function withNeeded(p: Project, then: Project, ids: string[]): Project {
  const main = then.calendars[0].id;
  const needed = new Set(ids.flatMap((id) => dateGroups(then.entries[id].tags.filter((t) => t.value.trim()), main).map((g) => g.calendar)));
  const back = then.calendars.filter((c) => needed.has(c.id) && !p.calendars.some((x) => x.id === c.id));
  const calendars = [...p.calendars];
  const key = (name: string) => name.trim().toLowerCase();
  const taken = (name: string) => calendars.some((c) => key(c.name) === key(name));
  for (const c of back) {
    let name = c.name;
    for (let n = 1; taken(name); n++) name = `${c.name.trim()} (restored${n > 1 ? ` ${n}` : ''})`;
    calendars.push(name === c.name ? c : { ...c, name });
  }
  return back.length ? { ...p, calendars } : p;
}

/**
 * The matches of the calendars that came back (`came`), as far as both calendars and the entry of a match are there. One that would move a
 * calendar that was there, or that does not agree with the others, is left out.
 */
function withTheirMatches(p: Project, then: Project, came: CalendarDef[]): Project {
  const back = new Set(came.map((c) => c.id));
  const def = (id: string) => p.calendars.find((c) => c.id === id);
  let rest = then.matches.filter((m) => (back.has(m.a) || back.has(m.b)) && def(m.a) && def(m.b) && !p.matches.some((x) => x.id === m.id));
  const system = (matches: CalendarMatch[]) => new CalSystem(p.calendars, matches, p.entries);
  const against = (sys: CalSystem) => sys.matchStates.filter((x) => x.diff).length;
  for (let added = true; added; ) {
    added = false;
    for (const m of rest) {
      const before = system(p.matches);
      const after = system([...p.matches, m]);
      // by itself: has it both its dates?
      const whole = new CalSystem([def(m.a)!, def(m.b)!], [m], p.entries).matchStates[0].ok;
      if (!whole || against(after) > against(before) || p.calendars.some((c) => !back.has(c.id) && after.epoch.get(c.id) !== before.epoch.get(c.id))) continue;
      p = { ...p, matches: [...p.matches, m] };
      rest = rest.filter((x) => x !== m);
      added = true;
    }
  }
  return p;
}

/** `id` back into the novel, behind the nearest item that stood before it and is still there. */
function putScene(now: Novel, then: Novel, id: string): Novel {
  const key = (x: NovelItem) => ('scene' in x ? x.scene : x.chapter);
  const was = then.contents.findIndex((x) => sceneOf(x) === id);
  if (was < 0 || now.contents.some((x) => sceneOf(x) === id)) return now;
  let at = -1;
  for (let i = was - 1; i >= 0 && at < 0; i--) at = now.contents.findIndex((x) => key(x) === key(then.contents[i]));
  return { ...now, contents: [...now.contents.slice(0, at + 1), { scene: id }, ...now.contents.slice(at + 1)] };
}

/**
 * Some things as they were then. Everything else stays as it is now, also what did not exist then.
 * An entry that was deleted comes back with its connections, its place on the timeline and its places in the novels.
 * A novel comes back with the scenes of it that were deleted; the texts of its other scenes stay.
 */
export function restoreSome(now: Project, version: Project, chosen: Chosen): Restored {
  let p = now;
  let refused = 0;
  let then = version;
  const novels = then.novels.filter((n) => chosen.novels.includes(n.id));
  const ids = [...new Set([...chosen.entries, ...novels.flatMap((n) => n.contents.flatMap((x) => sceneOf(x) ?? [])).filter((id) => !now.entries[id])])].filter((id) => then.entries[id]);
  const back = new Set(ids.filter((id) => !now.entries[id]));

  // without the settings, a date can be written in a calendar of the version that is gone: that one comes back with it
  if (!chosen.settings) p = withNeeded(p, version, ids);
  const came = p.calendars.slice(now.calendars.length);

  if (chosen.settings) {
    const { name, calendars, matches, tagTypes, tagColors, typeDefaults, categories } = then;
    // a calendar that came later stays as long as a date is written in it, or that date would be read in another one
    const main = p.calendars[0].id;
    const used = new Set(Object.values(p.entries).flatMap((e) => dateGroups(e.tags, main).map((g) => g.calendar)));
    // a damaged file can't be asked: it keeps the main calendar, and the one that was noted for it
    if (waitingIds(p).size) for (const id of [main, ...Object.values(p.mainWas ?? {})]) used.add(id);
    const later = p.calendars.filter((c) => used.has(c.id) && !calendars.some((x) => x.id === c.id));
    const all = keepErasAtFirst(p.calendars, [...calendars, ...later]);
    const more = p.matches.filter((m) => later.some((c) => c.id === m.a || c.id === m.b) && !matches.some((x) => x.id === m.id) && [m.a, m.b].every((id) => all.some((c) => c.id === id)));
    const next = { ...p, name, calendars: all, matches: [...matches, ...more], tagTypes, tagColors, typeDefaults, categories };
    const { entries, manual, aside } = underMain({ ...p, entries: entriesAfter(p, all) }, next);
    p = withCalendars(noteMain(p, { ...next, entries, manual, ...(aside ? { aside } : {}) }));
  }
  then = underMain(version, p); // what comes from the version is read under the main calendar that the project has now

  const entries = { ...p.entries };
  const updated = new Date().toISOString(); // it is a change of now: a sync has to see that it is newer
  for (const id of ids) entries[id] = { ...then.entries[id], updated };
  // tags that point at an entry have its title
  for (const e of Object.values(entries))
    if (e.tags.some((t) => t.entry && ids.includes(t.entry) && t.value !== entries[t.entry].title))
      entries[e.id] = { ...e, tags: e.tags.map((t) => (t.entry && ids.includes(t.entry) ? { ...t, value: entries[t.entry].title } : t)) };
  p = { ...p, entries, categories: [...new Set([...p.categories, ...Object.values(entries).flatMap((e) => e.category ?? [])])] };
  if (back.size) p = bringBack(p); // its file can be missing or damaged, and not deleted: what waited for it is newer than what was then

  if (chosen.timeline) {
    // what belongs to an entry that did not exist then stays
    const isNew = (id: string) => !then.entries[id];
    const kept = p.links.filter((l) => isNew(l.source) || isNew(l.target));
    const pairs = new Set(p.links.map(pair)); // these are possible, because they are there
    const added = withLinks({ ...p, links: then.links.filter((l) => pairs.has(pair(l))) }, [...then.links, ...kept]);
    refused += added.refused;
    const placesOf = <T>(before: Record<string, T>, present: Record<string, T> = {}) =>
      Object.fromEntries([...Object.entries(before), ...Object.entries(present).filter(([id]) => isNew(id))].filter(([id]) => p.entries[id]));
    const { free: _, room: __, ...rest } = added.project;
    p = {
      ...rest,
      ...(then.room ? { room: then.room } : {}),
      manual: placesOf(then.manual, p.manual),
      ...(then.free ? { free: placesOf(then.free, p.free) } : {}),
      view: { ...placeFreely(p, !!then.view.free).view, autoLayout: then.view.autoLayout },
    };
  } else if (back.size) {
    // when it was deleted, the entries before and after it were connected with each other: that connection goes away again
    const past = (id: string, seen = new Set<string>()): Set<string> => {
      for (const l of then.links) if (l.source === id && back.has(l.target) && !seen.has(l.target)) past(l.target, seen.add(l.target));
      return seen;
    };
    const pairs = new Set(then.links.map(pair));
    const bridges = new Set(p.links.filter((l) => !l.note && !pairs.has(pair(l)) && [...past(l.source)].some((id) => pairs.has(`${id} ${l.target}`))));
    const added = withLinks({ ...p, links: p.links.filter((l) => !bridges.has(l)) }, then.links.filter((l) => back.has(l.source) || back.has(l.target)));
    refused += added.refused;
    const again = <T>(before: Record<string, T> = {}) => Object.fromEntries([...back].filter((id) => before[id]).map((id) => [id, before[id]]));
    // those to an entry whose file is damaged now wait for it
    const waits = waitingIds(p);
    const aside = added.project.aside ?? { links: [], manual: [] };
    const more = then.links.filter((l) => (back.has(l.source) && waits.has(l.target)) || (waits.has(l.source) && back.has(l.target))).filter((l) => !aside.links.some((x) => x.item.id === l.id));
    if (more.length) added.project = { ...added.project, aside: { ...aside, links: [...aside.links, ...more.map((item) => ({ item, after: added.project.links.map((l) => l.id) }))] } };
    const { free } = added.project;
    p = { ...added.project, manual: { ...again(then.manual), ...added.project.manual }, ...(free ? { free: { ...again(then.free), ...free } } : {}) };
  }

  p = {
    ...p,
    novels: [
      ...p.novels.map((n) => {
        const was = then.novels.find((x) => x.id === n.id);
        if (!was) return n;
        return novels.includes(was) ? was : was.contents.reduce((m, x) => (back.has(sceneOf(x) ?? '') ? putScene(m, was, sceneOf(x)!) : m), n);
      }),
      ...novels.filter((n) => !now.novels.some((x) => x.id === n.id)),
    ],
  };
  if (came.length) p = withTheirMatches(p, version, came); // after the entries, because a match can be made by one
  return { project: chosen.timeline ? withItsLine(p) : p, refused, came: came.map((c) => c.name) };
}

/** What waits for a damaged file is not in a version that did not have it, and has to be there when the file is repaired. */
function asideAgain(now: Project, then: Project): { aside?: Aside } {
  const waits = waitingIds({ ...then, damaged: now.damaged });
  if (!now.damaged || !now.aside) return then.aside ? { aside: then.aside } : {};
  const { links, manual, free, novels } = now.aside;
  const has = (id: string) => waits.has(id) || !!then.entries[id];
  const { links: linksThen = [], manual: manualThen = [], free: freeThen = [], ...rest } = then.aside ?? {};
  const known = new Set(linksThen.map((x) => x.item.id));
  const place = <T>(before: Put<[string, T]>[], present: Put<[string, T]>[] = []) => [...before.filter(({ item: [id] }) => !waits.has(id)), ...present.filter(({ item: [id] }) => waits.has(id))];
  const allFree = place(freeThen, free);
  return {
    aside: {
      ...rest,
      links: [...linksThen, ...links.filter(({ item: l }) => !known.has(l.id) && (waits.has(l.source) || waits.has(l.target)) && has(l.source) && has(l.target))],
      manual: place(manualThen, manual),
      ...(allFree.length ? { free: allFree } : {}),
      ...(now.aside.tabs ? { tabs: now.aside.tabs } : {}),
      ...(novels ? { novels } : {}),
    },
  };
}

/** Everything as it was then, except which view and tabs are open and how the timeline is looked at. */
export function restoreAll(now: Project, then: Project): Project {
  const updated = new Date().toISOString();
  const entries = Object.fromEntries(Object.values(then.entries).map((e) => [e.id, now.entries[e.id] && sameContent(e, now.entries[e.id]) ? now.entries[e.id] : { ...e, updated }]));
  const { meant: _, damaged: __, mainWas: ___, aside: ____, ...all } = then;
  const p = noteMain(now, {
    ...all,
    entries,
    ...(now.meant ? { meant: now.meant } : {}),
    ...(now.damaged ? { damaged: now.damaged } : {}),
    ...asideAgain(now, then),
    view: { ...now.view, autoLayout: then.view.autoLayout },
  });
  return withItsLine(withCalendars(p));
}
