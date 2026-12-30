// Files that can't be read: the project opens without them, they are never written to, and all that belongs to them is back when they are repaired.

import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readProject } from '../../electron/files';
import { applyCalendars } from './cal/projectOps';
import { systemOf } from './cal/system';
import { standardCalendar } from './cal/templates';
import { aboutCircles, aboutDamaged, whyUnreadable, withDamaged } from './damaged';
import { diffFiles, entryPath, findChanged, findConflicts, novelPath, openProject, parseProject, rescueFiles, serializeProject } from './format';
import { mistakesOf, setMeant } from './mistakes';
import { type Entry, type ManualPos, newEntry, type Project, type Tag, TIME_TAG_TYPES } from './model';
import { connect, deleteEntry, disconnect, type OpResult, setTags, updateEntry } from './ops';
import { keepPlaces } from './places';
import { canGoBack, differencesBetween, projectThen, restoreAll, restoreSome } from './restore';
import { numbers, randomTimeline, timeline } from './testTimeline';
import { type Files, forHistory, storedName, sumOf } from './versionFiles';

type Disk = Record<string, Buffer | null>; // null: the system can't read it
const done = (r: OpResult): Project => {
  if (!r.ok) throw new Error(r.reason);
  return r.project;
};
const bytes = (files: Files): Disk => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v, 'utf8')]));

/** as `readProject` reads a folder */
function read(disk: Disk) {
  const files: Files = {};
  const unreadable: Files = {};
  for (const [k, b] of Object.entries(disk)) {
    if (!b) unreadable[k] = whyUnreadable('EACCES', '');
    else
      try {
        files[k] = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b);
      } catch {
        unreadable[k] = whyUnreadable('ENCODING', '');
      }
  }
  return { files, unreadable };
}

/** An open project on a disk, as useProject.ts has it. Nothing that it does may touch a damaged file. */
class App {
  p: Project;
  known: Files;
  differs: boolean;
  damaged: string[];
  /** `chosen`: the files to choose when there are two of one entry */
  constructor(public disk: Disk, chosen: string[] = []) {
    const { files, unreadable } = read(disk);
    const settled = findConflicts(files).map((conflict) => ({ conflict, choice: Math.max(0, conflict.versions.findIndex((v) => chosen.includes(v.path!))) }));
    const o = openProject(files, settled, unreadable);
    [this.p, this.known, this.differs] = [o.project, o.known, o.differs];
    this.damaged = (o.project.damaged ?? []).map((d) => d.path);
  }
  change(fn: (p: Project) => Project) {
    this.p = keepPlaces(this.p, fn(this.p), 30);
  }
  save() {
    const next = serializeProject(this.p);
    const { write, remove } = diffFiles(this.known, next);
    const touched = [...Object.keys(write), ...remove, ...Object.keys(rescueFiles(this.known, write))].map((k) => k.toLowerCase());
    for (const k of this.damaged) expect(touched).not.toContain(k.toLowerCase());
    this.disk = { ...this.disk, ...bytes(write) };
    for (const k of remove) delete this.disk[k];
    this.known = next;
    return { write: Object.keys(write), remove };
  }
}

/** a > b > c > d with places, room, a novel and another one, tabs, and something meant */
function project(): Project {
  const p = timeline({ a: 100, b: 200, c: 300, d: null }, ['a>b', 'b>c', 'c>d']);
  p.links.forEach((l) => Object.assign(l, { id: `l-${l.source}${l.target}`, note: `why ${l.source}${l.target}` }));
  Object.assign(p.entries.b, { title: 'The siege', body: 'It was late in the café.\n\nThe end.' });
  p.manual = { d: { tDay: 1, lane: 1 }, b: { tDay: 12.5, lane: -2, pinned: true }, a: { tDay: 3, lane: 2 }, c: { tDay: 40, lane: 0 } };
  p.free = { a: { x: 1, y: 2 }, b: { x: 3, y: 4 }, c: { x: 5, y: 6 }, d: { x: 7, y: 8 } };
  p.room = [['a', 'b', 2], ['b', 'c', 1]];
  p.novels = [
    { id: 'n1', name: 'Book', contents: [{ scene: 'a' }, { chapter: 'c1', title: 'Two' }, { scene: 'b' }] },
    { id: 'n2', name: 'Another', contents: [{ scene: 'c' }] },
  ];
  p.meant = [{ kind: 'order', on: ['b', 'a'], words: ['1', '2'] }];
  const w = p.view.workspace;
  w.panes[0] = { tabs: ['a', 'b', 'c'], active: 'b' };
  Object.assign(w, { novel: 'n1', novelScene: 'a', places: { n2: { item: 'c', at: 1 }, n1: { item: 'b', at: 7 } } });
  return p;
}
const all = project();
const files = serializeProject(all);
const B = 'entries/the-siege--b.md';
const N = 'novels/book--n1.json';
const headerEnd = files[B].indexOf('\n---\n') + 1;

