import { describe, expect, it } from 'vitest';
import type { MenuItem } from './ContextMenu';
import { type ViewState, viewItems } from './viewItems';

const actions = { setAuto: () => {}, setFreely: () => {}, toggleLine: () => {}, setScaleMode: () => {}, setAlign: () => {} };
const state: ViewState = { autoLayout: false, free: false, hideLine: false, scaleMode: 'compact', standsIn: false, align: 'middle', hasDates: true, jumps: [{ label: 'Years', checked: true, testId: 'jump-Years', onSelect: () => {} }] };
const rows = (v: Partial<ViewState>) =>
  viewItems({ ...state, ...v }, actions).flatMap((i: MenuItem) => ('onSelect' in i ? [`${i.checked ? '✓ ' : ''}${i.label}${i.disabled ? ` (grey: ${i.note})` : i.note ? ` (${i.note})` : ''}`] : []));

describe('View menu', () => {
  it('ticks what is on', () => {
    expect(rows({})).toEqual(['Auto-arrange', 'Free placement', '✓ Compact', 'True scale', 'Room for the lines', 'Axis top', '✓ Middle', 'Bottom', '✓ Years']);
  });
  it('has the three views, of which one is on', () => {
    const chosen: string[] = [];
    for (const row of viewItems({ ...state, scaleMode: 'room' }, { ...actions, setScaleMode: (m) => chosen.push(m) })) {
      if (!('onSelect' in row) || !row.testId?.startsWith('scale-')) continue;
      expect([row.role, row.stays, row.checked]).toEqual(['menuitemradio', true, row.testId === 'scale-room']);
      row.onSelect!();
    }
    expect(chosen).toEqual(['compact', 'true', 'room']);
  });
  it('ticks the view that was chosen, and says that Compact stands in for it', () => {
    expect(rows({ scaleMode: 'true', standsIn: true }).slice(2, 5)).toEqual(['Compact', '✓ True scale (Compact stands in)', 'Room for the lines']);
    expect(rows({ scaleMode: 'room', standsIn: true, free: true, hideLine: true })).toContain('✓ Room for the lines (grey: line is hidden)');
  });
  it('greys what free placement and a hidden line leave without effect', () => {
    expect(rows({ free: true, hideLine: true, autoLayout: true })).toEqual([
      '✓ Auto-arrange (grey: not in free placement)',
      '✓ Free placement',
      'Show line',
      '✓ Compact (grey: line is hidden)',
      'True scale (grey: line is hidden)',
      'Room for the lines (grey: line is hidden)',
      'Axis top (grey: line is hidden)',
      '✓ Middle (grey: line is hidden)',
      'Bottom (grey: line is hidden)',
      'Jump to a scale (grey: line is hidden)',
    ]);
  });
  it('has no jumps without dates', () => {
    expect(rows({ hasDates: false, jumps: [] }).at(-1)).toBe('Jump to a scale (grey: no dates yet)');
  });
});
