// What the View menu of the toolbar lists (`ViewMenu.tsx`): what is on, what is grey and why. Apart from the component, so that it can be tested.

import type { Project } from '../core/model';
import type { MenuItem } from './ContextMenu';

export interface JumpItem {
  label: string;
  /** the scale that is shown now */
  checked: boolean;
  note?: string;
  testId: string;
  onSelect: () => void;
}

export interface ViewState {
  autoLayout: boolean;
  free: boolean;
  hideLine: boolean;
  /** the view that the writer chose */
  scaleMode: Project['view']['scaleMode'];
  /** Compact is shown instead of it, because its cards would be out of sight at this level */
  standsIn: boolean;
  align: Project['view']['axisAlign'];
  hasDates: boolean;
  jumps: JumpItem[];
}

export interface ViewActions {
  setAuto: (on: boolean) => void;
  setFreely: (on: boolean) => void;
  toggleLine: () => void;
  setScaleMode: (mode: Project['view']['scaleMode']) => void;
  setAlign: (align: Project['view']['axisAlign']) => void;
}

const VIEWS: [Project['view']['scaleMode'], string][] = [['compact', 'Compact'], ['true', 'True scale'], ['room', 'Room for the lines']];

/** The three views, of which one is chosen. The View menu and the menu of the badge of the scale both have them. */
export function scaleItems(chosen: Project['view']['scaleMode'], choose: ViewActions['setScaleMode'], standsIn: boolean, off?: string): MenuItem[] {
  return VIEWS.map(([mode, label]) => ({
    label,
    role: 'menuitemradio',
    checked: chosen === mode,
    disabled: !!off,
    note: off ?? (standsIn && chosen === mode ? 'Compact stands in' : undefined),
    title: 'Compact squeezes long empty stretches of time, and cards that are close in time stand side by side. True scale keeps time strictly to scale. Room for the lines does too, but never puts two dates closer than a card needs.',
    onSelect: () => choose(mode),
    testId: `scale-${mode}`,
  }));
}

export function viewItems(v: ViewState, on: ViewActions): MenuItem[] {
  /** the line of years is away: its scale and place change nothing that can be seen */
  const noLine = v.free && v.hideLine;
  const hidden = noLine ? 'line is hidden' : undefined;
  const noDates = v.hasDates ? undefined : 'no dates yet';
  const axis = (align: Project['view']['axisAlign'], label: string): MenuItem => ({
    label,
    role: 'menuitemradio',
    checked: v.align === align,
    disabled: noLine,
    note: hidden,
    title: 'Where the time axis sits',
    stays: true,
    onSelect: () => on.setAlign(align),
    testId: `align-${align}`,
  });
  const jumpOff = hidden ?? noDates;
  return [
    {
      label: 'Auto-arrange',
      role: 'menuitemcheckbox',
      checked: v.autoLayout,
      disabled: v.free,
      note: v.free ? 'not in free placement' : undefined,
      title: v.free ? 'Auto-arrange has no effect while free placement is on' : 'Arrange cards automatically (cards you exclude keep their spot)',
      stays: true,
      onSelect: () => on.setAuto(!v.autoLayout),
      testId: 'auto-toggle',
    },
    {
      label: 'Free placement',
      role: 'menuitemcheckbox',
      checked: v.free,
      title: 'Put cards anywhere, whatever their dates. These places are kept apart from the others.',
      stays: true,
      onSelect: () => on.setFreely(!v.free),
      testId: 'free-toggle',
    },
    ...(v.free
      ? [{ label: v.hideLine ? 'Show line' : 'Hide line', checked: false, title: 'The line of years, with its eras. It says nothing about where the cards stand.', stays: true, onSelect: on.toggleLine, testId: 'line-toggle' }]
      : []),
    { separator: true },
    ...scaleItems(v.scaleMode, on.setScaleMode, v.standsIn, hidden).map((item): MenuItem => ({ ...item, stays: true })),
    { separator: true },
    axis('top', 'Axis top'),
    axis('middle', 'Middle'),
    axis('bottom', 'Bottom'),
    { separator: true },
    ...(jumpOff
      ? [{ label: 'Jump to a scale', checked: false, disabled: true, note: jumpOff, onSelect: () => {}, testId: 'jump-off' }]
      : [{ header: 'Jump to a scale' }, ...v.jumps.map((j): MenuItem => ({ ...j, role: 'menuitemradio' }))]),
  ];
}