const utf16 = (s: string, mark: boolean) => Buffer.concat([mark ? Buffer.from([0xff, 0xfe]) : Buffer.alloc(0), Buffer.from(s, 'utf16le')]);
const two = (s: string) => {
  const lines = s.split('\n');
  const i = lines.findIndex((x) => /^updated|"name"|"links"/.test(x));
  return [...lines.slice(0, i), '<<<<<<< HEAD', lines[i], '=======', lines[i].replace('2026', '2025'), '>>>>>>> other', ...lines.slice(i + 1)].join('\n');
};
/** ways in which a file can be damaged; `n`: a number for where */
const WAYS: Record<string, (real: string, n: number) => Buffer | null> = {
  empty: () => Buffer.alloc(0),
  'zero bytes': (real) => Buffer.alloc(real.length),
  'cut off': (real, n) => Buffer.from(real.slice(0, n % (real.startsWith('---') ? real.indexOf('\n---\n') + 4 : real.length - 2))),
  'UTF-16': (real) => utf16(real, true),
  'UTF-16 without its mark': (real) => utf16(real, false),
  'another encoding': (real) => Buffer.from(`${real}é`, 'latin1'),
  'half a letter at the end': (real) => Buffer.concat([Buffer.from(real), Buffer.from([0xc3])]),
  'zero bytes at the end': (real) => Buffer.concat([Buffer.from(real), Buffer.alloc(40)]),
  'two versions in it': (real) => Buffer.from(two(real)),
  'two versions of all': (real) => Buffer.from(`<<<<<<< HEAD\n${real}\n=======\n${real}x\n>>>>>>> other\n`),
  'the start is gone': (real, n) => Buffer.from(real.split('\n').slice(1 + (n % 3)).join('\n')),
  'the end of the header is gone': (real) => Buffer.from(real.startsWith('---') ? real.replace('\n---\n', '\n') : real.replace(/\}\s*$/, '')),
  'a quote is gone': (real) => Buffer.from(real.startsWith('---') ? real.replace(/\ntitle: /, '\ntitle: "') : real.replace('"name"', '"name')),
  'not to be read': () => null,
};

describe.each(Object.keys(WAYS))('a damaged file: %s', (way) => {
  for (const [what, file] of [['entry', B], ['novel', N]])
    it(`${what}: the project opens without it, writes nothing, and says it`, () => {
      const damaged = WAYS[way](files[file], 25);
      const app = new App({ ...bytes(files), [file]: damaged });
      expect(app.p.damaged?.map((d) => [d.path, d.id])).toEqual([[file, what === 'entry' ? 'b' : 'n1']]);
      expect(app.p.damaged![0].reason).toMatch(/^[A-Z].*[.…]$/s);
      expect(app.differs).toBe(false);
      expect(app.save()).toEqual({ write: [], remove: [] });
      expect(Object.keys(app.p.entries)).toHaveLength(what === 'entry' ? 3 : 4);
      expect(mistakesOf(app.p).filter((m) => m.kind === 'damaged').map((m) => [m.on, m.meant])).toEqual([[[file], false]]);
      expect(aboutDamaged(app.p)).toEqual([expect.stringContaining(file)]);

      // work goes on, also with other tabs and another place, and all is back with the file
      app.change((p) => done(updateEntry(p, 'c', { title: 'Changed' })));
      app.change((p) => ({ ...p, view: { ...p.view, workspace: { ...p.view.workspace, panes: [{ tabs: ['a', 'd'], active: 'd' }, ...p.view.workspace.panes.slice(1)] } } }));
      app.save();
      const again = new App(app.disk);
      expect([again.differs, app.disk[file]]).toEqual([false, damaged]);
      const { p, differs } = new App({ ...again.disk, [file]: Buffer.from(files[file]) });
      expect(differs).toBe(false);
      expect(p.damaged).toBeUndefined();
      expect(p.aside).toBeUndefined();
      expect([p.links, p.manual, p.free, p.room, p.meant]).toEqual([all.links, all.manual, all.free, all.room, all.meant]);
      expect(p.entries.b).toEqual(all.entries.b);
      expect(p.novels.find((n) => n.id === 'n1')).toEqual(all.novels[0]);
      expect([p.view.workspace.novel, p.view.workspace.novelScene, p.view.workspace.places]).toEqual([all.view.workspace.novel, 'a', all.view.workspace.places]);
      expect(p.view.workspace.panes[0].tabs).toEqual(what === 'entry' ? ['a', 'b', 'd'] : ['a', 'd']);
    });
});

it('opening a project from before this changes no file', () => {
  // the order of the fields in which it was always saved
  const { novel, novelScene, places, ...w } = all.view.workspace;
  const proj = JSON.parse(files['project.json']);
  proj.view.workspace = { ...w, novel, novelScene, places };
  expect(openProject({ ...files, 'project.json': JSON.stringify(proj, null, 2) + '\n' }).differs).toBe(false);
});

