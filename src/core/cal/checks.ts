// Checking a calendar while it is being built: hard errors (it can't work like
// this), warnings (it works, but probably not as intended) and facts to check by eye.

import { type CalendarEngine, compile } from './engine';
import { lcm } from './rules';
import type { StructureEngine } from './structure';
import type { CalendarDef, Structure } from './types';

export interface Fact {
  label: string;
  value: string;
}

export interface CheckReport {
  errors: string[];
  warnings: string[];
  facts: Fact[];
}

const fmt = (n: number, digits = 4) => (Number.isInteger(n) ? String(n) : n.toFixed(digits).replace(/0+$/, '').replace(/\.$/, ''));
const plural = (n: number, w: string) => `${fmt(n, 1)} ${w}${n === 1 ? '' : 's'}`;

/** can rules make an item shorter than 0 days? checked year by year over the rule pattern */
function negativeCheck(eng: StructureEngine, where: string, out: CheckReport, label: (y: number) => string) {
  const s = eng.s;
  if (s.mode !== 'year') return;
  const pre = where ? `${where}: ` : '';
  let period = 1;
  for (const r of s.rules) if (r.kind !== 'years') period = lcm(period, Math.max(1, r.every));
  const years = Math.min(period * 2, 20000);
  for (const [i, it] of s.items.entries()) {
    const fx = s.rules.flatMap((r) => r.effects.filter((e) => e.item === it.id && e.days < 0).map(() => r));
    if (!fx.length) continue;
    for (let y = -years / 2; y < years / 2; y++) {
      if (!eng.itemExists(i, y)) continue;
      let len = it.days;
      for (const r of s.rules) if (eng.ruleFires(r.id, y)) for (const e of r.effects) if (e.item === it.id) len += e.days;
      if (len < 0) {
        out.errors.push(`${pre}Rules make "${it.name}" shorter than 0 days, for example in year ${label(y)}.`);
        break;
      }
    }
  }
}

function structureChecks(s: Structure, where: string, out: CheckReport) {
  const pre = where ? `${where}: ` : '';
  if (s.mode === 'count') {
    (s.units ?? []).forEach((u, i) => {
      if (i > 0 && !(u.size >= 1)) out.errors.push(`${pre}Each ${u.name || 'unit'} needs at least 1 of the unit before it.`);
    });
    return;
  }
  const names = new Map<string, number>();
  for (const it of s.items) {
    const k = it.name.trim().toLowerCase();
    names.set(k, (names.get(k) ?? 0) + 1);
    if (!it.name.trim()) out.errors.push(`${pre}Every month and festival day needs a name.`);
    if (s.mode === 'moon' && it.kind === 'intercalary')
      out.errors.push(`${pre}"${it.name}": when months follow a moon, there can't be days outside the months.`);
    if (s.mode === 'year' && it.days === 0 && !s.rules.some((r) => r.effects.some((e) => e.item === it.id && e.days > 0)))
      out.errors.push(`${pre}"${it.name}" has no days.`);
  }
  for (const [k, n] of names) if (n > 1 && k) out.warnings.push(`${pre}${n} items are called "${k}", so typing that name in a date is ambiguous.`);
  for (const r of s.rules) {
    if (r.kind !== 'years' && !(r.every >= 1)) out.errors.push(`${pre}The rule "${r.name}" needs an interval of at least 1 year.`);
    if (r.kind === 'cycle') {
      if (!r.positions.length) out.warnings.push(`${pre}The rule "${r.name}" has no years picked in its cycle, so it never applies.`);
      const bad = r.positions.filter((p) => p < 1 || p > r.every);
      if (bad.length) out.errors.push(`${pre}The rule "${r.name}" picks year ${bad.join(', ')} of a ${r.every}-year cycle.`);
    }
    if (r.kind === 'every') for (const e of r.except) if (!(e.every >= 1)) out.errors.push(`${pre}An exception in "${r.name}" needs an interval of at least 1.`);
    if (r.kind === 'years' && !r.years.length) out.warnings.push(`${pre}The rule "${r.name}" lists no years.`);
    if (r.from !== undefined && r.until !== undefined && r.from > r.until)
      out.errors.push(`${pre}The rule "${r.name}" stops before it starts.`);
    if (s.mode === 'year' && !r.effects.length && !s.items.some((it) => it.when?.rule === r.id) && !s.rules.some((o) => o.also.includes(r.id)))
      out.warnings.push(`${pre}The rule "${r.name}" doesn't change anything yet: give it an effect, or make a month depend on it.`);
    if (s.mode === 'moon' && r.effects.length) out.warnings.push(`${pre}Months follow the moon, so "${r.name}" can't add days; it can only add or remove months.`);
  }
}

