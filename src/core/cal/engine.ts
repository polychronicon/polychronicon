// A compiled calendar: the structure (with any reforms) plus every layer on top.
// Day numbers here are local to the calendar; system.ts adds the matching epochs.

import { moonEventOn, moonPhase, nextPhaseDay, phaseName } from './moons';
import { mod } from './rules';
import { type LayoutItem, StructureEngine } from './structure';
import type { CalendarDef, Cycle, DateParts, Era, Festival, Moon, Reform, Season, YearItem } from './types';

export type Precision = 'year' | 'month' | 'day';

export interface CalDate {
  year: number;
  item: number;
  day: number;
  /** which set of rules (0 = original, 1.. = reforms) */
  phase: number;
}

export interface Phase {
  engine: StructureEngine;
  shift: number;
  /** first local day under these rules */
  start: number;
  reform?: Reform;
}

export interface PhasedLayoutItem extends LayoutItem {
  phase: number;
}

export interface WeekdayInfo {
  index: number;
  name: string;
  /** 1-based week of the month (as rows of a month grid) */
  weekOfItem: number;
  length: number;
}

const ORDINAL_WORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

export function ordinal(n: number): string {
  const a = Math.abs(n) % 100;
  const s = a >= 11 && a <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][a % 10] ?? 'th';
  return `${n}${s || 'th'}`;
}
export function ordinalWord(n: number): string {
  return ORDINAL_WORDS[n - 1] ?? ordinal(n);
}

export function toRoman(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) return String(n);
  const t: [number, string][] = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let out = '';
  for (const [v, s] of t) while (n >= v) (out += s), (n -= v);
  return out;
}

export function fromRoman(s: string): number | null {
  const v = s.trim().toUpperCase();
  if (!/^[MDCLXVI]+$/.test(v)) return null;
  const val: Record<string, number> = { M: 1000, D: 500, C: 100, L: 50, X: 10, V: 5, I: 1 };
  let n = 0;
  for (let i = 0; i < v.length; i++) {
    const a = val[v[i]];
    const b = val[v[i + 1]] ?? 0;
    n += a < b ? -a : a;
  }
  return toRoman(n) === v ? n : null;
}

/** The days on which an era runs, the last one included. */
export interface EraRange {
  era: Era;
  first: number;
  last: number;
}

/** How the era of a date shows. `chosen`: the id of the era that the writer chose for it. `plain`: leave eras out. */
export interface EraShow {
  chosen?: string;
  plain?: boolean;
}

const cmpParts = (a: DateParts, b: DateParts) => a.year - b.year || a.item - b.item || a.day - b.day;

export class CalendarEngine {
  readonly phases: Phase[] = [];
  readonly errors: string[] = [];
  readonly isCount: boolean;
  /** in the order in which they start; of two that start on one day, the one lower in the list comes last */
  readonly eraRanges: EraRange[] = [];
  private inUseFrom = -Infinity;
  private inUseUntil = Infinity;
  private festCache = new Map<number, { festival: Festival; day: number }[]>();
  private pausedAt: number[] = [];

