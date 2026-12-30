// Reads and writes `.history`, where the versions of a project are. What stands in there: src/core/versionFiles.ts.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
  type About, changesBetween, type Files, HISTORY_DIR, isOfEntry, isStored, isVersionFile, LISTS, listText, needsList, type OfEntry, pathOf, type Read, readVersion, storedName, sumIn,
  sumOf, type Version, VERSIONS, versionFile, versionText,
} from '../src/core/versionFiles';
import { atomicWrite, inside } from './files';

/** Files that are read or written at once: enough to be quick, and few enough that the app does not wait for them. */
const AT_ONCE = 16;
async function each<T>(all: T[], fn: (x: T) => Promise<void>) {
  for (let i = 0; i < all.length; i += AT_ONCE) await Promise.all(all.slice(i, i + AT_ONCE).map(fn));
}

const at = (root: string, name: string) => inside(root, `${HISTORY_DIR}/${name}`);
const isGone = (err: unknown) => ['ENOENT', 'ENOTDIR'].includes((err as NodeJS.ErrnoException).code ?? '');

async function namesIn(root: string, dir: string): Promise<string[]> {
  try {
    return (await fs.readdir(at(root, dir))).map((x) => (dir ? `${dir}/${x}` : x));
  } catch (err) {
    if (isGone(err)) return [];
    throw err;
  }
}
async function textOf(root: string, name: string): Promise<string | null> {
  try {
    return await fs.readFile(at(root, name), 'utf8');
  } catch (err) {
    if (isGone(err)) return null;
    throw err;
  }
}

/** all texts that are kept */
const stored = async (root: string) => (await Promise.all(['', 'entries', 'novels'].map((dir) => namesIn(root, dir)))).flat().filter(isStored);
/** the files of the versions, the last one first */
const versionFiles = async (root: string) => (await namesIn(root, VERSIONS)).map((x) => path.basename(x)).filter(isVersionFile).sort().reverse();

/** Reads versions. A list is used by many of them, so it is read once. `keep`: of each list only these names, which is much faster. */
function reader(root: string, keep?: (name: string) => boolean) {
  const lists = new Map<string, Promise<string | null>>();
  /** null: not there, or not all of it */
  const list = (name: string) => {
    if (!lists.has(name))
      lists.set(name, (async () => {
        if (!/^[0-9a-f]{16}$/.test(name)) return null;
        const text = await textOf(root, `${LISTS}/${name}.txt`);
        if (text === null || (await sumOf(text)) !== name) return null;
        return keep ? text.split('\n').filter(keep).join('\n') : text;
      })());
    return lists.get(name)!;
  };
  return {
    list,
    async version(id: string): Promise<{ about: Read; names: Record<string, string> | null } | null> {
      const about = isVersionFile(id) ? readVersion((await textOf(root, `${VERSIONS}/${id}`)) ?? '') : null;
      return about && { about, names: about.names(await list(about.listName)) };
    },
  };
}

/**
 * Keep the project as it is in `files`. Texts that are there already are not written again. The file of the version itself comes last, so it never
 * names a text that is missing. Nothing is written when the last version says the same, unless the writer gives this one a name.
 * `check`: also look whether the texts that are there are whole. A power cut can leave an empty file.
 * Gives the version that holds these files.
 */
async function add(root: string, files: Files, about: About, check = false): Promise<string> {
  const names: Record<string, string> = {};
  await each(Object.entries(files), async ([k, text]) => void (names[k] = storedName(k, await sumOf(text))));
  const there = new Set(await stored(root));
  const isWhole = async (name: string, text: string) => there.has(name) && (!check || (await fs.stat(at(root, name))).size === Buffer.byteLength(text));
  await each(Object.entries(files), async ([k, text]) => {
    if (!(await isWhole(names[k], text))) await atomicWrite(at(root, names[k]), text);
  });

  const { version, list } = reader(root);
  let last: { about: Read; names: Record<string, string> | null } | null = null;
  for (const id of await versionFiles(root)) {
    last = await version(id);
    if (!last) continue;
    if (!about.name && last.names && !changesBetween(last.names, names).length) return id;
    break;
  }
  const all = Object.values(names);
  let listName = last?.about.listName ?? '';
  let base = (await list(listName))?.split('\n').filter(Boolean) ?? null;
  if (!base || needsList(all, base)) {
    const text = listText(all);
    [listName, base] = [await sumOf(text), all];
    if ((await textOf(root, `${LISTS}/${listName}.txt`)) !== text) await atomicWrite(at(root, `${LISTS}/${listName}.txt`), text);
  }
  const id = versionFile(about.at);
  await atomicWrite(at(root, `${VERSIONS}/${id}`), versionText(about, all, base, listName));
  return id;
}

let writing: Promise<unknown> = Promise.resolve();
/** `add`, one at a time: the next one sees what this one wrote, and they never write the same file at once. */
export function addVersion(...what: Parameters<typeof add>): Promise<string> {
  const mine = writing.catch(() => {}).then(() => add(...what));
  writing = mine;
  return mine;
}

