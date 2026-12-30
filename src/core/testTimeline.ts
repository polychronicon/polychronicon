// Timelines for the unit tests: small ones written out, and random ones that a seed makes again.

import { newEntry, newProject, type Project } from './model';
import { orderReason } from './mistakes';
import { connect, setLinkNote } from './ops';

/** Entries by id with their year (null = undated), and connections such as 'a>b'. Ids that start with "lore" are lore. */
export function timeline(years: Record<string, number | null>, links: string[] = []): Project {
  let p = newProject('T');
  for (const [id, year] of Object.entries(years))
    p.entries[id] = { ...newEntry(id, id.startsWith('lore') ? 'lore' : 'scene'), id, created: '2026-01-01T00:00:00.000Z', tags: year === null ? [] : [{ type: 'year', value: String(year) }] };
  for (const l of links) {
    const [a, b] = l.split('>');
    const r = connect(p, a, b);
    if (!r.ok) throw new Error(`${l}: ${r.reason}`);
    p = r.project;
  }
  return p;
}

/**
 * Whole numbers from 0 up to, not including, n (mulberry32). Math.imul keeps the products exact. With an ordinary product,
 * which JavaScript rounds, every seed soon ends in the same short loop.
 */
export function numbers(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
  };
}

/** Up to 12 entries: scenes and lore, dated and undated, some hidden, with connections that may carry a note. Some run against the
 *  dates, but not `inOrder`: up to version 1.0.1 there were none. */
export function randomTimeline(rnd: (n: number) => number, inOrder = false): Project {
  const n = 3 + rnd(10);
  const years: Record<string, number | null> = {};
  for (let i = 0; i < n; i++) years[(rnd(6) ? 'e' : 'lore') + i] = rnd(2) ? 1 + rnd(20) : null;
  let p = timeline(years);
  const ids = Object.keys(years);
  for (const id of ids) if (!rnd(5)) p.entries[id].hidden = true;
  for (let i = 0; i < n * 1.4; i++) {
    const [a, b] = [ids[rnd(n)], ids[rnd(n)]];
    const r = connect(p, a, b);
    if (!r.ok || (inOrder && orderReason(p, a, b))) continue;
    const noted = rnd(2) ? setLinkNote(r.project, r.id!, `note ${i}`) : r;
    p = noted.ok ? noted.project : p;
  }
  return p;
}
