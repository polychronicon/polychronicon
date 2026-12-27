import { describe, expect, it } from 'vitest';
import { kbdFor } from './shortcuts';

describe('shortcut labels', () => {
  it('use ⌘ and ⇧ on a Mac and stay unchanged elsewhere', () => {
    expect(kbdFor('Ctrl+Shift+F', true)).toBe('⇧⌘F');
    expect(kbdFor('Undo (Ctrl+Z)', true)).toBe('Undo (⌘Z)');
    expect(kbdFor('Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D copy', true)).toBe('⌘C / ⌘X / ⌘V / ⌘D copy');
    expect(kbdFor('Ctrl+scroll zooms the view', true)).toBe('⌘+scroll zooms the view');
    expect(kbdFor('Ctrl/Shift+click selects', true)).toBe('⌘/Shift+click selects');
    expect(kbdFor('Ctrl+1 / Ctrl+2 switch', true)).toBe('⌘1 / ⌘2 switch');
    expect(kbdFor('Ctrl+Shift+F', false)).toBe('Ctrl+Shift+F');
  });
});
