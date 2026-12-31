// The rules by which auto-arrange chooses the row of a card: docs/handover/2026-12-29-auto-arrange.md
// They are looked at where the cards stand at their dates. For the compact scale see sideBySide.test.ts.
import { describe, expect, it } from 'vitest';
import { buildGraph } from './graph';
import { type AxisAlign, CARD_W, keepInPlace, layoutTimeline, makeTimeScale, MIN_DATED_GAP_PX, type ScaleMode } from './layout';
import { newEntry, newProject } from './model';
import { numbers } from './testTimeline';
import { timelineView } from './visibility';

interface Case {
  /** the day of each card; null is without a date */
  days: Record<string, number | null>;
  /** 'AB' is a connection from A to B */
  links?: string[];
  /** rows of cards that were placed by hand */
  pinned?: Record<string, number>;
  align?: AxisAlign;
  scaleMode?: ScaleMode;
  autoLayout?: boolean;
}
const place = ({ days, links = [], pinned = {}, align, scaleMode = 'room', autoLayout = true }: Case) =>
  layoutTimeline({
    graph: buildGraph(Object.keys(days), links.map((l, i) => ({ id: `l${i}`, source: l[0], target: l[1], note: '' }))),
    dayOf: (id) => days[id],
    pxPerDay: 1,
    autoLayout,
    manual: Object.fromEntries(Object.entries(pinned).map(([id, lane]) => [id, { tDay: days[id] ?? 0, lane, pinned: true }])),
    axisAlign: align,
    scaleMode,
  }).pos;
/** the row of each card: 0, 1, … below the axis, -1, -2, … above it */
const rows = (c: Case) => Object.fromEntries([...place(c)].map(([id, p]): [string, number] => [id, p.lane]).sort());

describe('auto-arrange: a line of connected cards has one row', () => {
  it('cards that follow each other stay in one row, however long the time between them', () => {
    expect(rows({ days: { A: 1, B: 2, C: 90_000, D: null }, links: ['AB', 'BC', 'CD'] })).toEqual({ A: 0, B: 0, C: 0, D: 0 });
  });

  it('a second connection to a card further on does not push that card out of the row', () => {
    const days = { A: 1, B: 2, C: 3, D: 4, E: 5 };
    expect(rows({ days, links: ['AD', 'AB', 'BC', 'CD', 'DE'] })).toEqual({ A: 0, B: 0, C: 0, D: 0, E: 0 });
  });

  it('the order in which connections were made does not matter where lines come together', () => {
    const days = { A: 1, B: 2, C: 3, D: 4, E: 5 };
    const want = { A: 0, B: 0, C: 1, D: 0, E: 0 };
    expect(rows({ days, links: ['AB', 'AC', 'BD', 'CD', 'DE'] })).toEqual(want);
    expect(rows({ days, links: ['DE', 'CD', 'BD', 'AC', 'AB'] })).toEqual(want);
  });

  it('of several cards after one card the earliest goes on in the row, and the others branch off below, then above', () => {
    expect(rows({ days: { A: 1, B: 3, C: 2, D: 3 }, links: ['AB', 'AC', 'AD'] })).toEqual({ A: 0, C: 0, B: 1, D: -1 });
  });

  it('a branch never goes on in the row of the line that it left', () => {
    expect(rows({ days: { A: 1, B: 2, C: 9 }, links: ['AB', 'AC'] })).toEqual({ A: 0, B: 0, C: 1 });
  });
});