  constructor(readonly def: CalendarDef) {
    this.isCount = def.structure.mode === 'count';
    const base = new StructureEngine(def.structure, def.moons);
    this.errors.push(...base.errors);
    this.phases.push({ engine: base, shift: 0, start: -Infinity });
    if (!this.isCount)
      for (const reform of def.reforms) {
        const prev = this.phases[this.phases.length - 1];
        const eng = new StructureEngine(reform.structure, def.moons);
        if (eng.errors.length) {
          this.errors.push(...eng.errors.map((e) => `${reform.name}: ${e}`));
          continue;
        }
        if (reform.structure.mode === 'count') {
          this.errors.push(`${reform.name}: a reform can't switch to a running count.`);
          continue;
        }
        const lastOld = prev.engine.toDay(reform.after);
        if (typeof lastOld === 'string') {
          this.errors.push(`${reform.name}: the last day of the old rules is not a valid date (${lastOld})`);
          continue;
        }
        const firstNew = eng.toDay(reform.from);
        if (typeof firstNew === 'string') {
          this.errors.push(`${reform.name}: the first day of the new rules is not a valid date (${firstNew})`);
          continue;
        }
        const start = lastOld + prev.shift + 1;
        if (start <= prev.start) {
          this.errors.push(`${reform.name} takes effect before the reform that comes before it.`);
          continue;
        }
        this.phases.push({ engine: eng, shift: start - firstNew, start, reform });
      }

    if (this.errors.length) return;
    // paused (non-week) days accumulated at each phase start
    this.pausedAt = [0];
    for (let k = 1; k < this.phases.length; k++) {
      const start = this.phases[k].start;
      this.pausedAt[k] = this.pausedInPhase(k - 1, start);
    }
    if (!this.isCount) {
      const starts = def.eras.map((era) => ({ era, first: era.start ? this.eraStartDay(era) : -Infinity })).sort((a, b) => (a.first === b.first ? 0 : a.first - b.first));
      for (const { era, first } of starts) {
        const next = starts.find((x) => x.first > first);
        this.eraRanges.push({ era, first, last: era.end === 'never' ? Infinity : era.end ? this.eraEndDay(era.end) : next ? next.first - 1 : Infinity });
      }
      if (def.inUse.from) {
        const d = this.toDay(def.inUse.from);
        if (typeof d === 'number') this.inUseFrom = d;
      }
      if (def.inUse.until) {
        const d = this.toDay(def.inUse.until);
        if (typeof d === 'number') this.inUseUntil = d;
      }
    }
  }

  get ok(): boolean {
    return this.errors.length === 0;
  }

  /** current rules' average year length (latest reform) */
  get avgYear(): number {
    for (let k = this.phases.length - 1; k >= 0; k--) if (this.phases[k].engine.avgYear > 0) return this.phases[k].engine.avgYear;
    return 1;
  }

  get name(): string {
    return this.def.name;
  }

  // ---- phases ----------------------------------------------------------------

  phaseAt(n: number): number {
    let k = 0;
    for (let i = 1; i < this.phases.length; i++) if (this.phases[i].start <= n) k = i;
    return k;
  }

  itemsOf(phase: number): YearItem[] {
    return this.phases[phase]?.engine.items ?? [];
  }

  // ---- years and dates -----------------------------------------------------

  yearStart(y: number): number {
    for (let k = this.phases.length - 1; k >= 0; k--) {
      const p = this.phases[k];
      const c = p.engine.yearStart(y) + p.shift;
      if (k === 0 || c >= p.start) return c;
    }
    return 0;
  }

  yearLength(y: number): number {
    return this.yearStart(y + 1) - this.yearStart(y);
  }

  yearOf(n: number): number {
    if (this.isCount) return 0;
    n = Math.floor(n);
    const k = this.phaseAt(n);
    let y = this.phases[k].engine.yearOf(n - this.phases[k].shift);
    for (let i = 0; i < 50 && this.yearStart(y) > n; i++) y--;
    for (let i = 0; i < 50 && this.yearStart(y + 1) <= n; i++) y++;
    return y;
  }

  fromDay(n: number): CalDate {
    n = Math.floor(n);
    if (this.isCount) return { year: 0, item: 0, day: n, phase: 0 };
    const k = this.phaseAt(n);
    const d = this.phases[k].engine.fromDay(n - this.phases[k].shift);
    return { ...d, phase: k };
  }

  /** local day of a date in this calendar, or an error message */
  toDay(p: DateParts): number | string {
    if (this.isCount) return p.day;
    let k = 0;
    for (let i = 1; i < this.phases.length; i++) if (cmpParts(p, this.phases[i].reform!.from) >= 0) k = i;
    const next = this.phases[k + 1]?.reform;
    if (next && cmpParts(p, next.after) > 0) return `That date was skipped when ${next.name} took effect.`;
    const r = this.phases[k].engine.toDay(p);
    return typeof r === 'number' ? r + this.phases[k].shift : r;
  }