/** "The years 3111 to 3119 have", or the days when it does not begin or end at New Year */
function stretch(cal: CalendarEngine, { first, last }: { first: number; last: number }): string {
  const [a, b] = [cal.yearOf(first), last === Infinity ? Infinity : cal.yearOf(last)];
  const day = (n: number) => cal.format(n, 'day', undefined, { plain: true });
  const whole = cal.yearStart(a) === first;
  if (b === Infinity) return whole ? `The years from ${cal.yearLabelOfYear(a)} on have` : `The time from ${day(first)} on has`;
  if (!whole || cal.yearStart(b + 1) - 1 !== last) return `The time from ${day(first)} to ${day(last)} has`;
  return a === b ? `The year ${cal.yearLabelOfYear(a)} has` : `The years ${cal.yearLabelOfYear(a)} to ${cal.yearLabelOfYear(b)} have`;
}

const gapsOf = (cal: CalendarEngine) => cal.gaps().map((g) => `${stretch(cal, g)} no era.`);

const faults = new WeakMap<CalendarDef, string[]>();
/** What makes a calendar a mistake: its errors, and years without an era when the writer said that there are none. */
export function faultsOf(def: CalendarDef): string[] {
  if (!faults.has(def)) {
    const { errors } = checkCalendar(def);
    const cal = compile(def);
    faults.set(def, [...new Set([...errors, ...(cal.ok && !cal.isCount ? gapsOf(cal) : [])])]);
  }
  return faults.get(def)!;
}

