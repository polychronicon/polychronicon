// Compares the text of two or more versions of an entry for the window that asks which one to keep: first paragraph by
// paragraph, so that they stand beside each other, then word by word. Every version is compared with the first one.

import type { Node as PMNode } from '@tiptap/pm/model';
import { markdownToDoc } from './markdown';

/** a stretch of text that looks the same and is marked the same */
export interface Run {
  text: string;
  /** names of the formats, such as bold */
  marks: string[];
  /** not in every version */
  changed: boolean;
}
export interface Cell {
  /** the kinds of block it stands in, such as "bulletList listItem paragraph" */
  kind: string;
  /** the sign before an item of a list */
  lead: string;
  runs: Run[];
  changed: boolean;
}
export interface Row {
  /** one for each version; null: this version has nothing here */
  cells: (Cell | null)[];
  same: boolean;
}

interface Piece {
  text: string;
  marks: string[];
  key: string;
}
interface Block {
  kind: string;
  lead: string;
  pieces: Piece[];
  key: string;
}

/** words, white space, and every other sign by itself */
const PIECES = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*|\s+|[^]/gu;

function piecesOf(block: PMNode): Piece[] {
  const out: Piece[] = [];
  block.forEach((n) => {
    const marks = n.marks.map((m) => m.type.name);
    const look = JSON.stringify(n.marks.map((m) => [m.type.name, m.attrs]));
    for (const text of n.isText ? n.text!.match(PIECES)! : ['\n']) out.push({ text, marks, key: `${text}\0${look}` });
  });
  return out;
}

function blocksOf(md: string): Block[] {
  const out: Block[] = [];
  const walk = (parent: PMNode, around: string[], lead: string) =>
    parent.forEach((n, _offset, i) => {
      const kind = [...around, n.type.name + (n.attrs.level ?? '')];
      const sign = parent.type.name === 'bulletList' ? '•' : parent.type.name === 'orderedList' ? `${(parent.attrs.start ?? 1) + i}.` : i ? '' : lead;
      if (!n.isTextblock && !n.isLeaf) return walk(n, kind, sign);
      const pieces = n.isTextblock ? piecesOf(n) : [];
      out.push({ kind: kind.join(' '), lead: sign, pieces, key: [kind.join(' '), ...pieces.map((x) => x.key)].join('\u0001') });
    });
  walk(markdownToDoc(md), [], '');
  return out;
}

// ---- what two lists have in common --------------------------------------------

/** up to this many comparisons, every pair is looked at; in longer lists, what stands once in both comes first */
const LIMIT = 1_000_000;

/** The longest row of pairs [place in a, place in b] with the same text, in the order of both lists. In long lists nearly the longest. */
export function inCommon(a: string[], b: string[]): [number, number][] {
  const out: [number, number][] = [];
  const go = (a0: number, a1: number, b0: number, b1: number) => {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) out.push([a0++, b0++]);
    let tail = 0;
    while (a0 < a1 - tail && b0 < b1 - tail && a[a1 - 1 - tail] === b[b1 - 1 - tail]) tail++;
    const [aEnd, bEnd] = [a1 - tail, b1 - tail];
    const [n, m] = [aEnd - a0, bEnd - b0];
    if (n && m && n * m <= LIMIT) {
      const w = m + 1;
      const best = new Uint16Array((n + 1) * w); // at most the root of LIMIT
      for (let i = n - 1; i >= 0; i--)
        for (let j = m - 1; j >= 0; j--)
          best[i * w + j] = a[a0 + i] === b[b0 + j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
      for (let i = 0, j = 0; i < n && j < m; ) {
        if (a[a0 + i] === b[b0 + j]) out.push([a0 + i++, b0 + j++]);
        else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++;
        else j++;
      }
    } else if (n && m) {
      let [i, j] = [a0, b0];
      for (const [x, y] of onceInBoth(a, b, a0, aEnd, b0, bEnd)) {
        go(i, x, j, y);
        out.push([x, y]);
        [i, j] = [x + 1, y + 1];
      }
      if (i > a0) go(i, aEnd, j, bEnd); // without any, nothing is taken for the same
    }
    for (let k = 0; k < tail; k++) out.push([aEnd + k, bEnd + k]);
  };
  go(0, a.length, 0, b.length);
  return out;
}