  /** all days of year y, split into items (a reform may cut an item in two) */
  layout(y: number): PhasedLayoutItem[] {
    if (this.isCount) return [];
    const s = this.yearStart(y);
    const e = this.yearStart(y + 1);
    const out: PhasedLayoutItem[] = [];
    for (let k = 0; k < this.phases.length; k++) {
      const p = this.phases[k];
      const pEnd = this.phases[k + 1]?.start ?? Infinity;
      const lo = Math.max(s, p.start);
      const hi = Math.min(e, pEnd);
      if (lo >= hi) continue;
      for (const l of p.engine.layout(y)) {
        const a = l.start + p.shift;
        const ca = Math.max(a, lo);
        const cb = Math.min(a + l.length, hi);
        if (cb <= ca && !(l.length === 0 && a >= lo && a < hi)) continue;
        out.push({ ...l, start: ca, length: Math.max(0, cb - ca), firstDay: l.firstDay + (ca - a), phase: k });
      }
    }
    return out;
  }

  /** the item a date belongs to */
  item(d: CalDate): YearItem | undefined {
    return this.itemsOf(d.phase)[d.item];
  }

  /** length of an item in a given year (0 when it doesn't occur) */
  itemLength(item: number, y: number): number {
    const k = this.phaseOfYear(y);
    return this.phases[k].engine.itemLength(item, y);
  }

  /** rules of the phase that year y starts in */
  phaseOfYear(y: number): number {
    return this.phaseAt(this.yearStart(y));
  }

  /** find a month or festival day by name or month number, in the rules active in year y */
  findItem(value: string, y: number): number {
    const v = value.trim().toLowerCase();
    if (!v) return -1;
    const phases = [...new Set(this.layout(y).map((l) => l.phase))];
    if (!phases.length) phases.push(this.phaseOfYear(y));
    for (const k of phases) {
      const items = this.itemsOf(k);
      if (/^\d+$/.test(v)) {
        const n = parseInt(v, 10);
        const months = items.map((it, i) => [it, i] as const).filter(([it]) => it.kind === 'month');
        if (n >= 1 && n <= months.length) return months[n - 1][1];
        continue;
      }
      const i = items.findIndex((it) => it.name.toLowerCase() === v || (it.short ?? '').toLowerCase() === v);
      if (i >= 0) return i;
    }
    return -1;
  }

  /** names of rules (leap years etc.) that apply in year y */
  rulesFiring(y: number): string[] {
    if (this.isCount) return [];
    const k = this.phaseOfYear(y);
    const eng = this.phases[k].engine;
    return eng.s.rules.filter((r) => eng.ruleFires(r.id, y)).map((r) => r.name);
  }

  // ---- running counts --------------------------------------------------------

  countDigits(n: number): number[] {
    return this.phases[0].engine.countDigits(Math.floor(n));
  }

  /** "9.12.11.5.18" → local day */
  parseCount(text: string): number | string {
    const units = this.def.structure.units ?? [];
    const parts = text.trim().split(/[.\s:,]+/).filter(Boolean);
    if (!parts.length || parts.some((p) => !/^-?\d+$/.test(p))) return 'Write the count as numbers separated by dots, like 9.12.11.5.18.';
    if (parts.length > units.length) return `This count has ${units.length} units.`;
    const digits = parts.map((p) => parseInt(p, 10));
    // fewer digits than units: the missing ones are the smallest units, set to 0
    while (digits.length < units.length) digits.push(0);
    for (let k = 1; k < digits.length; k++) {
      const unitIdx = units.length - 1 - k;
      const size = units[unitIdx + 1]?.size ?? Infinity;
      if (digits[k] < 0 || digits[k] >= size) return `The ${units[unitIdx].name} must be between 0 and ${size - 1}.`;
    }
    return this.phases[0].engine.countToDay(digits);
  }

