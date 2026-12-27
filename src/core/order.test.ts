import { describe, expect, it } from 'vitest';
import { reachable } from './graph';
import type { Project } from './model';
import { dayOfFn, graphOf } from './ops';
import { type Answer, type Branch, type Choices, follow, nextBranch, settle, timelineOrder } from './order';
import { numbers, randomTimeline, timeline } from './testTimeline';

const all = (p: Project) => Object.keys(p.entries);
const list = (p: Project, choices?: Choices) => timelineOrder(p, all(p), choices).join(' ');
const without = (ids: string[], path: Branch['paths'][number]) => ids.filter((id) => !path.scenes.includes(id));

describe('timeline order', () => {
  it('puts unconnected scenes in order of date', () => {
    expect(list(timeline({ late: 900, early: 100, mid: 450 }))).toBe('early mid late');
  });

  it('counts an undated scene with the nearest date before it, or else after it, and puts one without either last', () => {
    expect(list(timeline({ loose: null, D: 500, U: null, E: 100 }, ['U>D']))).toBe('E U D loose');
    // after a (100) and before d (900): counts as 100, so it comes before x (500)
    expect(list(timeline({ d: 900, u: null, a: 100, x: 500 }, ['a>u', 'u>d']))).toBe('a u x d');
  });

  const twoPaths = ['S>A1', 'S>B1', 'A1>A2', 'B1>B2', 'A2>J', 'B2>J'];
  const undated = { S: null, A1: null, B1: null, A2: null, B2: null, J: null };

  it('finishes the path that the writer puts first', () => {
    expect(list(timeline(undated, twoPaths), { S: ['B1', 'A1'] })).toBe('S B1 B2 A1 A2 J');
    // also against the dates
    const dated = timeline({ S: 100, A1: 200, A2: 400, B1: 150, B2: 300 }, ['S>A1', 'S>B1', 'A1>A2', 'B1>B2']);
    expect(list(dated, { S: ['A1', 'B1'] })).toBe('S A1 A2 B1 B2');
  });

  it('lets dates decide between paths in a list, and finishes a path where they do not', () => {
    expect(list(timeline(undated, twoPaths))).toBe('S A1 A2 B1 B2 J');
    expect(list(timeline({ S: 100, A1: 200, A2: 400, B1: 150, B2: 300 }, ['S>A1', 'S>B1', 'A1>A2', 'B1>B2']))).toBe('S B1 A1 B2 A2');
    const equal = timeline({ S: 100, A1: 200, B1: 200, A2: 200, B2: 200 }, ['S>A1', 'S>B1', 'A1>A2', 'B1>B2']);
    expect(list(equal)).toBe('S A1 A2 B1 B2');
  });

  it('keeps unconnected scenes with the same date in the order they were given', () => {
    const p = timeline({ a: 5, b: 5, c: 5 });
    p.entries.a.created = '2020-01-01T00:00:00.000Z'; // when they were made says nothing about scenes with a date
    expect(timelineOrder(p, ['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
  });

  it('puts scenes without a date or connection in the order in which they were made', () => {
    const p = timeline({ apple: null, dated: 900, pear: null, plum: null, first: null, then: null }, ['first>then']);
    const made: Record<string, string> = { apple: '2026-03-01T10:00:00.000Z', pear: '2026-01-01T10:00:00.000Z', plum: '2026-02-01T10:00:00.000Z', first: '2026-02-10T10:00:00.000Z', then: '2025-01-01T10:00:00.000Z' };
    for (const [id, created] of Object.entries(made)) p.entries[id].created = created;
    expect(list(p)).toBe('dated pear plum first then apple');
    expect(list(p, {})).toBe('dated pear plum first then apple');
    // a scene with a time that can't be read comes after those, in the order of the files
    p.entries.pear.created = '';
    p.entries.dated.tags = [];
    p.entries.dated.created = 'some day';
    expect(list(p)).toBe('plum first then apple dated pear');
  });

  it('follows connections through entries that are not asked for', () => {
    const p = timeline({ C: null, A: null, lore1: null, lore2: null }, ['A>lore1', 'lore1>lore2', 'lore2>C']);
    expect(timelineOrder(p, ['C', 'A'])).toEqual(['A', 'C']);
    expect(timelineOrder(p, ['C', 'A'], {})).toEqual(['A', 'C']);
  });

  it('places groups by date, each in the order the writer chose', () => {
    const p = timeline({ x: 250, S: 100, A: 300, B: 200, first: 50, last: null }, ['S>A', 'S>B']);
    expect(list(p, { S: ['A', 'B'] })).toBe('first S x A B last');
  });

  it('keeps every entry when connections run in a circle, as only a damaged file can have', () => {
    const p = timeline({ a: null, b: null, c: null, d: null }, ['a>b', 'b>c']);
    p.links.push({ id: 'back', source: 'c', target: 'a', note: '' }, { id: 'self', source: 'd', target: 'd', note: '' });
    expect(timelineOrder(p, all(p)).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(timelineOrder(p, all(p), {}).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(nextBranch(p, all(p), {})).toBeNull();
  });
});

describe('branches', () => {
  it('asks about three paths of which two meet again, and leaves one out', () => {
    const p = timeline(
      { S: 1, m1: null, m2: null, a1: null, a2: null, b1: null, b2: null, c1: null, c2: null, j1: null, j2: null },
      ['S>m1', 'm1>m2', 'm2>a1', 'm2>b1', 'm2>c1', 'a1>a2', 'b1>b2', 'c1>c2', 'a2>j1', 'b2>j1', 'j1>j2'],
    );
    const ids = follow(p, 'S');
    const b = nextBranch(p, ids, {})!;
    expect(b).toEqual({
      key: 'm2',
      after: 'm2',
      paths: [
        { first: 'a1', scenes: ['a1', 'a2'] },
        { first: 'b1', scenes: ['b1', 'b2'] },
        { first: 'c1', scenes: ['c1', 'c2'] },
      ],
    });
    const chosen = without(ids, b.paths[2]);
    const choices = { [b.key]: ['b1', 'a1'] };
    expect(nextBranch(p, chosen, choices)).toBeNull();
    expect(timelineOrder(p, chosen, choices).join(' ')).toBe('S m1 m2 b1 b2 a1 a2 j1 j2');
  });

  it('asks about a branch inside a path when the writer gets there', () => {
    const p = timeline({ S: null, a: null, b: null, a1: null, a2: null }, ['S>a', 'S>b', 'a>a1', 'a>a2']);
    const outer = nextBranch(p, all(p), {})!;
    expect(outer.paths.map((x) => x.scenes)).toEqual([['a', 'a1', 'a2'], ['b']]);
    const inner = nextBranch(p, all(p), { S: ['b', 'a'] })!;
    expect([inner.after, inner.paths.map((x) => x.first)]).toEqual(['a', ['a1', 'a2']]);
    expect(list(p, { S: ['b', 'a'], a: ['a2', 'a1'] })).toBe('S b a a2 a1');
    // the inner branch is gone when its path is left out
    expect(nextBranch(p, without(all(p), outer.paths[0]), {})).toBeNull();
  });

  it('asks about lines that start separately and meet later, and not again when one is left out', () => {
    const p = timeline({ r1: null, r2: null, r3: null, j: null, end: null }, ['r1>j', 'r2>j', 'r3>j', 'j>end']);
    const b = nextBranch(p, all(p), {})!;
    expect(b.after).toBeNull();
    expect(b.paths).toEqual(['r1', 'r2', 'r3'].map((first) => ({ first, scenes: [first] })));
    for (const left of ['r1', 'r2', 'r3']) {
      const ids = all(p).filter((id) => id !== left);
      const choices = { [b.key]: ['r3', 'r2', 'r1'].filter((id) => id !== left) };
      expect(nextBranch(p, ids, choices)).toBeNull();
      expect(timelineOrder(p, ids, choices)).toEqual([...choices[b.key], 'j', 'end']);
    }
  });

  it('does not take a detour for a branch', () => {
    const p = timeline({ C: null, S: null, A: null }, ['S>C', 'S>A', 'A>C']);
    expect(nextBranch(p, all(p), {})).toBeNull();
    expect(list(p, {})).toBe('S A C');
  });

  it('lets a path wait for a scene it follows on another path', () => {
    const p = timeline({ S: null, a: null, b1: null, b2: null }, ['S>a', 'S>b1', 'b1>b2']);
    p.links.push({ id: 'x', source: 'b1', target: 'a', note: '' });
    // S leads to a only through b1 now, so the one question left is about b1
    expect(nextBranch(p, all(p), {})!.after).toBe('b1');
    const q = timeline({ r: null, S: null, a: null, b: null }, ['S>a', 'S>b', 'r>a']);
    expect(list(q, { 'start:': ['S', 'r'], S: ['a', 'b'] })).toBe('S b r a');
  });

  it('counts a path until it meets another line, so a scene that also follows that line stays when the path is left out', () => {
    const p = timeline({ S: null, a: null, c: null, k: null, r: null }, ['S>a', 'S>c', 'c>k', 'r>k']);
    const lines = nextBranch(p, all(p), {})!;
    expect(lines.paths.map((x) => x.scenes)).toEqual([['S', 'a', 'c'], ['r']]);
    const inner = nextBranch(p, all(p), { [lines.key]: ['S', 'r'] })!;
    expect(inner.paths).toEqual([{ first: 'a', scenes: ['a'] }, { first: 'c', scenes: ['c'] }]);
  });

  it('still gives a complete order while a branch has no answer', () => {
    const p = timeline({ S: null, a: null, b: null, j: null }, ['S>a', 'S>b', 'a>j', 'b>j']);
    expect(list(p, {})).toBe('S a b j');
  });
});

describe('settling the branches', () => {
  /** the questions as a line each: the place of each path (- = left out), its first scene and its number of scenes; then the scenes as they go in */
  const asked = (p: Project, answers: Record<string, Answer>, ids = all(p)) => {
    const s = settle(p, ids, answers);
    const lines = s.questions.map(({ after, paths }) => {
      const kept = paths.filter((x) => !x.leftOut);
      return `${after}: ${paths.map((x) => `${kept.indexOf(x) + 1 || '-'}${x.first}/${x.scenes.length}`).join(' ')}`;
    });
    return [...lines, timelineOrder(p, s.ids, s.choices).join(' ')];
  };
  const answer = (order: string, leftOut = ''): Answer => ({ order: order.split(' ').filter(Boolean), leftOut: leftOut.split(' ').filter(Boolean) });

  it('starts with the paths in the order of the list, and takes the order of the writer', () => {
    const p = timeline(
      { S: null, m: null, a1: null, a2: null, b1: null, b2: null, c1: null, j: null },
      ['S>m', 'm>a1', 'm>b1', 'm>c1', 'a1>a2', 'b1>b2', 'a2>j', 'b2>j'],
    );
    expect(asked(p, {})).toEqual(['m: 1a1/2 2b1/2 3c1/1', 'S m a1 a2 b1 b2 j c1']);
    // the order in which the scenes are given is that of the list
    expect(asked(p, {}, ['S', 'm', 'c1', 'b1', 'b2', 'a1', 'a2', 'j'])).toEqual(['m: 1c1/1 2b1/2 3a1/2', 'S m c1 b1 b2 a1 a2 j']);
    expect(asked(p, { m: answer('c1 b1 a1') })).toEqual(['m: 1c1/1 2b1/2 3a1/2', 'S m c1 b1 b2 a1 a2 j']);
    // a path that the writer's order does not name comes after the others
    expect(asked(p, { m: answer('b1') })).toEqual(['m: 1b1/2 2a1/2 3c1/1', 'S m b1 b2 a1 a2 j c1']);
    // a path that is left out keeps its place in the question
    expect(asked(p, { m: answer('b1 c1 a1', 'c1') })).toEqual(['m: 1b1/2 -c1/1 2a1/2', 'S m b1 b2 a1 a2 j']);
    expect(asked(p, { m: answer('', 'a1 c1') })).toEqual(['m: -a1/2 1b1/2 -c1/1', 'S m b1 b2 j']);
    // answers about paths that are not there do nothing
    expect(asked(p, { m: answer('b1 x a1', 'c1 y'), z: answer('a1') })).toEqual(['m: 1b1/2 2a1/2 -c1/1', 'S m b1 b2 a1 a2 j']);
  });

  it('starts with the path that has the first date', () => {
    const p = timeline({ S: 100, a: 300, b: 200, c: null }, ['S>a', 'S>b', 'S>c']);
    // c has no date, so it counts with that of S
    expect(asked(p, {}, timelineOrder(p, all(p)))).toEqual(['S: 1c/1 2b/1 3a/1', 'S c b a']);
  });

  it('leaves out the scenes up to where the paths meet, also when all paths are left out', () => {
    // the example in docs/handover/2026-12-26-decisions.md
    const p = timeline({ A: null, B1: null, B2: null, C1: null, D: null, E: null }, ['A>B1', 'A>C1', 'B1>B2', 'B2>D', 'C1>D', 'D>E']);
    expect(asked(p, {})).toEqual(['A: 1B1/2 2C1/1', 'A B1 B2 C1 D E']);
    expect(asked(p, { A: answer('', 'B1') })).toEqual(['A: -B1/2 1C1/1', 'A C1 D E']);
    expect(asked(p, { A: answer('', 'C1') })).toEqual(['A: 1B1/2 -C1/1', 'A B1 B2 D E']);
    for (const both of ['B1 C1', 'C1 B1']) expect(asked(p, { A: answer('', both) })).toEqual(['A: -B1/2 -C1/1', 'A D E']);
  });

  it('puts the scene where paths meet beside a path that goes on by itself', () => {
    const p = timeline(
      { S: null, a1: null, a2: null, b1: null, c1: null, c2: null, j: null, k: null },
      ['S>a1', 'S>b1', 'S>c1', 'a1>a2', 'c1>c2', 'a2>j', 'b1>j', 'j>k'],
    );
    expect(asked(p, { S: answer('', 'a1 b1') })).toEqual(['S: -a1/2 -b1/1 1c1/2 2j/2', 'S c1 c2 j k']);
    expect(asked(p, { S: answer('j c1', 'a1 b1') })).toEqual(['S: 1j/2 2c1/2 -a1/2 -b1/1', 'S j k c1 c2']);
    // it can be left out there like any path; once a path that leads to it is back, it is none, and stays
    expect(asked(p, { S: answer('', 'a1 b1 j') })).toEqual(['S: -a1/2 -b1/1 1c1/2 -j/2', 'S c1 c2']);
    expect(asked(p, { S: answer('', 'a1 j') })).toEqual(['S: -a1/2 1b1/1 2c1/2', 'S b1 j k c1 c2']);
    expect(asked(p, { S: answer('', 'c1') })).toEqual(['S: 1a1/2 2b1/1 -c1/2', 'S a1 a2 b1 j k']);
    expect(asked(p, { S: answer('', 'a1 b1 c1') })).toEqual(['S: -a1/2 -b1/1 -c1/2', 'S j k']);
  });

  it('knows paths that meet twice, or at two scenes', () => {
    const twice = timeline(
      { S: null, a1: null, b1: null, M: null, a2: null, b2: null, N: null, e: null },
      ['S>a1', 'S>b1', 'a1>M', 'b1>M', 'M>a2', 'M>b2', 'a2>N', 'b2>N', 'N>e'],
    );
    expect(asked(twice, {})).toEqual(['S: 1a1/1 2b1/1', 'M: 1a2/1 2b2/1', 'S a1 b1 M a2 b2 N e']);
    expect(asked(twice, { S: answer('', 'a1 b1') })).toEqual(['S: -a1/1 -b1/1', 'M: 1a2/1 2b2/1', 'S M a2 b2 N e']);
    expect(asked(twice, { M: answer('', 'a2 b2') })).toEqual(['S: 1a1/1 2b1/1', 'M: -a2/1 -b2/1', 'S a1 b1 M N e']);
    expect(asked(twice, { S: answer('', 'a1 b1'), M: answer('', 'a2 b2') }).at(-1)).toBe('S M N e');
    const across = timeline({ S: null, a: null, b: null, X: null, Y: null, Z: null }, ['S>a', 'S>b', 'a>X', 'a>Y', 'b>X', 'b>Y', 'X>Z', 'Y>Z']);
    expect(asked(across, { S: answer('', 'a b') })).toEqual(['S: -a/1 -b/1 1X/1 2Y/1', 'S X Y Z']);
    expect(asked(across, { S: answer('', 'a b X Y') })).toEqual(['S: -a/1 -b/1 -X/1 -Y/1', 'S Z']);
  });

  it('keeps the scene where paths meet, also when one is left out at another branch', () => {
    // a and b1 meet in j; a is left out after S, and b1 after b
    const p = timeline({ S: null, a: null, b: null, b1: null, b2: null, j: null }, ['S>a', 'S>b', 'b>b1', 'b>b2', 'a>j', 'b1>j']);
    expect(asked(p, { S: answer('', 'a'), b: answer('', 'b1') })).toEqual(['S: -a/1 1b/2', 'b: -b1/1 1b2/1 2j/1', 'S b b2 j']);
  });

  it('keeps a scene that the scene before the branch also leads to directly', () => {
    const p = timeline({ S: null, a: null, b: null, k: null }, ['S>a', 'S>b', 'S>k', 'a>k']);
    expect(asked(p, {})).toEqual(['S: 1a/1 2b/1', 'S a k b']);
    expect(asked(p, { S: answer('', 'a') })).toEqual(['S: -a/1 1b/1 2k/1', 'S b k']);
  });

  it('asks about a branch inside a path too, and not when the path is left out', () => {
    const p = timeline({ S: null, a: null, b: null, a1: null, a2: null }, ['S>a', 'S>b', 'a>a1', 'a>a2']);
    expect(asked(p, { a: answer('a2 a1') })).toEqual(['S: 1a/3 2b/1', 'a: 1a2/1 2a1/1', 'S a a2 a1 b']);
    expect(asked(p, { S: answer('b a') })).toEqual(['S: 1b/1 2a/3', 'a: 1a1/1 2a2/1', 'S b a a1 a2']);
    // what is left out inside a path no longer counts for it
    expect(asked(p, { a: answer('', 'a1') })).toEqual(['S: 1a/2 2b/1', 'a: -a1/1 1a2/1', 'S a a2 b']);
    expect(asked(p, { S: answer('', 'a'), a: answer('a2 a1') })).toEqual(['S: -a/3 1b/1', 'S b']);
  });

  it('settles lines that start separately, also when the first of them is left out, or all', () => {
    const p = timeline({ r1: null, r2: null, r3: null, j: null }, ['r1>j', 'r2>j', 'r3>j']);
    expect(asked(p, {})).toEqual(['null: 1r1/1 2r2/1 3r3/1', 'r1 r2 r3 j']);
    expect(asked(p, { 'start:r1': answer('', 'r1') })).toEqual(['null: -r1/1 1r2/1 2r3/1', 'r2 r3 j']);
    expect(asked(p, { 'start:r1': answer('r3 r2', 'r1') })).toEqual(['null: 1r3/1 2r2/1 -r1/1', 'r3 r2 j']);
    expect(asked(p, { 'start:r1': answer('', 'r1 r2 r3') })).toEqual(['null: -r1/1 -r2/1 -r3/1', 'j']);
  });

  it('keeps the answer about separate lines when another line is ticked before them', () => {
    const p = timeline({ r0: null, r1: null, r2: null, r3: null, j: null }, ['r0>j', 'r1>j', 'r2>j', 'r3>j']);
    const { questions } = settle(p, ['r1', 'r2', 'r3', 'j'], {});
    const answers = { [questions[0].key]: answer('r3 r2 r1', 'r2') };
    expect(asked(p, answers, ['r1', 'r2', 'r3', 'j'])).toEqual(['null: 1r3/1 -r2/1 2r1/1', 'r3 r1 j']);
    expect(asked(p, answers)).toEqual(['null: 1r3/1 -r2/1 2r1/1 3r0/1', 'r3 r1 r0 j']);
    // the last answer about them counts, also once r0 is no longer ticked
    expect(asked(p, { ...answers, 'start:r0': answer('r2 r3 r0 r1') }, ['r1', 'r2', 'r3', 'j'])).toEqual(['null: 1r2/1 2r3/1 3r1/1', 'r2 r3 r1 j']);
  });

  it('asks where a scene goes that is left behind a path', () => {
    const p = timeline({ S: null, a: null, c: null, k: null, r: null }, ['S>a', 'S>c', 'c>k', 'r>k']);
    const first = { 'start:S': answer('r S') };
    expect(asked(p, { ...first, S: answer('', 'c') })).toEqual(['null: 1r/1 2S/2', 'S: 1a/1 -c/1 2k/1', 'r S a k']);
    expect(asked(p, { ...first, S: answer('k a', 'c') })).toEqual(['null: 1r/1 2S/2', 'S: 1k/1 2a/1 -c/1', 'r S k a']);
  });

  it('takes in a scene that a path, left out at a later branch, leaves behind at an earlier one', () => {
    // p follows both u and t; k follows p, and the line r too
    const p = timeline({ u: null, x: null, p: null, t: null, q: null, k: null, r: null }, ['u>x', 'u>p', 't>p', 't>q', 'p>k', 'r>k']);
    const answers = { 'start:u': answer('u t r'), u: answer('x p') };
    expect(asked(p, answers).slice(1)).toEqual(['u: 1x/1 2p/1', 't: 1p/1 2q/1', 'u x t p q r k']);
    expect(asked(p, { ...answers, t: answer('', 'p') }).slice(1)).toEqual(['u: 1x/1 2k/1', 't: -p/1 1q/1 2k/1', 'u x t q r k']);
    expect(asked(p, { ...answers, u: answer('x p k'), t: answer('q k', 'p') }).at(-1)).toBe('u x t q r k');
  });

  it('asks nothing about a branch whose other path was left out at a later one', () => {
    const p = timeline({ u: null, x: null, p: null, t: null, q: null }, ['u>x', 'u>p', 't>p', 't>q']);
    expect(asked(p, {})).toEqual(['null: 1u/2 2t/2', 'u: 1x/1 2p/1', 't: 1p/1 2q/1', 'u x t p q']);
    expect(asked(p, { t: answer('', 'p') }).slice(1)).toEqual(['t: -p/1 1q/1', 'u x t q']);
  });

  it('asks about each group of connected scenes on its own, in the order of the scenes that are given', () => {
    const p = timeline({ r1: null, r2: null, j: null, S: null, a: null, b: null, a1: null, a2: null }, ['r1>j', 'r2>j', 'S>a', 'S>b', 'a>a1', 'a>a2']);
    const ids = ['S', 'a', 'b', 'a1', 'a2', 'r1', 'r2', 'j'];
    expect(asked(p, {}, ids)).toEqual(['S: 1a/3 2b/1', 'a: 1a1/1 2a2/1', 'null: 1r1/1 2r2/1', 'S a a1 a2 b r1 r2 j']);
    expect(asked(p, { S: answer('b a'), a: answer('a2 a1'), 'start:r1': answer('r2 r1') }, ids).at(-1)).toBe('S b a a2 a1 r2 r1 j');
  });

  it('on random timelines: asks each question once, takes out what only the paths that are left out lead to, and gives a valid order of the rest', () => {
    let [questions, leftOut, nothingLeft, behind, putBack] = [0, 0, 0, 0, 0];
    for (let seed = 1; seed <= 3000; seed++) {
      const rnd = numbers(seed);
      const p = randomTimeline(rnd);
      const g = graphOf(p);
      const ids = all(p).filter(() => rnd(6));
      const starts = ids.filter((id) => !ids.some((x) => x !== id && reachable(g, x, id)));
      /** can this scene be reached without going through `first`? Worked out without the functions that `settle` uses. */
      const around = (id: string, first: string) => {
        const seen = new Set(starts.filter((x) => x !== first));
        for (const x of seen) for (const n of g.succs.get(x)!) if (n !== first) seen.add(n);
        return seen.has(id);
      };
      const answers: Record<string, Answer> = {};
      for (let action = 0; action < 6; action++) {
        const s = settle(p, ids, answers);
        questions += s.questions.length;
        expect(new Set(s.questions.map((q) => q.key)).size).toBe(s.questions.length);
        for (const q of s.questions) {
          expect(new Set(q.paths.map((x) => x.first)).size).toBe(q.paths.length);
          expect(q.paths.length > 1 || q.paths[0].leftOut).toBe(true);
        }
        // what is gone is what the questions say
        const out = s.questions.flatMap((q) => q.paths.filter((x) => x.leftOut));
        const gone = out.flatMap((x) => x.scenes);
        expect(new Set(gone).size).toBe(gone.length);
        expect([...s.ids, ...gone].sort()).toEqual([...ids].sort());
        expect([...gone].sort()).toEqual(ids.filter((id) => out.some((x) => x.first === id || !around(id, x.first))).sort());
        for (const q of s.questions) for (const x of q.paths) if (!x.leftOut) expect(x.scenes.filter((id) => !s.ids.includes(id))).toEqual([]);
        leftOut += gone.length;
        nothingLeft += s.questions.filter((q) => q.paths.every((x) => x.leftOut) && s.ids.some((id) => q.paths.every((x) => reachable(g, x.first, id)))).length;
        behind += s.questions.filter((q) => q.paths.some((x) => !x.leftOut && q.paths.some((y) => y.leftOut && reachable(g, y.first, x.first)))).length;
        // everything has a place, and no connection runs backwards
        expect(nextBranch(p, s.ids, s.choices)).toBeNull();
        const order = timelineOrder(p, s.ids, s.choices);
        expect([...order].sort()).toEqual([...s.ids].sort());
        order.forEach((id, i) => expect(order.slice(i + 1).filter((later) => reachable(g, later, id))).toEqual([]));
        if (!s.questions.length) break;
        // the writer drags a path, leaves one out, or puts one back
        const q = s.questions[rnd(s.questions.length)];
        const firsts = q.paths.map((x) => x.first);
        const x = q.paths[rnd(q.paths.length)];
        const a = answers[q.key] ?? { order: [], leftOut: [] };
        if (!rnd(3)) {
          const rest = firsts.filter((f) => f !== x.first);
          answers[q.key] = { ...a, order: [...rest.slice(0, rnd(rest.length + 1)), x.first, ...rest].filter((f, i, l) => l.indexOf(f) === i) };
        } else if (x.leftOut) {
          answers[q.key] = { ...a, leftOut: a.leftOut.filter((f) => f !== x.first) };
          putBack++;
        } else answers[q.key] = { ...a, leftOut: [...a.leftOut, x.first] };
      }
    }
    // the test means something only when all of this happened often
    expect(Math.min(questions, leftOut, nothingLeft, behind, putBack)).toBeGreaterThan(100);
  });
});

describe('following connections', () => {
  it('takes every scene on all paths, passes through other types, and always includes the start', () => {
    const p = timeline({ before: null, S: null, a: null, lore1: null, b: null, lore2: null, apart: null }, ['before>S', 'S>a', 'S>lore1', 'lore1>b', 'a>lore2']);
    p.entries.b.hidden = true;
    expect(follow(p, 'S').sort()).toEqual(['S', 'a', 'b']);
    expect(follow(p, 'lore1')).toEqual(['lore1', 'b']);
    expect(follow(p, 'apart')).toEqual(['apart']);
  });
});

describe('random timelines', () => {
  /** the date an entry counts with, worked out without the functions that `timelineOrder` uses */
  const countsAs = (p: Project, id: string): number => {
    const dayOf = dayOfFn(p);
    const nearest = (from: string, step: 'source' | 'target', back: 'source' | 'target', pick: typeof Math.max): number | null => {
      const own = dayOf(from);
      if (own !== null) return own;
      const found = p.links.filter((l) => l[back] === from).map((l) => nearest(l[step], step, back, pick)).filter((d) => d !== null);
      return found.length ? pick(...found) : null;
    };
    return nearest(id, 'source', 'target', Math.max) ?? nearest(id, 'target', 'source', Math.min) ?? Infinity;
  };

  it('a list keeps every scene, never breaks a connection, and otherwise goes by date', () => {
    for (let seed = 1; seed <= 1500; seed++) {
      const rnd = numbers(seed);
      const p = randomTimeline(rnd);
      const g = graphOf(p);
      const ids = all(p).filter(() => rnd(5));
      const order = timelineOrder(p, ids);
      expect([...order].sort()).toEqual([...ids].sort());
      const day = new Map(ids.map((id) => [id, countsAs(p, id)]));
      order.forEach((id, i) => {
        const rest = order.slice(i + 1);
        expect(rest.filter((later) => reachable(g, later, id))).toEqual([]);
        // everything that could have come here instead has the same date or a later one
        const free = rest.filter((later) => !order.slice(i).some((x) => x !== later && reachable(g, x, later)));
        expect(free.filter((later) => day.get(later)! < day.get(id)!)).toEqual([]);
      });
    }
  });

  it('the questions end, a path can be left out, and the chosen order is kept unless a connection forbids it', () => {
    let asked = 0;
    let leftOut = 0;
    let forbidden = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const rnd = numbers(seed);
      const p = randomTimeline(rnd);
      const g = graphOf(p);
      let ids = all(p).filter(() => rnd(5));
      const choices: Choices = {};
      let answers: { after: string | null; paths: Branch['paths'] }[] = [];
      for (let b = nextBranch(p, ids, choices); b; b = nextBranch(p, ids, choices)) {
        asked++;
        const { key, after } = b;
        const firsts = b.paths.map((x) => x.first);
        // never a second question about paths that were put in order already
        expect(answers.filter((a) => a.after === after && firsts.every((f) => a.paths.some((x) => x.first === f)))).toEqual([]);
        const paths = b.paths.map((x) => ({ x, n: rnd(1000) })).sort((a, c) => a.n - c.n).map(({ x }) => x);
        if (!rnd(3)) {
          ids = without(ids, paths.pop()!);
          leftOut++;
        }
        choices[key] = paths.map((x) => x.first);
        // asked again, because a scene was left behind a path that is left out: the last answer counts
        answers = answers.filter((a) => a.after !== after || !a.paths.some((x) => firsts.includes(x.first)));
        answers.push({ after, paths });
      }
      const order = timelineOrder(p, ids, choices);
      expect([...order].sort()).toEqual([...ids].sort());
      order.forEach((id, i) => expect(order.slice(i + 1).filter((later) => reachable(g, later, id))).toEqual([]));
      const at = (id: string) => order.indexOf(id);
      const connected = (a: string, b: string) => {
        const group = new Set([a]);
        for (const id of group) for (const x of ids) if (reachable(g, id, x) || reachable(g, x, id)) group.add(x);
        return group.has(b);
      };
      for (const { after, paths } of answers)
        paths.slice(1).forEach((second, i) => {
          const { scenes, first } = paths[i];
          if (at(first) < 0 || at(second.first) < 0) return; // left out later, with a path around it
          if (!connected(first, second.first)) return; // the scene where these lines met was left out: dates place them
          // the scenes of the first path that wait for nothing outside it all come before the second path
          const outside = (id: string) => ids.some((x) => x !== after && !scenes.includes(x) && reachable(g, x, id) && !(after && reachable(g, x, after)));
          const own = scenes.filter((id) => ids.includes(id));
          if (outside(first)) forbidden++;
          for (const id of own) if (!outside(id)) for (const other of second.scenes) if (at(other) >= 0) expect(at(id)).toBeLessThan(at(other));
        });
    }
    // the test means something only when all of this happened often
    expect(Math.min(asked, leftOut, forbidden)).toBeGreaterThan(50);
  });
});
