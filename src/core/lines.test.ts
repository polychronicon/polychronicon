// How the line between two cards runs: docs/handover/2026-12-29-lines.md
import { describe, expect, it } from 'vitest';
import { CARD_H, CARD_W, laneToY } from './layout';
import { aroundCards, type Curve, freePoints, type Line, lineBetween, lineTo, type Near, needsMoreBends, pathBetween, type Spot, straight } from './lines';
import { numbers } from './testTimeline';

const card = (x: number, row: number): Spot => ({ x, y: laneToY(row) });

/** Points all along the line, and over its arrow head. */
function parts(line: Line): [number, number][] {
  const curves = line.ends ? [line.ends[0], line.curve, line.ends[1]] : [line.curve];
  const out: [number, number][] = [];
  for (const [a, b, c, d] of curves)
    for (let i = 0; i <= 400; i++) {
      const t = i / 400;
      const u = 1 - t;
      out.push([0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]) as [number, number]);
    }
  const d = curves[curves.length - 1][3];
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
  const [, , c, d] = line.ends?.[1] ?? line.curve;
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

describe('a line that would run behind a card of its row', () => {
  /** the lines between these cards, by their numbers, as the timeline draws them */
  const drawn = (cards: Spot[], pairs: [number, number][]) => {
    const lines = pairs.map(([i, j]) => ({ line: lineBetween(cards[i], cards[j], needsMoreBends(cards[i], cards[j]) ? cards.filter((_, k) => k !== i && k !== j) : []), s: cards[i], t: cards[j] }));
    return { was: lines.map((l) => l.line), now: freePoints(aroundCards(lines, cards), cards) };
  };
  const row = (n: number, lane = 0) => Array.from({ length: n }, (_, i) => card(i * 256, lane));

  it('goes round that card, and the lines between neighbours stay as they were', () => {
    const cards = row(3);
    const { was, now } = drawn(cards, [[0, 1], [0, 2], [1, 2]]);
    expect(behind(was[1], cards[1])).toBeGreaterThan(0);
    expectClear(now[1], cards[0], cards[2], [cards[1]]);
    expect(now[0]).toBe(was[0]);
    expect(now[2]).toBe(was[2]);
  });

  it('runs on the side away from the line of years, with its arrow at the second card, also to the left', () => {
    for (const [lane, down] of [[0, 1], [2, 1], [-1, -1], [-2, -1]])
      for (const [i, j] of [[0, 2], [2, 0]] as [number, number][]) {
        const cards = row(3, lane);
        const [line] = drawn(cards, [[i, j]]).now;
        expectClear(line, cards[i], cards[j], [cards[1]]);
        const edge = (c: Spot) => (down > 0 ? c.y + CARD_H : c.y);
        expect(Math.sign(line.my - edge(cards[1]))).toBe(down);
        expect(line.ends![1][3][1]).toBe(edge(cards[j]));
        expect(line.ends![1][3][0]).toBeGreaterThan(cards[j].x);
        expect(line.ends![1][3][0]).toBeLessThan(cards[j].x + CARD_W);
        expect(heading(line)[1]).toBe(-down);
      }
  });

  it('lines that lie over each other run apart, the short one nearest to the cards', () => {
    const cards = row(4);
    const [long, short, other] = drawn(cards, [[0, 3], [0, 2], [1, 3]]).now;
    expect(new Set([long, short, other].map((l) => l.curve[0][1])).size).toBe(3);
    expect(Math.abs(short.curve[0][1] - long.curve[0][1])).toBeGreaterThanOrEqual(7);
    expect(short.curve[0][1]).toBeLessThan(cards[0].y + CARD_H + 20);
  });

  it('many lines between full rows: none behind a card, and every point can be grabbed', () => {
    const cards = [...row(7, 0), ...row(7, 1), ...row(7, 2)];
    const pairs: [number, number][] = [];
    for (let i = 7; i < 14; i++) for (let j = i + 1; j < 14; j++) pairs.push([i, j]);
    const { now } = drawn(cards, pairs);
    now.forEach((line, n) => expectClear(line, cards[pairs[n][0]], cards[pairs[n][1]], cards.filter((_, k) => !pairs[n].includes(k))));
    for (let i = 0; i < now.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(now[i].mx - now[j].mx, now[i].my - now[j].my)).toBeGreaterThanOrEqual(18);
  });

  it('goes past cards that were placed by hand a little lower or higher', () => {
    for (const [between, next] of [[30, 0], [-30, 0], [40, 40], [0, -40]]) {
      const cards = [card(0, 0), { x: 256, y: laneToY(0) + between }, { x: 512, y: laneToY(0) + next }];
      expectClear(drawn(cards, [[0, 2]]).now[0], cards[0], cards[2], [cards[1]]);
    }
  });

  it('takes the other side when that is the shorter way', () => {
    // a card right below the row
    const cards = [...row(3), { x: 256, y: laneToY(0) + CARD_H + 8 }];
    const [line] = drawn(cards, [[0, 2]]).now;
    expectClear(line, cards[0], cards[2], [cards[1], cards[3]]);
    expect(line.my).toBeLessThan(cards[1].y);
  });

  it('stays as it was without a card between, however far, and between two rows', () => {
    for (const cards of [[card(0, 0), card(9000, 0), card(300, 1), card(-300, 0)], [card(0, 0), card(512, 1), card(256, 0)]]) {
      const { was, now } = drawn(cards, [[0, 1]]);
      expect([now[0].d, now[0].ends]).toEqual([was[0].d, undefined]);
    }
  });

  it('is the same as when every line is asked about every card, also with cards at any height and over each other', () => {
    let round = 0;
    for (let seed = 0; seed < 600; seed++) {
      const rnd = numbers(seed);
      const cards = Array.from({ length: 3 + rnd(40) }, () => ({ x: rnd(3) ? rnd(10) * 256 : rnd(2500), y: laneToY(rnd(5) - 2) + (rnd(3) ? 0 : rnd(100) - 50) }));
      const lines = Array.from({ length: 1 + rnd(25) }, () => {
        const i = rnd(cards.length);
        const [s, t] = [cards[i], cards[(i + 1 + rnd(cards.length - 1)) % cards.length]];
        return { line: lineBetween(s, t), s, t };
      });
      const plain: Near = (x0, x1, y0, y1, test) => cards.find(test ?? ((c) => c.x < x1 && c.x + CARD_W > x0 && c.y < y1 && c.y + CARD_H > y0));
      const now = aroundCards(lines, cards);
      expect(now, `seed ${seed}`).toEqual(aroundCards(lines, cards, plain));
      round += now.filter((l) => l.ends).length;
    }
    expect(round).toBeGreaterThan(500);
  });

  it('is one path, and is cut like the others when it runs far out', () => {
    const near = row(3);
    const [line] = drawn(near, [[0, 2]]).now;
    expect(pathBetween(line.curve, -1000, 1000, line.ends)).toBe(line.d);
    const all = line.d.match(/-?[\d.]+/g)!.map(Number);
    expect([all[1], all.at(-1)]).toEqual([near[0].y + CARD_H, near[2].y + CARD_H]);
    expect(line.d.match(/M/g)).toHaveLength(1);
    const [far] = drawn([card(0, 0), card(256, 0), card(1e9, 0)], [[0, 2]]).now;
    const d = pathBetween(far.curve, -1000, 1000, far.ends);
    expect(d.match(/M/g)).toHaveLength(1);
    const xs = d.match(/-?[\d.e+]+ -?[\d.e+]+/g)!.map((p) => Number(p.split(' ')[0]));
    expect(Math.max(...xs)).toBeGreaterThan(998);
    expect(Math.max(...xs)).toBeLessThanOrEqual(1000);
  });
});