  // ---- weeks -----------------------------------------------------------------

  private pausedInPhase(k: number, n: number): number {
    const p = this.phases[k];
    const eng = p.engine;
    if (eng.mode !== 'year') return k === 0 ? 0 : this.pausedAt[k];
    const local = n - p.shift;
    const y = eng.yearOf(local);
    let d = eng.pausedBeforeYear(y);
    for (const l of eng.layout(y))
      if (l.item.kind === 'intercalary' && !l.item.inWeek && l.start < local) d += Math.min(l.length, local - l.start);
    if (k === 0) return d;
    // relative to the phase start
    const ps = p.start - p.shift;
    const y0 = eng.yearOf(ps);
    let d0 = eng.pausedBeforeYear(y0);
    for (const l of eng.layout(y0))
      if (l.item.kind === 'intercalary' && !l.item.inWeek && l.start < ps) d0 += Math.min(l.length, ps - l.start);
    return this.pausedAt[k] + d - d0;
  }

  /** days outside the week before day n */
  pausedBefore(n: number): number {
    return this.pausedInPhase(this.phaseAt(n), n);
  }

  weekday(n: number): WeekdayInfo | null {
    n = Math.floor(n);
    const W = this.def.week;
    if (this.isCount) {
      const len = W.names.length || W.length;
      if (!len) return null;
      const index = mod(n + W.offset, len);
      return { index, name: W.names[index] ?? String(index + 1), weekOfItem: 1, length: len };
    }
    const d = this.fromDay(n);
    const item = this.item(d);
    if (!item) return null;
    if (item.kind === 'intercalary' && !item.inWeek) return null;
    if (item.week?.length) {
      const len = item.week.length;
      const index = (d.day - 1) % len;
      return { index, name: item.week[index], weekOfItem: Math.floor((d.day - 1) / len) + 1, length: len };
    }
    const len = W.names.length || W.length;
    if (!len) return null;
    const countAt = (m: number, dd: CalDate): number => {
      if (W.reset === 'month') return dd.day - 1;
      if (W.reset === 'year') {
        const ys = this.yearStart(dd.year);
        return m - ys - (this.pausedBefore(m) - this.pausedBefore(ys));
      }
      return m - this.pausedBefore(m);
    };
    const index = mod(countAt(n, d) + W.offset, len);
    const startOfItem = n - (d.day - 1);
    const startIdx = W.reset === 'month' ? mod(W.offset, len) : mod(countAt(startOfItem, this.fromDay(startOfItem)) + W.offset, len);
    const weekOfItem = Math.floor((d.day - 1 + startIdx) / len) + 1;
    return { index, name: W.names[index] ?? String(index + 1), weekOfItem, length: len };
  }

  // ---- eras and years --------------------------------------------------------

  private eraStartDay(era: Era): number {
    const s = era.start!;
    const k = this.phaseOfYear(s.year);
    const items = this.itemsOf(k);
    const firstItem = this.layout(s.year)[0]?.index ?? 0;
    const item = s.item !== undefined && items[s.item] ? s.item : firstItem;
    const d = this.toDay({ year: s.year, item, day: s.day ?? 1 });
    return typeof d === 'number' ? d : this.yearStart(s.year);
  }

  private eraEndDay(end: Exclude<Era['end'], string | undefined>): number {
    const part = end.item === undefined ? undefined : this.layout(end.year).filter((l) => l.index === end.item).at(-1);
    if (!part) return this.yearStart(end.year + 1) - 1;
    const d = end.day === undefined ? null : this.toDay({ year: end.year, item: part.index, day: end.day });
    return typeof d === 'number' ? d : part.start + part.length - 1;
  }

  /** the era that runs on this day; of several, the one that started last */
  eraAt(n: number): Era | null {
    return this.eraRanges.filter((r) => r.first <= n && n <= r.last).at(-1)?.era ?? null;
  }

