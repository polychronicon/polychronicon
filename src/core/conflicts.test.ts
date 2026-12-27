// More than one version of an entry: found in the files of a project, or because a file changed while the project was open.

import { describe, expect, it } from 'vitest';
import { type Choice, detailsThatDiffer, sameContent, type Settled, settleOpen } from './conflicts';
import { diffFiles, entryPath, findChanged, findConflicts, findVersions, openProject, parseEntry, parseProject, serializeEntry, serializeProject } from './format';
import type { Entry, Project } from './model';
import { deleteEntry, updateEntry } from './ops';
import { timeline } from './testTimeline';

type Files = Record<string, string>;

/** a > b > c, with b placed by hand, in a novel, open in a tab, and c with a tag that points at b */
function project(): Project {
  const p = timeline({ a: 100, b: 200, c: 300 }, ['a>b', 'b>c']);
  p.links.forEach((l) => Object.assign(l, { id: `l-${l.source}${l.target}`, note: `why ${l.source}${l.target}` }));
  p.manual = { b: { tDay: 12.5, lane: -2, pinned: true } };
  Object.assign(p.entries.b, { title: 'The letter', body: 'The real text.\n', updated: '2026-12-26T10:00:00.000Z' });
  p.entries.c.tags.push({ type: 'object', value: 'The letter', entry: 'b' });
  p.novels = [{ id: 'n1', name: 'Book', contents: [{ scene: 'a' }, { scene: 'b' }, { scene: 'c' }] }];
  p.view.workspace.panes[0] = { tabs: ['b'], active: 'b' };
  return p;
}
const all = project();
const files = serializeProject(all);
const B = 'entries/the-letter--b.md';
const second = (change: Partial<Entry> = {}): string => serializeEntry({ ...all.entries.b, body: 'The other text.\n', updated: '2026-12-20T10:00:00.000Z', ...change });
const reversed = (f: Files): Files => Object.fromEntries(Object.entries(f).reverse());

/** what the app does with a folder: find, ask, open, save. What the save writes over or removes comes to stand in `trash`. */
function open(folder: Files, ...choices: Choice[]) {
  const conflicts = findConflicts(folder);
  expect(conflicts.length).toBe(choices.length);
  const { project: p, known, dropped, differs } = openProject(folder, conflicts.map((conflict, i) => ({ conflict, choice: choices[i] })));
  const { write, remove } = diffFiles(known, serializeProject(p));
  const now = { ...folder, ...write };
  for (const k of remove) delete now[k];
  return { p, now, write, remove, differs, trash: [...remove.map((k) => folder[k]), ...Object.values(dropped)] };
}
const settledAs = (p: Project) => ({ links: p.links, manual: p.manual, novels: p.novels, panes: p.view.workspace.panes, aside: p.aside });

const names = {
  'Syncthing': 'entries/the-letter--b.sync-conflict-20261226-101500-ABCDEFG.md',
  'Dropbox': "entries/the-letter--b (Someone's conflicted copy 2026-12-26).md",
  'OneDrive': 'entries/the-letter--b-LAPTOP.md',
  'Windows': 'entries/the-letter--b - Copy.md',
  'another title': 'entries/a-letter--b.md',
};

describe.each(Object.entries(names))('a second file as %s leaves it', (_program, S) => {
  const other = S === names['another title'] ? second({ title: 'A letter' }) : second();
  const folder = { ...files, [S]: other };

  it('is found, in every order of the files, and without an answer nothing opens', () => {
    for (const f of [folder, reversed(folder)]) {
      expect(findConflicts(f).map((c) => [c.id, c.versions.map((v) => [v.path, v.newest])])).toEqual([['b', [[B, true], [S, false]]]]);
      expect(() => openProject(f)).toThrow('none was chosen');
    }
  });

  it('version 1 is kept: its file stays as it is, the other one goes to .trash', () => {
    const { p, now, write, trash } = open(folder, 0);
    expect(p.entries.b).toEqual(all.entries.b);
    expect(settledAs(p)).toEqual(settledAs(all));
    expect({ now, write, trash }).toEqual({ now: files, write: {}, trash: [other] });
  });

  it('version 2 is kept: the text that is written over goes to .trash too', () => {
    const { p, now, trash } = open(folder, 1);
    expect(p.entries.b.body).toBe('The other text.\n');
    expect(settledAs(p)).toEqual(settledAs(all));
    expect(now[entryPath(p.entries.b)]).toBe(other);
    expect(Object.keys(now).filter((k) => k.includes('--b')).length).toBe(1);
    expect(trash).toContain(files[B]);
    expect(p.entries.c.tags.at(-1)!.value).toBe(p.entries.b.title);
  });

  it('both are kept: the first one keeps everything, the other becomes an entry of its own', () => {
    const { p, now } = open(folder, 'all');
    expect(p.entries.b).toEqual(all.entries.b);
    expect(settledAs(p)).toEqual(settledAs(all));
    const copy = Object.values(p.entries).find((e) => !all.entries[e.id])!;
    expect(copy.body).toBe('The other text.\n');
    expect(copy.title).toBe(S === names['another title'] ? 'A letter (copy)' : 'The letter (copy)');
    expect(copy.tags).toEqual(all.entries.b.tags);
    expect(Object.keys(now).sort()).toEqual([...Object.keys(files), entryPath(copy)].sort());
    // and that is the end of it
    const again = open(now);
    expect({ write: again.write, remove: again.remove, differs: again.differs }).toEqual({ write: {}, remove: [], differs: false });
  });
});

