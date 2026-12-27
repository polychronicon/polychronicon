// The marks in the window that asks which version of an entry to keep.

import { describe, expect, it } from 'vitest';
import { type Cell, compareTexts, inCommon } from './diff';
import { numbers } from './testTimeline';

/** the rows as text: [what is changed], | between the versions, - for nothing */
const show = (texts: string[]) =>
  compareTexts(texts).map((r) => r.cells.map((c) => (c ? c.lead + c.runs.map((x) => (x.changed ? `[${x.text}]` : x.text)).join('') + (c.changed && !c.runs.length ? '[]' : '') : '-')).join(' | '));
const plain = (c: Cell | null) => c?.runs.map((r) => r.text).join('') ?? '';

describe('two texts', () => {
  it('marks the words that are only in one of them', () => {
    expect(show(['The gate was shut.', 'The old gate was open.'])).toEqual(['The gate was [shut]. | The [old ]gate was [open].']);
    expect(show(['Same.\n\nSame too.', 'Same.\n\nSame too.'])).toEqual(['Same. | Same.', 'Same too. | Same too.']);
  });

  it('puts a paragraph beside its changed form, also after one that is only in one text', () => {
    expect(show(['One stays here.\n\nMira read it twice and put it back.', 'One stays here.\n\nAll of this came in between.\n\nMira read it once and put it back.'])).toEqual([
      'One stays here. | One stays here.',
      '- | [All of this came in between.]',
      'Mira read it [twice] and put it back. | Mira read it [once] and put it back.',
    ]);
  });

  it('puts texts that have nothing in common beside each other, marked as a whole', () => {
    expect(show(['Yes.', 'Nobody came\n\nto the gate'])).toEqual(['[Yes.] | [Nobody came]', '- | [to the gate]']);
    expect(show(['', 'Text'])).toEqual([' | [Text]'].map((x) => x.replace(/^ /, '[] ')));
  });

  it('one word in common does not make a paragraph the changed form of another one', () => {
    expect(show(['The king slept on.', 'The rain and wind went by.'])).toEqual(['[The king slept on.] | [The rain and wind went by.]']);
  });

  it('formats count, and so does the kind of paragraph', () => {
    expect(show(['a **bold** word here', 'a bold word here'])).toEqual(['a [bold] word here | a [bold] word here']);
    expect(show(['# The gate', 'The gate'])).toEqual(['[The gate] | [The gate]']);
    expect(show(['see [Mira](entry:a) now', 'see [Mira](entry:b) now'])).toEqual(['see [Mira] now | see [Mira] now']);
    expect(compareTexts(['# The gate', 'The gate'])[0].cells.map((c) => c!.kind)).toEqual(['heading1', 'paragraph']);
  });

  it('lists, quotes, scene breaks and empty lines', () => {
    expect(show(['- bread\n- salt', '- bread\n- candles\n- salt'])).toEqual(['•bread | •bread', '- | •[candles]', '•salt | •salt']);
    expect(show(['1. one\n2. two\n3. three', '1. one\n2. three'])).toEqual(['1.one | 1.one', '2.[two] | -', '3.three | 2.three']);
    expect(show(['a\n\n---\n\nb', 'a\n\nb'])).toEqual(['a | a', '[] | -', 'b | b']);
    expect(show(['a\n\n&nbsp;\n\nb', 'a\n\nb'])).toEqual(['a | a', '[] | -', 'b | b']);
  });

  it('only the numbers of a list differ: nothing to mark', () => {
    expect(compareTexts(['3. one\n4. two', '1. one\n2. two']).every((r) => r.same)).toBe(true);
  });
});

it('three texts: the first one is marked where any of the others differs', () => {
  expect(show(['The gate was shut.\n\nEnd.', 'The gate was open.\n\nEnd.', 'The door was shut.\n\nMore.\n\nEnd.'])).toEqual([
    'The [gate] was [shut]. | The gate was [open]. | The [door] was shut.',
    '- | - | [More.]',
    'End. | End. | End.',
  ]);
});

