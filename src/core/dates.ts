// Turning an entry's typed time tags into a day in one calendar.
//
// Time tags: era, year, month (or a festival day's name), day, hour, minute, and
// count (for running-count calendars). Each tag may name the calendar it is
// written in; tags without one belong to the main calendar.

import { type CalendarEngine, fromRoman, type Precision } from './cal/engine';
import type { Tag } from './model';

export interface LocalDate {
  /** local day in that calendar, with the time of day as a fraction */
  local: number;
  precision: Precision;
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
  let era = null as ReturnType<CalendarEngine['sortedEras']>[number] | null;
  const before = cal.def.beforeLabel.trim().toLowerCase();
  if (eraV) {
    const e = eraV.toLowerCase();
    era = cal.sortedEras().find((x) => x.name.toLowerCase() === e || (x.abbr && x.abbr.toLowerCase() === e)) ?? null;
    if (!era) {
      if (before && e === before) {
        if (typed < 1) return { ok: false, error: `Years ${cal.def.beforeLabel} start at 1.` };
        year = 1 - typed;
      } else return { ok: false, error: `${cal.def.name} has no era called "${eraV}".` };
    } else {
      const y = cal.absoluteYear(era, typed);
      if (typeof y === 'string') return { ok: false, error: y };
      year = y;
    }
  } else if (!cal.def.yearZero && !cal.def.eras.length) {
    if (typed === 0) return { ok: false, error: `${cal.def.name} has no year 0.` };
    year = typed < 0 ? typed + 1 : typed;
  } else year = typed;

  const t = timeFraction();
  if (typeof t === 'string') return { ok: false, error: t };

  if (!monthV) {
    if (dayV) return { ok: false, error: 'A day needs a month.' };
    if (era && era.mode === 'anniversary' && era.start) {
      const d = cal.toDay({ year, item: era.start.item ?? 0, day: era.start.day ?? 1 });
      if (typeof d === 'number') return { ok: true, date: { local: d, precision: 'year' } };
    }
    return { ok: true, date: { local: cal.yearStart(year), precision: 'year' } };
  }
  let item = cal.findItem(monthV, year);
  if (item < 0) return { ok: false, error: `${cal.def.name} has no month or festival day called "${monthV}".` };
  if (era && era.mode === 'anniversary') {
    const y = cal.absoluteYear(era, typed, item, dayV && /^\d+$/.test(dayV) ? parseInt(dayV, 10) : 1);
    if (typeof y === 'number' && y !== year) {
      year = y;
      item = cal.findItem(monthV, year);
    }
  }
  if (!dayV) {
    const part = cal.layout(year).find((l) => l.index === item);
    if (!part) return { ok: false, error: `${monthV} doesn't occur in that year.` };
    return { ok: true, date: { local: part.start, precision: 'month' } };
  }
  if (!/^\d+$/.test(dayV)) return { ok: false, error: `"${dayV}" is not a day number.` };
  const d = cal.toDay({ year, item, day: parseInt(dayV, 10) });
  if (typeof d === 'string') return { ok: false, error: d };
  return { ok: true, date: { local: d + t, precision: 'day' } };
}

/** Time tags of one calendar, written back as tags (used when converting a date). */
export function tagsForLocal(cal: CalendarEngine, local: number, precision: Precision, calendarId?: string): Tag[] {
  const withCal = (t: Tag): Tag => (calendarId ? { ...t, calendar: calendarId } : t);
  const n = Math.floor(local);
  const frac = local - n;
  if (cal.isCount) return [withCal({ type: 'count', value: cal.countDigits(n).join('.') })];
  const d = cal.fromDay(n);
  const out: Tag[] = [];
  const era = cal.eraAt(n);
  if (era) {
    out.push({ type: 'era', value: era.name });
    out.push({ type: 'year', value: String(cal.eraYear(era, d)) });
  } else if (!cal.def.yearZero && d.year <= 0 && cal.def.beforeLabel) {
    out.push({ type: 'era', value: cal.def.beforeLabel });
    out.push({ type: 'year', value: String(1 - d.year) });
  } else out.push({ type: 'year', value: String(!cal.def.yearZero && !cal.def.eras.length && d.year <= 0 ? d.year - 1 : d.year) });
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
