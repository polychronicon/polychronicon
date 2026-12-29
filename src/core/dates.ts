// Turning an entry's typed time tags into a day in one calendar.
//
// Time tags: era, year, month (or a festival day's name), day, hour, minute, and
// count (for running-count calendars). Each tag may name the calendar it is
// written in; tags without one belong to the main calendar.
//
// A date stands in the tags in one of two forms. The app writes the first and also reads the second, of up to version 1.0.1:
//   year "411", with the era that the writer chose, if any, in the field `era` of that tag. The year is the calendar's own year.
//   era "Age of Men" and year "412": a year inside that era. The word for years before year 1 can stand in the place of the era.
// Neither form is ever read by the eras that the writer sees now, but by those of `readerOf`. So changing eras moves no date.

import { type CalendarEngine, fromRoman, type Precision, readerOf } from './cal/engine';
import type { Era } from './cal/types';
import type { Tag } from './model';

export interface LocalDate {
  /** local day in that calendar, with the time of day as a fraction */
  local: number;
  precision: Precision;
  /** the era that the writer chose; without an id, the calendar has no such era any more */
  chosen?: ChosenEra;
}

export interface ChosenEra {
  name: string;
  id?: string;
}

export type LocalResult = { ok: true; date: LocalDate | null } | { ok: false; error: string };

const val = (tags: Tag[], type: string) => tags.find((t) => t.type === type)?.value?.trim() ?? '';

function parseYear(cal: CalendarEngine, v: string): number | string {
  if (/^-?\d+$/.test(v)) return parseInt(v, 10);
  const r = fromRoman(v);
  if (r !== null) return r;
  const named = cal.def.yearNames.find((n) => n.name.toLowerCase() === v.toLowerCase());
  if (named) return named.year;
  return `"${v}" is not a year.`;
}

const named = (eras: Era[], name: string) => eras.filter((x) => x.name.toLowerCase() === name.toLowerCase() || (x.abbr && x.abbr.toLowerCase() === name.toLowerCase()));

/** The era that a date names, as the writer sees it now. */
function chosenEra(cal: CalendarEngine, tags: Tag[], inOldForm: Era | null, local: number, precision: Precision): ChosenEra | undefined {
  if (inOldForm) {
    const now = cal.def.eras.find((e) => e.id === inOldForm.id);
    return now ? { name: now.name, id: now.id } : { name: inOldForm.name };
  }
  const name = !val(tags, 'era') && tags.find((t) => t.type === 'year')?.era?.trim();
  if (!name) return undefined;
  const same = named(cal.def.eras, name);
  const to = cal.lastDayOf(local, precision);
  const era = same.find((e) => cal.firstDayIn(cal.rangeOf(e.id)!, Math.floor(local), to) !== null) ?? same[0];
  return era ? { name: era.name, id: era.id } : { name };
}

/** Without a year 0, and without eras at first, the years in the files go from -1 to 1. */
const skipsZero = (cal: CalendarEngine) => !cal.def.yearZero && !readerOf(cal.def).def.eras.length;

function yearFromFile(cal: CalendarEngine, typed: number): number | string {
  if (!skipsZero(cal)) return typed;
  return typed === 0 ? `${cal.def.name} has no year 0.` : typed < 0 ? typed + 1 : typed;
}
const yearToFile = (cal: CalendarEngine, own: number) => String(skipsZero(cal) && own <= 0 ? own - 1 : own);

