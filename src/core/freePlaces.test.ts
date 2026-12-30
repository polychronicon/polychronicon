// Free placement. The rules: docs/designs/free-placement.md
import { describe, expect, it } from 'vitest';
import { applyCalendars } from './cal/projectOps';
import { copyEntries, pasteClip } from './clipboard';
import { entryPath, openProject, parseProject, serializeProject } from './format';
import { STEP_PX } from './layout';
import { newEntry, type Project, type Tag } from './model';
import * as ops from './ops';
import { arrangeByHand, arrangeFree, keepPlaces, layoutOf, placeFreely, shownLayout } from './places';
import { differencesBetween, restoreSome, textOf } from './restore';
import { sampleProject } from './sample';
import { saysTheSame } from './synced';
import { numbers, randomTimeline, timeline } from './testTimeline';
import { forHistory } from './versionFiles';

const ok = <T extends ops.OpResult>(r: T) => {
  if (!r.ok) throw new Error(r.reason);
  return r as Extract<T, { ok: true }>;
};
const year = (y: number | null): Tag[] => (y === null ? [] : [{ type: 'year', value: String(y) }]);
const change = (p: Project, fn: (p: Project) => ops.OpResult) => keepPlaces(p, ok(fn(p)).project);
const setYear = (p: Project, id: string, y: number | null) => change(p, (q) => ops.setTags(q, id, year(y)));
const freely = (p: Project, on = true) => keepPlaces(p, placeFreely(p, on));
const byHand = (p: Project) => arrangeByHand({ ...p, view: { ...p.view, autoLayout: true } });
/** drop a card at a free place */
const put = (p: Project, id: string, x: number, y: number) => keepPlaces(p, { ...p, free: { ...p.free, [id]: { x, y } } });
const spots = (p: Project) => Object.fromEntries([...shownLayout(p).pos].map(([id, q]) => [id, { x: q.x, y: q.y }]));
const rounded = (p: Project) => Object.fromEntries([...shownLayout(p).pos].map(([id, q]) => [id, { x: Math.round(q.x), y: Math.round(q.y) }]));
/** where a day is written on the line */
const written = (p: Project, id: string) => (p.view.lineAt ?? 0) + layoutOf(p).scale.dayToX(ops.dayOfFn(p)(id)!);
const line = () => byHand(timeline({ a: 100, b: null, c: 200, d: null }, ['a>b', 'b>c', 'c>d']));
const tl = (p: Project) => JSON.parse(serializeProject(p)['timeline.json']);
const settings = (p: Project) => JSON.parse(serializeProject(p)['project.json']);

