// The scales that a jump offers, and the zoom that it goes to.
import { describe, expect, it } from 'vitest';
import { makeTimeScale } from '../layout';
import { newProject } from '../model';
import { systemOf } from './system';
import { TEMPLATES, standardCalendar } from './templates';
import { chooseTickScale, scaleAim, scalesOf, zoomForScale } from './ticks';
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
});
