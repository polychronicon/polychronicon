// Counting the years a rule fires in, without walking year by year.
//
// A Counter is a signed sum of terms. Each term is either a repeating pattern over L
// years (kept as a prefix-sum table), optionally limited to a range of years, or a
// finite list of years. Sums of such terms are closed under AND and NOT, which is
// all leap rules need ("every 4 except every 100 but every 400", "years 3, 6, 8 of a
// 19-year cycle", "from year 1200 on", "only when that other rule fires too").
//
// F(y) counts firing years in [0, y) for y >= 0 and minus those in [y, 0) for y < 0,
// so the number of firing years in [a, b) is always F(b) - F(a).

export const floorDiv = (a: number, b: number) => Math.floor(a / b);
export const mod = (a: number, b: number) => ((a % b) + b) % b;

export const MAX_PERIOD = 1_000_000;

export class PeriodTooLong extends Error {}

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
export const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

interface PTerm {
  kind: 'p';
  sign: number;
  L: number;
  bits: Uint8Array;
  /** prefix[i] = firing years in [0, i) of one period */
  prefix: Int32Array;
  lo: number;
  hi: number;
}
interface LTerm {
  kind: 'l';
  sign: number;
  years: number[];
}
type Term = PTerm | LTerm;

function pterm(L: number, bit: (i: number) => boolean, sign = 1, lo = -Infinity, hi = Infinity): PTerm {
  if (L > MAX_PERIOD) throw new PeriodTooLong(`a rule pattern would only repeat every ${L} years`);
  const bits = new Uint8Array(L);
  const prefix = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    bits[i] = bit(i) ? 1 : 0;
    prefix[i + 1] = prefix[i] + bits[i];
  }
  return { kind: 'p', sign, L, bits, prefix, lo, hi };
}

function lowerBound(a: number[], v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}

function termFires(t: Term, y: number): boolean {
  if (t.kind === 'l') {
    const i = lowerBound(t.years, y);
    return t.years[i] === y;
  }
  return y >= t.lo && y < t.hi && t.bits[mod(y, t.L)] === 1;
}

function periodicF(t: PTerm, y: number): number {
  return floorDiv(y, t.L) * t.prefix[t.L] + t.prefix[mod(y, t.L)];
}
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function termF(t: Term, y: number): number {
  if (t.kind === 'l') return lowerBound(t.years, y) - lowerBound(t.years, 0);
  if (t.lo === -Infinity && t.hi === Infinity) return periodicF(t, y);
  return periodicF(t, clamp(y, t.lo, t.hi)) - periodicF(t, clamp(0, t.lo, t.hi));
}

function andTerms(a: Term, b: Term): Term | null {
  const sign = a.sign * b.sign;
  if (a.kind === 'l' || b.kind === 'l') {
    const [l, o] = a.kind === 'l' ? [a, b] : [b as LTerm, a];
    const years = l.years.filter((y) => termFires(o, y));
    return years.length ? { kind: 'l', sign, years } : null;
  }
  const lo = Math.max(a.lo, b.lo);
  const hi = Math.min(a.hi, b.hi);
  if (lo >= hi) return null;
  const L = lcm(a.L, b.L);
  const t = pterm(L, (i) => a.bits[i % a.L] === 1 && b.bits[i % b.L] === 1, sign, lo, hi);
  return t.prefix[L] === 0 ? null : t;
}

export class Counter {
  constructor(readonly terms: Term[]) {}

  static all(): Counter {
    return new Counter([pterm(1, () => true)]);
  }
  static none(): Counter {
    return new Counter([]);
  }
  static periodic(L: number, bit: (i: number) => boolean, lo = -Infinity, hi = Infinity): Counter {
    const t = pterm(L, bit, 1, lo, hi);
    return t.prefix[L] === 0 || lo >= hi ? Counter.none() : new Counter([t]);
  }
  static list(years: number[]): Counter {
    const ys = [...new Set(years.filter((y) => Number.isInteger(y)))].sort((a, b) => a - b);
    return ys.length ? new Counter([{ kind: 'l', sign: 1, years: ys }]) : Counter.none();
  }

  fires(y: number): boolean {
    let s = 0;
    for (const t of this.terms) if (termFires(t, y)) s += t.sign;
    return s > 0;
  }

  /** signed count of firing years in [0, y) */
  F(y: number): number {
    let s = 0;
    for (const t of this.terms) s += t.sign * termF(t, y);
    return s;
  }

  /** firing years in [a, b) */
  count(a: number, b: number): number {
    return this.F(b) - this.F(a);
  }

  /** long-run share of years that fire (bounded and listed rules count as 0) */
  get density(): number {
    let d = 0;
    for (const t of this.terms) if (t.kind === 'p' && t.lo === -Infinity && t.hi === Infinity) d += (t.sign * t.prefix[t.L]) / t.L;
    return d;
  }

  /** how many years until the unbounded part of the pattern repeats */
  get period(): number {
    let L = 1;
    for (const t of this.terms) if (t.kind === 'p') L = lcm(L, t.L);
    return L;
  }

  and(o: Counter): Counter {
    const out: Term[] = [];
    for (const a of this.terms)
      for (const b of o.terms) {
        const t = andTerms(a, b);
        if (t) out.push(t);
      }
    return new Counter(out);
  }

  not(): Counter {
    return new Counter([...Counter.all().terms, ...this.terms.map((t) => ({ ...t, sign: -t.sign }))]);
  }

  /** limit to absolute years [from, until] (either may be missing) */
  bounded(from?: number, until?: number): Counter {
    if (from === undefined && until === undefined) return this;
    const lo = from ?? -Infinity;
    const hi = until === undefined ? Infinity : until + 1;
    return this.and(new Counter([pterm(1, () => true, 1, lo, hi)]));
  }

  /** the next `n` firing years from `start` on (inclusive) */
  next(start: number, n: number, limit = 100_000): number[] {
    const out: number[] = [];
    for (let y = start; out.length < n && y < start + limit; y++) if (this.fires(y)) out.push(y);
    return out;
  }
}
