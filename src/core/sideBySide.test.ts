// The rules: docs/designs/compact-side-by-side.md
import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from './format';
import { buildGraph } from './graph';
import { CARD_H, CARD_W, type LayoutResult, MIN_DATED_GAP_PX, MIN_ORDER_GAP, placeAt, ROW_H } from './layout';
import type { Project } from './model';
import * as ops from './ops';
import { arrangeByHand, arrangeFree, keepPlaces, layoutOf, shownLayout } from './places';
import { sampleProject } from './sample';
import { dragTo, lineToDate, type Move, placeAfter, placeOfSpot, placesOfDrop, rowAt, rowsIn } from './sideBySide';
import { numbers, randomTimeline, timeline } from './testTimeline';
import { timelineView } from './visibility';

const YEAR = 365.2425;
const near = (dx: number) => Math.abs(dx) <= 24;
/** a random project in which every card has a saved place, some of them moved by hand */
const placedByHand = (seed: number): Project => {
  const rnd = numbers(seed);
  const p = arrangeByHand(randomTimeline(rnd));
  p.view = { ...p.view, scaleMode: 'compact', pxPerDay: [0.5, 5, 60][rnd(3)] / YEAR, axisAlign: (['top', 'middle', 'bottom'] as const)[rnd(3)] };
  const { scale } = layoutOf(p);
  const end = scale.dayToX(scale.lastDay ?? 0) + 600;
  for (const [id, m] of Object.entries(p.manual)) {
    if (!rnd(3)) p.manual[id] = { ...m, lane: rnd(7) - 3 };
    if (!rnd(5) && p.entries[id].tags.length) p.manual[id] = { ...placeAt(scale, rnd(end + 600) - 600), lane: p.manual[id].lane, offDate: true };
  }
  return { ...p, manual: { ...p.manual } };
};