it('three files with the same id: each can be kept, or all of them', () => {
  const [S, D] = [names.Syncthing, names.Dropbox];
  const folder = { ...files, [S]: second(), [D]: second({ body: 'The third text.\n', updated: '2026-12-22T10:00:00.000Z' }) };
  expect(findConflicts(folder)[0].versions.map((v) => v.path)).toEqual([B, D, S]); // the app's own name first, then the newest
  expect(open(folder, 2).p.entries.b.body).toBe('The other text.\n');
  expect(open(folder, 2).trash.sort()).toEqual([files[B], folder[D], folder[S]].sort());
  const { p, now } = open(folder, 'all');
  expect(Object.values(p.entries).map((e) => e.title).filter((t) => t.startsWith('The letter')).sort()).toEqual(['The letter', 'The letter (copy 2)', 'The letter (copy)']);
  expect(Object.values(p.entries).map((e) => e.body)).toEqual(expect.arrayContaining(['The real text.\n', 'The other text.\n', 'The third text.\n']));
  expect(findConflicts(now)).toEqual([]);
});

it('no file has the name that the app gives: the newest one comes first', () => {
  const { [B]: real, ...rest } = files;
  const folder = { ...rest, [names.Windows]: second(), [names.OneDrive]: real };
  expect(findConflicts(folder)[0].versions.map((v) => v.path)).toEqual([names.OneDrive, names.Windows]);
  expect(open(folder, 'all').p.entries.b.body).toBe('The real text.\n');
});

it('two entries with two files each: every one gets its own answer', () => {
  const folder = { ...files, [names.Syncthing]: second(), 'entries/a--a - Copy.md': serializeEntry({ ...all.entries.a, body: 'Another a.\n' }) };
  const { p } = open(folder, 0, 1);
  const byId = Object.fromEntries(findConflicts(folder).map((c, i) => [c.id, i]));
  expect(p.entries.a.body === 'Another a.\n').toBe(byId.a === 1);
  expect(p.entries.b.body === 'The other text.\n').toBe(byId.b === 1);
});

describe('when nothing has to be chosen', () => {
  it.each([
    ['the same file twice', files[B]],
    ['only the date is different', serializeEntry({ ...all.entries.b, updated: '2026-12-27T10:00:00.000Z', created: '2020-01-01T00:00:00.000Z' })],
    ['only the line ends are different', files[B].replace(/\n/g, '\r\n')],
    ['the tags are in another order', serializeEntry({ ...all.entries.b, tags: [...all.entries.b.tags].reverse() })],
  ])('%s: the second one goes to .trash, and nothing else changes', (_name, text) => {
    for (const f of [{ ...files, [names.Syncthing]: text }, reversed({ ...files, [names.Syncthing]: text })]) {
      const { p, now, write, differs } = open(f);
      expect(p.entries.b).toEqual(all.entries.b);
      expect({ now, write, differs }).toEqual({ now: files, write: {}, differs: false });
    }
  });

  it('a file that is empty or cut off is left alone, and an Untitled with nothing in it goes to .trash', () => {
    for (const text of ['', '\0\0', files[B].slice(0, 20)]) expect(open({ ...files, 'entries/x--b.md': text }).now['entries/x--b.md']).toBe(text);
    const untitled = 'entries/untitled--b.md';
    const { now, trash } = open({ ...files, [untitled]: second({ title: 'Untitled', body: '', tags: [] }) });
    expect(now).toEqual(files);
    expect(trash.length).toBe(1);
  });
});

