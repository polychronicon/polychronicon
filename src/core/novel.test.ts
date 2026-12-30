import { describe, expect, it } from 'vitest';
import { diffFiles, entryPath, novelPath, parseProject, serializeProject } from './format';
import { newEntry, newProject, type Novel, type NovelItem, type Place, type Project } from './model';
import { insertScenes, removeFromNovels, secondHalf, splitEntry, undoSplit } from './novel';
import { mistakesOf } from './mistakes';
import { deleteEntry } from './ops';
import { sampleProject } from './sample';
import { numbers, randomTimeline, timeline } from './testTimeline';

type Files = Record<string, string>;

const S = (scene: string): NovelItem => ({ scene });
const C = (chapter: string, title = chapter.toUpperCase()): NovelItem => ({ chapter, title });
/** a contents list in short: scenes by id, chapters as [id] */
const short = (contents: NovelItem[]) => contents.map((x) => ('scene' in x ? x.scene : `[${x.chapter}]`)).join(' ');
const novel = (id: string, name: string, ...contents: NovelItem[]): Novel => ({ id, name, contents });
const novelFiles = (files: Files) => Object.keys(files).filter((k) => k.startsWith('novels/'));

/** scenes a to e, in two novels */
function withNovels(): Project {
  const p = timeline({ a: 100, b: 200, c: null, d: null, e: 500 }, ['a>b', 'b>c']);
  p.novels = [novel('n1', 'Book one', S('a'), C('c1', 'The flight'), S('b'), S('d')), novel('n2', 'Short “version”', S('b'), S('e'))];
  return p;
}

