import { describe, expect, it } from 'vitest';
import { numbers } from './testTimeline';
import { type Box, openingPlace, toRemember } from './windowPlace';

const main: Box = { x: 0, y: 0, width: 2752, height: 1122 };
const left: Box = { x: -1920, y: 0, width: 1920, height: 1050 };
const above: Box = { x: 612, y: -1080, width: 1920, height: 1050 };
const within = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

describe('where the window opens', () => {
  it('as it was left, on the screen it was on', () => {
    for (const box of [{ x: 100, y: 80, width: 1200, height: 800 }, { x: -1900, y: 10, width: 1000, height: 700 }, { x: 700, y: -1000, width: 1800, height: 900 }]) {
      expect(openingPlace({ ...box, maximized: false }, [main, left, above])).toEqual({ box, maximized: false, least: { width: 900, height: 600 } });
      expect(openingPlace({ ...box, maximized: true }, [main, left, above])).toMatchObject({ box, maximized: true });
    }
  });

  it('the first time: 1440 by 900 in the middle of the main screen, or smaller on a small one', () => {
    for (const nothing of [null, undefined, 'x', 7, [], {}, { x: 1, y: 2, width: 'a', height: 5 }, { x: 0, y: 0, width: NaN, height: 700 }, { x: 0, y: 0, width: 0, height: 0 }]) {
      expect(openingPlace(nothing, [main, left]), JSON.stringify(nothing)).toMatchObject({ box: { x: 656, y: 111, width: 1440, height: 900 }, maximized: false });
    }
    expect(openingPlace(null, [{ x: 0, y: 0, width: 1366, height: 728 }]).box).toEqual({ x: 0, y: 0, width: 1366, height: 728 });
  });

  it('on the main screen, in the middle and with its own size, when its screen is gone', () => {
    expect(openingPlace({ x: -1900, y: 10, width: 1000, height: 700, maximized: true }, [main, above])).toMatchObject({ box: { x: 876, y: 211, width: 1000, height: 700 }, maximized: true });
  });

  it('whole on its screen when it was half outside, on the one that showed most of it', () => {
    expect(openingPlace({ x: 2000, y: 800, width: 1200, height: 800 }, [main, left]).box).toEqual({ x: 1552, y: 322, width: 1200, height: 800 });
    expect(openingPlace({ x: -900, y: 100, width: 1000, height: 700 }, [main, left]).box).toEqual({ x: -1000, y: 100, width: 1000, height: 700 });
  });

  it('smaller when its screen got smaller, and the least size then fits too', () => {
    const small = { x: 0, y: 0, width: 800, height: 500 };
    expect(openingPlace({ x: 100, y: 80, width: 2600, height: 1100 }, [{ ...main, width: 1920, height: 1040 }]).box).toEqual({ x: 0, y: 0, width: 1920, height: 1040 });
    expect(openingPlace({ x: 100, y: 80, width: 1200, height: 800 }, [small])).toMatchObject({ box: small, least: { width: 800, height: 500 } });
  });

  it('does not creep: a window that nobody touched is remembered as it was given, although it measures a little more', () => {
    const given = { x: 200, y: 100, width: 1301, height: 823 };
    const measured = { x: 200, y: 100, width: 1302, height: 824 };
    expect(toRemember(measured, { given, measured })).toEqual(given);
    expect(toRemember({ ...measured, height: 825 }, { given, measured })).toEqual(given);
    for (const change of [{ x: 260 }, { y: 90 }, { width: 1200 }, { height: 700 }]) expect(toRemember({ ...measured, ...change }, { given, measured })).toEqual({ ...measured, ...change });
  });

  it('never outside a screen or larger than one, whatever was saved', () => {
    const rnd = numbers(12);
    const any = () => rnd(9000) - 4500;
    for (let i = 0; i < 3000; i++) {
      const screens = [main, left, above].slice(0, 1 + rnd(3)).map((s) => (rnd(2) ? s : { ...s, width: 700 + rnd(2000), height: 400 + rnd(1000) }));
      const saved = { x: any(), y: any(), width: any(), height: any() };
      const { box, least } = openingPlace(saved, screens);
      const its = screens.find((s) => within(box, s));
      expect(its, JSON.stringify([saved, screens, box])).toBeTruthy();
      expect(box.width >= least.width && box.height >= least.height).toBe(true);
    }
  });
});