describe('what counts as damaged', () => {
  const entry = (text: string) => parseProject({ ...files, [B]: text });
  it.each([
    ['a field with something in it that it can’t be', files[B].replace('title: The siege', 'title:\n  - The\n  - siege'), /“title”/],
    ['the end of the header is gone, and a scene break is taken for it', files[B].replace('\n---\n', '\n').replace('\n\nThe', '\n\n---\n\nThe'), /“updated”|line \d+/],
    ['the same with a text that starts with a space', files[B].replace('\n---\n', '\n').replace('It was late', '  It was late\n\n---\n\nThen'), /“updated”/],
    ['the line is named', files[B].replace('title: The', 'title: "The'), /from line 3 on: “title: "The siege”\.$/],
    ['two versions', two(files[B]), /two versions/],
  ])('%s', (_name, text, reason) => expect(entry(text).damaged?.[0].reason).toMatch(reason));

  it.each([
    ['text without a header', 'Just text'],
    ['a scene break, a line and a scene break', '---\nThe next morning.\n---\nIt rained.'],
    ['the same with a list', '---\n- one\n- two\n---\nIt rained.'],
    ['a remark', '---\n# not a field\n---\nIt rained.'],
    ['two versions in the text', files[B] + '\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> other\n'],
    ['a date in the text', '---\nupdated: 2026-01-01T00:00:00Z\n'],
  ])('no: %s, and not a word of it is lost', (_name, text) => {
    const p = entry(text);
    expect(p.damaged).toBeUndefined();
    expect(p.entries.b.body).toBe(text.startsWith('---\nid') ? text.slice(headerEnd + 4) : text);
  });

  it('a category that is a number is a word', () => expect(entry(files[B].replace('type: scene', 'type: scene\ncategory: 1984')).entries.b.category).toBe('1984'));

  const withTags = (tags: string) => files[B].replace(/tags:\n(?: .*\n)+/, () => tags);

  it.each([
    ['words instead of a list', 'tags: some words\n', 'tags: some words'],
    ['a word in the list', 'tags:\n  - type: year\n    value: "200"\n  - urgent\n', '- urgent'],
    ['a word in a list on one line', 'tags: [urgent]\n', 'tags: [urgent]'],
    ['a zero instead of a list', 'tags: 0\n', 'tags: 0'],
    ['no instead of a list', 'tags: false\n', 'tags: false'],
    ['fields instead of a list', 'tags:\n  year: 200\n', 'year: 200'],
    ['a tag without a value', 'tags:\n  - type: tag\n', '- type: tag'],
    ['a tag with an empty value', 'tags:\n  - type: tag\n    value:\n', '- type: tag'],
    ['a tag without a type', 'tags:\n  - value: hero\n', '- value: hero'],
    ['a value that is yes or no', 'tags:\n  - type: tag\n    value: true\n', '- type: tag'],
    ['an empty item', 'tags:\n  - ~\n', '- ~'],
    ['a list in the list', 'tags:\n  - - a\n', '- - a'],
  ])('a list of tags with something else: %s', (_name, tags, line) => {
    const text = withTags(tags);
    const at = text.split('\n').indexOf(text.split('\n').find((x) => x.trim() === line)!) + 1;
    const p = entry(text);
    expect([p.entries.b, p.damaged?.[0].reason]).toEqual([undefined, `Its list of tags holds something that is no tag, in line ${at}: “${line}”. A tag has a type and a value.`]);
    expect(entry(text.replace(/\n/g, '\r\n')).damaged?.[0].reason).toBe(p.damaged![0].reason);
  });

  it.each([
    ['a field that is not known', '  - type: tag\n    value: a\n    extra: words\n', 'a field that is not known here, “extra”'],
    ['an unknown field with nothing in it', '  - type: tag\n    value: a\n    extra:\n', 'a field that is not known here, “extra”'],
    ['a list as the calendar', '  - type: year\n    value: "2"\n    calendar: [x]\n', 'something in “calendar” that can’t be there'],
    ['a number as the entry', '  - type: place\n    value: a\n    entry: 7\n', 'something in “entry” that can’t be there'],
    ['fields as the era', '  - type: year\n    value: "2"\n    era: {a: b}\n', 'something in “era” that can’t be there'],
    ['an era on a tag that is no year', '  - type: place\n    value: a\n    era: x\n', 'something in “era” that can’t be there'],
    ['a word for typed', '  - type: year\n    value: "0"\n    typed: yes\n', 'something in “typed” that can’t be there'],
    ['typed on a tag that is no year', '  - type: place\n    value: a\n    typed: true\n', 'something in “typed” that can’t be there'],
  ])('a tag that would lose something: %s', (_name, tag, what) => {
    const text = withTags(`tags:\n  - type: tag\n    value: first\n${tag}`);
    const line = text.split('\n').indexOf('tags:') + 4; // after the first tag, of two lines
    const p = entry(text);
    expect([p.entries.b, p.damaged?.[0].reason]).toEqual([undefined, `Its list of tags holds a tag with ${what}, in the tag that begins in line ${line}.`]);
  });

  it('a field of a tag with nothing in it loses nothing', () => {
    const p = entry(withTags('tags:\n  - type: year\n    value: "2"\n    calendar:\n    entry: ""\n    era:\n    typed: false\n  - type: place\n    value: a\n    era: ""\n'));
    expect([p.damaged, p.entries.b.tags]).toEqual([undefined, [{ type: 'year', value: '2' }, { type: 'place', value: 'a' }]]);
  });

  it.each([
    ['no list of tags', '', []],
    ['nothing after it', 'tags:\n', []],
    ['an empty list', 'tags: []\n', []],
    ['an empty text instead of a list', 'tags: ""\n', []],
    ['a value that is a number', 'tags:\n  - type: year\n    value: 200\n', [{ type: 'year', value: '200' }]],
    ['a value that looks like a date', 'tags:\n  - type: tag\n    value: 2026-01-05\n', [{ type: 'tag', value: '2026-01-05' }]],
    ['an empty text as value', 'tags:\n  - type: tag\n    value: ""\n', [{ type: 'tag', value: '' }]],
  ])('tags that open: %s', (_name, tags, read) => {
    const p = entry(withTags(tags));
    expect([p.damaged, p.entries.b.tags]).toEqual([undefined, read]);
  });

  it('no file that the app saved is damaged, whatever its tags say', () => {
    const words = ['', ' ', 'true', 'False', 'null', '~', 'yes', '7', '-3', '1e5', '0x1F', '.nan', '2026-01-05', '2026-01-05T10:00:00Z', '- a', 'a: b', '[x]', '{}', '# no', '"', "'", 'two\nlines', 'é “x”', '*a', '&a', '!t', '|', '>', '<<', '---'];
    for (let seed = 1; seed <= 1000; seed++) {
      const rnd = numbers(seed);
      const word = () => words[rnd(words.length)];
      const p = randomTimeline(rnd);
      const types = [...TIME_TAG_TYPES, 'tag', 'character'];
      const tag = () => {
        const t: Tag = { type: rnd(5) ? types[rnd(types.length)] : word(), value: word() };
        if (!rnd(3)) t.calendar = `c${rnd(3)}`;
        if (!rnd(3)) t.entry = `e${rnd(3)}`;
        if (t.type === 'year' && rnd(2)) t.era = `era ${rnd(3)}`;
        if (t.type === 'year' && !rnd(3)) t.typed = true;
        return t;
      };
      for (const e of Object.values(p.entries)) e.tags = [...e.tags, ...Array.from({ length: rnd(4) }, tag)];
      const saved = serializeProject(p);
      const again = parseProject(saved);
      expect([seed, again.damaged, Object.keys(again.entries).length]).toEqual([seed, undefined, Object.keys(p.entries).length]);
      expect(Object.values(again.entries).map((e) => e.tags)).toEqual(Object.keys(again.entries).map((id) => p.entries[id].tags));
    }
  });

  it('project.json and timeline.json keep the project closed, with the name and the reason', () => {
    for (const path of ['project.json', 'timeline.json']) {
      const read = (text: string) => () => parseProject({ ...files, [path]: text });
      expect(read('')).toThrow(`${path} could not be read. It is empty.`);
      expect(read(files[path].slice(0, 90))).toThrow(`${path} could not be read. It is cut off`);
      expect(read(two(files[path]))).toThrow(`${path} could not be read. It holds two versions`);
      expect(read('null')).toThrow(path);
      expect(() => parseProject(files, { [path]: 'Another program is using it.' })).toThrow(`${path} could not be read. Another program is using it.`);
    }
    for (const text of ['7', '{"links": 5}', '{"manual": "x"}']) expect(() => parseProject({ ...files, 'timeline.json': text })).toThrow('timeline.json could not be read');
  });
});

it('the folder is read file by file, and only what is in it', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'polychronicon-'));
  try {
    await expect(readProject(root)).resolves.toEqual({ files: {}, unreadable: {} });
    for (const [k, v] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(root, k)), { recursive: true });
      await fs.writeFile(path.join(root, k), v);
    }
    await fs.writeFile(path.join(root, 'entries/x--x.md'), Buffer.from('caf\xe9', 'latin1'));
    // a byte order mark stays: before a save the text is compared with what is in the file
    await fs.writeFile(path.join(root, 'entries/z--z.md'), '\uFEFFText');
    await fs.mkdir(path.join(root, 'entries/y--y.md'));
    const r = await readProject(root);
    expect(r.files).toEqual({ ...files, 'entries/z--z.md': '\uFEFFText' });
    expect(r.unreadable).toEqual({ 'entries/x--x.md': expect.stringContaining('UTF-8'), 'entries/y--y.md': expect.stringMatching(/folder|not allow/) });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

