import { describe, expect, it } from 'vitest';
import { applyCalendars } from './cal/projectOps';
import { systemOf } from './cal/system';
import type { CalendarMatch } from './cal/types';
import { compareTexts } from './diff';
import { parseProject, serializeProject } from './format';
import { mistakesOf } from './mistakes';
import type { Entry, Project } from './model';
import type { Tag } from './model';
import { newEntry, newProject } from './model';
import * as ops from './ops';
import { arrangeByHand, keepPlaces, layoutOf } from './places';
import { asReadIn, type Chosen, datesReadAs, differencesBetween, projectThen, restoreAll, restoreSome, textOf } from './restore';
import { numbers } from './testTimeline';
import { forHistory, storedName, sumOf } from './versionFiles';

const ok = (r: ops.OpResult): Project => {
  if (!r.ok) throw new Error(r.reason);
  return r.project;
};
const entry = (id: string, body = `Text ${id}`, year?: number): Entry => ({ ...newEntry(id.toUpperCase()), id, body, tags: year ? [{ type: 'year', value: String(year) }] : [], created: '2026-01-01T00:00:00.000Z', updated: '2026-01-01T00:00:00.000Z' });
/** a → b → c → d, and a novel with all of them in two chapters */
function world(): Project {
  let p: Project = { ...newProject('W'), entries: Object.fromEntries([entry('a', undefined, 1200), entry('b'), entry('c'), entry('d', undefined, 1300)].map((e) => [e.id, e])) };
  for (const [x, y, note] of [['a', 'b', 'why b'], ['b', 'c', ''], ['c', 'd', 'why d']]) p = ok(ops.connect(p, x, y, note));
  return {
    ...p,
    manual: { b: { tDay: 5, lane: 2, pinned: true } },
    novels: [{ id: 'n', name: 'Novel', contents: [{ chapter: 'c1', title: 'One' }, { scene: 'a' }, { scene: 'b' }, { chapter: 'c2', title: 'Two' }, { scene: 'c' }, { scene: 'd' }] }],
  };
}
/** as it comes out of the history */
const kept = (p: Project) => parseProject(forHistory(serializeProject(p)));
const links = (p: Project) => p.links.map((l) => `${l.source}${l.target}${l.note && ` ${l.note}`}`).sort();
const scenes = (p: Project, i = 0) => p.novels[i].contents.map((x) => ('scene' in x ? x.scene : `#${x.title}`)).join(' ');
const edit = (p: Project, id: string, patch: Partial<Entry>) => ok(ops.updateEntry(p, id, patch));
const names = (p: Project, q: Project) => differencesBetween(p, q).map((d) => `${d.kind} ${d.id} ${d.how}`.replace('  ', ' '));

describe('what is different', () => {
  it('nothing, for a project that was only kept, looked at or written in another way', () => {
    const p = world();
    expect(differencesBetween(kept(p), p)).toEqual([]);
    expect(differencesBetween(kept(p), { ...p, view: { ...p.view, pxPerDay: 9, axisAlign: 'top' }, entries: { ...p.entries, a: { ...p.entries.a, updated: 'later' } } })).toEqual([]);
  });
  it('entries, novels, the timeline and the settings, each apart', () => {
    const p = world();
    expect(names(p, edit(p, 'b', { body: 'other' }))).toEqual(['entry b changed']);
    expect(names(p, edit(p, 'b', { title: 'Other' }))).toEqual(['entry b changed']);
    expect(names(p, ok(ops.deleteEntry(p, 'b')))).toEqual(['entry b gone', 'novel n changed', 'timeline changed']);
    expect(names(ok(ops.deleteEntry(p, 'b')), p)).toEqual(['entry b new', 'novel n changed', 'timeline changed']);
    expect(names(p, { ...p, novels: [] })).toEqual(['novel n gone']);
    expect(names(p, { ...p, manual: {} })).toEqual(['timeline changed']);
    expect(names(p, ok(ops.setLinkNote(p, p.links[0].id, 'x')))).toEqual(['timeline changed']);
    for (const other of [{ tagTypes: [] }, { categories: ['x'] }, { name: 'V' }, { calendars: [{ ...p.calendars[0], name: 'Mine' }] }]) expect(names(p, { ...p, ...other })).toEqual(['settings changed']);
  });
  it('as texts beside each other, with what differs marked', () => {
    const p = world();
    const q = { ...ok(ops.deleteEntry(p, 'b')), categories: ['North'], calendars: [{ ...p.calendars[0], name: '*Mine*' }] };
    const marked = (kind: string) => {
      const d = differencesBetween(p, q).find((x) => x.kind === kind)!;
      return compareTexts([textOf(d, p, q)!, textOf(d, q, p)!]).filter((r) => !r.same).map((r) => r.cells.map((c) => c?.runs.map((x) => x.text).join('') ?? null));
    };
    expect(marked('novel')).toEqual([['B', null]]);
    expect(marked('timeline').flat().filter(Boolean).sort()).toEqual(['A → B · why b', 'A → C', 'B → C', 'Place of its own: B']);
    expect(marked('settings').flat()).toEqual(expect.arrayContaining(['Categories: North', 'Calendar › *Mine* › name: *Mine*']));
    expect(textOf({ kind: 'novel', id: 'gone', title: '', how: 'new' }, p, q)).toBeNull();
  });
});

