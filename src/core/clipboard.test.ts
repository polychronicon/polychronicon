import { describe, expect, it } from 'vitest';
import { copyEntries, insertOnLink, parseClip, pasteClip, serializeClip, setTypes } from './clipboard';
import { buildGraph } from './graph';
import { layoutTimeline } from './layout';
import { newProject, type Project } from './model';
import * as ops from './ops';
import { timelineOrder } from './order';

const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error((r as unknown as { reason: string }).reason);
  return r as T & { ok: true };
};

function chain(): { p: Project; a: string; b: string; c: string } {
  let p = newProject('t');
  const a = ok(ops.addEntry(p, 'A'));
  p = ok(ops.setTags(a.project, a.id!, [{ type: 'year', value: '10' }])).project;
  const b = ok(ops.addNext(p, a.id!, 'B'));
  p = b.project;
  const c = ok(ops.addNext(p, b.id!, 'C'));
  p = ok(ops.setLinkNote(c.project, c.project.links.find((l) => l.target === c.id)!.id, 'because')).project;
  return { p, a: a.id!, b: b.id!, c: c.id! };
}

const posOf = (p: Project) => {
  const r = layoutTimeline({ graph: buildGraph(Object.keys(p.entries), p.links), dayOf: ops.dayOfFn(p), pxPerDay: 1, autoLayout: true, manual: p.manual });
  return new Map([...r.pos].map(([id, q]) => [id, { x: q.x, lane: q.lane }]));
};

describe('copy and paste', () => {
  it('copies a group with its inner connections and pastes fresh copies', () => {
    const { p, b, c } = chain();
    const clip = copyEntries(p, [b, c], posOf(p), '/proj')!;
    expect(clip.entries.map((e) => e.title)).toEqual(['B', 'C']);
    expect(clip.links).toEqual([{ from: 'k0', to: 'k1', note: 'because' }]);
    const back = parseClip(serializeClip(clip))!;
    const r = ok(pasteClip(p, back));
    const ids = r.ids;
    expect(ids.every((id) => !p.entries[id])).toBe(true);
    expect(Object.keys(r.project.entries).length).toBe(5);
    expect(r.project.links.some((l) => l.source === ids[0] && l.target === ids[1] && l.note === 'because')).toBe(true);
  });

  it('pastes after an entry, connecting it to the start of the group', () => {
    const { p, a, b, c } = chain();
    const clip = copyEntries(p, [b, c], posOf(p), '/proj')!;
    const r = ok(pasteClip(p, clip, { after: a }));
    expect(r.project.links.some((l) => l.source === a && l.target === r.ids[0])).toBe(true);
    expect(r.project.links.some((l) => l.source === a && l.target === r.ids[1])).toBe(false);
  });

  it('gives the copies the order in which they were copied, which holds when the project is opened again', () => {
    const { p, a, b, c } = chain();
    const clip = copyEntries(p, [a, b, c], posOf(p), '/x')!;
    clip.links = [];
    for (const e of clip.entries) e.tags = [];
    const r = ok(pasteClip(newProject('other'), clip));
    const later = { ...r.project, entries: Object.fromEntries([...r.ids].reverse().map((id) => [id, r.project.entries[id]])) };
    expect(timelineOrder(later, Object.keys(later.entries)).map((id) => later.entries[id].title)).toEqual(['A', 'B', 'C']);
  });

  it('keeps connections against the dates: those are mistakes', () => {
    const { p, a } = chain();
    let q = p;
    const d = ok(ops.addEntry(q, 'Early'));
    q = ok(ops.setTags(d.project, d.id!, [{ type: 'year', value: '1' }])).project;
    const clip = copyEntries(q, [d.id!], posOf(q), '/proj')!;
    const r = ok(pasteClip(q, clip, { after: a })); // year 10 -> year 1 is backwards
    expect(r.skipped).toEqual([]);
    expect(r.project.links.some((l) => l.source === a && l.target === r.ids[0])).toBe(true);
    expect(Object.keys(r.project.entries).length).toBe(Object.keys(q.entries).length + 1);
  });

  it('places a pasted group at a spot, keeping relative positions', () => {
    const { p, b, c } = chain();
    const pos = posOf(p);
    const clip = copyEntries(p, [b, c], pos, '/proj')!;
    const r = ok(pasteClip(p, clip, { at: { x: 1000, lane: 3 }, placeAt: (x) => ({ tDay: x }) }));
    const [nb, nc] = r.ids;
    expect(r.project.manual[nb]).toEqual({ tDay: 1000, lane: 3 });
    expect(r.project.manual[nc].tDay - 1000).toBeCloseTo(pos.get(c)!.x - pos.get(b)!.x);
  });

  it('turns plain text into an entry and swaps image paths', () => {
    const clip = parseClip('# The Burning of Kessel\n\nSmoke over the river.')!;
    expect(clip.entries[0].title).toBe('The Burning of Kessel');
    expect(clip.entries[0].body).toBe('Smoke over the river.');
    expect(parseClip('   ')).toBeNull();
    const p = newProject('t');
    clip.entries[0].image = 'assets/a.png';
    const r = ok(pasteClip(p, clip, { imageMap: { 'assets/a.png': 'assets/a-2.png' } }));
    expect(r.project.entries[r.ids[0]].image).toBe('assets/a-2.png');
  });

  it('inserts an entry on a connection and changes types in bulk', () => {
    const { p, a, b } = chain();
    const link = p.links.find((l) => l.source === a && l.target === b)!;
    const r = ok(insertOnLink(p, link.id, 'Between'));
    const mid = r.id!;
    expect(r.project.links.some((l) => l.source === a && l.target === mid)).toBe(true);
    expect(r.project.links.some((l) => l.source === mid && l.target === b)).toBe(true);
    expect(r.project.links.some((l) => l.id === link.id)).toBe(false);
    const t = ok(setTypes(r.project, [a, b], 'lore'));
    expect(t.project.entries[a].type).toBe('lore');
  });
});

