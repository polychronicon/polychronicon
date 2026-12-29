// Reading calendars written by earlier versions, and cleaning up anything read from disk.

import { makeId } from '../id';
import { blankDef, era, month, moon, rule, standardCalendar, week } from './templates';
import type { CalendarDef, Era, Structure } from './types';
import { DEFAULT_FORMATS } from './types';

/** v0.1–v0.4 kept one calendar: months, weekdays, additive leap rules, eras by year, moons. */
export function migrateV1Calendar(old: any): CalendarDef {
  if (!old || !Array.isArray(old.months)) return standardCalendar();
  const items = old.months.map((m: any) => month(String(m?.name ?? 'Month'), Math.max(0, Math.floor(Number(m?.days) || 0))));
  const rules = (Array.isArray(old.leapRules) ? old.leapRules : []).map((r: any, i: number) =>
    rule(String(r?.name || `Rule ${i + 1}`), {
      every: Math.max(1, Math.floor(Number(r?.every) || 1)),
      offset: Math.floor(Number(r?.offset) || 0),
      effects: items[r?.month] ? [{ item: items[r.month].id, days: Math.floor(Number(r?.extraDays) || 0) }] : [],
    }),
  );
  const c = blankDef(String(old.name || 'Calendar'), 'solar', { mode: 'year', items, rules });
  const names = Array.isArray(old.weekdays) ? old.weekdays.map(String) : [];
  c.week = week(names, { offset: Math.floor(Number(old.weekdayOffset) || 0), length: names.length });
  c.eras = (Array.isArray(old.eras) ? old.eras : []).map((e: any) => era(String(e?.name ?? 'Era'), String(e?.abbr ?? ''), Math.floor(Number(e?.startYear) || 0)));
  c.moons = (Array.isArray(old.moons) ? old.moons : []).map((m: any) =>
    moon(String(m?.name ?? 'Moon'), Number(m?.cycle) || 0, Number(m?.offset) || 0, m?.color ? { color: String(m.color) } : {}),
  );
  c.yearZero = true;
  c.formats = { ...DEFAULT_FORMATS };
  return c;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const int = (v: unknown, d: number) => Math.floor(num(v, d));
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const arr = <T>(v: unknown, f: (x: any) => T): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map(f) : []);
const parts = (p: any) => (p && typeof p === 'object' ? { year: int(p.year, 0), item: int(p.item, 0), day: int(p.day, 1) } : undefined);

const startOf = (s: any) => ({ year: int(s.year, 0), ...(typeof s.item === 'number' ? { item: int(s.item, 0) } : {}), ...(typeof s.day === 'number' ? { day: int(s.day, 1) } : {}) });

const cleanEra = (e: any): Era => ({
  id: str(e.id) || makeId('a'),
  name: str(e.name, 'Era'),
  abbr: str(e.abbr),
  start: e.start && typeof e.start === 'object' ? startOf(e.start) : null,
  firstYear: int(e.firstYear, 1),
  direction: e.direction === 'down' ? 'down' : 'up',
  mode: e.mode === 'anniversary' ? 'anniversary' : 'calendar',
  ...(e.end === 'never' ? { end: 'never' as const } : typeof e.end?.year === 'number' ? { end: startOf(e.end) } : {}),
  ...(/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(str(e.color)) ? { color: str(e.color) } : {}),
});

/** What version 1.0.1 knows of an era. Only that decides how a saved date is read. */
export function eraAsAtFirst(e: Era): Era {
  const { end, color, ...rest } = cleanEra(e);
  return rest;
}

