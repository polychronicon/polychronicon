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
      // `to` is the widest of these pixels per day that still has the name, found between this step and the one before
      let [to, other] = [px, above];
      for (let i = 0; i < 30 && to < other; i++) {
        const mid = Math.sqrt(to * other);
        if (chooseTickScale(eng, mid).description === name) to = mid;
        else other = mid;
      }
      if (name) out.push({ name, step, from: px, to: px === max ? max : to });
    } else if (last.step === step) last.from = px; // "Decades" also has marks every 20 and 50 years: a jump goes to every 10
  }
  return out.map(({ name, from, to }) => ({ name, from, to }));
}

/** The pixels per day on the screen that a jump to a scale aims at: well inside it. */
export const scaleAim = ({ from, to }: ScaleStop) => Math.min(Math.sqrt(from * to), from * 1.5);

/**
 * A zoom at which a line that is read by its zoom (the true scale, and Room for the lines) shows the level that `shown` pixels per day
 * on the screen name: `now` when that does already, else where a jump to it goes. `view`: the zoom of the view itself.
 */
export function zoomOfLevel(eng: CalendarEngine, now: number, shown: number, view: number, min: number, max: number): number {
  const name = chooseTickScale(eng, shown).description;
  if (chooseTickScale(eng, now * view).description === name) return now;
  const stop = scalesOf(eng, min * view, max * view).find((s) => s.name === name);
  return stop ? Math.min(max, Math.max(min, scaleAim(stop) / view)) : now;
}

/** How many zooms, evenly apart between the closest and the widest, `zoomForScale` looks at before it narrows down. */
const LOOKS = 60;

const fits = (v: number, stop: ScaleStop) => v >= stop.from && v <= stop.to;
const looks = (min: number, max: number) => Array.from({ length: LOOKS + 1 }, (_, i) => (i === LOOKS ? max : min * (max / min) ** (i / LOOKS)));

/** Has `zoomForScale` a zoom? The same answer, without narrowing it down when one of the looks already has the scale. */
export const hasZoom = (at: (zoom: number) => number, stop: ScaleStop, min: number, max: number) =>
  looks(min, max).some((zoom) => fits(at(zoom), stop)) || zoomForScale(at, stop, min, max) !== null;

/**
 * A zoom between `min` and `max` at which a place on the line has the scale `stop`, or null when the compact scale has none there.
 * `at` gives the pixels per day on the screen at that place for a zoom. It can fall when the zoom grows: a place that goes with a
 * card, such as its middle, can pass from a short stretch into a long one. So a zoom is only returned when `at` is in the scale there.
 * Of the zooms that will do, it takes the largest that is not past the aim: where a stretch stays as narrow as it can be, the rest is
 * not zoomed out for nothing. A range of zooms that lies wholly between two looks and on one side of the scale is not seen.
 */
export function zoomForScale(at: (zoom: number) => number, stop: ScaleStop, min: number, max: number): number | null {
  const zooms = looks(min, max);
  const values = zooms.map(at);
  const aim = Math.max(scaleAim(stop), values[0]);
  /** between a zoom that is not past `goal` and one that is, or the other way round */
  const narrow = (low: number, high: number, goal: number) => {
    const rising = at(low) <= goal;
    for (let i = 0; i < 30; i++) {
      const mid = Math.sqrt(low * high);
      if (at(mid) <= goal * (1 + 1e-9) === rising) low = mid;
      else high = mid;
    }
    return rising ? low : high;
  };
  let last = values.length - 1;
  while (last >= 0 && values[last] > aim) last--;
  if (last >= 0) {
    const zoom = last === LOOKS ? max : narrow(zooms[last], zooms[last + 1], aim);
    if (fits(at(zoom), stop)) return zoom;
  }
  const off = (i: number) => Math.abs(Math.log(values[i] / aim));
  const [best] = zooms.map((_, i) => i).filter((i) => fits(values[i], stop)).sort((i, j) => off(i) - off(j));
  if (best !== undefined) return zooms[best];
  for (let i = 0; i < LOOKS; i++) {
    const [a, b] = [values[i], values[i + 1]];
    if (Math.min(a, b) > stop.to || Math.max(a, b) < stop.from) continue; // the scale is not between these two
    const zoom = narrow(zooms[i], zooms[i + 1], aim);
    if (fits(at(zoom), stop)) return zoom;
  }
  return null;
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
