// Room for the lines, the third way to space time: every stretch keeps its length, but two dates are never closer than a card needs.
import { describe, expect, it } from 'vitest';
import { makeTimeScale, MIN_DATED_GAP_PX } from './layout';
import { needsMoreBends } from './lines';
import { keepPlaces, shownLayout } from './places';
import { connect, dayOfFn, setTags } from './ops';
import { numbers, randomTimeline, timeline } from './testTimeline';
import type { Project } from './model';

const widths = (days: number[], px: number, mode: 'compact' | 'true' | 'room', rooms?: Map<string, number>) =>
  makeTimeScale(days, px, mode, rooms).segments.map((s) => s.x1 - s.x0);

/** the lines between two cards of different dates that need more bends than normal */
const bent = (p: Project, scaleMode: 'true' | 'room', px: number) => {
  const { pos } = shownLayout({ ...p, view: { ...p.view, scaleMode, autoLayout: true } }, { pxPerDay: px });
  const day = dayOfFn(p);
  return p.links.filter((l) => {
    const [s, t] = [pos.get(l.source), pos.get(l.target)];
    return s && t && day(l.source) !== null && day(l.target) !== null && day(l.source) !== day(l.target) && needsMoreBends(s, t);
  }).length;
};

describe('room for the lines', () => {
  it('keeps a long stretch at its length, and widens a short one to what a card needs', () => {
    const scale = makeTimeScale([0, 10, 5000], 1, 'room');
    expect(scale.segments.map((s) => s.x1 - s.x0)).toEqual([MIN_DATED_GAP_PX, 4990]);
    expect(scale.segments.some((s) => s.compressed)).toBe(false);
    expect(scale.dayToX(10)).toBe(MIN_DATED_GAP_PX);
    expect(scale.xToDay(MIN_DATED_GAP_PX + 4990)).toBe(5000);
  });

  it('is the true scale where no two dates are closer than a card needs', () => {
    expect(widths([0, 300, 900], 1, 'room')).toEqual([300, 600]);
    expect(widths([0, 300, 900], 1, 'compact')).toEqual([300, expect.any(Number)]);
    expect(widths([0, 300, 900], 1, 'compact')[1]).toBeLessThan(600); // the compact scale shortens it
  });

  it('makes the room for cards without a date, as the compact scale does', () => {
    const rooms = new Map([['0|10', 900]]);
    expect(widths([0, 10], 1, 'room', rooms)).toEqual([900]);
    expect(widths([0, 10], 1, 'compact', rooms)).toEqual([900]);
    expect(widths([0, 10], 1, 'true', rooms)).toEqual([]);
  });

  it('tells by which zoom the line is read: the whole line by one, but in the compact scale every stretch by its own', () => {
    expect(makeTimeScale([0, 10], 0.5, 'room').level).toBe(0.5);
    expect(makeTimeScale([0, 10], 0.5, 'true').level).toBe(0.5);
    expect(makeTimeScale([0, 10], 0.5, 'compact').level).toBeNull();
  });

  it('needs no more bends at any zoom between cards of different dates, where the true scale does', () => {
    const p = timeline({ a: 1000, b: 1001, c: 1100, d: 3000 }, ['a>b', 'b>c', 'c>d']);
    expect(bent(p, 'true', 1e-7)).toBeGreaterThan(0);
    for (const px of [1e-7, 0.001, 1, 40, 300]) expect(bent(p, 'room', px), `${px}`).toBe(0);
    for (let seed = 1; seed <= 200; seed++) {
      const random = randomTimeline(numbers(seed), true);
      for (const px of [1e-7, 0.05, 3]) expect(bent(random, 'room', px), `seed ${seed} at ${px}`).toBe(0);
    }
  });

  it('moves nothing when cards are connected, and makes room at once for a new date', () => {
    const p = keepPlaces(timeline({}), timeline({ a: 1000, b: 1100, c: 3000, u: null }));
    p.view = { ...p.view, scaleMode: 'room', autoLayout: false, pxPerDay: 1e-4 };
    const xs = (q: Project) => Object.fromEntries([...shownLayout(q).pos].map(([id, at]) => [id, Math.round(at.x)]));
    const linked = connect(p, 'a', 'c');
    if (!linked.ok) throw new Error(linked.reason);
    expect(xs(keepPlaces(p, linked.project))).toEqual(xs(p));
    const dated = setTags(p, 'u', [{ type: 'year', value: '1050' }]);
    if (!dated.ok) throw new Error(dated.reason);
    const now = xs(keepPlaces(p, dated.project));
    expect([now.u - now.a, now.b - now.u]).toEqual([MIN_DATED_GAP_PX, MIN_DATED_GAP_PX]);
    expect(now.c - now.a).toBeGreaterThan(xs(p).c - xs(p).a); // what comes later moves along
  });
});
