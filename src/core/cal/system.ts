// Several calendars in one project, matched to each other.
//
// The first calendar is the main one: its local days are the project's shared day
// count. Every other calendar sits at an offset (its epoch) from it, fixed by a
// match: a date pair ("1 Frost 1 = 12 Highsun 412") or an entry dated in both
// calendars. Matches are worked through outwards from the main calendar; the first
// match that reaches a calendar sets its offset, and any further matches are checks.

import { type ChosenEra, keptWords, type LocalDate, type LocalResult, type Problem, resolveLocal, shownWord, tagsForLocal, unreadWords, withExtras, wordsFor, writtenDate } from '../dates';
import type { Entry, Tag } from '../model';
import { isTimeTag } from '../model';
import { type CalendarEngine, compile, type EraShow, type Precision } from './engine';
import type { CalendarDef, CalendarMatch } from './types';

export interface MatchState {
  match: CalendarMatch;
  /** 'anchor' sets a calendar's offset; 'check' confirms (or contradicts) one */
  role: 'anchor' | 'check' | 'unused';
  ok: boolean;
  /** check: days of disagreement (positive: the b side is later) */
  diff?: number;
  message: string;
}

export interface ResolvedDate {
  /** shared day count, with the time of day as a fraction */
  day: number;
  precision: Precision;
  calendar: string;
  /** the date in its own calendar */
  label: string;
  /** `label` has the words of the writer: a part of them can't be read, or the calendar was not in use then. It is shown so in every calendar */
  asWritten?: true;
  /** the era that the writer chose for it */
  chosen?: ChosenEra;
  /** the same entry dated in other calendars, as far as those dates can be read whole, and how far they are off */
  others: { calendar: string; day: number; label: string; diff: number; chosen?: ChosenEra }[];
}

export interface DateGroup {
  calendar: string;
  tags: Tag[];
}

/** One date of an entry. `date`: what can be read of it. */
export interface ReadDate extends DateGroup, LocalResult {
  written: string;
}

export interface DateResult {
  /** the one that places the card: the first that can be read whole, or else in part. Dates in calendars that are not matched come after all others */
  date: ResolvedDate | null;
  /** all of them, in the order in which they are written */
  dates: ReadDate[];
}

/** Time tags split by the calendar they're written in, in order of first appearance. */
export function dateGroups(tags: Tag[], mainId: string): DateGroup[] {
  const out: DateGroup[] = [];
  for (const t of tags) {
    if (!isTimeTag(t)) continue;
    const cal = t.calendar || mainId;
    let g = out.find((x) => x.calendar === cal);
    if (!g) out.push((g = { calendar: cal, tags: [] }));
    g.tags.push(t);
  }
  return out;
}

export class CalSystem {
  readonly engines = new Map<string, CalendarEngine>();
  readonly epoch = new Map<string, number>();
  readonly status = new Map<string, 'main' | 'matched' | 'unmatched'>();
  readonly matchStates: MatchState[] = [];
  readonly mainId: string;

