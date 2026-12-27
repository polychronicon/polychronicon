// The file of an entry is missing while the project is opened, for example because a sync was late.

import { describe, expect, it } from 'vitest';
import { applyCalendars } from './cal/projectOps';
import { standardCalendar } from './cal/templates';
import { copyEntries, pasteClip, serializeClip } from './clipboard';
import { diffFiles, entryPath, parseProject, savedUnderOldName, serializeProject } from './format';
import { layoutTimeline } from './layout';
import { type Entry, newEntry, type Project } from './model';
import { splitEntry, undoSplit } from './novel';
import { addNext, connect, dayOfFn, deleteEntry, disconnect, graphOf, type OpResult, setTags, updateEntry } from './ops';
import { timelineOrder } from './order';
import { sampleProject } from './sample';
import { numbers, randomTimeline, timeline } from './testTimeline';
import { timelineView } from './visibility';

type Files = Record<string, string>;
const done = (r: OpResult): Project => {
  if (!r.ok) throw new Error(r.reason);
  return r.project;
};

/** a > b > c > d with notes, places by hand, a novel, and all of them open in a tab */
function project(): Project {
  const p = timeline({ a: 100, b: 200, c: 300, d: null }, ['a>b', 'b>c', 'c>d']);
  p.links.forEach((l) => Object.assign(l, { id: `l-${l.source}${l.target}`, note: `why ${l.source}${l.target}` }));
  p.manual = { d: { tDay: 1, lane: 1 }, b: { tDay: 12.5, lane: -2, pinned: true }, c: { tDay: 40, lane: 0 }, a: { tDay: 3, lane: 2 } };
  p.novels = [{ id: 'n1', name: 'Book', contents: [{ scene: 'a' }, { scene: 'b' }, { scene: 'c' }] }];
  p.entries.a.tags.push({ type: 'character', value: 'b', entry: 'b' });
  p.entries.a.body = 'See [b](entry:b).';
  p.view.workspace.panes[0] = { tabs: ['a', 'b', 'c'], active: 'b' };
  p.view.workspace.panes[1] = { tabs: ['b'], active: 'b' };
  return p;
}
const all = project();
const files = serializeProject(all);
const without = (from: Files, ...ids: string[]): Files => Object.fromEntries(Object.entries(from).filter(([k]) => !ids.some((id) => k.endsWith(`--${id}.md`))));
/** put the files of these entries back, as they were */
const back = (to: Files, ...ids: string[]): Files => ({ ...to, ...Object.fromEntries(ids.map((id) => [entryPath(all.entries[id]), files[entryPath(all.entries[id])]])) });
const links = (p: Project) => p.links.map((l) => `${l.source}>${l.target}`).join(' ');
const inFile = (f: Files) => JSON.parse(f['timeline.json']) as { links: { id: string; source: string; target: string; note: string }[]; manual: object };
const linksInFile = (f: Files) => inFile(f).links.map((l) => `${l.source}>${l.target}`).join(' ');
/** open these files, change the project, and save it */
const session = (f: Files, change: (p: Project) => Project = (p) => p): Files => serializeProject(change(parseProject(f)));
const retitle = (p: Project) => done(updateEntry(p, 'd', { title: 'Changed' }));