describe('the message', () => {
  it('is one, however many files there are', () => {
    const many = { ...bytes(files), ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`entries/x--x${i}.md`, Buffer.alloc(0)])), [N]: null };
    const app = new App(many);
    const said = aboutDamaged(app.p);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/without 10 entries and 1 novel, .*and 8 more/);
    expect(mistakesOf(app.p).filter((m) => m.kind === 'damaged')).toHaveLength(11);
    expect(aboutDamaged(parseProject(files))).toEqual([]);
  });

  it('the list goes by the project that it is asked for', () => {
    const { p } = new App({ ...bytes(files), [B]: null });
    expect([mistakesOf(p).length, mistakesOf({ ...p, damaged: undefined }).length]).toEqual([1, 0]);
  });

  it('names a match that waits for the entry', () => {
    const second = { ...standardCalendar(), id: 'c2', name: 'Second' };
    const p = { ...all, calendars: [...all.calendars, second], matches: [{ id: 'm', a: all.calendars[0].id, b: 'c2', kind: 'event' as const, entry: 'b' }] };
    const app = new App({ ...bytes(serializeProject(p)), [B]: null });
    expect(mistakesOf(app.p)[0].reason).toContain(`and Second, so until then`);
    expect(app.p.matches).toEqual(p.matches);
  });

  it('a connection that would close a circle is told', () => {
    const p = { ...all, links: [...all.links, { id: 'x', source: 'c', target: 'a', note: '' }] };
    expect(aboutCircles(parseProject(serializeProject(p)))).toEqual([expect.stringMatching(/^The connection from “a” to “The siege” is not shown/)]);
    expect(aboutCircles(parseProject(files))).toEqual([]);
  });
});