function cleanStructure(s: any): Structure {
  const mode = s?.mode === 'moon' || s?.mode === 'count' ? s.mode : 'year';
  const out: Structure = {
    mode,
    items: arr(s?.items, (it) => ({
      id: str(it.id) || makeId('i'),
      kind: it.kind === 'intercalary' ? 'intercalary' : 'month',
      name: str(it.name, 'Month'),
      ...(it.short ? { short: str(it.short) } : {}),
      days: Math.max(0, int(it.days, 30)),
      ...(it.color ? { color: str(it.color) } : {}),
      ...(it.group ? { group: str(it.group) } : {}),
      ...(it.inWeek ? { inWeek: true } : {}),
      ...(it.when?.rule ? { when: { rule: str(it.when.rule), ...(it.when.not ? { not: true } : {}) } } : {}),
      ...(Array.isArray(it.week) && it.week.length ? { week: it.week.map(String) } : {}),
    })),
    rules: arr(s?.rules, (r) => ({
      id: str(r.id) || makeId('r'),
      name: str(r.name, 'Rule'),
      kind: r.kind === 'cycle' || r.kind === 'years' ? r.kind : 'every',
      every: int(r.every, 4),
      offset: int(r.offset, 0),
      except: arr(r.except, (e) => ({ every: int(e.every, 100), offset: int(e.offset, 0) })),
      positions: Array.isArray(r.positions) ? r.positions.map((x: unknown) => int(x, 0)) : [],
      years: Array.isArray(r.years) ? r.years.map((x: unknown) => int(x, 0)) : [],
      ...(typeof r.from === 'number' ? { from: int(r.from, 0) } : {}),
      ...(typeof r.until === 'number' ? { until: int(r.until, 0) } : {}),
      also: Array.isArray(r.also) ? r.also.map(String) : [],
      effects: arr(r.effects, (e) => ({ item: str(e.item), days: int(e.days, 0) })),
    })),
  };
  if (mode === 'moon') {
    out.moon = str(s.moon);
    out.lunationOffset = int(s.lunationOffset, 0);
  }
  if (mode === 'count') out.units = arr(s.units, (u) => ({ name: str(u.name, 'unit'), size: Math.max(1, int(u.size, 1)) }));
  return out;
}

/**
 * Fill in anything missing, so older or hand-edited files still load. Saving uses it too, because it always gives the
 * fields in the same order. Without that, a file changes although its calendar did not.
 */
