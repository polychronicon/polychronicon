import { describe, expect, it } from 'vitest';
import { needsMoreBends } from './lines';
import { shownLayout } from './places';
import { findRoom, fewestBends, leftText, type RoomInput } from './room';
import { dayOfFn } from './ops';
import { timeline } from './testTimeline';
import type { Project } from './model';

const input = (p: Project, scaleMode: 'compact' | 'true', scale = 1): RoomInput => ({
  lines: p.links.map((l) => [l.source, l.target]),
  dayOf: dayOfFn(p),
  layoutAt: (px) => shownLayout({ ...p, view: { ...p.view, scaleMode, autoLayout: true } }, { pxPerDay: px }),
  scale,
  max: 300,
});
const bends = (i: RoomInput, px: number) => {
  const { pos } = i.layoutAt(px);
  return i.lines.filter(([a, b]) => needsMoreBends(pos.get(a)!, pos.get(b)!)).length;
};
const none = { sameDate: 0, noDate: 0, tooFar: 0, place: 0 };

describe('room for the lines', () => {
  it('finds the smallest zoom at which no line needs more bends', () => {
    const i = input(timeline({ a: 1000, b: 1001, c: 1100 }, ['a>b', 'b>c']), 'true');
    expect(bends(i, 1e-7)).toBeGreaterThan(0);
    const { px, left } = findRoom(i, 1e-7);
    expect(left).toEqual(none);
    expect(bends(i, px)).toBe(0);
    expect(bends(i, px / 1.01)).toBeGreaterThan(0);
    expect(leftText(left)).toBeNull();
  });

  it('never zooms out', () => {
    const i = input(timeline({ a: 1000, b: 1100 }, ['a>b']), 'true');
    expect(findRoom(i, 50).px).toBe(50);
    expect(findRoom(input(timeline({ a: 1000, b: null }), 'true'), 0.5).px).toBe(0.5);
  });

  it('leaves cards of one date, frees the others and says so', () => {
    const i = input(timeline({ a: 1000, b: 1000, c: 1001 }, ['a>b', 'b>c']), 'true');
    const { px, left } = findRoom(i, 1e-7);
    expect(left).toEqual({ ...none, sameDate: 1 });
    expect(bends(i, px)).toBe(1);
    expect(leftText(left)).toBe('1 line still bends: between cards of the same date.');
  });

  it('counts lines to cards without a date that no zoom helps', () => {
    // after the last date, a card without one keeps its distance, however far in
    const p = timeline({ a: 1000, b: 1001, u: null }, ['a>b', 'b>u']);
    p.manual = { u: { tDay: dayOfFn(p)('b')!, dx: 10, lane: 0 } };
    const i = { ...input(p, 'true'), layoutAt: (px: number) => shownLayout({ ...p, view: { ...p.view, scaleMode: 'true' } }, { pxPerDay: px }) };
    const { left } = findRoom(i, 1e-7);
    expect(left).toEqual({ ...none, noDate: 1 });
    expect(leftText({ ...left, sameDate: 2 })).toBe('3 lines still bend: 2 between cards of the same date, 1 to a card without a date.');
  });

  it('stops where the browser can no longer place the last card', () => {
    const at = input(timeline({ a: 1000, b: 1001, z: 900000 }, ['a>b']), 'true');
    const { px, left } = findRoom(at, 1e-7);
    expect(Math.max(...[...at.layoutAt(px).pos.values()].map((q) => q.x))).toBeLessThan(33_000_000);
    expect(left).toEqual({ ...none, tooFar: 1 });
  });

  it('tells that the true scale frees more than the compact one', () => {
    // b was put just after a, far from its own date: the compact scale widens that stretch only slowly
    const p = timeline({ a: 1000, b: 1100 }, ['a>b']);
    const day = dayOfFn(p);
    p.manual = { b: { tDay: day('a')! + (day('b')! - day('a')!) * 0.001, offDate: true, pinned: true, lane: 0 } };
    expect(fewestBends(input(p, 'compact'), 1e-7)).toBe(1);
    expect(fewestBends(input(p, 'true'), 1e-7)).toBe(0);
    expect(findRoom(input(p, 'compact'), 1e-7).left).toEqual({ ...none, place: 1 });
  });
});
