// Moon cycles, regular or erratic. Erratic moons wander around their average
// schedule by a deterministic, seeded amount, so the same world always sees the
// same sky.

import type { Moon } from './types';

function hash(seed: number, n: number): number {
  let h = (Math.imul(n | 0, 0x9e3779b1) ^ Math.imul((seed | 0) + 0x632be5ab, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

const jitterOf = (m: Moon) => Math.min(0.9, Math.max(0, m.erratic ?? 0));

/** Time (in local days, fractional) of the n-th new moon after the epoch. */
export function newMoonTime(m: Moon, n: number): number {
  const base = m.offset + n * m.cycle;
  const j = jitterOf(m);
  return j ? base + j * m.cycle * (hash(m.seed ?? 1, n) - 0.5) : base;
}

/** Index of the new moon at or before time t. */
export function lunationAt(m: Moon, t: number): number {
  if (!(m.cycle > 0)) return 0;
  let n = Math.floor((t - m.offset) / m.cycle);
  while (newMoonTime(m, n) > t) n--;
  while (newMoonTime(m, n + 1) <= t) n++;
  return n;
}

/** Phase in [0,1): 0 = new, 0.5 = full, measured at the start of the day. */
export function moonPhase(m: Moon, day: number): number {
  if (!(m.cycle > 0)) return 0;
  const n = lunationAt(m, day);
  const a = newMoonTime(m, n);
  const b = newMoonTime(m, n + 1);
  return (day - a) / (b - a);
}

export const PHASE_NAMES = ['new', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full', 'waning gibbous', 'last quarter', 'waning crescent'];

/** The phase that best describes a whole day (the one closest to midday). */
export function phaseName(m: Moon, day: number): string {
  return PHASE_NAMES[Math.round(moonPhase(m, day + 0.5) * 8) % 8];
}

/** First day on or after `day` that holds the given new or full moon. */
export function nextPhaseDay(m: Moon, day: number, phase: 'new' | 'full'): number {
  if (!(m.cycle > 0)) return day;
  let n = lunationAt(m, day) - 1;
  for (let i = 0; i < 4; i++, n++) {
    const a = newMoonTime(m, n);
    const t = phase === 'new' ? a : a + (newMoonTime(m, n + 1) - a) / 2;
    if (Math.floor(t) >= day) return Math.floor(t);
  }
  return day;
}

/** 'new' or 'full' on the one day the new or full moon falls on, otherwise null. */
export function moonEventOn(m: Moon, day: number): 'new' | 'full' | null {
  if (!(m.cycle > 0)) return null;
  const n = lunationAt(m, day + 1);
  for (const k of [n - 1, n]) {
    const a = newMoonTime(m, k);
    if (Math.floor(a) === day) return 'new';
    if (Math.floor(a + (newMoonTime(m, k + 1) - a) / 2) === day) return 'full';
  }
  return null;
}