describe('novel files', () => {
  it('a novel is saved and reopened unchanged', () => {
    const p = withNovels();
    p.novels.push(novel('n3', 'Ünïcödé: 小説', C('c9', ''), S('c')), novel('n4', '小説'));
    const files = serializeProject(p);
    expect(novelFiles(files)).toEqual(['novels/book-one--n1.json', 'novels/short-version--n2.json', 'novels/unicode--n3.json', 'novels/novel--n4.json']);
    expect(JSON.parse(files['novels/book-one--n1.json'])).toEqual({
      format: 'polychronicon-novel',
      version: 1,
      id: 'n1',
      name: 'Book one',
      contents: [{ scene: 'a' }, { chapter: 'c1', title: 'The flight' }, { scene: 'b' }, { scene: 'd' }],
    });
    const back = parseProject(files);
    const byId = (list: Novel[]) => [...list].sort((x, y) => (x.id < y.id ? -1 : 1));
    expect(byId(back.novels)).toEqual(p.novels);
    expect(serializeProject(back)).toEqual(files);
  });

  it('renaming or deleting a novel removes the old file, which the app moves to .trash', () => {
    const p = withNovels();
    const files = serializeProject(p);
    const renamed = { ...p, novels: [{ ...p.novels[0], name: 'Book 1' }, p.novels[1]] };
    const d = diffFiles(files, serializeProject(renamed));
    expect([Object.keys(d.write), d.remove]).toEqual([['novels/book-1--n1.json'], ['novels/book-one--n1.json']]);
    expect(diffFiles(files, serializeProject({ ...p, novels: [p.novels[1]] }))).toEqual({ write: {}, remove: ['novels/book-one--n1.json'] });
  });

  it('a scene whose entry file is missing keeps its place, also after a save', () => {
    const p = withNovels();
    const files = serializeProject(p);
    const { [entryPath(p.entries.b)]: missing, ...rest } = files;
    const without = parseProject(rest);
    expect(without.entries.b).toBeUndefined();
    const saved = serializeProject(without);
    for (const f of novelFiles(files)) expect(saved[f]).toBe(files[f]);
    expect(parseProject({ ...saved, [entryPath(p.entries.b)]: missing }).novels).toEqual(p.novels);
  });

  const read = (files: Files) => parseProject({ ...serializeProject(timeline({ a: null, b: null })), ...files }).novels;
  const text = (over: object) => JSON.stringify({ format: 'polychronicon-novel', version: 1, id: 'n1', name: 'Book', contents: [], ...over });

  it('uses only the first of a scene that is listed twice', () => {
    const [n] = read({ 'novels/book--n1.json': text({ contents: [S('a'), C('c1'), S('b'), S('a'), S('b')] }) });
    expect(short(n.contents)).toBe('a [c1] b');
  });

  it('gives a repeated chapter its own id', () => {
    const [n] = read({ 'novels/book--n1.json': text({ contents: [C('c1', 'One'), S('a'), C('c1', 'Two')] }) });
    expect(n.contents.map((x) => ('chapter' in x ? x.title : x.scene))).toEqual(['One', 'a', 'Two']);
    expect(new Set(n.contents.map((x) => ('chapter' in x ? x.chapter : x.scene))).size).toBe(3);
  });

  it('gives a novel file that was copied by hand its own id', () => {
    // as Windows and macOS name copies, one that sorts before the original and one after it, and one with a changed name
    for (const copy of ['book--n1 - Copy', 'book--n1 copy', 'Another book', 'zzz']) {
      const files = { 'novels/book--n1.json': text({ contents: [S('a')] }), [`novels/${copy}.json`]: text({ contents: [S('b')] }) };
      const p = { ...timeline({ a: null, b: null }), novels: read(files) };
      const original = p.novels.find((n) => n.id === 'n1')!;
      const other = p.novels.find((n) => n.id !== 'n1')!;
      expect([p.novels.length, short(original.contents), short(other.contents)]).toEqual([2, 'a', 'b']);
      expect(other.id).toMatch(/^[a-z0-9]+$/);
      const d = diffFiles({ ...serializeProject({ ...p, novels: [] }), ...files }, serializeProject(p));
      expect([Object.keys(d.write).filter((k) => k !== 'novels/book--n1.json'), d.remove]).toEqual([[novelPath(other)], [`novels/${copy}.json`]]);
    }
  });

  it('takes ids that differ only in capitals for the same one, as file names do', () => {
    const novels = read({ 'novels/x--AB.json': text({ id: 'AB', name: 'x' }), 'novels/y--ab.json': text({ id: 'ab', name: 'y' }) });
    expect(new Set(novels.map((n) => n.id.toLowerCase())).size).toBe(2);
  });

  it('replaces an id that could point at another file', () => {
    for (const id of ['../../entries/a', 'a/b', 'a\\b', 'n1\n', 'ñ', 'a b', '', undefined, 7]) {
      const [n] = read({ 'novels/book--n1.json': text({ id }) });
      expect(n.id).toMatch(/^[a-z0-9]+$/);
      expect(novelPath(n)).toBe(`novels/book--${n.id}.json`);
    }
    expect(read({ 'novels/book--n1.json': text({ id: 'Ab_1-x' }) })[0].id).toBe('Ab_1-x');
  });

  it('leaves out a file it cannot read or does not fully know, and says what is wrong with it', () => {
    const bad: Record<string, string> = {
      'half a file': '{ "format": "polychronicon-novel", "con',
      'an empty file': '',
      'no object': 'null',
      'another kind of file': '{"format":"other"}',
      'a newer version': text({ version: 2 }),
      'no name': text({ name: undefined }),
      'no contents': text({ contents: { a: 1 } }),
      'an unknown item': text({ contents: [S('a'), { part: 'p1', title: 'Part one' }] }),
      'a scene with something added': text({ contents: [{ scene: 'a', note: 'keep me' }] }),
      'a chapter without a title': text({ contents: [{ chapter: 'c1' }] }),
      'a scene that is no text': text({ contents: [{ scene: 5 }] }),
      'an empty item': text({ contents: [null] }),
    };
    for (const [what, content] of Object.entries(bad)) {
      const p = parseProject({ ...serializeProject(newProject('T')), 'novels/good--n0.json': text({ id: 'n0', name: 'good' }), 'novels/bad--n1.json': content });
      expect(p.novels.map((n) => n.id), what).toEqual(['n0']);
      expect(p.damaged, what).toEqual([{ path: 'novels/bad--n1.json', id: 'n1', text: content, reason: expect.stringMatching(/^It .+\.$|^Its .+\.$/s) }]);
      expect(serializeProject(p)['novels/bad--n1.json'], what).toBeUndefined();
    }
  });
});

