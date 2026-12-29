// Which labels along the time axis are written.
import { describe, expect, it } from 'vitest';
import { type AxisLabel, labelsShown } from './cal/ticks';
import { numbers } from './testTimeline';

const written = (labels: AxisLabel[]) => labelsShown(labels).flatMap((shown, i) => (shown ? [labels[i].text] : []));
const day = (x: number, text: string, more: Partial<AxisLabel> = {}): AxisLabel => ({ x, text, major: false, ...more });

describe('the labels along the axis', () => {
  it('a short label does not stand over a long one before it', () => {
    expect(written([day(500, '28 September 1200', { lead: true }), day(540, '29'), day(590, '30')])).toEqual(['28 September 1200', '30']);
  });

  it('the name of a new month is written rather than the day before it', () => {
    expect(written([day(428, '28'), day(475, 'March 1200', { major: true }), day(499, '2')])).toEqual(['March 1200']);
  });

  it('the first of a stretch, which says the year, is written rather than a major one beside it', () => {
    expect(written([day(30, '0', { major: true }), day(55, 'February 1200', { lead: true }), day(214, 'March')])).toEqual(['February 1200', 'March']);
  });

  it('no two labels that are written stand over each other', () => {
    for (let seed = 1; seed < 500; seed++) {
      const n = numbers(seed);
      let x = 0;
      const labels = Array.from({ length: 30 }, () => day((x += n(60)), 'x'.repeat(1 + n(18)), { major: !n(4), lead: !n(8) }));
      const out = labels.filter((_, i) => labelsShown(labels)[i]);
      out.slice(1).forEach((l, i) => expect(l.x - out[i].x).toBeGreaterThan((l.text.length + out[i].text.length) * 3.25));
    }
  });
});