describe('the file of an entry is missing', () => {
  it('nothing in the app knows of it: the project is as if the entry had never been connected or placed', () => {
    const { aside, ...open } = parseProject(without(files, 'b'));
    expect(aside).toBeDefined();
    // the same files, with every trace of b taken out of those two
    const bare = without(files, 'b');
    const { links: l, manual } = inFile(bare);
    const { b: _, ...others } = manual as Record<string, unknown>;
    bare['timeline.json'] = JSON.stringify({ ...JSON.parse(bare['timeline.json']), links: l.filter((x) => x.source !== 'b' && x.target !== 'b'), manual: others });
    const proj = JSON.parse(bare['project.json']);
    proj.view.workspace.panes = [{ tabs: ['a', 'c'], active: 'a' }, ...Array(3).fill({ tabs: [], active: null })];
    bare['project.json'] = JSON.stringify(proj);
    expect(open).toEqual(parseProject(bare));
    expect(links(open)).toBe('c>d');
  });

  it('it is not copied, pasted or taken to another project', () => {
    const p = parseProject(without(files, 'b'));
    const clip = copyEntries(p, ['a', 'b', 'c', 'd'], new Map(), 'root')!;
    expect(clip.entries.map((e) => e.src)).toEqual(['a', 'c', 'd']);
    expect(serializeClip(clip)).not.toMatch(/why ab|why bc|aside/);
    const other = timeline({ x: 1 });
    const pasted = pasteClip(other, clip);
    if (!pasted.ok) throw new Error(pasted.reason);
    expect(pasted.project.aside).toBeUndefined();
    expect(serializeProject(pasted.project)['timeline.json']).not.toMatch(/"b"|why ab|why bc/);
    // what is set aside in the project that is pasted into stays there
    const into = pasteClip(p, clip);
    expect(into.ok && into.project.aside).toEqual(p.aside);
    expect(parseProject(serializeProject(other)).aside).toBeUndefined();
  });

  it.each([[[]], [['b']], [['a']], [['d']], [['b', 'c']], [['a', 'b', 'c', 'd']]])('opening and saving without a change changes no file (missing: %j)', (ids) => {
    const f = without(files, ...ids);
    expect(diffFiles(f, session(f))).toEqual({ write: {}, remove: [] });
    expect(session(f)).toEqual(f);
  });

  it('the same with each entry of the sample world missing in turn, also the one that matches its two calendars', () => {
    const sample = serializeProject(sampleProject());
    const entries = Object.keys(sample).filter((k) => k.startsWith('entries/'));
    expect(entries.length).toBe(9);
    for (const k of entries) {
      const { [k]: _, ...f } = sample;
      expect(session(f), k).toEqual(f);
    }
  });

  it('nothing is set aside when nothing is missing', () => expect('aside' in parseProject(files)).toBe(false));

  it('after a save, connections with their notes and the place by hand are back when the file is, at their old place', () => {
    const saved = session(without(files, 'b'), (p) => done(connect(retitle(p), 'a', 'd', 'new')));
    expect(linksInFile(saved)).toBe('a>b b>c c>d a>d');
    const p = parseProject(back(saved, 'b'));
    expect(p.links.map(({ id, note }) => [id, note]).slice(0, 3)).toEqual([['l-ab', 'why ab'], ['l-bc', 'why bc'], ['l-cd', 'why cd']]);
    expect(p.manual).toEqual(all.manual);
    expect(Object.keys(p.manual)).toEqual(Object.keys(all.manual));
    expect(p.aside).toBeUndefined();
    expect(p.view.workspace.panes[0]).toEqual({ tabs: ['a', 'b', 'c'], active: 'b' });
    expect(p.novels[0].contents).toEqual(all.novels[0].contents);
    expect(p.entries.a).toEqual(parseProject(files).entries.a); // with its tag and its link
  });

  it('the open tabs are kept until others are opened', () => {
    const p = parseProject(without(files, 'b'));
    const { workspace } = p.view;
    const set = (w: Partial<typeof workspace>) => serializeProject({ ...p, view: { ...p.view, workspace: { ...workspace, ...w } } })['project.json'];
    expect(set({ focused: 1 })).toContain(`"active": "b"`);
    expect(set({ panes: workspace.panes.map((x) => ({ ...x })) })).not.toContain(`"active": "b"`);
  });

  it('a connection between two missing entries stays, and is back when both are', () => {
    let f = session(without(files, 'b', 'c'), retitle);
    expect(linksInFile(f)).toBe('a>b b>c c>d');
    f = session(back(f, 'b'), retitle);
    expect(links(parseProject(f))).toBe('a>b');
    expect(linksInFile(f)).toBe('a>b b>c c>d');
    const p = parseProject(back(f, 'b', 'c'));
    expect(links(p)).toBe('a>b b>c c>d');
    expect(p.manual).toEqual(all.manual);
  });

  it('what is broken in another way is dropped, as before', () => {
    const broken = [null, 'a>gone', {}, { source: 'a', target: 'gone' }, { id: '', source: 'a', target: 'gone' }, { id: 'x', target: 'gone' }, { id: 'x', source: 'a' }, { id: 'x', source: 'a', target: 7 }, { id: 'x', source: ['a'], target: 'gone' }];
    const f = without(files, 'b');
    const tl = { ...inFile(f), links: [...inFile(f).links, ...broken], manual: { ...inFile(f).manual, gone: { tDay: 'x', lane: 1 }, gone2: null } };
    expect(session({ ...f, 'timeline.json': JSON.stringify(tl) })).toEqual(f);
  });

  it('a project from before the new name works the same way', () => {
    const old = Object.fromEntries(Object.entries(without(files, 'b')).map(([k, v]) => [k, v.replace('"format": "polychronicon-', '"format": "chronicle-')]));
    expect(savedUnderOldName(old)).toBe(true);
    // everything but the name is as it was, so the first save changes nothing else
    expect(session(old)).toEqual(without(files, 'b'));
    expect(links(parseProject(back(session(old, retitle), 'b')))).toBe('a>b b>c c>d');
  });
});