describe('the places', () => {
  it('the first time every card starts where it stands, by hand and with auto-arrange on', () => {
    for (let seed = 0; seed < 100; seed++) {
      const p = byHand(randomTimeline(numbers(seed)));
      p.view = { ...p.view, axisAlign: (['top', 'middle', 'bottom'] as const)[seed % 3], autoLayout: seed % 2 === 0 };
      expect(spots(freely(p))).toEqual(rounded(p));
    }
  });

  it('a card can stand anywhere: over another, on the line, before the one that it follows; nothing is marked and no other card moves', () => {
    const p = freely(line());
    for (const at of [{ ...p.free!.a }, { x: 40, y: -30 }, { x: -900, y: 1234 }]) {
      for (const id of ['b', 'c']) {
        const q = put(p, id, at.x, at.y);
        expect(spots(q)).toEqual({ ...spots(p), [id]: at });
        for (const card of shownLayout(q).pos.values()) expect([card.pinned, card.wrong, card.dateX]).toEqual([false, undefined, undefined]);
      }
    }
  });

  it('the zoom and the scale move no card', () => {
    const p = put(freely(line()), 'c', 77, 88);
    for (const pxPerDay of [0.001, 1, 40]) for (const scaleMode of ['compact', 'true'] as const) expect(spots({ ...p, view: { ...p.view, pxPerDay, scaleMode } })).toEqual(spots(p));
  });

  it('switching to and fro changes neither set', () => {
    const p = line();
    const q = put(freely(p), 'b', -400, 900);
    const back = freely(q, false);
    expect(back.manual).toBe(p.manual);
    expect(shownLayout(back).pos).toEqual(shownLayout(p).pos);
    expect(freely(back).free).toBe(q.free);
    const moved = { ...back, manual: { ...back.manual, d: { tDay: 5, lane: 3 } } };
    expect(freely(keepPlaces(back, moved)).free).toBe(q.free);
  });

  it('a new card gets a place in both sets, whichever is on: at the same spot while the cards stand the same', () => {
    for (const on of [true, false]) {
      const p = freely(freely(line()), on);
      const r = ok(ops.addNext(p, 'd'));
      const q = keepPlaces(p, r.project);
      expect(q.manual[r.id!]).toBeDefined();
      expect(rounded(freely(q, false))[r.id!]).toEqual(q.free![r.id!]);
    }
  });

  it('one that is connected with a card that stands elsewhere here goes beside that, and covers no card', () => {
    let p = put(freely(line()), 'd', 5000, 2000);
    for (let i = 0; i < 4; i++) p = change(p, (q) => ops.addBranch(q, 'd'));
    const made = Object.entries(p.free!).filter(([id]) => id.length > 1);
    expect(made).toHaveLength(4);
    for (const [id, q] of made) {
      expect(q.x, id).toBeGreaterThan(5000);
      expect(q.x, id).toBeLessThanOrEqual(5000 + STEP_PX);
    }
    expect(new Set(made.map(([, q]) => q.y)).size).toBe(4);
  });

  it('hiding a card and showing it again leaves it at its free place; a deleted one leaves nothing', () => {
    const p = put(freely(line()), 'c', 7, 8);
    const hide = (q: Project, hidden: boolean) => keepPlaces(q, { ...q, entries: { ...q.entries, c: { ...q.entries.c, hidden } } });
    const gone = hide(p, true);
    expect(spots(gone).c).toBeUndefined();
    expect(spots(hide(gone, false))).toEqual(spots(p));
    expect(Object.keys(change(p, (q) => ops.deleteEntry(q, 'c')).free!)).toEqual(['a', 'b', 'd']);
  });

  it('“Re-arrange” puts the cards as auto-arrange has them, and leaves the other places alone', () => {
    const p = line();
    const q = arrangeFree({ ...put(freely(p), 'b', 9999, 9), view: { ...p.view, free: true, lineAt: 70 } });
    expect(spots(q)).toEqual(rounded({ ...p, view: { ...p.view, autoLayout: true } }));
    expect(q.manual).toBe(p.manual);
    expect(q.view.lineAt).toBeUndefined();
  });

  it('typing gives the same object', () => {
    const p = freely(line());
    const typed = { ...p, entries: { ...p.entries, a: { ...p.entries.a, body: 'x' } } };
    expect(keepPlaces(p, typed)).toBe(typed);
  });
});

describe('dates that change', () => {
  it('no card moves, and the years that stay are written where they were', () => {
    const p = put(freely(line()), 'c', 30, 40);
    for (const [id, y] of [['a', 50], ['a', null], ['d', 250], ['d', 900], ['b', 150]] as const) {
      const q = setYear(p, id, y);
      expect(spots(q), `${id} ${y}`).toEqual(spots(p));
      const stays = id === 'a' ? 'c' : 'a';
      expect(written(q, stays), `${id} ${y}`).toBeCloseTo(written(p, stays), 5);
    }
  });

  it('the first date of a project is written at its card', () => {
    const p = put(freely(byHand(timeline({ a: null, b: null }, ['a>b']))), 'b', 640, 10);
    const q = setYear(p, 'b', 1300);
    expect(spots(q)).toEqual(spots(p));
    expect(written(q, 'b')).toBe(640);
  });

  it('another main calendar moves neither the cards nor the line', () => {
    const p = put(freely(line()), 'c', 30, 40);
    const [main] = p.calendars;
    const other = { ...structuredClone(main), id: 'other', name: 'Other' };
    const matches = [{ id: 'm', a: main.id, b: 'other', kind: 'dates' as const, aDate: { year: 5000, item: 0, day: 1 }, bDate: { year: 1, item: 0, day: 1 } }];
    const two = keepPlaces(p, applyCalendars(p, [main, other], matches).project);
    const q = keepPlaces(two, applyCalendars(two, [other, main], matches).project);
    expect(q.calendars[0].id).toBe('other');
    expect(ops.dayOfFn(q)('a')).not.toBe(ops.dayOfFn(p)('a'));
    expect(spots(q)).toEqual(spots(p));
    expect(written(q, 'a')).toBeCloseTo(written(p, 'a'), 3);
  });
});

