// How the versions of a project stand in its folder, in `.history`. Everything there is plain text, and nothing is ever written over:
//
//   entries/the-gate--e1ab--0f3c….md        each different text once, under the name of its file with a sum of the text behind it
//   novels/…  project--….json  timeline--….json
//   lists/9a41….txt                         the names of all texts of a project, one on each line
//   versions/2026-12-26T19-40-00-000Z--k3x9.txt   one version: what it is, on which list it is based, and what is different from that
//
// Files are only added, so a sync program has nothing to choose between, and the versions of two computers stand beside each other.
// The sum shows whether a text arrived whole. The main process uses this file too, so it needs nothing of the rest.

export const HISTORY_DIR = '.history';
export const VERSIONS = 'versions';
export const LISTS = 'lists';

/** The files of a project, by path. */
export type Files = Record<string, string>;

/**
 * Why a version was kept. `start`: as the project was when it was opened, `time`: every few minutes while something changes, `before`: before
 * many words were taken away, `restore`: before an earlier version was put back, `named`: because the writer asked.
 */
export type Why = 'start' | 'time' | 'before' | 'restore' | 'named';

export interface About {
  /** when the project was like this, as an ISO date */
  at: string;
  why: Why;
  /** given by the writer */
  name?: string;
}

/** a version in the list of versions */
export interface Version extends About {
  /** the name of its file */
  id: string;
  /** The files that are not as in the version before it. Null: there is none before it, or it is not all there. */
  changed: { path: string; how: 'new' | 'changed' | 'gone' }[] | null;
  /** the list or the file of this version is not all there, for example because a sync is not finished */
  broken?: true;
}

const FORMAT = 'polychronicon-version';
const NEWEST = 1;

/** Tells texts of one file apart, and shows whether one arrived whole. */
export async function sumOf(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...bytes.subarray(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** `entries/gate--e1.md` and a sum: `entries/gate--e1--<sum>.md` */
export const storedName = (path: string, sum: string) => path.replace(/\.(\w+)$/, `--${sum}.$1`);

/** What `storedName` makes. Names come out of files that others can have written, so nothing else is taken for one. */
const STORED = /^((?:(?:entries|novels)\/)?[^/\\:]+)--([0-9a-f]{16})(\.(?:md|json))$/;
export const isStored = (name: string) => STORED.test(name);
export const pathOf = (stored: string) => stored.replace(STORED, '$1$3');
export const sumIn = (stored: string) => STORED.exec(stored)?.[2] ?? null;
/** of the stored texts in `entries`, those of one entry */
export const isOfEntry = (stored: string, id: string) => pathOf(stored).endsWith(`--${id}.md`);

/**
 * The files without what only says how the window looks, as in `contentOf` in synced.ts: that changes nearly every time that the app is used,
 * and it is not to come back with a version.
 */
export function forHistory(files: Files): Files {
  try {
    const all = JSON.parse(files['project.json']);
    delete all.view?.workspace;
    delete all.view?.pxPerDay;
    delete all.view?.zoom;
    delete all.view?.lineAt;
    delete all.meant; // an earlier version of an entry has words of its own, and those decide
    return { ...files, 'project.json': JSON.stringify(all, null, 2) + '\n' };
  } catch {
    return files;
  }
}

export const sameFiles = (a: Files, b: Files) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);

/** A text of one entry that was kept, and the main calendar of the project when it was: its dates without a name belong to that one. */
export interface OfEntry {
  /** the name under which it is kept */
  name: string;
  text: string;
  /** null: not known */
  main: string | null;
  /**
   * A project.json of then, with every calendar that a version with this text had under this main one, each as the last of them had it, and
   * the matches of those. Null: not known.
   */
  project: string | null;
}

// ---- how much is gone ----------------------------------------------------------

const WORD = /\p{L}[\p{L}\p{N}'’-]*/gu;
/** the date in the header of an entry changes each time */
const DATES = /^(?:updated|created): .*$/gm;

/**
 * How many words of `a` are not in `b` any more, wherever they stood, and how many more words `b` has. Text that moved to another entry is not gone.
 * Names in the files of the timeline and the novels count as words too, so a list that is cleared is noticed.
 */
export function wordsGone(a: Files, b: Files): { gone: number; more: number } {
  const count = new Map<string, number>();
  let more = 0;
  const add = (text: string | undefined, by: number) => {
    for (const [word] of (text ?? '').replace(DATES, '').matchAll(WORD)) {
      count.set(word, (count.get(word) ?? 0) + by);
      more -= by;
    }
  };
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[k] === b[k]) continue;
    add(a[k], 1);
    add(b[k], -1);
  }
  let gone = 0;
  for (const n of count.values()) if (n > 0) gone += n;
  return { gone, more };
}