describe('looking at a project writes nothing', () => {
  /** the files, without how the timeline is looked at */
  const filesOf = (p: Project) => {
    const files = serializeProject(p);
    const { view: _, ...settings } = JSON.parse(files['project.json']);
    return { ...files, 'project.json': JSON.stringify(settings) };
  };
  const look = (p: Project, view: Partial<Project['view']>, height = 700): Project => {
    const fits = rowsIn(height - 120);
    const next = keepPlaces(p, { ...p, view: { ...p.view, ...view } }, 42, fits);
    shownLayout(next, { axisHalf: 42, fits });
    return next;
  };

  it('no file changes in all views, at all levels, up and down the wheel, with auto-arrange on and off, and after saving and opening', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const start = seed === 1 ? arrangeByHand(sampleProject()) : placedByHand(seed);
      const before = filesOf(start);
      let p = start;
      for (const scaleMode of ['true', 'room', 'compact'] as const) {
        p = look(p, { scaleMode });
        for (const perYear of [8000, 1000, 120, 12, 1.2, 0.12]) p = look(p, { pxPerDay: perYear / YEAR }, 330);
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

describe('cards side by side', () => {
  const zooms = [0.05, 0.8, 5, 60, 900].map((perYear) => perYear / YEAR);
  const rowsOf = (l: LayoutResult) => {
    const rows = new Map<number, string[]>();
    for (const [id, q] of [...l.pos].sort(([, a], [, b]) => a.x - b.x)) rows.set(q.lane, [...(rows.get(q.lane) ?? []), id]);
    return rows;
  };
  const twelve = () => compact(timeline(Object.fromEntries([1203, 1211, 1218, 1224, 1238, 1239, 1250, 1251, 1266, 1280, 1291, 1296].map((y, i) => [`c${i}`, y]))), 0.8);

  it('twelve cards of one century stand in one row, in the order of time, as near to their dates as they can', () => {
    const l = shownLayout(twelve());
    expect([...rowsOf(l)]).toEqual([[0, Array.from({ length: 12 }, (_, i) => `c${i}`)]]);
    const xs = [...l.pos.values()].map((q) => q.x).sort((a, b) => a - b);
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeCloseTo(MIN_DATED_GAP_PX));
    const off = [...l.pos.values()].reduce((sum, q) => sum + q.x - q.dateX!, 0);
    expect(off).toBeCloseTo(0); // as much to the left as to the right
  });

  it('a card stands at its date where there is room, and the marks of the line make none', () => {
    const l = shownLayout(compact(timeline({ a: 1000, b: 1001, c: 1400 }), 2));
    expect(l.pos.get('c')!.x).toBe(l.pos.get('c')!.dateX);
    expect(l.pos.get('b')!.dateX! - l.pos.get('a')!.dateX!).toBeCloseTo(2, 1);
  });

  it('random projects: no card covers another, no connection runs back that has its dates in order, and rows are the same at every zoom', () => {
    let beside = 0;
    let links = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const p = placedByHand(seed);
      p.view.autoLayout = seed % 3 === 0;
      const lanes = (px: number) => [...layoutOf(p, { pxPerDay: px }).pos].map(([id, q]) => [id, q.lane]);
      for (const pxPerDay of zooms) {
        expect(lanes(pxPerDay), `seed ${seed}`).toEqual(lanes(1));
        const [own, l] = [layoutOf(p, { pxPerDay }), shownLayout(p, { pxPerDay })];
        for (const row of rowsOf(l).values())
          row.slice(1).forEach((id, i) => expect(l.pos.get(id)!.x - l.pos.get(row[i])!.x, `seed ${seed} ${id}`).toBeGreaterThan(MIN_DATED_GAP_PX - 0.01));
        const nth = new Map(l.order!.map((id, i) => [id, i]));
        const v = timelineView(p);
        const g = buildGraph(v.visible, [...v.links, ...v.bridges.map((b) => ({ ...b, note: '' }))]);
        for (const id of g.ids)
          for (const q of g.preds.get(id)!) {
            if (nth.get(q)! > nth.get(id)!) continue;
            links++;
            expect(l.pos.get(id)!.x - l.pos.get(q)!.x, `seed ${seed} ${q}>${id}`).toBeGreaterThan(MIN_ORDER_GAP - 0.01);
          }
        for (const [id, q] of l.pos) {
          expect([q.own, q.dateX]).toEqual([own.pos.get(id)!.own, own.pos.get(id)!.dateX]);
          if (Math.abs(q.x - q.own) > 1) beside++;
        }
        // with room for all at their places, that is where they stand
        const room = [...rowsOf(own).values()].every((row) => row.every((id, i) => !i || own.pos.get(id)!.own - own.pos.get(row[i - 1])!.own >= MIN_DATED_GAP_PX));
        const apart = g.ids.every((id) => g.preds.get(id)!.every((q) => nth.get(q)! > nth.get(id)! || own.pos.get(id)!.own - own.pos.get(q)!.own >= MIN_ORDER_GAP));
        if (room && apart) for (const q of l.pos.values()) expect(q.x).toBeCloseTo(q.own);
      }
    }
    expect(beside).toBeGreaterThan(1000);
    expect(links).toBeGreaterThan(1000);
  });

  it('a loose card stands on no connection within a row, with auto-arrange on', () => {
    let looked = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const p = randomTimeline(numbers(seed), true);
      p.view = { ...p.view, scaleMode: 'compact', autoLayout: true, pxPerDay: zooms[seed % 5] };
      const l = shownLayout(p);
      const { visible, links, bridges } = timelineView(p);
      const all = [...links, ...bridges];
      for (const id of visible.filter((x) => !all.some((c) => c.source === x || c.target === x)))
        for (const c of all) {
          const [a, b, q] = [l.pos.get(c.source)!, l.pos.get(c.target)!, l.pos.get(id)!];
          if (a.lane !== b.lane || a.lane !== q.lane) continue;
          looked++;
          expect(q.x > a.x && q.x < b.x, `seed ${seed}: ${id}`).toBe(false);
        }
    }
    expect(looked).toBeGreaterThan(50);
  });

  it('a new card after one in a crowd stands beside it, and not beyond the crowd', () => {
    let p = twelve();
    const r = ops.addNext(p, 'c3');
    if (!r.ok) throw new Error(r.reason);
    p = keepPlaces(p, r.project);
    const row = [...rowsOf(shownLayout(p)).values()].find((ids) => ids.includes(r.id!))!;
    expect(row.slice(3, 6)).toEqual(['c3', r.id, 'c4']);
  });

  it('free placement that is arranged anew covers no card', () => {
    const p = arrangeFree({ ...twelve(), view: { ...twelve().view, free: true } });
    const xs = Object.values(p.free!).map((f) => f.x).sort((a, b) => a - b);
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThanOrEqual(CARD_W));
  });

  describe('rows that do not fit', () => {
    const five = () => {
      const p = compact(timeline({ a: 1000, b: 1010, c: 1020, d: 1030, e: 1040 }), 0.8);
      ['a', 'b', 'c', 'd', 'e'].forEach((id, i) => (p.manual = { ...p.manual, [id]: { ...p.manual[id], lane: i - 1 } }));
      return p; // rows -1 to 3
    };
    const lanes = (l: LayoutResult) => [...l.pos.values()].map((q) => q.lane);

    it('are shown with the next one, from the fuller side, and are back when there is height', () => {
      const p = five();
      expect(lanes(shownLayout(p, { fits: 5 }))).toEqual([-1, 0, 1, 2, 3]);
      expect(lanes(shownLayout(p, { fits: 3 }))).toEqual([-1, 0, 1, 1, 1]);
      expect(lanes(shownLayout(p, { fits: 1 }))).toEqual([-1, 0, 0, 0, 0]); // the two sides of the line stay apart
      const l = shownLayout(p, { fits: 3 });
      expect([l.pos.get('c')!.ownLane, l.pos.get('e')!.ownLane]).toEqual([undefined, 3]);
      const xs = ['c', 'd', 'e'].map((id) => l.pos.get(id)!.x);
      expect([xs[1] - xs[0], xs[2] - xs[1]]).toEqual([expect.closeTo(MIN_DATED_GAP_PX), expect.closeTo(MIN_DATED_GAP_PX)]);
    });

    it('a card keeps its saved row until it is dragged to another one, and a drop goes no further out than there are rows', () => {
      const p = five();
      const l = shownLayout(p, { fits: 3 });
      const drop = (id: string, dx: number, dy: number) =>
        placesOfDrop(l, p.manual, [{ id, ...dragTo(l, { anchor: id, ids: [id] }, id, dx, dy, near) }], { auto: false, align: 'middle', axisHalf: 42 })[id];
      expect(drop('e', 400, 0).lane).toBe(3);
      expect(drop('e', 0, 10)).toEqual(p.manual.e);
      expect(drop('e', 0, 500)).toEqual(p.manual.e);
      expect(drop('e', 0, -ROW_H).lane).toBe(0);
      expect(drop('b', 0, 500).lane).toBe(1);
      expect(rowAt(l, 700, 'middle', 42)).toBe(1);
    });
  });

  it('a drop between two cards gets a moment between theirs, at every zoom', () => {
    let drops = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const p = placedByHand(seed);
      for (const pxPerDay of zooms) {
        const l = shownLayout(p, { pxPerDay });
        for (const [lane, row] of rowsOf(l))
          row.slice(1).forEach((id, i) => {
            const [a, b] = [l.pos.get(row[i])!, l.pos.get(id)!];
            if (b.own - a.own < 1e-6) return;
            drops++;
            const x = placeOfSpot(l, (a.x + b.x) / 2, lane);
            expect(x > a.own && x < b.own, `seed ${seed}`).toBe(true);
          });
      }
    }
    expect(drops).toBeGreaterThan(1000);
  });
});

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
    expect(beside).toBeGreaterThan(50);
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

  it('a card without a date that is dropped between two in a crowd stands there, also further in and in the true scale', () => {
    const p = compact(timeline({ a: 1203, b: 1224, c: 1238, d: 1250, u: null }), 0.8);
    const l = shownLayout(p);
    const u = l.pos.get('u')!;
    const between = (l.pos.get('b')!.x + l.pos.get('c')!.x) / 2;
    const q = drag(p, ['u'], between - u.x, l.pos.get('b')!.y - u.y);
    for (const perYear of [0.8, 40]) expect(row(shownLayout(q, { pxPerDay: perYear / YEAR }), 0)).toEqual(['a', 'b', 'u', 'c', 'd']);
    expect(q.manual.u.tDay > 1224 * YEAR - 400 && q.manual.u.tDay < 1239 * YEAR).toBe(true);
    for (const id of ['a', 'b', 'c', 'd']) expect(q.manual[id]).toEqual(p.manual[id]);
  });

  it('several cards that are dropped in a crowd keep their order, and move no saved place of another', () => {
    const years = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`c${i}`, 1200 + i * 10]));
    const p = compact(timeline({ ...years, u: null, v: null, w: null }, ['u>v', 'v>w']), 0.8);
    const l = shownLayout(p);
    for (let dx = -2000; dx <= 3000; dx += 130) {
      const q = drag(p, ['v', 'u', 'w'], dx, l.pos.get('c0')!.y - l.pos.get('v')!.y);
      const all = [...shownLayout(q).pos].sort(([, a], [, b]) => a.x - b.x).map(([id]) => id);
      expect(all.filter((id) => 'uvw'.includes(id)), `${dx}`).toEqual(['u', 'v', 'w']);
      for (const id of Object.keys(years)) expect(q.manual[id]).toEqual(p.manual[id]);
    }
  });

  it('a card beside its date that is dragged up or down is not off its date, and stands at it further in', () => {
    const p = compact(timeline({ a: 1200, b: 1210, c: 1220 }), 0.8);
    expect(Math.abs(shownLayout(p).pos.get('a')!.x - shownLayout(p).pos.get('a')!.dateX!)).toBeGreaterThan(200);
    const q = drag(p, ['a'], 10, ROW_H);
    expect(q.manual.a).toEqual({ ...p.manual.a, lane: 1 });
    const l = shownLayout(q, { pxPerDay: 40 / YEAR });
    expect(l.pos.get('a')).toMatchObject({ x: l.pos.get('a')!.dateX, lane: 1 });
  });

  it('the faint line of a card that was put elsewhere goes to its date', () => {
    const p = compact(timeline({ a: 1200, b: 1210, c: 1220 }), 40);
    const q = drag(p, ['b'], 300, 0);
    const l = shownLayout(q);
    expect(q.manual.b.offDate).toBe(true);
    expect(lineToDate(l.pos.get('b')!, { x: 0, y: 300, scale: 1 }, 300, { w: 1e6, h: 700 })!.x2).toBeCloseTo(l.scale.dayToX(ops.dayOfFn(q)('b')!));
  });
});

