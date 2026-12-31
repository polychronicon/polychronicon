// Cards without a date and without a connection stand side by side before the first date: docs/handover/2026-12-30-loose-cards.md
import { describe, expect, it } from 'vitest';
import { openProject, parseProject, serializeProject } from './format';
import { CARD_H, CARD_W, type LayoutResult, placeAt, STEP_PX } from './layout';
import type { Project, Tag } from './model';
import * as ops from './ops';
import { arrangeByHand, arrangeFree, keepPlaces, layoutOf, placeFreely, shownLayout } from './places';
import { numbers, randomTimeline, timeline } from './testTimeline';
import { timelineView } from './visibility';

/** entries in the order in which they are written: the first was made first */
function made(years: Record<string, number | null>, links: string[] = [], auto = true): Project {
  const p = timeline(years, links);
  Object.keys(years).forEach((id, i) => (p.entries[id].created = `2026-01-01T00:00:${String(i).padStart(2, '0')}.000Z`));
  p.view = { ...p.view, autoLayout: auto };
  return p;
}
const at = (r: LayoutResult, ...ids: string[]) => ids.map((id) => [r.pos.get(id)!.x, r.pos.get(id)!.lane]);
const year = (y: number): Tag[] => [{ type: 'year', value: String(y) }];
const change = (p: Project, fn: (p: Project) => ops.OpResult) => {
  const r = fn(p);
  if (!r.ok) throw new Error(r.reason);
  return { p: keepPlaces(p, r.project), id: r.id! };
};
const add = (p: Project) => {
  const r = change(p, (q) => ops.addEntry(q));
  r.p.entries[r.id].created = `2027-01-01T00:00:00.000Z ${Object.keys(r.p.entries).length}`;
  return r;
};

/** no two cards cover each other */
const clear = (r: LayoutResult, ids = [...r.pos.keys()]) => {
  for (const a of ids)
    for (const [b, q] of r.pos) {
      const p = r.pos.get(a)!;
      if (a !== b) expect(Math.abs(p.x - q.x) >= CARD_W || Math.abs(p.y - q.y) >= CARD_H, `${a} on ${b}`).toBe(true);
    }
};

