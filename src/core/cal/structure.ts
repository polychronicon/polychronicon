// One set of rules for building years (a calendar has one, plus one per reform).
// All day numbers here are local to this structure: day 0 = first day of year 0.

import { newMoonTime } from './moons';
import { Counter, floorDiv, mod, PeriodTooLong } from './rules';
import type { DateParts, LeapCondition, Moon, Structure, YearItem } from './types';

export interface LayoutItem {
  index: number;
  item: YearItem;
  /** first local day */
  start: number;
  length: number;
  /** calendar day number of the first day (only differs from 1 when a reform cuts a month) */
  firstDay: number;
}

export interface LocalDate {
  year: number;
  item: number;
  day: number;
}

export function conditionCounter(c: LeapCondition, lookup: (id: string) => Counter): Counter {
  let base: Counter;
  if (c.kind === 'years') base = Counter.list(c.years);
  else if (!(c.every >= 1) || !Number.isInteger(c.every)) base = Counter.none();
  else if (c.kind === 'cycle') {
    const pos = new Set(c.positions.filter((p) => p >= 1 && p <= c.every));
    // year (offset + 1) is position 1 of the cycle
    base = Counter.periodic(c.every, (i) => pos.has(mod(i - c.offset - 1, c.every) + 1));
  } else {
    const chain = c.except.filter((e) => e.every >= 1 && Number.isInteger(e.every));
    let L = c.every;
    for (const e of chain) L = lcmSafe(L, e.every);
    base = Counter.periodic(L, (i) => {
      if (mod(i - c.offset, c.every) !== 0) return false;
      let level = 0;
      for (const e of chain) {
        if (mod(i - e.offset, e.every) !== 0) break;
        level++;
      }
      return level % 2 === 0;
    });
  }
  let out = base.bounded(c.from, c.until);
  for (const id of c.also) out = out.and(lookup(id));
  return out;
}

function lcmSafe(a: number, b: number): number {
  const g = (x: number, y: number): number => (y === 0 ? x : g(y, x % y));
  const v = (a / g(a, b)) * b;
  if (v > 1_000_000) throw new PeriodTooLong(`a rule pattern would only repeat every ${v} years`);
  return v;
}

export class StructureEngine {
  readonly mode: Structure['mode'];
  readonly items: YearItem[];
  readonly rules = new Map<string, Counter>();
  readonly errors: string[] = [];
  private exist: Counter[] = [];
  private effects: { item: number; days: number; counter: Counter; rule: Counter }[] = [];
  private moon: Moon | null = null;
  private lunationOffset = 0;
  readonly avgYear: number;
  /** count mode: days per unit, smallest first */
  readonly unitDays: number[] = [];
  private cache = new Map<number, LayoutItem[]>();

  constructor(readonly s: Structure, moons: Moon[]) {
    this.mode = s.mode;
    this.items = s.items;
    if (s.mode === 'count') {
      let d = 1;
      for (const [i, u] of (s.units ?? []).entries()) {
        if (i > 0) d *= Math.max(1, Math.floor(u.size));
        this.unitDays.push(d);
      }
      if (!this.unitDays.length) this.errors.push('A running count needs at least one unit.');
      this.avgYear = this.unitDays[Math.min(this.unitDays.length - 1, 2)] ?? 1;
      return;
    }
    // rules, resolving "also" references; cycles are reported, not followed
    const ruleById = new Map(s.rules.map((r) => [r.id, r]));
    const visiting = new Set<string>();
    const build = (id: string): Counter => {
      const done = this.rules.get(id);
      if (done) return done;
      const r = ruleById.get(id);
      if (!r) {
        this.errors.push(`A rule refers to a rule that doesn't exist.`);
        return Counter.none();
      }
      if (visiting.has(id)) {
        this.errors.push(`The rule "${r.name}" depends on itself through "only when" links.`);
        return Counter.none();
      }
      visiting.add(id);
      let c: Counter;
      try {
        c = conditionCounter(r, build);
      } catch (err) {
        if (!(err instanceof PeriodTooLong)) throw err;
        this.errors.push(`The rule "${r.name}": ${err.message}, which is too long to work with.`);
        c = Counter.none();
      }
      visiting.delete(id);
      this.rules.set(id, c);
      return c;
    };
    for (const r of s.rules) build(r.id);

    const itemIndex = new Map(s.items.map((it, i) => [it.id, i]));
    this.exist = s.items.map((it) => {
      if (!it.when) return Counter.all();
      const r = this.rules.get(it.when.rule);
      if (!r) {
        this.errors.push(`"${it.name}" only exists with a rule that doesn't exist.`);
        return Counter.all();
      }
      return it.when.not ? r.not() : r;
    });
    for (const r of s.rules) {
      const rc = this.rules.get(r.id)!;
      for (const e of r.effects) {
        const i = itemIndex.get(e.item);
        if (i === undefined) {
          this.errors.push(`The rule "${r.name}" changes a month that doesn't exist.`);
          continue;
        }
        if (!e.days) continue;
        try {
          this.effects.push({ item: i, days: e.days, counter: rc.and(this.exist[i]), rule: rc });
        } catch (err) {
          if (!(err instanceof PeriodTooLong)) throw err;
          this.errors.push(`The rule "${r.name}": ${err.message}, which is too long to work with.`);
        }
      }
    }

    if (s.mode === 'moon') {
      this.moon = moons.find((m) => m.id === s.moon) ?? null;
      this.lunationOffset = Math.round(s.lunationOffset ?? 0);
      if (!this.moon) this.errors.push('Months follow a moon, but no moon is chosen.');
      else if (!(this.moon.cycle > 0)) this.errors.push(`${this.moon.name} needs a cycle longer than 0 days.`);
      const monthsPerYear = this.exist.reduce((sum, c) => sum + c.density, 0);
      this.avgYear = monthsPerYear * (this.moon?.cycle ?? 0);
    } else {
      let avg = 0;
      s.items.forEach((it, i) => (avg += it.days * this.exist[i].density));
      for (const e of this.effects) avg += e.days * e.counter.density;
      this.avgYear = avg;
    }
    if (!s.items.length) this.errors.push('A year needs at least one month.');
    else if (!(this.avgYear > 0)) this.errors.push('Years have no days in them.');
  }

