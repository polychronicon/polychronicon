import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from './format';
import { newProject } from './model';
import * as ops from './ops';
import { sampleProject } from './sample';

const ok = (r: ops.OpResult) => {
  if (!r.ok) throw new Error(r.reason);
  return r;
};

describe('editing operations', () => {
  it('builds the creation → (man ∥ elves) → war shape with Next and Parallel', () => {
    let p = newProject('t');
    const a = ok(ops.addEntry(p, 'Creation'));
    p = a.project;
    const b = ok(ops.addNext(p, a.id!, 'Coming of Man'));
    p = b.project;
    const c = ok(ops.addNext(p, b.id!, 'War'));
    p = c.project;
    const d = ok(ops.addParallel(p, b.id!, 'Decline of the Elves'));
    p = d.project;
    const pairs = p.links.map((l) => `${p.entries[l.source].title} > ${p.entries[l.target].title}`).sort();
    expect(pairs).toEqual([
      'Coming of Man > War',
      'Creation > Coming of Man',
      'Creation > Decline of the Elves',
      'Decline of the Elves > War',
    ]);
  });

  it('Next inserts into an existing sequence', () => {
    let p = newProject('t');
    const a = ok(ops.addEntry(p, 'A'));
    p = a.project;
    const c = ok(ops.addNext(p, a.id!, 'C'));
    p = c.project;
    const b = ok(ops.addNext(p, a.id!, 'B'));
    p = b.project;
    const pairs = p.links.map((l) => `${p.entries[l.source].title}>${p.entries[l.target].title}`).sort();
    expect(pairs).toEqual(['A>B', 'B>C']);
  });

  it('deleting joins neighbours so the line stays unbroken', () => {
    let p = newProject('t');
    const a = ok(ops.addEntry(p, 'A'));
    p = a.project;
    const b = ok(ops.addNext(p, a.id!, 'B'));
    p = b.project;
    const c = ok(ops.addNext(p, b.id!, 'C'));
    p = c.project;
    p = ok(ops.deleteEntry(p, b.id!)).project;
    expect(p.links.map((l) => `${p.entries[l.source].title}>${p.entries[l.target].title}`)).toEqual(['A>C']);
  });

  it('takes a date that goes against the order: that is a mistake', () => {
    let p = newProject('t');
    const a = ok(ops.addEntry(p, 'A'));
    p = ok(ops.setTags(a.project, a.id!, [{ type: 'year', value: '100' }])).project;
    const b = ok(ops.addNext(p, a.id!, 'B'));
    p = b.project;
    expect(ops.setTags(p, b.id!, [{ type: 'year', value: '50' }]).ok).toBe(true);
    expect(ops.setTags(p, b.id!, [{ type: 'year', value: '100' }]).ok).toBe(true);
  });

  it('the sample world is valid and round-trips', () => {
    const p = sampleProject();
    expect(Object.keys(p.entries).length).toBe(9);
    expect(p.links.length).toBe(10);
    expect(parseProject(serializeProject(p))).toEqual(p);
  });
});
