import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addVersion, listVersions, openVersion, readStored, versionsOfEntry } from '../../electron/history';
import { AGAIN, EVERY, MANY, Recorder } from './recorder';
import { type About, type Files, forHistory, isStored, pathOf, storedName, sumOf, wordsGone } from './versionFiles';

const text = (id: string, body: string) => `---\nid: ${id}\ntitle: "${id}"\nupdated: "2026-12-26T10:00:00.000Z"\n---\n\n${body}\n`;
const words = (n: number, from = 'word') => Array.from({ length: n }, (_, i) => `${from}${'abcdefghij'[i % 10]}${'klmnopqrst'[Math.floor(i / 10) % 10]}${'uvwxyz'[Math.floor(i / 100) % 6]}`).join(' ');
const world = (entries: Record<string, string>, more: Files = {}): Files => ({
  'project.json': JSON.stringify({ format: 'polychronicon-project', name: 'W', view: { pxPerDay: 1, axisAlign: 'top', workspace: { view: 'timeline' } } }, null, 2) + '\n',
  'timeline.json': '{}\n',
  ...Object.fromEntries(Object.entries(entries).map(([id, body]) => [`entries/${id}--${id}.md`, text(id, body)])),
  ...more,
});
const day = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
const at = (n: number, why: About['why'] = 'time', name?: string): About => ({ at: day(n), why, ...(name ? { name } : {}) });

let root: string;
beforeEach(async () => void (root = await fs.mkdtemp(path.join(os.tmpdir(), 'polychronicon-history-'))));
afterEach(() => fs.rm(root, { recursive: true, force: true }));
const kept = async () => (await fs.readdir(path.join(root, '.history'), { recursive: true, withFileTypes: true })).filter((x) => x.isFile()).map((x) => path.relative(path.join(root, '.history'), path.join(x.parentPath, x.name)).replace(/\\/g, '/')).sort();
const file = (name: string) => path.join(root, '.history', name);
/** all files of a version, as they were given */
async function whole(id: string): Promise<Files | null> {
  const v = await openVersion(root, id);
  if (!v) return null;
  const texts = await readStored(root, Object.values(v.names));
  return Object.fromEntries(Object.entries(v.names).map(([k, name]) => [k, texts[name]!]));
}

