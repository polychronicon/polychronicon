// The rules: docs/designs/free-placement.md
import { describe, expect, it } from 'vitest';
import { copyEntries, pasteClip } from './clipboard';
import { openProject, parseProject, savedByOlderVersion, serializeProject } from './format';
import { CARD_W, type LayoutResult, MIN_ORDER_GAP, placeAt, STEP_PX, zoomToFit } from './layout';
import { newEntry, newProject, type Project, type Tag } from './model';
import * as ops from './ops';
import { arrangeByHand, arrangeFree, backToPlace, keepPlaces, layoutOf } from './places';
import { sampleProject } from './sample';
import { numbers, randomTimeline, timeline } from './testTimeline';
import { timelineView } from './visibility';

const ok = <T extends ops.OpResult>(r: T) => {
  if (!r.ok) throw new Error(r.reason);
  return r as Extract<T, { ok: true }>;
};
const year = (y: number | null): Tag[] => (y === null ? [] : [{ type: 'year', value: String(y) }]);
const rows = (r: LayoutResult) => Object.fromEntries([...r.pos].map(([id, q]) => [id, [Math.round(q.x * 10) / 10, q.lane]]));
const xs = (p: Project, opts = {}) => Object.fromEntries([...layoutOf(p, opts).pos].map(([id, q]) => [id, q.x]));
const wrong = (p: Project) => Object.fromEntries([...layoutOf(p).pos].flatMap(([id, q]) => (q.wrong ? [[id, q.wrong]] : [])));
/** arranged once, with every place saved */
const arranged = (p: Project) => arrangeByHand({ ...p, view: { ...p.view, autoLayout: true } });
/** in the view with room for the lines */
const roomy = (p: Project): Project => ({ ...p, view: { ...p.view, scaleMode: 'room' } });
const change = (p: Project, fn: (p: Project) => ops.OpResult) => keepPlaces(p, ok(fn(p)).project);
const setYear = (p: Project, id: string, y: number | null) => change(p, (q) => ops.setTags(q, id, year(y)));
const zoomed = (p: Project, pxPerDay: number, scaleMode = p.view.scaleMode): Project => ({ ...p, view: { ...p.view, pxPerDay, scaleMode } });
/** put a card at a canvas x, as dropping it does */
const drop = (p: Project, id: string, x: number, more = {}): Project => {
  const { scale, pos } = layoutOf(p);
  return { ...p, manual: { ...p.manual, [id]: { ...placeAt(scale, x), lane: pos.get(id)!.lane, ...(pos.get(id)!.dated ? { offDate: true } : {}), ...more } } };
};

/** The files of a project as 1.0.1 wrote them. */
const oldFiles = (p: Project, autoLayout: boolean) => {
  const files = serializeProject(p);
  const settings = JSON.parse(files['project.json']);
  delete settings.view.arrange;
  files['project.json'] = JSON.stringify({ ...settings, version: 2, view: { ...settings.view, autoLayout } }, null, 2) + '\n';
  files['timeline.json'] = JSON.stringify({ ...JSON.parse(files['timeline.json']), version: 2 }, null, 2) + '\n';
  return files;
};

