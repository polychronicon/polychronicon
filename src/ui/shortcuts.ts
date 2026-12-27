/** Shortcut text for a platform: "Ctrl+Shift+F" becomes "⇧⌘F" on a Mac. */
export function kbdFor(text: string, mac: boolean): string {
  if (!mac) return text;
  return text.replace(/Ctrl\+((?:Shift\+|Alt\+)*)([^\s/,)]+)/g, (_m, mods: string, key: string) => {
    const m = (mods.includes('Alt+') ? '⌥' : '') + (mods.includes('Shift+') ? '⇧' : '');
    return `${m}⌘${key === 'scroll' ? '+scroll' : key === 'click' ? '+click' : key}`;
  }).replace(/Ctrl\//g, '⌘/');
}
