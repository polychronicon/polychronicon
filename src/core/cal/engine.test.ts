import { describe, expect, it } from 'vitest';
import { compile } from './engine';
import { Counter } from './rules';
import { conditionCounter } from './structure';
import { blankDef, era, month, moon, rule, standardCalendar, TEMPLATES, week } from './templates';
import type { CalendarDef, LeapCondition } from './types';

const tpl = (id: string) => TEMPLATES.find((t) => t.id === id)!.build();

function jsDay(year: number, m: number, day: number): number {
  const d = new Date(0);
  d.setUTCFullYear(year, m, day);
  const o = new Date(0);
  o.setUTCFullYear(0, 0, 1);
  return Math.round((d.getTime() - o.getTime()) / 86400000);
}

describe('rule counters', () => {
  it('match brute force for random combinations of rules', () => {
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
    for (let trial = 0; trial < 150; trial++) {
      const kind = (['every', 'cycle', 'years'] as const)[rnd(3)];
      const c: LeapCondition = {
        kind,
        every: 1 + rnd(12),
        offset: rnd(9) - 4,
        except: rnd(2) ? [{ every: 2 + rnd(30), offset: rnd(5) }, { every: 3 + rnd(60), offset: 0 }] : [],
        positions: [1 + rnd(12), 1 + rnd(12), 1 + rnd(12)],
        years: [rnd(200) - 100, rnd(200) - 100, rnd(200) - 100],
        also: [],
        ...(rnd(3) === 0 ? { from: rnd(100) - 60 } : {}),
        ...(rnd(3) === 0 ? { until: rnd(100) - 20 } : {}),
      };
      const other = Counter.periodic(1 + rnd(5), (i) => i === 0);
      let counter = conditionCounter(c, () => Counter.all());
      if (rnd(2)) counter = counter.and(other);
      if (rnd(3) === 0) counter = counter.not();
      for (const [a, b] of [[-150, 150], [-37, 12], [5, 90]]) {
        let brute = 0;
        for (let y = a; y < b; y++) if (counter.fires(y)) brute++;
        expect(counter.count(a, b)).toBe(brute);
      }
    }
  });
});

describe('standard (Gregorian rules)', () => {
  const cal = compile(standardCalendar());
  it('matches JavaScript dates, including negative years', () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 2000; i++) {
      const year = Math.floor(rnd() * 8000) - 4000;
      const m = Math.floor(rnd() * 12);
      const day = 1 + Math.floor(rnd() * 28);
      const n = cal.toDay({ year, item: m, day });
      expect(n).toBe(jsDay(year, m, day));
      expect(cal.fromDay(n as number)).toMatchObject({ year, item: m, day });
    }
  });
  it('has the right leap years and weekdays', () => {
    expect(cal.yearLength(2024)).toBe(366);
    expect(cal.yearLength(1900)).toBe(365);
    expect(cal.yearLength(2000)).toBe(366);
    for (const [y, m, d] of [[2000, 0, 1], [1970, 0, 1], [-44, 2, 15], [2026, 11, 7]]) {
      const n = cal.toDay({ year: y, item: m, day: d }) as number;
      const js = new Date(0);
      js.setUTCFullYear(y, m, d);
      expect(cal.weekday(n)!.index).toBe((js.getUTCDay() + 6) % 7);
    }
  });
  it('agrees with Julian Day Numbers (1 Jan 1970 = JD 2440588; 15 Oct 1582 starts at JD 2299160.5)', () => {
    const a = cal.toDay({ year: 1970, item: 0, day: 1 }) as number;
    const b = cal.toDay({ year: 1582, item: 9, day: 15 }) as number;
    expect(a - b).toBe(2440588 - 2299161);
  });
});