  sortedEras(): Era[] {
    return this.eraRanges.map((r) => r.era);
  }

  rangeOf(id: string): EraRange | undefined {
    return this.eraRanges.find((r) => r.era.id === id);
  }

  /** the first of these days on which the era runs */
  firstDayIn(r: EraRange, from: number, to: number): number | null {
    const day = Math.max(r.first, from);
    return day <= Math.min(r.last, to) ? day : null;
  }

  /** The stretches without an era, when that is a mistake. The time before the first era never is. */
  gaps(): { first: number; last: number }[] {
    const out: { first: number; last: number }[] = [];
    if (this.def.eraGaps !== false || !this.eraRanges.length) return out;
    let end = this.eraRanges[0].first - 1;
    const add = (first: number, last: number) => {
      const gap = { first: Math.max(first, this.inUseFrom), last: Math.min(last, this.inUseUntil) };
      if (gap.first <= gap.last) out.push(gap);
    };
    for (const r of this.eraRanges.filter((x) => x.last >= x.first)) {
      if (r.first > end + 1) add(end + 1, r.first - 1);
      end = Math.max(end, r.last);
    }
    if (end !== Infinity) add(end + 1, Infinity);
    return out;
  }

  /** the last day of a date that starts on day n and is known this precisely */
  lastDayOf(n: number, precision: Precision): number {
    n = Math.floor(n);
    if (precision === 'day' || this.isCount) return n;
    const y = this.yearOf(n);
    const part = precision === 'month' ? this.layout(y).find((l) => l.start <= n && n < l.start + l.length) : undefined;
    return (part ? part.start + part.length : this.yearStart(y + 1)) - 1;
  }

  /** the year number inside an era (no era: the own year) */
  eraYear(era: Era | null, d: CalDate): number {
    if (!era) return d.year;
    const s = era.start;
    if (era.direction === 'down') {
      const last = this.downLastYear(era);
      return last === null ? d.year : era.firstYear + (last - d.year);
    }
    if (!s) return d.year;
    let k = d.year - s.year;
    if (era.mode === 'anniversary') {
      const si = s.item ?? 0;
      const sd = s.day ?? 1;
      if (d.item < si || (d.item === si && d.day < sd)) k -= 1;
    }
    return era.firstYear + k;
  }

  /** absolute year from a year typed inside an era (and, for anniversary eras, the date) */
  absoluteYear(era: Era, eraYear: number, item?: number, day?: number): number | string {
    if (era.direction === 'down') {
      const last = this.downLastYear(era);
      if (last === null) return `${era.name} counts down but no era follows it.`;
      return last - (eraYear - era.firstYear);
    }
    if (!era.start) return `${era.name} has no start.`;
    let y = era.start.year + (eraYear - era.firstYear);
    if (era.mode === 'anniversary' && item !== undefined) {
      const si = era.start.item ?? 0;
      const sd = era.start.day ?? 1;
      if (item < si || (item === si && (day ?? 1) < sd)) y += 1;
    }
    return y;
  }

  /** a counting-down era reaches its first year number in the year of its last day */
  downLastYear(era: Era): number | null {
    const last = this.rangeOf(era.id)?.last ?? Infinity;
    return Number.isFinite(last) ? this.yearOf(last) : null;
  }

  // The own year is what the app calculates with. The overall year is the same count from the year that the writer calls 1.
  // Both have a 0. Only what the writer reads or types knows that a calendar can go from 1 BC to 1.

  overallOf(own: number): number {
    return own - (this.def.yearOne ?? 1) + 1;
  }
  ownOf(overall: number): number {
    return overall + (this.def.yearOne ?? 1) - 1;
  }

  yearName(y: number): string | null {
    return this.def.yearNames.find((n) => n.year === y)?.name ?? null;
  }

  private numberText(n: number): string {
    return this.def.yearStyle === 'roman' ? toRoman(n) : String(n);
  }