describe('the faint line from a card to its date', () => {
  const view = { x: 0, y: 300, scale: 1 };
  const size = { w: 1000, h: 700 };
  const card = (off: number, y = 72) => ({ x: 400 + off, y, dateX: 400 });

  it('fades as the card comes near its date, by the distance on the screen', () => {
    const shown = (off: number, scale = 1) => lineToDate(card(off), { ...view, scale }, 300, size)?.shown ?? 0;
    expect([0, 24, 72, 120, 500].map((off) => shown(off))).toEqual([0, 0, 0.5, 1, 1]);
    expect(shown(-72)).toBe(0.5);
    expect([shown(144, 0.5), shown(48, 0.5)]).toEqual([0.5, 0]);
  });

  it('goes from the nearest point of the edge that faces the line of years to the exact date', () => {
    expect(lineToDate(card(300), view, 300, size)).toMatchObject({ x1: 700, y1: 372, x2: 400, y2: 300 });
    expect(lineToDate(card(-300), view, 300, size)).toMatchObject({ x1: 300, x2: 400 });
    expect(lineToDate(card(-50), view, 300, size)).toMatchObject({ x1: 400, x2: 400 }); // straight up
    expect(lineToDate(card(300, -172), view, 300, size)).toMatchObject({ y1: 300 - 172 + CARD_H, y2: 300 });
  });

  it('is not there for a card without a date, one on the line of years, or one of which nothing is in the window', () => {
    expect(lineToDate({ x: 900, y: 72 }, view, 300, size)).toBeNull();
    expect(lineToDate(card(300, -30), view, 300, size)).toBeNull();
    expect(lineToDate(card(300), { ...view, x: -2000 }, 300, size)).toBeNull();
    expect(lineToDate(card(300), { ...view, y: -900 }, -900, size)).toBeNull();
    expect(lineToDate({ x: 5000, y: 72, dateX: 400 }, view, 300, size)).not.toBeNull(); // the date is in the window, the card is not
  });
});
