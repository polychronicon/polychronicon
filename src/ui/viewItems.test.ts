import { describe, expect, it } from 'vitest';
import type { MenuItem } from './ContextMenu';
import { type ViewState, viewItems } from './viewItems';

const actions = { setAuto: () => {}, setFreely: () => {}, toggleLine: () => {}, setScaleMode: () => {}, roomForLines: () => {}, setAlign: () => {} };
const state: ViewState = { autoLayout: false, free: false, hideLine: false, scaleMode: 'compact', align: 'middle', hasDates: true, jumps: [{ label: 'Years', checked: true, testId: 'jump-Years', onSelect: () => {} }] };
const rows = (v: Partial<ViewState>) =>
  viewItems({ ...state, ...v }, actions).flatMap((i: MenuItem) => ('onSelect' in i ? [`${i.checked ? '✓ ' : ''}${i.label}${i.disabled ? ` (grey: ${i.note})` : ''}`] : []));

describe('View menu', () => {
  it('ticks what is on', () => {
    expect(rows({})).toEqual(['Auto-arrange', 'Free placement', '✓ Compact', 'True scale', 'Room for the lines', 'Axis top', '✓ Middle', 'Bottom', '✓ Years']);
  });
  it('greys what free placement and a hidden line leave without effect', () => {
    expect(rows({ free: true, hideLine: true, autoLayout: true })).toEqual([
      '✓ Auto-arrange (grey: not in free placement)',
      '✓ Free placement',
      'Show line',
      '✓ Compact (grey: line is hidden)',
      'True scale (grey: line is hidden)',
      'Room for the lines (grey: cards stand still)',
      'Axis top (grey: line is hidden)',
      '✓ Middle (grey: line is hidden)',
      'Bottom (grey: line is hidden)',
      'Jump to a scale (grey: line is hidden)',
    ]);
  });
  it('has no jumps without dates', () => {
    expect(rows({ hasDates: false, jumps: [] }).slice(4, 5)).toEqual(['Room for the lines (grey: no dates yet)']);
    expect(rows({ hasDates: false, jumps: [] }).at(-1)).toBe('Jump to a scale (grey: no dates yet)');
  });
});
