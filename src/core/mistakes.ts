// The mistakes in a project: what the app can show and save, but what can't be right, or can't be read. docs/designs/show-mistakes.md
//
// This is the only place that decides what is wrong. Nothing about a mistake is saved, except that the writer meant it, so a mistake is
// gone at the moment that it is repaired.

import type { CalendarEngine } from './cal/engine';
import { faultsOf } from './cal/checks';
import { dateLabel, shownDate } from './cal/dateLabel';
import { type CalSystem, type ReadDate, type ResolvedDate, systemOf } from './cal/system';
import { type LocalDate, shownWord, splitDate } from './dates';
import { type Nearest, nearestDates } from './graph';
import type { NodePos } from './layout';
import { type Entry, isTimeTag, type Meant, type Project, type Tag } from './model';
import { dayOfFn, graphOf, nameOfFn } from './ops';

/** 'damaged': a file that can't be read. That can't be meant. */
export type MistakeKind = 'damaged' | 'date' | 'double' | 'disagree' | 'match' | 'order' | 'place' | 'calendar';

export interface Mistake extends Meant {
  kind: MistakeKind;
  /** the same for as long as it is about the same thing, whatever its words */
  key: string;
  reason: string;
  /** the entries whose cards get the sign, also in lists */
  cards: string[];
  /** the connections that get the sign */
  links: string[];
  meant: boolean;
}

export const keyOf = (m: Meant) => JSON.stringify([m.kind, m.on, m.part ?? '']);
const same = (a: Meant, b: Meant) => keyOf(a) === keyOf(b) && JSON.stringify(a.words) === JSON.stringify(b.words);

// ---- dates --------------------------------------------------------------------------

/** What is said about the era of a date: the year inside it, the era that it has by itself, and what is wrong. */
export function aboutEra(eng: CalendarEngine, date: LocalDate): { year: string | null; automatic: string | null; wrong: string | null } {
  const { local, precision, chosen } = date;
  const from = Math.floor(local);
  const shown = eng.eraShown(from, eng.lastDayOf(local, precision), chosen?.id);
  const automatic = eng.eraAt(from)?.name ?? null;
  const year = shown && eng.eraYearLabel(shown.era, shown.day);
  if (chosen && !chosen.id) return { year, automatic, wrong: `There is no era called ${chosen.name}.` };
  if (chosen && shown && shown.day === null) {
    const { first, last } = eng.rangeOf(chosen.id!)!;
    const ended = last < from;
    return { year, automatic, wrong: `${shown.era.name} ${ended ? 'ended' : 'begins'} in ${eng.yearLabelOfYear(eng.yearOf(ended ? last : first))}.` };
  }
  const gap = !chosen && eng.gaps().some((g) => g.first <= from && from <= g.last);
  return { year, automatic, wrong: gap ? `There is no era in ${eng.yearLabelOfYear(eng.yearOf(from))}.` : null };
}

/** What is wrong with one date of an entry, apart from a fault in its calendar: that is a mistake of the calendar. */
export function wrongWith(sys: CalSystem, d: ReadDate): string[] {
  const out = d.problems.filter((x) => x.code !== 'calendar').map((x) => x.text);
  const eng = sys.engine(d.calendar);
  if (!d.date || !eng?.ok) return out;
  if (!eng.inUse(Math.floor(d.date.local))) out.push(`${eng.name} was not in use then.`);
  const era = eng.isCount ? null : aboutEra(eng, d.date).wrong;
  return era ? [...out, era] : out;
}

const PLURAL: Record<string, string> = { era: 'eras', year: 'years', month: 'months', day: 'days', hour: 'hours', minute: 'minutes', count: 'counts' };
const listOf = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** Two years in one date, or two of another part that there can be only one of. Each is named. */
function doubled(eng: CalendarEngine | undefined, tags: Tag[]): string[] {
  const { read, extra } = splitDate(tags);
  return Object.keys(PLURAL).flatMap((type) => {
    const said = (t: Tag) => `“${shownWord(eng, tags, t)}”`;
    const more = extra.filter((t) => t.type === type).map(said);
    if (!more.length) return [];
    const first = read.find((t) => t.type === type && t.value.trim());
    if (!first) return [`This date also holds the ${type === 'era' ? 'era' : type} ${listOf(more)}, which does not count.`];
    const n = more.length + 1;
    // in a count of days a year counts for nothing, the first one neither
    const counts = !eng || (eng.isCount ? ['count', 'hour', 'minute'].includes(type) : type !== 'count');
    return [`This date has ${n === 2 ? 'two' : n} ${PLURAL[type]}: ${listOf([said(first), ...more])}.${counts ? ' The first one counts.' : ''}`];
  });
}

const TIME_ORDER = ['year', 'era', 'month', 'day', 'hour', 'minute', 'count'];
/** the words of a date, always in one order */
const wordsOf = (tags: Tag[]) =>
  TIME_ORDER.flatMap((type) => tags.filter((t) => t.type === type).flatMap((t) => [t.value, ...(t.era ? [t.era] : [])]));