/** what stands exactly once in both parts, as far as it comes in the same order */
function onceInBoth(a: string[], b: string[], a0: number, a1: number, b0: number, b1: number): [number, number][] {
  const once = (list: string[], from: number, to: number) => {
    const at = new Map<string, number>();
    for (let i = from; i < to; i++) at.set(list[i], at.has(list[i]) ? -1 : i);
    return at;
  };
  const inB = once(b, b0, b1);
  const pairs = [...once(a, a0, a1)].flatMap(([x, i]): [number, number][] => (i >= 0 && (inB.get(x) ?? -1) >= 0 ? [[i, inB.get(x)!]] : []));
  // the longest row that also goes up in b
  const ends: number[] = [];
  const before = new Array<number>(pairs.length);
  pairs.forEach(([, y], k) => {
    let [lo, hi] = [0, ends.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[ends[mid]][1] < y) lo = mid + 1;
      else hi = mid;
    }
    before[k] = lo ? ends[lo - 1] : -1;
    ends[lo] = k;
  });
  const row: [number, number][] = [];
  for (let k = ends.at(-1) ?? -1; k >= 0; k = before[k]) row.unshift(pairs[k]);
  return row;
}

// ---- which paragraph belongs to which -------------------------------------------

/** from this share of words on, a paragraph counts as a changed form of another one */
const ALIKE = 0.4;

type Words = { n: number; count: Map<string, number> };
function wordsOf(b: Block): Words {
  const count = new Map<string, number>();
  let n = 0;
  for (const { text } of b.pieces)
    if (text.trim()) {
      count.set(text, (count.get(text) ?? 0) + 1);
      n++;
    }
  return { n, count };
}
/** the share of words that two paragraphs have in common, 0 to 1 */
function likeness(a: Words, b: Words): number {
  if (!a.n || !b.n || (2 * Math.min(a.n, b.n)) / (a.n + b.n) < ALIKE) return 0;
  const [few, many] = a.count.size <= b.count.size ? [a.count, b.count] : [b.count, a.count];
  let shared = 0;
  for (const [w, k] of few) shared += Math.min(k, many.get(w) ?? 0);
  return (2 * shared) / (a.n + b.n);
}

/** up to this many comparisons of one paragraph with another; in longer texts that are all different, each one is compared with the one in the same place */
const MOST = 100_000;

/** a paragraph of the first version, the one beside it, and whether the words of the two are compared */
type Pair = { a: number | null; b: number | null; alike: boolean };

function pairUp(a: Block[], b: Block[]): Pair[] {
  const out: Pair[] = [];
  /** paragraphs that are not in the other version as they are: those that are alike beside each other, the rest in order */
  const gap = (a0: number, a1: number, b0: number, b1: number) => {
    const [n, m] = [a1 - a0, b1 - b0];
    const beside = (i: number, iEnd: number, j: number, jEnd: number) => {
      for (; i < iEnd || j < jEnd; i++, j++) out.push({ a: i < iEnd ? a0 + i : null, b: j < jEnd ? b0 + j : null, alike: false });
    };
    if (!n || !m) return beside(0, n, 0, m);
    const [wa, wb] = [a.slice(a0, a1).map(wordsOf), b.slice(b0, b1).map(wordsOf)];
    if (n * m > MOST) {
      beside(0, n, 0, m);
      for (const x of out.slice(-Math.max(n, m))) x.alike = x.a !== null && x.b !== null && likeness(wa[x.a - a0], wb[x.b - b0]) >= ALIKE;
      return;
    }
    const w = m + 1;
    const like = new Float32Array((n + 1) * w);
    const best = new Float32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) {
        const l = likeness(wa[i], wb[j]);
        like[i * w + j] = l >= ALIKE ? l : 0;
        best[i * w + j] = Math.max(best[(i + 1) * w + j], best[i * w + j + 1], like[i * w + j] && like[i * w + j] + best[(i + 1) * w + j + 1]);
      }
    let [i, j, i0, j0] = [0, 0, 0, 0];
    while (i < n && j < m) {
      if (like[i * w + j] && best[i * w + j] === Math.fround(like[i * w + j] + best[(i + 1) * w + j + 1])) {
        beside(i0, i, j0, j);
        out.push({ a: a0 + i++, b: b0 + j++, alike: true });
        [i0, j0] = [i, j];
      } else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++;
      else j++;
    }
    beside(i0, n, j0, m);
  };
  let [i, j] = [0, 0];
  for (const [x, y] of inCommon(a.map((v) => v.key), b.map((v) => v.key))) {
    gap(i, x, j, y);
    out.push({ a: x, b: y, alike: true });
    [i, j] = [x + 1, y + 1];
  }
  gap(i, a.length, j, b.length);
  return out;
}