/** Resolve the time tags of one calendar. No year (or count) means undated. */
export function resolveLocal(cal: CalendarEngine, tags: Tag[]): LocalResult {
  if (!cal.ok) return { ok: false, error: `The calendar "${cal.def.name}" has errors, so dates in it can't be placed.` };
  const timeFraction = (): number | string => {
    const h = val(tags, 'hour');
    const m = val(tags, 'minute');
    if (!h && !m) return 0;
    const hours = Math.max(1, cal.def.time.hours);
    const minutes = Math.max(1, cal.def.time.minutes);
    if (h && !/^\d+$/.test(h)) return `"${h}" is not an hour.`;
    if (m && !/^\d+$/.test(m)) return `"${m}" is not a minute.`;
    const hh = h ? parseInt(h, 10) : 0;
    const mm = m ? parseInt(m, 10) : 0;
    if (hh >= hours) return `A day has ${hours} hours (0 to ${hours - 1}).`;
    if (mm >= minutes) return `An hour has ${minutes} minutes (0 to ${minutes - 1}).`;
    return (hh * minutes + mm) / (hours * minutes);
  };

  if (cal.isCount) {
    const c = val(tags, 'count');
    if (!c) {
      if (val(tags, 'year') || val(tags, 'month') || val(tags, 'day')) return { ok: false, error: `${cal.def.name} has no years: write the date as a count.` };
      return { ok: true, date: null };
    }
    const n = cal.parseCount(c);
    if (typeof n === 'string') return { ok: false, error: n };
    const t = timeFraction();
    if (typeof t === 'string') return { ok: false, error: t };
    return { ok: true, date: { local: n + t, precision: 'day' } };
  }

  const eraV = val(tags, 'era');
  const yearV = val(tags, 'year');
  const monthV = val(tags, 'month');
  const dayV = val(tags, 'day');
  if (val(tags, 'count')) return { ok: false, error: `${cal.def.name} counts in years, not a running count.` };
  if (!yearV) {
    if (monthV || dayV || eraV) return { ok: false, error: 'A year is needed to place this on the timeline.' };
    return { ok: true, date: null };
  }
  const typed = parseYear(cal, yearV);
  if (typeof typed === 'string') return { ok: false, error: typed };

  // which item (month / festival day) — needs the year, which may depend on the item for anniversary eras
  let year: number;
  let era = null as Era | null;
  const reader = readerOf(cal.def);
  const before = cal.def.beforeLabel.trim().toLowerCase();
  if (eraV) {
    era = named(reader.sortedEras(), eraV)[0] ?? null;
    if (!era) {
      if (before && eraV.toLowerCase() === before) {
        if (typed < 1) return { ok: false, error: `Years ${cal.def.beforeLabel} start at 1.` };
        year = 1 - typed;
      } else return { ok: false, error: `${cal.def.name} has no era called "${eraV}".` };
    } else {
      const y = reader.absoluteYear(era, typed);
      if (typeof y === 'string') return { ok: false, error: y };
      year = y;
    }
  } else {
    const y = yearFromFile(cal, typed);
    if (typeof y === 'string') return { ok: false, error: y };
    year = y;
  }
  const found = (local: number, precision: Precision): LocalResult => {
    const chosen = chosenEra(cal, tags, era, local, precision);
    return { ok: true, date: { local, precision, ...(chosen ? { chosen } : {}) } };
  };

  const t = timeFraction();
  if (typeof t === 'string') return { ok: false, error: t };

  if (!monthV) {
    if (dayV) return { ok: false, error: 'A day needs a month.' };
    if (era && era.mode === 'anniversary' && era.start) {
      const d = cal.toDay({ year, item: era.start.item ?? 0, day: era.start.day ?? 1 });
      if (typeof d === 'number') return found(d, 'year');
    }
    return found(cal.yearStart(year), 'year');
  }
  let item = cal.findItem(monthV, year);
  if (item < 0) return { ok: false, error: `${cal.def.name} has no month or festival day called "${monthV}".` };
  if (era && era.mode === 'anniversary') {
    const y = reader.absoluteYear(era, typed, item, dayV && /^\d+$/.test(dayV) ? parseInt(dayV, 10) : 1);
    if (typeof y === 'number' && y !== year) {
      year = y;
      item = cal.findItem(monthV, year);
    }
  }
  if (!dayV) {
    const part = cal.layout(year).find((l) => l.index === item);
    if (!part) return { ok: false, error: `${monthV} doesn't occur in that year.` };
    return found(part.start, 'month');
  }
  if (!/^\d+$/.test(dayV)) return { ok: false, error: `"${dayV}" is not a day number.` };
  const d = cal.toDay({ year, item, day: parseInt(dayV, 10) });
  if (typeof d === 'string') return { ok: false, error: d };
  return found(d + t, 'day');
}

/** Time tags of one calendar, written back as tags (used when converting a date). */
export function tagsForLocal(cal: CalendarEngine, local: number, precision: Precision, calendarId?: string): Tag[] {
  const withCal = (t: Tag): Tag => (calendarId ? { ...t, calendar: calendarId } : t);
  const n = Math.floor(local);
  const frac = local - n;
  if (cal.isCount) return [withCal({ type: 'count', value: cal.countDigits(n).join('.') })];
  const d = cal.fromDay(n);
  const out: Tag[] = [];
  out.push({ type: 'year', value: yearToFile(cal, d.year) });
  if (precision !== 'year') {
    const item = cal.item(d);
    if (item) out.push({ type: 'month', value: item.name });
    if (precision === 'day') out.push({ type: 'day', value: String(d.day) });
  }
  if (precision === 'day' && frac > 1e-9) {
    const hours = Math.max(1, cal.def.time.hours);
    const minutes = Math.max(1, cal.def.time.minutes);
    const total = Math.round(frac * hours * minutes);
    out.push({ type: 'hour', value: String(Math.floor(total / minutes)) });
    if (total % minutes) out.push({ type: 'minute', value: String(total % minutes) });
  }
  return out.map(withCal);
}