describe('auto-arrange: which row a line takes', () => {
  it('no other card stands on the connection between two cards', () => {
    expect(rows({ days: { A: 1, X: 2, B: 3, Y: 4, C: 5, Z: 6 }, links: ['AB', 'BC'] })).toEqual({ A: 0, B: 0, C: 0, X: 1, Y: 1, Z: 0 });
  });

  it('two lines in the same time have a row each, the one that begins first next to the axis', () => {
    expect(rows({ days: { P: 2, Q: 5, A: 1, B: 4 }, links: ['PQ', 'AB'] })).toEqual({ A: 0, B: 0, P: 1, Q: 1 });
  });

  it('a line that begins after another one has ended takes the row next to the axis again', () => {
    expect(rows({ days: { A: 1, B: 2, P: 3, Q: 4 }, links: ['AB', 'PQ'] })).toEqual({ A: 0, B: 0, P: 0, Q: 0 });
  });

  it('a whole line moves over, not a part of it', () => {
    // R finds the row next to the axis taken by the first line until the end of B, and still stays with P and Q
    expect(rows({ days: { A: 1, B: 3, P: 2, Q: 4, R: 9 }, links: ['AB', 'PQ', 'QR'] })).toEqual({ A: 0, B: 0, P: 1, Q: 1, R: 1 });
  });

  it('a branch stays next to the card that it comes from', () => {
    const days = { A: 1, B: 9, P: 2, Q: 8, R: 5 };
    expect(rows({ days, links: ['AB', 'PQ', 'PR'] })).toEqual({ A: 0, B: 0, P: 1, R: 1, Q: 2 });
  });

  it('a branch from several lines stays beside the one that began first', () => {
    // A, P and R begin a line each, which goes on in F, G and H. X branches off from A and from R.
    const days = { A: 1, P: 2, R: 3, F: 4, G: 4, H: 4, X: 5 };
    for (const both of [['AX', 'RX'], ['RX', 'AX']])
      expect(rows({ days, links: ['AF', 'PG', 'RH', ...both], pinned: { A: -4 } })).toEqual({ A: -4, F: -4, P: 0, G: 0, R: 1, H: 1, X: -3 });
  });

  it('a branch comes before another line that begins on the same day', () => {
    const c: Case = { days: { A: 1, P: 2, Q: 3, B: 2, C: 2 }, links: ['PQ', 'AB', 'AC'], align: 'top' };
    expect(rows(c)).toEqual({ A: 0, B: 0, C: 1, P: 2, Q: 2 });
  });

  it('with the axis at the top or bottom, lines go away from it', () => {
    const c: Case = { days: { A: 1, B: 2, C: 2, D: 2, X: 2 }, links: ['AB', 'AC', 'AD'] };
    expect(rows({ ...c, align: 'top' })).toEqual({ A: 0, B: 0, C: 1, D: 2, X: 3 });
    expect(rows({ ...c, align: 'bottom' })).toEqual({ A: -1, B: -1, C: -2, D: -3, X: -4 });
  });
});

describe('auto-arrange: cards that are too close', () => {
  const near = { A: 0, B: 100, C: 200, D: 300, E: 400 };
  const links = ['AB', 'BC', 'CD', 'DE'];
  it('a card without room steps out of the row, away from the axis, and the next one with room is back in it', () => {
    for (const align of ['middle', 'top'] as const) expect(rows({ days: near, links, scaleMode: 'true', align })).toEqual({ A: 0, B: 1, C: 2, D: 0, E: 1 });
    expect(rows({ days: near, links, scaleMode: 'true', align: 'bottom' })).toEqual({ A: -1, B: -2, C: -3, D: -1, E: -2 });
  });

  it('a card that steps out stands on no line, and a line keeps clear of such a card', () => {
    const c: Case = { days: { A: 0, B: 256, P: 10, Q: 3000, R: 600, S: 700 }, links: ['AB', 'PQ', 'RS'], scaleMode: 'true', align: 'top' };
    expect(rows(c)).toEqual({ A: 0, B: 0, P: 1, Q: 1, R: 0, S: 2 });
    expect(rows({ ...c, days: { A: 0, B: 100, P: 50, Q: 600 }, links: ['AB', 'PQ'] })).toEqual({ A: 0, B: 1, P: 2, Q: 2 });
  });

  it('a long line of close cards does not wander away from the axis', () => {
    const days = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRST'].map((k, i) => [k, i * 100]));
    const ids = Object.keys(days);
    const all = Object.values(rows({ days, links: ids.slice(1).map((k, i) => ids[i] + k), scaleMode: 'true' }));
    expect([Math.min(...all), Math.max(...all)]).toEqual([0, 2]);
  });
});