describe('projects from 1.0.1', () => {
  it('auto-arrange is off, and every card stays where it stood, also after saving and opening again', () => {
    let cards = 0;
    for (let seed = 0; seed < 400; seed++) {
      const rnd = numbers(seed);
      const p = randomTimeline(rnd, true);
      const auto = !!rnd(3);
      p.view = { ...p.view, scaleMode: rnd(2) ? 'compact' : 'true', axisAlign: (['top', 'middle', 'bottom'] as const)[rnd(3)], pxPerDay: [0.01, 0.5, 3][rnd(3)] };
      // places that are out of date, as 1.0.1 has them for cards with a date too
      for (const id of Object.keys(p.entries)) if (rnd(2)) p.manual[id] = { tDay: rnd(9000) - 1000, lane: rnd(5) - 2, ...(rnd(3) ? {} : { pinned: true }) };
      const dayOf = ops.dayOfFn(p);
      const days = timelineView(p).visible.flatMap((id) => dayOf(id) ?? []);
      const pxPerDay = (p.view.scaleMode === 'true' && zoomToFit(days, 1000)) || p.view.pxPerDay;
      const was = layoutOf(p, { autoLayout: auto, asBefore: true, pxPerDay });
      const opened = parseProject(oldFiles(p, auto));
      for (const q of [opened, parseProject(serializeProject(opened))]) {
        expect(q.view.autoLayout).toBe(false);
        const now = layoutOf(q, { pxPerDay, wide: true }); // on the line as 1.0.1 had it
        expect(now.pos.size).toBe(was.pos.size);
        // 1.0.1 pushed a card with a date off it, to the right of one without a date: that one goes to its date
        const pushed = [...was.pos].filter(([id, w]) => w.dated && Math.abs(w.x - now.pos.get(id)!.x) > 0.5);
        for (const [id, w] of pushed) expect(w.x).toBeGreaterThan(now.pos.get(id)!.dateX!);
        for (const [id, w] of was.pos) {
          const n = now.pos.get(id)!;
          if (!w.dated) expect(n.x, `${seed} ${id}`).toBeCloseTo(w.x, 3);
          if (!pushed.length) expect(n.lane, `${seed} ${id}`).toBe(w.lane);
          expect(n.wrong?.kind, `${seed} ${id}`).not.toBe('date');
          cards++;
        }
        for (const [id, m] of Object.entries(p.manual)) if (p.manual[id].pinned) expect(q.manual[id].pinned, id).toBe(m.pinned);
      }
    }
    expect(cards).toBeGreaterThan(3000);
  });

  it('a project in which auto-arrange placed every card has no signs, at any zoom', () => {
    for (let seed = 0; seed < 300; seed++) {
      const rnd = numbers(seed);
      const p = randomTimeline(rnd, true);
      p.view = { ...p.view, scaleMode: rnd(2) ? 'compact' : 'true', pxPerDay: [0.001, 0.5, 3][rnd(3)] };
      const q = parseProject(oldFiles(p, true));
      for (const mode of ['compact', 'true'] as const) for (const px of [0.0001, 0.1, 20]) expect(wrong(zoomed(q, px, mode)), `${seed} ${mode} ${px}`).toEqual({});
    }
  });

  it('nothing is written by opening', () => {
    const files = oldFiles(sampleProject(), true);
    const { known, project } = openProject(files);
    expect(known).toEqual(files);
    expect(savedByOlderVersion(known)).toBe(true);
    expect(project.view.autoLayout).toBe(false);
  });

  it('a place from before auto-arrange was turned on again does not come back', () => {
    const p = timeline({ A: 1000, b: null, C: 1010 }, ['A>b', 'b>C']);
    p.manual = { b: { tDay: 0, lane: 4 }, A: { tDay: 99, lane: 3 } };
    const q = parseProject(oldFiles(p, true));
    expect(rows(layoutOf(q))).toEqual(rows(layoutOf({ ...p, manual: {} }, { autoLayout: true })));
    expect(layoutOf(parseProject(oldFiles(p, false))).pos.get('b')!.lane).toBe(4);
  });

  it('a hidden card has no place that was not in sight, and keeps one that was', () => {
    const p = timeline({ A: 1000, b: null, loose: null }, ['A>b']);
    for (const id of ['b', 'loose']) p.entries[id].hidden = true;
    p.manual = { b: { tDay: 5, lane: 4 }, loose: { tDay: 7, lane: 2 } };
    expect(Object.keys(parseProject(oldFiles(p, true)).manual).sort()).toEqual(['A', 'loose']);
    expect(parseProject(oldFiles(p, false)).manual).toMatchObject(p.manual);
  });

  it('that the writer turned auto-arrange on is remembered from now on', () => {
    const p = parseProject(oldFiles(sampleProject(), true));
    expect(serializeProject(p)['project.json']).not.toMatch(/autoLayout|arrange/);
    const on = { ...p, view: { ...p.view, autoLayout: true } };
    const again = parseProject(serializeProject(on));
    expect(again.view.autoLayout).toBe(true);
    expect(again.manual).toEqual(p.manual);
  });
});