/** What a date needs to be written anew without moving: `month` and `day` only when it stands on a day that its tags do not name. */
export interface OwnDate {
  year: number;
  month?: string;
  day?: string;
  /** the name of the era that was chosen */
  era?: string;
}

/** Null: there is no date that can be read, or it has no year. */
export function ownDate(cal: CalendarEngine, tags: Tag[]): OwnDate | null {
  const r = cal.isCount ? null : resolveLocal(cal, tags);
  if (!r?.ok || !r.date) return null;
  const d = cal.fromDay(r.date.local);
  const own: OwnDate = { year: d.year };
  // "year 3 of the reign", in an era that runs from anniversary to anniversary
  const item = r.date.precision === 'year' && r.date.local !== cal.yearStart(d.year) ? cal.item(d) : undefined;
  if (item) Object.assign(own, { month: item.name, day: String(d.day) });
  if (r.date.chosen) own.era = r.date.chosen.name;
  return own;
}

/** The same date in the new form, with another era if one is given. */
export function inNewForm(cal: CalendarEngine, tags: Tag[], own: OwnDate, era = own.era): Tag[] {
  const calendar = tags.find((t) => t.calendar)?.calendar;
  const tag = (t: Tag): Tag => (calendar ? { ...t, calendar } : t);
  return [
    tag({ type: 'year', value: yearToFile(cal, own.year), ...(era ? { era } : {}) }),
    ...(own.month && !val(tags, 'month') ? [tag({ type: 'month', value: own.month }), tag({ type: 'day', value: own.day ?? '1' })] : []),
    ...tags.filter((t) => t.type !== 'era' && t.type !== 'year'),
  ];
}

/** A copied date for the calendar where it is pasted: as it is when that calendar reads the same from it, and else in the new form. */
export function carryDate(tags: Tag[], own: OwnDate, target: CalendarEngine): Tag[] {
  if (!target.ok || target.isCount) return tags;
  const there = ownDate(target, tags);
  return there && there.year === own.year && there.month === own.month && there.day === own.day ? tags : inNewForm(target, tags, own);
}

/** What stands in the field for the year. A text that is no year goes through unchanged. */
export function yearToField(cal: CalendarEngine, tags: Tag[]): string {
  const own = ownDate(cal, tags)?.year ?? ownYearAlone(cal, tags);
  return own === null ? val(tags, 'year') : yearText(cal, own);
}
/** the year of a date of which something else can't be read, such as the month */
function ownYearAlone(cal: CalendarEngine, tags: Tag[]): number | null {
  return cal.ok ? (ownDate(cal, tags.filter((t) => t.type === 'era' || t.type === 'year'))?.year ?? null) : null;
}

/** A year for a field: as in a label, but -5 where the calendar has no word for years before year 1. */
export function yearText(cal: CalendarEngine, own: number, names = true): string {
  const n = cal.overallOf(own);
  return n <= 0 && !cal.def.yearZero && !cal.def.beforeLabel ? String(n - 1) : cal.yearLabelOfYear(own, names);
}

/** The own year that the writer typed: a number, "5 BC", a Roman numeral, or the name of a year. Null: it is no year. */
export function yearFromField(cal: CalendarEngine, text: string): number | { error: string } | null {
  const v = text.trim();
  const { yearNames, yearZero, beforeLabel, name } = cal.def;
  const number = (s: string) => (/^-?\d+$/.test(s) ? parseInt(s, 10) : fromRoman(s));
  const byName = yearNames.find((n) => n.name.trim() && n.name.trim().toLowerCase() === v.toLowerCase());
  if (byName) return byName.year;
  const n = number(v);
  if (n === null) {
    const word = beforeLabel.trim().toLowerCase();
    const low = v.toLowerCase();
    const back = word ? number(low.endsWith(word) ? v.slice(0, -word.length).trim() : low.startsWith(word) ? v.slice(word.length).trim() : '') : null;
    return back === null ? null : back < 1 ? { error: `Years ${beforeLabel} start at 1.` } : cal.ownOf(1 - back);
  }
  if (yearZero || n > 0) return cal.ownOf(n);
  return n === 0 ? { error: `${name} has no year 0.` } : cal.ownOf(n + 1);
}

/** The tag of a year that was typed in a field. A text that is no year stays as it is, so that the date is refused with the reason. */
export function yearTag(cal: CalendarEngine, text: string, era = ''): Tag | { error: string } {
  const own = yearFromField(cal, text);
  if (own !== null && typeof own !== 'number') return own;
  return { type: 'year', value: own === null ? text.trim() : yearToFile(cal, own), ...(era ? { era } : {}) };
}