describe('auto-arrange: loose cards', () => {
  it('come after the lines: a loose card on the same day does not take the row of a line', () => {
    expect(rows({ days: { X: 1, A: 1, B: 2, Y: 2 }, links: ['AB'] })).toEqual({ A: 0, B: 0, X: 1, Y: 1 });
  });

  it('on one day they stand below, above, below, in the order in which they were made', () => {
    expect(rows({ days: { K: 5, L: 5, M: 5, N: 5 } })).toEqual({ K: 0, L: 1, M: -1, N: 2 });
  });

  it('the order in which entries were made stays the same when a project is opened again', () => {
    const p = newProject('t');
    const made = (id: string, second: number) => ({ ...newEntry(id), id, created: `2026-01-01T00:00:0${second}.000Z` });
    // files are read in the order of their names
    p.entries = { a: made('a', 3), b: made('b', 1), c: made('c', 2) };
    expect(timelineView(p).visible).toEqual(['b', 'c', 'a']);
  });
});

describe('auto-arrange: cards placed by hand', () => {
  const days = { A: 1, B: 2, C: 3, D: 4 };
  const links = ['AB', 'BC', 'CD'];
  it('a card that is placed by hand leaves the others where they are', () => {
    expect(rows({ days, links, pinned: { B: 3 } })).toEqual({ A: 0, B: 3, C: 0, D: 0 });
  });

  it('a line that begins with cards placed by hand goes on in the row of the last of them', () => {
    expect(rows({ days, links, pinned: { A: 2 } })).toEqual({ A: 2, B: 2, C: 2, D: 2 });
    expect(rows({ days, links, pinned: { A: 2, B: -3 } })).toEqual({ A: 2, B: -3, C: -3, D: -3 });
  });

  it('also when another line comes in there', () => {
    const c: Case = { days: { O: 1, N: 2, C: 4, A: 2 }, links: ['ON', 'OC', 'AC'], pinned: { A: 3 } };
    expect(rows(c)).toEqual({ O: 0, N: 0, A: 3, C: 3 });
  });

  it('but not when a card of another line stands between them in that row', () => {
    const c: Case = { days: { O: 0, P: 2, A: 1, B: 5 }, links: ['OP', 'AB'], pinned: { A: 0 } };
    expect(rows(c)).toEqual({ O: 0, P: 0, A: 0, B: 1 });
  });

  it('a branch keeps its row when the card that goes on in the line is placed by hand', () => {
    const c: Case = { days: { A: 1, B: 2, C: 3 }, links: ['AB', 'AC'] };
    expect(rows(c).C).toBe(1);
    expect(rows({ ...c, pinned: { B: 3 } })).toEqual({ A: 0, B: 3, C: 1 });
  });

  it('a new card goes on beside the last one with auto-arrange off too', () => {
    expect(rows({ days, links, pinned: { A: 0, B: 1, C: 4 }, autoLayout: false })).toEqual({ A: 0, B: 1, C: 4, D: 4 });
  });

  it('only the card that has no room beside one placed by hand steps out of the row', () => {
    expect(rows({ days: { ...days, X: 2 }, links, pinned: { X: 0 } })).toEqual({ A: 0, B: 1, C: 0, D: 0, X: 0 });
  });

  it('one that is placed by hand between two connected cards moves nothing', () => {
    expect(rows({ days: { A: 1, B: 3, X: 2 }, links: ['AB'], pinned: { X: 0 } })).toEqual({ A: 0, B: 0, X: 0 });
  });

  it('connected cards placed by hand in one row are a line there', () => {
    expect(rows({ days: { A: 1, B: 5, X: 3 }, links: ['AB'], pinned: { A: 0, B: 0 } })).toEqual({ A: 0, B: 0, X: 1 });
    expect(rows({ days: { A: 1, B: 5, P: 2, Q: 4 }, links: ['AB', 'PQ'], pinned: { A: 0, B: 0 } })).toEqual({ A: 0, B: 0, P: 1, Q: 1 });
  });
});