describe('reform', () => {
  const cal = compile(tpl('reform'));
  it('skips from 4 October to 15 October 1582 and keeps the weekdays running', () => {
    expect(cal.ok).toBe(true);
    const a = cal.toDay({ year: 1582, item: 9, day: 4 }) as number;
    const b = cal.toDay({ year: 1582, item: 9, day: 15 }) as number;
    expect(b - a).toBe(1);
    expect(cal.toDay({ year: 1582, item: 9, day: 10 })).toMatch(/skipped/);
    expect(cal.weekday(a)!.name).toBe('Thursday');
    expect(cal.weekday(b)!.name).toBe('Friday');
    expect(cal.yearLength(1582)).toBe(355);
    const oct = cal.layout(1582).filter((l) => l.index === 9);
    expect(oct.map((l) => [l.firstDay, l.length])).toEqual([[1, 4], [15, 17]]);
    expect(cal.format(b)).toBe('15 October 1582');
  });
  it('matches the Gregorian calendar after the reform', () => {
    const std = compile(standardCalendar());
    const shift = (cal.toDay({ year: 1600, item: 0, day: 1 }) as number) - (std.toDay({ year: 1600, item: 0, day: 1 }) as number);
    for (const y of [1583, 1700, 1900, 2000, 2400])
      expect((cal.toDay({ year: y, item: 2, day: 1 }) as number) - (std.toDay({ year: y, item: 2, day: 1 }) as number)).toBe(shift);
    // and the Julian part lagged by 10 days in 1582
    const jul = (cal.toDay({ year: 1582, item: 9, day: 4 }) as number) - shift;
    expect((std.toDay({ year: 1582, item: 9, day: 14 }) as number) - jul).toBe(0);
  });
  it('round-trips across the reform', () => {
    const start = cal.yearStart(1500);
    for (let n = start; n < cal.yearStart(1700); n += 3) expect(cal.toDay(cal.fromDay(n))).toBe(n);
  });
});

describe('lunar and lunisolar', () => {
  it('tabular lunar: 354/355-day years, 10,631 days per 30 years', () => {
    const cal = compile(tpl('tabular-lunar'));
    expect(cal.yearStart(30) - cal.yearStart(0)).toBe(10631);
    expect(cal.yearLength(1)).toBe(354);
    expect(cal.yearLength(2)).toBe(355);
    expect(cal.avgYear).toBeCloseTo(354 + 11 / 30, 6);
  });
  it('moon months are 29 or 30 days and start on new moons', () => {
    const def = tpl('moon-lunar');
    const cal = compile(def);
    for (let y = -20; y < 20; y++)
      for (const l of cal.layout(y)) {
        expect([29, 30]).toContain(l.length);
        expect(cal.moonPhaseName(def.moons[0], l.start)).toBe('new');
      }
  });
  it('lunisolar: 235 months in 19 years', () => {
    const cal = compile(tpl('lunisolar'));
    let months = 0;
    for (let y = 0; y < 19; y++) months += cal.layout(y).length;
    expect(months).toBe(235);
    expect(cal.layout(3).length).toBe(13); // 3rd year of the cycle
    expect(cal.layout(2).length).toBe(12);
    expect(cal.avgYear).toBeCloseTo((235 / 19) * 29.530588, 6);
    for (let n = cal.yearStart(-40); n < cal.yearStart(40); n += 11) expect(cal.toDay(cal.fromDay(n))).toBe(n);
  });
});