export function cleanCalendar(c: any): CalendarDef {
  const d = blankDef(str(c?.name, 'Calendar'));
  return {
    ...d,
    id: str(c?.id) || d.id,
    kind: ['solar', 'lunar', 'lunisolar', 'count', 'custom'].includes(c?.kind) ? c.kind : 'custom',
    ...(c?.notes ? { notes: str(c.notes) } : {}),
    structure: cleanStructure(c?.structure),
    reforms: arr(c?.reforms, (f) => ({
      id: str(f.id) || makeId('f'),
      name: str(f.name, 'Reform'),
      after: parts(f.after) ?? { year: 0, item: 0, day: 1 },
      from: parts(f.from) ?? { year: 0, item: 0, day: 1 },
      structure: cleanStructure(f.structure),
    })),
    week: {
      name: str(c?.week?.name, 'week'),
      names: Array.isArray(c?.week?.names) ? c.week.names.map(String) : [],
      length: Math.max(0, int(c?.week?.length, 7)),
      reset: c?.week?.reset === 'year' || c?.week?.reset === 'month' ? c.week.reset : 'never',
      offset: int(c?.week?.offset, 0),
    },
    cycles: arr(c?.cycles, (y) => ({
      id: str(y.id) || makeId('y'),
      name: str(y.name, 'Cycle'),
      unit: y.unit === 'year' ? 'year' : 'day',
      type: y.type === 'segments' ? 'segments' : 'wheels',
      wheels: arr(y.wheels, (w) => ({
        ...(w.name ? { name: str(w.name) } : {}),
        length: Math.max(0, int(w.length, 0)),
        ...(Array.isArray(w.names) && w.names.length ? { names: w.names.map(String) } : {}),
        first: int(w.first, 1),
        offset: int(w.offset, 0),
      })),
      segments: arr(y.segments, (g) => ({ name: str(g.name), days: Math.max(0, int(g.days, 0)) })),
      segFirst: int(y.segFirst, 0),
      offset: int(y.offset, 0),
      reset: y.reset === 'year' || y.reset === 'month' ? y.reset : 'never',
    })),
    yearZero: c?.yearZero !== false,
    beforeLabel: str(c?.beforeLabel),
    yearStyle: c?.yearStyle === 'roman' || c?.yearStyle === 'name' ? c.yearStyle : 'number',
    eraPosition: c?.eraPosition === 'before' ? 'before' : 'after',
    eras: arr(c?.eras, cleanEra),
    ...(int(c?.yearOne, 1) !== 1 ? { yearOne: int(c.yearOne, 1) } : {}),
    ...(c?.eraStrip === false ? { eraStrip: false } : {}),
    ...(c?.eraTint === true ? { eraTint: true } : {}),
    ...(c?.eraInDates === 'year' || c?.eraInDates === 'name' ? { eraInDates: c.eraInDates } : {}),
    ...(c?.eraGaps === false ? { eraGaps: false } : {}),
    ...(Array.isArray(c?.erasAtFirst) ? { erasAtFirst: arr(c.erasAtFirst, eraAsAtFirst) } : {}),
    yearNames: arr(c?.yearNames, (n) => ({ year: int(n.year, 0), name: str(n.name) })),
    moons: arr(c?.moons, (m) => ({
      id: str(m.id) || makeId('o'),
      name: str(m.name, 'Moon'),
      cycle: num(m.cycle, 29.5),
      offset: num(m.offset, 0),
      ...(m.color ? { color: str(m.color) } : {}),
      ...(typeof m.erratic === 'number' && m.erratic > 0 ? { erratic: Math.min(0.9, m.erratic) } : {}),
      ...(typeof m.seed === 'number' ? { seed: int(m.seed, 1) } : {}),
    })),
    ...(typeof c?.solarYear === 'number' && c.solarYear > 0 ? { solarYear: c.solarYear } : {}),
    seasonMode: c?.seasonMode === 'solar' ? 'solar' : 'calendar',
    solarOffset: num(c?.solarOffset, 0),
    seasons: arr(c?.seasons, (s) => ({
      id: str(s.id) || makeId('s'),
      name: str(s.name, 'Season'),
      ...(s.color ? { color: str(s.color) } : {}),
      start: { item: int(s.start?.item, 0), day: int(s.start?.day, 1) },
      startFraction: Math.min(1, Math.max(0, num(s.startFraction, 0))),
      ...(s.sunrise ? { sunrise: str(s.sunrise) } : {}),
      ...(s.sunset ? { sunset: str(s.sunset) } : {}),
      ...(s.temperature ? { temperature: str(s.temperature) } : {}),
      ...(typeof s.precipitation === 'number' ? { precipitation: s.precipitation } : {}),
    })),
    festivals: arr(c?.festivals, (f) => ({
      id: str(f.id) || makeId('v'),
      name: str(f.name, 'Festival'),
      ...(f.color ? { color: str(f.color) } : {}),
      rule:
        f.rule?.kind === 'weekday'
          ? { kind: 'weekday', item: int(f.rule.item, 0), weekday: int(f.rule.weekday, 0), nth: int(f.rule.nth, 1) }
          : f.rule?.kind === 'moon'
            ? { kind: 'moon', moon: str(f.rule.moon), phase: f.rule.phase === 'new' ? 'new' : 'full', item: int(f.rule.item, 0), day: int(f.rule.day, 1) }
            : { kind: 'date', item: int(f.rule?.item, 0), day: int(f.rule?.day, 1) },
      every: Math.max(1, int(f.every, 1)),
      offset: int(f.offset, 0),
      ...(typeof f.from === 'number' ? { from: int(f.from, 0) } : {}),
      ...(typeof f.until === 'number' ? { until: int(f.until, 0) } : {}),
    })),
    time: {
      hours: Math.max(1, int(c?.time?.hours, 24)),
      minutes: Math.max(1, int(c?.time?.minutes, 60)),
      scheme: c?.time?.scheme === 'daynight' ? 'daynight' : 'equal',
      hourNames: Array.isArray(c?.time?.hourNames) ? c.time.hourNames.map(String) : [],
    },
    formats: {
      date: str(c?.formats?.date, d.formats.date) || d.formats.date,
      month: str(c?.formats?.month, d.formats.month) || d.formats.month,
      year: str(c?.formats?.year, d.formats.year) || d.formats.year,
      intercalary: str(c?.formats?.intercalary, d.formats.intercalary) || d.formats.intercalary,
    },
    inUse: { ...(parts(c?.inUse?.from) ? { from: parts(c.inUse.from) } : {}), ...(parts(c?.inUse?.until) ? { until: parts(c.inUse.until) } : {}) },
  };
}