describe('new cards', () => {
  it('a new project and the sample have auto-arrange off, and the cards of the sample stand as auto-arrange has them', () => {
    expect(newProject('T').view.autoLayout).toBe(false);
    const p = sampleProject();
    expect(p.view.autoLayout).toBe(false);
    expect(Object.keys(p.manual)).toHaveLength(9);
    expect(rows(layoutOf(p))).toEqual(rows(layoutOf({ ...p, manual: {} }, { autoLayout: true })));
  });

  it('each gets a place at once, and moves no other', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rnd = numbers(seed);
      let p = arranged(randomTimeline(rnd));
      for (const id of Object.keys(p.entries)) if (!rnd(3) && layoutOf(p).pos.has(id)) p = drop(p, id, rnd(3000) - 1000);
      for (let i = 0; i < 4; i++) {
        const ids = timelineView(p).visible;
        if (!ids.length) break;
        const before = layoutOf(p);
        const r = ok((['addNext', 'addBranch'] as const).map((f) => ops[f](p, ids[rnd(ids.length)]))[rnd(2)]);
        const next = keepPlaces(p, r.project);
        const now = layoutOf(next);
        expect(next.manual[r.id!]).toBeDefined();
        // a card between two dates that are close can move the later one, to make room
        if ([...before.pos].every(([id, q]) => q.dateX === now.pos.get(id)!.dateX))
          for (const [id, q] of before.pos) {
            const n = now.pos.get(id)!;
            // one that the new card is put before goes back from beside another to its place, and has the sign
            expect([n.x, n.lane], `${seed} ${id}`).toEqual([n.wrong && !q.wrong ? n.own : q.x, q.lane]);
          }
        p = next;
      }
    }
  });

  it('one after a card that was dragged stands beside it', () => {
    let p = arranged(timeline({ A: 1000, b: null }, ['A>b']));
    p = drop(p, 'b', 2000);
    const r = ok(ops.addNext(p, 'b'));
    expect(xs(keepPlaces(p, r.project))[r.id!]).toBe(2000 + STEP_PX);
  });

  it('with auto-arrange on, no places are made', () => {
    const p = timeline({ A: 1000 });
    p.view = { ...p.view, autoLayout: true };
    expect(change(p, (q) => ops.addNext(q, 'A')).manual).toEqual({});
  });

  it('typing does nothing, and gives the same object', () => {
    const p = arranged(timeline({ A: 1000, b: null }));
    const now = ok(ops.updateEntry(p, 'b', { body: 'x' })).project;
    expect(keepPlaces(p, now)).toBe(now);
  });
});

describe('zooming', () => {
  const p = arranged(timeline({ A: 1000, b: null, C: 1010, d: null, e: null }, ['A>b', 'b>C', 'C>d', 'd>e']));

  it('cards beyond the dates keep their distance and their row', () => {
    const q = drop(p, 'b', -500);
    for (const mode of ['compact', 'true'] as const)
      for (const px of [0.001, 0.05, 5]) {
        const { pos, scale } = layoutOf(zoomed(q, px, mode));
        const at = (id: string) => pos.get(id)!.x;
        expect(at('d') - scale.dayToX(scale.lastDay!)).toBeCloseTo(STEP_PX);
        expect(at('e') - at('d')).toBeCloseTo(STEP_PX);
        expect(wrong(zoomed(q, px, mode))).toEqual({ b: { kind: 'before', other: 'A' } });
        expect(at('A') - at('b')).toBeCloseTo(500);
        expect([pos.get('d')!.lane, pos.get('e')!.lane]).toEqual([0, 0]);
      }
  });

  it('between two dates a place is a moment', () => {
    for (const mode of ['compact', 'true'] as const)
      for (const px of [0.05, 5]) {
        const { pos, scale } = layoutOf(zoomed(p, px, mode));
        expect(scale.xToDay(pos.get('b')!.x)).toBeCloseTo(p.manual.b.tDay);
      }
  });
});