describe('what counts as a difference', () => {
  const e = parseEntry(files[B], 'b');
  it.each<[string, Partial<Entry>, string, string[]]>([
    ['title', { title: 'Letters' }, 'Title', ['The letter', 'Letters']],
    ['type', { type: 'lore' }, 'Type', ['Scene', 'Lore']],
    ['category', { category: 'Drafts' }, 'Category', ['none', 'Drafts']],
    ['off the timeline', { hidden: true }, 'Timeline', ['shown', 'hidden']],
    ['image', { image: 'assets/x.png' }, 'Image', ['none', 'x.png']],
    ['a header key that the app does not know', { extra: { mood: 'dark' } }, 'Other', ['', 'mood: dark']],
  ])('%s', (_name, change, label, texts) => {
    const other = { ...e, ...change };
    expect(sameContent(e, other)).toBe(false);
    const [d, ...more] = detailsThatDiffer([e, other]);
    expect(more).toEqual([]);
    expect([d.label, d.values.map((list) => list.map((x) => x.text).join())]).toEqual([label, texts]);
    expect(findConflicts({ ...files, [names.Windows]: serializeEntry(other) }).length).toBe(1);
  });

  it('tags: only the one that differs is marked, also when only the entry it points at does', () => {
    const with2 = (entry?: string) => ({ ...e, tags: [{ type: 'character', value: 'Mira', ...(entry && { entry }) }, { type: 'place', value: 'Kessel' }] });
    expect(detailsThatDiffer([with2(), with2('a')])[0].values.map((list) => list.map((x) => [x.text, x.changed]))).toEqual([
      [['character: Mira', true], ['place: Kessel', false]],
      [['character: Mira', true], ['place: Kessel', false]],
    ]);
  });
});

describe('the date of a version', () => {
  const S = names.Syncthing;
  const dates = (folder: Files, times?: Record<string, number>) => findConflicts(folder, times)[0].versions.map((v) => [v.date, v.newest]);
  const day = (d: number) => Date.UTC(2026, 11, d, 10);

  it('is the one that the app wrote in the file, whatever the sync did with the date of the file', () => {
    expect(dates({ ...files, [S]: second() }, { [B]: day(1), [S]: day(28) })).toEqual([[day(26), true], [day(20), false]]);
  });
  it('is the one of the file when the text was changed outside the app, or when it has none', () => {
    const byHand = files[B].replace('real', 'changed');
    const noDate = second().replace(/updated: .*\n/, '');
    for (const text of [byHand, noDate]) expect(dates({ ...files, [S]: text }, { [B]: day(1), [S]: day(28) })).toEqual([[day(1), false], [day(28), true]]);
    expect(dates({ ...files, [S]: noDate })).toEqual([[day(26), false], [null, false]]);
  });
  it('none is the newest when two have the same date', () => {
    const [x, y] = [second({ body: 'One.\n' }), second({ body: 'Two.\n' })];
    expect(dates({ ...files, [S]: x, [names.Windows]: y }, { [B]: day(1), [S]: day(5), [names.Windows]: day(5) })).toEqual([[day(1), false], [day(5), false], [day(5), false]]);
  });
});

describe('the name of a file differs only in capitals', () => {
  it('it is the same file: nothing is written or removed, also when it is changed later', () => {
    const F = 'entries/The-Letter--b.md';
    const { [B]: real, ['novels/book--n1.json']: book, ...rest } = files;
    const folder = { ...rest, [F]: real, 'novels/Book--n1.json': book };
    const { p, write, remove, differs } = open(folder);
    expect({ write, remove, differs }).toEqual({ write: {}, remove: [], differs: false });
    expect(p.entries.b).toEqual(all.entries.b);
    const { known } = openProject(folder);
    const r = updateEntry(p, 'b', { body: 'New.\n' });
    const next = diffFiles(known, serializeProject(r.ok ? r.project : p));
    expect([Object.keys(next.write), next.remove]).toEqual([[B], []]);
    // and as the version that is not kept
    const other = open({ ...folder, [names.Syncthing]: second() }, 1);
    expect(other.remove).toEqual([names.Syncthing]);
    expect(other.trash).toContain(real);
  });

  it('two files on a disk that tells them apart, as on Linux, are two files', () => {
    const F = 'entries/The-Letter--b.md';
    expect(open({ ...files, [F]: files[B] })).toMatchObject({ now: files, remove: [F], trash: [files[B]] });
    expect(open({ ...files, [F]: second() }, 0)).toMatchObject({ now: files, remove: [F], trash: [second()] });
  });
});

describe('a byte order mark at the start of a file', () => {
  it('a whole file is the entry that it is', () => {
    const { p, now, remove } = open({ ...files, [B]: `\uFEFF${files[B]}` });
    expect(p.entries.b).toEqual(all.entries.b);
    expect({ now, remove }).toEqual({ now: files, remove: [] });
    expect(parseEntry('\uFEFFJust text', 'x').body).toBe('Just text');
  });
  it('a file that is cut off in its header is still not there yet', () => {
    expect(Object.keys(parseProject({ ...files, [B]: `\uFEFF${files[B].slice(0, 20)}` }).entries)).toEqual(['a', 'c']);
  });
  it('and in a second file it is no difference', () => expect(findConflicts({ ...files, [names.Windows]: `\uFEFF${files[B]}` })).toEqual([]));
});