describe('layout: pinning, loose entries, alignment', () => {
  it('pinned entries keep their spot under auto-arrange, also before the card that they follow', () => {
    const { p, a, b, c } = chain();
    const q: Project = { ...p, manual: { [b]: { tDay: 5000, lane: 4, pinned: true } } };
    const r = layoutTimeline({ graph: buildGraph(Object.keys(q.entries), q.links), dayOf: ops.dayOfFn(q), pxPerDay: 1, autoLayout: true, manual: q.manual, scaleMode: 'room' });
    expect(r.pos.get(b)!.lane).toBe(4);
    expect(r.pos.get(b)!.pinned).toBe(true);
    expect(r.pos.get(c)!.x).toBeGreaterThan(r.pos.get(b)!.x);
    // a pinned card before its predecessor stays there, and says so
    const q2: Project = { ...p, manual: { [b]: { tDay: -9999, lane: 2, pinned: true } } };
    const r2 = layoutTimeline({ graph: buildGraph(Object.keys(q2.entries), q2.links), dayOf: ops.dayOfFn(q2), pxPerDay: 1, autoLayout: true, manual: q2.manual, scaleMode: 'room' });
    expect(r2.pos.get(b)!.x).toBeLessThan(r2.pos.get(a)!.x);
    expect(r2.pos.get(b)!.wrong).toEqual({ kind: 'before', other: a });
  });

  it('loose entries stay where they were put; connected unpinned ones are arranged', () => {
    let p = newProject('t');
    const a = ok(ops.addEntry(p, 'loose'));
    p = { ...a.project, manual: { [a.id!]: { tDay: 777, lane: -2 } } };
    const r = layoutTimeline({ graph: buildGraph(Object.keys(p.entries), p.links), dayOf: ops.dayOfFn(p), pxPerDay: 1, autoLayout: true, manual: p.manual });
    expect(r.pos.get(a.id!)!.x).toBe(777);
    expect(r.pos.get(a.id!)!.lane).toBe(-2);
  });

  it('cards that keep their own spot never end up on top of each other', () => {
    let p = newProject('t');
    const ids: string[] = [];
    for (const t of ['a', 'b', 'c', 'd']) {
      const r = ok(ops.addEntry(p, t));
      p = r.project;
      ids.push(r.id!);
    }
    // four loose cards at the same spot, above and below the axis
    p = { ...p, manual: { [ids[0]]: { tDay: 0, lane: -1 }, [ids[1]]: { tDay: 0, lane: 0 }, [ids[2]]: { tDay: 10, lane: -2 }, [ids[3]]: { tDay: 5, lane: 1 } } };
    for (const align of ['top', 'middle', 'bottom'] as const)
      for (const autoLayout of [true, false]) {
        const r = layoutTimeline({ graph: buildGraph(Object.keys(p.entries), p.links), dayOf: ops.dayOfFn(p), pxPerDay: 1, autoLayout, manual: p.manual, axisAlign: align, scaleMode: 'room' });
        const list = [...r.pos.values()];
        for (let i = 0; i < list.length; i++)
          for (let j = i + 1; j < list.length; j++)
            expect(list[i].lane === list[j].lane && Math.abs(list[i].x - list[j].x) < 200, `${align} auto=${autoLayout}`).toBe(false);
        if (align === 'top') expect(Math.min(...list.map((q) => q.lane))).toBeGreaterThanOrEqual(0);
        if (align === 'bottom') expect(Math.max(...list.map((q) => q.lane))).toBeLessThanOrEqual(-1);
      }
  });

  it('top alignment keeps everything below the axis, bottom above', () => {
    let p = newProject('t');
    const a = ok(ops.addEntry(p, 'A'));
    p = a.project;
    for (let i = 0; i < 4; i++) p = ok(ops.addBranch(p, a.id!, `B${i}`)).project;
    for (const align of ['top', 'bottom'] as const) {
      const r = layoutTimeline({ graph: buildGraph(Object.keys(p.entries), p.links), dayOf: ops.dayOfFn(p), pxPerDay: 1, autoLayout: true, manual: {}, axisAlign: align, scaleMode: 'room' });
      const lanes = [...r.pos.values()].map((q) => q.lane);
      if (align === 'top') expect(Math.min(...lanes)).toBeGreaterThanOrEqual(0);
      else expect(Math.max(...lanes)).toBeLessThanOrEqual(-1);
      expect(new Set(lanes).size).toBe(4); // the four branches still get their own rows
    }
  });
});