describe('cards without a date and without a connection', () => {
  const years = { u1: null, d: 1000, u2: null, u3: null };

  it('stand side by side before the first date, the oldest furthest to the left, in both scales', () => {
    for (const scaleMode of ['compact', 'true'] as const) {
      const p = made(years);
      p.view = { ...p.view, scaleMode, pxPerDay: 0.01 };
      expect(at(layoutOf(p), 'u1', 'u2', 'u3', 'd')).toEqual([[-3 * STEP_PX, 0], [-2 * STEP_PX, 0], [-STEP_PX, 0], [0, 0]]);
    }
  });

  it('without any date they stand side by side from the start of the line, the oldest first', () => {
    const p = made({ u1: null, u2: null, u3: null });
    expect(at(layoutOf(p), 'u1', 'u2', 'u3')).toEqual([[0, 0], [STEP_PX, 0], [2 * STEP_PX, 0]]);
  });

  it('200 of them are one row, and the dates stay where they are', () => {
    const p = made({ d: 1000, e: 1001, ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`u${i}`, null])) });
    const r = layoutOf(p);
    expect(new Set([...r.pos.values()].map((q) => q.lane))).toEqual(new Set([0]));
    expect(r.pos.get('u0')!.x).toBe(-200 * STEP_PX);
    expect([r.pos.get('d')!.x, r.originDay]).toEqual([0, layoutOf(made({ d: 1000, e: 1001 })).originDay]);
  });

  it('a hidden one leaves no gap; one with a date or a connection leaves the row', () => {
    const p = made(years);
    p.entries.u2.hidden = true;
    expect(at(layoutOf(p), 'u1', 'u3')).toEqual([[-2 * STEP_PX, 0], [-STEP_PX, 0]]);
    expect(at(layoutOf(made({ ...years, u2: 1000 })), 'u1', 'u3')).toEqual([[-2 * STEP_PX, 0], [-STEP_PX, 0]]);
    expect(at(layoutOf(made(years, ['d>u2'])), 'u1', 'u3', 'u2')).toEqual([[-2 * STEP_PX, 0], [-STEP_PX, 0], [STEP_PX, 0]]);
  });

  it('a card that was put in the row keeps its spot, and the others stand beside it', () => {
    const start = made(years);
    const put = (lane: number): Project => ({ ...start, manual: { u1: { ...placeAt(layoutOf(start).scale, -STEP_PX - 30), lane } } });
    expect(at(layoutOf(put(0)), 'u1', 'u2', 'u3')).toEqual([[-STEP_PX - 30, 0], [-4 * STEP_PX, 0], [-3 * STEP_PX, 0]]);
    // in another row it is in nobody's way
    expect(at(layoutOf(put(2)), 'u2', 'u3')).toEqual([[-2 * STEP_PX, 0], [-STEP_PX, 0]]);
  });

  it('a connected card without a date before the first one keeps its row, and the loose ones take another', () => {
    const r = layoutOf(made({ c: null, d: 1000, u: null }, ['c>d']));
    expect(at(r, 'c', 'u')).toEqual([[-STEP_PX, 0], [-STEP_PX, 1]]);
  });

  describe('with auto-arrange off', () => {
    const byHand = () => arrangeByHand(made(years));

    it('arranged once they stand in the row, and stay there after saving and opening again', () => {
      const p = byHand();
      const q = parseProject(serializeProject(p));
      for (const x of [p, q]) expect(at(layoutOf(x), 'u1', 'u2', 'u3')).toEqual([[-3 * STEP_PX, 0], [-2 * STEP_PX, 0], [-STEP_PX, 0]]);
    });

    it('a new one stands beside the others, and none of them moves', () => {
      let p = byHand();
      const first = add(p);
      const second = add(first.p);
      expect(at(layoutOf(second.p), 'u1', 'u2', 'u3', first.id, second.id)).toEqual([
        [-3 * STEP_PX, 0], [-2 * STEP_PX, 0], [-STEP_PX, 0], [-4 * STEP_PX, 0], [-5 * STEP_PX, 0],
      ]);
    });

    it('without any date a new one goes to the right end', () => {
      const r = add(arrangeByHand(made({ u1: null, u2: null })));
      expect(at(layoutOf(r.p), 'u1', 'u2', r.id)).toEqual([[0, 0], [STEP_PX, 0], [2 * STEP_PX, 0]]);
    });

    it('a new one does not take the spot of a hidden one', () => {
      let p = byHand();
      p = change(p, (q) => ({ ok: true, project: { ...q, entries: { ...q.entries, u3: { ...q.entries.u3, hidden: true } } } })).p;
      const r = add(p);
      expect(at(layoutOf(r.p), r.id)).toEqual([[-4 * STEP_PX, 0]]);
    });

    it('a pile from before stays where it is', () => {
      const p = made(years, [], false);
      const { scale } = layoutOf(p);
      ['u1', 'u2', 'u3'].forEach((id, i) => (p.manual[id] = { ...placeAt(scale, 0), lane: i + 1 }));
      const r = add(p);
      expect(at(layoutOf(r.p), 'u1', 'u2', 'u3', r.id)).toEqual([[0, 1], [0, 2], [0, 3], [-STEP_PX, 0]]);
    });

    it('a project from 1.0.1 keeps its cards where 1.0.1 had them', () => {
      const files = serializeProject(made(years));
      const settings = JSON.parse(files['project.json']);
      delete settings.view.arrange;
      files['project.json'] = JSON.stringify({ ...settings, version: 2, view: { ...settings.view, autoLayout: true } });
      files['timeline.json'] = JSON.stringify({ ...JSON.parse(files['timeline.json']), version: 2 });
      const opened = openProject(files);
      expect([...layoutOf(opened.project).pos.values()].map((q) => q.x)).toEqual([0, 0, 0, 0]);
    });
  });

  describe('in free placement', () => {
    it('"Re-arrange" puts them in the row', () => {
      const p = arrangeFree(keepPlaces(made(years, [], false), placeFreely(made(years, [], false), true)));
      expect(['u1', 'u2', 'u3'].map((id) => p.free![id].x)).toEqual([-3 * STEP_PX, -2 * STEP_PX, -STEP_PX]);
    });

    it('a new one covers no card, also where the places of the other way are older ones', () => {
      let p = made(years, [], false);
      const { scale } = layoutOf(p);
      ['u1', 'u2', 'u3'].forEach((id, i) => (p.manual[id] = { ...placeAt(scale, 0), lane: i + 1 }));
      p = keepPlaces(p, placeFreely(p, true));
      p = keepPlaces(p, arrangeFree(p));
      const r = add(p);
      clear(shownLayout(r.p), [r.id]);
      expect(shownLayout(r.p).pos.get(r.id)!.x).toBe(-4 * STEP_PX);
    });
  });

  it('random projects: nothing else moves for them, and none of them covers a card', () => {
    let loose = 0;
    for (let seed = 0; seed < 600; seed++) {
      const rnd = numbers(seed);
      const p = randomTimeline(rnd);
      if (rnd(2)) p.links = p.links.filter(() => !rnd(4)); // more cards without a connection
      p.view = { ...p.view, autoLayout: !!rnd(2), scaleMode: rnd(2) ? 'compact' : 'true', axisAlign: (['top', 'middle', 'bottom'] as const)[rnd(3)], pxPerDay: [0.01, 0.5, 3][rnd(3)] };
      for (const id of Object.keys(p.entries)) if (!rnd(4)) p.manual[id] = { tDay: rnd(9000) - 1000, lane: rnd(5) - 2, ...(rnd(2) ? { dx: rnd(2000) - 1000 } : {}), ...(rnd(3) ? {} : { pinned: true }) };
      const linked = new Set([...timelineView(p).links, ...timelineView(p).bridges].flatMap((l) => [l.source, l.target]));
      const dayOf = ops.dayOfFn(p);
      const free = timelineView(p).visible.filter((id) => dayOf(id) === null && !linked.has(id) && !(p.manual[id] && (!p.view.autoLayout || p.manual[id].pinned || !linked.has(id))));
      const all = layoutOf(p);
      clear(shownLayout(p), free);
      const without = { ...p, entries: { ...p.entries } };
      for (const id of free) delete without.entries[id];
      for (const [id, q] of layoutOf(without).pos) {
        // taking all dates away from a project would be another line; they are the same here, as no card with a date is left out
        const n = all.pos.get(id)!;
        expect([n.x, n.lane], `${seed} ${id}`).toEqual([q.x, q.lane]);
      }
      for (const id of free) if (all.hasDates) expect(all.pos.get(id)!.x, `${seed} ${id}`).toBeLessThanOrEqual(-STEP_PX);
      loose += free.length;
    }
    expect(loose).toBeGreaterThan(300);
  });
});