export function checkCalendar(def: CalendarDef, fromYear = 0): CheckReport {
  const out: CheckReport = { errors: [], warnings: [], facts: [] };
  if (!def.name.trim()) out.errors.push('The calendar needs a name.');
  structureChecks(def.structure, '', out);
  for (const f of def.reforms) structureChecks(f.structure, f.name, out);
  const cal = compile(def);
  for (const e of cal.errors) if (!out.errors.includes(e)) out.errors.push(e);
  if (!cal.ok) return out;
  cal.phases.forEach((p, k) => negativeCheck(p.engine, p.reform?.name ?? '', out, (y) => cal.yearLabelOfYear(y)));

  const isCount = cal.isCount;
  // eras
  if (!isCount) {
    const names = new Map<string, number>();
    for (const e of def.eras) {
      if (!e.name.trim()) out.errors.push('Every era needs a name.');
      const key = e.name.trim().toLowerCase();
      names.set(key, (names.get(key) ?? 0) + 1);
      if (!e.start && e.direction === 'up') out.errors.push(`"${e.name}" needs a start, because it counts up.`);
      const { first, last } = cal.rangeOf(e.id)!;
      if (e.direction === 'down' && last === Infinity) out.errors.push(`"${e.name}" counts down, so it has to end: on a date, or because another era follows it.`);
      if (last < first) out.warnings.push(`"${e.name}" ends before it starts.`);
    }
    for (const [k, n] of names) if (n > 1 && k) out.warnings.push(`${n} eras are called "${k}", so choosing that name for a date is ambiguous.`);
    out.warnings.push(...gapsOf(cal));
    if (def.inUse.from && def.inUse.until) {
      const a = cal.toDay(def.inUse.from);
      const b = cal.toDay(def.inUse.until);
      if (typeof a === 'string') out.errors.push(`The first day in use is not a date: ${a}`);
      if (typeof b === 'string') out.errors.push(`The last day in use is not a date: ${b}`);
      if (typeof a === 'number' && typeof b === 'number' && a > b) out.errors.push('The calendar stops being used before it starts.');
    }
    for (const f of def.festivals) {
      if (f.rule.kind === 'moon' && !def.moons.some((m) => m.id === (f.rule as any).moon)) out.warnings.push(`The festival "${f.name}" follows a moon that doesn't exist.`);
      if (!def.structure.items[f.rule.item]) out.warnings.push(`The festival "${f.name}" is in a month that doesn't exist.`);
    }
    if (def.seasonMode === 'solar' && !(def.solarYear && def.solarYear > 0))
      out.warnings.push('Seasons follow the sun, but the length of the sun’s year is not set.');
  }
  for (const m of def.moons) if (!(m.cycle > 0)) out.errors.push(`${m.name} needs a cycle longer than 0 days.`);
  for (const c of def.cycles) {
    if (c.type === 'wheels' && !c.wheels.some((w) => w.length > 0)) out.warnings.push(`The cycle "${c.name}" has no wheels yet.`);
    if (c.type === 'segments' && !c.segments.some((g) => g.days > 0)) out.warnings.push(`The cycle "${c.name}" has no parts yet.`);
  }

  // drift against the sun
  const avg = cal.avgYear;
  if (!isCount && def.solarYear && def.solarYear > 0) {
    const diff = avg - def.solarYear;
    if (Math.abs(diff) > 1e-6) {
      const dir = diff > 0 ? 'later' : 'earlier';
      const msg =
        Math.abs(diff) >= 1
          ? `Your year averages ${fmt(avg)} days but the sun’s year is ${fmt(def.solarYear)}, so the seasons come about ${fmt(Math.abs(diff), 1)} days ${dir} in the calendar every year.`
          : `Your year averages ${fmt(avg)} days but the sun’s year is ${fmt(def.solarYear)}, so the seasons slide 1 day ${dir} every ${fmt(1 / Math.abs(diff), 0)} years.`;
      if (Math.abs(diff) > 0.01) out.warnings.push(msg);
      else out.facts.push({ label: 'Drift against the sun', value: msg });
    }
  }
  // lunar months that don't match their moon
  if (!isCount && def.structure.mode === 'year' && (def.kind === 'lunar' || def.kind === 'lunisolar') && def.moons[0]?.cycle > 0) {
    const months = def.structure.items.filter((i) => i.kind === 'month').length;
    if (months) {
      const avgMonth = avg / months;
      const m = def.moons[0];
      const diff = avgMonth - m.cycle;
      if (Math.abs(diff) > 0.001)
        out.warnings.push(`Months average ${fmt(avgMonth)} days but ${m.name} takes ${fmt(m.cycle)}, so new moons drift 1 day every ${fmt(1 / Math.abs(diff), 0)} months.`);
    }
  }

  // facts
  if (isCount) {
    const units = def.structure.units ?? [];
    const sizes: string[] = [];
    let d = 1;
    units.forEach((u, i) => {
      if (i > 0) d *= u.size;
      sizes.push(`1 ${u.name} = ${d.toLocaleString('en')} days`);
    });
    out.facts.push({ label: 'Units', value: sizes.join(' · ') });
  } else {
    out.facts.push({ label: 'Average year', value: `${fmt(avg, 5)} days` });
    let min = Infinity;
    let max = -Infinity;
    for (let y = fromYear - 200; y < fromYear + 200; y++) {
      const l = cal.yearLength(y);
      min = Math.min(min, l);
      max = Math.max(max, l);
    }
    out.facts.push({ label: 'Year lengths', value: min === max ? `${min} days` : `${min} to ${max} days` });
    let period = 1;
    for (const r of def.structure.rules) {
      period = lcm(period, Math.max(1, r.kind === 'years' ? 1 : r.every));
      if (r.kind === 'every') for (const e of r.except) period = lcm(period, Math.max(1, e.every));
    }
    if (def.structure.mode === 'year' && period > 1 && period <= 1_000_000) {
      const days = cal.phases[0].engine.yearStart(period) - cal.phases[0].engine.yearStart(0);
      out.facts.push({ label: 'Leap pattern repeats', value: `every ${plural(period, 'year')} (${days.toLocaleString('en')} days)` });
      const wl = def.week.names.length || def.week.length;
      if (wl > 1 && def.week.reset === 'never') {
        const weekDays = days - (cal.phases[0].engine.pausedBeforeYear(period) - cal.phases[0].engine.pausedBeforeYear(0));
        let k = 1;
        while ((k * weekDays) % wl !== 0 && k < wl) k++;
        out.facts.push({ label: 'Weekdays repeat', value: `the same dates fall on the same weekdays every ${plural(k * period, 'year')}` });
      }
    }
    if (def.structure.mode === 'moon') {
      const per = def.structure.items.length ? avg / (def.moons.find((m) => m.id === def.structure.moon)?.cycle || 1) : 0;
      out.facts.push({ label: 'Months per year', value: fmt(per, 3) });
    }
    for (const r of def.structure.rules) {
      const eng = cal.phases[0].engine;
      const c = eng.rules.get(r.id);
      if (!c) continue;
      const next = c.next(fromYear, 5);
      out.facts.push({ label: `Next “${r.name}”`, value: next.length ? next.map((y) => cal.yearLabelOfYear(y)).join(', ') : 'not in the next 100,000 years' });
    }
    const wl = def.week.names.length || def.week.length;
    if (wl > 0) {
      const ny = cal.yearStart(fromYear + 1);
      const w = cal.weekday(ny);
      out.facts.push({ label: 'Next New Year', value: `${cal.format(ny)}${w ? ` is a ${w.name}` : ' is outside the week'}` });
    }
  }
  for (const c of def.cycles) {
    const L = c.type === 'segments' ? c.segments.reduce((s, g) => s + g.days, 0) : c.wheels.reduce((a, w) => (w.length > 0 ? lcm(a, w.length) : a), 1);
    if (L > 0) out.facts.push({ label: c.name, value: `repeats every ${plural(L, c.unit)}` });
  }
  for (const m of def.moons) out.facts.push({ label: m.name, value: `${fmt(m.cycle)}-day cycle${m.erratic ? `, wanders up to ±${Math.round((m.erratic * 100) / 2)}%` : ''}` });
  return out;
}
