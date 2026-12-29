// Ready-made starting points. Names are generic; the shapes come from real calendars
// (Gregorian / Julian leap rules and the 1582 reform, 12×30 months with extra days,
// a tabular lunar year with 11 leap days in 30 years, a 19-year lunisolar cycle, a
// nested running count with interlocking day cycles).

import { makeId } from '../id';
import type { CalendarDef, CalendarKind, Cycle, Era, LeapRule, Moon, Structure, Week, YearItem } from './types';
import { DEFAULT_FORMATS } from './types';

export const GREGORIAN_MONTHS: [string, number][] = [
  ['January', 31], ['February', 28], ['March', 31], ['April', 30], ['May', 31], ['June', 30],
  ['July', 31], ['August', 31], ['September', 30], ['October', 31], ['November', 30], ['December', 31],
];
export const ENGLISH_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function month(name: string, days: number, extra: Partial<YearItem> = {}): YearItem {
  return { id: makeId('i'), kind: 'month', name, days, ...extra };
}
export function festivalDays(name: string, days = 1, extra: Partial<YearItem> = {}): YearItem {
  return { id: makeId('i'), kind: 'intercalary', name, days, ...extra };
}
export function rule(name: string, r: Partial<LeapRule> = {}): LeapRule {
  return { id: makeId('r'), name, kind: 'every', every: 4, offset: 0, except: [], positions: [], years: [], also: [], effects: [], ...r };
}
export function week(names: string[], extra: Partial<Week> = {}): Week {
  return { name: 'week', names, length: names.length || 7, reset: 'never', offset: 0, ...extra };
}
export function era(name: string, abbr: string, startYear: number | null, extra: Partial<Era> = {}): Era {
  return { id: makeId('a'), name, abbr, start: startYear === null ? null : { year: startYear }, firstYear: 1, direction: 'up', mode: 'calendar', ...extra };
}
export function moon(name: string, cycle: number, offset: number, extra: Partial<Moon> = {}): Moon {
  return { id: makeId('o'), name, cycle, offset, ...extra };
}

export function blankDef(name: string, kind: CalendarKind = 'custom', structure?: Structure): CalendarDef {
  return {
    id: makeId('c'),
    name,
    kind,
    structure: structure ?? { mode: 'year', items: [], rules: [] },
    reforms: [],
    week: week([], { length: 7 }),
    cycles: [],
    yearZero: true,
    beforeLabel: '',
    yearStyle: 'number',
    eraPosition: 'after',
    eras: [],
    yearNames: [],
    moons: [],
    seasonMode: 'calendar',
    solarOffset: 0,
    seasons: [],
    festivals: [],
    time: { hours: 24, minutes: 60, scheme: 'equal', hourNames: [] },
    formats: { ...DEFAULT_FORMATS, intercalary: '{d?} {M} {Y}' },
    inUse: {},
  };
}

function gregorianStructure(): Structure {
  const items = GREGORIAN_MONTHS.map(([n, d]) => month(n, d, { short: n.slice(0, 3) }));
  const leap = rule('Leap day', { every: 4, except: [{ every: 100, offset: 0 }, { every: 400, offset: 0 }], effects: [{ item: items[1].id, days: 1 }] });
  return { mode: 'year', items, rules: [leap] };
}

function julianStructure(): Structure {
  const items = GREGORIAN_MONTHS.map(([n, d]) => month(n, d, { short: n.slice(0, 3) }));
  return { mode: 'year', items, rules: [rule('Leap day', { every: 4, effects: [{ item: items[1].id, days: 1 }] })] };
}

/** The default calendar for new projects: Gregorian rules, run backwards before 1582. */
export function standardCalendar(): CalendarDef {
  const c = blankDef('Standard', 'solar', gregorianStructure());
  c.week = week(ENGLISH_WEEKDAYS, { offset: 5 }); // 1 January of year 0 falls on a Saturday
  c.moons = [moon('Moon', 29.530588, 5, { color: '#d9d4c7' })];
  c.solarYear = 365.2422;
  return c;
}

export interface Template {
  id: string;
  label: string;
  kind: CalendarKind;
  description: string;
  build: () => CalendarDef;
}