describe('dates that change', () => {
  it('with the first date, the cards of a project keep their places among each other', () => {
    for (const id of ['a', 'b', 'c']) {
      let p = arranged(timeline({ a: null, b: null, c: null }, ['a>b', 'b>c']));
      p = drop(drop(drop(p, 'a', 1000), 'b', 1300), 'c', 1900);
      const q = parseProject(serializeProject(setYear(p, id, 1200)));
      const at = xs(q);
      expect([at.b - at.a, at.c - at.b].map(Math.round)).toEqual([300, 600]);
      expect(at[id]).toBe(0);
      expect(wrong(q)).toEqual({});
      // and back
      const back = xs(setYear(q, id, null));
      expect([back.b - back.a, back.c - back.b]).toEqual([300, 600]);
    }
  });

  it('what follows the last date goes along when that moves, with the distance that the writer gave it', () => {
    let p = arranged(timeline({ A: 1000, B: 1010, c: null }, ['A>B', 'B>c']));
    p = drop(p, 'c', xs(p).B + 700);
    for (const y of [1200, 1005]) {
      const q = setYear(p, 'B', y);
      expect(xs(q).c - xs(q).B).toBeCloseTo(700);
    }
    let q = arranged(timeline({ a: null, B: 1000, C: 1010 }, ['a>B', 'B>C']));
    q = drop(q, 'a', -650);
    expect(xs(setYear(q, 'B', 900)).a).toBe(-650);
  });

  it('a card that would stand on the wrong side by it goes to the right one; a card that the writer put there stays', () => {
    const p = arranged(timeline({ A: 1000, b: null, C: 1010, x: null, D: 1030 }, ['A>b', 'b>C', 'x>D']));
    const { b, A } = xs(p);
    expect(b).toBeGreaterThan(A);
    const q = setYear(p, 'A', 1009);
    expect(wrong(q)).toEqual({});
    expect(xs(q).b).toBeGreaterThan(xs(q).A);
    const left = drop(p, 'b', -300);
    expect(wrong(left)).toEqual({ b: { kind: 'before', other: 'A' } });
    expect(wrong(setYear(left, 'A', 1009))).toEqual({ b: { kind: 'before', other: 'A' } });
  });

  it('a card stays where it is when its date is taken away, also when that was the first or the last one', () => {
    for (const id of ['A', 'C']) {
      const p = arranged(timeline({ A: 1000, B: 1010, C: 1020, d: null }));
      const q = setYear(p, id, null);
      const [was, now] = [xs(p), xs(q)];
      expect(now[id] - now.B, id).toBeCloseTo(was[id] - was.B);
    }
    const p = zoomed(arranged(timeline({ A: 1000, B: 1010, C: 1020 })), 1, 'true');
    expect(xs(setYear(p, 'B', null)).B).toBeCloseTo(xs(p).B);
  });

  it('a card beyond the last date stays where it is when that date goes, or a later one comes', () => {
    const p = arranged(timeline({ A: 1000, B: 1010, c: null }, ['A>B', 'B>c']));
    const was = xs(p);
    expect(xs(change(p, (q) => ops.deleteEntry(q, 'B'))).c).toBe(was.c);
    const hidden = keepPlaces(p, { ...p, entries: { ...p.entries, B: { ...p.entries.B, hidden: true } } });
    expect(xs(hidden).c).toBe(was.c);
    expect(xs(keepPlaces(hidden, { ...hidden, entries: p.entries })).c).toBe(was.c);
    const q = arranged(timeline({ A: 1000, c: null, D: null }, ['A>c']));
    expect(xs(setYear(q, 'D', 1500)).c).toBeCloseTo(xs(q).c);
  });

  it('any changes in any order: every card has a place that can be drawn, and a card with a date stands at it unless it was dragged', () => {
    for (let seed = 0; seed < 150; seed++) {
      const rnd = numbers(seed);
      let p = arranged(randomTimeline(rnd));
      const off = new Set<string>();
      for (let i = 0; i < 15; i++) {
        const ids = Object.keys(p.entries);
        const id = ids[rnd(ids.length)];
        const was = p;
        const what = rnd(5);
        if (what === 0) {
          const r = ops.setTags(p, id, year(rnd(4) ? 1 + rnd(30) : null));
          if (r.ok) p = r.project;
          if (r.ok && !p.entries[id].tags.length) off.delete(id);
        } else if (what === 1) p = ok(ops.deleteEntry(p, id)).project;
        else if (what === 2) p = ok(ops.addNext(p, id)).project;
        else if (what === 3) p = { ...p, entries: { ...p.entries, [id]: { ...p.entries[id], hidden: !p.entries[id].hidden } } };
        else if (layoutOf(p).pos.has(id)) {
          p = drop(p, id, rnd(4000) - 1500);
          if (p.manual[id].offDate) off.add(id);
        }
        p = keepPlaces(was, p);
        if (!Object.keys(p.entries).length) break;
        for (const [k, q] of layoutOf(p).pos) {
          expect(p.manual[k], `${seed} ${k}`).toBeDefined();
          expect(Number.isFinite(q.x) && Math.abs(q.x) < 60_000, `${seed} ${k} ${q.x}`).toBe(true);
          if (q.dated && !off.has(k)) expect(q.x, `${seed} ${k}`).toBe(q.dateX);
        }
        const again = layoutOf(parseProject(serializeProject(p))).pos;
        for (const [k, q] of layoutOf(p).pos) expect(again.get(k)!.x).toBe(q.x);
      }
    }
  });
});

