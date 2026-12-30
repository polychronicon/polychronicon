import { describe, expect, it } from 'vitest';
import { compareTexts } from './diff';
import { parseProject, serializeProject } from './format';
import { mistakesOf } from './mistakes';
import type { Entry, Project } from './model';
import { newEntry, newProject } from './model';
import * as ops from './ops';
import { arrangeByHand, keepPlaces, layoutOf } from './places';
import { differencesBetween, projectThen, restoreAll, restoreSome, textOf } from './restore';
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
    let q = p;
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