describe('the project of a version', () => {
  it('is made of the texts of now where they are the same, and says which texts are missing', async () => {
    const p = world();
    const then = forHistory(serializeProject(p));
    const now = forHistory(serializeProject(edit(edit(p, 'a', { body: 'newer' }), 'b', { body: 'newer' })));
    const names = Object.fromEntries(await Promise.all(Object.entries(then).map(async ([k, text]) => [k, storedName(k, await sumOf(text))] as [string, string])));
    const read: string[] = [];
    const get = (without: string[]) => async (list: string[]) => {
      read.push(...list);
      return Object.fromEntries(Object.entries(names).flatMap(([k, name]) => (list.includes(name) ? [[name, without.includes(k) ? null : then[k]]] : [])));
    };
    const all = await projectThen(names, now, get([]));
    expect(all.missing).toEqual([]);
    expect(differencesBetween(all.then, p)).toEqual([]);
    expect(read.sort()).toEqual([names['entries/a--a.md'], names['entries/b--b.md']]);

    // a text that did not arrive is not taken for an entry that did not exist
    const some = await projectThen(names, now, get(['entries/a--a.md']));
    expect(some.missing).toEqual(['entries/a--a.md']);
    expect(shown(differencesBetween(some.then, parseProject(now), some.missing))).toEqual(['entry b']);
    const none = await projectThen(names, { 'project.json': now['project.json'].replace('"W"', '"V"') }, async () => ({}));
    expect(none.missing).toHaveLength(7);
    expect(differencesBetween(none.then, parseProject(now), none.missing)).toEqual([]);
  });
});
const shown = (list: { kind: string; id: string }[]) => list.map((d) => `${d.kind} ${d.id}`);