  ruleFires(id: string, y: number): boolean {
    return this.rules.get(id)?.fires(y) ?? false;
  }

  itemExists(i: number, y: number): boolean {
    return this.exist[i]?.fires(y) ?? false;
  }

  // ---- moon mode -------------------------------------------------------------

  private lunation(y: number): number {
    let months = 0;
    for (const c of this.exist) months += c.F(y);
    return months + this.lunationOffset;
  }
  newMoonDay(n: number): number {
    return this.moon ? Math.floor(newMoonTime(this.moon, n)) : n * 30;
  }

  // ---- year shape ------------------------------------------------------------

  /** local day on which year y begins */
  yearStart(y: number): number {
    if (this.mode === 'moon') return this.newMoonDay(this.lunation(y));
    if (this.mode === 'count') return 0;
    let d = 0;
    this.items.forEach((it, i) => (d += it.days * this.exist[i].F(y)));
    for (const e of this.effects) d += e.days * e.counter.F(y);
    return d;
  }

  /** days outside the week in years before y (only in 'year' mode) */
  pausedBeforeYear(y: number): number {
    if (this.mode !== 'year') return 0;
    let d = 0;
    this.items.forEach((it, i) => {
      if (it.kind === 'intercalary' && !it.inWeek) d += it.days * this.exist[i].F(y);
    });
    for (const e of this.effects) {
      const it = this.items[e.item];
      if (it.kind === 'intercalary' && !it.inWeek) d += e.days * e.counter.F(y);
    }
    return d;
  }

  yearLength(y: number): number {
    return this.yearStart(y + 1) - this.yearStart(y);
  }

  /** the existing items of year y with their local start days */
  layout(y: number): LayoutItem[] {
    const hit = this.cache.get(y);
    if (hit) return hit;
    const out: LayoutItem[] = [];
    if (this.mode === 'moon') {
      let n = this.lunation(y);
      this.items.forEach((item, index) => {
        if (!this.exist[index].fires(y)) return;
        const start = this.newMoonDay(n);
        out.push({ index, item, start, length: this.newMoonDay(n + 1) - start, firstDay: 1 });
        n++;
      });
    } else if (this.mode === 'year') {
      let d = this.yearStart(y);
      this.items.forEach((item, index) => {
        if (!this.exist[index].fires(y)) return;
        let len = item.days;
        for (const e of this.effects) if (e.item === index && e.rule.fires(y)) len += e.days;
        len = Math.max(0, len);
        out.push({ index, item, start: d, length: len, firstDay: 1 });
        d += len;
      });
    }
    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(y, out);
    return out;
  }

  itemLength(i: number, y: number): number {
    return this.layout(y).find((l) => l.index === i)?.length ?? 0;
  }

  /** the year local day n falls in */
  yearOf(n: number): number {
    if (this.mode === 'count') return 0;
    const start = (y: number) => this.yearStart(y);
    let y = this.avgYear > 0 ? Math.floor(n / this.avgYear) : 0;
    let lo = y;
    let hi = y;
    let step = 1;
    for (let i = 0; i < 64 && start(lo) > n; i++, step *= 2) lo -= step;
    step = 1;
    for (let i = 0; i < 64 && start(hi + 1) <= n; i++, step *= 2) hi += step;
    // largest y in [lo, hi] with start(y) <= n
    while (lo < hi) {
      const mid = lo + Math.ceil((hi - lo) / 2);
      if (start(mid) <= n) lo = mid;
      else hi = mid - 1;
    }
    y = lo;
    return y;
  }

  fromDay(n: number): LocalDate {
    const year = this.yearOf(n);
    for (const l of this.layout(year)) if (n < l.start + l.length) return { year, item: l.index, day: n - l.start + 1 };
    const last = this.layout(year).at(-1);
    return { year, item: last?.index ?? 0, day: last ? n - last.start + 1 : 1 };
  }

  /** local day of a date, or an error message */
  toDay(p: DateParts): number | string {
    const item = this.items[p.item];
    if (!item) return 'That month does not exist.';
    const l = this.layout(p.year).find((x) => x.index === p.item);
    if (!l) return `${item.name} doesn't occur in that year.`;
    if (!Number.isInteger(p.day) || p.day < 1 || p.day > l.length)
      return l.length === 1 ? `${item.name} is a single day.` : `${item.name} has ${l.length} days that year.`;
    return l.start + p.day - 1;
  }

  // ---- count mode ------------------------------------------------------------

  /** digits of a running count, largest unit first */
  countDigits(n: number): number[] {
    const u = this.unitDays;
    if (!u.length) return [n];
    const out: number[] = [];
    const top = u.length - 1;
    out.push(floorDiv(n, u[top]));
    let rest = mod(n, u[top]);
    for (let i = top - 1; i >= 0; i--) {
      out.push(Math.floor(rest / u[i]));
      rest %= u[i];
    }
    return out;
  }

  countToDay(digits: number[]): number {
    const u = this.unitDays;
    let n = 0;
    const top = u.length - 1;
    digits.forEach((v, k) => (n += v * (u[top - k] ?? 1)));
    return n;
  }
}