describe('something else gets the name of a damaged file', () => {
  const broken = WAYS['a quote is gone'](files[B], 0);
  const free = 'entries/the-siege (2)--b.md';
  const now = () => new App({ ...bytes(files), [B]: broken });
  const again = (app: App) => {
    app.save();
    const next = new App(app.disk);
    expect([next.differs, next.disk[B]]).toEqual([false, broken]);
    return next;
  };

  it('an entry from the version history gets a free one, also after it was renamed to and fro', () => {
    let app = now();
    app.change((p) => restoreSome(p, all, { entries: ['b'], novels: [] }).project);
    expect(app.p.links.map((l) => l.id)).toEqual(['l-ab', 'l-bc', 'l-cd']);
    expect([app.p.manual.b, app.p.free!.b]).toEqual([all.manual.b, all.free!.b]);
    // another program made a file with that name just before the save
    const other = { text: files[B].replace('It was late', 'It was early'), modified: 1 };
    expect(findChanged(app.p, app.known, { [free]: other }).conflicts.map((c) => [c.id, c.versions.length])).toEqual([['b', 2]]);
    app = again(app);
    expect(app.disk[free]).toBeTruthy();
    expect(JSON.parse(app.disk['timeline.json']!.toString()).links).toHaveLength(3);
    app.change((p) => done(updateEntry(p, 'b', { title: 'Else' })));
    app = again(app);
    expect(app.disk[free]).toBeUndefined();
    app.change((p) => done(updateEntry(p, 'b', { title: 'the SIEGE' })));
    app = again(app);
    app.change((p) => done(updateEntry(p, 'b', { body: 'Newer' })));
    app = again(app);
    // repaired: two versions, and the writer chooses
    expect(findConflicts(read({ ...app.disk, [B]: Buffer.from(files[B]) }).files)[0].versions.map((v) => v.path)).toEqual([B, free]);
    app.change((p) => done(deleteEntry(p, 'b')));
    app = again(app);
    expect(app.disk[free]).toBeUndefined();
  });

  it('a second file of the entry that is good opens, and keeps its name', () => {
    const copy = 'entries/the-siege (copy)--b.md';
    let app = new App({ ...bytes(files), [B]: broken, [copy]: Buffer.from(files[B]) });
    expect([app.differs, app.p.entries.b, app.p.aside]).toEqual([false, all.entries.b, undefined]);
    app.change((p) => done(updateEntry(p, 'b', { body: 'More' })));
    app = again(app);
    expect(app.disk[copy]!.toString()).toContain('More');
    expect(app.disk[free]).toBeUndefined();
  });

  it('a novel, in the same two ways', () => {
    const bad = Buffer.from('{');
    let app = new App({ ...bytes(files), [N]: bad, 'novels/copy--n1.json': Buffer.from(files[N]) });
    expect([app.differs, app.p.view.workspace.places]).toEqual([false, all.view.workspace.places]);
    app = new App({ ...bytes(files), [N]: bad });
    app.change((p) => restoreSome(p, all, { entries: [], novels: ['n1'] }).project);
    app.save();
    expect(app.disk[N]).toBe(bad);
    app = new App(app.disk);
    expect([app.differs, app.p.novels.find((n) => n.id === 'n1')]).toEqual([false, all.novels[0]]);
    expect(app.p.view.workspace.places).toEqual(all.view.workspace.places);
    // both open after the repair
    expect(new App({ ...app.disk, [N]: Buffer.from(files[N]) }).p.novels.map((n) => n.name).sort()).toEqual(['Another', 'Book', 'Book']);
  });
});