describe('a card that is off its date', () => {
  const p = arranged(timeline({ A: 1000, B: 1010, C: 1020 }, ['A>B', 'B>C']));
  const off = drop(p, 'A', xs(p).C + 400);

  it('stays there, says so, and moves nothing', () => {
    expect(wrong(off)).toEqual({ A: { kind: 'date' } });
    const [was, now] = [xs(p), xs(off)];
    expect(now.A).toBeCloseTo(was.C + 400);
    expect({ ...now, A: 0 }).toEqual(was);
    expect(wrong(parseProject(serializeProject(off)))).toEqual({ A: { kind: 'date' } });
  });

  it('a place beside the date means nothing without that', () => {
    expect(wrong({ ...p, manual: { ...p.manual, B: { tDay: 5, lane: 0 } } })).toEqual({});
  });

  it('stays when it gets another date, until it is brought back', () => {
    const q = setYear(off, 'A', 990);
    expect(xs(q).A - xs(q).C).toBeCloseTo(400);
    expect(wrong(q)).toEqual({ A: { kind: 'date' } });
    const back = backToPlace(q, ['A', 'B']);
    expect(wrong(back)).toEqual({});
    expect(xs(back).A).toBe(0);
    expect(back.manual.B).toEqual(q.manual.B);
  });

  it('stays when its date is taken away, and is no mistake then', () => {
    const q = setYear(off, 'A', null);
    expect(wrong(q)).toEqual({ A: { kind: 'after', other: 'B' } });
    expect(q.manual.A.offDate).toBeUndefined();
    expect(xs(q).A - xs(q).C).toBeCloseTo(400);
  });

  it('goes to its date while auto-arrange is on, and back when it is off again; one with a pin stays', () => {
    const on = { ...off, view: { ...off.view, autoLayout: true } };
    expect(xs(on).A).toBe(0);
    expect(wrong(on)).toEqual({});
    expect(rows(layoutOf(arrangeByHand(on)))).toEqual(rows(layoutOf(off)));
    const pinned = drop(on, 'A', 900, { pinned: true });
    expect(xs(pinned).A).toBeCloseTo(900);
    expect(wrong(pinned)).toEqual({ A: { kind: 'date' } });
  });

  it('a copy is off its date as well', () => {
    const clip = copyEntries(off, ['A'], new Map([...layoutOf(off).pos]), '')!;
    const { scale } = layoutOf(off);
    const r = pasteClip(off, clip, { at: { x: 900, lane: 2 }, placeAt: (x) => placeAt(scale, x) });
    if (!r.ok) throw new Error(r.reason);
    expect(layoutOf(keepPlaces(off, r.project)).pos.get(r.ids[0])).toMatchObject({ x: expect.closeTo(900), wrong: { kind: 'date' } });
  });
});

describe('a card without a date on the wrong side', () => {
  const p = arranged(timeline({ A: 1000, b: null, C: 1010 }, ['A>b', 'b>C']));

  it('stays, says so, and pushes nothing', () => {
    const far = drop(p, 'b', 3000);
    expect(xs(far)).toEqual({ ...xs(p), b: expect.closeTo(3000) });
    expect(wrong(far)).toEqual({ b: { kind: 'after', other: 'C' } });
    const back = backToPlace(far, ['b']);
    expect(xs(back)).toEqual(xs(p));
    expect(wrong(back)).toEqual({});
    expect(wrong(backToPlace(drop(p, 'b', -900), ['b']))).toEqual({});
  });
});

