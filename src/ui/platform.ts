import { api } from '../platform/api';
import { kbdFor } from './shortcuts';

export const isMac = api.platform === 'darwin';

/** Shortcut text for this platform: "Ctrl+Shift+F" becomes "⇧⌘F" on a Mac. */
export function kbd(text: string): string {
  return kbdFor(text, isMac);
}

interface ClickKeys {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** Ctrl+click, or ⌘+click on a Mac (Ctrl+click is a right-click there) */
export const withCtrl = (e: ClickKeys): boolean => (isMac ? e.metaKey : e.ctrlKey || e.metaKey);

/** Adds to a selection: Ctrl/Shift+click. In a list, Shift+click takes everything in between instead (`selectInList` in `App.tsx`). */
export const isAdditive = (e: ClickKeys): boolean => e.shiftKey || withCtrl(e);