it('an id is read as YAML reads it, also when the app did not write the header', () => {
  const E = 'entries/x--b.md';
  for (const head of ['id: b', 'id: "b"', "id: 'b'", 'id:   b', 'title: x\nid: b', 'id: b # mine']) {
    const text = `---\n${head}\ntype: lore\n---\nText`;
    expect([head, findVersions({ [B]: files[B], [E]: text }).map((v) => v.id)]).toEqual([head, ['b']]);
  }
  for (const [head, id] of [['id: 007', '7'], ['id: True', 'true'], ['id: null', 'b']]) expect(parseEntry(`---\n${head}\n---\nText`, 'b').id).toBe(id);
  expect(findVersions({ 'entries/a.md': '---\nid: True\n---\nx', 'entries/b.md': '---\nid: true\n---\ny' }).map((v) => v.id)).toEqual(['true']);
});

describe('a file changed on disk while the project was open', () => {
  const mine = (change: Partial<Entry>): Project => {
    const r = updateEntry(all, 'b', change);
    if (!r.ok) throw new Error(r.reason);
    return r.project;
  };
  const here = mine({ body: 'Written here.\n' });
  const found = (text: string, path = B) => ({ [path]: { text, modified: Date.parse('2026-12-20T10:00:00.000Z') } });
  const settle = (p: Project, text: string, choice: Choice, path = B) => {
    const { conflicts } = findChanged(p, files, found(text, path));
    expect(conflicts.length).toBe(1);
    return conflicts.reduce((q, conflict) => settleOpen(q, { conflict, choice } satisfies Settled), p);
  };

  it('the version in the app comes first, and each answer does what it says', () => {
    const { conflicts, deleted } = findChanged(here, files, found(second()));
    expect(deleted).toEqual([]);
    expect(conflicts[0].versions.map((v) => [v.path, v.entry.body, v.newest])).toEqual([[null, 'Written here.\n', true], [B, 'The other text.\n', false]]);
    expect(settle(here, second(), 0)).toBe(here);
    const disk = settle(here, second({ category: 'Drafts' }), 1);
    expect(serializeProject(disk)[B]).toBe(second({ category: 'Drafts' })); // so there is nothing to write
    expect(disk.categories).toEqual(['Drafts']);
    const both = settle(here, second(), 'all');
    expect(both.entries.b).toBe(here.entries.b);
    expect(Object.values(both.entries).filter((e) => e.title === 'The letter (copy)').map((e) => e.body)).toEqual(['The other text.\n']);
    expect(settledAs(both)).toEqual(settledAs(all));
  });

  it('the entry was renamed in the app: it is found by its old file, and its old title brings the tags back', () => {
    const renamed = { ...here, entries: { ...here.entries, b: { ...here.entries.b, title: 'New name' }, c: { ...here.entries.c, tags: here.entries.c.tags.map((t) => (t.entry ? { ...t, value: 'New name' } : t)) } } };
    const disk = settle(renamed, second(), 1);
    expect(disk.entries.b.title).toBe('The letter');
    expect(disk.entries.c.tags.at(-1)!.value).toBe('The letter');
  });

  it('two changed files of one entry are one question', () => {
    const renamed = mine({ title: 'New name', body: 'Written here.\n' });
    const N = 'entries/new-name--b.md';
    const { conflicts } = findChanged(renamed, files, { ...found(second()), ...found(second({ title: 'New name', body: 'A third.\n' }), N) });
    expect(conflicts.map((c) => c.versions.map((v) => v.path))).toEqual([[null, B, N]]);
  });

  it.each([
    ['nothing in it', ''],
    ['a header that was cut off', files[B].slice(0, 25)],
    ['an Untitled with nothing in it', second({ title: 'Untitled', body: '', tags: [] })],
    ['the same as in the app, with another date', serializeEntry({ ...here.entries.b, updated: '2026-12-30T00:00:00.000Z' })],
  ])('%s: there is nothing to ask', (_name, text) => {
    expect(findChanged(here, files, found(text))).toEqual({ conflicts: [], deleted: [] });
  });

  it('the entry was deleted in the app', () => {
    const r = deleteEntry(all, 'b');
    expect(findChanged(r.ok ? r.project : all, files, found(second()))).toEqual({ conflicts: [], deleted: ['The letter'] });
    for (const text of ['', files[B].slice(0, 20)]) expect(findChanged(r.ok ? r.project : all, files, found(text))).toEqual({ conflicts: [], deleted: [] }); // no text to tell about
  });

  it('a header that can not be read: the whole file is shown as text, so that nothing is lost', () => {
    const broken = files[B].replace('title: The letter', 'title: "The letter');
    expect(() => parseEntry(broken, 'b')).toThrow();
    expect(settle(here, broken, 1).entries.b).toMatchObject({ title: 'The letter', body: broken });
  });
});
