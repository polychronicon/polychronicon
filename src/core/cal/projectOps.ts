// Applying edited calendars and matches to a project, without losing or moving dates.

import { inNewForm, ownDate, resolveLocal, tagsForLocal } from '../dates';
import type { Entry, ManualPos, Project, Tag } from '../model';
import { isTimeTag } from '../model';
import { type CalendarEngine, compile } from './engine';
import { eraAsAtFirst } from './migrate';
import { CalSystem, dateGroups, systemOf } from './system';
import type { CalendarDef, CalendarMatch } from './types';

export interface CalendarChangeReport {
  /** dated entries whose date no longer resolves */
  lostDates: string[];
  /** entries whose date was converted because its calendar was deleted */
  converted: string[];
  /** connections that now run backwards in time */
  backwards: number;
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
  if (!old?.ok || !now?.ok || old.def === now.def) return tags;
  const year = tags.find((t) => t.type === 'year');
  const own = ownDate(old, tags);
  const word = (c: CalendarEngine) => c.def.beforeLabel.trim().toLowerCase();
  const eraTag = tags.find((t) => t.type === 'era')?.value.trim().toLowerCase();
  if (eraTag && own && !own.era && eraTag === word(old) && word(old) !== word(now)) return inNewForm(now, tags, own);
  if (eraTag || !year?.era) return tags;
  const r = resolveLocal(old, tags);
  const id = r.ok ? r.date?.chosen?.id : old.def.eras.find((e) => e.name === year.era)?.id;
  const [was, is] = [old, now].map((c) => c.def.eras.find((e) => e.id === id)?.name);
  return was && is && was !== is ? tags.map((t) => (t === year ? { ...t, era: is } : t)) : tags;
}

/** The entries of a project after these calendars came in the place of its own. */
export function entriesAfter(p: Project, calendars: CalendarDef[]): Record<string, Entry> {
  const [old, now] = [systemOf(p), new Map(calendars.map((c) => [c.id, compile(c)]))];
  const entries = { ...p.entries };
  for (const e of Object.values(p.entries)) {
    if (!e.tags.some((t) => t.type === 'era' || t.era)) continue;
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
  const report: CalendarChangeReport = { lostDates: [], converted: [], backwards: 0 };

  // the new main calendar sits at oldEpoch from the old main: every shared-count day shifts by that much
  const shift = newMain && oldSys.epoch.has(newMain) ? oldSys.epoch.get(newMain)! : 0;

  const entries = { ...p.entries };
  for (const [id, e] of Object.entries(p.entries)) {
    if (!e.tags.some(isTimeTag)) continue;
    const groups = dateGroups(e.tags, oldMain);
    let kept = groups.filter((g) => keep.has(g.calendar));
    if (!kept.length && groups.length) {
      // its only calendar is gone: rewrite the date in the new main calendar, if that one existed before
      const r = oldSys.resolve(e.tags);
      const eng = oldSys.engine(newMain);
      if (r.ok && r.date && eng && oldSys.engines.has(newMain)) {
        kept = [{ calendar: newMain, tags: tagsForLocal(eng, oldSys.local(newMain, r.date.day), r.date.precision) }];
        report.converted.push(id);
      } else kept = groups; // nothing to convert to: keep it as written
    }
    const time: Tag[] = [];
    for (const g of kept)
      for (const t of g.tags) {
        const tag: Tag = { type: t.type, value: t.value };
        if (g.calendar !== newMain) tag.calendar = g.calendar;
        if (t.era) tag.era = t.era;
        time.push(tag);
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

  const project: Project = {
    ...p,
    calendars,
    matches: matches.filter((m) => keep.has(m.a) && keep.has(m.b)),
    entries,
    manual,
    view,
  };
  if (p.aside) project.aside = { ...p.aside, manual: p.aside.manual.map(({ item: [id, m], after }) => ({ item: [id, moved(m)], after })) };

  const newSys = new CalSystem(project.calendars, project.matches, project.entries);
  const day = new Map<string, number | null>();
  for (const [id, e] of Object.entries(project.entries)) {
    const before = oldSys.resolve(p.entries[id].tags);
    const after = newSys.resolve(e.tags);
    if (before.ok && before.date && !(after.ok && after.date)) report.lostDates.push(id);
    day.set(id, after.ok && after.date ? after.date.day : null);
  }
  for (const l of project.links) {
    const a = day.get(l.source);
    const b = day.get(l.target);
    if (a != null && b != null && a > b) report.backwards++;
  }
  return { project, report };
}