describe('another main calendar in the meantime', () => {
  const second = { ...standardCalendar(), id: 'c2', name: 'Second' };
  const first = all.calendars[0].id;
  const match = { id: 'm', a: first, b: 'c2', kind: 'dates' as const, aDate: { year: 100, item: 0, day: 1 }, bDate: { year: 1, item: 0, day: 1 } };
  const start = { ...all, calendars: [...all.calendars, second], matches: [match] };
  const swap = (p: Project) => applyCalendars(p, [p.calendars[1], p.calendars[0]], p.matches).project;
  const repaired = (app: App) => new App({ ...app.disk, [B]: Buffer.from(files[B]) });

  it('the dates stay in the one that they were written in', () => {
    const app = new App({ ...bytes(serializeProject(start)), [B]: null });
    app.change(swap);
    expect(app.p.mainWas).toEqual({ [B]: first });
    app.save();
    let next = repaired(app);
    expect(next.p.entries.b.tags).toEqual([{ type: 'year', value: '200', calendar: first }]);
    expect(next.p.entries.b.tags).toEqual(swap(start).entries.b.tags);
    expect([next.p.mainWas, next.differs]).toEqual([undefined, true]);
    next.save();
    next = new App(next.disk);
    expect([next.p.entries.b.tags, next.differs]).toEqual([swap(start).entries.b.tags, false]);
    // and back again: there is nothing to note
    app.change(swap);
    expect(app.p.mainWas).toBeUndefined();
    app.save();
    expect(repaired(app).p.entries.b).toEqual(all.entries.b);
  });

  it('it is noted too when it comes from the version history', () => {
    const now = (p: Project) => new App({ ...bytes(serializeProject(p)), [B]: null }).p;
    for (const back of [(p: Project, then: Project) => restoreSome(p, then, { entries: [], novels: [], timeline: false, settings: true }).project, restoreAll]) {
      expect(back(now(start), swap(start)).mainWas).toEqual({ [B]: first });
      expect(back(swap(now(start)), start).mainWas).toBeUndefined();
    }
  });

  it('it counts for the damaged file, not for a good one of the same entry', () => {
    const copy = 'entries/x--b.md';
    const app = new App({ ...bytes(serializeProject(start)), [B]: null, [copy]: Buffer.from(files[B]) });
    app.change(swap);
    app.change((p) => done(setTags(p, 'b', [{ type: 'year', value: '7' }])));
    app.save();
    expect(new App(app.disk).p.entries.b.tags).toEqual([{ type: 'year', value: '7' }]);
    const [a, b] = findConflicts(read({ ...app.disk, [B]: Buffer.from(files[B]) }).files)[0].versions;
    expect([a.entry.tags[0].calendar, b.entry.tags[0].calendar]).toEqual([first, undefined]);
  });
});

/** a history as `.history` keeps it */
class Versions {
  texts: Record<string, string> = {};
  async add(p: Project) {
    const names: Files = {};
    for (const [k, v] of Object.entries(forHistory(withDamaged(p, serializeProject(p))))) this.texts[(names[k] = storedName(k, await sumOf(v)))] = v;
    return names;
  }
  open = (names: Files, p: Project) =>
    projectThen(names, forHistory(withDamaged(p, serializeProject(p))), async (list) => Object.fromEntries(list.map((x) => [x, this.texts[x] ?? null])));
}

describe('versions', () => {
  it('one that was made while a file was damaged says so, and does not take the entry away', async () => {
    const v = new Versions();
    for (const damaged of [Buffer.from(files[B].replace('title: ', 'title: "')), Buffer.alloc(0), null]) {
      const app = new App({ ...bytes(files), [B]: damaged, [N]: Buffer.from('{') });
      const names = await v.add(app.p);
      const good = done(updateEntry(parseProject(files), 'c', { title: 'Changed' }));
      const { then, missing } = await v.open(names, good);
      expect([missing.sort(), canGoBack(missing)]).toEqual([[B, N], false]);
      expect(differencesBetween(then, good, missing).map((d) => `${d.kind} ${d.id} ${d.how}`)).toEqual(['entry c changed']);
      const { project } = restoreSome(good, then, { entries: ['c'], novels: [], timeline: true, settings: true });
      expect([project.entries.c.title, project.entries.b, project.links.map((l) => l.id).sort(), project.novels]).toEqual(['c', good.entries.b, good.links.map((l) => l.id), good.novels]);
    }
  });

  it('the whole project goes back while a file is damaged now: what waits for it stays', () => {
    const app = new App({ ...bytes(files), [B]: null, [N]: Buffer.from('{') });
    // a version from before there was a b
    const { b: _, ...entries } = all.entries;
    const before: Project = { ...all, entries, links: [all.links[2]], manual: { a: all.manual.a }, free: undefined, novels: [all.novels[1]], room: undefined };
    app.change((p) => restoreAll(p, before));
    app.save();
    const { p } = new App({ ...app.disk, [B]: Buffer.from(files[B]), [N]: Buffer.from(files[N]) });
    expect(p.links.map((l) => l.id).sort()).toEqual(['l-ab', 'l-bc', 'l-cd']);
    expect([p.manual.b, p.view.workspace.places, p.view.workspace.novel]).toEqual([all.manual.b, all.view.workspace.places, 'n1']);
  });
});

