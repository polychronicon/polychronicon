// Turning an entry's typed time tags into a day in one calendar.
//
// Time tags: era, year, month (or a festival day's name), day, hour, minute, and
// count (for running-count calendars). Each tag may name the calendar it is
// written in; tags without one belong to the main calendar.
//
// A date stands in the tags in one of two forms. The app writes the first and also reads the second, of up to version 1.0.1:
//   year "411", with the era that the writer chose, if any, in the field `era` of that tag. The year is the calendar's own year.
//   A year that the calendar does not have, such as 0, stands there as it was typed, and the tag says so (`typed`).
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

/** What is wrong with a date as it is written. `code` says which reason it is, whatever the words. */
export interface Problem {
  code: string;
  text: string;
}

/** `date`: the part that can be read, or null. Without problems, all of it was read; a null date is then one that is not there. */
export interface LocalResult {
  date: LocalDate | null;
  problems: Problem[];
}

/** a longer year or count can't be drawn, and with four digits more the app would stop */
const MOST_DIGITS = 12;
const tooLong = (v: string) => v.replace(/^[-0]+/, '').length > MOST_DIGITS;

const val = (tags: Tag[], type: string) => tags.find((t) => t.type === type)?.value?.trim() ?? '';

// ---- words that no field holds ------------------------------------------------------
// A date is read by the first tag of each type. What comes after it, and in a count of days a year, month or era, stays as written: the
// details panel shows it, and only the writer takes it away.

const TIME_ORDER = ['era', 'year', 'month', 'day', 'hour', 'minute', 'count'];

export interface SplitDate {
  /** the first tag of each type, which is what counts */
  read: Tag[];
  /** what stands beside it, also a second era that is written at the year */
  extra: Tag[];
}

export function splitDate(tags: Tag[]): SplitDate {
  const read: Tag[] = [];
  const extra: Tag[] = [];
  for (const t of tags) {
    if (!read.some((x) => x.type === t.type)) read.push(t);
    else if (t.value.trim()) extra.push(t);
  }
  // an `era` tag goes before the era at the year
  const era = val(read, 'era');
  const atYear = read.find((t) => t.type === 'year')?.era?.trim();
  if (era && atYear && atYear !== era) extra.push({ type: 'era', value: atYear, ...calendarOf(read) });
  return { read, extra };
}

const calendarOf = (tags: Tag[]) => {
  const calendar = tags.find((t) => t.calendar)?.calendar;
  return calendar ? { calendar } : {};
};

/** `made`, a date that was written anew, with the words that stood beside the old one. None of them becomes the date by it. */
export function withExtras(made: Tag[], extra: Tag[]): Tag[] {
  if (!extra.length) return made;
  const out = [...made];
  // an empty tag holds the first place
  for (const t of extra) if (!out.some((x) => x.type === t.type)) out.push({ type: t.type, value: '', ...calendarOf([...made, t]) });
  return [...out, ...extra];
}

/** One word of a date that no field holds, and where it stands. */
export interface UnreadWord {
  type: string;
  value: string;
  /** of a year: the era that is written at it */
  era?: string;
  /** the calendar has no place for such a word; else there is one of its type already */
  noPlace: boolean;
  at: number;
  /** the word is the era that is written at the year in place `at` */
  atYear?: true;
}

const placeless = (cal: CalendarEngine | undefined, type: string) => (!cal ? false : cal.isCount ? ['era', 'year', 'month', 'day'].includes(type) : type === 'count');

/** In the order of the fields. `cal`: undefined for a calendar that is not in the project, of which the places are not known. */
export function unreadWords(cal: CalendarEngine | undefined, tags: Tag[]): UnreadWord[] {
  const { read, extra } = splitDate(tags);
  const word = (t: Tag): UnreadWord => {
    const at = tags.indexOf(t);
    const noPlace = placeless(cal, t.type);
    const era = t.type === 'year' ? t.era : undefined;
    return { type: t.type, value: t.value, noPlace, ...(era ? { era } : {}), ...(at < 0 ? { at: tags.findIndex((x) => x.type === 'year'), atYear: true } : { at }) };
  };
  const out = [...read.filter((t) => t.value.trim() && placeless(cal, t.type)), ...extra].map(word);
  // the era at a year that has no place goes with the year
  const year = read.find((t) => t.type === 'year');
  return out.filter((w) => !(w.atYear && year && placeless(cal, 'year'))).sort((a, b) => TIME_ORDER.indexOf(a.type) - TIME_ORDER.indexOf(b.type));
}