  /** The year as the writer sees it, without its era: "3412", "5 BC", or the name of the year. `names`: false for a number, also when the calendar shows names. */
  yearLabelOfYear(own: number, names = true): string {
    const name = names && this.def.yearStyle === 'name' ? this.yearName(own) : null;
    if (name) return name;
    const n = this.overallOf(own);
    if (this.def.yearZero || n > 0) return this.numberText(n);
    const num = this.numberText(1 - n);
    const tag = this.def.beforeLabel || 'before 1';
    return this.def.eraPosition === 'before' && this.def.beforeLabel ? `${tag} ${num}` : `${num} ${tag}`;
  }

  yearLabel(n: number, d: CalDate = this.fromDay(n)): string {
    return this.yearLabelOfYear(d.year);
  }

  /** "412 AM", or null when the era has no year on this day: it does not run, or it counts down and never ends */
  eraYearLabel(era: Era, n: number | null): string | null {
    const num = this.eraYearText(era, n);
    const tag = era.abbr || era.name;
    return num === null ? null : this.def.eraPosition === 'before' ? `${tag} ${num}` : `${num} ${tag}`;
  }

  private eraYearText(era: Era, n: number | null): string | null {
    if (n === null || (era.direction === 'down' && this.downLastYear(era) === null)) return null;
    return this.numberText(this.eraYear(era, this.fromDay(n)));
  }

  /** the era that shows with a date from day `n` to day `to`, and the first of those days on which it runs */
  eraShown(n: number, to: number, chosen?: string): { era: Era; day: number | null } | null {
    const r = chosen === undefined ? undefined : this.rangeOf(chosen);
    if (r) return { era: r.era, day: this.firstDayIn(r, n, to) };
    const era = this.eraAt(n);
    return era && { era, day: n };
  }

  // ---- cycles ----------------------------------------------------------------

  cycleValue(c: Cycle, n: number): string {
    n = Math.floor(n);
    let base: number;
    if (c.unit === 'year') base = this.isCount ? 0 : this.fromDay(n).year;
    else if (c.reset === 'year' && !this.isCount) base = n - this.yearStart(this.yearOf(n));
    else if (c.reset === 'month' && !this.isCount) base = this.fromDay(n).day - 1;
    else base = n;
    base += c.offset;
    if (c.type === 'segments') {
      const total = c.segments.reduce((s, x) => s + Math.max(0, x.days), 0);
      if (!total) return '';
      let pos = mod(base, total);
      for (const seg of c.segments) {
        if (pos < seg.days) return `${c.segFirst + pos} ${seg.name}`.trim();
        pos -= seg.days;
      }
      return '';
    }
    return c.wheels
      .filter((w) => w.length > 0)
      .map((w) => {
        const pos = mod(base + w.offset, w.length);
        return w.names?.[pos] ?? String(w.first + pos);
      })
      .join(' ');
  }

  // ---- moons, seasons, festivals --------------------------------------------

  moonPhase(m: Moon, n: number): number {
    return moonPhase(m, n);
  }
  moonPhaseName(m: Moon, n: number): string {
    return phaseName(m, n);
  }
  /** the new or full moon falls on this day */
  moonEvent(m: Moon, n: number): 'new' | 'full' | null {
    return moonEventOn(m, n);
  }

  season(n: number): Season | null {
    const list = this.def.seasons;
    if (!list.length) return null;
    if (this.def.seasonMode === 'solar' && this.def.solarYear && this.def.solarYear > 0) {
      const f = mod(n - this.def.solarOffset, this.def.solarYear) / this.def.solarYear;
      const sorted = [...list].sort((a, b) => a.startFraction - b.startFraction);
      let found = sorted[sorted.length - 1];
      for (const s of sorted) if (s.startFraction <= f) found = s;
      return found;
    }
    if (this.isCount) return null;
    const d = this.fromDay(n);
    const sorted = [...list].sort((a, b) => a.start.item - b.start.item || a.start.day - b.start.day);
    let found = sorted[sorted.length - 1];
    for (const s of sorted) if (s.start.item < d.item || (s.start.item === d.item && s.start.day <= d.day)) found = s;
    return found;
  }