describe('auto-arrange: many projects made at random', () => {
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWX'];
  const some = (seed: number): Case & { links: string[] } => {
    const n = numbers(seed);
    let day = 0;
    const days: Case['days'] = {};
    for (const k of letters) days[k] = n(5) === 0 ? null : (day += n(4) * n(200));
    const links: string[] = [];
    letters.forEach((k, i) => {
      for (let j = n(3); i && j > 0; j--) {
        const l = letters[n(i)] + k;
        if (!links.includes(l)) links.push(l);
      }
    });
    return { days, links, align: (['top', 'middle', 'bottom'] as const)[n(3)], scaleMode: (['room', 'true'] as const)[n(2)] };
  };

  it('no card covers another, and all are on the open side of the axis', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const c = some(seed);
      const all = [...place({ ...c, pinned: { D: 1, K: 0, L: -2 } })];
      for (const [i, [a, p]] of all.entries()) {
        if (c.align !== 'middle') expect(p.lane >= 0, `${seed} ${a}`).toBe(c.align === 'top');
        for (const [b, q] of all.slice(i + 1)) expect(p.lane === q.lane && Math.abs(p.x - q.x) < CARD_W, `${seed}: ${a} on ${b}`).toBe(false);
      }
    }
  });

  it('a new loose card moves no connected card up or down', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const c = some(seed);
      const day = c.days[letters[seed % letters.length]];
      const { Z: _, ...after } = rows({ ...c, days: { Z: day, ...c.days } });
      const before = rows(c);
      for (const k of letters) if (c.links.some((l) => l.includes(k))) expect(after[k], `${seed} ${k}`).toBe(before[k]);
    }
  });

  it('a loose card stands on no connection that runs within a row', () => {
    let looked = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const c = some(seed);
      const pos = place(c);
      const linked = (x: string) => c.links.some((l) => l.includes(x));
      for (const k of letters.filter((x) => !linked(x)))
        for (const l of c.links) {
          const [a, b, x] = [pos.get(l[0])!, pos.get(l[1])!, pos.get(k)!];
          if (a.lane !== b.lane || a.lane !== x.lane) continue;
          looked++;
          expect(x.x > a.x - CARD_W && x.x < b.x + CARD_W, `${seed}: ${k} on ${l}`).toBe(false);
        }
    }
    expect(looked).toBeGreaterThan(100);
  });

  it('2,000 cards are placed quickly', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `c${i}`);
    const links = ids.slice(1).flatMap((id, i) => (i % 3 ? [{ id: `l${i}`, source: ids[i - (i % 7)], target: id, note: '' }] : []));
    const t = performance.now();
    layoutTimeline({ graph: buildGraph(ids, links), dayOf: (id) => +id.slice(1) >> 2, pxPerDay: 1, autoLayout: true, manual: {} });
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe('the line of years', () => {
  const chain = (days: Record<string, number | null>, links: string[], scaleMode: ScaleMode = 'room', pxPerDay = 0.5) =>
    layoutTimeline({
      graph: buildGraph(Object.keys(days), links.map((l, i) => ({ id: `l${i}`, source: l.split('>')[0], target: l.split('>')[1], note: '' }))),
      dayOf: (id) => days[id],
      pxPerDay,
      autoLayout: true,
      manual: {},
      scaleMode,
    });
  const x = (r: ReturnType<typeof chain>, id: string) => r.pos.get(id)!.x;

  it('keeps the room for undated cards between two dates when another date comes between them', () => {
    const days = { A: 0, U: null, V: null, W: null, B: 1000 };
    const links = ['A>U', 'U>V', 'V>W', 'W>B'];
    const alone = chain(days, links);
    const beside = chain({ ...days, C: 500 }, links);
    for (const id of ['U', 'V', 'W', 'B']) expect(x(beside, id), id).toBeCloseTo(x(alone, id));
    expect(x(beside, 'B')).toBe(4 * MIN_DATED_GAP_PX);
  });

  it('makes no room in the compact scale, and marks a stretch as shortened only when it is narrower than in the true scale', () => {
    const days = { A: 0, U: null, V: null, W: null, X: null, B: 500 };
    const [plain] = chain(days, ['A>U', 'U>V', 'V>W', 'W>X', 'X>B'], 'compact', 1).scale.segments;
    expect([plain.x1 - plain.x0, plain.compressed]).toEqual([500, false]);
    expect(chain({ A: 0, B: 1 }, [], 'compact', 1).scale.segments[0].x1).toBe(1);
    const [long] = chain({ A: 0, B: 600 }, [], 'compact', 1).scale.segments;
    expect([long.x1 - long.x0 < 600, long.compressed]).toEqual([true, true]);
  });

  it('never turns the order of days round, and a day turned into a place and back is the same day', () => {
    for (let seed = 1; seed < 400; seed++) {
      const n = numbers(seed);
      const days = Array.from({ length: 1 + n(12) }, () => (n(2) ? n(20) - 10 : n(2_000_000) - 1_000_000));
      const pxPerDay = [1e-7, 0.004, 0.5, 30, 300][n(5)];
      for (const mode of ['compact', 'true', 'room'] as const) {
        const scale = makeTimeScale(days, pxPerDay, mode);
        const all = [...days, ...days.map((d) => d - 1), ...days.map((d) => d + 1)].sort((a, b) => a - b);
        all.forEach((d, i) => {
          if (i && d > all[i - 1]) expect(scale.dayToX(d)).toBeGreaterThan(scale.dayToX(all[i - 1]));
          expect(Math.abs(scale.xToDay(scale.dayToX(d)) - d) * pxPerDay).toBeLessThan(1e-4);
        });
      }
    }
  });
});