describe('changes while a file is missing', () => {
  it('an entry that is deleted takes its connections along for good, also those that nobody saw', () => {
    const p = parseProject(without(files, 'b'));
    const gone = done(deleteEntry(p, 'a'));
    const f = serializeProject(gone);
    expect(linksInFile(f)).toBe('b>c c>d');
    // undo is the project from before, and redo the one after it
    expect(serializeProject(p)).toEqual(without(files, 'b'));
    const later = parseProject(back(session(f), 'b'));
    expect(links(later)).toBe('b>c c>d');
    expect(JSON.stringify(later.links)).not.toContain('"a"');
    // also when its own file is put back by hand
    expect(links(parseProject(back(f, 'a', 'b')))).toBe('b>c c>d');
  });

  it('the others keep their order when what stood between them is taken away', () => {
    const p = project();
    p.links.push({ id: 'l-ad', source: 'a', target: 'd', note: '' }, { id: 'l-bd', source: 'b', target: 'd', note: '' }); // a>b b>c c>d a>d b>d
    p.manual = { a: p.manual.a, b: p.manual.b, d: p.manual.d, c: p.manual.c };
    const f = session(without(serializeProject(p), 'b', 'c'), (q) => done(connect(done(disconnect(q, 'l-ad')), 'd', 'a')));
    expect(linksInFile(f)).toBe('a>b b>c c>d b>d d>a');
    const g = session(without(serializeProject(p), 'b', 'c'), (q) => done(deleteEntry(q, 'd')));
    expect(linksInFile(g)).toBe('a>b b>c');
    expect(Object.keys(inFile(g).manual)).toEqual(['a', 'b', 'c']);
  });

  it('an entry put in after another one, and the second half of a split, take over what led on, as with the file there', () => {
    const p = parseProject(without(files, 'b'));
    const next = addNext(p, 'a');
    if (!next.ok) throw new Error(next.reason);
    expect(links(parseProject(back(serializeProject(next.project), 'b')))).toBe(`${next.id}>b b>c c>d a>${next.id}`);
    const half: Entry = { ...newEntry('a (2)'), id: 'a2' };
    const split = splitEntry(p, 'a', half);
    expect(links(parseProject(back(serializeProject(split), 'b')))).toBe('a2>b b>c c>d a>a2');
    expect(undoSplit(split, 'a', 'a2')).toEqual(p);
  });

  it('a new main calendar moves the place by hand along with the others', () => {
    const second = { ...standardCalendar(), id: 'c2', name: 'Second' };
    const p = parseProject(without(files, 'b'));
    const match = { id: 'm', a: p.calendars[0].id, b: 'c2', kind: 'dates' as const, aDate: { year: 100, item: 0, day: 1 }, bDate: { year: 1, item: 0, day: 1 } };
    const two = applyCalendars(p, [...p.calendars, second], [match]).project;
    const swap = (x: Project) => applyCalendars(x, [x.calendars[1], x.calendars[0]], x.matches).project;
    const shifted = parseProject(back(serializeProject(swap(two)), 'b')).manual;
    const by = shifted.a.tDay - all.manual.a.tDay;
    expect(Math.abs(by)).toBeGreaterThan(30000);
    expect(shifted.b).toEqual({ ...all.manual.b, tDay: all.manual.b.tDay + by });
  });

  it('a date that was changed in the meantime: the connection is shown and runs backwards, as after a change of the calendar', () => {
    const f = session(without(files, 'b'), (p) => done(setTags(p, 'a', [{ type: 'year', value: '250' }])));
    const p = parseProject(back(f, 'b'));
    expect(links(p)).toBe('a>b b>c c>d');
    expect(p.aside).toBeUndefined();
    works(p);
  });
});

/** everything that reads the connections can work with them */
function works(p: Project) {
  const ids = Object.keys(p.entries);
  expect(timelineOrder(p, ids).sort()).toEqual([...ids].sort());
  timelineView(p);
  const input = { graph: graphOf(p), dayOf: dayOfFn(p), pxPerDay: 0.5, manual: p.manual };
  for (const autoLayout of [true, false]) expect(layoutTimeline({ ...input, autoLayout }).pos.size).toBe(ids.length);
}

