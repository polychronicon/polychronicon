import { describe, expect, it } from 'vitest';
import { newEntry, newProject } from './model';
import { timelineView } from './visibility';

describe('timeline visibility', () => {
  it('bridges over hidden entries so the order survives', () => {
    const p = newProject('v');
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((t) => newEntry(t));
    for (const e of [a, b, c, d]) p.entries[e.id] = e;
    b.hidden = true;
    c.hidden = true;
    p.links = [
      { id: 'l1', source: a.id, target: b.id, note: '' },
      { id: 'l2', source: b.id, target: c.id, note: '' },
      { id: 'l3', source: c.id, target: d.id, note: '' },
    ];
    const v = timelineView(p);
    expect(v.visible.sort()).toEqual([a.id, d.id].sort());
    expect(v.links).toEqual([]);
    expect(v.bridges).toEqual([{ id: `bridge:${a.id}>${d.id}`, source: a.id, target: d.id, hidden: 2 }]);
  });
});
