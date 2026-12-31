import { describe, expect, it } from 'vitest';
import { systemOf } from './cal/system';
import { scaleAim, type ScaleStop, scalesOf } from './cal/ticks';
import { AXIS_HALF, CARD_H, CARD_W, type LayoutResult, laneToY, ROW_H, type ScaleMode } from './layout';
import type { Project } from './model';
import { fitsFrom, type Landing, landing, nearestCard, type Screen, viewAt } from './onScreen';
import { shownLayout } from './places';
import { numbers, randomTimeline, timeline } from './testTimeline';

const screen = (more: Partial<Screen> = {}): Screen => ({ w: 1300, h: 760, scale: 1, align: 'middle', edge: 46, axisHalf: AXIS_HALF, ...more });
/** cards by hand: [x, row] */
const cards = (at: Record<string, [number, number]>) =>
  new Map(Object.entries(at).map(([id, [x, lane]]) => [id, { x, y: laneToY(lane), lane, own: x, dated: true }])) as LayoutResult['pos'];
/** the top of a card on the screen */
const top = (pos: LayoutResult['pos'], id: string, l: Landing, s: Screen) => pos.get(id)!.y * s.scale + l.y;
const rows = (from: number, to: number) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [`r${from + i}`, [0, from + i] as [number, number]]));

describe('what a jump holds on to', () => {
  it('is the card whose middle is nearest to the middle of the window, at any zoom of the view, also out of sight', () => {
    const pos = cards({ a: [0, 0], b: [600, 0], c: [600, 3] });
    expect(nearestCard(pos, { x: 0, y: 380, scale: 1 }, screen())).toBe('b');
    expect(nearestCard(pos, { x: 0, y: 0, scale: 1 }, screen())).toBe('c');
    expect(nearestCard(pos, { x: 600, y: 380, scale: 0.5 }, screen())).toBe('a');
    expect(nearestCard(pos, { x: 9000, y: 380, scale: 1 }, screen())).toBe('a');
    expect(nearestCard(cards({}), { x: 0, y: 0, scale: 1 }, screen())).toBeUndefined();
  });
});