describe('the view stays where it is when dates change', () => {
  const at = (days: Record<string, number | null>, scaleMode: ScaleMode = 'compact', pxPerDay = 0.5) =>
    layoutTimeline({ graph: buildGraph(Object.keys(days), []), dayOf: (id) => days[id], pxPerDay, autoLayout: true, manual: {}, scaleMode });
  /** where a card is on the screen after the view went along; it started at its x */
  const moved = (was: ReturnType<typeof at>, now: ReturnType<typeof at>, id: string, middle: number) => now.pos.get(id)!.x + keepInPlace(was, now, middle) - was.pos.get(id)!.x;
  const days = { A: 400_000, B: 400_400, C: null };

  for (const mode of ['compact', 'true'] as const)
    it(`a date before all others moves no card that was there (${mode} scale)`, () => {
      const was = at(days, mode);
      const now = at({ ...days, C: 0 }, mode);
      expect(now.pos.get('A')!.x).toBeGreaterThan(1000); // in the drawing it did move
      for (const id of ['A', 'B']) expect(moved(was, now, id, was.pos.get('A')!.x)).toBeCloseTo(0);
    });

  it('a date between two others moves not the card in the middle of the view', () => {
    const was = at(days, 'room');
    const now = at({ ...days, C: 400_200 }, 'room');
    expect(moved(was, now, 'B', was.pos.get('B')!.x)).toBeCloseTo(0);
    expect(moved(was, now, 'A', was.pos.get('A')!.x)).toBeCloseTo(0);
    expect(moved(was, now, 'A', was.pos.get('B')!.x)).not.toBeCloseTo(0);
  });

  it('a card with a new date is not the one to hold on to, unless it has the only date', () => {
    const was = at(days);
    expect(moved(was, at({ ...days, A: 100 }), 'B', 0)).toBeCloseTo(0);
    const first = at({ A: null, B: null, C: null });
    const now = at({ A: null, B: 500, C: null });
    expect(moved(first, now, 'B', 0)).toBeCloseTo(0);
  });

  it('nothing moves when the dates are the same, or when the scale is another one', () => {
    const was = at(days);
    const b = was.pos.get('B')!.x;
    expect(keepInPlace(was, at({ ...days }), b)).toBe(0);
    expect(keepInPlace(was, at(days, 'compact', 2), b)).toBe(0);
    expect(keepInPlace(was, at(days, 'true'), b)).toBe(0);
  });
});
