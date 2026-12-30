import { describe, expect, it } from 'vitest';
import { addCategory, deleteCategory, entryEras, groupEntries, moveCategory, renameCategory, setCategory } from './categories';
import { parseProject, serializeProject } from './format';
import { era } from './cal/templates';
import type { Era } from './cal/types';
import { buildGraph, topoOrder } from './graph';
import * as ops from './ops';
import { sampleProject } from './sample';

const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error((r as unknown as { reason: string }).reason);
  return r as T & { ok: true };
};

describe('categories and grouping', () => {
  const p = sampleProject();
  const id = (t: string) => Object.values(p.entries).find((e) => e.title === t)!.id;
  const order = topoOrder(buildGraph(Object.keys(p.entries), p.links));

  it('works out eras, inferring them for undated entries from their neighbours', () => {
    const eras = entryEras(p);
    expect(eras.get(id('The Creation of the World'))).toEqual({ era: 'Age of Embers', inferred: false });
    expect(eras.get(id('Mira finds the letter'))).toEqual({ era: 'Age of Men', inferred: false });
    expect(eras.get(id('Flight from Kessel'))).toEqual({ era: 'Age of Men', inferred: true });
  });

  it('groups by era by default, with user categories first', () => {
    let groups = groupEntries(p, order, 'category');
    expect(groups.map((g) => g.label)).toEqual(['Age of Embers', 'Age of Men']);
    expect(groups[1].ids).toContain(id('Meanwhile, the council'));
    const q = ok(setCategory(p, [id('Mira finds the letter'), id('The gates close')], 'Book One')).project;
    groups = groupEntries(q, order, 'category');
    expect(groups.map((g) => g.label)).toEqual(['Book One', 'Age of Embers', 'Age of Men']);
    expect(groups[0].ids).toEqual([id('Mira finds the letter'), id('The gates close')]);
    // era mode ignores categories
    expect(groupEntries(q, order, 'era').map((g) => g.label)).toEqual(['Age of Embers', 'Age of Men']);
    expect(groupEntries(q, order, 'type').map((g) => g.label)).toEqual(['Scenes', 'Lore']);
    expect(groupEntries(q, order, 'tag:character').map((g) => g.label)).toEqual(['Mira', 'No character']);
  });

  it('adds, renames, reorders and deletes categories; everything survives a save', () => {
    let q = ok(addCategory(p, 'Appendix')).project;
    expect(addCategory(q, 'appendix').ok).toBe(false);
    q = ok(setCategory(q, [id('The Ember Pact')], 'Book One')).project;
    expect(q.categories).toEqual(['Appendix', 'Book One']);
    q = ok(moveCategory(q, 'Book One', -1)).project;
    expect(q.categories).toEqual(['Book One', 'Appendix']);
    q = ok(renameCategory(q, 'Book One', 'Part I')).project;
    expect(q.entries[id('The Ember Pact')].category).toBe('Part I');
    expect(parseProject(serializeProject(q))).toEqual(q);
    q = ok(deleteCategory(q, 'Part I')).project;
    expect(q.entries[id('The Ember Pact')].category).toBeUndefined();
    expect(q.categories).toEqual(['Appendix']);
    q = ok(setCategory(q, [id('The Ember Pact')], null)).project;
    expect(q.entries[id('The Ember Pact')].category).toBeUndefined();
  });

  /** the sample world with these eras, and entries of these years (own years, with a chosen era) */
  const world = (eras: Era[], dates: [string, number, string?][]) => {
    let q: typeof p = { ...p, entries: {}, links: [], manual: {}, novels: [], calendars: [{ ...p.calendars[0], eras }, p.calendars[1]], matches: [] };
    const ids: Record<string, string> = {};
    for (const [title, year, chosen] of dates) {
      const r = ok(ops.addEntry(q, title));
      ids[title] = r.id!;
      q = ok(ops.setTags(r.project, r.id!, [{ type: 'year', value: String(year), ...(chosen ? { era: chosen } : {}) }])).project;
    }
    return { q, ids, groups: (mode = 'category') => groupEntries(q, dates.map(([t]) => ids[t]), mode).map((g) => [g.label, g.ids.map((i) => q.entries[i].title)]) };
  };

  it('years between eras and after the last one are without an era, those before the first one are not', () => {
    const w = world([era('First', 'F', 100, { end: { year: 199 } }), era('Second', 'S', 300, { end: { year: 399 } })], [['early', 50], ['a', 150], ['between', 250], ['b', 350], ['late', 450]]);
    const r = ok(ops.addEntry(w.q, 'loose'));
    const list = [...Object.values(w.ids), r.id!];
    const groups = groupEntries(r.project, list, 'era');
    expect(groups.map((g) => [g.label, g.ids.map((i) => r.project.entries[i].title)])).toEqual([
      ['Before the first era', ['early']], ['First', ['a']], ['Second', ['b']], ['Without an era', ['between', 'late']], ['Undated', ['loose']],
    ]);
    // an era of any name has a key of its own
    expect(groups.filter((g) => g.key.startsWith('era:')).map((g) => g.key)).not.toContain(groups[3].key);
    expect(entryEras(w.q).get(w.ids.between)).toEqual({ era: '', without: true, inferred: false });
  });

  it('an undated entry goes with the one that it is connected to, also without an era', () => {
    const w = world([era('First', 'F', 100, { end: { year: 199 } }), era('Second', 'S', 300)], [['between', 250], ['chosen', 350, 'First']]);
    const after = ok(ops.addNext(w.q, w.ids.between));
    const eras = entryEras(after.project);
    expect(eras.get(after.id!)).toEqual({ era: '', without: true, inferred: true });
    const next = ok(ops.addNext(w.q, w.ids.chosen));
    expect(entryEras(next.project).get(next.id!)).toEqual({ era: 'First', inferred: true });
  });

  it('a chosen era counts before the one that runs then, when the date is written in the calendar in view', () => {
    const eras = [era('Age', 'A', 100, { end: 'never' }), era('War', 'W', 200, { end: { year: 210 } })];
    const w = world(eras, [['by date', 205], ['chosen', 205, 'Age']]);
    expect(w.groups()).toEqual([['Age', ['chosen']], ['War', ['by date']]]);
    // the pact is dated in both calendars, and has a chosen era in the elven one
    const pact = p.entries[id('The Ember Pact')];
    const [main, elven] = p.calendars;
    const tags = [...pact.tags.filter((t) => t.calendar !== elven.id), { type: 'year', value: '1', era: 'Before the Pact', calendar: elven.id }];
    const both = { ...p, entries: { ...p.entries, [pact.id]: { ...pact, tags } }, matches: [{ id: 'm', a: main.id, b: elven.id, kind: 'dates' as const, aDate: { year: -51, item: 2, day: 20 }, bDate: { year: 1, item: 0, day: 1 } }] };
    expect(entryEras(both).get(pact.id)?.era).toBe('Age of Embers');
    expect(entryEras({ ...both, view: { ...p.view, calendar: elven.id } }).get(pact.id)?.era).toBe('Before the Pact');
  });

  it('two eras with the same name share one group', () => {
    const w = world([era('War', 'W', 100, { end: { year: 110 } }), era('Peace', 'P', 111), era('War', 'W', 200)], [['one', 105], ['two', 150], ['three', 205]]);
    expect(w.groups()).toEqual([['War', ['one', 'three']], ['Peace', ['two']]]);
  });

  it('puts entries with nothing dated nearby in Undated', () => {
    const r = ok(ops.addEntry(p, 'Loose note'));
    const groups = groupEntries(r.project, [...order, r.id!], 'category');
    expect(groups.at(-1)).toMatchObject({ label: 'Undated', ids: [r.id] });
  });
});