describe('copy and paste keep links between copied entries', () => {
  it('links in text and tags follow the copies; links to entries not copied stay', () => {
    const { p: base, a, b, c } = chain();
    const p: Project = {
      ...base,
      entries: {
        ...base.entries,
        [a]: { ...base.entries[a], body: 'See [B](entry:' + b + ') and [C](entry:' + c + ').', tags: [...base.entries[a].tags, { type: 'character', value: 'B', entry: b }] },
      },
    };
    const clip = copyEntries(p, [a, b], posOf(p), '/x')!;
    const r = ok(pasteClip(p, parseClip(serializeClip(clip))!));
    const [na, nb] = r.ids;
    expect(r.project.entries[na].body).toBe('See [B](entry:' + nb + ') and [C](entry:' + c + ').');
    expect(r.project.entries[na].tags.find((t) => t.type === 'character')).toEqual({ type: 'character', value: 'B', entry: nb });
    // the original is untouched
    expect(r.project.entries[a].body).toContain('entry:' + b);
  });
  it('typed entries respect the project’s per-type default', () => {
    const p = newProject('t');
    const loreOff = { ...p, typeDefaults: { lore: { timeline: false } } };
    const lore = ok(ops.addEntry(loreOff, 'Edith', 'lore'));
    expect(lore.project.entries[lore.id!].hidden).toBe(true);
    const scene = ok(ops.addEntry(loreOff, 'Arrival', 'scene'));
    expect(scene.project.entries[scene.id!].hidden).toBeUndefined();
    // a new project keeps every type on the timeline
    const all = ok(ops.addEntry(p, 'Edith', 'lore'));
    expect(all.project.entries[all.id!].hidden).toBeUndefined();
  });
  it('entries copied in a version that still had “Bible” paste as Lore, with everything else', () => {
    const { p, a, b } = chain();
    p.entries[a] = { ...p.entries[a], type: 'lore', category: 'People', image: 'assets/a.png', body: 'Text' };
    const now = serializeClip(copyEntries(p, [a, b], posOf(p), '/x')!);
    const old = now.replace('"type":"lore"', '"type":"bible"');
    expect(old).not.toBe(now);
    expect(parseClip(old)).toEqual(parseClip(now));
    const r = ok(pasteClip(p, parseClip(old)!));
    expect(r.ids.map((id) => r.project.entries[id].type)).toEqual(['lore', 'scene']);
  });
});