describe('structures', () => {
  it('twelve-thirty: extra days at the end, week restarting each year', () => {
    const cal = compile(tpl('thirty'));
    expect(cal.yearLength(3)).toBe(366);
    expect(cal.yearLength(4)).toBe(365);
    const ny = cal.yearStart(10);
    expect(cal.weekday(ny)!.index).toBe(0);
    expect(cal.weekday(ny - 1)).not.toBeNull(); // extra days take part in the week
    expect(cal.format(ny + 40)).toBe('11 Month 2 X');
  });
  it('festival days between months pause the week, which restarts each month', () => {
    const def = tpl('festivals-between');
    const cal = compile(def);
    expect(cal.yearLength(0)).toBe(366);
    expect(cal.yearLength(1)).toBe(365);
    const lay = cal.layout(1);
    const fest = lay.find((l) => l.item.name === 'Deepwinter Feast')!;
    expect(cal.weekday(fest.start)).toBeNull();
    expect(cal.weekday(fest.start + 1)!.index).toBe(0);
    expect(cal.format(fest.start + 12)).toBe('2nd day of the second tenday of Month 2, 1');
    expect(cal.format(fest.start)).toBe('Deepwinter Feast 1');
  });
  it('leap months and leap festival days only exist when their rule fires', () => {
    const cal = compile(tpl('festivals-between'));
    expect(cal.layout(0).some((l) => l.item.name === 'Leap Festival')).toBe(true);
    expect(cal.layout(1).some((l) => l.item.name === 'Leap Festival')).toBe(false);
    expect(cal.toDay({ year: 1, item: cal.findItem('Leap Festival', 0), day: 1 })).toMatch(/doesn't occur/);
  });
  it('running count with interlocking cycles', () => {
    const def = tpl('count');
    const cal = compile(def);
    const n = cal.parseCount('9.12.11.5.18') as number;
    expect(n).toBe(9 * 144000 + 12 * 7200 + 11 * 360 + 5 * 20 + 18);
    expect(cal.format(n)).toBe('9.12.11.5.18');
    expect(cal.parseCount('1.20.0.0.0')).toMatch(/between 0 and 19/);
    const sacred = def.cycles[0];
    const seen = new Set<string>();
    for (let d = 0; d < 260; d++) seen.add(cal.cycleValue(sacred, d));
    expect(seen.size).toBe(260);
    expect(cal.cycleValue(sacred, 260)).toBe(cal.cycleValue(sacred, 0));
    expect(cal.cycleValue(def.cycles[1], 360)).toBe('0 Nameless Days');
  });
});

describe('years and eras', () => {
  const make = (f: (c: CalendarDef) => void) => {
    const c = blankDef('T', 'solar', { mode: 'year', items: [month('A', 10), month('B', 10)], rules: [] });
    c.week = week(['x', 'y', 'z']);
    f(c);
    return compile(c);
  };
  it('no year zero: the year before 1 is 1 BC', () => {
    const cal = make((c) => ((c.yearZero = false), (c.beforeLabel = 'BC')));
    expect(cal.yearLabelOfYear(1)).toBe('1');
    expect(cal.yearLabelOfYear(0)).toBe('1 BC');
    expect(cal.yearLabelOfYear(-9)).toBe('10 BC');
  });
  it('eras starting mid-year, counting by calendar year or by anniversary, and counting down', () => {
    const cal = make((c) => {
      c.eras = [
        era('Before', 'BF', null, { direction: 'down' }),
        era('Reign', 'R', 100, { start: { year: 100, item: 1, day: 5 } }),
        era('Second Reign', 'SR', 200, { start: { year: 200, item: 1, day: 5 }, mode: 'anniversary' }),
      ];
    });
    const day = (y: number, i: number, d: number) => cal.toDay({ year: y, item: i, day: d }) as number;
    const inEra = (n: number) => cal.eraYearLabel(cal.eraAt(n)!, n);
    expect(inEra(day(99, 0, 1))).toBe('2 BF');
    expect(inEra(day(100, 1, 4))).toBe('1 BF');
    expect(inEra(day(100, 1, 5))).toBe('1 R');
    expect(inEra(day(101, 0, 1))).toBe('2 R');
    expect(inEra(day(200, 1, 5))).toBe('1 SR');
    expect(inEra(day(201, 0, 1))).toBe('1 SR');
    expect(inEra(day(201, 1, 5))).toBe('2 SR');
    const sr = cal.sortedEras()[2];
    expect(cal.absoluteYear(sr, 2, 0, 3)).toBe(202);
    expect(cal.absoluteYear(cal.sortedEras()[0], 1)).toBe(100);
  });
  it('roman numerals and named years', () => {
    const cal = make((c) => {
      c.yearStyle = 'roman';
      c.yearNames = [{ year: 5, name: 'Year of the Hawk' }];
    });
    expect(cal.yearLabelOfYear(14)).toBe('XIV');
    const named = make((c) => ((c.yearStyle = 'name'), (c.yearNames = [{ year: 5, name: 'Year of the Hawk' }])));
    expect(named.yearLabelOfYear(5)).toBe('Year of the Hawk');
    expect(named.yearLabelOfYear(6)).toBe('6');
  });
  it('in-use range blanks dates outside it', () => {
    const cal = make((c) => (c.inUse = { from: { year: 10, item: 0, day: 1 } }));
    expect(cal.format(cal.yearStart(9))).toBe('—');
    expect(cal.format(cal.yearStart(10))).toBe('1 A 10');
  });
});

describe('moons, seasons, festivals, time', () => {
  it('erratic moons stay in order and stay near their average', () => {
    const m = moon('Wild', 30, 0, { erratic: 0.6, seed: 3 });
    const c = blankDef('T', 'solar', { mode: 'year', items: [month('A', 360)], rules: [] });
    c.moons = [m];
    const cal = compile(c);
    let prev = cal.moonPhase(m, 0);
    let news = 0;
    for (let d = 1; d < 3000; d++) {
      const p = cal.moonPhase(m, d);
      if (p < prev) news++;
      prev = p;
    }
    expect(news).toBeGreaterThan(95);
    expect(news).toBeLessThan(105);
  });
  it('festivals by date, by weekday and by moon; seasons; time of day', () => {
    const c = blankDef('T', 'solar', { mode: 'year', items: [month('A', 30), month('B', 30)], rules: [] });
    c.week = week(['Mo', 'Tu', 'We', 'Th', 'Fr']);
    const mo = moon('Moon', 20, 3);
    c.moons = [mo];
    c.festivals = [
      { id: 'f1', name: 'Fair', rule: { kind: 'date', item: 1, day: 3 }, every: 2, offset: 0 },
      { id: 'f2', name: 'Last Fr', rule: { kind: 'weekday', item: 0, weekday: 4, nth: -1 }, every: 1, offset: 0 },
      { id: 'f3', name: 'Full', rule: { kind: 'moon', moon: mo.id, phase: 'full', item: 0, day: 1 }, every: 1, offset: 0 },
    ];
    c.seasons = [
      { id: 's1', name: 'Wet', start: { item: 0, day: 1 }, startFraction: 0 },
      { id: 's2', name: 'Dry', start: { item: 1, day: 10 }, startFraction: 0.5 },
    ];
    c.time = { hours: 20, minutes: 100, scheme: 'daynight', hourNames: [] };
    const cal = compile(c);
    expect(cal.festivalsOn(cal.toDay({ year: 2, item: 1, day: 3 }) as number).map((f) => f.name)).toEqual(['Fair']);
    expect(cal.festivalsOn(cal.toDay({ year: 3, item: 1, day: 3 }) as number)).toEqual([]);
    expect(cal.festivalsOn(cal.toDay({ year: 0, item: 0, day: 30 }) as number).map((f) => f.name)).toContain('Last Fr');
    expect(cal.festivalsOn(13).map((f) => f.name)).toContain('Full');
    expect(cal.season(cal.toDay({ year: 1, item: 1, day: 9 }) as number)!.name).toBe('Wet');
    expect(cal.season(cal.toDay({ year: 1, item: 1, day: 10 }) as number)!.name).toBe('Dry');
    expect(cal.formatTime(0.5)).toBe('1st hour of the night');
    expect(cal.formatTime(0.125)).toBe('3rd hour of the day, minute 50');
  });
  it('a month with its own week; rules with "only when" and lists', () => {
    const c = blankDef('T', 'solar', { mode: 'year', items: [], rules: [] });
    const a = month('A', 12, { week: ['p', 'q', 'r', 's'] });
    const b = month('B', 20);
    const r1 = rule('Every 5', { every: 5, effects: [] });
    const r2 = rule('Every 4 when also every 5', { every: 4, also: [r1.id], effects: [{ item: b.id, days: 1 }] });
    const r3 = rule('Decree', { kind: 'years', years: [7], effects: [{ item: b.id, days: 3 }] });
    c.structure = { mode: 'year', items: [a, b], rules: [r1, r2, r3] };
    c.week = week(['x', 'y', 'z']);
    const cal = compile(c);
    expect(cal.weekday(cal.yearStart(3) + 5)!.name).toBe('q');
    expect(cal.yearLength(20)).toBe(33);
    expect(cal.yearLength(40)).toBe(33);
    expect(cal.yearLength(10)).toBe(32);
    expect(cal.yearLength(7)).toBe(35);
    expect(cal.rulesFiring(20)).toEqual(['Every 5', 'Every 4 when also every 5']);
  });
  it('reports circular rules and broken references instead of crashing', () => {
    const c = blankDef('T', 'solar', { mode: 'year', items: [month('A', 10)], rules: [] });
    const r1 = rule('One', { every: 2 });
    const r2 = rule('Two', { every: 3, also: [r1.id] });
    r1.also = [r2.id];
    c.structure.rules = [r1, r2];
    expect(compile(c).errors.join(' ')).toMatch(/depends on itself/);
  });
});

describe('moon events', () => {
  it('marks exactly one new and one full moon per cycle', () => {
    const m = moon('M', 29.530588, 3.2);
    const c = blankDef('T', 'solar', { mode: 'year', items: [month('A', 400)], rules: [] });
    c.moons = [m];
    const cal = compile(c);
    let news = 0;
    let fulls = 0;
    for (let d = 0; d < 2953; d++) {
      const e = cal.moonEvent(m, d);
      if (e === 'new') news++;
      if (e === 'full') fulls++;
    }
    expect(news).toBe(100);
    expect(fulls).toBe(100);
  });
});