describe('connections in a circle', () => {
  // while b is missing, nothing stands in the way of c > a
  const f = session(without(files, 'b'), (p) => done(connect(done(setTags(done(setTags(p, 'a', [])), 'c', [])), 'c', 'a', 'in the meantime')));

  it('the one that was made in the meantime wins; the oldest of the others is not shown, and stays in the file', () => {
    const whole = back(f, 'b');
    expect(linksInFile(whole)).toBe('a>b b>c c>d c>a');
    const p = parseProject(whole);
    expect(links(p)).toBe('b>c c>d c>a');
    works(p);
    expect(session(whole)).toEqual(whole);
    expect(linksInFile(session(whole, retitle))).toBe('a>b b>c c>d c>a');
  });

  it('it is back once the other one is taken away, and never when one of its entries is deleted', () => {
    const p = parseProject(back(f, 'b'));
    const free = done(disconnect(p, p.links.find((l) => l.source === 'c' && l.target === 'a')!.id));
    expect(links(parseProject(serializeProject(free)))).toBe('a>b b>c c>d');
    expect(linksInFile(serializeProject(done(deleteEntry(p, 'b'))))).not.toContain('b');
  });

  it('it stays older than what is new, also when the connection before it in the file was taken away', () => {
    const p = project();
    p.links = [p.links[2], p.links[0], p.links[1]]; // c>d first
    for (const id of ['a', 'c']) p.entries[id].tags = [];
    const saved = session(without(serializeProject(p), 'b'), (q) => done(connect(done(disconnect(q, 'l-cd')), 'c', 'a')));
    expect(linksInFile(saved)).toBe('a>b b>c c>a');
    expect(links(parseProject(back(saved, 'b')))).toBe('b>c c>a');
  });

  it('a file that is damaged by hand opens too: an entry that follows itself, a circle, and one connection twice', () => {
    const link = (id: string, source: string, target: string) => ({ id, source, target, note: id });
    const tl = { ...inFile(files), links: [link('1', 'a', 'a'), link('2', 'd', 'a'), ...inFile(files).links, link('3', 'a', 'b')] };
    const damaged = { ...files, 'timeline.json': JSON.stringify(tl, null, 2) + '\n' };
    const p = parseProject(damaged);
    expect(links(p)).toBe('a>b b>c c>d a>b'); // both of the double one, as before: the writer sees them and can take one away
    works(p);
    expect(session(damaged)).toEqual(damaged);
  });
});

it('random projects with random files missing lose nothing, whatever is done in the meantime', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const rnd = numbers(seed);
    let p = randomTimeline(rnd);
    const ids = Object.keys(p.entries);
    for (const id of ids) if (rnd(2)) p = { ...p, manual: { ...p.manual, [id]: { tDay: rnd(99), lane: rnd(5) } } };
    const f = serializeProject(p);
    const missing = ids.filter(() => !rnd(3));
    const gap = without(f, ...missing);
    expect(session(gap), `seed ${seed}`).toEqual(gap);
    const deleted = new Set<string>();
    const cut = new Set<string>();
    let q = parseProject(gap);
    for (let i = 0; i < 6; i++) {
      const there = Object.keys(q.entries);
      if (!there.length) break;
      const [x, y] = [there[rnd(there.length)], there[rnd(there.length)]];
      const what = rnd(4);
      if (what === 0) {
        q = done(deleteEntry(q, x));
        deleted.add(x);
      } else if (what === 1 && q.links.length) {
        const l = q.links[rnd(q.links.length)];
        cut.add(l.id);
        q = done(disconnect(q, l.id));
      } else {
        const r = connect(q, x, y);
        if (r.ok) q = r.project;
      }
      if (!rnd(3)) q = parseProject(serializeProject(q));
    }
    const saved = serializeProject(q);
    const whole = { ...saved, ...Object.fromEntries(missing.map((id) => [entryPath(p.entries[id]), f[entryPath(p.entries[id])]])) };
    const end = parseProject(whole);
    works(end);
    const left = new Set([...end.links, ...(end.aside?.links ?? []).map((x) => x.item)].map((l) => l.id));
    for (const l of p.links) expect(left.has(l.id), `seed ${seed}: ${l.source}>${l.target}`).toBe(!cut.has(l.id) && !deleted.has(l.source) && !deleted.has(l.target));
    for (const l of q.links) expect(end.links.some((x) => x.id === l.id), `seed ${seed}: what was made in the meantime wins`).toBe(true);
    for (const id of missing) expect(end.manual[id], `seed ${seed}`).toEqual(p.manual[id]);
    expect(session(whole)).toEqual(whole);
  }
}, 30_000);
