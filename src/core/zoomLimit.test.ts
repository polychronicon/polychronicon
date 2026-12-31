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
const far = (i: ZoomInput, px: number, n: number, step: (px: number) => number) => {
  for (let k = 0; k < n; k++) px = zoomStep(i, px, step);
  return px;
};
const moved = (i: ZoomInput, a: number, b: number) => stretches(i, a).some((x, k) => Math.abs(x - stretches(i, b)[k]) >= 0.5);

describe('the limit of zooming out in the compact scale', () => {
  // two stretches: 1 year and 3000 years
  const p = timeline({ a: 1, b: 2, c: 3002 }, ['a>b', 'b>c']);
  const i = input(p);
  const days = i.layoutAt(1).scale.segments.map((s) => s.d1 - s.d0);
  const limit = MIN_DATED_GAP_PX / Math.max(...days);

  it('stops where the longest stretch is as narrow as cards allow', () => {
    const px = far(i, 1, 200, out);
    expect(px / limit).toBeCloseTo(1, 2);
    expect(stretches(i, px)).toEqual([MIN_DATED_GAP_PX, 2 * MIN_DATED_GAP_PX].map((x) => expect.closeTo(x, 0)));
    expect(zoomStep(i, px, out)).toBe(px);
    expect(moved(i, px, zoomStep(i, px, into))).toBe(true);
  });

  it('leaves a zoom beyond the limit until the writer zooms in, and then counts from the limit', () => {
    const beyond = limit / 1000;
    expect(zoomStep(i, beyond, out)).toBe(beyond);
    expect(zoomStep(i, beyond, into) / limit).toBeCloseTo(1.2, 2);
  });

  it('does not look for the limit again for a step out at it or beyond it', () => {
    const px = far(i, 1, 200, out);
    for (const at of [px, limit / 1000, 1e-7]) { // the last: the smallest zoom there is, where a step out is no step
      let calls = 0;
      const counted: ZoomInput = { ...i, layoutAt: (z) => (calls++, i.layoutAt(z)) };
      expect(zoomStep(counted, at, out)).toBe(at);
      expect(calls).toBeLessThanOrEqual(5);
    }
  });

  it('has no limit without two dates, or when the dates are too close for any zoom to part them', () => {
    for (const years of [{ a: null, b: null }, { a: 5, b: null }, { a: 5, b: 5 }]) {
      const none = input(timeline(years));
      expect(zoomStep(none, 1, out)).toBe(out(1));
      expect(zoomStep(none, 1, into)).toBe(into(1));
      expect(zoomToShow(none, 1, 10)).toBe(1);
    }
    const close: ZoomInput = { ...i, max: limit / 2 };
    expect(zoomStep(close, limit / 4, out)).toBe(out(limit / 4));
  });

  it('counts the room for cards without a date between two dates', () => {
    // three cards share the stretch: it is wider than one card for a long way
    const room = input(timeline({ a: 1, u: null, v: null, b: 2 }, ['a>u', 'u>v', 'v>b']));
    const px = far(room, 300, 200, out);
    expect(zoomStep(room, px, out)).toBe(px);
    expect(moved(room, px, zoomStep(room, px, into))).toBe(true);
  });

  it('"Fit" zooms out only as far as all cards need', () => {
    expect(zoomToShow(i, 1, width(i, 1) + 1)).toBe(1);
    const need = width(i, limit) + 100;
    const px = zoomToShow(i, 1, need);
    expect(width(i, px)).toBeLessThanOrEqual(need);
    expect(width(i, px * 1.01)).toBeGreaterThan(need);
    expect(zoomToShow(i, 1, 10)).toBe(far(i, 1, 200, out));
    expect(zoomToShow(i, 1, 10) / limit).toBeCloseTo(1, 2);
    expect(zoomToShow(i, limit / 9, 10)).toBe(limit / 9);
  });

  it('holds in random projects', () => {
    let limited = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = numbers(seed);
      const q = randomTimeline(rnd);
      for (const e of Object.values(q.entries)) for (const t of e.tags) if (t.type === 'year') t.value = String(Number(t.value) ** (1 + rnd(3)));
      q.view.autoLayout = rnd(2) === 0;
      const j = input(q);
      const start = clamp(10 ** (rnd(8) - 5));
      const n = 1 + rnd(60);
      // out and back: where it began, or counted from the limit
      let px = start;
      let stopped: number | null = null;
      for (let k = 0; k < n; k++) {
        const next = zoomStep(j, px, out);
        expect(next).toBeLessThanOrEqual(px);
        if (next > (px / 1.2) * 1.0001 && stopped === null) stopped = next; // at the limit, or at the smallest zoom there is
        px = next;
      }
      const end = far(j, px, n, into);
      if (stopped === null) expect(end / start).toBeCloseTo(1, 6);
      else {
        limited++;
        expect(end / far(j, stopped, n, into)).toBeCloseTo(1, 6);
        expect(zoomStep(j, stopped, out)).toBeCloseTo(stopped, 12);
      }
      // "Fit": every card is within the width whenever that can be had without going beyond the limit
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