// ---- the file of a version -------------------------------------------------------

/** in the order of time, because the date comes first */
const VERSION_FILE = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z--[a-z0-9]+\.txt$/;
export const isVersionFile = (name: string) => VERSION_FILE.test(name);
export const versionFile = (at: string) => `${at.replace(/[:.]/g, '-')}--${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}.txt`;

/** the last line of the file of a version: without it, not all of the file is there */
const END = 'end';

export const listText = (names: string[]) => [...names].sort().join('\n') + '\n';

/** `list`: the names on the list that the version is based on, `listName`: that of the list */
export function versionText(about: About, names: string[], list: string[], listName: string): string {
  const [now, then] = [new Set(names), new Set(list)];
  const head = { format: FORMAT, version: NEWEST, at: about.at, why: about.why, ...(about.name ? { name: about.name } : {}), list: listName };
  return [JSON.stringify(head), ...names.filter((x) => !then.has(x)).map((x) => `+ ${x}`), ...list.filter((x) => !now.has(x)).map((x) => `- ${x}`), END].join('\n') + '\n';
}

export interface Read extends About {
  listName: string;
  /** All its texts, by the path of the file. `list`: the text of its list. Null: not all of it is there. */
  names: (list: string | null) => Record<string, string> | null;
}

/** Null: this is no version, or its first line did not arrive whole, or a newer app wrote it. */
export function readVersion(text: string): Read | null {
  const [first, ...lines] = text.split('\n');
  let head: Record<string, unknown>;
  try {
    head = JSON.parse(first);
  } catch {
    return null;
  }
  const { format, version, at, why, name, list: listName } = head ?? {};
  if (format !== FORMAT || typeof version !== 'number' || version > NEWEST || typeof at !== 'string' || Number.isNaN(Date.parse(at)) || typeof listName !== 'string') return null;
  return {
    at,
    why: why as Why,
    ...(typeof name === 'string' ? { name } : {}),
    listName,
    names: (list) => {
      if (list === null || lines.at(-2) !== END) return null;
      const all = new Set(list.split('\n').filter(Boolean));
      for (const line of lines) {
        if (line.startsWith('+ ')) all.add(line.slice(2));
        else if (line.startsWith('- ')) all.delete(line.slice(2));
      }
      return Object.fromEntries([...all].filter(isStored).map((x) => [pathOf(x), x]));
    },
  };
}

/** Is `names` so different from the list that a new list takes less room in the long run? Much later or much sooner, and all versions together take more. */
export function needsList(names: string[], list: string[]): boolean {
  const [now, then] = [new Set(names), new Set(list)];
  const different = names.filter((x) => !then.has(x)).length + list.filter((x) => !now.has(x)).length;
  return different > Math.max(40, 3 * Math.sqrt(names.length));
}

/** what is different in `now` */
export function changesBetween(then: Record<string, string>, now: Record<string, string>): NonNullable<Version['changed']> {
  return [...new Set([...Object.keys(now), ...Object.keys(then)])].flatMap((path) =>
    then[path] === now[path] ? [] : [{ path, how: !(path in then) ? ('new' as const) : !(path in now) ? ('gone' as const) : ('changed' as const) }],
  );
}
