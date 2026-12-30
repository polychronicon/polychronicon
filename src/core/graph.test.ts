import { describe, expect, it } from 'vitest';
import { buildGraph, canConnect, canSetDay, nearestDates } from './graph';
import { CARD_W, layoutTimeline, MAX_GAP_PX, MIN_DATED_GAP_PX } from './layout';
import type { Link } from './model';

const L = (source: string, target: string, id = `${source}-${target}`): Link => ({ id, source, target, note: '' });
const name = (id: string) => id.toUpperCase();

describe('ordering rules', () => {
  const ids = ['creation', 'man', 'elves', 'war', 'loose'];
  const links = [L('creation', 'man'), L('creation', 'elves'), L('man', 'war'), L('elves', 'war')];
  const g = buildGraph(ids, links);
  const days: Record<string, number | null> = { creation: 0, man: 1000, elves: 1000, war: 5000, loose: 3000 };
  const dayOf = (id: string) => days[id] ?? null;

  it('blocks self links, duplicates and cycles', () => {
    expect(canConnect(g, links, 'man', 'man', name).ok).toBe(false);
    expect(canConnect(g, links, 'creation', 'man', name).ok).toBe(false);
    expect(canConnect(g, links, 'war', 'creation', name).ok).toBe(false);
  });

  it('does not block connections that run back in time', () => {
    expect(canConnect(g, links, 'loose', 'man', name).ok).toBe(true); // 3000 -> 1000
    expect(canConnect(g, links, 'man', 'loose', name).ok).toBe(true);
  });

  it('knows the date that counts before and after each entry, also past entries without one, and stops at the nearest', () => {
    const g2 = buildGraph(['a', 'u', 'v', 'b', 'c'], [L('a', 'u'), L('u', 'v'), L('v', 'b'), L('v', 'c')]);
    const d2: Record<string, number | null> = { a: 500, u: null, v: null, b: 100, c: 50 };
    const { at, to } = nearestDates(g2, (id) => d2[id]);
    expect([...at].map(([id, x]) => [id, x?.id])).toEqual([['a', 'a'], ['u', 'a'], ['v', 'a'], ['b', 'b'], ['c', 'c']]);
    expect(['a', 'u', 'v', 'b', 'c'].map((id) => to.get(id)?.id)).toEqual(['a', 'c', 'c', 'b', 'c']);
  });

  it('says whether a date fits the connections, for a split that is redone', () => {
    expect(canSetDay(g, 'man', 6000, dayOf, name).ok).toBe(false);
    expect(canSetDay(g, 'man', -5, dayOf, name).ok).toBe(false);
    expect(canSetDay(g, 'man', 2000, dayOf, name).ok).toBe(true);
    expect(canSetDay(g, 'man', null, dayOf, name).ok).toBe(true);
  });
});

describe('layout', () => {
  it('places simultaneous branches in different lanes and keeps order', () => {
    const ids = ['creation', 'man', 'elves', 'war'];
    const links = [L('creation', 'man'), L('creation', 'elves'), L('man', 'war'), L('elves', 'war')];
    const g = buildGraph(ids, links);
    const r = layoutTimeline({ graph: g, dayOf: () => null, pxPerDay: 1, autoLayout: true, manual: {} });
    const p = (id: string) => r.pos.get(id)!;
    expect(p('man').x).toBe(p('elves').x);
    expect(p('man').lane).not.toBe(p('elves').lane);
    expect(p('war').x).toBeGreaterThan(p('man').x + CARD_W);
    expect(p('creation').lane).toBe(0);
    expect([p('man').lane, p('elves').lane]).toContain(0);
  });

  it('puts dated entries at their date and interpolates undated ones', () => {
    const ids = ['a', 'u1', 'u2', 'b'];
    const g = buildGraph(ids, [L('a', 'u1'), L('u1', 'u2'), L('u2', 'b')]);
    const days: Record<string, number | null> = { a: 100, b: 400 };
    const r = layoutTimeline({ graph: g, dayOf: (id) => days[id] ?? null, pxPerDay: 3, autoLayout: true, manual: {}, scaleMode: 'true' });
    expect(r.pos.get('a')!.x).toBe(0);
    expect(r.pos.get('b')!.x).toBe(900);
    expect(r.pos.get('u1')!.x).toBe(300);
    expect(r.pos.get('u2')!.x).toBe(600);
  });

  it('compact scale squeezes long gaps but never lets dated cards pile up', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const g = buildGraph(ids, [L('a', 'b'), L('b', 'c'), L('c', 'd')]);
    const days: Record<string, number | null> = { a: 0, b: 1_000_000, c: 1_000_001, d: 1_000_400 };
    const r = layoutTimeline({ graph: g, dayOf: (id) => days[id] ?? null, pxPerDay: 1, autoLayout: true, manual: {}, scaleMode: 'compact' });
    const x = (id: string) => r.pos.get(id)!.x;
    expect(x('b') - x('a')).toBeGreaterThan(MAX_GAP_PX);
    expect(x('b') - x('a')).toBeLessThan(MAX_GAP_PX * 10);
    expect(x('c') - x('b')).toBe(MIN_DATED_GAP_PX);
    expect(x('d') - x('c')).toBeCloseTo(399);
    expect(r.scale.xToDay(r.scale.dayToX(1_000_200))).toBeCloseTo(1_000_200);
    expect(r.scale.segments[0].compressed).toBe(true);
  });

  it('compact scale makes room for undated entries between close dates', () => {
    const g = buildGraph(['a', 'u1', 'u2', 'b'], [L('a', 'u1'), L('u1', 'u2'), L('u2', 'b')]);
    const days: Record<string, number | null> = { a: 0, b: 1 };
    const r = layoutTimeline({ graph: g, dayOf: (id) => days[id] ?? null, pxPerDay: 1, autoLayout: true, manual: {}, scaleMode: 'compact' });
    const x = (id: string) => r.pos.get(id)!.x;
    expect(x('u1') - x('a')).toBeGreaterThanOrEqual(CARD_W);
    expect(x('u2') - x('u1')).toBeGreaterThanOrEqual(CARD_W);
    expect(x('b') - x('u2')).toBeGreaterThanOrEqual(CARD_W);
    expect(r.pos.get('u1')!.lane).toBe(0);
  });

  it('respects manual positions, also of a card that is put before the one it follows', () => {
    const g = buildGraph(['a', 'b'], [L('a', 'b')]);
    const r = layoutTimeline({
      graph: g,
      dayOf: () => null,
      pxPerDay: 1,
      autoLayout: false,
      manual: { a: { tDay: 500, lane: 2 }, b: { tDay: 100, lane: -1 } },
    });
    expect(r.pos.get('a')!.lane).toBe(2);
    expect(r.pos.get('b')).toMatchObject({ x: 100, wrong: { kind: 'before', other: 'a' } });
    expect(r.pos.get('a')!.wrong).toBeUndefined();
  });
});