/** `count` versions, the last one first. `before`: only those that are older than this one. */
export async function listVersions(root: string, count: number, before: string | null = null): Promise<{ versions: Version[]; more: boolean }> {
  const ids = (await versionFiles(root)).filter((id) => before === null || id < before);
  const { version } = reader(root);
  const read: { id: string; v: NonNullable<Awaited<ReturnType<typeof version>>> }[] = [];
  let next = 0;
  for (; next < ids.length && read.length <= count; next += AT_ONCE) {
    const some = ids.slice(next, next + AT_ONCE);
    (await Promise.all(some.map(version))).forEach((v, i) => v && read.push({ id: some[i], v }));
  }
  const versions = read.slice(0, count).map(({ id, v }, i): Version => {
    const older = read[i + 1]?.v;
    const { at: time, why, name } = v.about;
    return { id, at: time, why, ...(name ? { name } : {}), changed: v.names && older?.names ? changesBetween(older.names, v.names) : null, ...(v.names ? {} : { broken: true as const }) };
  });
  return { versions, more: read.length > count };
}

/** The texts of a version, by the path of the file, as the names under which they are kept. `missing`: the paths of those that are not there. Null: the version is not all there. */
export async function openVersion(root: string, id: string): Promise<{ names: Record<string, string>; missing: string[] } | null> {
  const v = await reader(root).version(id);
  if (!v?.names) return null;
  const there = new Set(await stored(root));
  return { names: v.names, missing: Object.keys(v.names).filter((k) => !there.has(v.names![k])) };
}

/** The texts with these names. Null: not there, or not whole. */
export async function readStored(root: string, names: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  await each(names.filter(isStored), async (name) => {
    const text = await textOf(root, name);
    out[name] = text !== null && (await sumOf(text)) === sumIn(name) ? text : null;
  });
  return out;
}

/** what a project.json says about calendars */
interface Then {
  calendars: { id: string }[];
  matches?: { id: string; a: string; b: string }[];
}

/** `all`, with the calendars of `older` that it does not have, and their matches. */
function withOlder(all: Then, older: Then): Then {
  const more = older.calendars.filter((c) => !all.calendars.some((x) => x.id === c.id));
  if (!more.length) return all;
  const matches = (older.matches ?? []).filter((m) => more.some((c) => c.id === m.a || c.id === m.b) && !all.matches?.some((x) => x.id === m.id));
  return { ...all, calendars: [...all.calendars, ...more], matches: [...(all.matches ?? []), ...matches] };
}

/**
 * The main calendars under which the texts of one entry were kept, by the name of the text, those of later versions first, each with the
 * calendars of that time. A version that can't be read says nothing.
 */
async function mainsOfEntry(root: string, id: string): Promise<Map<string, Map<string, Then>>> {
  const { version } = reader(root, (x) => isStored(x) && (pathOf(x) === 'project.json' || isOfEntry(x, id)));
  const projects = new Map<string, Promise<Then | null>>();
  const read = (name: string) => {
    if (!projects.has(name))
      projects.set(name, readStored(root, [name]).then((x) => {
        const all = JSON.parse(x[name]!) as Then;
        return typeof all.calendars[0].id === 'string' ? all : null;
      }).catch(() => null));
    return projects.get(name)!;
  };
  const ids = await versionFiles(root).catch(() => []);
  const found: [string[], Then][] = [];
  await each(ids.map((_, i) => i), async (i) => {
    const names = (await version(ids[i]).catch(() => null))?.names;
    const project = names?.['project.json'];
    const then = project ? await read(project) : null;
    if (then) found[i] = [Object.values(names!).filter((x) => x.startsWith('entries/') && isOfEntry(x, id)), then];
  });
  const out = new Map<string, Map<string, Then>>();
  found.forEach(([names, then]) =>
    names.forEach((x) => {
      const mains = out.get(x) ?? new Map<string, Then>();
      const main = then.calendars[0].id;
      const all = mains.get(main);
      out.set(x, mains.set(main, all ? withOlder(all, then) : then));
    }),
  );
  return out;
}

/**
 * Every different text that was kept of one entry, once for each main calendar under which it was: with another one, a date without the name
 * of its calendar is another date. Those that did not arrive whole are left out.
 */
export async function versionsOfEntry(root: string, id: string): Promise<OfEntry[]> {
  const all = await readStored(root, (await namesIn(root, 'entries')).filter((x) => isStored(x) && isOfEntry(x, id)));
  const mains = await mainsOfEntry(root, id);
  return Object.entries(all).flatMap<OfEntry>(([name, text]) => {
    if (text === null) return [];
    const under = [...(mains.get(name) ?? [])];
    return under.length ? under.map(([main, then]) => ({ name, text, main, project: JSON.stringify(then) })) : [{ name, text, main: null, project: null }];
  });
}