describe('the versions in the folder', () => {
  it('names go there and back, and nothing else is taken for a stored text', () => {
    for (const p of ['entries/the-gate--e1.md', 'novels/a--n1.json', 'project.json', 'timeline.json']) {
      expect(pathOf(storedName(p, '0123456789abcdef'))).toBe(p);
      expect(isStored(storedName(p, '0123456789abcdef'))).toBe(true);
    }
    for (const p of ['entries/../../x--0123456789abcdef.md', '..\\x--0123456789abcdef.md', 'C:x--0123456789abcdef.md', 'versions/x--0123456789abcdef.md', 'entries/a--e1.md', 'entries/a--0123456789abcdef.md.123.tmp']) expect(isStored(p)).toBe(false);
  });

  it('every version gives back exactly its files, also when many are different, and each text is there once', async () => {
    const all: Record<string, Files> = {};
    const bodies: Record<string, string> = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`e${i}`, `Text ${i}`]));
    for (let n = 0; n < 40; n++) {
      if (n % 7 === 3) delete bodies[`e${n}`];
      if (n % 5 === 0) bodies[`new${n}`] = 'New é 😀\r\n';
      for (let i = 0; i < (n === 20 ? 50 : 3); i++) if (bodies[`e${(n + i) % 60}`] !== undefined) bodies[`e${(n + i) % 60}`] = `Text ${i} at ${n}`;
      const files = world(bodies);
      all[await addVersion(root, files, at(n))] = files;
    }
    expect(Object.keys(all)).toHaveLength(40);
    for (const [id, files] of Object.entries(all)) expect(await whole(id)).toEqual(files);
    const names = await kept();
    const texts = names.filter(isStored);
    expect(new Set(texts).size).toBe(new Set(Object.values(all).flatMap((f) => Object.entries(f).map((x) => x.join('\n')))).size);
    const lists = names.filter((x) => x.startsWith('lists/')).length;
    expect(lists).toBeGreaterThan(1); // it starts again when much is different
    expect(lists).toBeLessThan(8);
    expect(names.filter((x) => x.endsWith('.tmp'))).toEqual([]);
  });

  it('nothing that is there is written again, and nothing is written when nothing is different, except when it gets a name', async () => {
    const files = world({ a: 'one', b: 'two' });
    const first = await addVersion(root, files, at(1, 'start'));
    const before = await kept();
    const times = await Promise.all(before.map(async (x) => (await fs.stat(file(x))).mtimeMs));
    expect(await addVersion(root, files, at(2))).toBe(first);
    expect(await kept()).toEqual(before);
    const named = await addVersion(root, files, at(3, 'named', 'Before\nthe rewrite'));
    expect((await kept()).filter((x) => !before.includes(x))).toEqual([`versions/${named}`]);
    await addVersion(root, world({ a: 'one', b: 'three' }), at(4));
    expect(await Promise.all(before.map(async (x) => (await fs.stat(file(x))).mtimeMs))).toEqual(times);
    expect((await listVersions(root, 10)).versions.map((v) => [v.why, v.name])).toEqual([['time', undefined], ['named', 'Before\nthe rewrite'], ['start', undefined]]);
  });

  it('two at the same moment: one after the other, also when the first one fails', async () => {
    const files = world({ a: 'one' });
    const [x, y] = await Promise.all([addVersion(root, files, at(1)), addVersion(root, files, at(2))]);
    expect(y).toBe(x);
    await fs.writeFile(path.join(root, 'file'), '');
    const all = await Promise.allSettled([addVersion(path.join(root, 'file'), files, at(3)), addVersion(root, world({ a: 'two' }), at(3))]);
    expect(all.map((r) => r.status)).toEqual(['rejected', 'fulfilled']);
  });

  it('the list says what is different from the version before, in pages', async () => {
    const ids = [
      await addVersion(root, world({ a: 'one', b: 'two' }), at(1, 'start')),
      await addVersion(root, world({ a: 'one!', c: 'new' }, { 'timeline.json': '{"links":[]}\n' }), at(2)),
      await addVersion(root, world({ a: 'one!', c: 'new' }, { 'novels/n--n1.json': '{}\n' }), at(3)),
    ];
    const { versions, more } = await listVersions(root, 2);
    expect(more).toBe(true);
    expect(versions.map((v) => v.id)).toEqual([ids[2], ids[1]]);
    expect(versions[0].changed).toEqual([{ path: 'timeline.json', how: 'changed' }, { path: 'novels/n--n1.json', how: 'new' }]);
    expect(versions[1].changed).toEqual(expect.arrayContaining([{ path: 'entries/a--a.md', how: 'changed' }, { path: 'entries/c--c.md', how: 'new' }, { path: 'entries/b--b.md', how: 'gone' }, { path: 'timeline.json', how: 'changed' }]));
    expect(versions[1].changed).toHaveLength(4);
    expect(await listVersions(root, 2, ids[1])).toEqual({ versions: [{ id: ids[0], at: day(1), why: 'start', changed: null }], more: false });
  });

  it('two computers: the versions of both stand beside each other', async () => {
    const other = await fs.mkdtemp(path.join(os.tmpdir(), 'polychronicon-history-'));
    await addVersion(root, world({ a: 'one' }), at(1));
    await addVersion(other, world({ a: 'one' }), at(1));
    const mine = await addVersion(root, world({ a: 'here' }), at(2));
    const theirs = await addVersion(other, world({ a: 'there' }), at(3));
    const names = await kept();
    for (const x of (await fs.readdir(path.join(other, '.history'), { recursive: true, withFileTypes: true })).filter((x) => x.isFile())) {
      const rel = path.relative(path.join(other, '.history'), path.join(x.parentPath, x.name));
      if (names.includes(rel.replace(/\\/g, '/'))) expect(await fs.readFile(file(rel), 'utf8')).toBe(await fs.readFile(path.join(x.parentPath, x.name), 'utf8')); // a name that both have holds the same
      await fs.cp(path.join(x.parentPath, x.name), file(rel));
    }
    await fs.rm(other, { recursive: true });
    expect((await listVersions(root, 9)).versions).toHaveLength(4);
    expect([(await whole(mine))!['entries/a--a.md'], (await whole(theirs))!['entries/a--a.md']]).toEqual([text('a', 'here'), text('a', 'there')]);
  });

  it('a text, a list or a version that did not arrive, or not whole, is said to be missing and never given as something else', async () => {
    const files = world({ a: 'one', b: 'two' });
    const id = await addVersion(root, files, at(1));
    const name = Object.fromEntries((await kept()).filter(isStored).map((x) => [pathOf(x), x]));
    const list = (await kept()).find((x) => x.startsWith('lists/'))!;
    await fs.rm(file(name['entries/a--a.md']));
    expect((await openVersion(root, id))!.missing).toEqual(['entries/a--a.md']);
    await fs.writeFile(file(name['entries/b--b.md']), text('b', 'tw'));
    expect(await readStored(root, [name['entries/a--a.md'], name['entries/b--b.md'], name['project.json']])).toEqual({ [name['entries/a--a.md']]: null, [name['entries/b--b.md']]: null, [name['project.json']]: files['project.json'] });
    expect(await readStored(root, ['../project.json', 'versions/x.txt'])).toEqual({});
    expect(await versionsOfEntry(root, 'b')).toEqual([]);

    // the last lines of a version are not there: it does not look like a version with other files
    const later = await addVersion(root, world({ a: 'new', b: 'two' }), at(1.5));
    const all = await fs.readFile(file(`versions/${later}`), 'utf8');
    for (const cut of [all.lastIndexOf('- '), all.lastIndexOf('+ ')]) {
      await fs.writeFile(file(`versions/${later}`), all.slice(0, cut));
      expect(await openVersion(root, later)).toBeNull();
    }
    await fs.rm(file(`versions/${later}`));

    // nor do those of a list, also when only the last name is cut off
    const was = await fs.readFile(file(list), 'utf8');
    for (const part of [was.slice(0, -10), was.slice(0, 40)]) {
      await fs.writeFile(file(list), part);
      expect(await openVersion(root, id)).toBeNull();
    }
    expect((await listVersions(root, 9)).versions).toEqual([{ id, at: day(1), why: 'time', changed: null, broken: true }]);
    // the next version does not count on what is not there
    const next = await addVersion(root, files, at(2), true);
    expect(next).not.toBe(id);
    expect(await whole(next)).toEqual(files);

    await fs.writeFile(file('versions/2026-02-01T00-00-00-000Z--abcd.txt'), '{"format":"polychr');
    await fs.writeFile(file('versions/2026-02-01T00-00-00-000Z--abcd (conflicted copy).txt'), 'x');
    await fs.writeFile(file('versions/2026-02-02T00-00-00-000Z--abcd.txt'), '{"format":"polychronicon-version","version":2,"at":"2026-02-02T00:00:00.000Z","list":"x"}\n');
    expect((await listVersions(root, 9)).versions.map((v) => v.id)).toEqual([next, id]);
    expect(await openVersion(root, '../../x.txt')).toBeNull();
  });

  it('a text that a power cut left empty is written again at the first version after opening', async () => {
    const files = world({ a: 'one' });
    const id = await addVersion(root, files, at(1));
    const a = (await kept()).find((x) => x.startsWith('entries/'))!;
    await fs.writeFile(file(a), '');
    await addVersion(root, files, at(2));
    expect((await whole(id))!['entries/a--a.md']).toBeNull();
    await addVersion(root, files, at(2), true);
    expect(await whole(id)).toEqual(files);
  });

  it('every text of an entry with every calendar of the versions under that main one, each as the last of them had it', async () => {
    const with_ = (calendars: string[], matches: string[][] = []) =>
      world({ a: 'same' }, { 'project.json': JSON.stringify({ calendars: calendars.map((x) => ({ id: x[0], name: x })), matches: matches.map(([id, a, b]) => ({ id, a, b })) }) });
    await addVersion(root, with_(['m', 'x1', 'y1'], [['mx', 'm', 'x'], ['my', 'm', 'y']]), at(1));
    await addVersion(root, with_(['m', 'y2']), at(2));
    const [only, ...more] = await versionsOfEntry(root, 'a');
    expect([more, only.main]).toEqual([[], 'm']);
    const then = JSON.parse(only.project!);
    expect([then.calendars.map((c: { name: string }) => c.name), then.matches.map((m: { id: string }) => m.id)]).toEqual([['m', 'y2', 'x1'], ['mx']]);
  });
  it('every text of an entry with the main calendar of its time, once for each', async () => {
    const under = (main: string, body: string, more: Files = {}) => world({ a: body }, { 'project.json': JSON.stringify({ calendars: [{ id: main }] }), ...more });
    await addVersion(root, under('one', 'first'), at(1));
    await addVersion(root, under('one', 'same'), at(2));
    await addVersion(root, under('two', 'same'), at(3));
    await addVersion(root, under('two', 'last'), at(4));
    await addVersion(root, world({ a: 'unknown' }), at(5)); // its project.json names no calendar
    const got = async () => (await versionsOfEntry(root, 'a')).map((x) => `${x.text.split('\n').at(-2)} ${x.main}`).sort();
    expect(await got()).toEqual(['first one', 'last two', 'same one', 'same two', 'unknown null']);
    // a kept project.json that did not arrive says nothing
    const lost = (await kept()).filter((x) => x.startsWith('project--'));
    await fs.writeFile(file(lost[0]), '');
    expect((await versionsOfEntry(root, 'a')).length).toBeGreaterThanOrEqual(4);
    for (const x of lost) await fs.writeFile(file(x), '');
    expect(await got()).toEqual(['first null', 'last null', 'same null', 'unknown null']);
    // without the versions, nothing is known, and the texts are there all the same
    await fs.rm(file('versions'), { recursive: true });
    await fs.writeFile(file('versions'), 'in the way');
    expect(await got()).toEqual(['first null', 'last null', 'same null', 'unknown null']);
  });
  it('all texts of one entry, also when its title changed or it was deleted', async () => {
    await addVersion(root, world({ a: 'one', b: 'x' }), at(1));
    await addVersion(root, { ...world({ b: 'x' }), 'entries/renamed--a.md': text('a', 'two') }, at(2));
    await addVersion(root, world({ b: 'y' }), at(3));
    expect((await versionsOfEntry(root, 'a')).map((x) => x.text).sort()).toEqual([text('a', 'one'), text('a', 'two')]);
    expect(await versionsOfEntry(root, 'nobody')).toEqual([]);
  });

  it('a folder without versions', async () => {
    expect(await listVersions(root, 5)).toEqual({ versions: [], more: false });
    expect(await versionsOfEntry(root, 'a')).toEqual([]);
  });

  it('the sum of a text', async () => {
    expect(await sumOf('')).toBe('e3b0c44298fc1c14'); // the start of SHA-256 of nothing
  });
});