  festivalsInYear(y: number): { festival: Festival; day: number }[] {
    const hit = this.festCache.get(y);
    if (hit) return hit;
    const out: { festival: Festival; day: number }[] = [];
    if (!this.isCount)
      for (const f of this.def.festivals) {
        const every = Math.max(1, Math.floor(f.every || 1));
        if (mod(y - (f.offset || 0), every) !== 0) continue;
        if (f.from !== undefined && y < f.from) continue;
        if (f.until !== undefined && y > f.until) continue;
        const r = f.rule;
        if (r.kind === 'date') {
          const d = this.toDay({ year: y, item: r.item, day: r.day });
          if (typeof d === 'number') out.push({ festival: f, day: d });
        } else if (r.kind === 'weekday') {
          const parts = this.layout(y).filter((l) => l.index === r.item);
          const hits: number[] = [];
          for (const l of parts)
            for (let i = 0; i < l.length; i++) if (this.weekday(l.start + i)?.index === r.weekday) hits.push(l.start + i);
          const pick = r.nth === -1 ? hits.at(-1) : hits[r.nth - 1];
          if (pick !== undefined) out.push({ festival: f, day: pick });
        } else {
          const moon = this.def.moons.find((m) => m.id === r.moon);
          const d = this.toDay({ year: y, item: r.item, day: r.day });
          if (moon && typeof d === 'number') out.push({ festival: f, day: nextPhaseDay(moon, d, r.phase) });
        }
      }
    if (this.festCache.size > 500) this.festCache.clear();
    this.festCache.set(y, out);
    return out;
  }

  festivalsOn(n: number): Festival[] {
    n = Math.floor(n);
    if (this.isCount || !this.def.festivals.length) return [];
    const y = this.yearOf(n);
    return [...this.festivalsInYear(y - 1), ...this.festivalsInYear(y)].filter((f) => f.day === n).map((f) => f.festival);
  }

  // ---- use range, time and formatting ---------------------------------------

  inUse(n: number): boolean {
    return n >= this.inUseFrom && n <= this.inUseUntil;
  }

  get useRange(): { from: number; until: number } {
    return { from: this.inUseFrom, until: this.inUseUntil };
  }

  /** a fraction of a day as a time, e.g. "14:30" or "3rd hour of the night" */
  formatTime(fraction: number): string {
    const t = this.def.time;
    const hours = Math.max(1, Math.floor(t.hours || 24));
    const minutes = Math.max(1, Math.floor(t.minutes || 60));
    const total = Math.round(mod(fraction, 1) * hours * minutes);
    const h = Math.floor(total / minutes) % hours;
    const m = total % minutes;
    const mm = String(m).padStart(String(minutes - 1).length, '0');
    if (t.hourNames[h]) return m ? `${t.hourNames[h]}, ${mm}` : t.hourNames[h];
    if (t.scheme === 'daynight') {
      const half = Math.ceil(hours / 2);
      const label = h < half ? `${ordinal(h + 1)} hour of the day` : `${ordinal(h - half + 1)} hour of the night`;
      return m ? `${label}, minute ${m}` : label;
    }
    return `${String(h).padStart(String(hours - 1).length, '0')}:${mm}`;
  }

  monthNumber(d: CalDate): number {
    const items = this.itemsOf(d.phase);
    let n = 0;
    for (let i = 0; i <= d.item && i < items.length; i++) if (items[i].kind === 'month') n++;
    return n;
  }

