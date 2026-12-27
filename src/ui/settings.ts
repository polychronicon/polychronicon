import { useCallback, useEffect, useState } from 'react';
import { api } from '../platform/api';

/** App-wide preferences (not per project). Stored in the app's user-data folder. */
export interface Settings {
  /** dropping a connection on empty space asks for a new entry there */
  dropToCreate: boolean;
  /** what dragging empty canvas does; the other action is on Shift+drag */
  emptyDrag: 'pan' | 'select';
  /** writing view */
  editorFont: 'serif' | 'sans';
  editorSize: number;
  lineWidth: 'narrow' | 'medium' | 'wide';
  /** novel view: what marks the place where a scene begins; with 'line', its title shows on hover */
  sceneBorder: 'line' | 'title';
  /** focus mode */
  focusFullscreen: boolean;
  focusDim: boolean;
  typewriter: boolean;
  /** 0 = shortly after every change; otherwise every N minutes */
  /** 0 = after every change, minutes = on an interval, -1 = off (save with Ctrl+S or when asked on closing) */
  autosaveMinutes: -1 | 0 | 5 | 10 | 15 | 30;
}

export const DEFAULT_SETTINGS: Settings = {
  dropToCreate: false,
  emptyDrag: 'pan',
  editorFont: 'serif',
  editorSize: 18,
  lineWidth: 'medium',
  sceneBorder: 'line',
  focusFullscreen: true,
  focusDim: true,
  typewriter: false,
  autosaveMinutes: 0,
};

export function useSettings() {
  const [settings, setState] = useState<Settings>(DEFAULT_SETTINGS);
  useEffect(() => {
    api
      .getSettings()
      .then((s) => setState({ ...DEFAULT_SETTINGS, ...(s as Partial<Settings>) }))
      .catch(() => {});
  }, []);
  const update = useCallback((patch: Partial<Settings>) => {
    setState((cur) => {
      const next = { ...cur, ...patch };
      void api.setSettings(next as unknown as Record<string, unknown>);
      return next;
    });
  }, []);
  return { settings, update };
}