describe('where a jump lands', () => {
  it('brings the card to the middle sideways and keeps its height on the screen', () => {
    const pos = cards({ a: [500, 0], b: [900, 1] });
    const s = screen({ scale: 0.8 });
    const l = landing(pos, 'a', laneToY(1), 300, s); // the card was a row lower before
    expect((500 + CARD_W / 2) * 0.8 + l.x).toBeCloseTo(650);
    expect(top(pos, 'a', l, s)).toBeCloseTo(laneToY(1) * 0.8 + 300);
    expect(l.cut).toEqual([]);
  });

  it('brings a card that was out of sight into it', () => {
    const pos = cards({ a: [0, 0] });
    expect(top(pos, 'a', landing(pos, 'a', 0, -4000, screen()), screen())).toBe(0);
    expect(top(pos, 'a', landing(pos, 'a', 0, 4000, screen()), screen())).toBe(760 - CARD_H);
  });

  it('moves the view as little as it takes when all cards fit', () => {
    const pos = cards(rows(0, 6)); // 672 pixels, with the line in the middle 334 too low
    const l = landing(pos, 'r0', laneToY(0), 380, screen());
    expect(l.cut).toEqual([]);
    expect(top(pos, 'r6', l, screen()) + CARD_H).toBe(760);
    const up = cards(rows(-7, -1));
    const m = landing(up, 'r-1', laneToY(-1), 380, screen());
    expect(m.cut).toEqual([]);
    expect(top(up, 'r-7', m, screen())).toBe(0);
  });

  it('stays, and names the cards that are cut off, also in part, when they do not fit', () => {
    const pos = cards(rows(-5, 6));
    const l = landing(pos, 'r0', laneToY(0), 380, screen());
    expect(l.y).toBe(380);
    expect(l.cut).toEqual(['r-5', 'r-4', 'r3', 'r4', 'r5', 'r6']);
    expect(top(pos, 'r3', l, screen())).toBeLessThan(760); // in part
  });

  it('keeps the card it holds on to fully in view when not all fit', () => {
    const pos = cards(rows(-9, 9));
    expect(top(pos, 'r0', landing(pos, 'r0', 0, -4000, screen()), screen())).toBe(0);
    expect(top(pos, 'r0', landing(pos, 'r0', 0, 4000, screen()), screen())).toBe(760 - CARD_H);
  });

  it('counts only the cards across the width shown, also those that are there in part', () => {
    const far = { ...rows(0, 2), low: [0, 30] as [number, number] };
    for (const [x, cut] of [[749, true], [751, false], [-749, true], [-751, false]] as const) {
      const pos = cards({ ...far, low: [x, 30] });
      expect(landing(pos, 'r0', laneToY(0), 380, screen()).cut.includes('low'), `${x}`).toBe(cut);
    }
  });

  it('leaves the room of a line at the top or bottom free, and never moves the cards away from it', () => {
    // 760 less 46 and 42 is 672: seven rows, and not one more
    for (const [align, pos, more, first] of [
      ['top', cards(rows(0, 6)), cards(rows(0, 7)), 'r0'],
      ['bottom', cards(rows(-7, -1)), cards(rows(-8, -1)), 'r-1'],
    ] as const) {
      const s = screen({ align });
      const y = align === 'top' ? 46 : 714;
      for (const viewY of [-900, 0, y, 900]) {
        const l = landing(pos, first, laneToY(0), viewY, s);
        expect(l, `${align} ${viewY}`).toMatchObject({ y, cut: [] });
        expect(landing(more, first, laneToY(0), viewY, s).cut.length).toBeGreaterThan(0);
      }
    }
    // one card far down: at the top the line stays at its place
    const s = screen({ align: 'top' });
    const low = cards({ a: [0, 3] });
    expect(landing(low, 'a', laneToY(5), 46, s).y).toBe(46);
  });

  it('takes the zoom of the view into account', () => {
    const pos = cards(rows(0, 9)); // 972 high
    expect(landing(pos, 'r0', laneToY(0), 380, screen()).cut).not.toEqual([]);
    expect(landing(pos, 'r0', laneToY(0), 380, screen({ scale: 0.7 })).cut).toEqual([]);
  });

  it('cuts nothing off exactly when the cards in the width are not higher than the window (300 random projects)', () => {
    const rnd = numbers(18);
    const seen = { fits: 0, cut: 0 };
    for (let n = 0; n < 300; n++) {
      const p = randomTimeline(rnd);
      const align = (['top', 'middle', 'bottom'] as const)[rnd(3)];
      p.view = { ...p.view, autoLayout: !!rnd(2), axisAlign: align };
      const s = screen({ align, w: 500 + rnd(1200), h: 300 + rnd(500), scale: 0.5 + rnd(16) / 10 });
      const mode = (['compact', 'true', 'room'] as const)[rnd(3)];
      const { pos } = shownLayout({ ...p, view: { ...p.view, scaleMode: mode } }, { pxPerDay: 10 ** (-3 + rnd(40) / 10) });
      if (!pos.size) continue;
      const ids = [...pos.keys()];
      const id = ids[rnd(ids.length)];
      const l = landing(pos, id, laneToY(rnd(4)), rnd(1000), s);
      const band = 46 + AXIS_HALF * s.scale;
      const [from, to] = [align === 'top' ? band : 0, s.h - (align === 'bottom' ? band : 0)];
      const inWidth = [...pos].filter(([, q]) => (q.x + CARD_W) * s.scale + l.x > 0.5 && q.x * s.scale + l.x < s.w - 0.5);
      const out = inWidth.filter(([k]) => top(pos, k, l, s) < from - 0.6 || top(pos, k, l, s) + CARD_H * s.scale > to + 0.6).map(([k]) => k);
      expect(l.cut).toEqual(out);
      const ys = inWidth.map(([, q]) => q.y);
      const high = (Math.max(...ys) - Math.min(...ys) + CARD_H) * s.scale;
      expect(l.cut.length === 0).toBe(high <= to - from + 0.5);
      if (align === 'top') expect(l.y).toBeLessThanOrEqual(46 + 1e-6);
      if (align === 'bottom') expect(l.y).toBeGreaterThanOrEqual(s.h - 46 - 1e-6);
      seen[l.cut.length ? 'cut' : 'fits']++;
    }
    expect(Math.min(seen.fits, seen.cut)).toBeGreaterThan(30);
  });
});