describe('projects without novels', () => {
  it('format 2: opening one changes no file and makes no novels folder', () => {
    const files = serializeProject(sampleProject());
    expect(novelFiles(files)).toEqual([]);
    // the same fields as v0.7 wrote, so nothing is added to an older project
    expect(Object.keys(JSON.parse(files['project.json']).view.workspace)).toEqual([
      'mode', 'layout', 'panes', 'focused', 'split', 'sidebar', 'details', 'listGroup', 'collapsed', 'timelineList',
    ]);
    const p = parseProject(files);
    expect(p.novels).toEqual([]);
    expect(serializeProject(p)).toEqual(files);
  });

  it('format 1: opens without novels and makes no novels folder', () => {
    const p = parseProject({ 'project.json': JSON.stringify({ format: 'chronicle-project', version: 1, name: 'Old', calendar: { name: 'Standard', months: [{ name: 'One', days: 30 }] } }) });
    expect(p.novels).toEqual([]);
    expect(novelFiles(serializeProject(p))).toEqual([]);
  });
});

describe('the place in each novel', () => {
  const at = (places: Record<string, Place>, novel = 'n1'): Project => {
    const p = withNovels();
    return { ...p, view: { ...p.view, workspace: { ...p.view.workspace, mode: 'novel', novel, places } } };
  };
  const places = (files: Files) => parseProject(files).view.workspace.places;
  const both = { n1: { item: 'c1', at: 4 }, n2: { item: 'e', at: 31 } };

  it('is the same after reopening, for every novel', () => {
    const files = serializeProject(at(both));
    expect(places(files)).toEqual(both);
    expect(serializeProject(parseProject(files))).toEqual(files);
    expect(JSON.parse(files['project.json']).version).toBe(3);
  });

  it('is not written when the novel is gone, or the scene is no longer in it, so that opening changes no file', () => {
    const p = at({ ...both, n3: { item: 'a', at: 1 } });
    const files = serializeProject({ ...p, novels: [p.novels[0], { ...p.novels[1], contents: [S('b')] }] });
    expect(JSON.parse(files['project.json']).view.workspace.places).toEqual({ n1: both.n1 });
    expect(serializeProject(parseProject(files))).toEqual(files);
    const none = serializeProject(at({ n1: { item: 'e', at: 1 } }));
    expect(JSON.parse(none['project.json']).view.workspace).not.toHaveProperty('places');
  });

  it('is forgotten when a file was changed by hand and it makes no sense any more', () => {
    const files = serializeProject(at(both));
    const byHand = (places: unknown): Files => {
      const project = JSON.parse(files['project.json']);
      project.view.workspace.places = places;
      return { ...files, 'project.json': JSON.stringify(project) };
    };
    for (const bad of [null, 'n1', ['a'], { n1: null }, { n1: 'c1' }, { n1: { item: 'c1' } }, { n1: { item: 'c1', at: -1 } }, { n1: { item: 'c1', at: 1.5 } }, { n1: { item: 'c1', at: '4' } }, { n1: { at: 4 } }])
      expect(places(byHand(bad)), JSON.stringify(bad)).toBeUndefined();
    expect(places(byHand({ n1: { item: 'zz', at: 1 }, n2: both.n2 }))).toEqual({ n2: both.n2 });
    expect(places(byHand({ n1: { item: 'c1', at: 1e9 } })), 'past the end is for the page to solve').toEqual({ n1: { item: 'c1', at: 1e9 } });
  });
});

