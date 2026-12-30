// Applying edited calendars and matches to a project, without losing or moving dates.

import { inNewForm, ownDate, resolveLocal, tagsForLocal, yearTag, splitDate } from '../dates';
import { noteMain } from '../damaged';
import { mistakesOf } from '../mistakes';
import type { Entry, ManualPos, Meant, Project, Tag } from '../model';
import { isTimeTag } from '../model';
import { type CalendarEngine, compile } from './engine';
import { eraAsAtFirst } from './migrate';
import { CalSystem, dateGroups, systemOf, withUnread } from './system';
import type { CalendarDef, CalendarMatch } from './types';

export interface CalendarChangeReport {
  /** entries with a mistake in their date that had none before */
  lostDates: string[];
  /** entries without a place for as long as their calendar has a fault, also those that had none before */
  noPlace: string[];
  /** entries whose date was converted because its calendar was deleted */
  converted: string[];
  /** clashes between connections and dates that were not there before */
  backwards: number;
  /** two dates of one entry that do not agree any more, and matches that do not count any more */
  other: number;
}

/**
 * The calendars with the eras by which their saved dates are read, for those of which the eras changed. All that replaces the
 * calendars of a project goes through this, or a changed era moves dates.
 */
export function keepErasAtFirst(old: CalendarDef[], next: CalendarDef[]): CalendarDef[] {
  return next.map((c) => {
    const was = old.find((x) => x.id === c.id);
    if (!was || was === c) return c;
    const eras = was.eras.map(eraAsAtFirst);
    const changed = !!c.erasAtFirst || JSON.stringify(eras) !== JSON.stringify(c.eras.map(eraAsAtFirst));
    const first = was.erasAtFirst ?? (changed ? eras : undefined);
    if (JSON.stringify(first) === JSON.stringify(c.erasAtFirst)) return c;
    const { erasAtFirst, ...rest } = c;
    return first ? { ...rest, erasAtFirst: first } : rest;
  });
}

/** A date after its calendar changed: with the new name of its era, and in the new form when the word for years before year 1 changed. */
function followNames(tags: Tag[], old: CalendarEngine | undefined, now: CalendarEngine | undefined): Tag[] {
  if (!now?.ok || old?.def === now.def) return tags;
  // only the year that counts: a second one stays as it is written
  const typed = splitDate(tags).read.find((t) => t.typed);
  if (typed) {
    // the calendar can have that year now, and from here on no change of its year numbers moves the date
    const { typed: _, ...rest } = typed;
    const read = yearTag(now, typed.value);
    if (!read.typed) tags = tags.map((t) => (t === typed ? { ...rest, value: read.value } : t));
  }
  if (!old?.ok) return tags;
  const year = tags.find((t) => t.type === 'year');
  const own = ownDate(old, tags);
  const word = (c: CalendarEngine) => c.def.beforeLabel.trim().toLowerCase();
  const eraTag = tags.find((t) => t.type === 'era')?.value.trim().toLowerCase();
  if (eraTag && own && !own.era && eraTag === word(old) && word(old) !== word(now)) return inNewForm(now, tags, own);
  if (eraTag || !year?.era) return tags;
  const r = resolveLocal(old, tags);
  const id = r.date ? r.date.chosen?.id : old.def.eras.find((e) => e.name === year.era)?.id;
  const [was, is] = [old, now].map((c) => c.def.eras.find((e) => e.id === id)?.name);
  return was && is && was !== is ? tags.map((t) => (t === year ? { ...t, era: is } : t)) : tags;
}

/** The entries of a project after these calendars came in the place of its own. */
export function entriesAfter(p: Project, calendars: CalendarDef[]): Record<string, Entry> {
  const [old, now] = [systemOf(p), new Map(calendars.map((c) => [c.id, compile(c)]))];
  const entries = { ...p.entries };
  for (const e of Object.values(p.entries)) {
    if (!e.tags.some((t) => t.type === 'era' || t.era || t.typed)) continue;
    let tags = e.tags;
    for (const g of dateGroups(e.tags, old.mainId)) {
      const next = followNames(g.tags, old.engine(g.calendar), now.get(g.calendar));
      if (next === g.tags) continue;
      const at = tags.indexOf(g.tags[0]);
      const rest = tags.filter((t) => !g.tags.includes(t));
      tags = [...rest.slice(0, at), ...next, ...rest.slice(at)];
    }
    if (tags !== e.tags) entries[e.id] = { ...e, tags };
  }
  return entries;
}

