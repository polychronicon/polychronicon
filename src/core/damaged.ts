// Files of entries and novels that can't be read. The project opens without them, and says so. The app never writes to such a file, moves,
// renames or deletes it: `fileFor` gives every other file a name that keeps off it. What belongs to it waits in the project (aside.ts).
// format.ts decides what counts as damaged. The main process uses this file too, so it needs nothing of the rest.

import type { Damaged, Project } from './model';

/** Why the system could not give the text of a file. `code`: of the error; 'ENCODING': it is no text in UTF-8. */
export function whyUnreadable(code: string | undefined, message: string): string {
  if (code === 'ENCODING') return 'It is not saved as UTF-8 text, or a part of it was damaged.';
  if (code === 'EISDIR') return 'It is a folder, not a file.';
  if (code === 'EACCES' || code === 'EPERM') return 'The system does not allow the app to read it.';
  if (code === 'EBUSY') return 'Another program is using it.';
  return `The system could not read it (${code ?? message}).`;
}

/** Two versions one below the other in one file, as Git and some sync programs leave them */
const TWO = /^<{7}(?: .*)?$[\s\S]*^={7}\r?$[\s\S]*^>{7}/m;
export const holdsTwo = (text: string) => (TWO.test(text) ? 'It holds two versions of the text at once, between lines with <<<<<<< and >>>>>>>.' : null);

const short = (line: string) => (line.trim().length > 60 ? `${line.trim().slice(0, 60)}…` : line.trim());

/** `line`: counted from 1 */
export const wrongAt = (text: string, line: number, where = 'It') => {
  const words = short(text.split(/\r?\n/)[line - 1] ?? '');
  return `${where} can’t be read from line ${line} on${words ? `: “${words}”` : ''}.`;
};

/** Why a text is no JSON. */
export function whyNoJson(text: string, err: unknown): string {
  const { message } = err as Error;
  const two = holdsTwo(text);
  if (two) return two;
  if (!text.replace(/[\s\0\uFEFF\uFFFD]/g, '')) return 'It is empty.';
  if (/^Unexpected end|^Unterminated string/.test(message)) return 'It is cut off: the end of it is missing.';
  const at = / position (\d+)/.exec(message);
  return at ? wrongAt(text, text.slice(0, +at[1]).split('\n').length) : `It can’t be read: ${message}.`;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase(); // as Windows and macOS see it

/**
 * The file for something whose own name would be `path`. When a damaged file has that name, it is the good file that was read beside it, or
 * a free name. The id stays at the end, because the app reads it there.
 */
export function fileFor(damaged: Damaged[] | undefined, path: string): string {
  const d = damaged?.find((x) => same(x.path, path));
  if (!d) return path;
  if (d.beside) return d.beside;
  for (let n = 2; ; n++) {
    const free = path.replace(/(--[^/]*)$/, ` (${n})$1`);
    if (!damaged!.some((x) => same(x.path, free))) return free;
  }
}

const isEntry = (d: Damaged) => d.path.startsWith('entries/');
const nameIn = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** the ids of the entries whose files are damaged and that are not there from another file */
export const waitingIds = (p: Project): Set<string> => new Set((p.damaged ?? []).filter((d) => isEntry(d) && !p.entries[d.id]).map((d) => d.id));

/** What to tell the writer when the project opens: one message, however many files there are. */
export function aboutDamaged(p: Project): string[] {
  const all = p.damaged ?? [];
  if (!all.length) return [];
  const after = 'It is left as it is, and what belongs to it waits. Repair it, or put an older copy of it in its place, and open the project again.';
  if (all.length === 1) return [`The project opened without ${isEntry(all[0]) ? 'an entry' : 'a novel'}: the file ${all[0].path} can’t be read. ${all[0].reason} ${after}`];
  const [entries, novels] = [all.filter(isEntry).length, all.filter((d) => !isEntry(d)).length];
  const of = [entries && `${entries} ${entries === 1 ? 'entry' : 'entries'}`, novels && `${novels} ${novels === 1 ? 'novel' : 'novels'}`].filter(Boolean).join(' and ');
  const names = all.slice(0, 3).map((d) => `${nameIn(d.path)} (${d.reason[0].toLowerCase()}${d.reason.slice(1).replace(/\.$/, '')})`);
  const rest = all.length - names.length;
  return [
    `The project opened without ${of}, because their files can’t be read: ${names.join('; ')}${rest ? `; and ${rest} more` : ''}. ` +
      'They are left as they are, and what belongs to them waits. The list of mistakes (⚠ in the toolbar) names each of them. Repair them, or put older copies in their place, and open the project again.',
  ];
}

/** Connections that the file has and that are not shown, because they would close a circle. */
export function aboutCircles(p: Project): string[] {
  const hidden = (p.aside?.links ?? []).map((x) => x.item).filter((l) => p.entries[l.source] && p.entries[l.target]);
  if (!hidden.length) return [];
  const name = (id: string) => `“${p.entries[id].title || 'Untitled'}”`;
  const [first] = hidden;
  return hidden.length === 1
    ? [`The connection from ${name(first.source)} to ${name(first.target)} is not shown, because it would close a circle. It stays in the file, and is there again when the circle is gone and the project is opened.`]
    : [`${hidden.length} connections are not shown, because they would close a circle, for example the one from ${name(first.source)} to ${name(first.target)}. They stay in the file, and are there again when the circle is gone and the project is opened.`];
}

/**
 * A date without the name of a calendar belongs to the main one, and a damaged file can't be changed. So when another calendar becomes the
 * main one (`now`), the project notes for that file which one it was.
 */
export function noteMain(was: Project, now: Project): Project {
  if (!now.damaged && !was.mainWas) return now;
  const { mainWas: _, ...rest } = now;
  const notes = { ...was.mainWas };
  for (const d of (now.damaged ?? []).filter(isEntry)) notes[d.path] ??= was.calendars[0].id;
  const kept = Object.entries(notes).filter(([, id]) => id !== now.calendars[0].id);
  return kept.length ? { ...rest, mainWas: Object.fromEntries(kept) } : rest;
}

/** The files of the project for the version history: with those that are damaged, as they are. So a version knows that something is missing in it. */
export const withDamaged = (p: Project, files: Record<string, string>) => (p.damaged ? { ...files, ...Object.fromEntries(p.damaged.map((d) => [d.path, d.text])) } : files);
