import { describe, expect, it } from 'vitest';
import { applyCalendars } from './cal/projectOps';
import { compile } from './cal/engine';
import { dateGroups, systemOf } from './cal/system';
import { blankDef, era, month, TEMPLATES } from './cal/templates';
import type { CalendarDef } from './cal/types';
import { copyEntries, parseClip, pasteClip, serializeClip } from './clipboard';
import { resolveLocal, wordsFor, yearTag, yearToField } from './dates';
import { parseProject, serializeProject } from './format';
import { mistakesOf } from './mistakes';
import type { Project, Tag } from './model';
import { numbers, timeline } from './testTimeline';

const withDates = (p: Project, tags: Record<string, Tag[]>): Project => ({ ...p, entries: { ...p.entries, ...Object.fromEntries(Object.entries(tags).map(([id, t]) => [id, { ...p.entries[id], tags: t }])) } });
const reopened = (p: Project) => parseProject(serializeProject(p));
const year = { mode: 'year' as const, items: [month('First', 30), month('Second', 30)], rules: [] };
const make = (more: Partial<CalendarDef> = {}): CalendarDef => ({ ...blankDef('Small', 'solar', structuredClone(year)), id: 'small', yearZero: false, beforeLabel: 'BC', ...more });
const inThe = (def: CalendarDef, tags: Tag[] = []): Project => ({ ...withDates(timeline({ a: null, b: null }), { a: tags }), calendars: [def], matches: [], view: { ...timeline({ a: null }).view, calendar: def.id } });

describe('a year that the calendar does not have', () => {
  // by the eras at first or by another year 1, “0” in a file can be a year that is there
  const defs = [make(), make({ yearOne: 500 }), make({ eras: [era('Age', 'A', 5)] }), make({ eras: [era('Age', 'A', 5)], erasAtFirst: [era('Age', 'A', 5)], yearOne: -40 })];

  it.each(defs.map((d, i) => [i, d] as const))('is kept as it was typed, with the reason, and has no place (calendar %i)', (_, def) => {
    for (const [text, reason] of [['0', 'Small has no year 0.'], ['0 BC', 'Years BC start at 1.'], ['-0', 'Small has no year 0.'], [' bc 0 ', 'Years BC start at 1.']]) {
      const tag = yearTag(compile(def), text, 'Age');
      expect(tag).toEqual({ type: 'year', value: text.trim(), era: 'Age', typed: true });
      const p = reopened(inThe(def, [tag, { type: 'month', value: 'First' }]));
      expect(p.entries.a.tags[0]).toEqual(tag);
      expect(systemOf(p).resolve(p.entries.a.tags).date).toBeNull();
      expect(systemOf(p).resolve(p.entries.a.tags).dates[0].written).toBe(`First ${text.trim()}`);
      expect(mistakesOf(p).map((m) => [m.kind, m.reason])).toEqual([['date', reason]]);
      expect(yearToField(compile(def), p.entries.a.tags)).toBe(text.trim());
    }
  });

  it('is typed again as the same, also while the calendar has a fault, and got a year 0 together with it', () => {
    const def = make({ yearOne: 500 });
    const tag = yearTag(compile(def), '0');
    const broken = compile({ ...def, yearZero: true, structure: { ...def.structure, items: [] } });
    expect(broken.ok).toBe(false);
    expect(yearToField(broken, [tag])).toBe('0');
  });

  it('becomes that year when the calendar gets one, and then stands still', () => {
    const def = make();
    const p = inThe(def, [yearTag(compile(def), '0')]);
    const { project: q, report } = applyCalendars(p, [{ ...def, yearZero: true }], []);
    expect(q.entries.a.tags).toEqual([{ type: 'year', value: '0' }]);
    expect(mistakesOf(q)).toEqual([]);
    expect(report.lostDates).toEqual([]);
    const day = systemOf(q).entryDate(q.entries.a)!.day;
    const r = applyCalendars(q, [{ ...q.calendars[0], yearOne: 200 }], []).project;
    expect(systemOf(r).entryDate(r.entries.a)!.day).toBe(day);
  });

  it('goes along with a copy, and with a change of calendars', () => {
    const def = make({ yearOne: 500 });
    const p = inThe(def, [yearTag(compile(def), '0', 'Age')]);
    const clip = parseClip(serializeClip(copyEntries(p, ['a'], new Map([['a', { x: 0, lane: 0 }]]), '')!))!;
    const r = pasteClip(p, clip, {});
    if (!r.ok) throw new Error(r.reason);
    expect(r.project.entries[r.ids[0]].tags).toEqual([{ type: 'year', value: '0', era: 'Age', calendar: undefined, typed: true }].map(({ calendar: _, ...t }) => t));
    const other = { ...make(), id: 'other', name: 'Other' };
    const q = applyCalendars(p, [other, def], []).project;
    expect(q.entries.a.tags).toEqual([{ type: 'year', value: '0', era: 'Age', typed: true, calendar: 'small' }]);
  });
});

