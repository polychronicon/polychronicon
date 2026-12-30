// Time-axis ticks in the viewing calendar.

import type { CalendarEngine } from './engine';
import type { CalSystem } from './system';

export interface Tick {
  /** shared day count */
  day: number;
  label: string;
  major: boolean;
}

export interface TickScale {
  unit: 'day' | 'month' | 'year' | 'count';
  /** years per tick / count units per tick */
  step: number;
  /** count calendars: which unit (0 = smallest) */
  level?: number;
  description: string;
}

const NICE = [1, 2, 5];

function monthsPerYear(eng: CalendarEngine): number {
  const items = eng.itemsOf(eng.phases.length - 1).filter((i) => i.kind === 'month').length;
  return Math.max(1, items);
}

export function chooseTickScale(eng: CalendarEngine, pxPerDay: number): TickScale {
  if (eng.isCount) {
    const units = eng.def.structure.units ?? [];
    const days = eng.phases[0].engine.unitDays;
    for (let k = 0; k < days.length; k++)
      for (const s of NICE) {
        const top = k === days.length - 1;
        const next = days[k + 1];
        const span = days[k] * s;
        if (!top && next && span >= next) continue;
        if (pxPerDay * span >= 80) return { unit: 'count', step: s, level: k, description: `${s === 1 ? '' : `${s} `}${units[k]?.name ?? 'units'}${s === 1 ? 's' : 's'}` };
      }
    const k = Math.max(0, days.length - 1);
    for (let mag = 10; mag < 1e12; mag *= 10)
      for (const s of NICE)
        if (pxPerDay * days[k] * s * mag >= 80) return { unit: 'count', step: s * mag, level: k, description: `${(s * mag).toLocaleString('en')} ${units[k]?.name ?? 'units'}s` };
    return { unit: 'count', step: 1e12, level: k, description: '' };
  }
  const yearLen = eng.avgYear || 1;
  const monthLen = yearLen / monthsPerYear(eng);
  if (pxPerDay >= 22) return { unit: 'day', step: 1, description: 'Days' };
  if (pxPerDay * monthLen >= 70) return { unit: 'month', step: 1, description: 'Months' };
  for (let mag = 1; mag < 1e12; mag *= 10)
    for (const s of NICE) {
      const step = s * mag;
      if (pxPerDay * yearLen * step >= 80) {
        const description = step === 1 ? 'Years' : step < 10 ? `${step} years` : step < 100 ? 'Decades' : step < 1000 ? 'Centuries' : 'Millennia';
        return { unit: 'year', step, description };
      }
    }
  return { unit: 'year', step: 1e12, description: 'Aeons' };
}

/** A scale that the badge can name, with the pixels per day on the screen at which it has its closest marks. */
export interface ScaleStop {
  name: string;
  from: number;
  to: number;
}

/** The scales of a calendar between `min` and `max` pixels per day, from the closest to the widest. */
export function scalesOf(eng: CalendarEngine, min: number, max: number): ScaleStop[] {
  const out: (ScaleStop & { step: number })[] = [];
  // asked of chooseTickScale, so that the list can't differ from what the axis does
  for (let px = max, above = max; px >= min; above = px, px /= 1.01) {
    const { description: name, step } = chooseTickScale(eng, px);
    const last = out[out.length - 1];
    if (last?.name !== name) {
      if (name) out.push({ name, step, from: px, to: above });
    } else if (last.step === step) last.from = px; // "Decades" also has marks every 20 and 50 years: a jump goes to every 10
  }
  return out.map(({ name, from, to }) => ({ name, from, to }));
}

/** The pixels per day on the screen that a jump to a scale aims at: well inside it. */
export const scaleAim = ({ from, to }: ScaleStop) => Math.min(Math.sqrt(from * to), from * 1.5);

/**
 * The zoom between `min` and `max` at which a place on the line has the scale `stop`. `at` gives the pixels per day on the screen at
 * that place for a zoom, and never falls when the zoom grows. In the compact scale a stretch between two dates has a narrowest and a
 * widest width: null means that no zoom gives this scale there.
 */
