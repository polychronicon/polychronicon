import { describe, expect, it } from 'vitest';
import { mistakesOf, orderReason } from './mistakes';
import { newProject, type Project } from './model';
import * as ops from './ops';

/** entries by id, with a year or none, and connections as 'a>b' */
function timeline(entries: Record<string, number | null>, links: string[]): Project {
  let p = newProject('t');
  for (const [id, year] of Object.entries(entries)) {
    const r = ops.addEntry(p, id.toUpperCase());
    if (!r.ok) throw new Error(r.reason);
    const e = { ...r.project.entries[r.id!], id, tags: year === null ? [] : [{ type: 'year', value: String(year) }] };
    p = { ...p, entries: { ...p.entries, [id]: e } };
  }
  return { ...p, links: links.map((l, i) => ({ id: `l${i}`, source: l[0], target: l[2], note: '' })) };
}
const put = (p: Project, id: string, link = 'l0') => {
  const r = ops.putBetween(p, link, id);
  if (!r.ok) throw new Error(r.reason);
  return r.project;
};
const pairs = (p: Project) => p.links.map((l) => `${l.source}>${l.target}`).sort();

describe('a card in the middle of a connection', () => {
  it('connects both halves and removes the old line', () => {
    expect(pairs(put(timeline({ a: 1, b: 2, c: 3 }, ['a>c']), 'b'))).toEqual(['a>b', 'b>c']);
  });

  it('keeps what the old line holds on the first half', () => {
    const p = timeline({ a: 1, b: 2, c: 3 }, ['a>c']);
    p.links[0] = { ...p.links[0], note: 'why', color: 'red' } as never;
    const links = put(p, 'b').links;
    expect(links[0]).toEqual({ id: 'l0', source: 'a', target: 'b', note: 'why', color: 'red' });
    expect(links[1]).toMatchObject({ source: 'b', target: 'c', note: '' });
  });

  it('does not make a line twice', () => {
    for (const links of [['a>c', 'a>b'], ['a>c', 'b>c'], ['a>c', 'a>b', 'b>c']]) expect(pairs(put(timeline({ a: 1, b: 2, c: 3 }, links), 'b'))).toEqual(['a>b', 'b>c']);
  });

  it('puts the old note below the one that the first half has', () => {
    const p = timeline({ a: 1, b: 2, c: 3 }, ['a>c', 'a>b']);
    p.links[0].note = 'old';
    p.links[1].note = 'there';
    expect(put(p, 'b').links.find((l) => l.target === 'b')!.note).toBe('there\n\nold');
    p.links[1].note = '';
    expect(put(p, 'b').links.find((l) => l.target === 'b')!.note).toBe('old');
    p.links[0].note = '';
    p.links[1].note = 'there';
    expect(put(p, 'b').links.find((l) => l.target === 'b')!.note).toBe('there');
  });

  it('refuses a circle on either side, with the reason, and changes nothing', () => {
    // b comes before a, so a>b would run in a circle; d comes after c, so d>c would
    for (const [links, id] of [[['a>c', 'b>a'], 'b'], [['a>c', 'b>d', 'd>a'], 'b'], [['a>c', 'c>b'], 'b'], [['a>c', 'c>d', 'd>b'], 'b']] as const) {
      const p = timeline({ a: null, b: null, c: null, d: null }, [...links]);
      const before = structuredClone(p.links);
      const r = ops.putBetween(p, 'l0', id);
      expect(r.ok ? '' : r.reason).toMatch(/would close a circle/);
      expect(p.links).toEqual(before);
    }
  });

  it('changes nothing for an end of the line, and says so for a line that is gone', () => {
    const p = timeline({ a: 1, b: 2 }, ['a>b']);
    for (const id of ['a', 'b']) expect(put(p, id)).toBe(p);
    expect(ops.putBetween(p, 'gone', 'a').ok).toBe(false);
  });

  it('connects against the dates, which is then a mistake', () => {
    const p = put(timeline({ a: 1200, b: 1400, c: 1300 }, ['a>c']), 'b');
    expect(pairs(p)).toEqual(['a>b', 'b>c']);
    expect(orderReason(p, 'b', 'c')).toContain('but its date is later');
    expect(mistakesOf(p).map((m) => m.kind)).toEqual(['order']);
  });
});