/** the words of the date that places an entry */
const placing = (sys: CalSystem, e: Entry) => {
  const { date, dates } = sys.resolve(e.tags);
  return wordsOf(dates.find((d) => d.calendar === date?.calendar)?.tags ?? []).join(' ');
};

// ---- connections --------------------------------------------------------------------

/** Why the first comes too late for the second. Both have a date. */
function whyLater(p: Project, from: Nearest, to: Nearest): string {
  const sys = systemOf(p);
  const name = nameOfFn(p);
  const [a, b] = [from, to].map((x) => sys.entryDate(p.entries[x.id])!);
  const text = (d: ResolvedDate) => dateLabel(sys, p.view.calendar, d).text;
  const eng = sys.engine(b.calendar);
  // “March 1204” before “1204”: they overlap, and without this the reason would look wrong
  const loose = b.precision !== 'day' && !!eng && from.day <= sys.abs(b.calendar, eng.lastDayOf(sys.local(b.calendar, b.day), b.precision));
  return `“${name(from.id)}” (${text(a)}) comes before “${name(to.id)}” (${text(b)}), but its date is later.${loose ? ` ${text(b)} counts from its first day.` : ''}`;
}

/** What will be wrong with a connection that is not made yet; null: nothing. */
export function orderReason(p: Project, source: string, target: string): string | null {
  const { at, to } = nearestDates(graphOf(p), dayOfFn(p));
  const [a, b] = [at.get(source), to.get(target)];
  return a && b && a.day > b.day ? whyLater(p, a, b) : null;
}

// ---- all of them --------------------------------------------------------------------

type Found = Omit<Mistake, 'key' | 'meant'>;

function find(p: Project): Found[] {
  const sys = systemOf(p);
  const out: Found[] = [];
  for (const d of p.damaged ?? []) {
    const match = p.matches.find((m) => m.kind === 'event' && m.entry === d.id && !p.entries[d.id]);
    const names = match && [match.a, match.b].map((id) => sys.def(id)?.name).join(' and ');
    out.push({ kind: 'damaged', on: [d.path], words: [], reason: `${d.reason} The file is left as it is, and is not in the project until it is repaired and the project is opened again.${names ? ` It matches ${names}, so until then they are not matched by it.` : ''}`, cards: [], links: [] });
  }
  const cards = new Map<string, string[]>(); // by calendar: entries that have no place because of its faults

  for (const e of Object.values(p.entries)) {
    if (!e.tags.some(isTimeTag)) continue;
    const { date, dates } = sys.resolve(e.tags);
    for (const d of dates) {
      const twice = doubled(sys.engine(d.calendar), d.tags);
      if (twice.length) out.push({ kind: 'double', on: [e.id], part: d.calendar, words: wordsOf(d.tags), reason: twice.join(' '), cards: [e.id], links: [] });
      if (d.problems.some((x) => x.code === 'calendar')) cards.set(d.calendar, [...(cards.get(d.calendar) ?? []), e.id]);
      const wrong = wrongWith(sys, d);
      if (!wrong.length) continue;
      const places = d.problems.length && d.date && date?.calendar === d.calendar && !e.hidden && !p.view.free && !p.manual[e.id]?.offDate;
      const eng = sys.engine(d.calendar)!;
      const at = places ? ` The card stands at ${eng.format(d.date!.local, d.date!.precision, undefined, { plain: true })}.` : '';
      out.push({ kind: 'date', on: [e.id], part: d.calendar, words: wordsOf(d.tags), reason: wrong.join(' ') + (at.includes('—') ? '' : at), cards: [e.id], links: [] });
    }
    const words = (id: string) => wordsOf(dates.find((d) => d.calendar === id)!.tags).join(' ');
    // where two calendars are not matched, a difference says nothing
    for (const o of date?.others ?? [])
      if (o.diff && [o.calendar, date!.calendar].every((id) => sys.status.get(id) !== 'unmatched')) {
        const days = `${Math.abs(o.diff)} day${Math.abs(o.diff) === 1 ? '' : 's'} ${o.diff > 0 ? 'later' : 'earlier'}`;
        const reason = `The ${sys.def(o.calendar)?.name} date is ${days} than the ${sys.def(date!.calendar)?.name} one. The first date places the entry.`;
        out.push({ kind: 'disagree', on: [e.id], part: o.calendar, words: [words(date!.calendar), words(o.calendar)], reason, cards: [e.id], links: [] });
      }
  }

  for (const m of p.matches) {
    const e = m.kind === 'event' && m.entry ? p.entries[m.entry] : undefined;
    const sides = [m.a, m.b].map((id) => sys.engine(id));
    if (!e || !sides.every((x) => x?.ok)) continue;
    const read = [m.a, m.b].map((id) => sys.localOf(e.tags, id));
    if (read.every((r) => r.date && !r.problems.length)) continue;
    const reason = `This entry matches ${sides[0]!.name} and ${sides[1]!.name}. For that it needs a date in both that can be read whole. Until then the match does not count.`;
    out.push({ kind: 'match', on: [e.id], part: m.id, words: wordsOf(e.tags), reason, cards: [e.id], links: [] });
  }

  if (p.links.length) {
    const { at, to } = nearestDates(graphOf(p), dayOfFn(p));
    const clashes = new Map<string, Found>();
    for (const l of p.links) {
      const [a, b] = [at.get(l.source), to.get(l.target)];
      if (!a || !b || a.day <= b.day) continue;
      const key = `${a.id} ${b.id}`;
      const words = () => [a, b].map((x) => placing(sys, p.entries[x.id]));
      if (!clashes.has(key)) clashes.set(key, { kind: 'order', on: [a.id, b.id], words: words(), reason: whyLater(p, a, b), cards: [], links: [] });
      clashes.get(key)!.links.push(l.id);
    }
    out.push(...clashes.values());
  }

  for (const c of p.calendars)
    for (const text of faultsOf(c)) out.push({ kind: 'calendar', on: [c.id], part: text, words: [], reason: `${c.name || 'A calendar'}: ${text}`, cards: sys.engine(c.id)?.ok ? [] : (cards.get(c.id) ?? []), links: [] });
  return out;
}

