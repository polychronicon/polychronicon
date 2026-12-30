// What the timeline shows of years and eras: the marks on the line of years, the strip along it, and the tint behind the cards.
import { describe, expect, it } from 'vitest';
import { newProject } from '../model';
import { numbers } from '../testTimeline';
import { compile } from './engine';
import { axisRoom, ERA_COLORS, eraColor, eraRows, eraSpans, eraTints, freeEraColor } from './eraSpans';
import { systemOf } from './system';
import { blankDef, era, month } from './templates';
import { generateTicks, type TickScale } from './ticks';
import type { CalendarDef } from './types';

const calendar = (change: Partial<CalendarDef> = {}): CalendarDef => ({
  ...blankDef('Aldmoor', 'solar', { mode: 'year', items: [month('Thaw', 30), month('Highsun', 30), month('Frost', 30)], rules: [] }),
  yearZero: true,
  ...change,
});
const men = era('Age of Men', 'AM', 0, { end: 'never' });
const war = era('Great War', 'GW', 100, { end: { year: 110 } });
const reign = era('Reign', 'R', 105, { end: { year: 107 } });
const peace = era('Peace', 'P', 111, { end: { year: 120 } });

function marks(def: CalendarDef, from: number, to: number, scale: Partial<TickScale>) {
  const p = { ...newProject('T'), calendars: [def] };
  const eng = compile(def);
  return generateTicks(systemOf(p), def.id, eng.yearStart(from), eng.yearStart(to), { unit: 'year', step: 1, description: '', ...scale });
}

describe('the marks on the line of years', () => {
  it('stand at round years as the writer counts them', () => {
    const def = calendar({ yearOne: -2990, eras: [men] });
    const ticks = marks(def, 300, 520, { step: 100 });
    expect(ticks.map((t) => t.label)).toEqual(['3200', '3300', '3400', '3500', '3600']);
    expect(ticks.map((t) => compile(def).yearOf(t.day))).toEqual([209, 309, 409, 509, 609]);
    expect(ticks.filter((t) => t.major).map((t) => t.label)).toEqual(['3500']);
    expect(marks(def, 300, 340, { step: 25 }).map((t) => t.label)).toEqual(['3275', '3300', '3325', '3350']);
  });

  it('go from 100 BC to 1 without a year 0, and show every year one by one', () => {
    const def = calendar({ yearZero: false, yearOne: 11, beforeLabel: 'BC' });
    expect(marks(def, -140, 60, { step: 100 }).map((t) => t.label)).toEqual(['200 BC', '100 BC', '1', '100']);
    expect(marks(def, 8, 13, {}).map((t) => t.label)).toEqual(['4 BC', '3 BC', '2 BC', '1 BC', '1', '2', '3', '4']);
    expect(marks(def, 0, 13, { step: 2 }).map((t) => t.label)).toContain('2 BC');
  });

  it('have no era beside the year, also where a month or a day says it', () => {
    const def = calendar({ eras: [men], eraInDates: 'year' });
    expect(marks(def, 5, 6, { unit: 'month' })[0].label).toBe('Thaw 5');
    expect(marks(def, 5, 6, { unit: 'day' })[0].label).toBe('Thaw 5');
  });
});