/** From a place to the nearest card; 0 on a card. */
const free = (x: number, y: number, cards: Spot[]) =>
  Math.min(Infinity, ...cards.map((c) => Math.hypot(Math.max(c.x - x, 0, x - c.x - CARD_W), Math.max(c.y - y, 0, y - c.y - CARD_H))));

/** How far the point of a line is from the line. */
const off = (line: Line) => {
  const [a, b, c, d] = line.curve;
  let best = Infinity;
  for (let i = 0; i <= 3000; i++) {
    const t = i / 3000;
    const u = 1 - t;
    const [x, y] = [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]);
    best = Math.min(best, Math.hypot(x - line.mx, y - line.my));
  }
  return best;
};

describe('the point of a line that passes behind a card', () => {
  const s = card(0, 0);
  const t = card(600, 2);
  const line = lineBetween(s, t);
  // on the middle of the line
  const third = { x: line.mx - CARD_W / 2, y: line.my - CARD_H / 2 };

  it('moves along the line to beside the card, and the line stays as it was', () => {
    const [moved] = freePoints([line], [s, t, third]);
    expect(moved.d).toBe(line.d);
    expect(free(line.mx, line.my, [third])).toBe(0);
    expect(free(moved.mx, moved.my, [s, t, third])).toBeGreaterThanOrEqual(12);
    expect(free(moved.mx, moved.my, [third])).toBeLessThan(20);
    expect(off(moved)).toBeLessThan(0.5);
  });

  it('stays when it is free', () => {
    expect(freePoints([line], [s, t, card(900, 0)])[0]).toBe(line);
  });

  it('stays in the middle when the whole line is covered', () => {
    const wall: Spot[] = [];
    for (let x = -100; x < 900; x += 150) for (let y = -100; y < 400; y += 60) wall.push({ x, y });
    expect(freePoints([line], wall)[0]).toBe(line);
  });

  it('does not move onto the arrow head', () => {
    // a level line from 200 to 600, free only where its arrow head is
    const [from, to] = [card(0, 0), card(600, 0)];
    const level = lineBetween(from, to);
    expect(freePoints([level], [from, to, card(193, 0), card(380, 0)])[0]).toBe(level);
  });

  it('keeps apart from the point of another line that moves to the same spot', () => {
    const [one, two] = freePoints([line, { ...line }], [s, t, third]);
    expect(Math.hypot(one.mx - two.mx, one.my - two.my)).toBeGreaterThanOrEqual(18);
    for (const p of [one, two]) {
      expect(free(p.mx, p.my, [s, t, third])).toBeGreaterThanOrEqual(7);
      expect(off(p)).toBeLessThan(0.5);
    }
  });

  it('keeps off a point that was free, which stays', () => {
    const [moved] = freePoints([line], [s, t, third]);
    const there = { ...line, mx: moved.mx, my: moved.my };
    const [after, kept] = freePoints([line, there], [s, t, third]);
    expect(kept).toBe(there);
    expect(Math.hypot(after.mx - kept.mx, after.my - kept.my)).toBeGreaterThanOrEqual(18);
  });

  it('changes sides once while a card is dragged past', () => {
    const sides: number[] = [];
    for (let x = line.mx - 300; x <= line.mx + 100; x += 1) {
      const [p] = freePoints([line], [s, t, { x, y: third.y }]);
      const side = Math.sign(Math.round(p.mx - line.mx));
      if (side && side !== sides.at(-1)) sides.push(side);
    }
    expect(sides).toHaveLength(2);
  });

  it('in random arrangements: stays on its line, stays put when free, and is free whenever its line has a free spot', () => {
    let moved = 0;
    for (let seed = 0; seed < 300; seed++) {
      const rnd = numbers(seed);
      const cards = Array.from({ length: 3 + rnd(25) }, () => ({ x: rnd(1500), y: laneToY(rnd(6) - 3) + (rnd(4) ? 0 : rnd(60)) }));
      const lines = Array.from({ length: 1 + rnd(12) }, () => {
        const i = rnd(cards.length);
        const j = (i + 1 + rnd(cards.length - 1)) % cards.length;
        return lineBetween(cards[i], cards[j], cards.filter((_, k) => k !== i && k !== j));
      });
      freePoints(lines, cards).forEach((p, i) => {
        const was = lines[i];
        expect(p.d).toBe(was.d);
        if (free(was.mx, was.my, cards) >= 7) return expect(p).toBe(was);
        if (p !== was) moved++;
        expect(off(p), `seed ${seed}: on the line`).toBeLessThan(0.5);
        const [a, b, c, d] = was.curve;
        const spot = Array.from({ length: 1001 }, (_, k) => {
          const t = k / 1000;
          const u = 1 - t;
          return [0, 1].map((n) => u * u * u * a[n] + 3 * u * u * t * b[n] + 3 * u * t * t * c[n] + t * t * t * d[n]);
        }).some(([x, y]) => free(x, y, cards) >= 9 && Math.hypot(d[0] - x, d[1] - y) >= 21);
        if (spot) expect(free(p.mx, p.my, cards), `seed ${seed}: free`).toBeGreaterThanOrEqual(7);
      });
    }
    expect(moved).toBeGreaterThan(100);
  });
});

