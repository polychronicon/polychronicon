// Up to version 0.8 this app was called Chronicle. Everything that still knows the old name is here, and it stays for good:
// projects, copied entries and settings from then must always open, and a test script from then must not start the app.
// Kept free of Electron and the page, because both use it.

export const OLD_NAME = 'chronicle';

/** What the old app called the same kind of file: "polychronicon-novel" was "chronicle-novel". */
const oldId = (id: string) => id.replace('polychronicon', OLD_NAME);

/** Is this the `format` of a file or a copy of this kind, under the new name or the old one? */
export const isFormat = (value: unknown, id: string) => value === id || value === oldId(id);

export const isOldFormat = (value: unknown, id: string) => value === oldId(id);

/**
 * The variables for tests that a script sets under the old name only. The app does not read those any more: without its
 * new variables it would open in front of whoever is at the computer, with the settings of that person.
 */
export function oldVariables(env: Record<string, string | undefined>): { old: string; now: string }[] {
  return ['TEST_DIR', 'USER_DATA', 'TEST_IMAGE', 'TEST_SHOW']
    .map((x) => ({ old: `CHRONICLE_${x}`, now: `POLYCHRONICON_${x}` }))
    .filter(({ old, now }) => env[old] && !env[now]);
}