describe('copies', () => {
  const copy = (p: Project, ids: string[]) => copyEntries(p, ids, new Map([...shownLayout(p).pos].map(([id, q]) => [id, { x: q.x, lane: q.lane, ...(p.view.free ? { y: q.y } : {}) }])), 'root')!;

  it('keep their distance from each other, in free placement and by hand', () => {
    const p = put(put(freely(line()), 'a', 100, 100), 'c', 333, 777);
    const r = ok(pasteClip(p, copy(p, ['a', 'c']), { at: { x: 1000, y: 50, lane: 0 } }));
    const q = keepPlaces(p, r.project);
    expect(r.ids.map((id) => q.free![id])).toEqual([{ x: 1000, y: 50 }, { x: 1233, y: 727 }]);
    for (const id of r.ids) expect(q.manual[id]).toBeDefined();
  });

  it('a project without free placement gets no free places from one that has it', () => {
    const p = line();
    const r = ok(pasteClip(p, copy(freely(p), ['a', 'c']), { at: { x: 1000, lane: 0 } }));
    expect('free' in keepPlaces(p, r.project)).toBe(false);
  });
});

describe('the files', () => {
  it('a project that never used free placement has nothing of it', () => {
    const p = change(setYear(line(), 'b', 120), (q) => ops.addNext(q, 'd'));
    expect(tl(p)).not.toHaveProperty('free');
    for (const k of ['free', 'hideLine', 'lineAt']) expect(settings(p).view).not.toHaveProperty(k);
  });

  it('everything is there again after opening, also the places while free placement is off', () => {
    for (const on of [true, false]) {
      const q = put(freely(line()), 'b', -12, 34);
      const p = freely({ ...q, view: { ...q.view, hideLine: true, lineAt: 55.5 } }, on);
      const again = parseProject(serializeProject(p));
      expect(again.free).toEqual(p.free);
      expect(again.view).toMatchObject({ hideLine: true, lineAt: 55.5 });
      expect(again.view.free).toBe(on || undefined);
      expect(serializeProject(again)).toEqual(serializeProject(p));
      expect(settings(p).version).toBe(3);
    }
  });

  it('places that are no places are left out', () => {
    const files = serializeProject(freely(line()));
    const broken = JSON.parse(files['timeline.json']);
    broken.free = { ...broken.free, a: { x: 'far', y: 1 }, b: null, c: { x: 1 } };
    const p = parseProject({ ...files, 'timeline.json': JSON.stringify(broken) });
    expect(Object.keys(p.free!)).toEqual(['d']);
    expect(shownLayout(p).pos.size).toBe(4);
    expect(() => parseProject({ ...files, 'timeline.json': JSON.stringify({ ...broken, free: [] }) })).not.toThrow();
  });

  it('the free place of an entry whose file is missing is put aside, and is there again when the file is', () => {
    const p = put(freely(line()), 'b', -12, 34);
    const files = serializeProject(p);
    const { [entryPath(p.entries.b)]: file, ...less } = files;
    const q = parseProject(less);
    expect(Object.keys(q.free!)).toEqual(['a', 'c', 'd']);
    const saved = serializeProject(put(q, 'a', 1, 2));
    expect(JSON.parse(saved['timeline.json']).free).toEqual({ ...p.free, a: { x: 1, y: 2 } });
    expect(parseProject({ ...saved, [entryPath(p.entries.b)]: file }).free!.b).toEqual({ x: -12, y: 34 });
  });

  it('where the line is, is no change of the project; that free placement is on, or the line hidden, is one', () => {
    const p = freely(line());
    const text = (q: Project) => serializeProject(q)['project.json'];
    const same = (more: Partial<Project['view']>) => saysTheSame('project.json', text(p), text({ ...p, view: { ...p.view, ...more } }));
    expect(same({ lineAt: 300, pxPerDay: 9 })).toBe(true);
    expect(same({ hideLine: true })).toBe(false);
    expect(saysTheSame('project.json', text(p), text(freely(p, false)))).toBe(false);
    expect(forHistory(serializeProject({ ...p, view: { ...p.view, lineAt: 300 } }))).toEqual(forHistory(serializeProject(p)));
  });
});