// ---- the rows of the window -----------------------------------------------------

/** which pieces of two paragraphs are not in the other one */
function wordsThatDiffer(a: Block, b: Block): [boolean[], boolean[]] {
  const marks: [boolean[], boolean[]] = [a.pieces.map(() => true), b.pieces.map(() => true)];
  if (a.kind !== b.kind) return marks; // a heading that became a paragraph
  for (const [i, j] of inCommon(a.pieces.map((x) => x.key), b.pieces.map((x) => x.key))) marks[0][i] = marks[1][j] = false;
  // a space between two changed words belongs to them
  [a, b].forEach((block, k) => block.pieces.forEach((x, i) => void (!x.text.trim() && marks[k][i - 1] && marks[k][i + 1] && (marks[k][i] = true))));
  return marks;
}

function toCell({ kind, lead, pieces }: Block, changed: boolean[] | null): Cell {
  const runs: Run[] = [];
  pieces.forEach((x, i) => {
    const mark = !!changed?.[i];
    const last = runs.at(-1);
    if (last && last.changed === mark && last.marks.join() === x.marks.join()) last.text += x.text;
    else runs.push({ text: x.text, marks: x.marks, changed: mark });
  });
  return { kind, lead, runs, changed: !!changed && (!pieces.length || changed.includes(true)) };
}

/** The texts beside each other, with what is not in all of them marked. */
export function compareTexts(texts: string[]): Row[] {
  const [first, ...others] = texts.map(blocksOf);
  /** the marks in the first text: what is missing in any of the others */
  const marks: (boolean[] | null)[] = first.map(() => null);
  const beside = others.map((blocks) => {
    const at: (Cell | null)[] = first.map(() => null);
    /** what stands only here, by the paragraph of the first text that comes after it */
    const extra: Cell[][] = [...first, null].map(() => []);
    const all = (b: Block) => b.pieces.map(() => true);
    let next = 0;
    for (const { a, b, alike } of pairUp(first, blocks)) {
      if (a === null) extra[next].push(toCell(blocks[b!], all(blocks[b!])));
      else {
        next = a + 1;
        const same = b !== null && first[a].key === blocks[b].key;
        const [mine, theirs] = same ? [null, null] : b !== null && alike ? wordsThatDiffer(first[a], blocks[b]) : [all(first[a]), b === null ? null : all(blocks[b])];
        if (b !== null) at[a] = toCell(blocks[b], theirs);
        if (mine) marks[a] = mine.map((x, i) => x || !!marks[a]?.[i]);
      }
    }
    return { at, extra };
  });
  const rows: Row[] = [];
  const add = (cells: (Cell | null)[]) => rows.push({ cells, same: cells.every((c) => c && !c.changed) });
  for (let i = 0; i <= first.length; i++) {
    const most = Math.max(...beside.map((x) => x.extra[i].length));
    for (let k = 0; k < most; k++) add([null, ...beside.map((x) => x.extra[i][k] ?? null)]);
    if (i < first.length) add([toCell(first[i], marks[i]), ...beside.map((x) => x.at[i])]);
  }
  return rows;
}