/** The date without this word. */
export function withoutWord(tags: Tag[], word: UnreadWord): Tag[] {
  const out = word.atYear
    ? tags.map((t, i): Tag => {
        if (i !== word.at) return t;
        const { era: _, ...rest } = t;
        return rest;
      })
    : tags.filter((_, i) => i !== word.at);
  // an empty tag that only held a place goes too
  return out.some((t) => t.type === word.type && t.value.trim()) ? out : out.filter((t) => t.type !== word.type || t.value.trim() || t.era);
}

function parseYear(cal: CalendarEngine, v: string): number | string {
  if (/^-?\d+$/.test(v)) return tooLong(v) ? 'The year is too large to draw.' : parseInt(v, 10);
  const r = fromRoman(v);
  if (r !== null) return r;
  const named = cal.def.yearNames.find((n) => n.name.toLowerCase() === v.toLowerCase());
  if (named) return named.year;
  return `"${v}" is not a year.`;
}

/** the calendar's own year for what stands in a tag as it was typed */
function parseTyped(cal: CalendarEngine, v: string): number | string {
  const own = yearFromField(cal, v);
  return own === null ? `"${v}" is not a year.` : typeof own === 'number' ? own : own.error;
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

/**
 * Read the time tags of one calendar: the year first, then the month, the day and the time. The first that can't be read ends it, and
 * what came before is the date. No year (or count) means undated.
 */
export function resolveLocal(cal: CalendarEngine, tags: Tag[]): LocalResult {
  const nothing: LocalResult = { date: null, problems: [] };
  if (!tags.some((t) => t.value.trim())) return nothing;
  const problems: Problem[] = [];
  const wrong = (code: string, text: string) => void problems.push({ code, text });
  const none = (code: string, text: string): LocalResult => ({ date: null, problems: [...problems, { code, text }] });
  if (!cal.ok) return none('calendar', `The calendar "${cal.def.name}" has errors, so dates in it can't be placed.`);
  const hourV = val(tags, 'hour');
  const minuteV = val(tags, 'minute');
  /** the time as a part of the day; 0 when it can't be read */
  const timeFraction = (): number => {
    const hours = Math.max(1, cal.def.time.hours);
    const minutes = Math.max(1, cal.def.time.minutes);
    if (hourV && !/^\d+$/.test(hourV)) return wrong('hour', `"${hourV}" is not an hour.`), 0;
    const h = hourV ? parseInt(hourV, 10) : 0;
    if (h >= hours) return wrong('hour', `A day has ${hours} hours (0 to ${hours - 1}).`), 0;
    if (minuteV && !/^\d+$/.test(minuteV)) return wrong('minute', `"${minuteV}" is not a minute.`), h / hours;
    const m = minuteV ? parseInt(minuteV, 10) : 0;
    if (m >= minutes) return wrong('minute', `An hour has ${minutes} minutes (0 to ${minutes - 1}).`), h / hours;
    return (h * minutes + m) / (hours * minutes);
  };

  if (cal.isCount) {
    const c = val(tags, 'count');
    if (!c) {
      if (val(tags, 'year') || val(tags, 'month') || val(tags, 'day')) return none('no-years', `${cal.def.name} has no years: write the date as a count.`);
      return hourV || minuteV ? none('no-count', 'A count is needed.') : nothing;
    }
    const n = c.split(/[^\d]+/).some(tooLong) ? NaN : cal.parseCount(c);
    if (typeof n === 'string') return none('count', n);
    if (!(Math.abs(n) < 1e15)) return none('large', 'The count is too large to draw.');
    return { date: { local: n + timeFraction(), precision: 'day' }, problems };
  }

  const eraV = val(tags, 'era');
  const yearV = val(tags, 'year');
  const monthV = val(tags, 'month');
  const dayV = val(tags, 'day');
  if (val(tags, 'count')) wrong('no-count', `${cal.def.name} counts in years, not a running count.`);
  if (!yearV) {
    if (monthV || dayV || eraV || hourV || minuteV) return none('no-year', 'A year is needed.');
    return { date: null, problems };
  }
  const asTyped = tags.find((t) => t.type === 'year')!.typed;
  const typed = asTyped ? parseTyped(cal, yearV) : parseYear(cal, yearV);
  if (typeof typed === 'string') return none('year', typed);

  // which item (month / festival day) — needs the year, which may depend on the item for anniversary eras
  let year: number;
  let era = null as Era | null;
  const reader = readerOf(cal.def);
  const before = cal.def.beforeLabel.trim().toLowerCase();
  if (eraV && !asTyped) {
    era = named(reader.sortedEras(), eraV)[0] ?? null;
    if (!era) {
      if (before && eraV.toLowerCase() === before) {
        if (typed < 1) return none('year', `Years ${cal.def.beforeLabel} start at 1.`);
        year = 1 - typed;
      } else return none('era', `There is no era called "${eraV}". Without it, the app does not know which year ${yearV} is.`);
    } else {
      const y = reader.absoluteYear(era, typed);
      if (typeof y === 'string') return none('era', y);
      year = y;
    }
  } else {
    const y = asTyped ? typed : yearFromFile(cal, typed);
    if (typeof y === 'string') return none('year', y);
    year = y;
  }
  const found = (local: number, precision: Precision): LocalResult => {
    const chosen = chosenEra(cal, tags, era, local, precision);
    return { date: { local, precision, ...(chosen ? { chosen } : {}) }, problems };
  };
  const onlyYear = () => {
    if (era && era.mode === 'anniversary' && era.start) {
      const d = cal.toDay({ year, item: era.start.item ?? 0, day: era.start.day ?? 1 });
      if (typeof d === 'number') return found(d, 'year');
    }
    return found(cal.yearStart(year), 'year');
  };

  if (!monthV) {
    if (dayV) wrong('no-month', 'A day needs a month.');
    else if (hourV || minuteV) wrong('no-day', 'An hour needs a day.');
    return onlyYear();
  }
  let item = cal.findItem(monthV, year);
  if (item < 0) return wrong('month', `There is no month called "${monthV}".`), onlyYear();
  if (era && era.mode === 'anniversary') {
    const y = reader.absoluteYear(era, typed, item, dayV && /^\d+$/.test(dayV) ? parseInt(dayV, 10) : 1);
    if (typeof y === 'number' && y !== year) {
      year = y;
      item = cal.findItem(monthV, year);
    }
  }
  const part = cal.layout(year).find((l) => l.index === item);
  const name = part ? cal.itemsOf(part.phase)[item].name : monthV;
  const onlyMonth = () => (part ? found(part.start, 'month') : onlyYear());
  if (!dayV) {
    if (!part) wrong('month', `${monthV} doesn't occur in that year.`);
    else if (hourV || minuteV) wrong('no-day', 'An hour needs a day.');
    return onlyMonth();
  }
  if (!/^\d+$/.test(dayV)) return wrong('day', `"${dayV}" is not a day number.`), onlyMonth();
  const d = cal.toDay({ year, item, day: parseInt(dayV, 10) });
  if (typeof d === 'string') {
    const long = cal.itemLength(item, year);
    const text = !part || !long || (+dayV > 0 && +dayV <= long) ? d : `${name} ${yearText(cal, year)} ${long === 1 ? 'is a single day' : `has ${long} days`}.`;
    return wrong(part ? 'day' : 'month', text), onlyMonth();
  }
  return found(d + timeFraction(), 'day');
}

/** A date in the words in which it is written: "31 February 1204". For one that the app can't write by itself, because it can't read it. */
export function writtenDate(cal: CalendarEngine | undefined, tags: Tag[]): string {
  const [year, month, day, hour, minute, count] = ['year', 'month', 'day', 'hour', 'minute', 'count'].map((k) => val(tags, k));
  const read = year && cal && !cal.isCount ? yearToField(cal, tags) : year;
  // an era of the old form stands beside its year for as long as that can't be read
  const era = val(tags, 'era');
  const whole = [day && !month ? `day ${day}${year ? ',' : ''}` : day, month, read, read === year ? era : ''].filter(Boolean).join(' ');
  return [count, whole, hour && `hour ${hour}`, minute && `minute ${minute}`].filter(Boolean).join(', ');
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

/** Null: there is no date, it has no year, or a part of it can't be read. */
export function ownDate(cal: CalendarEngine, tags: Tag[]): OwnDate | null {
  const r = cal.isCount ? null : resolveLocal(cal, tags);
  if (!r?.date || r.problems.length) return null;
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
  const { read, extra } = splitDate(tags);
  const tag = (t: Tag): Tag => ({ ...t, ...calendarOf(tags) });
  const named = own.month && !val(read, 'month') ? [tag({ type: 'month', value: own.month }), tag({ type: 'day', value: own.day ?? '1' })] : [];
  const made = [
    tag({ type: 'year', value: yearToFile(cal, own.year), ...(era ? { era } : {}) }),
    ...named,
    // an empty tag that only held a place for a second word comes back if that word is still there
    ...read.filter((t) => t.type !== 'era' && t.type !== 'year' && t.value.trim() && !named.some((x) => x.type === t.type)),
  ];
  return withExtras(made, extra);
}

/** A copied date for the calendar where it is pasted: as it is when that calendar reads the same from it, and else in the new form. */
export function carryDate(tags: Tag[], own: OwnDate, target: CalendarEngine): Tag[] {
  if (!target.ok || target.isCount) return tags;
  const there = ownDate(target, tags);
  return there && there.year === own.year && there.month === own.month && there.day === own.day ? tags : inNewForm(target, tags, own);
}

/** What stands in the field for the year. A text that is no year goes through unchanged. */
export function yearToField(cal: CalendarEngine, tags: Tag[]): string {
  if (tags.find((t) => t.type === 'year')?.typed) return val(tags, 'year'); // the writer's own words
  const own = ownDate(cal, tags)?.year ?? ownYearAlone(cal, tags);
  return own === null ? val(tags, 'year') : yearText(cal, own);
}
/** the year of a date of which something else can't be read, such as the month, or that is in a calendar with a fault */
function ownYearAlone(cal: CalendarEngine, tags: Tag[]): number | null {
  const v = val(tags, 'year');
  if (!cal.ok) {
    if (tags.some((t) => t.type === 'year' && t.typed)) return null;
    // for a year of the overall count the months and rules aren't needed; an `era` tag of the old form has the year of an era
    const own = /^-?\d+$/.test(v) && !tooLong(v) && !val(tags, 'era') ? yearFromFile(cal, parseInt(v, 10)) : null;
    return typeof own === 'number' ? own : null;
  }
  return ownDate(cal, tags.filter((t) => t.type === 'era' || t.type === 'year'))?.year ?? null;
}

/** A word of a date as the writer sees it: a year of `tags` as its field would show it. A count of days has no years, so there it is as in the file. */
export function shownWord(cal: CalendarEngine | undefined, tags: Tag[], t: { type: string; value: string; typed?: true }): string {
  return t.type === 'year' && cal && !cal.isCount ? yearToField(cal, [...splitDate(tags).read.filter((x) => x.type === 'era'), { type: 'year', value: t.value, ...(t.typed ? { typed: true } : {}) }]) : t.value;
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
  if (/^-?\d+$/.test(v) && tooLong(v)) return null;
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

/** The tag of a year that was typed in a field. A text that is no year of this calendar stays as it is, and the date then says why. */
export function yearTag(cal: CalendarEngine, text: string, era = ''): Tag {
  const own = yearFromField(cal, text);
  const value = typeof own === 'number' ? yearToFile(cal, own) : text.trim();
  return { type: 'year', value, ...(era ? { era } : {}), ...(own !== null && typeof own !== 'number' ? { typed: true } : {}) };
}

/** The words of a date for the fields of another calendar, when it can't be converted. Its year stays the one that the writer saw. */
export function wordsFor(from: CalendarEngine, to: CalendarEngine, tags: Tag[]): Tag[] {
  const year = tags.find((t) => t.type === 'year');
  if (!year || val(tags, 'era')) return tags; // the year of an era of the old form
  const text = from.isCount ? year.value : yearToField(from, tags);
  const now: Tag = to.isCount ? { type: 'year', value: text, ...(year.era ? { era: year.era } : {}) } : yearTag(to, text, year.era);
  return tags.map((t) => (t === year ? { ...now, ...(t.calendar ? { calendar: t.calendar } : {}) } : t));
}

/** As `wordsFor`, for calendars with no days in common: there and back, the tags are the same again. */
export function keptWords(from: CalendarEngine, to: CalendarEngine, tags: Tag[]): Tag[] {
  const out = wordsFor(from, to, tags);
  const i = tags.findIndex((t) => t.type === 'year');
  if (i < 0 || out === tags || to.isCount) return out;
  const text = from.isCount ? tags[i].value.trim() : yearToField(from, tags);
  // a calendar can write the same year in other words, such as by its name or with "BC". The writer's words stay then
  if (yearToField(to, [out[i]]) === text) return out;
  return out.map((t, n) => (n === i ? { ...t, value: text, typed: true } : t));
}