it('random texts for a year: the field shows them again, after saving too', () => {
  const rnd = numbers(3);
  const bits = ['0', '1', '-', 'BC', ' ', 'X', 'IV', '7', '.', 'about', '000', 'bc', '12345', '٣', '"', ':', '#'];
  const calendars = [make(), make({ yearOne: 500 }), make({ yearZero: true, beforeLabel: '' }), make({ yearStyle: 'roman' }), make({ beforeLabel: '' }), ...TEMPLATES.map((t) => t.build()).filter((d) => d.structure.mode !== 'count')];
  for (let i = 0; i < 4000; i++) {
    const cal = compile(calendars[i % calendars.length]);
    const text = Array.from({ length: 1 + rnd(4) }, () => bits[rnd(bits.length)]).join('').trim();
    if (!text) continue;
    const tag = yearTag(cal, text);
    const [back] = reopened(inThe(cal.def, [tag])).entries.a.tags;
    expect(back).toEqual(tag);
    const shown = yearToField(cal, [back]);
    // read as a year, it is written as the calendar writes it, and is that same year
    if (resolveLocal(cal, [tag]).date) expect(yearTag(cal, shown).value, `${text} -> ${shown}`).toBe(tag.value);
    else expect(shown).toBe(text);
  }
});

it('the words of a date go to another calendar and back as they were seen', () => {
  const a = compile(make({ yearOne: 500 }));
  const b = compile({ ...make({ yearOne: -90, yearZero: true, beforeLabel: '' }), id: 'b' });
  const count = compile(TEMPLATES.map((t) => t.build()).find((d) => d.structure.mode === 'count')!);
  for (const text of ['1204', '7 BC', '0', 'about 1204', '0 BC'])
    for (const via of [b, count]) {
      const tags: Tag[] = [yearTag(a, text, 'Age'), { type: 'month', value: 'Third' }, { type: 'day', value: '99' }];
      const there = wordsFor(a, via, tags);
      expect(via.isCount ? there[0].value : yearToField(via, there)).toBe(text);
      expect(wordsFor(via, a, there)).toEqual(tags);
    }
});

it('what a change of calendars is said to do is what the list of mistakes then shows', () => {
  const rnd = numbers(11);
  for (let i = 0; i < 400; i++) {
    const [c, d] = [make({ yearOne: 100 }), { ...make(), id: 'other', name: 'Other' }];
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const tags = () => {
      const t: Tag[] = [yearTag(compile(c), String(rnd(6) + 1))];
      if (rnd(3)) t.push({ type: 'month', value: ['First', 'Second', 'Lost'][rnd(3)] });
      if (t[1] && rnd(2)) t.push({ type: 'day', value: String(1 + rnd(40)) });
      return rnd(4) ? t : t.map((x) => ({ ...x, calendar: 'other' }));
    };
    const start = timeline(Object.fromEntries(ids.map((id) => [id, null])), ['a>b', 'b>c', 'a>d', 'd>e']);
    const p: Project = { ...withDates(start, Object.fromEntries(ids.map((id) => [id, tags()]))), calendars: [c, d], matches: [] };
    const next = structuredClone(c);
    if (rnd(2)) next.structure.items = next.structure.items.slice(0, rnd(3));
    else next.structure.items.reverse();
    if (rnd(2)) next.structure.items.forEach((x) => (x.days = rnd(20)));
    const { project: q, report } = applyCalendars(p, [next, d], []);
    const open = (x: Project, kind: string) => new Set(mistakesOf(x).filter((m) => m.kind === kind).map((m) => (kind === 'date' ? m.on[0] : m.key)));
    const fresh = (kind: string) => [...open(q, kind)].filter((x) => !open(p, kind).has(x)).length;
    expect(report.lostDates.length).toBe(fresh('date'));
    expect(report.backwards).toBe(fresh('order'));
    const lost = Object.values(q.entries).filter((e) => dateGroups(e.tags, 'small').some((g) => !systemOf(q).engine(g.calendar)!.ok));
    expect(report.noPlace.sort()).toEqual(lost.map((e) => e.id).sort());
  }
});