it('random projects with 1 to 3 damaged files lose nothing, whatever is done in the meantime', async () => {
  const ways = Object.keys(WAYS);
  const seen = new Map<string, number>();
  for (let seed = 1; seed <= 400; seed++) {
    const rnd = numbers(seed);
    const pick = <T>(list: T[]) => list[rnd(list.length)];
    const second = { ...standardCalendar(), id: 'c2', name: 'Second' };
    let p0 = randomTimeline(rnd);
    const main = p0.calendars[0].id;
    const ids = Object.keys(p0.entries);
    const both = pick(ids);
    p0.entries[both].tags = [{ type: 'year', value: '10' }, { type: 'year', value: '4', calendar: 'c2' }];
    for (const id of ids) {
      if (!rnd(5) && id !== both) p0.entries[id].tags = [{ type: 'year', value: String(1 + rnd(20)), calendar: 'c2' }];
      p0.entries[id].body = `Text of ${id}: café.\n\nMore.`;
      if (rnd(2)) p0.manual[id] = { tDay: rnd(9999), lane: rnd(5) };
    }
    p0 = {
      ...p0,
      calendars: [...p0.calendars, second],
      matches: [{ id: 'm', a: main, b: 'c2', ...(rnd(2) ? { kind: 'event', entry: both } : { kind: 'dates', aDate: { year: 10, item: 0, day: 1 }, bDate: { year: 4, item: 0, day: 1 } }) }],
      ...(rnd(2) ? { free: Object.fromEntries(ids.filter(() => rnd(2)).map((id) => [id, { x: rnd(99), y: rnd(99) }])) } : {}),
      ...(rnd(2) ? { room: ids.slice(1).map((id, i) => [ids[i], id, 1 + rnd(3)] as [string, string, number]) } : {}),
      novels: ['n1', 'n2', 'n3'].map((id) => ({ id, name: `Book ${id}`, contents: ids.filter(() => rnd(2)).map((scene) => ({ scene })) })),
      view: { ...p0.view, autoLayout: !rnd(4) },
    };
    p0 = keepPlaces({ ...p0, entries: {} }, p0, 30); // every card has its place, as in the app
    for (const m of mistakesOf(p0)) if (rnd(2)) p0 = setMeant(p0, m, true);
    const w = p0.view.workspace;
    w.panes = w.panes.map(() => ({ tabs: ids.filter(() => !rnd(3)), active: null })).map((x) => ({ ...x, active: x.tabs[0] ?? null }));
    w.novel = pick(p0.novels).id;
    w.places = Object.fromEntries(p0.novels.flatMap((n) => (n.contents.length ? [[n.id, { item: pick(n.contents as { scene: string }[]).scene, at: rnd(9) }]] : [])));

    const f0 = serializeProject(p0);
    p0 = parseProject(f0);
    expect(serializeProject(p0)).toEqual(f0);
    const disk = bytes(f0);
    const paths = Object.keys(f0).filter((k) => k.includes('/'));
    const damaged: Disk = {};
    for (let i = 1 + rnd(3); i > 0; i--) damaged[pick(paths)] = null;
    for (const k of Object.keys(damaged)) damaged[k] = WAYS[pick(ways)](f0[k], rnd(9999));
    let app = new App({ ...disk, ...damaged });
    expect(app.damaged, `seed ${seed}`).toEqual(Object.keys(damaged).sort());
    expect(app.save(), `seed ${seed}`).toEqual({ write: [], remove: [] });

    const v = new Versions();
    const v0 = await v.add(p0);
    // what the writer did to things that belong to a damaged file
    type Done = { deleted: string[]; meant: string[]; cut: string[]; back: string[]; shown: boolean };
    let now: Done = { deleted: [], meant: [], cut: [], back: [], shown: false };
    const past: { p: Project; now: Done }[] = [];
    let swapped = false;
    const count = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
    for (let i = 0; i < 8; i++) {
      const there = Object.keys(app.p.entries);
      if (!there.length) break;
      const [x, y] = [pick(there), pick(there)];
      const before = { p: app.p, now };
      const what = rnd(14);
      if (what === 0) {
        app.change((p) => done(deleteEntry(p, x)));
        now = { ...now, deleted: [...now.deleted, x], meant: [...now.meant, x] }; // what was meant about it does not come back from the history
      } else if (what === 1 && app.p.links.length) {
        const l = pick(app.p.links);
        app.change((p) => done(disconnect(p, l.id)));
        now = { ...now, cut: [...now.cut, l.id] };
      } else if (what === 2) {
        const r = connect(app.p, x, y);
        if (r.ok) app.change(() => r.project);
      } else if (what === 3) app.change((p) => done(updateEntry(p, x, { title: pick(['', x, 'Same', `New ${i}`]) })));
      else if (what === 4) app.change((p) => done(setTags(p, x, rnd(2) ? [] : [{ type: 'year', value: String(rnd(30)) }])));
      else if (what === 5) app.change((p) => ({ ...p, entries: { ...p.entries, [`k${i}`]: { ...(newEntry(pick(ids)) as Entry), id: `k${i}` } } }));
      else if (what === 6) app.change((p) => ({ ...p, view: { ...p.view, workspace: { ...p.view.workspace, panes: p.view.workspace.panes.map(() => ({ tabs: [x], active: x })) } } }));
      else if (what === 7) {
        app.change((p) => applyCalendars(p, [p.calendars[1], p.calendars[0]], p.matches).project);
        swapped = true;
      }
      else if (what === 8 && app.p.novels.length) {
        const { id } = pick(app.p.novels);
        app.change((p) => ({ ...p, view: { ...p.view, workspace: { ...p.view.workspace, novel: id } } }));
        now = { ...now, shown: true };
      } else if (what === 9 && past.length) {
        const to = past.pop()!;
        app.p = { ...to.p, view: { ...to.p.view, workspace: app.p.view.workspace } };
        now = { ...to.now, shown: now.shown };
        count('undo');
        continue;
      } else if (what === 10) {
        app.save();
        app = new App(app.disk);
        expect(app.differs, `seed ${seed}: opened again`).toBe(false);
        past.length = 0;
      } else if (what === 11) {
        const { then, missing } = await v.open(v0, app.p);
        expect(missing).toEqual([]);
        const some = ids.filter(() => !rnd(3));
        const novels = rnd(2) ? [pick(['n1', 'n2', 'n3'])] : [];
        const waits = new Set(app.p.damaged!.map((d) => d.id));
        const back = Object.keys(then.entries).filter((id) => !app.p.entries[id]);
        app.change((p) => restoreSome(p, then, { entries: some, novels }).project);
        now = { ...now, back: [...now.back, ...back.filter((id) => app.p.entries[id]), ...novels.filter((id) => waits.has(id))] };
        // an entry that was deleted comes back with its connections
        now.deleted = now.deleted.filter((id) => !app.p.entries[id]);
        now.cut = now.cut.filter((id) => !app.p.links.some((l) => l.id === id));
        count('some');
      } else if (what === 12) {
        const { then } = await v.open(v0, app.p);
        app.change((p) => restoreAll(p, then));
        now = { ...now, deleted: [], cut: [], back: [...now.back, ...app.p.damaged!.map((d) => d.id)] };
        count('all');
      } else {
        const names = await v.add(app.p);
        const { then, missing } = await v.open(names, app.p);
        const isThere = (k: string) => (k.startsWith('novels/') ? app.p.novels.some((n) => k.endsWith(`--${n.id}.json`)) : Object.keys(app.p.entries).some((id) => k.endsWith(`--${id}.md`)));
        expect(missing.sort()).toEqual(app.damaged.filter((k) => !isThere(k)));
        expect(differencesBetween(then, app.p, missing), `seed ${seed}`).toEqual([]);
      }
      if (app.p !== before.p) past.push(before);
      if (!rnd(3)) app.save();
      for (const [k, b] of Object.entries(damaged)) expect(app.disk[k]).toBe(b);
    }
    app.save();
    for (const [k, b] of Object.entries(damaged)) expect(app.disk[k]).toBe(b);

    // repaired. Of an entry that was put back meanwhile, the old file is chosen.
    const repaired = { ...app.disk, ...Object.fromEntries(Object.keys(damaged).map((k) => [k, disk[k]])) };
    const end = new App(repaired, Object.keys(damaged)).p;
    const at = `seed ${seed}: ${Object.keys(damaged).join(' ')}`;
    expect(end.damaged, at).toBeUndefined();
    const waiting = p0.novels.filter((n) => novelPath(n) in damaged).map((n) => n.id);
    for (const n of p0.novels.filter((x) => waiting.includes(x.id))) {
      expect(end.novels.find((x) => x.id === n.id), at).toEqual(n);
      if (!now.back.includes(n.id)) expect(end.view.workspace.places?.[n.id], at).toEqual(p0.view.workspace.places?.[n.id]);
    }
    if (waiting.includes(w.novel!) && !now.shown) expect(end.view.workspace.novel, at).toBe(w.novel);
    const links = new Set([...end.links, ...(end.aside?.links ?? []).map((l) => l.item)].map((l) => l.id));
    const [sys0, sys1] = [systemOf(p0), systemOf(end)];
    for (const id of ids.filter((x) => entryPath(p0.entries[x]) in damaged)) {
      count('entry');
      const [was, is] = [p0.entries[id], end.entries[id]];
      expect([is.title, is.body], at).toEqual([was.title, was.body]);
      for (const l of p0.links.filter((x) => x.source === id || x.target === id)) {
        const ends = [l.source, l.target];
        const stays = !now.cut.includes(l.id) && !ends.some((x) => now.deleted.includes(x));
        // an entry that comes back from the history brings its connections, also to one that was deleted and is in a repaired file now
        if (stays || !ends.some((x) => now.back.includes(x))) expect(links.has(l.id), `${at} ${l.source}>${l.target}`).toBe(stays);
      }
      const [a, b] = [sys0.localOf(was.tags, main), sys1.localOf(is.tags, main)];
      expect(b.date?.local, `${at} date`).toBe(a.date?.local);
      if (now.back.includes(id)) continue; // it was there, so it can have been changed like any other
      // while the entry of a match is damaged, a calendar is matched to no other, and then cards stay at the same number of days, as ever
      if (end.calendars[0].id === main && (!swapped || p0.matches[0].kind === 'dates')) {
        const near = (m?: ManualPos) => m && { ...m, tDay: Math.round(m.tDay * 1e6) }; // days are added and taken away with another main calendar
        expect(near(end.manual[id]), at).toEqual(near(p0.manual[id]));
      }
      expect(end.free?.[id], at).toEqual(p0.free?.[id]);
      expect((end.room ?? []).filter((l) => l[0] === id || l[1] === id).map((l) => l[2]).sort(), at).toEqual(expect.arrayContaining((p0.room ?? []).filter((l) => l[0] === id || l[1] === id).map((l) => l[2]).sort()));
      for (const m of (p0.meant ?? []).filter((x) => x.on.includes(id) && !x.on.some((y) => now.meant.includes(y)))) expect(end.meant, at).toContainEqual(m);
      for (const n of p0.novels) if (!waiting.includes(n.id) && n.contents.some((x) => 'scene' in x && x.scene === id)) expect(end.novels.find((x) => x.id === n.id)!.contents, at).toContainEqual({ scene: id });
      w.panes.forEach((pane, i) => pane.tabs.includes(id) && expect(end.view.workspace.panes[i].tabs, `${at} tabs`).toContain(id));
    }
    expect(end.matches, at).toEqual(p0.matches);
  }
  for (const what of ['undo', 'some', 'all', 'entry']) expect(seen.get(what), what).toBeGreaterThan(50);
}, 60_000);
