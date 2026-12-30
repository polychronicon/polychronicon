// An entry file that is there, but with nothing in it or cut off in its header: a sync or a crash can leave it like that.

import { describe, expect, it } from 'vitest';
import { diffFiles, entryPath, findConflicts, openProject, parseProject, serializeProject } from './format';
import { newEntry, type Project } from './model';
import { deleteEntry, type OpResult, updateEntry } from './ops';
import { timeline } from './testTimeline';

type Files = Record<string, string>;

/** a > b > c, with b placed by hand, in a novel, and open in a tab */
function project(): Project {
  const p = timeline({ a: 100, b: 200, c: 300 }, ['a>b', 'b>c']);
  p.links.forEach((l) => Object.assign(l, { id: `l-${l.source}${l.target}`, note: `why ${l.source}${l.target}` }));
  p.manual = { b: { tDay: 12.5, lane: -2, pinned: true }, a: { tDay: 3, lane: 2 } };
  Object.assign(p.entries.b, { title: 'The letter', body: 'The real text.\n', image: 'assets/x.png', category: 'People', extra: { mood: 'dark' } });
  p.categories = ['People'];
  p.novels = [{ id: 'n1', name: 'Book', contents: [{ scene: 'a' }, { chapter: 'c1', title: 'Two' }, { scene: 'b' }, { scene: 'c' }] }];
  p.view.workspace.panes[0] = { tabs: ['a', 'b', 'c'], active: 'b' };
  return p;
}
const all = project();
const files = serializeProject(all);
const B = 'entries/the-letter--b.md';
const real = files[B];
const old = files['entries/a--a.md'];

/** what the app does with a folder: open it, change something, save. `arrives`: files that come in between. */
function session(folder: Files, change: (p: Project) => Project = (p) => p, arrives: Files = {}) {
  const { project: p, known, differs } = openProject(folder);
  const { write, remove } = diffFiles(known, serializeProject(change(p)));
  const now = { ...folder, ...arrives, ...write };
  for (const k of remove) delete now[k];
  return { p, now, write: Object.keys(write), remove, differs };
}
const done = (r: OpResult): Project => {
  if (!r.ok) throw new Error(r.reason);
  return r.project;
};
const change = (p: Project) => done(updateEntry(p, 'c', { title: 'Changed' }));

const nothing: [string, string][] = [
  ['no bytes', ''],
  ['spaces and line ends', ' \r\n\t\n\n'],
  ['a byte order mark', '\uFEFF'],
  ['the byte order mark of UTF-16, as PowerShell writes it', '\uFFFD\uFFFD\r\0\n\0'],
  ['only zero bytes', '\0'.repeat(400)],
];
const cut: [string, string][] = [
  ['after two bytes', '--'],
  ['after the first line', '---\n'],
  ['in the id', '---\nid'],
  ['after the id', '---\nid: b'],
  ['in the title', '---\nid: b\ntitle: The le'],
  ['in the tags', real.slice(0, real.indexOf('value:') + 3)],
  ['just before the end of the header', real.slice(0, real.indexOf('\n---\n') + 3)],
  ['with zero bytes behind it', '---\nid: b\ntitle: The' + '\0'.repeat(300)],
  ['with the line ends of Windows', '---\r\nid: b\r\ntitle: The letter\r\nty'],
];

describe.each([...nothing, ...cut])('an entry file with nothing of the entry in it: %s', (_name, text) => {
  const folder = { ...files, [B]: text };

  it('counts as missing, is said, and stays as it is', () => {
    const { [B]: _, ...missing } = files;
    const { damaged, ...rest } = parseProject(folder);
    expect(rest).toEqual(parseProject(missing));
    expect(damaged).toEqual([{ path: B, id: 'b', text, reason: expect.stringMatching(nothing.some((x) => x[1] === text) ? /^It is empty\.$/ : /^It is cut off inside its header/) }]);
    const { p, now, write, remove, differs } = session(folder);
    expect(Object.keys(p.entries)).toEqual(['a', 'c']);
    expect(p.novels[0].contents).toEqual(all.novels[0].contents);
    expect({ write, remove, differs }).toEqual({ write: [], remove: [], differs: false });
    expect(now).toEqual(folder);
  });

  it('later saves do not touch it, and everything is back with the real file, also when that comes in between', () => {
    const first = session(folder, change);
    expect(first.now[B]).toBe(text);
    expect(first.remove).toEqual(['entries/c--c.md']);
    // also when the first save has to write the files anew
    const byHand = session({ ...folder, 'entries/a--a.md': old.replace(/\n/g, '\r\n') });
    expect(byHand.differs).toBe(true);
    expect(byHand.now).toEqual(folder);
    for (const now of [{ ...first.now, [B]: real }, session(folder, change, { [B]: real }).now]) {
      expect(now[B]).toBe(real);
      const { p } = session(now);
      expect(p.links).toEqual(all.links);
      expect(p.manual).toEqual(all.manual);
      expect(p.view.workspace.panes).toEqual(all.view.workspace.panes);
      expect(p.entries.b).toEqual(all.entries.b);
      expect(p.aside).toBeUndefined();
    }
  });
});

