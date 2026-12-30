import { describe, expect, it } from 'vitest';
import { copyEntries, parseClip, pasteClip, serializeClip } from './clipboard';
import { diffFiles, FormatError, parseProject, savedUnderOldName, serializeProject } from './format';
import type { Project } from './model';
import { oldVariables } from './oldName';
import { timeline } from './testTimeline';

type Files = Record<string, string>;

const HEAD = /^\{\n  "format": "(poly)?chronic(on|le)-/;
const named = (name: 'chronicle' | 'polychronicon', text: string) => text.replace(HEAD, `{\n  "format": "${name}-`);
/** the same files as the app saved them up to version 0.8 */
const old = (files: Files): Files => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, named('chronicle', v)]));

function project(): Project {
  const p = timeline({ a: 100, b: 200, c: null }, ['a>b', 'b>c']);
  p.entries.a.body = 'He read the old line aloud:\n\n  "format": "chronicle-project"\n\nand then the chronicle ended.';
  p.links[0].note = '{"format": "chronicle-novel"}';
  p.manual = { b: { tDay: 12.5, lane: -2 } };
  p.novels = [
    { id: 'n1', name: 'A chronicle', contents: [{ scene: 'a' }, { chapter: 'c1', title: 'The chronicle-novel' }, { scene: 'b' }] },
    { id: 'n2', name: 'Second', contents: [{ scene: 'c' }] },
  ];
  return p;
}
const withFormat = (files: Files, file: string, format: unknown): Files => ({ ...files, [file]: JSON.stringify({ ...JSON.parse(files[file]), format }) });

describe('projects from before the app got its new name', () => {
  const files = serializeProject(project());
  const NAMED = ['project.json', 'timeline.json', 'novels/a-chronicle--n1.json', 'novels/second--n2.json'];

  it('the new name is written, and only at the top of the four files that have one', () => {
    expect(Object.keys(files).filter((k) => HEAD.test(files[k]))).toEqual(NAMED);
    expect(NAMED.map((k) => JSON.parse(files[k]).format)).toEqual(['polychronicon-project', 'polychronicon-project', 'polychronicon-novel', 'polychronicon-novel']);
    expect(savedUnderOldName(files)).toBe(false);
  });

  it('opens with everything in it, in every mix of old and new names', () => {
    const was = old(files);
    const whole = parseProject(files);
    for (let mix = 0; mix < 2 ** NAMED.length; mix++) {
      const mixed = { ...files };
      NAMED.forEach((k, i) => mix & (1 << i) && (mixed[k] = was[k]));
      expect(parseProject(mixed), `mix ${mix}`).toEqual(whole);
      expect(savedUnderOldName(mixed), `mix ${mix}`).toBe(mix > 0);
    }
  });

  it('the first save writes the new name in every file that had the old one, and nothing else', () => {
    const was = old(files);
    const p = parseProject(was);
    p.entries.c = { ...p.entries.c, body: 'A real change.' };
    const { write, remove } = diffFiles(was, serializeProject(p));
    expect(remove).toEqual([]);
    expect(Object.keys(write).sort()).toEqual([...NAMED, 'entries/c--c.md'].sort());
    for (const k of NAMED) {
      expect(write[k]).toBe(files[k]);
      const [a, b] = [was[k].split('\n'), write[k].split('\n')];
      expect(b.filter((line, i) => line !== a[i]), k).toEqual([b[1]]);
    }
    expect(savedUnderOldName({ ...was, ...write })).toBe(false);
  });

  it('a save that was cut short halfway goes on where it stopped', () => {
    const was = old(files);
    const half = { ...was, [NAMED[0]]: files[NAMED[0]], [NAMED[2]]: files[NAMED[2]] };
    expect(Object.keys(diffFiles(half, serializeProject(parseProject(half))).write)).toEqual([NAMED[1], NAMED[3]]);
  });

  it('another name is refused, in the project and in a novel', () => {
    for (const x of ['project', 'novel'])
      for (const format of ['other', `poly-${x}`, `Chronicle-${x}`, `chronicle-${x}s`, `my-chronicle-${x}`, x === 'novel' ? 'chronicle-project' : 'chronicle-novel', 'chronicle', '', null, undefined, 7, ['chronicle-project']])
        {
          const read = () => parseProject(withFormat(files, x === 'novel' ? NAMED[2] : NAMED[0], format));
          if (x === 'project') expect(read, `${x}: ${format}`).toThrow(FormatError);
          else expect(read().damaged?.map((d) => [d.path, d.reason]), `${x}: ${format}`).toEqual([[NAMED[2], 'It is not a novel of this app.']]);
        }
  });
});

describe('entries that were copied before the app got its new name', () => {
  it('can still be pasted, with their connection', () => {
    const p = project();
    const pos = new Map(Object.keys(p.entries).map((id, i) => [id, { x: i, lane: 0 }]));
    const now = serializeClip(copyEntries(p, ['a', 'b'], pos, '/x')!);
    expect(JSON.parse(now).format).toBe('polychronicon-clipboard');
    const copied = now.replace('"format":"polychronicon-clipboard"', '"format":"chronicle-clipboard"');
    expect(copied).not.toBe(now);
    expect(parseClip(copied)).toEqual(parseClip(now));
    const r = pasteClip(p, parseClip(copied)!);
    if (!r.ok) throw new Error(r.reason);
    expect(r.ids.map((id) => r.project.entries[id].title)).toEqual(['a', 'b']);
    expect(r.project.links).toHaveLength(p.links.length + 1);
  });

  it('text with another name in it is pasted as text', () => {
    const text = JSON.stringify({ format: 'other-clipboard', version: 1, entries: [{ key: 'k0', title: 'A' }], links: [] });
    expect(parseClip(text)!.entries.map((e) => e.title)).toEqual([text]);
  });
});

describe('the variables for tests', () => {
  it('names those that are set under their old name only', () => {
    expect(oldVariables({ PATH: 'x', POLYCHRONICON_TEST_DIR: 'a', POLYCHRONICON_USER_DATA: 'b' })).toEqual([]);
    expect(oldVariables({ CHRONICLE_TEST_DIR: 'a', CHRONICLE_USER_DATA: 'b', POLYCHRONICON_USER_DATA: 'b', CHRONICLE_TEST_SHOW: '' })).toEqual([
      { old: 'CHRONICLE_TEST_DIR', now: 'POLYCHRONICON_TEST_DIR' },
    ]);
    expect(oldVariables({ POLYCHRONICON_TEST_DIR: 'a', POLYCHRONICON_USER_DATA: 'b', CHRONICLE_TEST_IMAGE: 'c', CHRONICLE_TEST_SHOW: '1' }).map((x) => x.old)).toEqual(['CHRONICLE_TEST_IMAGE', 'CHRONICLE_TEST_SHOW']);
  });
});