describe('the part of a line that is drawn', () => {
  const REACH = 1000;
  /** the curves that a path is made of; each begins where the one before it ends */
  const curvesOf = (d: string): Curve[] => {
    const out: Curve[] = [];
    let from: [number, number] = [NaN, NaN];
    for (const [, sign, numbersOfIt] of d.matchAll(/([MC]) ([^MC]+)/g)) {
      const n = numbersOfIt.split(/[ ,]+/).filter(Boolean).map(Number);
      if (sign === 'M') from = [n[0], n[1]];
      else {
        out.push([from, [n[0], n[1]], [n[2], n[3]], [n[4], n[5]]]);
        from = [n[4], n[5]];
      }
    }
    return out;
  };
  const along = ([a, b, c, d]: Curve, steps: number) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const [t, u] = [i / steps, 1 - i / steps];
      return [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]) as [number, number];
    });
  /** every point of the whole line that lies within reach is on the drawn part, and nothing is drawn beyond reach */
  const sameWithinReach = (curve: Curve) => {
    const drawn = curvesOf(pathBetween(curve, -REACH, REACH));
    const xs = drawn.flat().map((p) => p[0]);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-REACH);
    expect(Math.max(...xs)).toBeLessThanOrEqual(REACH);
    const points = drawn.flatMap((c) => along(c, 400));
    const seen = along(curve, 20000).filter(([x]) => Math.abs(x) < REACH - 2);
    expect(seen.length).toBeGreaterThan(5);
    for (const [x, y] of seen.filter((_, i) => i % Math.ceil(seen.length / 50) === 0)) expect(Math.min(...points.map((p) => Math.hypot(p[0] - x, p[1] - y)))).toBeLessThan(3);
  };

  it('is the whole line, as it was, when that lies within reach', () => {
    const line = lineBetween(card(-300, 0), card(200, 1));
    expect(pathBetween(line.curve, -REACH, REACH)).toBe(line.d);
  });
  it('is nothing when the line lies wholly to one side', () => {
    expect(pathBetween(lineBetween(card(5000, 0), card(9000, 1)).curve, -REACH, REACH)).toBe('');
    expect(pathBetween(lineBetween(card(-9000, 0), card(-5000, 1)).curve, -REACH, REACH)).toBe('');
  });
  it('keeps the shape of a line that runs far out at either end, or both', () => {
    for (const curve of [
      lineBetween(card(0, 0), card(30_000, 1)).curve,
      lineBetween(card(-30_000, 2), card(100, 0)).curve,
      lineBetween(card(-8_000, 0), card(50_000, 3)).curve,
      // to a pointer far to the left of its card: out to the right first, and back
      lineTo(card(700, 1), -20_000, 300).curve,
      straight([100, 50], [-60_000, 400]),
    ])
      sameWithinReach(curve);
  });
  it('reaches from its card to the end of the stretch, however far the line goes', () => {
    for (const far of [1e9, 1e12, 1e15]) {
      const line = lineBetween(card(0, 0), card(far, 1));
      const drawn = curvesOf(pathBetween(line.curve, -REACH, REACH));
      expect(drawn[0][0]).toEqual(line.curve[0]);
      expect(drawn[drawn.length - 1][3][0]).toBeGreaterThan(REACH - 2);
    }
  });
  it('is one path for one stretch, so that dashes and the arrow head are as of one line', () => {
    const d = pathBetween(lineBetween(card(-30_000, 0), card(30_000, 1)).curve, -REACH, REACH);
    expect(d.match(/M/g)).toHaveLength(1);
  });
});