describe('a new connection moves no card that has a place', () => {
  /** places as auto-arrange had them, in the true scale, then one more connection */
  const joined = (years: Record<string, number | null>, links: string[], a: string, b: string) => {
    const p = arranged(zoomed(timeline(years, links), 0.5, 'true'));
    return { before: layoutOf(p), after: layoutOf(change(p, (q) => ops.connect(q, a, b))) };
  };
  const at = (r: LayoutResult, id: string) => [r.pos.get(id)!.x, r.pos.get(id)!.lane];

  it('no room is made for a card that was put elsewhere', () => {
    // c2 is before c3 by it, so it does not stand between c3 and c0, which have one date
    const { before, after } = joined({ c0: 1192, c1: null, c2: null, c3: 1192 }, ['c2>c0', 'c0>c1'], 'c3', 'c2');
    expect(after.pos.get('c2')!.wrong).toEqual({ kind: 'before', other: 'c3' });
    expect(after.pos.get('c0')!.x).toBe(MIN_ORDER_GAP);
    expect(at(after, 'c1')).toEqual(at(before, 'c1'));
    // c0 stands after c1 by the new connection
    const late = joined({ c0: null, c1: 1205, c2: null, c3: null, c4: 1205 }, ['c1>c3', 'c4>c0', 'c2>c4', 'c2>c0'], 'c0', 'c1');
    expect(late.after.pos.get('c0')!.wrong).toEqual({ kind: 'after', other: 'c1' });
    expect(late.after.pos.get('c1')!.x).toBe(MIN_ORDER_GAP);
    expect(at(late.after, 'c3')).toEqual(at(late.before, 'c3'));
  });

  it('a card between two dates that clash stays where it was put, not beside a card that made room', () => {
    const { before, after } = joined({ c0: null, c1: 1223, c2: null, c3: 1223, c4: 1207 }, ['c3>c4', 'c2>c4', 'c0>c1', 'c1>c3'], 'c3', 'c2');
    expect(at(after, 'c2')).toEqual(at(before, 'c2'));
  });

  it('also with auto-arrange on, for a card with a pin between two dates that clash', () => {
    const p = arranged(zoomed(timeline({ c0: null, c1: 1223, c2: null, c3: 1223, c4: 1207 }, ['c3>c4', 'c2>c4', 'c0>c1', 'c1>c3']), 0.5, 'true'));
    const on = { ...p, view: { ...p.view, autoLayout: true }, manual: { ...p.manual, c2: { ...p.manual.c2, pinned: true } } };
    expect(at(layoutOf(change(on, (q) => ops.connect(q, 'c3', 'c2'))), 'c2')).toEqual(at(layoutOf(on), 'c2'));
  });

  it('a card without a place yet gets the one where it stood', () => {
    const p = arranged(timeline({ a: 1000, b: null }));
    delete p.manual.b; // as when its file came before timeline.json
    const after = layoutOf(change(p, (q) => ops.connect(q, 'a', 'b')));
    expect(at(after, 'b')).toEqual(at(layoutOf(p), 'b'));
  });
});

describe('a small step that covers a card placed by hand', () => {
  /** b has the date of a, and steps beside it; c stands clear of that date's place, in the row of b */
  const covering = (x: number) => {
    const p = arranged(zoomed(timeline({ a: 1000, b: 1000, c: null }), 0.5, 'true'));
    p.manual.b = { ...p.manual.b, lane: 1 };
    p.manual.c = { tDay: p.manual.a.tDay, dx: x, lane: 1 };
    return change(p, (q) => ops.connect(q, 'a', 'b'));
  };

  it('changes no row, and lies under it', () => {
    const { pos } = layoutOf(covering(CARD_W + 20));
    expect([pos.get('b')!.lane, pos.get('c')!.lane]).toEqual([1, 1]);
    expect([pos.get('b')!.stepped, pos.get('c')!.stepped]).toEqual([true, undefined]);
  });

  it('but cards that would cover each other at their places keep two rows', () => {
    const { pos } = layoutOf(covering(CARD_W));
    expect(pos.get('b')!.lane).not.toBe(pos.get('c')!.lane);
  });
});

describe('pinned cards with auto-arrange on', () => {
  const on = (p: Project, pins: string[]): Project => ({ ...p, view: { ...p.view, autoLayout: true }, manual: Object.fromEntries(pins.map((id) => [id, { ...p.manual[id], pinned: true }])) });

  it('keep their row when one takes its small step over the other', () => {
    const p = arranged(zoomed(timeline({ a: 1000, b: 1000, c: null }), 0.5, 'true'));
    p.manual.b = { ...p.manual.b, lane: 1 };
    p.manual.c = { tDay: p.manual.a.tDay, dx: CARD_W + 20, lane: 1 };
    const { pos } = layoutOf(change(on(p, ['b', 'c']), (q) => ops.connect(q, 'a', 'b')));
    expect([pos.get('b')!.lane, pos.get('c')!.lane]).toEqual([1, 1]);
    expect([pos.get('b')!.stepped, pos.get('c')!.stepped]).toEqual([true, undefined]);
  });

  it('choose their row before a card without a pin, which makes way', () => {
    const p = arranged(zoomed(timeline({ a: null, b: null }), 0.5, 'true'));
    p.manual = { a: { tDay: 0, dx: 0, lane: 1 }, b: { tDay: 0, dx: 100, lane: 1 } }; // two cards without connections that were put somewhere
    const q = on(p, ['b']);
    q.manual.a = p.manual.a;
    const { pos } = layoutOf(q);
    expect(pos.get('b')!.lane).toBe(1);
    expect(pos.get('a')!.lane).not.toBe(1);
  });
});