describe('the view that a level is shown in', () => {
  const at = (cut: Partial<Record<ScaleMode, number>>) => (mode: ScaleMode): Landing => ({ x: 0, y: 0, cut: Array(cut[mode] ?? 0).fill('c') });

  it('is the chosen one, unless Compact cuts off fewer cards', () => {
    for (const mode of ['true', 'room'] as const) {
      expect(viewAt(mode, at({ [mode]: 0 })).mode).toBe(mode);
      expect(viewAt(mode, at({ [mode]: 3 }))).toEqual({ mode: 'compact', landing: at({})('compact') });
      expect(viewAt(mode, at({ [mode]: 3, compact: 2 })).mode).toBe('compact');
      expect(viewAt(mode, at({ [mode]: 3, compact: 3 })).mode).toBe(mode);
      expect(viewAt(mode, at({ [mode]: 3, compact: 4 })).mode).toBe(mode);
    }
    expect(viewAt('compact', at({ compact: 3 })).mode).toBe('compact');
  });

  it('does not work out Compact when the chosen view fits', () => {
    const asked: ScaleMode[] = [];
    viewAt('true', (mode) => (asked.push(mode), at({})(mode)));
    expect(asked).toEqual(['true']);
  });
});

describe('from which level on a view fits', () => {
  it('is the widest one that fits with all closer ones', () => {
    const from = (fits: string) => fitsFrom(['Days', 'Months', 'Years', 'Centuries'], (l) => fits.includes(l[0]));
    expect(from('DMY')).toBe('Years');
    expect(from('D')).toBe('Days');
    expect(from('DY')).toBe('Days'); // Months does not fit
    expect(from('MY')).toBe(null);
    expect(fitsFrom(['a', 'b'], () => true)).toBe('b');
    expect(fitsFrom([], () => true)).toBe(null);
  });
});

describe('thirty scenes in a hundred years, in the true scale', () => {
  const rnd = numbers(5);
  const p: Project = timeline(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`e${i}`, 1000 + rnd(100)])));
  p.view = { ...p.view, autoLayout: true };
  const sys = systemOf(p);
  const levels = scalesOf(sys.engine(sys.pick(p.view.calendar))!, 1e-7, 300);
  const middle = [...shownLayout(p).pos].sort(([, a], [, b]) => a.x - b.x)[15][0];
  const land = (stop: ScaleStop, s: Screen) => (mode: ScaleMode) =>
    landing(shownLayout({ ...p, view: { ...p.view, scaleMode: mode, axisAlign: s.align } }, { pxPerDay: scaleAim(stop) }).pos, middle, laneToY(0), 380, s);

  it.each(['top', 'middle', 'bottom'] as const)('fits at Years, and Compact stands in at Decades, with the line at the %s', (align) => {
    const s = screen({ align });
    const mode = (name: string) => viewAt('true', land(levels.find((l) => l.name === name)!, s)).mode;
    expect([mode('Months'), mode('Years'), mode('Decades'), mode('Centuries')]).toEqual(['true', 'true', 'compact', 'compact']);
    const from = fitsFrom(levels, (l) => !land(l, s)('true').cut.length)!.name;
    expect(['Years', '2 years', '5 years']).toContain(from);
  });

  it('fits further out in a higher window', () => {
    const from = (h: number) => levels.indexOf(fitsFrom(levels, (l) => !land(l, screen({ h }))('true').cut.length)!);
    expect(from(ROW_H * 40)).toBe(levels.length - 1);
    expect(from(760)).toBeLessThan(levels.length - 1);
    expect(from(250)).toBeLessThan(from(760));
  });
});