/** as projects were saved before each novel had a place of its own */
describe('the last novel and scene', () => {
  const at = (novelId?: string, novelScene?: string): Project => {
    const p = withNovels();
    return { ...p, view: { ...p.view, workspace: { ...p.view.workspace, mode: 'novel', novel: novelId, novelScene } } };
  };
  const reopened = (files: Files) => {
    const { mode, novel, novelScene } = parseProject(files).view.workspace;
    return { mode, novel, novelScene };
  };

  it('are the same after reopening, and so is the view', () => {
    const files = serializeProject(at('n1', 'd'));
    expect(reopened(files)).toEqual({ mode: 'novel', novel: 'n1', novelScene: 'd' });
    expect(serializeProject(parseProject(files))).toEqual(files);
    expect(reopened(serializeProject(at()))).toEqual({ mode: 'novel' });
  });

  it('are forgotten when that novel is gone; the view stays', () => {
    const { 'novels/book-one--n1.json': _, ...files } = serializeProject(at('n1', 'd'));
    expect(reopened(files)).toEqual({ mode: 'novel' });
  });

  it('only the scene is forgotten when it left that novel', () => {
    expect(reopened(serializeProject(at('n2', 'a')))).toEqual({ mode: 'novel', novel: 'n2' });
  });
});

describe('adding scenes to a novel', () => {
  const contents = [S('a'), S('b'), C('c1'), S('c'), S('d'), C('c2'), C('c3'), S('e')];
  const add = (ids: string[], at: Parameters<typeof insertScenes>[2], to = contents) => {
    const before = short(to);
    const r = insertScenes(to, ids, at);
    expect(short(to)).toBe(before); // the list that was given stays as it is
    return [short(r.contents), r.skipped];
  };

  it('after a scene, also the last one of a chapter, and after a chapter title', () => {
    expect(add(['x', 'y'], { after: 'a' })).toEqual(['a x y b [c1] c d [c2] [c3] e', 0]);
    expect(add(['x'], { after: 'd' })).toEqual(['a b [c1] c d x [c2] [c3] e', 0]);
    expect(add(['x'], { after: 'c1' })).toEqual(['a b [c1] x c d [c2] [c3] e', 0]);
  });

  it('at the end of a chapter, also an empty one and the last one', () => {
    expect(add(['x', 'y'], { chapter: 'c1' })).toEqual(['a b [c1] c d x y [c2] [c3] e', 0]);
    expect(add(['x'], { chapter: 'c2' })).toEqual(['a b [c1] c d [c2] x [c3] e', 0]);
    expect(add(['x'], { chapter: 'c3' })).toEqual(['a b [c1] c d [c2] [c3] e x', 0]);
  });

  it('at the end of the novel, also when it is empty or the place is gone', () => {
    expect(add(['x', 'y'], 'end')).toEqual(['a b [c1] c d [c2] [c3] e x y', 0]);
    expect(add(['x'], 'end', [])).toEqual(['x', 0]);
    expect(add(['x'], { after: 'gone' })).toEqual(['a b [c1] c d [c2] [c3] e x', 0]);
    expect(add(['x'], { chapter: 'gone' })).toEqual(['a b [c1] c d [c2] [c3] e x', 0]);
  });

  it('leaves scenes that are already there where they are, and counts them', () => {
    for (const at of [{ after: 'a' }, { chapter: 'c2' }, 'end'] as const) {
      expect(add(['e', 'a'], at)).toEqual([short(contents), 2]);
      expect(add(['e', 'x', 'x', 'b'], at)[1]).toBe(3);
    }
    expect(add(['e', 'x', 'b'], { after: 'a' })[0]).toBe('a x b [c1] c d [c2] [c3] e');
  });
});

describe('deleting an entry', () => {
  it('takes it out of every novel, and going back restores them', () => {
    const p = withNovels();
    const files = serializeProject(p);
    const r = deleteEntry(p, 'b');
    if (!r.ok) throw new Error(r.reason);
    expect(r.project.novels.map((n) => short(n.contents))).toEqual(['a [c1] d', 'e']);
    // undo puts the earlier project back, so that one may not have changed
    expect(serializeProject(p)).toEqual(files);
    const d = diffFiles(serializeProject(r.project), files);
    expect(Object.keys(d.write).sort()).toEqual([entryPath(p.entries.b), ...novelFiles(files), 'timeline.json'].sort());
  });

  it('leaves other novels alone', () => {
    const p = withNovels();
    const r = deleteEntry(p, 'e');
    expect(r.ok && r.project.novels[0]).toBe(p.novels[0]);
    expect(removeFromNovels(p.novels, ['a', 'd', 'nobody']).map((n) => short(n.contents))).toEqual(['[c1] b', 'b e']);
  });
});