describe('the strip', () => {
  const rows = (def: CalendarDef) => eraSpans(compile(def), -Infinity, Infinity).map((s) => [s.era?.name ?? null, s.row]);

  it('gives eras that overlap rows of their own, and uses a row again', () => {
    const def = calendar({ eras: [peace, men, reign, war] });
    expect(rows(def)).toEqual([['Age of Men', 0], ['Great War', 1], ['Reign', 2], ['Peace', 1]]);
    expect(eraRows(compile(def))).toBe(3);
    expect(axisRoom(compile(def))).toBe(36 + 3 * 16);
  });

  it('is as high for a part in view as for the whole calendar', () => {
    const eng = compile(calendar({ eras: [men, war, reign] }));
    const seen = eraSpans(eng, eng.yearStart(200), eng.yearStart(300));
    expect(seen.map((s) => s.era?.name)).toEqual(['Age of Men']);
    expect(eraRows(eng)).toBe(3);
    // a view that begins in the middle of the last day still shows it
    expect(eraSpans(eng, eng.yearStart(111) - 0.5, eng.yearStart(300)).map((s) => s.era?.name)).toEqual(['Age of Men', 'Great War']);
  });

  it('takes no room when it is off, or without eras', () => {
    expect(axisRoom(compile(calendar({ eras: [men, war], eraStrip: false })))).toBe(40);
    expect(axisRoom(compile(calendar()))).toBe(40);
  });

  it('shows a time without an era only when that is a mistake, and an era that ends before it starts not at all', () => {
    const eras = [war, era('Late', 'L', 115), era('Wrong', 'W', 300, { end: { year: 200 } })];
    expect(rows(calendar({ eras }))).toEqual([['Great War', 0], ['Late', 0]]);
    const eng = compile(calendar({ eras, eraGaps: false }));
    const gap = eraSpans(eng, -Infinity, Infinity).find((s) => !s.era)!;
    expect([eng.yearOf(gap.first), eng.yearOf(gap.last)]).toEqual([111, 114]);
  });

  it('stops where the calendar is not in use', () => {
    const eng = compile(calendar({ eras: [men, war], inUse: { from: { year: 105, item: 0, day: 1 }, until: { year: 200, item: 0, day: 1 } } }));
    expect(eraSpans(eng, -Infinity, Infinity).map((s) => [eng.yearOf(s.first), eng.yearOf(s.last)])).toEqual([[105, 200], [105, 110]]);
  });

  it('never puts two eras over each other, and leaves none out', () => {
    for (let seed = 1; seed < 200; seed++) {
      const n = numbers(seed);
      const eras = Array.from({ length: 1 + n(8) }, (_, i) => {
        const start = n(200);
        return era(`E${i}`, '', start, n(3) ? { end: { year: start + n(60) } } : n(2) ? { end: 'never' } : {});
      });
      const spans = eraSpans(compile(calendar({ eras })), -Infinity, Infinity);
      expect(new Set(spans.map((s) => s.era!.id)).size).toBe(eras.filter((e) => compile(calendar({ eras })).rangeOf(e.id)!.last >= compile(calendar({ eras })).rangeOf(e.id)!.first).length);
      for (const a of spans) for (const b of spans) if (a !== b && a.row === b.row) expect(a.last < b.first || b.last < a.first).toBe(true);
    }
  });
});

describe('the tint', () => {
  it('is that of the era that started last, day by day', () => {
    for (let seed = 1; seed < 100; seed++) {
      const n = numbers(seed);
      const eras = Array.from({ length: 1 + n(6) }, (_, i) => {
        const start = n(12);
        return era(`E${i}`, '', start, n(3) ? { end: { year: start + n(9) } } : {});
      });
      const eng = compile(calendar({ eras }));
      const from = eng.yearStart(n(8)) + 0.5;
      const to = from + 90 * n(12) + 40;
      const tints = eraTints(eng, from, to);
      for (let d = Math.floor(from); d <= to; d += 7) expect(tints.filter((t) => t.first <= d && d <= t.last).map((t) => t.era.name)).toEqual(eng.eraAt(d) ? [eng.eraAt(d)!.name] : []);
      // one piece for as long as it is the same era
      tints.slice(1).forEach((t, i) => expect(t.era === tints[i].era && t.first === tints[i].last + 1).toBe(false));
    }
  });
});

it('the tint is not that of an era that began on the same day and is over', () => {
  const eng = compile(calendar({ eras: [men, era('Regency', 'R', 0, { end: { year: 3 } })] }));
  expect(eraTints(eng, eng.yearStart(1), eng.yearStart(9)).map((t) => t.era.name)).toEqual(['Regency', 'Age of Men']);
  expect(eraTints(eng, eng.yearStart(6), eng.yearStart(9)).map((t) => t.era.name)).toEqual(['Age of Men']);
});

describe('the colours of eras', () => {
  it('come from the place in the list, until an era has its own', () => {
    const def = calendar({ eras: [men, { ...war, color: '#abc' }, peace] });
    expect(def.eras.map((e) => eraColor(def, e))).toEqual([ERA_COLORS[0], '#aabbcc', ERA_COLORS[2]]);
  });

  it('a new era gets the first one that no other has, and after eight they start again', () => {
    let def = calendar({ eras: [{ ...men, color: ERA_COLORS[1] }] });
    const got: string[] = [];
    for (let i = 0; i < 8; i++) {
      const color = freeEraColor(def);
      got.push(color);
      def = { ...def, eras: [...def.eras, era(`E${i}`, '', i, { color })] };
    }
    expect(got.slice(0, 7)).toEqual(ERA_COLORS.filter((c) => c !== ERA_COLORS[1]));
    expect(ERA_COLORS).toContain(got[7]);
    expect(new Set(ERA_COLORS).size).toBe(8);
  });
});