const next = numbers(7);
const pick = <T,>(list: T[]) => list[next(list.length)];
const chance = (share: number) => next(1000) < share * 1000;
const WORDS = 'the gate was shut when they came down from pass and nobody answered bell for a long time Mira letter ledger king'.split(' ');
const paragraph = (n: number) => Array.from({ length: n }, () => pick(WORDS)).join(' ');

it('300 random pairs: no word is lost, and what is not marked is the same on both sides', () => {
  for (let i = 0; i < 300; i++) {
    const a = Array.from({ length: 1 + next(8) }, () => paragraph(1 + next(12)));
    const b = a.flatMap((p) => (chance(0.2) ? [] : chance(0.3) ? [p.replace(pick(WORDS), pick(WORDS)), paragraph(4)] : [p]));
    const rows = compareTexts([a.join('\n\n'), b.join('\n\n')]);
    for (const [k, list] of [a, b].entries()) expect(rows.map((r) => plain(r.cells[k])).filter(Boolean)).toEqual(list);
    for (const { cells: [x, y], same } of rows) {
      const kept = (c: Cell | null) => (c?.runs ?? []).filter((r) => !r.changed).map((r) => r.text).join('');
      if (x && y) expect(kept(x)).toBe(kept(y));
      expect(same).toBe(!!x && !!y && plain(x) === plain(y));
    }
  }
});

it('inCommon finds the longest row, also through the way for long lists', () => {
  for (let i = 0; i < 200; i++) {
    const a = Array.from({ length: next(12) }, () => pick(['a', 'b', 'c', 'd']));
    const b = Array.from({ length: next(12) }, () => pick(['a', 'b', 'c', 'd']));
    const longest = (x: number, y: number): number => (x >= a.length || y >= b.length ? 0 : a[x] === b[y] ? 1 + longest(x + 1, y + 1) : Math.max(longest(x + 1, y), longest(x, y + 1)));
    const pairs = inCommon(a, b);
    expect(pairs.length).toBe(longest(0, 0));
    pairs.forEach(([x, y], k) => expect(a[x] === b[y] && (!k || (x > pairs[k - 1][0] && y > pairs[k - 1][1]))).toBe(true));
  }
  // 6,000 words, with one of them moved: only that one is not in common
  const long = Array.from({ length: 6000 }, (_, i) => `w${i}`);
  const moved = [...long.slice(0, 10), ...long.slice(11, 4000), 'w10', ...long.slice(4000)];
  expect(inCommon(long, moved).length).toBe(5999);
});

describe('two texts of 10,000 words do not take long', () => {
  const many = Array.from({ length: 160 }, () => paragraph(62));
  const changed = many.map((p) => p.replace(/\w+$/, 'elsewhere'));
  it.each([
    ['one word is different in every paragraph', many.join('\n\n'), changed.join('\n\n')],
    ['everything is different', many.join('\n\n'), Array.from({ length: 160 }, () => paragraph(62).replace(/\w+/g, (w) => w.split('').reverse().join(''))).join('\n\n')],
    ['all of it is one paragraph, and one word in fifty is different', many.join(' '), many.join(' ').split(' ').map((w, i) => (i % 50 ? w : 'x')).join(' ')],
    ['all of it is one paragraph, and the words are in another order', many.join(' '), many.join(' ').split(' ').reverse().join(' ')],
    ['every word is a line', many.join(' ').split(' ').join('\n\n'), many.join(' ').split(' ').reverse().join('\n\n')],
  ])('%s', (_name, a, b) => {
    const start = performance.now();
    const rows = compareTexts([a, b]);
    const ms = performance.now() - start;
    console.log(`${_name}: ${Math.round(ms)} ms, ${rows.length} rows`);
    expect(ms).toBeLessThan(3000); // far above what it takes, because other tests run at the same time
    expect(rows.some((r) => !r.same)).toBe(true);
  });
});
