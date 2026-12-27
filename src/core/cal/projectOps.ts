// Applying edited calendars and matches to a project, without losing or moving dates.

import { tagsForLocal } from '../dates';
import type { ManualPos, Project, Tag } from '../model';
import { isTimeTag } from '../model';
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

export function applyCalendars(p: Project, calendars: CalendarDef[], matches: CalendarMatch[]): { project: Project; report: CalendarChangeReport } {
  const oldSys = systemOf(p);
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