  format(n: number, precision: Precision = 'day', template?: string, show: EraShow = {}): string {
    n = Math.floor(n);
    if (!this.ok) return '?';
    if (!this.inUse(n)) return '—';
    if (this.isCount) return this.countDigits(n).join('.');
    const d = this.fromDay(n);
    const item = this.item(d);
    const f = this.def.formats;
    let tpl = template;
    if (!tpl) {
      if (precision === 'year') tpl = f.year;
      else if (item?.kind === 'intercalary') tpl = f.intercalary;
      else tpl = precision === 'month' ? f.month : f.date;
    }
    if (precision !== 'day' && !template) tpl = tpl.replace(/\{(d|D|d\?|w|wn|wk|wd)\}/g, '');
    return this.render(tpl, n, d, item, show.plain ? null : this.eraShown(n, this.lastDayOf(n, precision), show.chosen)).replace(/\s+/g, ' ').replace(/\s+([,.)])/g, '$1').trim();
  }

  private besideYear(shown: { era: Era; day: number | null } | null): string {
    if (!shown || !this.def.eraInDates) return '';
    return this.def.eraInDates === 'name' ? `, ${shown.era.name}` : ` (${this.eraYearLabel(shown.era, shown.day) ?? shown.era.name})`;
  }

  private render(tpl: string, n: number, d: CalDate, item: YearItem | undefined, shown: { era: Era; day: number | null } | null): string {
    let wd: WeekdayInfo | null | undefined;
    const weekday = () => (wd === undefined ? (wd = this.weekday(n)) : wd);
    return tpl.replace(/\{([a-zA-Z?]+)(?::([^}]+))?\}/g, (whole, tok: string, arg?: string) => {
      switch (tok) {
        case 'd':
          return String(d.day);
        case 'd?':
          return item && this.itemLength(d.item, d.year) > 1 ? String(d.day) : '';
        case 'D':
          return ordinal(d.day);
        case 'wd':
          return weekday() ? ordinal(weekday()!.index + 1) : '';
        case 'M':
          return item?.name ?? '';
        case 'Ms':
          return item?.short || item?.name || '';
        case 'm':
          return String(this.monthNumber(d));
        case 'Y':
          return this.yearLabelOfYear(d.year) + this.besideYear(shown);
        case 'y':
          return (shown && this.eraYearText(shown.era, shown.day)) ?? this.yearLabelOfYear(d.year);
        case 'E':
          return shown?.era.name ?? '';
        case 'e':
          return shown?.era.abbr ?? '';
        case 'w':
          return weekday()?.name ?? '';
        case 'wn':
          return weekday() ? String(weekday()!.index + 1) : '';
        case 'wk':
          return weekday() ? ordinalWord(weekday()!.weekOfItem) : '';
        case 'W':
          return this.def.week.name;
        case 'G':
          return item?.group ?? '';
        case 'yn':
          return this.yearName(d.year) ?? '';
        case 'S':
          return this.season(n)?.name ?? '';
        case 'c': {
          const c = this.def.cycles.find((x) => x.id === arg || x.name === arg);
          return c ? this.cycleValue(c, n) : '';
        }
        default:
          return whole;
      }
    });
  }
}

const compiled = new WeakMap<CalendarDef, CalendarEngine>();

/** Compile once per definition object (definitions are replaced, never mutated). */
export function compile(def: CalendarDef): CalendarEngine {
  let c = compiled.get(def);
  if (!c) {
    c = new CalendarEngine(def);
    compiled.set(def, c);
  }
  return c;
}

const readers = new WeakMap<CalendarDef, CalendarEngine>();

/**
 * The calendar by which saved dates are read, exactly as version 1.0.1 read them: with the eras from before their first change.
 * An `end` never counts here, because it would change the years of an era that counts down.
 */
export function readerOf(def: CalendarDef): CalendarEngine {
  let r = readers.get(def);
  if (!r) {
    const eras = def.erasAtFirst ?? def.eras;
    r = eras === def.eras && !eras.some((e) => e.end) ? compile(def) : new CalendarEngine({ ...def, eras: eras.map(({ end, ...e }) => e), erasAtFirst: undefined });
    readers.set(def, r);
  }
  return r;
}