describe('timeline.json is not there yet', () => {
  const late = () => {
    const files = serializeProject(freely(sampleProject()));
    delete files['timeline.json'];
    return openProject(files);
  };

  it('nothing is written in its place, also not by free placement', () => {
    for (const on of [true, false]) {
      const { project, known } = late();
      const another = newEntry('Another');
      let p = freely(freely(project, !on), on);
      p = keepPlaces(p, { ...p, entries: { ...p.entries, [another.id]: another } });
      p = setYear(p, another.id, 3000);
      expect(serializeProject(p)['timeline.json']).toBe(known['timeline.json']);
    }
  });

  it('it can also arrive without free places: the first card that is dropped moves no other', () => {
    const files = serializeProject(freely(line()));
    const p = parseProject({ ...files, 'timeline.json': serializeProject(line())['timeline.json'] });
    expect(p.free).toBeUndefined();
    expect(spots(put(p, 'b', 3000, 2000))).toEqual({ ...rounded(p), b: { x: 3000, y: 2000 } });
  });

  it('the first card that the writer drops gives all of them a place, where they stand', () => {
    const { project } = late();
    for (const id of Object.keys(project.entries)) {
      const p = put(project, id, 5, 6);
      expect(spots(p)).toEqual({ ...rounded(project), [id]: { x: 5, y: 6 } });
      expect(Object.keys(p.manual).sort()).toEqual(Object.keys(p.entries).sort());
    }
  });
});

describe('an earlier version', () => {
  const kept = (p: Project) => parseProject(forHistory(serializeProject(p)));
  const all = { entries: [], novels: [], timeline: true };

  it('brings back the free places, and whether free placement was on', () => {
    const then = put(freely(line()), 'b', 1, 2);
    const now = freely(put(then, 'b', 500, 600), false);
    expect(differencesBetween(kept(then), now).map((d) => d.kind)).toEqual(['timeline']);
    const p = keepPlaces(now, restoreSome(now, kept(then), all).project);
    expect(p.free).toEqual(then.free);
    expect(p.view.free).toBe(true);
    expect(differencesBetween(kept(then), p)).toEqual([]);
    expect(differencesBetween(kept(then), freely(then, false)).map((d) => d.kind)).toEqual(['timeline']);
  });

  it('one from before free placement turns that off, and is then as it was', () => {
    const then = line();
    const now = put(freely(then), 'b', 500, 600);
    const p = keepPlaces(now, restoreSome(now, kept(then), all).project);
    expect(p.view.free).toBeUndefined();
    expect(differencesBetween(kept(then), p)).toEqual([]);
  });

  it('a card that was deleted comes back to its free place, and one that is new keeps its own', () => {
    const then = put(freely(line()), 'b', 1, 2);
    const r = ok(ops.addNext(then, 'd'));
    const later = put(keepPlaces(then, r.project), r.id!, 70, 80);
    const now = change(later, (p) => ops.deleteEntry(p, 'b'));
    const back = keepPlaces(now, restoreSome(now, kept(then), { entries: ['b'], novels: [] }).project);
    expect(back.free!.b).toEqual({ x: 1, y: 2 });
    expect(back.free![r.id!]).toEqual({ x: 70, y: 80 });
    const whole = restoreSome(now, kept(then), { ...all, entries: ['b'] }).project;
    expect(whole.free).toEqual({ ...then.free, [r.id!]: { x: 70, y: 80 } });
  });

  it('the two texts say which places are different; without free placement they say nothing of it', () => {
    const then = freely(line());
    const now = put(then, 'b', 1, 2);
    const [d] = differencesBetween(then, now);
    expect(textOf(d, now, then)).toMatch(/Free placement: yes[\s\S]*Free place: b, somewhere else/);
    expect(textOf(d, now, then)).not.toMatch(/Free place: a/);
    expect(textOf(d, line(), line())).not.toMatch(/[Ff]ree/);
  });
});
