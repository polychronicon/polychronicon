// The scales that a jump offers, and the zoom that it goes to.
import { describe, expect, it } from 'vitest';
import { CARD_W, makeTimeScale } from '../layout';
import { shownLayout } from '../places';
import { timeline } from '../testTimeline';
import { newProject } from '../model';
import { systemOf } from './system';
import { TEMPLATES, standardCalendar } from './templates';
import { chooseTickScale, hasZoom, scaleAim, scalesOf, zoomForScale, zoomOfLevel } from './ticks';
import type { CalendarDef } from './types';

const engineOf = (cal: CalendarDef) => systemOf({ ...newProject('t'), calendars: [cal] }).engine(cal.id)!;
const [MIN, MAX] = [1e-7, 300];

describe('scalesOf', () => {
  const eng = engineOf(standardCalendar());
  const scales = scalesOf(eng, MIN, MAX);

  it('names every scale from days to millennia, the closest first', () => {
    expect(scales.map((s) => s.name)).toEqual(['Days', 'Months', 'Years', '2 years', '5 years', 'Decades', 'Centuries', 'Millennia']);
  });

  it('aims at a zoom that the axis writes under that name, with the closest marks', () => {
    const marks = scales.map((s) => chooseTickScale(eng, scaleAim(s)));
    expect(marks.map((m) => m.description)).toEqual(scales.map((s) => s.name));
    expect(marks.slice(5).map((m) => m.step)).toEqual([10, 100, 1000]);
  });

  it('leaves out what is beyond the closest or the widest zoom', () => {
    expect(scalesOf(eng, 0.03, 1).map((s) => s.name)).toEqual(['Years', '2 years', '5 years', 'Decades']);
  });

  it('works with every template, and with a calendar that only counts', () => {
    for (const t of TEMPLATES) {
      const own = engineOf(t.build());
      const list = scalesOf(own, MIN, MAX);
      expect(list.length, t.id).toBeGreaterThan(2);
      expect(list.map((s) => chooseTickScale(own, scaleAim(s)).description), t.id).toEqual(list.map((s) => s.name));
    }
  });
});

describe('zoomForScale', () => {
  const eng = engineOf(standardCalendar());
  const scales = scalesOf(eng, MIN, MAX);
  const stop = (name: string) => scales.find((s) => s.name === name)!;
  // two dates ten years apart: the compact scale keeps them at least 256 px apart
  const compact = (day: number) => (zoom: number) => makeTimeScale([0, 3650], zoom, 'compact').localPx(day);
  const name = (px: number) => chooseTickScale(eng, px).description;

  it('finds the zoom of a stretch of the compact scale', () => {
    const zoom = zoomForScale(compact(100), stop('Years'), MIN, MAX)!;
    expect(compact(100)(zoom)).toBeCloseTo(scaleAim(stop('Years')), 6);
    expect(zoom).toBeGreaterThan(scaleAim(stop('Years'))); // shortened, so zoomed further in than the true scale
  });

  it('outside the dates the zoom is the scale itself', () => {
    expect(zoomForScale(compact(-100), stop('Decades'), MIN, MAX)).toBeCloseTo(scaleAim(stop('Decades')), 9);
  });

  it('gives none where the stretch cannot show the scale', () => {
    expect(zoomForScale(compact(100), stop('Centuries'), MIN, MAX)).toBeNull();
    expect(zoomForScale(compact(100), stop('Days'), MIN, MAX)).toBeNull();
    expect(zoomForScale(compact(100), stop('Years'), MIN, MAX)).not.toBeNull();
  });

  it('keeps the zoom where a stretch is as narrow as it can be, not at the far end', () => {
    // 256 px for 3 days: days is all it can show, and the rest of the line is not zoomed out further than needed
    const narrow = (zoom: number) => makeTimeScale([0, 3, 4000], zoom, 'compact').localPx(1);
    const zoom = zoomForScale(narrow, stop('Days'), MIN, MAX)!;
    expect(name(narrow(zoom))).toBe('Days');
    expect(zoom).toBeGreaterThan(1);
  });

  // The middle of a card can pass from a short stretch into a long one when the zoom grows, so the scale there can fall
  it.each([
    ['an undated card', { c0: 1814, c1: null, c2: 2, c3: 3, c4: null, c5: 4001 }, ['c0>c1', 'c2>c0', 'c3>c0', 'c2>c4'], 'c4', 0.6847, false],
    ['a card wider than the stretch after its date', { c0: 3213, c1: 433, c2: 3130, c3: null }, ['c1>c0', 'c2>c0'], 'c2', 0.5201, true],
  ] as const)('ends on the scale that was picked, at %s', (_, years, links, card, view, autoLayout) => {
    const p = timeline(years, [...links]);
    const sys = systemOf(p);
    const axis = sys.engine(sys.pick(p.view.calendar))!;
    const at = (px: number) => {
      const to = shownLayout({ ...p, view: { ...p.view, autoLayout } }, { pxPerDay: px, xOnly: true });
      return to.scale.localPx(to.scale.xToDay(to.pos.get(card)!.x + CARD_W / 2)) * view;
    };
    for (const s of scalesOf(axis, MIN * view, MAX * view)) {
      const zoom = zoomForScale(at, s, MIN, MAX);
      expect(hasZoom(at, s, MIN, MAX), s.name).toBe(zoom !== null);
      if (zoom !== null) expect(chooseTickScale(axis, at(zoom)).description, s.name).toBe(s.name);
    }
  });
});

describe('zoomOfLevel', () => {
  const eng = engineOf(standardCalendar());
  const year = 365.2425;
  const name = (px: number) => chooseTickScale(eng, px).description;

  it('keeps the zoom when the whole line reads that level already', () => {
    expect(name(1 / year)).toBe('Centuries');
    expect(zoomOfLevel(eng, 1 / year, 1.3 / year, 1, MIN, MAX)).toBe(1 / year);
  });

  it('goes to the level that was read, as a jump there does, also with the view itself zoomed', () => {
    for (const view of [1, 0.7]) {
      const zoom = zoomOfLevel(eng, 1 / year, 3, view, MIN, MAX); // 3 px a day under the card: months
      expect(name(zoom * view), `${view}`).toBe('Months');
      expect(name(zoomOfLevel(eng, 3, 1 / year, view, MIN, MAX) * view), `${view}`).toBe('Centuries');
    }
  });
});
