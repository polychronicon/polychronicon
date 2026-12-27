/**
 * What Shift+click on row `i` of a list takes: everything from there to `from`, the last one clicked. That one stands
 * last, so the next Shift+click starts from it again. Null when it is not in the list. With tags, an entry can have
 * several rows: the nearest one counts.
 */
export function between(rows: string[], from: string | undefined, i: number): string[] | null {
  let j = -1;
  rows.forEach((id, k) => {
    if (id === from && (j < 0 || Math.abs(k - i) < Math.abs(j - i))) j = k;
  });
  if (j < 0) return null;
  const range = j < i ? rows.slice(j, i + 1).reverse() : rows.slice(i, j + 1);
  return [...new Set(range)];
}
