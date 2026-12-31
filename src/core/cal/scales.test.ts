// The scales that a jump offers, and the zoom that it goes to.
import { describe, expect, it } from 'vitest';
import { newProject } from '../model';
import { systemOf } from './system';
import { TEMPLATES, standardCalendar } from './templates';
import { chooseTickScale, scaleAim, scalesOf } from './ticks';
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
