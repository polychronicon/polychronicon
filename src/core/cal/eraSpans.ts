// Where eras show on the timeline: the stretches of the strip along the line of years, and of the tint behind the cards.

import type { CalendarEngine } from './engine';
import type { CalendarDef, Era } from './types';

/** Soft enough for the dark background. An era without a colour of its own gets one by its place in the list. */
export const ERA_COLORS = ['#d3a06c', '#7fa9d1', '#93b87b', '#bb98d1', '#6cb5ab', '#d18da0', '#c9bb6a', '#9aa2bd'];

export function eraColor(def: CalendarDef, era: Era): string {
  const own = era.color;
  if (own) return own.length === 4 ? `#${[...own.slice(1)].map((c) => c + c).join('')}` : own;
  return ERA_COLORS[Math.max(0, def.eras.findIndex((e) => e.id === era.id)) % ERA_COLORS.length];
}

/** For a new era: the first colour that no other era has. After eight they start again. */
export function freeEraColor(def: CalendarDef): string {
  const taken = new Set(def.eras.map((e) => eraColor(def, e).toLowerCase()));
  return ERA_COLORS.find((c) => !taken.has(c)) ?? ERA_COLORS[def.eras.length % ERA_COLORS.length];
}

export interface EraSpan {
  /** null: a stretch without an era, when that is a mistake */
  era: Era | null;
  /** first and last local day, not further than the calendar is in use */
  first: number;
  last: number;
  /** 0 is the lowest; eras that overlap have different rows */
  row: number;
}

const all = new WeakMap<CalendarEngine, EraSpan[]>();

function spansOf(eng: CalendarEngine): EraSpan[] {
  let out = all.get(eng);
  if (out) return out;
  out = [];
  const { from, until } = eng.useRange;
  /** the last day that is taken in each row */
  const rows: number[] = [];
  for (const r of eng.eraRanges) {
    const [first, last] = [Math.max(r.first, from), Math.min(r.last, until)];
    if (last < first) continue;
    const free = rows.findIndex((end) => end < first);
    const row = free < 0 ? rows.length : free;
    rows[row] = last;
    out.push({ era: r.era, first, last, row });
  }
  for (const g of eng.gaps()) out.push({ era: null, ...g, row: 0 });
  all.set(eng, out);
  return out;
}

/** The stretches of the strip that touch these local days. */
export function eraSpans(eng: CalendarEngine, from: number, to: number): EraSpan[] {
  return spansOf(eng).filter((s) => s.first <= to && s.last >= Math.floor(from));
}

/** The number of rows of the strip: 0 when it is off. It is that of the whole calendar, so that the height stays the same while scrolling. */
export function eraRows(eng: CalendarEngine): number {
  return eng.def.eraStrip === false ? 0 : spansOf(eng).reduce((n, s) => Math.max(n, s.row + 1), 0);
}

/** Height of a row, in screen px. */
export const ERA_ROW = 16;
/** From the line of years to the end of the strip: 22 for the numbers, 14 for the label of a shortened stretch, and the rows. In screen px. */
export const stripEnd = (rows: number) => 36 + ERA_ROW * rows;
/** The room that the line of years needs on both sides, in screen px. */
export function axisRoom(eng: CalendarEngine): number {
  const rows = eraRows(eng);
  return rows ? stripEnd(rows) : 40;
}

/** The stretches of the tint: where eras overlap, the one that started last. */
export function eraTints(eng: CalendarEngine, from: number, to: number): { era: Era; first: number; last: number }[] {
  const seen = eraSpans(eng, from, to).filter((s) => s.era);
  const starts = [...new Set(seen.flatMap((s) => [s.first, s.last + 1]))].sort((a, b) => a - b);
  const out: { era: Era; first: number; last: number }[] = [];
  starts.slice(0, -1).forEach((first, i) => {
    const last = starts[i + 1] - 1;
    if (last < Math.floor(from) || first > to) return;
    const era = eng.eraAt(Math.max(first, Math.floor(from)));
    const before = out.at(-1);
    if (era && before?.era === era && before.last === first - 1) before.last = last;
    else if (era) out.push({ era, first, last });
  });
  return out;
}
