// The rules: docs/designs/compact-side-by-side.md
import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from './format';
import { type LayoutResult, ROW_H } from './layout';
import type { Project } from './model';
import { arrangeByHand, keepPlaces, layoutOf, shownLayout } from './places';
import { sampleProject } from './sample';
import { dragTo, type Move, placeAfter, placesOfDrop } from './sideBySide';
import { numbers, randomTimeline, timeline } from './testTimeline';

const YEAR = 365.2425;
const near = (dx: number) => Math.abs(dx) <= 24;
/** a random project in which every card has a saved place, some of them moved by hand */
const placedByHand = (seed: number): Project => {
  const rnd = numbers(seed);
  const p = arrangeByHand(randomTimeline(rnd));
  p.view = { ...p.view, scaleMode: 'compact', pxPerDay: [0.5, 5, 60][rnd(3)] / YEAR, axisAlign: (['top', 'middle', 'bottom'] as const)[rnd(3)] };
  for (const [id, m] of Object.entries(p.manual)) {
    if (!rnd(3)) p.manual[id] = { ...m, lane: rnd(7) - 3 };
    if (!rnd(5) && p.entries[id].tags.length) p.manual[id] = { ...p.manual[id], tDay: (1 + rnd(20)) * YEAR, offDate: true };
  }
  return p;
};

describe('looking at a project writes nothing', () => {
  /** the files, without how the timeline is looked at */
  const filesOf = (p: Project) => {
    const files = serializeProject(p);
    const { view: _, ...settings } = JSON.parse(files['project.json']);
    return { ...files, 'project.json': JSON.stringify(settings) };
  };
  const look = (p: Project, view: Partial<Project['view']>, height?: number): Project => {
    const next = keepPlaces(p, { ...p, view: { ...p.view, ...view } });
    shownLayout(next, { axisHalf: height && 42 });
    return next;
  };

  it('no file changes in all views, at all levels, up and down the wheel, with auto-arrange on and off, and after saving and opening', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const start = seed === 1 ? arrangeByHand(sampleProject()) : placedByHand(seed);
      const before = filesOf(start);
      let p = start;
      for (const scaleMode of ['true', 'room', 'compact'] as const) {
        p = look(p, { scaleMode });
        for (const perYear of [8000, 1000, 120, 12, 1.2, 0.12]) p = look(p, { pxPerDay: perYear / YEAR }, 400);
        for (let i = 0; i < 6; i++) p = look(p, { pxPerDay: p.view.pxPerDay * 3 }, 900);
        p = look(p, { autoLayout: true });
        p = arrangeByHand(p);
      }
      expect(filesOf(p), `seed ${seed}`).toEqual(before);
      expect(filesOf(parseProject(serializeProject(p))), `seed ${seed}, opened again`).toEqual(before);
    }
  });
});

/** placed by hand, in the compact scale with so many pixels for a year */
const compact = (p: Project, perYear: number) => arrangeByHand({ ...p, view: { ...p.view, scaleMode: 'compact', pxPerDay: perYear / YEAR } });

describe('dragging in the compact scale', () => {
  const view = { auto: false, align: 'middle' as const, axisHalf: 42 };
  const drag = (p: Project, ids: string[], dx: number, dy: number): Project => {
    const l = shownLayout(p);
    const moves: Move[] = ids.map((id) => ({ id, ...dragTo(l, { anchor: ids[0], ids }, id, dx, dy, near) }));
    return { ...p, manual: placesOfDrop(l, p.manual, moves, { ...view, auto: p.view.autoLayout }) };
  };
  /** the order from left to right in a row */
  const row = (l: LayoutResult, lane: number) => [...l.pos].filter(([, q]) => q.lane === lane).sort(([, a], [, b]) => a.x - b.x).map(([id]) => id);
  const x = (p: Project, id: string) => shownLayout(p).pos.get(id)!.x;

  it('up or down only changes the row, wherever the card is shown', () => {
    let beside = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const p = placedByHand(seed);
      const l = shownLayout(p);
      const [rnd, ids] = [numbers(seed), [...l.pos.keys()]];
      if (!ids.length) continue;
      const list = ids.filter((_, i) => i === 0 || !rnd(3));
      if (list.some((id) => Math.abs(l.pos.get(id)!.x - l.pos.get(id)!.own) > 1)) beside++;
      const held = l.pos.get(list[0])!;
      if (held.wrong?.kind === 'date' && Math.abs(held.x - held.dateX!) < 60) continue; // that one catches on its date
      const q = drag(p, list, rnd(48) - 23, ROW_H);
      for (const id of ids) {
        const { lane, ...was } = p.manual[id];
        const { lane: now, ...is } = q.manual[id];
        expect(is, `seed ${seed} ${id}`).toEqual(was);
        if (!list.includes(id)) expect(now).toBe(lane);
      }
    }
    expect(beside).toBeGreaterThan(0);
  });

  it('a card at its date that is dragged off it has the sign, and goes back when it comes near', () => {
    const p = compact(timeline({ a: 1000, b: 1100, c: 1200 }), 5);
    const off = drag(p, ['b'], 100, 0);
    expect(off.manual.b.offDate).toBe(true);
    const l = shownLayout(off);
    const back = drag(off, ['b'], l.pos.get('b')!.dateX! - l.pos.get('b')!.x + 10, 0);
    expect(back.manual.b).toEqual(p.manual.b);
  });

  it('several cards that are dragged keep their order and their distances where there is room', () => {
    const p = compact(timeline({ a: 1000, u: null, v: null, z: 3000 }, ['a>u', 'u>v']), 5);
    const q = drag(p, ['u', 'v'], 60, 100);
    expect(row(shownLayout(q), 1)).toEqual(['u', 'v']);
    expect(x(q, 'u') - x(p, 'u')).toBeCloseTo(60, 0);
    expect(x(q, 'v') - x(q, 'u')).toBeCloseTo(x(p, 'v') - x(p, 'u'), 0);
  });

  it('a card that comes after another goes between that one and the next', () => {
    const p = compact(timeline({ a: 1000, b: 1001 }), 5);
    const l = layoutOf(p);
    const at = placeAfter(shownLayout(p), 'a');
    if (l.pos.get('a')!.lane === l.pos.get('b')!.lane) expect(at).toBeLessThan(l.pos.get('b')!.own);
    expect(at).toBeGreaterThan(l.pos.get('a')!.own);
  });
});

