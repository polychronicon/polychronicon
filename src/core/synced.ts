// The files of a project, apart from the entries, that another program can change beside the app, a sync for example: project.json,
// timeline.json and the novels. For the entries the writer chooses a version, see conflicts.ts. The main process uses this file too, so
// it needs nothing of the rest.

import { OLD_NAME } from './oldName';

/** Only white space, zero bytes, or a byte order mark. (That of UTF-16 is read as \uFFFD.) */
export const isBlank = (text: string) => /^[\s\0\uFFFD]*$/.test(text);

/** In `project.json`: is Compact shown where the writer chose another view? */
export const standsIn = (view: any): boolean => view?.scaleMode === 'compact' && (view.chosen === 'true' || view.chosen === 'room');

/** The order in which the fields of an object stand means nothing; that of a list does. */
const sorted = (_key: string, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);

/**
 * What a file says, in one form. Left out is what only says how the window looks, because it changes nearly every time that the app is used:
 * `view.workspace` (the open view, tabs, panes and panels, and the place in each novel) `view.pxPerDay` and `view.lineAt` (how far the timeline is zoomed, and where its line is in free placement).
 * While Compact stands in for the view that was chosen (`view.chosen`), the chosen one counts: a jump to another level is no difference.
 * The version of project.json and timeline.json is left out too: it says which app wrote the file, and not what is in it.
 * Null: it can't be read.
 */
function contentOf(path: string, text: string): string | null {
  try {
    const all = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!all || typeof all !== 'object') return null;
    if (typeof all.format === 'string') all.format = all.format.replace(OLD_NAME, 'polychronicon');
    if (path === 'project.json' || path === 'timeline.json') delete all.version;
    if (path === 'project.json' && all.view && typeof all.view === 'object') {
      delete all.view.workspace;
      delete all.view.pxPerDay;
      delete all.view.zoom;
      delete all.view.lineAt;
      if (standsIn(all.view)) all.view.scaleMode = all.view.chosen;
      delete all.view.chosen;
    }
    return JSON.stringify(all, sorted);
  } catch {
    return null;
  }
}

/** Do two texts of one of these files say the same, however they are written? */
export function saysTheSame(path: string, a: string, b: string): boolean {
  if (a === b) return true;
  const content = contentOf(path, a);
  return content !== null && content === contentOf(path, b);
}

/**
 * Is there something in the file that is gone when the app writes over it? `text`: what is in it now, `known`: as the app last read or
 * wrote it, `next`: what the app is going to write; null: it takes the file away.
 */
export const holdsNews = (path: string, text: string, known: string | undefined, next: string | null) =>
  !isBlank(text) && !(known !== undefined && saysTheSame(path, text, known)) && !(next !== null && saysTheSame(path, text, next));

const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);

function nameOfNovel(text: string | undefined): string {
  try {
    return JSON.parse(text!).name || 'Untitled';
  } catch {
    return 'Untitled';
  }
}

/**
 * What to tell the writer about files that were changed by another program, and of which a copy went to `.trash`.
 * `before` and `now`: the files of the app before and after the save. A novel that is in neither place any more was deleted.
 */
export function aboutCopied(paths: string[], before: Record<string, string>, now: Record<string, string>): string[] {
  const kept: string[] = [];
  const deleted: string[] = [];
  const idOf = (path: string) => path.slice(path.lastIndexOf('--'));
  for (const path of paths) {
    if (path === 'project.json') kept.push('the name and settings of the project, with its calendars and tag types (project.json)');
    else if (path === 'timeline.json') kept.push('the connections and places on the timeline (timeline.json)');
    else {
      const heir = Object.keys(now).find((k) => k.startsWith('novels/') && idOf(k) === idOf(path));
      (heir ? kept : deleted).push(`the novel “${nameOfNovel(heir ? now[heir] : before[path])}”`);
    }
  }
  const [one, other] = kept.length > 1 ? ['its own versions', 'The other ones are'] : ['its own version', 'The other one is'];
  return [
    ...(kept.length ? [`Changed outside Polychronicon while this project was open: ${list(kept)}. The app kept ${one}. ${other} in the project’s .trash folder.`] : []),
    ...deleted.map((what) => `${what[0].toUpperCase()}${what.slice(1)} was changed outside Polychronicon before you deleted it. The changed version is in the project’s .trash folder.`),
  ];
}

/**
 * Of which file this can be a second one, by its name: what Syncthing, Dropbox, OneDrive and Windows make of a copy all starts with the
 * name of the file. `aboutSecond` looks at what is in it.
 */
export const secondOf = (name: string) => /^(project|timeline)[^a-z0-9].*\.json$/i.exec(name)?.[1].toLowerCase().concat('.json') ?? null;

const IS_OURS = new RegExp(`"format"\\s*:\\s*"(?:polychronicon|${OLD_NAME})-project"`);
const NO_CONNECTIONS = JSON.stringify({ format: 'polychronicon-project', version: 2, links: [], manual: {} });

/** What to tell the writer about second files (`others`, by name) that say something else than the files that were opened. */
export function aboutSecond(others: Record<string, string>, files: Record<string, string>): string[] {
  return [
    ['timeline.json', 'Connections, or places of cards on the timeline, that you do not see here can be in'],
    ['project.json', 'A name of the project, calendars or tag types that you do not see here can be in'],
  ].flatMap(([path, missing]) => {
    const names = Object.keys(others)
      .filter((k) => secondOf(k) === path && IS_OURS.test(others[k]) && !saysTheSame(path, others[k], files[path] ?? NO_CONNECTIONS))
      .map((k) => `“${k}”`);
    if (!names.length) return [];
    const some = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
    const [start, it, that] = names.length > 1 ? [`There are ${names.length} more files like ${path}`, 'them', 'those files'] : [`There is a second ${path}`, 'it', 'that file'];
    return [`${start} in the folder of this project: ${list(some)}. Polychronicon does not read ${it}. ${missing} ${that}. This message comes back until you move ${that} out of the folder.`];
  });
}