export function applyCalendars(p: Project, calendars: CalendarDef[], matches: CalendarMatch[]): { project: Project; report: CalendarChangeReport } {
  const asWas = p;
  calendars = keepErasAtFirst(p.calendars, calendars);
  p = { ...p, entries: entriesAfter(p, calendars) };
  const oldSys = systemOf(asWas);
  const oldMain = p.calendars[0]?.id;
  const newMain = calendars[0]?.id;
  const keep = new Set(calendars.map((c) => c.id));
  const report: CalendarChangeReport = { lostDates: [], noPlace: [], converted: [], backwards: 0, other: 0 };

  // the new main calendar sits at oldEpoch from the old main: every shared-count day shifts by that much
  const shift = newMain && oldSys.epoch.has(newMain) ? oldSys.epoch.get(newMain)! : 0;

  const entries = { ...p.entries };
  for (const [id, e] of Object.entries(p.entries)) {
    if (!e.tags.some(isTimeTag)) continue;
    const groups = dateGroups(e.tags, oldMain);
    let kept = groups.filter((g) => keep.has(g.calendar));
    if (!kept.length && groups.length) {
      // its only calendar is gone: rewrite the date in the new main calendar, if that one existed before
      const { date, dates } = oldSys.resolve(e.tags);
      const eng = oldSys.engine(newMain);
      // one of which only a part can be read keeps its words
      const from = date && dates.find((d) => d.calendar === date.calendar && !d.problems.length);
      if (date && eng?.ok && from) {
        const made = tagsForLocal(eng, oldSys.local(newMain, date.day), date.precision);
        kept = [{ calendar: newMain, tags: withUnread(oldSys.engine(from.calendar)!, from.tags, made) }];
        report.converted.push(id);
      } else kept = groups; // nothing to convert to: keep it as written
    }
    const time: Tag[] = [];
    for (const g of kept)
      for (const t of g.tags) {
        const { calendar: _, ...tag } = t;
        time.push(g.calendar === newMain ? tag : { ...tag, calendar: g.calendar });
      }
    const tags = [...time, ...e.tags.filter((t) => !isTimeTag(t))];
    if (JSON.stringify(tags) !== JSON.stringify(e.tags)) entries[id] = { ...e, tags };
  }

  const manual: Project['manual'] = {};
  const moved = (m: ManualPos) => (shift ? { ...m, tDay: m.tDay - shift } : m);
  for (const [id, m] of Object.entries(p.manual)) manual[id] = moved(m);

  const view = { ...p.view };
  if (!keep.has(view.calendar)) view.calendar = newMain;
  if (view.prevCalendar && !keep.has(view.prevCalendar)) delete view.prevCalendar;

  const project: Project = noteMain(asWas, {
    ...p,
    calendars,
    matches: matches.filter((m) => keep.has(m.a) && keep.has(m.b)),
    entries,
    manual,
    view,
  });
  if (p.aside) project.aside = { ...p.aside, manual: p.aside.manual.map(({ item: [id, m], after }) => ({ item: [id, moved(m)], after })) };

  // what was meant about a calendar or a match that is gone
  const matched = new Set(project.matches.map((m) => m.id));
  const gone = (m: Meant) =>
    m.kind === 'calendar' ? !keep.has(m.on[0]) : m.kind === 'date' || m.kind === 'double' || m.kind === 'disagree' ? !keep.has(m.part ?? '') && p.calendars.some((c) => c.id === m.part) : m.kind === 'match' && !matched.has(m.part ?? '');
  const meant = p.meant?.filter((m) => !gone(m));
  if (meant?.length) project.meant = meant;
  else delete project.meant;

  // what is new, counted as the toolbar will count it
  const [was, now] = [asWas, project].map((x) => mistakesOf(x));
  const about = (list: typeof was, kind: string) => new Set(list.filter((m) => m.kind === kind).flatMap((m) => m.on));
  const before = about(was, 'date');
  report.lostDates = [...about(now, 'date')].filter((id) => !before.has(id));
  const newSys = systemOf(project);
  report.noPlace = Object.values(project.entries).flatMap((e) => {
    const { date, dates } = newSys.resolve(e.tags);
    return !date && dates.some((d) => d.problems.some((x) => x.code === 'calendar')) ? [e.id] : [];
  });
  const known = new Set(was.map((m) => m.key));
  const added = (kinds: string[]) => now.filter((m) => kinds.includes(m.kind) && !known.has(m.key)).length;
  report.backwards = added(['order']);
  const doubled = about(was, 'double');
  report.other = added(['disagree', 'match']) + [...about(now, 'double')].filter((id) => !doubled.has(id)).length;
  return { project, report };
}