describe('how many words are gone', () => {
  it('counts what is nowhere any more', () => {
    const a = world({ a: 'one two three', b: 'four' });
    expect(wordsGone(a, world({ a: 'one three', b: 'four' }))).toEqual({ gone: 1, more: -1 });
    expect(wordsGone(a, world({ a: 'one', b: 'four three two' }))).toEqual({ gone: 0, more: 0 }); // moved
    expect(wordsGone(a, world({ a: 'one two three five', b: 'four' }))).toEqual({ gone: 0, more: 1 });
    expect(wordsGone(a, { ...a, 'entries/a--a.md': a['entries/a--a.md'].replace('10:00', '11:00') })).toEqual({ gone: 0, more: 0 });
    expect(wordsGone(world({}, { 'timeline.json': '{"links":[{"id":"la","note":"because of the storm"}]}' }), world({}, { 'timeline.json': '{"links":[]}' })).gone).toBe(7);
  });
});

describe('when a version is kept', () => {
  let time: number;
  let got: (About & { files: Files; check: boolean })[];
  let said: string[];
  let broken: boolean;
  const make = (files: Files) =>
    new Recorder(() => files, {
      add: async (f, about, check) => {
        if (broken) throw new Error('disk full');
        got.push({ ...about, files: f, check });
      },
      tell: (why) => said.push(why),
      now: () => time,
    });
  const settle = () => new Promise((done) => setTimeout(done));
  const whys = () => got.map((x) => x.why);
  beforeEach(() => {
    [time, got, said, broken] = [1_000_000, [], [], false];
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('looking around keeps nothing; the first change keeps the project as it was opened', async () => {
    const files = world({ a: 'one' });
    const r = make(files);
    time += EVERY * 3;
    r.saved({ ...files, 'project.json': files['project.json'].replace('"pxPerDay": 1', '"pxPerDay": 2, "zoom": 0.4').replace('"timeline"', '"write"') });
    await settle();
    expect(got).toEqual([]);
    r.saved(world({ a: 'one two' }));
    await settle();
    expect(got).toEqual([{ at: new Date(1_000_000).toISOString(), why: 'start', files: forHistory(files), check: true }]);
    expect(got[0].files['project.json']).toContain('axisAlign');
    expect(got[0].files['project.json']).not.toMatch(/workspace|pxPerDay/);
  });

  it('every ten minutes, as long as something changes', async () => {
    const r = make(world({ a: '' }));
    for (let i = 1; i <= 30; i++) {
      time += 60_000;
      r.saved(world({ a: words(i) }));
      await settle();
    }
    expect(whys()).toEqual(['start', 'time', 'time']);
    expect(got[1].files['entries/a--a.md']).toBe(text('a', words(11)));
    expect(got.map((x) => x.check)).toEqual([true, false, false]);
    time += EVERY * 5;
    r.saved(world({ a: words(30) }));
    await settle();
    expect(got).toHaveLength(4); // what was written after the last version, and was not kept yet
    expect(got[3].files['entries/a--a.md']).toBe(text('a', words(30)));
  });

  it('a deletion that leaves some text in each entry: the project of right before it is kept', async () => {
    const r = make(world({ a: 'x', b: 'y' }));
    time += 1000;
    const full = world({ a: words(40, 'here'), b: words(40, 'there') });
    r.saved(full);
    time += 1000;
    r.saved(world({ a: words(10, 'here'), b: words(12, 'there') }));
    await settle();
    expect(whys()).toEqual(['start', 'before']);
    expect(got[1].files).toEqual(forHistory(full));
    expect(got[1].at).toBe(new Date(time - 1000).toISOString());
  });

  it('also when it goes away in small steps, and when other words come in its place at once', async () => {
    const r = make(world({ a: 'x' }));
    r.saved(world({ a: words(200) }));
    for (let left = 190; left >= 100; left -= 10) r.saved(world({ a: words(left) }));
    await settle();
    expect(whys()).toEqual(['start', 'before', 'before']);
    expect(got[1].files['entries/a--a.md']).toBe(text('a', words(200)));
    got = [];
    r.saved(world({ a: words(120, 'other') }));
    await settle();
    expect(whys()).toEqual(['before']);
  });

  it('what is kept is the project of right before the deletion, also after a small deletion', async () => {
    const r = make(world({ a: words(200), b: words(30, 'more') }));
    r.saved(world({ a: words(200), b: '' }));
    r.saved(world({ a: words(200), b: 'just typed' }));
    r.saved(world({ a: 'x', b: 'just typed' }));
    await settle();
    expect(whys()).toEqual(['start', 'before']);
    expect(got[1].files).toEqual(forHistory(world({ a: words(200), b: 'just typed' })));
  });

  it('small changes and text that moves keep nothing between the ten minutes', async () => {
    const r = make(world({ a: words(300), b: '' }));
    r.saved(world({ a: words(300 - MANY + 1), b: '' }));
    r.saved(world({ a: words(300), b: '' }));
    r.saved(world({ a: words(100), b: words(300).split(' ').slice(100).join(' ') }));
    r.saved(world({ a: words(300), b: 'new' }));
    await settle();
    expect(whys()).toEqual(['start']);
  });

  it('a failure is told once, tried again after a while, and never comes back to the save', async () => {
    const r = make(world({ a: 'one' }));
    broken = true;
    for (let i = 0; i < 5; i++) {
      r.saved(world({ a: words(i * 10) }));
      await settle();
      if (i < 3) time += AGAIN; // tried again, and it fails again
    }
    expect(said).toEqual(['disk full']);
    broken = false;
    r.saved(world({ a: words(41) }));
    await settle();
    expect(got).toEqual([]);
    time += AGAIN;
    r.saved(world({ a: words(42) }));
    await settle();
    expect(whys()).toEqual(['start']);
    expect(got[0].check).toBe(true);
    // what failed is tried again before the app closes, also when the time is not over
    broken = true;
    r.saved(world({ a: words(60) }));
    r.saved(world({ a: 'gone' }));
    await settle();
    broken = false;
    await r.finish();
    expect(whys()).toEqual(['start', 'before']);
    expect(r.finish()).toBeNull();
    // an error while it looks at the files does not come back either
    expect(() => r.saved(null as unknown as Files)).not.toThrow();
  });

  it('after it has failed for long, the project as it was opened and the last versions are kept', async () => {
    const r = make(world({ a: '0' }));
    broken = true;
    for (let i = 1; i <= 9; i++) {
      time += EVERY;
      r.saved(world({ a: `${i}` }));
      await settle();
    }
    broken = false;
    await r.finish();
    expect(got.map((x) => x.files['entries/a--a.md'])).toEqual(['0', '6', '7', '8', '9'].map((x) => text('a', x)));
  });

  it('words that are saved while a version is being written are not forgotten when it is there', async () => {
    let done!: () => void;
    const r = new Recorder(() => world({ a: 'one' }), {
      add: (f, about) => {
        got.push({ ...about, files: f, check: false });
        return about.why === 'named' ? new Promise<void>((resolve) => (done = resolve)) : Promise.resolve();
      },
      tell: (why) => said.push(why),
      now: () => time,
    });
    const kept = r.keep(world({ a: 'one' }), 'named', 'Draft 1');
    await settle();
    const more = world({ a: `one ${words(MANY)}` });
    r.saved(more); // the writer went on, and the autosave came first
    done();
    await kept;
    r.saved(world({ a: 'one' }));
    await settle();
    expect(got.filter((x) => x.why === 'before').map((x) => x.files)).toEqual([forHistory(more)]);
  });

  it('a version that the writer or a restore asks for: an error comes back, and the ten minutes start again', async () => {
    const r = make(world({ a: 'one' }));
    broken = true;
    await expect(r.keep(world({ a: 'one' }), 'restore')).rejects.toThrow('disk full');
    broken = false;
    await r.keep(world({ a: 'one' }), 'named', 'Draft 1');
    expect(got[0]).toMatchObject({ why: 'named', name: 'Draft 1' });
    time += EVERY - 1;
    r.saved(world({ a: 'one two' }));
    await settle();
    expect(got).toHaveLength(1);
    time += 1;
    r.saved(world({ a: 'one two three' }));
    await settle();
    expect(whys()).toEqual(['named', 'time']);
  });
});