/** Why a card is at the wrong place. */
export function whyWrongPlace(p: Project, id: string, wrong: NonNullable<NodePos['wrong']>): string {
  if (wrong.kind === 'date') {
    const label = shownDate(systemOf(p), p.view.calendar, p.entries[id].tags);
    return `This card does not stand at its date${label ? `, ${label.text}` : ''}.`;
  }
  const other = `“${nameOfFn(p)(wrong.other)}”`;
  return wrong.kind === 'before' ? `This card stands before ${other}, which it follows.` : `This card stands after ${other}, which follows it.`;
}

function placesWrong(p: Project, places: ReadonlyMap<string, NodePos>): Found[] {
  const out: Found[] = [];
  for (const [id, { wrong }] of places) {
    if (!wrong || !p.entries[id]) continue;
    // Not the place itself: that changes when the dates around the card do. Moving the card takes back that it was meant (App.tsx).
    const what = wrong.kind === 'date' ? { on: [id], words: [placing(systemOf(p), p.entries[id])] } : { on: [id, wrong.other], words: [wrong.kind] };
    out.push({ kind: 'place', ...what, reason: whyWrongPlace(p, id, wrong), cards: [id], links: [] });
  }
  return out;
}

const nothing: ReadonlyMap<string, NodePos> = new Map();
let last: { p: Project; found: Found[] } | null = null;
/** what `find` reads; in another tab or at another zoom nothing has to be worked out again */
const sameFor = (a: Project, b: Project) =>
  a.entries === b.entries && a.damaged === b.damaged && a.links === b.links && a.calendars === b.calendars && a.matches === b.matches && a.manual === b.manual && a.view.calendar === b.view.calendar && a.view.free === b.view.free;

/** All mistakes, also those that are meant. `places`: the cards as the layout has them, which knows whether one is at the wrong place. */
export function mistakesOf(p: Project, places = nothing): Mistake[] {
  if (!last || !sameFor(last.p, p)) last = { p, found: find(p) };
  const meant = new Map((p.meant ?? []).map((m) => [keyOf(m), m]));
  return [...last.found, ...placesWrong(p, places)].map((m) => {
    const key = keyOf(m);
    const saved = meant.get(key);
    return { ...m, key, meant: !!saved && same(saved, m) };
  });
}

/** Say that a mistake is meant, or take that back. */
export function setMeant(p: Project, mistake: Meant, on: boolean): Project {
  const { meant = [], ...rest } = p;
  const { kind, on: about, part, words } = mistake;
  const line: Meant = { kind, on: about, ...(part === undefined ? {} : { part }), words };
  const all = [...meant.filter((m) => keyOf(m) !== keyOf(line)), ...(on ? [line] : [])];
  return all.length ? { ...rest, meant: all } : rest;
}

/** What the views show: the mistakes that are not meant, by card and by connection, and all by entry for the details panel. */
export interface Signs {
  open: Mistake[];
  meant: Mistake[];
  card(id: string): Mistake[];
  link(id: string): Mistake[];
  /** also the meant ones, as all that follow; of one calendar */
  calendar(id: string): Mistake[];
  /** of an entry, and those of connections that this entry is at an end of */
  about(id: string): Mistake[];
}

export function signsOf(all: Mistake[]): Signs {
  const open = all.filter((m) => !m.meant);
  const by = (list: Mistake[], ids: (m: Mistake) => string[]) => {
    const out = new Map<string, Mistake[]>();
    for (const m of list) for (const id of new Set(ids(m))) out.set(id, [...(out.get(id) ?? []), m]);
    return (id: string) => out.get(id) ?? [];
  };
  return {
    open,
    meant: all.filter((m) => m.meant),
    card: by(open, (m) => m.cards),
    link: by(open, (m) => m.links),
    calendar: by(all, (m) => (m.kind === 'calendar' ? m.on : [])),
    about: by(all, (m) => (m.kind === 'order' ? m.on : m.cards)),
  };
}