const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${i + 1}`);

export const TEMPLATES: Template[] = [
  {
    id: 'gregorian',
    label: 'Solar · Gregorian-style',
    kind: 'solar',
    description: '12 months of 28–31 days. A leap day every 4 years, except every 100, but still every 400.',
    build: () => {
      const c = standardCalendar();
      c.name = 'Solar calendar';
      c.id = makeId('c');
      c.yearZero = false;
      c.beforeLabel = 'BC';
      return c;
    },
  },
  {
    id: 'julian',
    label: 'Solar · Julian-style',
    kind: 'solar',
    description: '12 months of 28–31 days and a leap day every 4 years, no exceptions. Slowly drifts against the sun.',
    build: () => {
      const c = blankDef('Julian-style calendar', 'solar', julianStructure());
      c.week = week(ENGLISH_WEEKDAYS, { offset: 5 });
      c.solarYear = 365.2422;
      c.yearZero = false;
      c.beforeLabel = 'BC';
      return c;
    },
  },
  {
    id: 'reform',
    label: 'Solar with a reform',
    kind: 'solar',
    description: 'Julian-style rules until a reform, then Gregorian-style ones. Shown here as in 1582: 4 October is followed by 15 October.',
    build: () => {
      const c = blankDef('Reformed calendar', 'solar', julianStructure());
      c.week = week(ENGLISH_WEEKDAYS, { offset: 3 });
      c.yearZero = false;
      c.beforeLabel = 'BC';
      c.solarYear = 365.2422;
      c.reforms = [{ id: makeId('f'), name: 'The reform', after: { year: 1582, item: 9, day: 4 }, from: { year: 1582, item: 9, day: 15 }, structure: gregorianStructure() }];
      return c;
    },
  },
  {
    id: 'thirty',
    label: 'Twelve 30-day months + extra days',
    kind: 'solar',
    description: '12 months of 30 days, then 5 extra days at the end of the year (6 in leap years). 10-day weeks restart every year.',
    build: () => {
      const items = numbered('Month', 12).map((n) => month(n, 30));
      const extra = festivalDays('Extra Days', 5, { inWeek: true });
      items.push(extra);
      const leap = rule('Leap day', { every: 4, offset: 3, effects: [{ item: extra.id, days: 1 }] });
      const c = blankDef('Twelve-thirty calendar', 'solar', { mode: 'year', items, rules: [leap] });
      c.week = week(['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'].map((d) => `${d}day`), { name: 'decade', reset: 'year' });
      c.yearStyle = 'roman';
      c.solarYear = 365.2422;
      c.yearZero = false;
      return c;
    },
  },
  {
    id: 'festivals-between',
    label: 'Festival days between months',
    kind: 'solar',
    description: '12 months of 30 days with single festival days between some months, outside the 10-day week, plus a leap festival every 4 years.',
    build: () => {
      const names = numbered('Month', 12);
      const items: YearItem[] = [];
      const after = new Map([[1, 'Deepwinter Feast'], [4, 'Thaw Feast'], [7, 'Highsun Feast'], [9, 'Reaping Feast'], [11, 'Lantern Night']]);
      let leap: LeapRule | null = null;
      names.forEach((n, i) => {
        items.push(month(n, 30));
        const f = after.get(i + 1);
        if (f) items.push(festivalDays(f));
        if (i + 1 === 7) {
          leap = rule('Leap festival', { every: 4 });
          items.push(festivalDays('Leap Festival', 1, { when: { rule: leap.id } }));
        }
      });
      const c = blankDef('Festival calendar', 'solar', { mode: 'year', items, rules: [leap!] });
      c.week = week([], { name: 'tenday', length: 10, reset: 'month' });
      c.formats = { ...c.formats, date: '{wd} day of the {wk} {W} of {M}, {Y}' };
      c.solarYear = 365.25;
      return c;
    },
  },
  {
    id: 'seasons',
    label: 'Three seasons + days outside the year',
    kind: 'solar',
    description: '3 seasons of 4 months, every month 30 days, then 5 days that belong to no month. No leap days, so it drifts against the sun.',
    build: () => {
      const items: YearItem[] = [];
      ['First Season', 'Second Season', 'Third Season'].forEach((g, gi) => {
        for (let i = 0; i < 4; i++) items.push(month(`Month ${gi * 4 + i + 1}`, 30, { group: g }));
      });
      items.push(festivalDays('Days upon the Year', 5));
      const c = blankDef('Three-season calendar', 'solar', { mode: 'year', items, rules: [] });
      c.week = week([], { name: 'week', length: 10, reset: 'month' });
      c.solarYear = 365.2422;
      return c;
    },
  },
  {
    id: 'tabular-lunar',
    label: 'Lunar · by rule',
    kind: 'lunar',
    description: '12 months alternating 30 and 29 days (354 days). The last month gains a day in 11 years of every 30, so months keep pace with the moon.',
    build: () => {
      const items = numbered('Month', 12).map((n, i) => month(n, i % 2 === 0 ? 30 : 29));
      const leap = rule('Long year', { kind: 'cycle', every: 30, offset: 0, positions: [2, 5, 7, 10, 13, 16, 18, 21, 24, 26, 29], effects: [{ item: items[11].id, days: 1 }] });
      const c = blankDef('Lunar calendar', 'lunar', { mode: 'year', items, rules: [leap] });
      c.week = week(['First day', 'Second day', 'Third day', 'Fourth day', 'Fifth day', 'Sixth day', 'Seventh day']);
      c.moons = [moon('Moon', 29.530588, 0, { color: '#d9d4c7' })];
      c.solarYear = 365.2422;
      return c;
    },
  },
  {
    id: 'moon-lunar',
    label: 'Lunar · following the moon',
    kind: 'lunar',
    description: 'Every month starts at a new moon, so months are 29 or 30 days as the moon decides. 12 months a year; the year drifts through the seasons.',
    build: () => {
      const m = moon('Moon', 29.530588, 0, { color: '#d9d4c7' });
      const items = numbered('Moon', 12).map((n) => month(n, 30));
      const c = blankDef('Moon calendar', 'lunar', { mode: 'moon', items, rules: [], moon: m.id, lunationOffset: 0 });
      c.moons = [m];
      c.week = week(['First day', 'Second day', 'Third day', 'Fourth day', 'Fifth day', 'Sixth day', 'Seventh day']);
      c.solarYear = 365.2422;
      return c;
    },
  },
  {
    id: 'lunisolar',
    label: 'Lunisolar',
    kind: 'lunisolar',
    description: 'Months follow the moon; a 13th month is added in years 3, 6, 8, 11, 14, 17 and 19 of every 19, keeping the year in step with the sun.',
    build: () => {
      const m = moon('Moon', 29.530588, 0, { color: '#d9d4c7' });
      const leap = rule('Leap month', { kind: 'cycle', every: 19, offset: 0, positions: [3, 6, 8, 11, 14, 17, 19] });
      const items = numbered('Moon', 12).map((n) => month(n, 30));
      items.push(month('Leap Moon', 30, { when: { rule: leap.id } }));
      const c = blankDef('Lunisolar calendar', 'lunisolar', { mode: 'moon', items, rules: [leap], moon: m.id, lunationOffset: 0 });
      c.moons = [m];
      c.week = week(['First day', 'Second day', 'Third day', 'Fourth day', 'Fifth day', 'Sixth day', 'Seventh day']);
      c.solarYear = 365.2422;
      return c;
    },
  },
  {
    id: 'count',
    label: 'Running count + day cycles',
    kind: 'count',
    description: 'No years: days counted in nested units (20 days, 18 of those, 20, 20), with a 13 × 20 day cycle and a 365-day cycle of 18 × 20 + 5 alongside.',
    build: () => {
      const c = blankDef('Long count', 'count', {
        mode: 'count',
        items: [],
        rules: [],
        units: [
          { name: 'day', size: 1 },
          { name: 'score', size: 20 },
          { name: 'term', size: 18 },
          { name: 'age', size: 20 },
          { name: 'great age', size: 20 },
        ],
      });
      const sacred: Cycle = {
        id: makeId('y'), name: 'Sacred count', unit: 'day', type: 'wheels', reset: 'never', offset: 0, segFirst: 0, segments: [],
        wheels: [
          { length: 13, first: 1, offset: 0 },
          { length: 20, first: 1, offset: 0, names: numbered('Sign', 20) },
        ],
      };
      const vague: Cycle = {
        id: makeId('y'), name: 'Vague year', unit: 'day', type: 'segments', reset: 'never', offset: 0, segFirst: 0, wheels: [],
        segments: [...numbered('Month', 18).map((name) => ({ name, days: 20 })), { name: 'Nameless Days', days: 5 }],
      };
      c.cycles = [sacred, vague];
      c.week = week([], { length: 0 });
      return c;
    },
  },
  {
    id: 'blank',
    label: 'Blank',
    kind: 'custom',
    description: 'One 30-day month and a 7-day week. Build everything yourself.',
    build: () => {
      const c = blankDef('New calendar', 'custom', { mode: 'year', items: [month('Month 1', 30)], rules: [] });
      return c;
    },
  },
];

/** A fresh copy of a calendar with new ids everywhere (keeps internal references intact). */
export function duplicateDef(def: CalendarDef, name = `${def.name} (copy)`): CalendarDef {
  const map = new Map<string, string>();
  const re = (id: string, prefix: string) => {
    if (!map.has(id)) map.set(id, makeId(prefix));
    return map.get(id)!;
  };
  const copy: CalendarDef = JSON.parse(JSON.stringify(def));
  copy.id = makeId('c');
  copy.name = name;
  delete copy.erasAtFirst; // no date is written in it yet
  const fixStructure = (s: Structure) => {
    for (const r of s.rules) r.id = re(r.id, 'r');
    for (const it of s.items) it.id = re(it.id, 'i');
    for (const r of s.rules) {
      r.also = r.also.map((a) => re(a, 'r'));
      r.effects = r.effects.map((e) => ({ ...e, item: re(e.item, 'i') }));
    }
    for (const it of s.items) if (it.when) it.when = { ...it.when, rule: re(it.when.rule, 'r') };
  };
  for (const m of copy.moons) m.id = re(m.id, 'o');
  fixStructure(copy.structure);
  if (copy.structure.moon) copy.structure.moon = re(copy.structure.moon, 'o');
  for (const f of copy.reforms) {
    f.id = makeId('f');
    fixStructure(f.structure);
    if (f.structure.moon) f.structure.moon = re(f.structure.moon, 'o');
  }
  for (const e of copy.eras) e.id = makeId('a');
  for (const c of copy.cycles) c.id = makeId('y');
  for (const s of copy.seasons) s.id = makeId('s');
  for (const f of copy.festivals) {
    f.id = makeId('v');
    if (f.rule.kind === 'moon') f.rule = { ...f.rule, moon: re(f.rule.moon, 'o') };
  }
  return copy;
}
