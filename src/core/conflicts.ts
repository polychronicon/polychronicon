// Two or more versions of one entry: as a sync program leaves them after a conflict, or because a file changed on disk while
// the entry was open. This file says what differs and what an answer does. `findVersions` in format.ts finds them in the files,
// diff.ts marks the differences in the text, and ui/Conflicts.tsx is the window that asks.

import type { ExtraEntry } from './format';
import { renameWithTags } from './links';
import { markdownToDoc } from './markdown';
import { type Entry, ENTRY_TYPES, makeId, type Project } from './model';

export interface Version {
  entry: ExtraEntry;
  /** its file; null: the version that is open in the app */
  path: string | null;
  /** when it was last changed; null: not known */
  date: number | null;
  /** changed later than all others */
  newest: boolean;
}

export interface Conflict {
  id: string;
  /** The first one keeps the id, and with it the connections, the place and the novels, when all of them are kept. */
  versions: Version[];
}

/** keep only this version (0 = the first one), or all of them */
export type Choice = number | 'all';

export interface Settled {
  conflict: Conflict;
  choice: Choice;
}

/**
 * When each version was last changed. The app writes that in the file. A text that was changed outside the app still has the old
 * date in it, so when not every file has a date of its own, the dates that the system keeps for the files count.
 */
export function dated(versions: { entry: ExtraEntry; path: string | null; says: number | null; modified: number | null }[]): Version[] {
  const says = versions.map((v) => v.says);
  const modified = versions.map((v) => v.modified);
  const known = (list: (number | null)[]) => list.every((x) => x !== null);
  const dates = known(says) && new Set(says).size === says.length ? says : known(modified) ? modified : says;
  const last = known(dates) ? Math.max(...(dates as number[])) : NaN;
  const alone = dates.filter((x) => x === last).length === 1;
  return versions.map(({ entry, path }, i) => ({ entry, path, date: dates[i], newest: alone && dates[i] === last }));
}

/** the date in a file, as a number */
export const readDate = (text: string): number | null => (Number.isNaN(Date.parse(text)) ? null : Date.parse(text));

// ---- what differs, apart from the text ----------------------------------------

export interface Detail {
  label: string;
  /** for each version: what it has here, and what of that is not in all versions */
  values: { text: string; changed: boolean }[][];
}

const FIELDS: [string, (e: ExtraEntry) => { text: string; key?: string }[]][] = [
  ['Title', (e) => [{ text: e.title || 'Untitled' }]],
  ['Type', (e) => [{ text: ENTRY_TYPES.find((t) => t.id === e.type)!.label }]],
  ['Category', (e) => [{ text: e.category ?? 'none' }]],
  ['Timeline', (e) => [{ text: e.hidden ? 'hidden' : 'shown' }]],
  ['Image', (e) => [{ text: e.image?.split('/').pop() ?? 'none', key: e.image }]],
  ['Tags', (e) => e.tags.map((t) => ({ text: `${t.type}: ${t.value}${t.era ? ` (${t.era})` : ''}`, key: JSON.stringify([t.type, t.value, t.calendar, t.entry, t.era]) }))],
  ['Other', (e) => Object.entries(e.extra ?? {}).map(([k, v]) => ({ text: `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}` }))],
];

/** The details in which the versions differ. The order of tags is no difference. */
export function detailsThatDiffer(entries: ExtraEntry[]): Detail[] {
  return FIELDS.flatMap(([label, read]) => {
    const all = entries.map((e) => read(e).map(({ text, key = text }) => ({ text, key })));
    const values = all.map((list) => list.map(({ text, key }) => ({ text, changed: !all.every((other) => other.some((x) => x.key === key)) })));
    return values.some((list) => list.some((x) => x.changed)) ? [{ label, values }] : [];
  });
}

/** Does the app show the same? The dates in the file, the line ends, and another way to write the same Markdown do not count. */
export const sameContent = (a: ExtraEntry, b: ExtraEntry) =>
  !detailsThatDiffer([a, b]).length && (a.body === b.body || markdownToDoc(a.body).eq(markdownToDoc(b.body)));

// ---- what an answer does --------------------------------------------------------

/** An entry of its own, made of a version that is kept beside another one. `n`: the how many-th copy it is. */
export const copyOf = (entry: ExtraEntry, n: number): ExtraEntry => ({ ...entry, id: makeId('e'), title: `${entry.title || 'Untitled'} (copy${n > 1 ? ` ${n}` : ''})` });

/** Put one version in the place of the entry with its id. Tags that point at the entry follow its title. */
export function takeOver(p: Project, entry: Entry): Project {
  const next = renameWithTags(p, entry.id, entry.title);
  const categories = entry.category && !p.categories.includes(entry.category) ? [...p.categories, entry.category] : p.categories;
  return { ...next, categories, entries: { ...next.entries, [entry.id]: entry } };
}

/** The open project after an answer. The first version is the one in the app. */
export function settleOpen(p: Project, { conflict, choice }: Settled): Project {
  if (choice !== 'all') return choice === 0 ? p : takeOver(p, { ...conflict.versions[choice].entry, id: conflict.id });
  return conflict.versions.slice(1).reduce((q, v, i) => takeOver(q, copyOf(v.entry, i + 1)), p);
}