describe('some of it back', () => {
  it('one text: only that entry, and a tag that points at it, are different', () => {
    const p = world();
    const now = edit({ ...edit(p, 'b', { body: 'other', title: 'New name' }), entries: { ...edit(p, 'b', { body: 'other', title: 'New name' }).entries, c: { ...p.entries.c, body: 'newer', tags: [{ type: 'place', value: 'New name', entry: 'b' }] } } }, 'd', { body: 'also newer' });
    const { project, refused } = restoreSome(now, kept(p), { entries: ['b'], novels: [] });
    expect(refused).toBe(0);
    expect(project.entries.b).toMatchObject({ title: 'B', body: 'Text b' });
    expect(project.entries.b.updated > '2026-06').toBe(true);
    expect(project.entries.c).toMatchObject({ body: 'newer', tags: [{ value: 'B' }] });
    expect(project.entries.d.body).toBe('also newer');
    expect({ ...project, entries: null }).toEqual({ ...now, entries: null });
  });
  it('deleted entries: with their connections and notes, place and scenes, and without the connection that was made in their stead', () => {
    const p = world();
    const now = ok(ops.addEntry(ok(ops.deleteEntry(ok(ops.deleteEntry(p, 'b')), 'c')), 'Later'));
    expect(links(now)).toEqual(['ad']);
    const all = restoreSome(now, kept(p), { entries: ['b', 'c'], novels: [] }).project;
    expect(links(all)).toEqual(links(p));
    expect(all.manual).toEqual(p.manual);
    expect(scenes(all)).toBe(scenes(p));
    expect(Object.keys(all.entries)).toHaveLength(5); // the later one stays
    const one = restoreSome(now, kept(p), { entries: ['c'], novels: [] }).project;
    expect(links(one)).toEqual(['ad', 'cd why d']); // b is not there, so a and d stay connected
    expect(scenes(one)).toBe('#One a #Two c d');
  });
  it('a novel: its chapters and order, and its deleted scenes, but not the texts of the others', () => {
    const p = world();
    const now = { ...edit(ok(ops.deleteEntry(p, 'b')), 'a', { body: 'newer' }), novels: [{ id: 'm', name: 'Other', contents: [] }] };
    const { project } = restoreSome(now, kept(p), { entries: [], novels: ['n'] });
    expect(project.novels.map((n) => n.id)).toEqual(['m', 'n']);
    expect(scenes(project, 1)).toBe(scenes(p));
    expect([project.entries.a.body, project.entries.b.body]).toEqual(['newer', 'Text b']);
    expect(restoreSome({ ...now, novels: [{ ...p.novels[0], name: 'X', contents: [] }] }, kept(p), { entries: [], novels: ['n'] }).project.novels).toEqual(p.novels);
  });
  it('a date of then that is against a connection of now: the connection stays, and is a mistake', () => {
    const p = world();
    let now = ok(ops.addEntry({ ...p, links: [] }, 'x'));
    const x = Object.keys(now.entries).find((id) => !p.entries[id])!;
    now = { ...now, entries: { ...now.entries, d: { ...p.entries.d, tags: [{ type: 'year', value: '1500' }] }, [x]: { ...now.entries[x], tags: [{ type: 'year', value: '1400' }] } } };
    now = ok(ops.connect(ok(ops.connect(now, x, 'd')), 'a', x));
    const { project, refused } = restoreSome(now, kept(p), { entries: ['d'], novels: [] });
    expect([refused, links(project)]).toEqual([0, links(now)]);
    expect(mistakesOf(project).map((m) => [m.kind, m.on])).toEqual([['order', [x, 'd']]]);
    expect(restoreSome(now, kept(p), { entries: ['a'], novels: [] }).project.links).toEqual(now.links);
  });
  it('the timeline: connections and places of then, without touching what came later', () => {
    const p = world();
    let now = ok(ops.addNext({ ...p, links: p.links.slice(2), manual: { a: { tDay: 1, lane: 1 } } }, 'd', 'Later'));
    const later = Object.keys(now.entries).find((id) => !p.entries[id])!;
    now = { ...now, manual: { ...now.manual, [later]: { tDay: 3, lane: 3 } } };
    const { project, refused } = restoreSome(now, kept({ ...p, view: { ...p.view, autoLayout: false } }), { entries: [], novels: [], timeline: true });
    expect(refused).toBe(0);
    expect(links(project)).toEqual([...links(p), `d${later}`].sort());
    expect(project.manual).toEqual({ ...p.manual, [later]: { tDay: 3, lane: 3 } });
    expect(project.view.autoLayout).toBe(false);
    expect(project.entries).toEqual(now.entries);
  });
  it('the settings: a calendar that came later stays while a date is written in it', () => {
    const p = { ...world(), tagTypes: ['place'] };
    const mine = { ...p.calendars[0], id: 'mine', name: 'Mine' };
    const spare = { ...mine, id: 'spare' };
    const match = { id: 'm1', a: p.calendars[0].id, b: 'mine', kind: 'dates' as const };
    const now: Project = { ...p, name: 'V', tagTypes: [], calendars: [...p.calendars, mine, spare], matches: [match, { ...match, id: 'm2', b: 'spare' }], view: { ...p.view, calendar: 'spare', prevCalendar: 'mine' }, entries: { ...p.entries, a: { ...p.entries.a, category: 'South', tags: [{ type: 'year', value: '3', calendar: 'mine' }] } } };
    const { project } = restoreSome(now, kept(p), { entries: [], novels: [], settings: true });
    expect([project.name, project.tagTypes, project.calendars.map((c) => c.id), project.matches.map((m) => m.id), project.categories]).toEqual(['W', ['place'], [p.calendars[0].id, 'mine'], ['m1'], ['South']]);
    expect([project.view.calendar, project.view.prevCalendar]).toEqual([p.calendars[0].id, 'mine']);
    expect(project.entries).toEqual(now.entries);
  });
});