describe('the room on the line', () => {
  /** b and c have no dates; b stands beyond the last date, so the line has room for one card between the dates */
  const project = () => arranged(roomy(timeline({ a: 1000, b: null, c: 1002, d: 1003 }, ['a>c', 'c>d'])));
  const years = (p: Project) => layoutOf(p).scale.segments.map((s) => Math.round(s.x1 - s.x0));
  const places = (p: Project, but: string) => Object.entries(rows(layoutOf(p))).filter(([id]) => id !== but);

  it('stays when a connection is made, or removed again', () => {
    const p = drop(project(), 'b', 3000);
    const joined = change(change(p, (q) => ops.connect(q, 'a', 'b')), (q) => ops.connect(q, 'b', 'c'));
    expect(years(joined)).toEqual(years(p));
    expect(places(joined, 'b')).toEqual(places(p, 'b'));
    const link = joined.links.find((l) => l.source === 'b')!.id;
    expect(years(keepPlaces(joined, { ...joined, links: joined.links.filter((l) => l.id !== link) }))).toEqual(years(p));
  });

  it('stays when a card in it is deleted', () => {
    const p = arranged(roomy(timeline({ a: 1000, b: null, c: 1002, d: 1003 }, ['a>b', 'b>c', 'c>d'])));
    expect(years(keepPlaces(p, ok(ops.deleteEntry(p, 'b')).project))).toEqual(years(p));
  });

  it('is made for a new card between two dates', () => {
    const p = arranged(roomy(timeline({ a: 1000, c: 1002, d: 1003 }, ['a>c', 'c>d'])));
    const r = ok(ops.putBetween(p, p.links[0].id, 'a'));
    expect(keepPlaces(p, r.project)).not.toHaveProperty('room');
    const next = change(p, (q) => ops.addNext(q, 'a'));
    expect(years(next)).not.toEqual(years(p));
  });

  it('is not written down where nothing would move, and not used with auto-arrange on', () => {
    const p = project();
    expect(change(p, (q) => ops.connect(q, 'c', 'b'))).not.toHaveProperty('room');
    const joined = change(drop(p, 'b', 3000), (q) => ops.connect(q, 'a', 'b'));
    const between = change(joined, (q) => ops.connect(q, 'b', 'c'));
    const on = (q: Project) => ({ ...q, view: { ...q.view, autoLayout: true } });
    expect(years(on(between))).not.toEqual(years(between));
  });
});

describe('the room on the line, once written down', () => {
  const years = (p: Project) => layoutOf(p).scale.segments.map((s) => Math.round(s.x1 - s.x0));
  const auto = (p: Project, autoLayout: boolean) => keepPlaces(p, { ...p, view: { ...p.view, autoLayout } });
  const room = (p: Project) => (p as { room?: unknown[] }).room!;
  /** b stands between a and c, and then loses its connection to a, which writes the room down */
  const written = () => {
    const p = arranged(roomy(timeline({ a: 1000, b: null, c: 1002, d: 1003, e: 1000 }, ['a>b', 'b>c', 'c>d'])));
    return keepPlaces(p, { ...p, links: p.links.filter((l) => l.source !== 'a') });
  };

  it('turning auto-arrange on and off again gives exactly the same line', () => {
    const p = written();
    expect(auto(auto(p, true), false).view.autoLayout).toBe(false);
    expect(layoutOf(auto(auto(p, true), false)).scale.segments).toEqual(layoutOf(p).scale.segments);
  });

  it('is kept up with auto-arrange on: a new card gets its room, and another card of a date takes over', () => {
    const start = written();
    expect(JSON.stringify(room(start))).toContain('"a"');
    let p = change(auto(start, true), (q) => ops.addNext(q, 'c'));
    expect(room(p).length).toBeGreaterThan(room(start).length);
    p = keepPlaces(p, ok(ops.deleteEntry(p, 'a')).project);
    expect(JSON.stringify(room(p))).toContain('"e"');
  });

  it('a line that means nothing gives no room, no error, and stays', () => {
    const p = written();
    const bad = [['nobody', 'c', 1], ['a', 'c', -1], ['a', 'c', 1e9], ['a', 'c', 'two'], null, 'x'];
    const q = { ...p, room: [...room(p), ...bad] } as Project;
    expect(years(q)).toEqual(years(p));
    expect(room(change(q, (r) => ops.addNext(r, 'd'))).slice(0, room(q).length)).toEqual(room(q));
  });

  it('a date that moves past the others and back gives the same line', () => {
    const p = written();
    const there = setYear(p, 'a', 1500);
    expect(years(there)).not.toEqual(years(p));
    expect(years(setYear(there, 'a', 1000))).toEqual(years(p));
  });
});

