// How the line between two cards runs: docs/handover/2026-12-29-lines.md
import { describe, expect, it } from 'vitest';
import { CARD_H, CARD_W, laneToY } from './layout';
import { type Line, lineBetween, lineTo, needsMoreBends, type Spot } from './lines';

const card = (x: number, row: number): Spot => ({ x, y: laneToY(row) });

/** Points all along the line, and over its arrow head. */
function parts(line: Line): [number, number][] {
  const [a, b, c, d] = line.curve;
  const out: [number, number][] = [];
  for (let i = 0; i <= 400; i++) {
    const t = i / 400;
    const u = 1 - t;
    out.push([0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]) as [number, number]);
  }
  // the arrow head is 14 long and 14 wide, and its tip sticks 1.4 past the end of the line (the marker in Timeline.tsx)
  const [ux, uy] = heading(line);
  for (let i = 0; i <= 14; i++) {
    const along = 1.4 - i;
    for (const side of [-i / 2, 0, i / 2]) out.push([d[0] + ux * along - uy * side, d[1] + uy * along + ux * side]);
  }
  return out;
}

/** The way the arrow points. */
function heading(line: Line): [number, number] {
  const [, , c, d] = line.curve;
  const n = Math.hypot(d[0] - c[0], d[1] - c[1]);
  return [(d[0] - c[0]) / n, (d[1] - c[1]) / n];
}

/** How many parts of the line lie behind a card. The tip of the arrow may touch it. */
const behind = (line: Line, spot: Spot) =>
  parts(line).filter(([x, y]) => x > spot.x + 1.5 && x < spot.x + CARD_W - 1.5 && y > spot.y + 1.5 && y < spot.y + CARD_H - 1.5).length;

/** From the point of the line to the nearest edge of a card; 0 on the card. */
const room = (line: Line, spot: Spot) =>
  Math.hypot(Math.max(spot.x - line.mx, 0, line.mx - spot.x - CARD_W), Math.max(spot.y - line.my, 0, line.my - spot.y - CARD_H));

/** The point of a line is 16 wide with a note, and 12 without: it may touch a card, and not lie on it. */
function expectClear(line: Line, s: Spot, t: Spot, others: Spot[] = []) {
  expect(behind(line, s), 'behind the first card').toBe(0);
  expect(behind(line, t), 'behind the second card').toBe(0);
  for (const o of others) expect(behind(line, o), 'behind a card in between').toBe(0);
  for (const c of [s, t, ...others]) expect(room(line, c), 'room for the point').toBeGreaterThanOrEqual(7);
  // the point is on the line
  expect(Math.min(...parts(line).map(([x, y]) => Math.hypot(x - line.mx, y - line.my)))).toBeLessThan(3);
}

const a = card(0, 0);
const cases: [string, Spot, Spot, Spot[]?][] = [
  ['straight below', a, card(0, 1)],
  ['straight above', card(0, 1), a],
  ['a little to the right', a, card(36, 1)],
  ['a little to the left', a, card(-40, 1)],
  ['half overlapping, to the right', a, card(110, 1)],
  ['half overlapping, to the left', a, card(-110, 1)],
  ['all but beside, to the right', a, card(196, 1)],
  ['all but beside, to the left', a, card(-196, 1)],
  ['several rows below', a, card(36, 3)],
  ['several rows above', card(0, 3), card(36, 0)],
  ['a card in between', a, card(36, 2), [card(18, 1)]],
  ['a card straight in between', a, card(0, 2), [card(0, 1)]],
  ['cards in between, three deep', a, card(108, 3), [card(36, 1), card(72, 2)]],
  ['the same row, almost touching', a, card(210, 0)],
  ['the same row, almost touching, backwards', card(210, 0), a],
  ['the same row, almost touching, with a card below', a, card(210, 0), [card(105, 1)]],
  ['backwards, the same row', card(300, 0), a],
  ['backwards, the next row', card(300, 0), card(0, 1)],
  ['backwards, the next row, just beside', card(206, 0), card(0, 1)],
  ['backwards, the row above', card(300, 1), card(0, 0)],
  ['backwards, three rows', card(300, 0), card(0, 3)],
  ['across the line of years, downwards', card(0, -1), card(36, 0)],
  ['across the line of years, upwards', card(0, 0), card(36, -1)],
];

describe('the line between two cards', () => {
  it.each(cases)('is seen as a whole, with its point free: %s', (_name, s, t, others = []) => {
    expectClear(lineBetween(s, t, others), s, t, others);
  });

  it.each([
    ['downwards', a, card(36, 1)],
    ['upwards', card(0, 1), card(36, 0)],
  ] as [string, Spot, Spot][])('keeps the point off the arrow head between cards in neighbouring rows: %s', (_name, s, t) => {
    const line = lineBetween(s, t);
    const [, , , end] = line.curve;
    const [ux, uy] = heading(line);
    // the point is 12 wide without a note, and the arrow head begins 12 before the end of the line
    expect(Math.hypot(line.mx - (end[0] - 12 * ux), line.my - (end[1] - 12 * uy))).toBeGreaterThanOrEqual(6);
  });

  it('several lines from one card are all seen as a whole', () => {
    const to = [card(36, 1), card(130, 2), card(300, 0), card(420, 2)];
    for (const t of to) expectClear(lineBetween(a, t, to.filter((o) => o !== t)), a, t, to.filter((o) => o !== t));
  });

  it.each([
    ['cards above each other', a, card(36, 1)],
    ['cards beside each other', a, card(300, 1)],
    ['the same row, almost touching', a, card(210, 0)],
  ] as [string, Spot, Spot][])('two lines between the same cards run apart, and each point can be grabbed: %s', (_name, s, t) => {
    const [one, two] = [-0.5, 0.5].map((slot) => lineBetween(s, t, [], slot));
    expectClear(one, s, t);
    expectClear(two, s, t);
    expect(Math.hypot(one.mx - two.mx, one.my - two.my)).toBeGreaterThanOrEqual(12);
  });

  it.each([
    ['in the next column', card(256, 0)],
    ['two rows down', card(256, 2)],
    ['far off', card(900, -2)],
    ['just beside, in another row', card(200, 1)],
  ])('stays as it was when the cards stand well apart: %s', (_name, t) => {
    expect(lineBetween(a, t).d).toBe(lineTo(a, t.x, t.y + CARD_H / 2).d);
  });

  it('points left, at the right side of the second card, when that stands further left', () => {
    for (const t of [card(-300, 0), card(-300, 2), card(-200, -1)]) {
      const line = lineBetween(a, t);
      expect(line.curve[0]).toEqual([a.x, a.y + CARD_H / 2]);
      expect(line.curve[3]).toEqual([t.x + CARD_W, t.y + CARD_H / 2]);
      expect(heading(line)).toEqual([-1, 0]);
    }
  });

  it('knows when it needs more bends than normal', () => {
    for (const t of [card(0, 1), card(36, 1), card(-199, 2), card(199, -1), card(210, 0), card(-210, 0)]) expect(needsMoreBends(a, t)).toBe(true);
    for (const t of [card(200, 1), card(-200, 1), card(256, 0), card(-256, 0), card(232, 0), card(900, 3)]) expect(needsMoreBends(a, t)).toBe(false);
  });
});
