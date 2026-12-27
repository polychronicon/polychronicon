import { describe, expect, it } from 'vitest';
import { between } from './range';

describe('Shift+click in a list', () => {
  const rows = ['a', 'b', 'c', 'd', 'e'];

  it('takes everything from the last one clicked, which stands last, in both directions', () => {
    expect(between(rows, 'b', 3)).toEqual(['d', 'c', 'b']);
    expect(between(rows, 'd', 0)).toEqual(['a', 'b', 'c', 'd']);
    expect(between(rows, 'c', 2)).toEqual(['c']);
  });

  it('gives nothing when the last one clicked is not in the list', () => {
    expect(between(rows, 'x', 3)).toBeNull();
    expect(between(rows, undefined, 3)).toBeNull();
  });

  it('counts from the nearest row of an entry that is listed more than once, and takes each entry once', () => {
    expect(between(['a', 'b', 'x', 'c', 'a', 'd', 'b', 'e'], 'a', 7)).toEqual(['e', 'b', 'd', 'a']);
    expect(between(['a', 'b', 'c', 'b', 'd'], 'a', 4)).toEqual(['d', 'b', 'c', 'a']);
  });
});