  constructor(
    readonly defs: CalendarDef[],
    readonly matches: CalendarMatch[],
    entries: Record<string, Entry>,
  ) {
    this.mainId = defs[0]?.id ?? '';
    for (const d of defs) this.engines.set(d.id, compile(d));
    if (!this.mainId) return;
    this.epoch.set(this.mainId, 0);
    this.status.set(this.mainId, 'main');

    // local day of each side of a match, or an error
    const sides = (m: CalendarMatch): { a: number; b: number } | string => {
      const ea = this.engines.get(m.a);
      const eb = this.engines.get(m.b);
      if (!ea || !eb) return 'One of the calendars no longer exists.';
      if (!ea.ok || !eb.ok) return 'One of the calendars has errors.';
      if (m.kind === 'event') {
        const e = m.entry ? entries[m.entry] : undefined;
        if (!e) return 'The entry used for this match no longer exists.';
        const ra = this.localOf(e.tags, m.a);
        const rb = this.localOf(e.tags, m.b);
        const wrong = ra.problems[0] ?? rb.problems[0];
        if (wrong) return `"${e.title}": ${wrong.text}`;
        if (!ra.date || !rb.date) return `"${e.title}" needs a date in both calendars.`;
        return { a: ra.date.local, b: rb.date.local };
      }
      const one = (eng: CalendarEngine, parts?: CalendarMatch['aDate'], count?: number): number | string => {
        if (eng.isCount) return typeof count === 'number' ? count : 'A count is missing.';
        if (!parts) return 'A date is missing.';
        return eng.toDay(parts);
      };
      const a = one(ea, m.aDate, m.aCount);
      const b = one(eb, m.bDate, m.bCount);
      if (typeof a === 'string') return `${ea.name}: ${a}`;
      if (typeof b === 'string') return `${eb.name}: ${b}`;
      return { a, b };
    };

    const states = new Map<string, MatchState>();
    const valid = matches.map((m) => ({ m, s: m.a === m.b ? 'A calendar can’t be matched to itself.' : sides(m) }));
    let changed = true;
    while (changed) {
      changed = false;
      for (const { m, s } of valid) {
        if (typeof s === 'string' || states.has(m.id)) continue;
        const ka = this.epoch.has(m.a);
        const kb = this.epoch.has(m.b);
        if (ka === kb) continue;
        if (ka) this.epoch.set(m.b, s.a + this.epoch.get(m.a)! - s.b);
        else this.epoch.set(m.a, s.b + this.epoch.get(m.b)! - s.a);
        const target = ka ? m.b : m.a;
        this.status.set(target, 'matched');
        states.set(m.id, { match: m, role: 'anchor', ok: true, message: `Sets where ${this.engines.get(target)!.name} sits.` });
        changed = true;
      }
    }
    for (const { m, s } of valid) {
      if (states.has(m.id)) continue;
      if (typeof s === 'string') {
        states.set(m.id, { match: m, role: 'unused', ok: false, message: s });
        continue;
      }
      if (!this.epoch.has(m.a) || !this.epoch.has(m.b)) {
        states.set(m.id, { match: m, role: 'unused', ok: false, message: 'Neither calendar is connected to the main calendar yet.' });
        continue;
      }
      const diff = s.b + this.epoch.get(m.b)! - (s.a + this.epoch.get(m.a)!);
      states.set(m.id, {
        match: m,
        role: 'check',
        ok: diff === 0,
        diff,
        message: diff === 0 ? 'Agrees with the other matches.' : `Disagrees with the other matches by ${Math.abs(diff)} day${Math.abs(diff) === 1 ? '' : 's'}.`,
      });
    }
    this.matchStates.push(...matches.map((m) => states.get(m.id)!));
    for (const d of defs)
      if (!this.epoch.has(d.id)) {
        this.epoch.set(d.id, 0);
        this.status.set(d.id, 'unmatched');
      }
  }

  engine(id: string | undefined): CalendarEngine | undefined {
    return this.engines.get(id ?? this.mainId);
  }

  def(id: string | undefined): CalendarDef | undefined {
    return this.defs.find((d) => d.id === (id ?? this.mainId));
  }

  /** a calendar id that exists (falls back to the main calendar) */
  pick(id: string | undefined): string {
    return id && this.engines.has(id) ? id : this.mainId;
  }

  abs(id: string, local: number): number {
    return local + (this.epoch.get(id) ?? 0);
  }
  local(id: string, abs: number): number {
    return abs - (this.epoch.get(id) ?? 0);
  }

  localOf(tags: Tag[], calId: string): LocalResult {
    return this.read(calId, dateGroups(tags, this.mainId).find((x) => x.calendar === calId)?.tags ?? []);
  }

  private read(calId: string, tags: Tag[]): LocalResult {
    const eng = this.engines.get(calId);
    return eng ? resolveLocal(eng, tags) : { date: null, problems: [{ code: 'no-calendar', text: 'This date is written in a calendar that isn’t in this project.' }] };
  }

  /** a shared-count day shown in a calendar ("—" when that calendar wasn't in use) */
  format(id: string, abs: number, precision: Precision = 'day', show?: EraShow): string {
    const eng = this.engines.get(id);
    if (!eng) return '?';
    const local = this.local(id, abs);
    const s = eng.format(local, precision, undefined, show);
    const frac = local - Math.floor(local);
    return precision === 'day' && frac > 1e-9 && s !== '—' ? `${s}, ${eng.formatTime(frac)}` : s;
  }

  /** the dates in an entry's tags, and where they put it on the shared day count */
  resolve(tags: Tag[]): DateResult {
    const dates = dateGroups(tags, this.mainId).map((g): ReadDate => ({ ...g, ...this.read(g.calendar, g.tags), written: writtenDate(this.engines.get(g.calendar), g.tags) }));
    type Placed = ReadDate & { date: LocalDate };
    const placed = dates.filter((d): d is Placed => !!d.date);
    const whole = placed.filter((d) => !d.problems.length);
    // the days of an unmatched calendar mean nothing on the shared count
    const shared = (d: Placed) => this.status.get(d.calendar) !== 'unmatched';
    const first = whole.find(shared) ?? placed.find(shared) ?? whole[0] ?? placed[0];
    if (!first) return { date: null, dates };
    const day = this.abs(first.calendar, first.date.local);
    const label = (d: Placed) => (d.problems.length ? '—' : this.format(d.calendar, this.abs(d.calendar, d.date.local), d.date.precision, { chosen: d.date.chosen?.id }));
    const era = (d: Placed) => (d.date.chosen ? { chosen: d.date.chosen } : {});
    const own = label(first);
    const others = whole.filter((d) => d !== first).map((d) => {
      const at = this.abs(d.calendar, d.date.local);
      const text = label(d);
      return { calendar: d.calendar, day: at, label: text === '—' ? d.written : text, diff: Math.floor(at) - Math.floor(day), ...era(d) };
    });
    return { date: { day, precision: first.date.precision, calendar: first.calendar, label: own === '—' ? first.written : own, ...(own === '—' ? { asWritten: true as const } : {}), others, ...era(first) }, dates };
  }