describe('what is an entry, and stays one', () => {
  it.each([
    ['a whole header, no title and no text', '---\nid: b\ntitle: ""\ntype: scene\ntags: []\n---\n'],
    ['the same without the last line end', '---\nid: b\ntitle: ""\ntype: scene\ntags: []\n---'],
    ['text without a header', 'Just text'],
    ['a scene break at the start', '---\nThe next morning.'],
    ['a scene break and then someone who speaks', '---\nMira: Where were you?\nTom: Out.'],
    ['a scene break and an id that is not its own', '---\nid: 7\ntitle'],
    ['a header without its end and with an id that is not its own, with text below it', '---\nid: x\ntitle: The letter\nIt was late when she came.\n'],
    ['blank paragraphs that the writer made', '&nbsp;\n\n&nbsp;'],
    ['one letter', 'x'],
  ])('%s', (_name, text) => {
    expect(Object.keys(parseProject({ ...files, [B]: text }).entries)).toEqual(['a', 'b', 'c']);
  });

  it('a file whose name has no id is read as before, also with only a scene break in it', () => {
    expect(parseProject({ ...files, 'entries/Notes.md': '---' }).entries.Notes?.body).toBe('---');
    expect(parseProject({ ...files, 'entries/Notes.md': '' }).entries.Notes).toBeUndefined();
  });

  it('a new entry of the app itself', () => {
    const e = newEntry('');
    const f = serializeProject({ ...all, entries: { ...all.entries, [e.id]: e } });
    expect(parseProject(f).entries[e.id]).toEqual(e);
  });

  it('a file that is cut off in the text can not be told from a short text', () => {
    expect(parseProject({ ...files, [B]: real.slice(0, -6) }).entries.b.body).toBe('The real ');
  });
});

describe('the real file and what was once made of the empty one', () => {
  const made = (body: string) => `---\nid: b\ntitle: Untitled\ntype: scene\ntags: []\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\n${body}`;
  const reversed = (f: Files): Files => Object.fromEntries(Object.entries(f).reverse());
  const U = 'entries/untitled--b.md';

  it.each([...nothing, ['a header that was cut off', '---\nid: b\ntitle: The le']])('the one with the text wins, in both orders, and the other one goes at the next save: %s', (_name, body) => {
    for (const folder of [{ ...files, [U]: made(body) }, reversed({ ...files, [U]: made(body) })]) {
      const { p, now, write, remove, differs } = session(folder);
      expect(p.entries.b).toEqual(all.entries.b);
      expect({ write, remove, differs }).toEqual({ write: [], remove: [U], differs: false });
      expect(now).toEqual(files);
      // so an entry that is deleted does not come back as an empty one
      const gone = session(folder, (q) => done(deleteEntry(q, 'b')));
      expect(Object.keys(parseProject(gone.now).entries).sort()).toEqual(['a', 'c']);
    }
  });

  it('a file with only a title was made by somebody, so it wins from nothing, and beside a file with text it is a question', () => {
    const titled = made('').replace('Untitled', 'The letter that came');
    const T = 'entries/the-letter-that-came--b.md';
    for (const f of [{ ...files, [T]: titled }, reversed({ ...files, [T]: titled })]) expect(findConflicts(f).map((c) => c.versions.map((v) => v.path))).toEqual([[B, T]]);
    const { [B]: _, ...rest } = files;
    for (const f of [{ ...rest, [T]: titled, [U]: made('') }, reversed({ ...rest, [T]: titled, [U]: made('') })]) expect(session(f).p.entries.b.title).toBe('The letter that came');
  });

  it('alone, it stays the entry that it is', () => {
    const { [B]: _, ...rest } = files;
    const { p, now } = session({ ...rest, [U]: made('') });
    expect(p.entries.b.title).toBe('Untitled');
    expect(now).toEqual({ ...rest, [U]: made('') });
  });
});

describe('the other files with nothing in them', () => {
  it.each([
    ['project.json', 'project.json could not be read'],
    ['timeline.json', 'timeline.json could not be read'],
  ])('%s: the project is not opened, so nothing is written', (path, message) => {
    expect(files[path]).toBeDefined();
    for (const [, text] of nothing) expect(() => openProject({ ...files, [path]: text })).toThrow(message);
  });

  it('a novel: the project opens without it, and the file stays', () => {
    for (const [, text] of nothing) {
      const { p, write, remove, differs } = session({ ...files, 'novels/book--n1.json': text });
      expect([p.novels, p.damaged?.map((d) => d.reason)]).toEqual([[], ['It is empty.']]);
      expect({ write, remove, differs }).toEqual({ write: [], remove: [], differs: false });
    }
  });
});

it('entryPath is what the tests above take it for', () => expect(entryPath(all.entries.b)).toBe(B));
