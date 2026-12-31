import { describe, expect, it } from 'vitest';
import { CARD_W, MIN_DATED_GAP_PX } from './layout';
import { shownLayout } from './places';
import { numbers, randomTimeline, timeline } from './testTimeline';
import { type ZoomInput, zoomStep, zoomToShow, zoomToWidth } from './zoomLimit';
import type { Project } from './model';

const input = (p: Project): ZoomInput => ({
  layoutAt: (px) => shownLayout(p, { pxPerDay: px, xOnly: true }),
  min: 1e-7,
  max: 300,
});
const clamp = (px: number) => Math.min(300, Math.max(1e-7, px));
const out = (px: number) => clamp(px / 1.2);
const into = (px: number) => clamp(px * 1.2);
const stretches = (i: ZoomInput, px: number) => i.layoutAt(px).scale.segments.map((s) => s.x1);
const width = (i: ZoomInput, px: number) => {
  const xs = [...i.layoutAt(px).pos.values()].map((q) => q.x);
  return Math.max(...xs) + CARD_W - Math.min(...xs);
};
/** the widest level: 120 pixels for a thousand years */
const WIDEST = 120 / 365_242.5;
const far = (i: ZoomInput, px: number, n: number, step: (px: number) => number) => {
  for (let k = 0; k < n; k++) px = zoomStep(i, WIDEST, px, step);
  return px;
};
const moved = (i: ZoomInput, a: number, b: number) => stretches(i, a).some((x, k) => Math.abs(x - stretches(i, b)[k]) >= 0.5);

describe('the limit of zooming out in the compact scale', () => {
  const short = input(timeline({ a: 1000, b: 1001, c: 1050 }, ['a>b', 'b>c']));
  // so long that its cards still come closer at the widest level
  const long = input(timeline({ a: 1, b: 2, c: 90_002 }, ['a>b', 'b>c']));

  it('goes on through the levels when the cards can come no closer, to the widest one', () => {
    expect(width(short, 100 / 36_524)).toBeCloseTo(3 * MIN_DATED_GAP_PX - 56, 0); // at centuries they stand side by side
    expect(far(short, 1, 200, out)).toBeCloseTo(WIDEST, 12);
    expect(zoomStep(short, WIDEST, WIDEST, out)).toBe(WIDEST);
    expect(zoomStep(short, WIDEST, WIDEST, into)).toBeCloseTo(WIDEST * 1.2, 12);
  });

  it('goes further for a story whose cards still come closer there', () => {
    const px = far(long, 1, 200, out);
    expect(px).toBeLessThan(WIDEST / 2);
    expect(width(long, px) / width(long, 1e-7)).toBeCloseTo(1.02, 2);
    expect(zoomStep(long, WIDEST, px, out)).toBe(px);
  });

  it('leaves a zoom beyond the limit until the writer zooms in, and then counts from the limit', () => {
    const beyond = WIDEST / 1000;
    expect(zoomStep(short, WIDEST, beyond, out)).toBe(beyond);
    expect(zoomStep(short, WIDEST, beyond, into) / WIDEST).toBeCloseTo(1.2, 2);
  });

  it('looks at few layouts for each step, wherever it is', () => {
    for (const i of [short, long])
      for (const at of [1, WIDEST * 3, WIDEST, WIDEST / 1000, 1e-7]) {
        let calls = 0;
        const counted: ZoomInput = { ...i, layoutAt: (z) => (calls++, i.layoutAt(z)) };
        zoomStep(counted, WIDEST, at, out);
        expect(calls, `${at}`).toBeLessThanOrEqual(5);
      }
  });

  it('is the widest level without two dates, too', () => {
    for (const years of [{ a: null, b: null }, { a: 5, b: null }, { a: 5, b: 5 }]) {
      const none = input(timeline(years));
      expect(zoomStep(none, WIDEST, 1, out)).toBe(out(1));
      expect(zoomStep(none, WIDEST, 1, into)).toBe(into(1));
      expect(far(none, 1, 200, out)).toBeCloseTo(WIDEST, 12);
      expect(zoomToShow(none, 1, 10)).toBe(1);
    }
  });

  it('"Fit" zooms out only as far as all cards need, and not when they come no closer', () => {
    expect(zoomToShow(short, 1, width(short, 1) + 1)).toBe(1);
    const need = width(short, 0.01) + 100;
    const px = zoomToShow(short, 1, need);
    expect(width(short, px)).toBeLessThanOrEqual(need);
    expect(width(short, px * 1.01)).toBeGreaterThan(need);
    const closest = zoomToShow(short, 1, 10);
    expect(width(short, closest) / width(short, 1e-7)).toBeCloseTo(1.02, 2);
    expect(closest).toBeGreaterThan(WIDEST * 3); // not out to where only the marks change
    expect(zoomToShow(short, WIDEST, 10)).toBe(WIDEST);
  });

  it('holds in random projects', () => {
    let limited = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = numbers(seed);
      const q = randomTimeline(rnd);
      for (const e of Object.values(q.entries)) for (const t of e.tags) if (t.type === 'year') t.value = String(Number(t.value) ** (1 + rnd(3)));
      q.view.autoLayout = rnd(2) === 0;
      const j = input(q);
      const start = clamp(10 ** (rnd(6) - 3));
      const n = 1 + rnd(60);
      // out and back: where it began, or counted from the limit
      let px = start;
      let stopped = false;
      for (let k = 0; k < n; k++) {
        const next = zoomStep(j, WIDEST, px, out);
        expect(next).toBeLessThanOrEqual(px);
        if (next > (px / 1.2) * 1.0001) stopped = true;
        px = next;
      }
      if (stopped) {
        limited++;
        expect(px).toBeLessThanOrEqual(WIDEST * 1.0001);
        expect(zoomStep(j, WIDEST, px, out)).toBeCloseTo(px, 12);
      } else expect(far(j, px, n, into) / start).toBeCloseTo(1, 6);
      // "Fit": every card is within the width whenever that can be had
      const need = 300 + rnd(3000);
      const fit = zoomToShow(j, start, need);
      const furthest = zoomToShow(j, start, 0);
      expect(fit).toBeLessThanOrEqual(start);
      expect(fit).toBeGreaterThanOrEqual(furthest);
      if (width(j, furthest) <= need) expect(width(j, fit)).toBeLessThanOrEqual(need + 0.5);
      else expect(fit).toBe(furthest);
    }
    expect(limited).toBeGreaterThan(50);
  });
});

describe('"Fit" in the view with room for the lines', () => {
  const p = timeline({ a: 1, b: 2, c: 3002 }, ['a>b', 'b>c']);
  p.view = { ...p.view, scaleMode: 'room' };
  const i = input(p);

  it('fills the width, from further out and from further in', () => {
    const px = zoomToWidth(i, 2000)!;
    expect(width(i, px)).toBeLessThanOrEqual(2000);
    expect(width(i, px)).toBeGreaterThan(1990);
  });

  it('goes no further out than to where the cards stand as close as they can, when that is wider', () => {
    const px = zoomToWidth(i, 300)!;
    expect(width(i, px)).toBeCloseTo(width(i, i.min), 0);
    expect(moved(i, px, into(px))).toBe(true);
  });

  it('gives nothing without two dates', () => {
    expect(zoomToWidth(input(timeline({ a: 5, b: null })), 500)).toBeNull();
  });
});