  entryDate(e: Entry): ResolvedDate | null {
    return this.resolve(e.tags).date;
  }

  /** weekday, moons, season, festivals and cycles of a day in a calendar */
  dayDetails(id: string, abs: number): string[] {
    const eng = this.engines.get(id);
    if (!eng || !eng.ok) return [];
    const n = Math.floor(this.local(id, abs));
    if (!eng.inUse(n)) return [];
    const out: string[] = [];
    const wd = eng.weekday(n);
    if (wd) out.push(wd.name);
    for (const f of eng.festivalsOn(n)) out.push(f.name);
    const season = eng.season(n);
    if (season) {
      const extra = [season.sunrise && season.sunset ? `sun ${season.sunrise}–${season.sunset}` : '', season.temperature ?? '', season.precipitation !== undefined ? `${season.precipitation}% rain` : '']
        .filter(Boolean)
        .join(', ');
      out.push(extra ? `${season.name} (${extra})` : season.name);
    }
    for (const c of eng.def.cycles) {
      const v = eng.cycleValue(c, n);
      if (v) out.push(`${c.name}: ${v}`);
    }
    for (const m of eng.def.moons) out.push(`${m.name}: ${eng.moonPhaseName(m, n)}`);
    return out;
  }
}

/** Whether the same day can be told in both: matches lead from both to the main calendar. A match with a calendar that has a fault leads nowhere. */
function shareDays(sys: CalSystem, a: string, b: string): boolean {
  return [a, b].every((id) => sys.status.get(id) !== 'unmatched');
}

/** The date of `from` as the same moment in `to`. Null: the calendars share no days, or the date can't be read whole. */
export function convertedDate(sys: CalSystem, from: string, to: string, tags: Tag[]): Tag[] | null {
  if (!shareDays(sys, from, to)) return null;
  const r = resolveLocal(sys.engine(from)!, tags);
  return r.date && !r.problems.length ? tagsForLocal(sys.engine(to)!, sys.local(to, sys.abs(from, r.date.local)), r.date.precision) : null;
}

/** `made`, the date converted from `tags`, with the words that the conversion did not read. */
export function withUnread(from: CalendarEngine, tags: Tag[], made: Tag[]): Tag[] {
  // a second year goes over in the writer's own words: the other calendar can count its years from somewhere else
  const unread = unreadWords(from, tags).map((w): Tag => {
    const t: Tag = w.atYear ? { type: 'era', value: w.value } : tags[w.at];
    return t.type === 'year' ? { ...t, value: shownWord(from, tags, t), typed: true } : t;
  });
  const calendar = made.find((t) => t.calendar)?.calendar;
  return withExtras(
    made,
    unread.map(({ calendar: _, ...t }) => (calendar ? { ...t, calendar } : t)),
  );
}

/** A date for which the writer chose another calendar: converted where that can be done, and else in the same words. */
export function switchedDate(sys: CalSystem, from: string, to: string, tags: Tag[]): Tag[] {
  const a = sys.engine(from);
  const b = sys.engine(to);
  if (!a || !b) return tags;
  const converted = convertedDate(sys, from, to, tags);
  return converted ? withUnread(a, tags, converted) : (shareDays(sys, from, to) ? wordsFor : keptWords)(a, b, tags);
}

let last: { defs: CalendarDef[]; matches: CalendarMatch[]; entries: Record<string, Entry>; sys: CalSystem } | null = null;

/** The calendar system of a project; rebuilt only when calendars, matches or entries change. */
export function systemOf(p: { calendars: CalendarDef[]; matches: CalendarMatch[]; entries: Record<string, Entry> }): CalSystem {
  if (last && last.defs === p.calendars && last.matches === p.matches && last.entries === p.entries) return last.sys;
  // entries only matter for event matches; reuse the system when none exist and only entries changed
  if (last && last.defs === p.calendars && last.matches === p.matches && !p.matches.some((m) => m.kind === 'event')) {
    last = { ...last, entries: p.entries };
    return last.sys;
  }
  const sys = new CalSystem(p.calendars, p.matches, p.entries);
  last = { defs: p.calendars, matches: p.matches, entries: p.entries, sys };
  return sys;
}