describe('a version with another main calendar', () => {
  /** year 1 of the main calendar is year 101 of the second one */
  const base = world();
  const one = base.calendars[0];
  const two = { ...one, id: 'two', name: 'Two' };
  const match: CalendarMatch = { id: 'm', kind: 'dates', a: one.id, b: 'two', aDate: { year: 1, item: 0, day: 1 }, bDate: { year: 101, item: 0, day: 1 } };
  const start: Project = { ...base, calendars: [one, two], matches: [match] };
  const year = (value: string, calendar?: string): Tag => ({ type: 'year', value, ...(calendar ? { calendar } : {}) });
  const dated = (p: Project, id: string, ...tags: Tag[]): Project => ({ ...p, entries: { ...p.entries, [id]: { ...entry(id), tags } } });
  /** each date of an entry: its calendar, its words, and the day in that calendar */
  const read = (p: Project, id: string) => systemOf(p).resolve(p.entries[id].tags).dates.map((d) => [d.calendar, d.written, d.date?.local ?? null, d.problems.map((x) => x.code).join()]).sort();
  const settings = { entries: [], novels: [], settings: true };
  /** where the card of an undated entry stands, as a day of a calendar */
  const placeIn = (p: Project, id: string, calendar: string) => systemOf(p).local(calendar, p.manual[id].tDay);
  /** since the version the two calendars changed places, and four entries and a place were made */
  function swapped() {
    let p = applyCalendars(start, [two, one], [match]).project;
    p = dated(p, 'x', year('500'));
    p = dated(p, 'y', year('600'), year('500', one.id));
    p = dated(p, 'z', year('soon'));
    p = dated(p, 'u');
    const waiting = { item: ['q', { tDay: 4321, lane: 2 }] as [string, { tDay: number; lane: number }], after: [] };
    return { ...p, manual: { ...p.manual, u: { tDay: 1234, lane: 1 } }, aside: { links: [], manual: [waiting] } };
  }

  it('the settings alone: every date stays in its calendar, and every place at its day', () => {
    const now = swapped();
    const before = JSON.stringify(now);
    const { project } = restoreSome(now, kept(start), settings);
    expect(project.calendars.map((c) => c.id)).toEqual([one.id, 'two']);
    for (const id of Object.keys(now.entries)) expect([id, read(project, id)]).toEqual([id, read(now, id)]);
    for (const id of Object.keys(now.manual)) expect(placeIn(project, id, 'two')).toBe(placeIn(now, id, 'two'));
    const waits = (p: Project) => systemOf(p).local('two', p.aside!.manual[0].item[1].tDay);
    expect(waits(project)).toBe(waits(now));
    expect(JSON.stringify(now)).toBe(before); // undo goes back to it
  });
  it('a main calendar that the version does not have stays for the dates in it', () => {
    const three = { ...one, id: 'three', name: 'Three' };
    const third: CalendarMatch = { ...match, id: 'm3', b: 'three' };
    let now = applyCalendars(start, [three, one, two], [match, third]).project;
    now = dated(now, 'x', year('500'));
    const { project } = restoreSome(now, kept(start), settings);
    expect(project.calendars.map((c) => c.id)).toEqual([one.id, 'two', 'three']);
    expect(project.matches.map((m) => m.id)).toEqual(['m', 'm3']);
    for (const id of Object.keys(now.entries)) expect([id, read(project, id)]).toEqual([id, read(now, id)]);
  });
  it('a damaged file keeps the calendar that was its main one', () => {
    const three = { ...one, id: 'three', name: 'Three' };
    const now: Project = { ...applyCalendars({ ...start, entries: {}, links: [], manual: {}, novels: [] }, [three, one, two], []).project, damaged: [{ id: 'q', path: 'entries/q--q.md', reason: '', text: '' }] };
    expect(restoreSome(now, kept(start), settings).project.calendars.map((c) => c.id)).toContain('three');
  });
  it('an entry together with the settings: with the date of then', () => {
    const now = edit(swapped(), 'a', { tags: [year('7')] });
    const then = kept(start);
    const { project } = restoreSome(now, then, { ...settings, entries: ['a'] });
    expect(read(project, 'a')).toEqual(read(then, 'a'));
    expect(read(project, 'x')).toEqual(read(now, 'x'));
  });
  it('an entry or the timeline alone: read as then, under the main calendar of now', () => {
    const then = kept(start);
    const now = edit(swapped(), 'a', { tags: [year('7')] });
    const alone = restoreSome(now, then, { entries: ['a'], novels: [] }).project;
    expect(read(alone, 'a')).toEqual(read(then, 'a'));
    const places = restoreSome(now, then, { entries: [], novels: [], timeline: true }).project;
    expect(placeIn(places, 'b', one.id)).toBe(placeIn(then, 'b', one.id));
    expect(placeIn(places, 'u', one.id)).toBe(placeIn(now, 'u', one.id)); // made since then
    const deleted = restoreSome(ok(ops.deleteEntry(now, 'b')), then, { entries: ['b'], novels: [] }).project;
    expect(placeIn(deleted, 'b', one.id)).toBe(placeIn(then, 'b', one.id));
  });
  it('an old text of one entry: read in the main calendar of its time, as long as that one is there', () => {
    const now = swapped(); // 'two' is the main one now
    const old = { ...entry('x'), tags: [year('1200')] };
    expect(asReadIn(now, old, one.id).tags).toEqual([year('1200', one.id)]);
    expect(asReadIn(now, { ...old, tags: [year('1200', 'two')] }, one.id).tags).toEqual([year('1200')]);
    for (const main of ['two', null]) expect(asReadIn(now, old, main)).toBe(old);
    expect(asReadIn(now, old, 'gone').tags).toEqual([year('1200', 'gone')]); // it can come back with the entry
    const undated = entry('y');
    expect(asReadIn(now, undated, one.id)).toBe(undated);
  });
  it('the row of an old text names the calendar of then only for dates that do not name one', () => {
    const now = swapped(); // 'two' is the main one now
    const says = (main: string | null, ...tags: Tag[]) => datesReadAs(now, { ...entry('x'), tags }, main);
    expect(says(one.id, year('1200'))).toBe(`dates in ${one.name}`);
    expect(says(one.id, year('638', 'two'))).toBeUndefined(); // it only loses the name
    expect(says(one.id, year('638', one.id))).toBeUndefined();
    expect(says(one.id, year('1200'), year('638', 'two'))).toBe(`some dates in ${one.name}`);
    expect(says(one.id)).toBeUndefined();
    for (const main of ['two', 'gone', null]) expect(says(main, year('1200'))).toBeUndefined();
    expect(datesReadAs(now, { ...entry('x'), tags: [year('1')] }, 'gone', [{ ...one, id: 'gone', name: 'Old' }])).toBe('dates in Old');
  });
  it('random projects: each date stays as it was, and a restored one is as then', () => {
    const calendars = ['c0', 'c1', 'c2'].map((id) => ({ ...one, id, name: id }));
    for (let seed = 1; seed <= 400; seed++) {
      const rnd = numbers(seed);
      const some = <T,>(list: T[]) => list.filter(() => rnd(2));
      const order = <T,>(list: T[]) => list.map((x) => [rnd(1000), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const matched = calendars.slice(1).map((c, i): CalendarMatch => ({ id: `m${i}`, kind: 'dates', a: 'c0', b: c.id, aDate: { year: 1, item: 0, day: 1 }, bDate: { year: 101 + i * 50, item: 0, day: 1 } }));
      const dates = (p: Project, id: string): Project => {
        const own = order(some(p.calendars.map((c) => c.id))).slice(0, 2);
        const tags = own.flatMap((c) => [year(rnd(5) ? String(1 + rnd(900)) : 'soon', c === p.calendars[0].id && rnd(3) ? undefined : c)]);
        const q = dated(p, id, ...tags);
        return rnd(3) ? q : { ...q, manual: { ...q.manual, [id]: { tDay: rnd(100000), lane: 1 } } };
      };
      const make = (p: Project, ids: string[]) => ids.reduce(dates, p);
      const change = (p: Project) => {
        const next = order([calendars[0], ...some(calendars.slice(1))]);
        return applyCalendars(p, next, matched).project;
      };
      let first: Project = { ...newProject('F'), calendars: [calendars[0], ...some(calendars.slice(1))] };
      first = change({ ...first, matches: matched.filter((m) => first.calendars.some((c) => c.id === m.b)) });
      first = make(first, ['a', 'b', 'c']);
      const then = kept(first);
      const now = make(change(first), some(['a', 'd', 'e']));
      const chosen: Chosen = { entries: some(['a', 'b']), novels: [], settings: !!rnd(2), timeline: !!rnd(2) };
      const before = JSON.stringify(now);
      const { project } = restoreSome(now, then, chosen);
      expect(JSON.stringify(now)).toBe(before);
      const main = now.calendars[0].id;
      for (const id of Object.keys(now.entries)) {
        // a date whose calendar was not there can have it again now, and is then read
        const same = (p: Project) => read(p, id).map((d, i) => (read(now, id)[i]?.[3] === 'no-calendar' ? d.slice(0, 2) : d));
        if (!chosen.entries.includes(id)) expect([seed, id, same(project)]).toEqual([seed, id, same(now)]);
        // its place: at the same day of the calendar that was the main one
        const sys = systemOf(project);
        if (!chosen.timeline && now.manual[id] && sys.status.get(main) && sys.status.get(main) !== 'unmatched') expect([seed, id, placeIn(project, id, main)]).toEqual([seed, id, placeIn(now, id, main)]);
      }
      for (const id of chosen.entries.filter((x) => then.entries[x])) expect([seed, id, read(project, id).map((d) => d.slice(0, 2))]).toEqual([seed, id, read(then, id).map((d) => d.slice(0, 2))]);
    }
  });
});

describe('a calendar that a restored date needs and that is gone', () => {
  const base = world();
  const one = base.calendars[0];
  const cal = (id: string) => ({ ...one, id, name: id.toUpperCase() });
  /** year 1 of the first is year `of` of the second */
  const match = (id: string, a: string, b: string, of = 101): CalendarMatch => ({ id, kind: 'dates', a, b, aDate: { year: 1, item: 0, day: 1 }, bDate: { year: of, item: 0, day: 1 } });
  const year = (value: string, calendar?: string): Tag => ({ type: 'year', value, ...(calendar ? { calendar } : {}) });
  const dated = (p: Project, id: string, ...tags: Tag[]): Project => ({ ...p, entries: { ...p.entries, [id]: { ...entry(id), tags } } });
  const read = (p: Project, id: string) => systemOf(p).resolve(p.entries[id].tags).dates.map((d) => [d.calendar, d.written, d.date?.local ?? null, d.problems.map((x) => x.code).join()]).sort();
  const ids = (p: Project) => p.calendars.map((c) => c.id);
  const matches = (p: Project) => p.matches.map((m) => m.id);
  /** the version: `old` is the main one, then `two` and `x`; a is dated in `old`, b in `x` */
  const version = () => {
    let p: Project = { ...base, calendars: [cal('old'), cal('two'), cal('x')], matches: [match('m1', 'old', 'two'), match('m2', 'two', 'x', 301)] };
    p = dated(p, 'a', year('500'));
    return kept(dated(p, 'b', year('700', 'x')));
  };
  /** since then `old` and `x` were deleted */
  const now = (): Project => {
    const p: Project = { ...base, calendars: [cal('two')], matches: [], view: { ...base.view, calendar: 'two' } };
    return dated(dated(p, 'a', year('1')), 'b', year('2'));
  };
  const only = (...entries: string[]): Chosen => ({ entries, novels: [] });

  it('comes back at the end of the list, with its matches, and the date reads as then', () => {
    const then = version();
    const { project, came } = restoreSome(now(), then, only('a'));
    expect([ids(project), matches(project), project.view.calendar, came]).toEqual([['two', 'old'], ['m1'], 'two', ['OLD']]);
    expect(read(project, 'a')).toEqual(read(then, 'a'));
    expect(read(project, 'b')).toEqual(read(now(), 'b'));
    const b = restoreSome(now(), then, only('b'));
    expect([ids(b.project), matches(b.project), b.came]).toEqual([['two', 'x'], ['m2'], ['X']]);
    expect(read(b.project, 'b')).toEqual(read(then, 'b'));
    const both = restoreSome(now(), then, only('a', 'b')).project;
    expect([ids(both), matches(both)]).toEqual([['two', 'old', 'x'], ['m1', 'm2']]);
  });
  it('also for a scene that comes back with its novel, and not for places alone', () => {
    const then = version();
    const gone = ok(ops.deleteEntry(now(), 'a'));
    expect(ids(restoreSome(gone, then, { entries: [], novels: ['n'] }).project)).toEqual(['two', 'old']);
    expect(ids(restoreSome(now(), then, { entries: [], novels: [], timeline: true }).project)).toEqual(['two']);
  });
  it('one that is there is used as it is, and one that the version does not know stays unknown', () => {
    const mine = { ...cal('old'), name: 'Changed' };
    const p: Project = { ...now(), calendars: [cal('two'), mine] };
    const used = restoreSome(p, version(), only('a'));
    expect([used.project.calendars, used.came]).toEqual([p.calendars, []]);
    const then = version();
    const unknown = restoreSome(now(), { ...then, entries: { ...then.entries, a: { ...then.entries.a, tags: [year('3', 'never')] } } }, only('a'));
    expect([ids(unknown.project), unknown.came]).toEqual([['two'], []]);
  });
  it('a match that would move what stands now, or contradict, is left out', () => {
    // u has no match now, and would get a place by the one of x
    const then = version();
    const u = cal('u');
    const before: Project = { ...then, calendars: [...then.calendars, u], matches: [...then.matches, match('mu', 'x', 'u', 51)] };
    const p: Project = { ...now(), calendars: [cal('two'), u] };
    const moved = restoreSome(p, before, only('b')).project;
    expect([ids(moved), matches(moved)]).toEqual([['two', 'u', 'x'], ['m2']]);
    expect(systemOf(moved).epoch.get('u')).toBe(systemOf(p).epoch.get('u'));
    // u is matched now, and not as the version matched it with x
    const q: Project = { ...p, matches: [match('now', 'two', 'u', 9)] };
    const against = restoreSome(q, before, only('b')).project;
    expect([matches(against), systemOf(against).matchStates.every((m) => m.ok)]).toEqual([['now', 'm2'], true]);
  });
  it('a match is not taken over when the project has one with its id', () => {
    const p: Project = { ...now(), calendars: [cal('two'), cal('u')], matches: [match('m1', 'two', 'u')] };
    expect(restoreSome(p, version(), only('a')).project.matches).toEqual(p.matches);
  });
  it('one that has the name of another calendar gets a name of its own', () => {
    const p: Project = { ...now(), calendars: [cal('two'), { ...cal('u'), name: ' Old ' }, { ...cal('v'), name: 'OLD (restored)' }] };
    const { project, came } = restoreSome(p, version(), only('a'));
    expect([project.calendars.map((c) => c.name), came]).toEqual([['TWO', ' Old ', 'OLD (restored)', 'OLD (restored 2)'], ['OLD (restored 2)']]);
    // two that come back at once are told apart as well
    const then = version();
    const twins = { ...then, calendars: then.calendars.map((c) => (c.id === 'x' ? { ...c, name: 'OLD' } : c)) };
    expect(restoreSome(now(), twins, only('a', 'b')).came).toEqual(['OLD', 'OLD (restored)']);
    // a row of the list says the name of then, also when the calendar has come back under another one
    expect(datesReadAs(project, { ...entry('a'), tags: [{ type: 'year', value: '1' }] }, 'old', then.calendars)).toBe('dates in OLD');
  });
  it('a match by an entry comes back only when that entry is there with both dates', () => {
    const then = version();
    const byEntry: CalendarMatch = { id: 'me', kind: 'event', a: 'two', b: 'old', entry: 'c' };
    const before = { ...dated(then, 'c', year('10', 'two'), year('20')), calendars: then.calendars, matches: [byEntry] };
    expect(matches(restoreSome(now(), before, only('a')).project)).toEqual([]);
    expect(matches(restoreSome(dated(now(), 'c', year('10'), year('20', 'old')), before, only('a')).project)).toEqual(['me']);
    expect(matches(restoreSome(dated(now(), 'c', year('10')), before, only('a', 'c')).project)).toEqual(['me']);
  });
  it('random versions with calendars that were deleted since', () => {
    const all = ['c0', 'c1', 'c2', 'c3'].map(cal);
    let came = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const rnd = numbers(seed);
      const some = <T,>(list: T[]) => list.filter(() => rnd(2));
      const order = <T,>(list: T[]) => list.map((x) => [rnd(1000), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const pairs = () => all.flatMap((a, i) => all.slice(i + 1).map((b, j): CalendarMatch => match(`${a.id}${b.id}-${rnd(3)}`, a.id, b.id, 101 + j * 40)));
      const pick = (p: Project) => pairs().filter((m) => !rnd(3) && [m.a, m.b].every((id) => p.calendars.some((c) => c.id === id)));
      const dates = (p: Project, id: string): Project => {
        const own = order(some(p.calendars.map((c) => c.id))).slice(0, 2);
        const q = dated(p, id, ...own.map((c) => year(rnd(5) ? String(1 + rnd(900)) : 'soon', c === p.calendars[0].id && rnd(3) ? undefined : c)));
        return rnd(3) ? q : { ...q, manual: { ...q.manual, [id]: { tDay: rnd(100000), lane: 1 } } };
      };
      let first: Project = { ...base, calendars: order([all[0], ...some(all.slice(1))]) };
      first = { ...first, matches: pick(first) };
      for (const id of ['a', 'b', 'c', 'd']) first = dates(first, id);
      const then = kept(first);
      // calendars are deleted, and others come
      let next = order([...some(first.calendars), ...some(all.filter((c) => !first.calendars.includes(c)))]);
      if (!next.length) next = [all[rnd(4)]];
      let p = applyCalendars(first, next, first.matches).project;
      p = { ...p, matches: [...p.matches, ...pick(p).filter((m) => !p.matches.some((x) => x.id === m.id))] };
      for (const id of some(['a', 'c'])) p = dates(p, id);
      const chosen: Chosen = { entries: some(['a', 'b', 'c']), novels: [], timeline: !rnd(4) };
      const before = JSON.stringify(p);
      const result = restoreSome(p, then, chosen);
      const { project } = result;
      expect(JSON.stringify(p)).toBe(before);
      came += result.came.length;
      expect([seed, ids(project).slice(0, p.calendars.length), project.view.calendar]).toEqual([seed, ids(p), p.view.calendar]);
      expect([seed, project.matches.slice(0, p.matches.length)]).toEqual([seed, p.matches]);
      for (const c of p.calendars) expect([seed, c.id, systemOf(project).epoch.get(c.id)]).toEqual([seed, c.id, systemOf(p).epoch.get(c.id)]);
      for (const id of chosen.entries) expect([seed, id, read(project, id)]).toEqual([seed, id, read(then, id)]);
      // a date whose calendar was not there can have it again now, and is then read
      for (const id of Object.keys(p.entries).filter((x) => !chosen.entries.includes(x))) {
        const same = (q: Project) => read(q, id).map((d, i) => (read(p, id)[i]?.[3] === 'no-calendar' ? d.slice(0, 2) : d));
        expect([seed, id, same(project)]).toEqual([seed, id, same(p)]);
        if (!chosen.timeline) expect([seed, id, project.manual[id]]).toEqual([seed, id, p.manual[id]]);
      }
    }
    expect(came).toBeGreaterThan(100);
  });
});

describe('all of it back', () => {
  it('everything is as it was then, except what the writer looks at', () => {
    const p = world();
    const now = { ...ok(ops.addEntry(ok(ops.deleteEntry(edit(p, 'a', { body: 'newer' }), 'b')), 'Later')), name: 'V', novels: [], view: { ...p.view, pxPerDay: 7, axisAlign: 'top' as const, workspace: { ...p.view.workspace, view: 'write' as const } } };
    const back = restoreAll(now, kept(p));
    expect(differencesBetween(p, back)).toEqual([]);
    expect(back.view).toEqual(now.view);
    expect(back.entries.c).toBe(now.entries.c); // the same, so its file stays as it is
    expect(parseProject(serializeProject(back)).links).toEqual(p.links);
  });
});

describe('the room on the line', () => {
  const years = (p: Project) => layoutOf(p).scale.segments.map((s) => Math.round(s.x1 - s.x0));
  /** `before`: no list yet. `after`: b lost its connection to a, and the list keeps the room for it. */
  const two = () => {
    const p: Project = { ...newProject('R'), entries: Object.fromEntries([entry('a', undefined, 1000), entry('b'), entry('c', undefined, 1002), entry('d', undefined, 1003)].map((e) => [e.id, e])) };
    let q: Project = { ...p, view: { ...p.view, scaleMode: 'room' } };
    for (const [x, y] of [['a', 'b'], ['b', 'c'], ['c', 'd']]) q = ok(ops.connect(q, x, y));
    const before = arrangeByHand(q);
    return { before, after: keepPlaces(before, { ...before, links: before.links.filter((l) => l.source !== 'a') }) };
  };
  const timelineOnly = { entries: [], novels: [], timeline: true };

  it('a version from before the list gives the line that it had', () => {
    const { before, after } = two();
    const then = kept(before);
    const computed = { ...after, room: undefined };
    expect(years(computed)).not.toEqual(years(then)); // or this would show nothing
    for (const restored of [restoreAll(after, then), restoreSome(after, then, timelineOnly).project]) {
      const now = keepPlaces(after, restored);
      expect(now.room).toBeUndefined();
      expect(years(now)).toEqual(years(then));
    }
  });

  it('a version with the list brings it back', () => {
    const { before, after } = two();
    for (const restored of [restoreAll(before, kept(after)), restoreSome(before, kept(after), timelineOnly).project]) expect(keepPlaces(before, restored).room).toEqual(after.room);
  });

  it('is named in a comparison only where the years stand elsewhere', () => {
    const { after } = two();
    const without = { ...after, room: undefined };
    expect(names(after, without)).toEqual(['timeline changed']);
    const d = differencesBetween(after, without)[0];
    expect(textOf(d, after, without)).toContain('Room on the line: 2 between A and C');
    expect(names(after, { ...after, room: [...after.room!, ['nobody', 'c', 1]] })).toEqual([]);
  });
});
