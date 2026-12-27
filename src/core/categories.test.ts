import { describe, expect, it } from 'vitest';
import { addCategory, deleteCategory, entryEras, groupEntries, moveCategory, renameCategory, setCategory } from './categories';
import { parseProject, serializeProject } from './format';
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

  it('puts entries with nothing dated nearby in Undated', () => {
    const r = ok(ops.addEntry(p, 'Loose note'));
    const groups = groupEntries(r.project, [...order, r.id!], 'category');
    expect(groups.at(-1)).toMatchObject({ label: 'Undated', ids: [r.id] });
  });
});
