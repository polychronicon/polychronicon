// Where the window opens: as it was left, but whole on a screen that is there, and never larger than that screen.
// Kept free of Electron so it can be tested in Node; electron/main.ts gives it the screens.

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const USUAL = { width: 1440, height: 900 };
const LEAST = { width: 900, height: 600 };

const middle = ({ x, y, width, height }: Box, size: { width: number; height: number }): Box => ({
  x: Math.round(x + (width - size.width) / 2),
  y: Math.round(y + (height - size.height) / 2),
  ...size,
});
const limit = (v: number, least: number, most: number) => Math.max(least, Math.min(v, most));

/**
 * What to remember of a window that measures `now`. On a screen that enlarges, Windows makes a window a pixel or two larger
 * than it was given, so a window that nobody touched is remembered as given. Otherwise it would grow every time.
 */
export function toRemember(now: Box, opened: { given: Box; measured: Box }): Box {
  const untouched = (['x', 'y', 'width', 'height'] as const).every((k) => Math.abs(now[k] - opened.measured[k]) <= 1);
  return untouched ? opened.given : now;
}

/** how much of `a` lies on `b` */
const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

function readBox(saved: unknown): Box | null {
  const { x, y, width, height } = (saved ?? {}) as Box;
  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height } : null;
}

/**
 * `saved`: what was remembered, null the first time. `screens`: the part of each screen that windows can use, the main one
 * first. `least`: the smallest size that the window may be given, which has to fit too.
 */
export function openingPlace(saved: unknown, screens: Box[]): { box: Box; maximized: boolean; least: { width: number; height: number } } {
  const was = readBox(saved);
  const [main] = screens;
  const screen = was ? screens.reduce((best, s) => (shared(was, s) > shared(was, best) ? s : best), main) : main;
  const least = { width: Math.min(LEAST.width, screen.width), height: Math.min(LEAST.height, screen.height) };
  const size = { width: limit(was?.width ?? USUAL.width, least.width, screen.width), height: limit(was?.height ?? USUAL.height, least.height, screen.height) };
  // no part of it is on a screen: the one it was on is gone
  const box = was && shared(was, screen) ? { ...was, ...size } : middle(screen, size);
  return {
    box: { ...box, x: limit(box.x, screen.x, screen.x + screen.width - box.width), y: limit(box.y, screen.y, screen.y + screen.height - box.height) },
    maximized: !!was && (saved as { maximized?: unknown }).maximized === true,
    least,
  };
}