describe('timeline.json is not there yet', () => {
  const late = (auto?: boolean) => {
    const files = serializeProject(sampleProject());
    delete files['timeline.json'];
    if (auto !== undefined) files['project.json'] = files['project.json'].replace('"version": 3', '"version": 2').replace('"view": {', `"view": { "autoLayout": ${auto},`);
    return openProject(files);
  };
  const cardOf = (p: Project) => Object.keys(p.entries)[2];

  it.each([undefined, true, false])('nothing is written in its place, whatever changes that is not a place or a connection (auto-arrange in an old file: %s)', (auto) => {
    const { project, known } = late(auto);
    const another = newEntry('Another');
    let p = keepPlaces(project, { ...project, entries: { ...project.entries, [another.id]: another } });
    p = keepPlaces(p, { ...p, entries: { ...p.entries, [cardOf(p)]: { ...p.entries[cardOf(p)], tags: [] } } });
    p = arrangeByHand(keepPlaces(p, { ...p, view: { ...p.view, autoLayout: true } }));
    expect(serializeProject(p)['timeline.json']).toBe(known['timeline.json']);
  });

  it('the first card that the writer places gives all of them their place, where they stand', () => {
    const { project } = late();
    const a = layoutOf(project).pos;
    for (const id of a.keys()) {
      const p = keepPlaces(project, { ...project, manual: { [id]: { tDay: 5, lane: 4, offDate: true } } });
      expect(Object.keys(p.manual).sort()).toEqual(Object.keys(project.entries).sort());
      const b = layoutOf(p).pos;
      for (const [k, q] of a) if (k !== id) expect([Math.round(b.get(k)!.x), b.get(k)!.lane], k).toEqual([Math.round(q.x), q.lane]);
    }
  });
});

describe('the room on the line in the files', () => {
  const written = () => {
    const p = arranged(roomy(timeline({ a: 1000, b: null, c: 1002, d: 1003 }, ['a>b', 'b>c', 'c>d'])));
    return keepPlaces(p, { ...p, links: p.links.filter((l) => l.source !== 'a') });
  };

  it('is saved and read, also a line that means nothing and an empty list', () => {
    const p = written();
    for (const room of [p.room!, [...p.room!, ['nobody'] as never], []]) expect(parseProject(serializeProject({ ...p, room })).room).toEqual(room);
  });

  it('is not in the files of a project that never needed it', () => {
    expect(serializeProject(arranged(roomy(timeline({ a: 1000 }))))['timeline.json']).not.toContain('room');
  });

  it('is worked out anew by "Re-arrange" in free placement', () => {
    expect(arrangeFree(written())).not.toHaveProperty('room');
  });
});

describe('the first time the room is written down, an end that goes', () => {
  const project = () => arranged(roomy(timeline({ c0: 1190, c1: null, c2: null, c3: 1200, c4: 1200, c5: 1200 }, ['c0>c2', 'c4>c5', 'c1>c4', 'c2>c1', 'c2>c4'])));
  const years = (p: Project) => layoutOf(p).scale.segments.map((s) => Math.round(s.x1 - s.x0));
  const ways: [string, (p: Project) => Project][] = [
    ['deleted', (p) => ok(ops.deleteEntry(p, 'c4')).project],
    ['hidden', (p) => ({ ...p, entries: { ...p.entries, c4: { ...p.entries.c4, hidden: true } } })],
    ['without its date', (p) => ok(ops.setTags(p, 'c4', [])).project],
  ];

  it.each(ways)('is handed to another card of its date: %s', (_, go) => {
    const p = project();
    expect(p.room).toBeUndefined();
    const after = keepPlaces(p, go(p));
    expect(years(after)).toEqual(years(p));
    // where the connections that are left ask for the same room, nothing needs to be written
    if (after.room) expect(after.room).toEqual([['c0', expect.stringMatching(/^c[35]$/), 3]]); // once
  });
});