export function zoomForScale(at: (zoom: number) => number, stop: ScaleStop, min: number, max: number): number | null {
  const [lowest, highest] = [at(min), at(max)];
  if (highest < stop.from || lowest >= stop.to) return null;
  // the largest zoom that is not past the aim: where a stretch stays as narrow as it can be, the rest is not zoomed out for nothing
  const aim = Math.max(scaleAim(stop), lowest);
  if (highest <= aim) return max;
  let [lo, hi] = [min, max];
  for (let i = 0; i < 50; i++) {
    const mid = Math.sqrt(lo * hi);
    if (at(mid) <= aim * (1 + 1e-9)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Ticks covering [fromDay, toDay] of the shared day count, in calendar `id`. */
export function generateTicks(sys: CalSystem, id: string, fromDay: number, toDay: number, scale: TickScale, max = 400): Tick[] {
  const eng = sys.engine(id);
  const ticks: Tick[] = [];
  if (!eng || !eng.ok || !(toDay > fromDay)) return ticks;
  const from = sys.local(id, fromDay);
  const to = sys.local(id, toDay);
  const { from: useFrom, until: useUntil } = eng.useRange;
  const push = (local: number, label: string, major: boolean) => {
    if (local < useFrom || local > useUntil) return;
    ticks.push({ day: sys.abs(id, local), label, major });
  };

  if (scale.unit === 'count') {
    const unit = eng.phases[0].engine.unitDays[scale.level ?? 0] ?? 1;
    const span = unit * scale.step;
    const start = Math.floor(from / span) * span;
    for (let n = start; n <= to + span && ticks.length < max; n += span)
      push(n, eng.countDigits(n).join('.'), Math.round(n / span) % 5 === 0);
    return ticks;
  }
  const y0 = eng.yearOf(from);
  const y1 = eng.yearOf(to);
  if (scale.unit === 'year') {
    // round in the years that the writer sees. Without a year 0 they go 2, 1, 1 BC, 2 BC, so what is round there is one further on in the count
    const own = (n: number) => eng.ownOf(n <= 0 && scale.step > 1 && !eng.def.yearZero ? n + 1 : n);
    const end = eng.overallOf(y1) + scale.step;
    for (let n = Math.floor((eng.overallOf(y0) - 1) / scale.step) * scale.step; n <= end && ticks.length < max; n += scale.step)
      push(eng.yearStart(own(n)), eng.yearLabelOfYear(own(n)), n % (scale.step * 5) === 0);
    return ticks;
  }
  if (scale.unit === 'month') {
    for (let y = y0; y <= y1 && ticks.length < max; y++) {
      const lay = eng.layout(y);
      lay.forEach((l, i) => {
        if (ticks.length >= max || l.start < from - 400 || l.start > to) return;
        const first = i === 0;
        push(l.start, first ? `${l.item.name} ${eng.yearLabelOfYear(y)}` : l.item.name, first);
      });
    }
    return ticks;
  }
  for (let d = Math.floor(from); d <= to && ticks.length < max; d++) {
    const cd = eng.fromDay(d);
    const item = eng.item(cd);
    const layoutPart = cd.day === 1 || eng.layout(cd.year).some((l) => l.start === d);
    push(d, layoutPart ? `${item?.name ?? ''} ${eng.yearLabel(d, cd)}`.trim() : `${cd.day}`, layoutPart);
  }
  return ticks;
}

export interface AxisLabel {
  /** the middle, in screen px */
  x: number;
  text: string;
  major: boolean;
  /** the first of a stretch of months or days, which says the month and the year */
  lead?: boolean;
}

/**
 * Which labels along the axis are written, so that none stands over another. Those that say which month and year it is come first:
 * the first of each stretch, then the major ones, then the rest.
 */
export function labelsShown(labels: AxisLabel[]): boolean[] {
  const width = (l: AxisLabel) => l.text.length * 6.5;
  const rank = (l: AxisLabel) => (l.lead ? 0 : l.major ? 1 : 2);
  const shown = labels.map(() => false);
  const placed: AxisLabel[] = [];
  for (const i of labels.map((_, i) => i).sort((a, b) => rank(labels[a]) - rank(labels[b]) || labels[a].x - labels[b].x)) {
    const l = labels[i];
    const apart = (o: AxisLabel) => Math.abs(l.x - o.x) > Math.max(l.major ? 60 : 38, (width(l) + width(o)) / 2 + 12);
    if (!placed.every(apart)) continue;
    placed.push(l);
    shown[i] = true;
  }
  return shown;
}

/** A long stretch of time in words ("≈ 1,200 years"), in the given calendar. */
export function describeSpan(eng: CalendarEngine | undefined, days: number): string {
  if (!eng || !eng.ok) return `≈ ${Math.round(days).toLocaleString('en')} days`;
  if (eng.isCount) {
    const units = eng.def.structure.units ?? [];
    const dd = eng.phases[0].engine.unitDays;
    for (let k = dd.length - 1; k >= 0; k--)
      if (days >= dd[k] * 2 || k === 0) return `≈ ${Math.round(days / dd[k]).toLocaleString('en')} ${units[k]?.name ?? 'day'}s`;
  }
  const years = days / (eng.avgYear || 365);
  if (years >= 2) return `≈ ${Math.round(years).toLocaleString('en')} years`;
  const months = years * monthsPerYear(eng);
  if (months >= 2) return `≈ ${Math.round(months)} months`;
  return `${Math.round(days)} days`;
}