describe('splitting a scene', () => {
  it('the second half has the type, category, tags and visibility of the first, and no image or unknown header keys', () => {
    const first = { ...newEntry('The market', 'lore'), category: 'Act 1', hidden: true, image: 'assets/m.png', extra: { pov: 'Mira' }, body: 'old' };
    first.tags = [{ type: 'year', value: '5', calendar: 'cal2' }, { type: 'character', value: 'Mira', entry: 'e1' }];
    const second = secondHalf(first, 'The rest.');
    const { id, created, updated, ...rest } = second;
    expect(rest).toEqual({ title: 'The market (2)', type: 'lore', category: 'Act 1', hidden: true, tags: first.tags, body: 'The rest.' });
    expect(id).not.toBe(first.id);
    expect(second.tags[1]).not.toBe(first.tags[1]);
    expect(Object.keys(secondHalf(newEntry('Plain'), ''))).not.toContain('category');
  });

  it('puts it directly after the first half on the timeline and in every novel that has the first', () => {
    const p = withNovels();
    p.links[1].note = 'because of the letter';
    const half = { ...secondHalf(p.entries.b, 'x'), id: 'b2' };
    const q = splitEntry(p, 'b', half);
    expect(q.links.map((l) => `${l.source}>${l.target} ${l.note}`.trim())).toEqual(['a>b', 'b2>c because of the letter', 'b>b2']);
    expect(q.novels.map((n) => short(n.contents))).toEqual(['a [c1] b b2 d', 'b b2 e']);
    expect(parseProject(serializeProject(q))).toEqual(q);
  });

  it('on random timelines, makes no new mistake with dates, loses no note, and undo gives back the same project', () => {
    let withNotes = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const rnd = numbers(seed);
      const p = randomTimeline(rnd);
      const ids = Object.keys(p.entries);
      p.novels = [0, 1, 2].map((i) => novel(`n${i}`, `Novel ${i}`, ...ids.filter(() => rnd(2)).flatMap((id) => (rnd(4) ? [S(id)] : [C(`c${id}`), S(id)]))));
      if (rnd(2)) p.manual = Object.fromEntries(ids.filter(() => rnd(2)).map((id) => [id, { tDay: rnd(100), lane: rnd(3) }]));
      const before = JSON.stringify(p);
      const first = ids[rnd(ids.length)];
      const half = { ...secondHalf(p.entries[first], 'x'), id: 'half' };
      const q = splitEntry(p, first, half);

      const against = (x: Project) => new Set(mistakesOf(x).filter((m) => m.kind === 'order').map((m) => m.reason.replaceAll(` (2)`, '')));
      expect([...against(q)].filter((x) => !against(p).has(x))).toEqual([]);
      const out = (x: Project, id: string) => x.links.filter((l) => l.source === id).map((l) => `${l.target}: ${l.note}`);
      expect(out(q, 'half')).toEqual(out(p, first));
      expect(out(q, first)).toEqual(['half: ']);
      expect(q.links.filter((l) => l.target === first)).toEqual(p.links.filter((l) => l.target === first));
      if (out(p, first).some((x) => !x.endsWith(': '))) withNotes++;
      q.novels.forEach((n, i) => {
        const old = short(p.novels[i].contents).split(' ');
        expect(short(n.contents).split(' ')).toEqual(old.flatMap((x) => (x === first ? [x, 'half'] : [x])));
      });

      // also when the timeline was arranged by hand after the split
      const moved = rnd(2) ? { ...q, manual: { ...q.manual, half: { tDay: 1, lane: 1 } } } : q;
      expect(JSON.stringify(undoSplit(moved, first, 'half'))).toBe(before);
      expect(splitEntry(undoSplit(q, first, 'half'), first, half)).toEqual(q);
      expect(JSON.stringify(p)).toBe(before);
    }
    expect(withNotes).toBeGreaterThan(500);
  });
});
