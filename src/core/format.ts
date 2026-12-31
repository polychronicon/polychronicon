// Project folder format.
//
//   MyWorld/
//     project.json         name, calendar, tag types, view settings
//     timeline.json        connections (with their notes) and manual placements
//     entries/*.md         one Markdown file per entry; metadata in a YAML header
//     novels/*.json        one file per novel: its name and its scenes and chapters in order
//     assets/              background images and (later) maps
//     .trash/              deleted entries are moved here, never destroyed
//
// Everything is plain text so it stays readable and diffable outside the app, and
// everything the app knows is written down so a project reopens exactly as it was.
// Unknown header keys are kept and written back untouched.

import { isSeq, parse as parseYaml, parseDocument, stringify as stringifyYaml } from 'yaml';
import { putAside, putBack } from './aside';
import { cleanCalendar, migrateV1Calendar } from './cal/migrate';
import { standardCalendar } from './cal/templates';
import type { CalendarMatch } from './cal/types';
import { type Conflict, copyOf, dated, readDate, sameContent, type Settled, takeOver, type Version } from './conflicts';
import { fileFor, holdsTwo, waitingIds, whyNoJson, wrongAt } from './damaged';
import { inCircles } from './graph';
import { defaultWorkspace, ENTRY_TYPES, readType, type WorkspaceState } from './model';
import { isFormat, isOldFormat } from './oldName';
import { takeOverPlaces } from './places';
import { isBlank, standsIn } from './synced';
import { type Aside, type Damaged, type Meant, type Entry, FORMAT_ID, FORMAT_VERSION, isTimeTag, type Link, makeId, type FreePos, type Room, type ManualPos, type Novel, type NovelItem, type Place, type Project, type Tag, VIEW_ZOOM } from './model';

export const PROJECT_FILE = 'project.json';
export const TIMELINE_FILE = 'timeline.json';
export const ENTRIES_DIR = 'entries';
export const NOVELS_DIR = 'novels';
export const ASSETS_DIR = 'assets';
export const TRASH_DIR = '.trash';

const NOVEL_FORMAT_ID = 'polychronicon-novel';
const NOVEL_FORMAT_VERSION = 1;

const KNOWN_KEYS = ['id', 'title', 'type', 'category', 'timeline', 'image', 'tags', 'created', 'updated'];

export type ExtraEntry = Entry & { extra?: Record<string, unknown> };

export function slugify(s: string, fallback = 'entry'): string {
  const slug = s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return slug || fallback;
}

export function entryPath(e: Entry): string {
  return `${ENTRIES_DIR}/${slugify(e.title)}--${e.id}.md`;
}

const isText = (v: unknown) => typeof v === 'string' && v !== '';

/**
 * The fields of a tag beside its type and value, in the order in which they are written, with what each can hold. Writing, reading and
 * what counts as damaged go by this list, and the type checker asks for a line here for each new field of a `Tag`.
 */
const TAG_FIELDS: Record<Exclude<keyof Tag, 'type' | 'value'>, (value: unknown, type: unknown) => boolean> = {
  calendar: isText,
  entry: isText,
  era: (v, type) => type === 'year' && isText(v),
  typed: (v, type) => type === 'year' && v === true,
};
const TAG_KEYS = Object.keys(TAG_FIELDS) as (keyof typeof TAG_FIELDS)[];

export function serializeEntry(e: ExtraEntry): string {
  const head: Record<string, unknown> = { id: e.id, title: e.title, type: e.type };
  if (e.category) head.category = e.category;
  if (e.hidden) head.timeline = 'hidden';
  if (e.image) head.image = e.image;
  head.tags = e.tags.map((t) => {
    const out: Record<string, unknown> = { type: t.type, value: t.value };
    for (const k of TAG_KEYS) if (TAG_FIELDS[k](t[k], t.type)) out[k] = t[k];
    return out;
  });
  head.created = e.created;
  head.updated = e.updated;
  if (e.extra) for (const [k, v] of Object.entries(e.extra)) if (!KNOWN_KEYS.includes(k)) head[k] = v;
  const yaml = stringifyYaml(head, { lineWidth: 0 });
  return `---\n${yaml}---\n${e.body}`;
}

const FRONT = /^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)/;

/** Some editors put a byte order mark at the start of a file. It is no part of the text. */
const withoutMark = (text: string) => text.replace(/^\uFEFF/, '');

/**
 * Why this item of the list of tags can't be read as a whole, or null. Whatever would be dropped, and so lost with the next save, counts.
 * A field with nothing in it loses nothing, and neither does `typed: false`.
 */
function wrongTag(t: unknown): string | null {
  const tag = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
  if (!['type', 'value'].every((k) => ['string', 'number'].includes(typeof tag[k]))) return '';
  for (const [k, v] of Object.entries(tag)) {
    if (k === 'type' || k === 'value') continue;
    const field = TAG_KEYS.find((x) => x === k);
    if (!field) return `a field that is not known here, “${k}”`;
    const nothing = v === null || v === '' || (field === 'typed' && v === false);
    if (!nothing && !TAG_FIELDS[field](v, tag.type)) return `something in “${k}” that can’t be there`;
  }
  return null;
}
const isTag = (t: unknown) => wrongTag(t) === null;

/** a field that the app knows, with something in it that it can't be */
const wrongField = (head: Record<string, unknown>) =>
  KNOWN_KEYS.find((k) => (k === 'tags' ? ![undefined, null, ''].includes(head.tags as string) && !(Array.isArray(head.tags) && head.tags.every(isTag)) : !!head[k] && typeof head[k] === 'object')) ??
  // the end of the header is gone, and a line further down was taken for it
  ['created', 'updated'].find((k) => typeof head[k] === 'string' && /^\d{4}-\d\d-\d\dT\S+\s+\S/.test(head[k] as string));

/** What is wrong with the list of tags, with the line where that item begins. */
function aboutTags(text: string, header: string, tags: unknown): string {
  const list = parseDocument(header).get('tags', true)!;
  const i = Array.isArray(tags) ? tags.findIndex((t) => !isTag(t)) : -1;
  const node = (isSeq(list) && i >= 0 ? list.items[i] : list) as { range: [number, number, number] };
  // the header starts in line 2 of the file
  const line = header.slice(0, node.range[0]).split('\n').length + 1;
  const what = i >= 0 ? wrongTag((tags as unknown[])[i]) : '';
  if (what) return `Its list of tags holds a tag with ${what}, in the tag that begins in line ${line}.`;
  const words = text.split(/\r?\n/)[line - 1].trim();
  return `Its list of tags holds something that is no tag, in line ${line}: “${words.length > 60 ? `${words.slice(0, 60)}…` : words}”. A tag has a type and a value.`;
}

/** the date in a header, as only the app writes it, and somewhere after it the line that ends the header */
const APP_HEADER = /^(?:created|updated): \d{4}-\d\d-\d\dT\d\d:.*$[\s\S]*^---\r?$/m;
const CUT = 'It is cut off inside its header, the lines at the top between two lines with ---.';

/** The fields and the text of an entry file. Ends with an error that says what is wrong when the file is damaged. */
function splitHeader(text: string, id: string): { head: Record<string, unknown>; body: string } {
  const m = FRONT.exec(text);
  // with nothing else below the header, it is what the app once made of an empty file (`holdsSomething`)
  if (text.includes('\0') && !(m && !m[1]?.includes('\0') && isBlank(text.slice(m[0].length))))
    throw new FormatError('It holds zero bytes, which are no text. It was damaged, or saved in another encoding than UTF-8.');
  if (!m) {
    const starts = text.replace(/\r/g, '').startsWith(`---\n${stringifyYaml({ id })}`);
    if (starts || APP_HEADER.test(text)) throw new FormatError(holdsTwo(text) ?? `The ${starts ? 'end' : 'start'} of its header is gone, a line with ---.`);
    return { head: {}, body: text };
  }
  if (!m[1]?.trim()) return { head: {}, body: text.slice(m[0].length) };
  let head: unknown;
  try {
    head = parseYaml(m[1]);
  } catch (err) {
    const line = (err as { linePos?: { line: number }[] }).linePos?.[0].line;
    throw new FormatError(holdsTwo(text) ?? (line ? wrongAt(text, line + 1, 'Its header, the lines at the top,') : `Its header can’t be read: ${(err as Error).message}`));
  }
  if (!head || typeof head !== 'object' || Array.isArray(head)) return { head: {}, body: text }; // only fields make a header
  const wrong = wrongField(head as Record<string, unknown>);
  if (wrong === 'tags') throw new FormatError(aboutTags(text, m[1], (head as Record<string, unknown>).tags));
  if (wrong) throw new FormatError(`The field “${wrong}” in its header holds something that can’t be there.`);
  return { head: head as Record<string, unknown>, body: text.slice(m[0].length) };
}

/** `time`: for a file that does not say when the entry was made or changed. Ends with a `FormatError` when the file is damaged. */
export function parseEntry(file: string, fallbackId: string, time = Date.now()): ExtraEntry {
  const text = withoutMark(file);
  const { head, body } = splitHeader(text, fallbackId);
  const str = (v: unknown, d = '') => (typeof v === 'string' ? v : v === undefined || v === null ? d : String(v));
  const tags: Tag[] = Array.isArray(head.tags)
    ? head.tags
        .filter((t) => t && typeof t === 'object')
        .map((t) => {
          const r = t as Record<string, unknown>;
          const tag: Tag = { type: str(r.type, 'tag'), value: str(r.value) };
          for (const k of TAG_KEYS) if (TAG_FIELDS[k](r[k], tag.type)) Object.assign(tag, { [k]: r[k] });
          return tag;
        })
    : [];
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(head)) if (!KNOWN_KEYS.includes(k)) extra[k] = v;
  const now = new Date(time).toISOString();
  const e: ExtraEntry = {
    id: str(head.id, fallbackId) || fallbackId,
    title: str(head.title, 'Untitled'),
    type: readType(head.type),
    tags,
    body,
    created: str(head.created, now),
    updated: str(head.updated, now),
  };
  if (typeof head.image === 'string' && head.image) e.image = head.image;
  if (str(head.category).trim()) e.category = str(head.category);
  if (head.timeline === 'hidden') e.hidden = true;
  if (Object.keys(extra).length) e.extra = extra;
  return e;
}

/** blank paragraphs (&nbsp;), empty list items and scene breaks are not text */
const hasText = (body: string) => !isBlank(body.replace(/&nbsp;/g, ' ').replace(/^(?:[\s>#*+-]|\d{1,3}\.(?=\s|$))+/gm, ''));

const CUT_HEADER = /^---\n(?:(?:[\w-]+:| ).*\n)*(?:(?:[\w-]+:| ).*|[\w-]*)$/;

/**
 * Is this empty, or cut off inside the header, as a sync or a crash can leave a file? The app writes the id first, the same as in
 * the file name. So a text that somebody wrote by hand is never taken for a header that was cut off.
 */
export function isUnfinished(text: string, id?: string): boolean {
  const t = withoutMark(text).replace(/[\r\0]/g, '');
  if (isBlank(t)) return true;
  if (!id || t[0] !== '-' || FRONT.test(t)) return false;
  const start = `---\n${stringifyYaml({ id })}`;
  return start.startsWith(t) || (t.startsWith(start) && CUT_HEADER.test(t));
}

const isEntryFile = (path: string) => path.startsWith(ENTRIES_DIR + '/') && path.endsWith('.md');
const idInName = (path: string) => path.match(/--([^/]+)\.md$/)?.[1];
/** the id of an entry whose file does not say it */
const idFromName = (path: string) => idInName(path) ?? path.slice(ENTRIES_DIR.length + 1, -3);
/** By the path of a file: the calendar that its dates without the name of one belong to, when that is no longer the main one (`noteMain`). */
type Notes = Record<string, string>;
function notesIn(proj: { mainWas?: unknown } | null | undefined): Notes {
  const notes = proj?.mainWas;
  return notes && typeof notes === 'object' ? Object.fromEntries(Object.entries(notes).filter((x): x is [string, string] => typeof x[1] === 'string')) : {};
}

/** The entry in a file. Ends with a `FormatError` when the file is damaged, also when it is empty or cut off in its header: it can still be on its way. */
export function readEntry(path: string, text: string, time?: number, notes: Notes = {}): ExtraEntry {
  if (isUnfinished(text, idInName(path))) throw new FormatError(isBlank(withoutMark(text)) ? 'It is empty.' : CUT);
  const e = parseEntry(text, idFromName(path), time);
  const main = notes[path];
  return main ? { ...e, tags: e.tags.map((t) => (isTimeTag(t) && !t.calendar ? { ...t, calendar: main } : t)) } : e;
}

/** Is there a text, or a title or another detail? If not, it is what the app once made of an empty file. */
const holdsSomething = (e: ExtraEntry) =>
  (hasText(e.body) && !isUnfinished(e.body, e.id)) || e.title !== 'Untitled' || !!(e.tags.length || e.image || e.category || e.extra);

/** The id in a damaged file, or else the one in its name. */
const idInDamaged = (path: string, text: string) => (isEntryFile(path) ? (ID_LINE.exec(withoutMark(text))?.[1] ?? idFromName(path)) : (/--([^/]+)\.json$/.exec(path)?.[1] ?? ''));

/** the first line of a header, as the app writes it. A word that YAML does not read as a text is left to YAML. */
const ID_LINE = /^---\r?\nid: (?!(?:null|true|false)\r?\n)([a-z][\w-]*)\r?\n/i;

/** The id of the entry in a file. Reading the whole header takes long, and is seldom needed for this. */
export function idOfFile(path: string, file: string): string {
  const text = withoutMark(file);
  return (FRONT.test(text) && ID_LINE.exec(text)?.[1]) || parseEntry(text, idFromName(path)).id;
}

/** the same; null: the file is damaged */
function idIfRead(path: string, file: string): string | null {
  try {
    return idOfFile(path, file);
  } catch {
    return null;
  }
}

function jsonOr<T>(text: string | undefined, other: T) {
  try {
    return JSON.parse(text!);
  } catch {
    return other;
  }
}

/**
 * The entries for which there is more than one file. Those that are damaged do not count. `versions`: the files that hold something and are not the same; more than
 * one: somebody has to choose. `spare`: files that hold nothing, or the same as one of the versions.
 * The first version is the one under the name that the app gives it, or else the last one that was changed.
 * `times`: when the files were changed, as far as that is known
 */
export function findVersions(files: Record<string, string>, times: Record<string, number> = {}): (Conflict & { spare: string[] })[] {
  const byId = new Map<string, string[]>();
  for (const [path, text] of Object.entries(files)) {
    if (!isEntryFile(path) || isUnfinished(text, idInName(path))) continue;
    const id = idIfRead(path, text);
    if (id !== null) byId.set(id, [...(byId.get(id) ?? []), path]);
  }
  let notes: Notes | null = null;
  const isRead = (path: string) => {
    try {
      return !!readEntry(path, files[path]);
    } catch {
      return false; // it is no version, and is left as it is
    }
  };
  // reading every file takes long, so only those of which there can be two are read
  const several = [...byId].filter(([, paths]) => paths.length > 1).map(([id, paths]) => [id, paths.filter(isRead)] as const);
  return several.filter(([, paths]) => paths.length > 1).map(([id, paths]) => {
    notes ??= notesIn(jsonOr(files[PROJECT_FILE], null));
    const read = paths.map((path) => {
      const entry = readEntry(path, files[path], undefined, notes!);
      const says = readDate(parseEntry(files[path], id, 0).updated) || null; // 0: the file does not say
      return { entry, path, says, modified: times[path] ?? null, own: entryPath(entry).toLowerCase() === path.toLowerCase() };
    });
    read.sort((a, b) => +b.own - +a.own || (b.says ?? 0) - (a.says ?? 0));
    const something = read.filter((x) => holdsSomething(x.entry));
    const kept: typeof read = [];
    for (const x of something.length ? something : read.slice(0, 1)) if (!kept.some((y) => sameContent(x.entry, y.entry))) kept.push(x);
    const own = new Set(kept.filter((x) => x.own).map((x) => x.path));
    const versions = dated(kept).sort((a, b) => +own.has(b.path!) - +own.has(a.path!) || (b.date ?? 0) - (a.date ?? 0));
    return { id, versions, spare: paths.filter((path) => !versions.some((v) => v.path === path)) };
  });
}

/** the entries of which somebody has to choose a version before the project can open */
export const findConflicts = (files: Record<string, string>, times?: Record<string, number>): Conflict[] =>
  findVersions(files, times).flatMap(({ id, versions }) => (versions.length > 1 ? [{ id, versions }] : []));

export function novelPath(n: Novel): string {
  return `${NOVELS_DIR}/${slugify(n.name, 'novel')}--${n.id}.json`;
}

export function serializeNovel(n: Novel): string {
  return JSON.stringify({ format: NOVEL_FORMAT_ID, version: NOVEL_FORMAT_VERSION, id: n.id, name: n.name, contents: n.contents }, null, 2) + '\n';
}

/** Reads one novel. Ends with a `FormatError` when the file is damaged, also when it holds an item that is not known here, because saving the novel would lose it. */
function parseNovel(text: string): Novel {
  let n: Record<string, any>;
  try {
    n = JSON.parse(text);
  } catch (err) {
    throw new FormatError(whyNoJson(text, err));
  }
  if (!isFormat(n?.format, NOVEL_FORMAT_ID)) throw new FormatError('It is not a novel of this app.');
  if (typeof n.version === 'number' && n.version > NOVEL_FORMAT_VERSION) throw new FormatError('It was saved by a newer version of the app.');
  if (typeof n.name !== 'string' || !Array.isArray(n.contents)) throw new FormatError('Its name or its contents are missing.');
  const contents: NovelItem[] = [];
  const seen = new Set<string>();
  for (const item of n.contents) {
    const keys = item && typeof item === 'object' ? Object.keys(item).sort().join() : '';
    if (keys === 'scene' && typeof item.scene === 'string') {
      // a page can't hold two copies of one text, so only the first place counts
      if (!seen.has(item.scene)) contents.push({ scene: item.scene });
      seen.add(item.scene);
    } else if (keys === 'chapter,title' && typeof item.chapter === 'string' && typeof item.title === 'string') {
      const chapter = seen.has(item.chapter) ? makeId('c') : item.chapter;
      contents.push({ chapter, title: item.title });
      seen.add(chapter);
    } else throw new FormatError(`It holds an item that this version of the app does not know: ${JSON.stringify(item).slice(0, 80)}.`);
  }
  return { id: typeof n.id === 'string' ? n.id : '', name: n.name, contents };
}

const isNovelFile = (path: string) => path.startsWith(NOVELS_DIR + '/') && path.endsWith('.json');

function parseNovels(files: Record<string, string>, onDamaged: (path: string, err: unknown) => void): { path: string; novel: Novel }[] {
  const read = Object.keys(files).filter(isNovelFile).sort().flatMap((path) => {
    try {
      return [{ path, novel: parseNovel(files[path]) }];
    } catch (err) {
      onDamaged(path, err);
      return [];
    }
  });
  // Two files with one id come from copying a file by hand: the one that is still named after its id keeps it. Ids that
  // differ only in capitals count as the same, because Windows and macOS see their file names as the same.
  const named = (x: (typeof read)[number]) => x.path === novelPath(x.novel);
  const used = new Set<string>();
  for (const { novel } of [...read.filter(named), ...read.filter((x) => !named(x))]) {
    if (!/^[A-Za-z0-9_-]+$/.test(novel.id) || used.has(novel.id.toLowerCase())) novel.id = makeId('n');
    used.add(novel.id.toLowerCase());
  }
  return read;
}

const linkId = (l: Link) => l.id;
const placeId = ([id]: [string, unknown]) => id;

/** The files of the project. None of them has the name of a damaged one. */
export function serializeProject(p: Project): Record<string, string> {
  const files: Record<string, string> = {};
  const { aside } = p;
  const links = putBack(p.links, aside?.links, linkId);
  const manual = Object.fromEntries(putBack(Object.entries(p.manual), aside?.manual, placeId));
  const free = p.free && Object.fromEntries(putBack(Object.entries(p.free), aside?.free, placeId));
  files[PROJECT_FILE] =
    JSON.stringify(
      {
        format: FORMAT_ID,
        version: FORMAT_VERSION,
        name: p.name,
        // written in one canonical shape, so reopening and saving never reorders anything
        calendars: p.calendars.map(cleanCalendar),
        matches: p.matches,
        tagTypes: p.tagTypes,
        tagColors: p.tagColors,
        typeDefaults: p.typeDefaults,
        categories: p.categories,
        ...(p.meant?.length ? { meant: p.meant } : {}),
        ...(p.mainWas ? { mainWas: p.mainWas } : {}),
        view: {
          pxPerDay: p.view.pxPerDay,
          ...(p.view.zoom === undefined ? {} : { zoom: p.view.zoom }),
          ...(p.view.autoLayout ? { arrange: true } : {}),
          scaleMode: p.view.scaleMode,
          ...(p.view.chosen ? { chosen: p.view.chosen } : {}),
          axisAlign: p.view.axisAlign,
          ...(p.view.free ? { free: true } : {}),
          ...(p.view.hideLine ? { hideLine: true } : {}),
          ...(p.view.lineAt ? { lineAt: p.view.lineAt } : {}),
          workspace: workspaceInFile(p),
          calendar: p.view.calendar,
          ...(p.view.prevCalendar ? { prevCalendar: p.view.prevCalendar } : {}),
        },
      },
      null,
      2,
    ) + '\n';
  files[TIMELINE_FILE] =
    JSON.stringify({ format: FORMAT_ID, version: FORMAT_VERSION, links, manual, ...(free ? { free } : {}), ...(p.room ? { room: p.room } : {}) }, null, 2) + '\n';
  for (const e of Object.values(p.entries)) files[fileFor(p.damaged, entryPath(e))] = serializeEntry(e);
  for (const n of p.novels) files[fileFor(p.damaged, novelPath(n))] = serializeNovel(n);
  return files;
}

export class FormatError extends Error {}

/** `unreadable`: why the system could not read a file, by its path. A damaged file of an entry or a novel is in `Project.damaged`; the project can't do without the other two. */
export function parseProject(files: Record<string, string>, unreadable: Record<string, string> = {}): Project {
  for (const path of [PROJECT_FILE, TIMELINE_FILE]) if (unreadable[path]) throw new FormatError(`${path} could not be read. ${unreadable[path]}`);
  const projText = files[PROJECT_FILE];
  if (projText === undefined) throw new FormatError('This folder has no project.json, so it is not a project.');
  let proj: Record<string, any>;
  try {
    proj = JSON.parse(projText);
  } catch (err) {
    throw new FormatError(`project.json could not be read. ${whyNoJson(projText, err)}`);
  }
  if (!isFormat(proj?.format, FORMAT_ID)) throw new FormatError('project.json does not belong to this app.');
  if (typeof proj.version === 'number' && proj.version > FORMAT_VERSION)
    throw new FormatError('This project was saved by a newer version of the app.');

  let tl: Record<string, any> = { links: [], manual: {} };
  if (files[TIMELINE_FILE] !== undefined) {
    try {
      tl = JSON.parse(files[TIMELINE_FILE]);
    } catch (err) {
      throw new FormatError(`timeline.json could not be read. ${whyNoJson(files[TIMELINE_FILE], err)}`);
    }
    // the next save would write down that there are none
    const wrong = !tl || typeof tl !== 'object' || !Array.isArray(tl.links ?? []) || typeof (tl.manual ?? {}) !== 'object';
    if (wrong) throw new FormatError('timeline.json could not be read. It does not hold the connections and places of a project.');
  }

  const damaged: Damaged[] = [];
  const isDamaged = (path: string, err: unknown) => {
    if (!(err instanceof FormatError)) throw err;
    damaged.push({ path, id: idInDamaged(path, files[path]), reason: err.message, text: files[path] });
  };
  for (const [path, reason] of Object.entries(unreadable))
    if (isEntryFile(path) || isNovelFile(path)) damaged.push({ path, id: idInDamaged(path, ''), reason, text: '' });

  const entries: Record<string, Entry> = {};
  const from = new Map<string, string>(); // the file of each entry and novel, by the name that it would have
  const notes = notesIn(proj);
  let time = Date.now();
  for (const [path, text] of Object.entries(files)) {
    if (!isEntryFile(path)) continue;
    try {
      const e = readEntry(path, text, time++, notes); // a thousandth of a second apart, so that they keep their order
      entries[e.id] = e;
      from.set(entryPath(e).toLowerCase(), path);
      delete notes[path];
    } catch (err) {
      isDamaged(path, err);
    }
  }

  // An entry whose file is missing can come back, so what belongs to it is set aside, not dropped.
  const there = (l: any) => !!entries[l.source] && !!entries[l.target];
  const readable = (l: any) => [l.id, l.source, l.target].every((x) => typeof x === 'string' && x !== '');
  const allLinks: Link[] = Array.isArray(tl.links)
    ? tl.links
        .filter((l: any) => l && (there(l) || readable(l)))
        .map((l: any) => ({ id: String(l.id), source: String(l.source), target: String(l.target), note: typeof l.note === 'string' ? l.note : '' }))
    : [];
  const circles = inCircles(Object.keys(entries), allLinks.filter(there));
  const links = putAside(allLinks, (l) => there(l) && !circles.has(l), linkId);
  const allPlaces = Object.entries((tl.manual && typeof tl.manual === 'object' ? tl.manual : {}) as Record<string, any>)
    .filter(([, m]) => typeof m?.tDay === 'number' && typeof m?.lane === 'number')
    .map(([id, m]): [string, ManualPos] => [
      id,
      { tDay: m.tDay, ...(typeof m.dx === 'number' ? { dx: m.dx } : {}), lane: m.lane, ...(m.pinned === true ? { pinned: true } : {}), ...(m.offDate === true ? { offDate: true } : {}) },
    ]);
  const manual = putAside(allPlaces, ([id]) => !!entries[id], placeId);
  const freePlaces = tl.free && typeof tl.free === 'object' ? Object.entries(tl.free as Record<string, any>) : null;
  const free =
    freePlaces &&
    putAside(
      freePlaces.filter(([, q]) => Number.isFinite(q?.x) && Number.isFinite(q?.y)).map(([id, q]): [string, FreePos] => [id, { x: q.x, y: q.y }]),
      ([id]) => !!entries[id],
      placeId,
    );

  const novelFiles = parseNovels(files, isDamaged);
  const novels = novelFiles.map((x) => x.novel);
  for (const { path, novel } of novelFiles) from.set(novelPath(novel).toLowerCase(), path);
  damaged.sort((a, b) => (a.path < b.path ? -1 : 1));
  for (const d of damaged) {
    const beside = from.get(d.path.toLowerCase());
    if (beside) d.beside = beside;
  }
  const workspace = parseWorkspace(proj.view?.workspace, (id) => !!entries[id], novels);
  const inFile = parseWorkspace(proj.view?.workspace, () => true, novels).panes;
  const aside: Aside = { links: links.aside, manual: manual.aside, ...(free?.aside.length ? { free: free.aside } : {}) };
  if (files[TIMELINE_FILE] === undefined) aside.noTimeline = true;
  if (inFile.some((x, i) => x.tabs.length !== workspace.panes[i].tabs.length)) aside.tabs = { shown: workspace.panes, inFile };
  if (damaged.some((d) => isNovelFile(d.path))) aside.novels = novelsAside(proj.view?.workspace, novels);

  // calendars: version 1 had a single `calendar`
  let calendars = Array.isArray(proj.calendars) ? proj.calendars.filter((c: unknown) => c && typeof c === 'object').map(cleanCalendar) : [];
  if (!calendars.length) calendars = proj.calendar ? [migrateV1Calendar(proj.calendar)] : [standardCalendar()];
  const ids = new Set<string>();
  for (const c of calendars) {
    while (ids.has(c.id)) c.id += '_';
    ids.add(c.id);
  }
  const matches: CalendarMatch[] = Array.isArray(proj.matches)
    ? proj.matches
        .filter((m: any) => m && ids.has(m.a) && ids.has(m.b))
        .map((m: any) => ({
          id: String(m.id),
          a: String(m.a),
          b: String(m.b),
          kind: m.kind === 'event' ? 'event' : 'dates',
          ...(m.aDate ? { aDate: { year: Math.floor(+m.aDate.year || 0), item: Math.floor(+m.aDate.item || 0), day: Math.floor(+m.aDate.day || 1) } } : {}),
          ...(m.bDate ? { bDate: { year: Math.floor(+m.bDate.year || 0), item: Math.floor(+m.bDate.item || 0), day: Math.floor(+m.bDate.day || 1) } } : {}),
          ...(typeof m.aCount === 'number' ? { aCount: Math.floor(m.aCount) } : {}),
          ...(typeof m.bCount === 'number' ? { bCount: Math.floor(m.bCount) } : {}),
          ...(typeof m.entry === 'string' ? { entry: m.entry } : {}),
        }))
    : [];
  const viewCal = typeof proj.view?.calendar === 'string' && ids.has(proj.view.calendar) ? proj.view.calendar : calendars[0].id;
  const prevCal = typeof proj.view?.prevCalendar === 'string' && ids.has(proj.view.prevCalendar) ? proj.view.prevCalendar : undefined;

  const isText = (x: unknown) => typeof x === 'string';
  const meant: Meant[] = Array.isArray(proj.meant) ? proj.meant.filter((m: any) => isText(m?.kind) && [m.on, m.words].every((x) => Array.isArray(x) && x.every(isText))) : [];

  const project: Project = {
    name: typeof proj.name === 'string' ? proj.name : 'Untitled project',
    calendars,
    matches,
    tagTypes: Array.isArray(proj.tagTypes) ? proj.tagTypes.map(String) : [],
    tagColors:
      proj.tagColors && typeof proj.tagColors === 'object'
        ? Object.fromEntries(Object.entries(proj.tagColors).filter(([, v]) => typeof v === 'string')) as Record<string, string>
        : {},
    typeDefaults: parseTypeDefaults(proj.typeDefaults),
    categories: [
      ...new Set([
        ...(Array.isArray(proj.categories) ? proj.categories.map(String).filter((c: string) => c.trim()) : []),
        // a category used in an entry file but missing from the list is kept, not dropped
        ...Object.values(entries).flatMap((e) => (e.category ? [e.category] : [])),
      ]),
    ],
    entries,
    links: links.shown,
    manual: Object.fromEntries(manual.shown),
    ...(free ? { free: Object.fromEntries(free.shown) } : {}),
    ...(Array.isArray(tl.room) ? { room: tl.room as Room[] } : {}), // a line that means nothing asks for nothing (`isRoom`), and stays
    ...(meant.length ? { meant } : {}),
    ...(Object.keys(notes).length ? { mainWas: notes } : {}),
    ...(damaged.length ? { damaged } : {}),
    ...(aside.links.length || aside.manual.length || aside.free || aside.tabs || aside.noTimeline || aside.novels ? { aside } : {}),
    novels,
    view: {
      pxPerDay: typeof proj.view?.pxPerDay === 'number' && proj.view.pxPerDay > 0 ? proj.view.pxPerDay : 0.5,
      ...(Number.isFinite(proj.view?.zoom) && proj.view.zoom > 0 ? { zoom: Math.min(VIEW_ZOOM.max, Math.max(VIEW_ZOOM.min, proj.view.zoom)) } : {}),
      autoLayout: proj.view?.arrange === true,
      ...(proj.view?.free === true ? { free: true as const } : {}),
      ...(proj.view?.hideLine === true ? { hideLine: true as const } : {}),
      ...(Number.isFinite(proj.view?.lineAt) && proj.view.lineAt ? { lineAt: proj.view.lineAt } : {}),
      scaleMode: proj.view?.scaleMode === 'true' || proj.view?.scaleMode === 'room' ? proj.view.scaleMode : 'compact',
      ...(standsIn(proj.view) ? { chosen: proj.view.chosen } : {}),
      axisAlign: proj.view?.axisAlign === 'top' || proj.view?.axisAlign === 'bottom' ? proj.view.axisAlign : 'middle',
      workspace,
      calendar: viewCal,
      ...(prevCal ? { prevCalendar: prevCal } : {}),
    },
  };
  // Up to 1.0.1 `autoLayout` was in every file, on or off. That it is on says nothing: it was so from the start.
  const before = proj.view?.arrange === undefined && (typeof proj.view?.autoLayout === 'boolean' || !(proj.version >= FORMAT_VERSION));
  return before && !aside.noTimeline ? takeOverPlaces(project, proj.view?.autoLayout !== false) : project;
}

/** What `openProject` makes of the files in a folder. */
export interface Opened {
  project: Project;
  /** the files that the next save is compared with, so what is not in there is never changed or removed */
  known: Record<string, string>;
  /** the files are not as the app writes them, for example after a change by hand, so the first save does that */
  differs: boolean;
  /** texts that nobody kept, in files that the first save writes over: a copy of them goes to `.trash` */
  dropped: Record<string, string>;
}

/**
 * A project from the files in its folder. `settled`: the answers for all that `findConflicts` found.
 * Of each entry one file is used. The others are in `known`, so the first save moves them to `.trash`.
 */
export function openProject(files: Record<string, string>, settled: Settled[] = [], unreadable: Record<string, string> = {}): Opened {
  const used = { ...files };
  const copies: Record<string, string> = {};
  const chosen: string[] = [];
  const left: string[] = [];
  for (const { id, versions, spare } of findVersions(files)) {
    const answer = settled.find((x) => x.conflict.id === id);
    if (versions.length > 1 && !answer) throw new Error(`There are ${versions.length} versions of ${versions[0].path}, and none was chosen.`);
    const from: Version[] = answer?.conflict.versions ?? versions;
    const kept = from[answer && answer.choice !== 'all' ? answer.choice : 0];
    for (const path of [...versions.map((v) => v.path!), ...spare]) if (path !== kept.path) delete used[path];
    left.push(...versions.map((v) => v.path!).filter((path) => path !== kept.path));
    if (answer) chosen.push(id);
    if (answer?.choice === 'all')
      from.slice(1).forEach((v, i) => {
        const copy = copyOf(v.entry, i + 1);
        copies[entryPath(copy)] = serializeEntry(copy);
      });
  }
  let project = parseProject({ ...used, ...copies }, unreadable);
  for (const id of chosen) project = takeOver(project, project.entries[id]);
  const canonical = serializeProject(project);
  // Windows and macOS take a name that differs only in capitals for the same file
  const names = new Map(Object.keys(canonical).map((k) => [k.toLowerCase(), k]));
  const nameOf = (k: string) => (names.has(k.toLowerCase()) && !(names.get(k.toLowerCase())! in files) ? names.get(k.toLowerCase())! : k);
  // A timeline.json that is not there can still be on its way, so an empty one is not written in its place. The first connection or placing writes it.
  const known: Record<string, string> = { [TIMELINE_FILE]: canonical[TIMELINE_FILE] };
  // what is damaged is not known, so no save changes it or takes it away
  const damaged = new Set(project.damaged?.map((d) => d.path));
  for (const [k, text] of Object.entries(files)) if (!damaged.has(k)) known[nameOf(k)] = text;
  const differs = Object.keys(canonical).some((k) => known[k] !== canonical[k]);
  const dropped = Object.fromEntries(left.map((k) => [nameOf(k), files[k]] as const).filter(([k]) => k in canonical));
  return { project, known, differs, dropped };
}

/** An entry file that is not as the app last read or wrote it. */
export interface Found {
  text: string;
  /** when the system says that it was changed */
  modified: number;
}

/**
 * What to do with entry files that changed on disk while the project was open. `known`: the files as the app last read or wrote them.
 * `conflicts`: somebody has to choose; the first version is the one in the app. `deleted`: titles of entries that were deleted in the app.
 * Nothing to ask: a file that is empty or cut off, that holds nothing, or that says the same. The app's version goes over it.
 */
export function findChanged(p: Project, known: Record<string, string>, changed: Record<string, Found>): { conflicts: Conflict[]; deleted: string[] } {
  const paths = new Map(Object.values(p.entries).map((e) => [fileFor(p.damaged, entryPath(e)), e.id]));
  const byId = new Map<string, Parameters<typeof dated>[0]>();
  const deleted: string[] = [];
  for (const [path, { text, modified }] of Object.entries(changed)) {
    const id = paths.get(path) ?? idOfFile(path, known[path]);
    if (isUnfinished(text, id)) continue;
    const mine: ExtraEntry | undefined = p.entries[id];
    if (!mine) {
      deleted.push(parseEntry(known[path], id).title);
      continue;
    }
    let entry: ExtraEntry;
    let says: number | null = null;
    try {
      entry = { ...parseEntry(text, id), id };
      says = readDate(parseEntry(text, id, 0).updated) || null;
    } catch {
      entry = { ...mine, body: text }; // a header that can't be read: all of the file is shown as text
    }
    const versions = byId.get(id) ?? [{ entry: mine, path: null, says: readDate(mine.updated), modified: Date.now() }];
    if (holdsSomething(entry) && !versions.some((v) => sameContent(v.entry, entry))) versions.push({ entry, path, says, modified });
    byId.set(id, versions);
  }
  return { conflicts: [...byId].flatMap(([id, versions]) => (versions.length > 1 ? [{ id, versions: dated(versions) }] : [])), deleted };
}

/** Was any of these files saved under the old name of the app? Only for files that `parseProject` could read. */
export const savedUnderOldName = (files: Record<string, string>) =>
  Object.entries(files).some(([k, text]) => {
    const format = k.endsWith('.json') ? JSON.parse(text)?.format : null;
    return isOldFormat(format, FORMAT_ID) || isOldFormat(format, NOVEL_FORMAT_ID);
  });

/** Was the project saved by an older version of the app? Only for files that `parseProject` could read. */
export const savedByOlderVersion = (files: Record<string, string>) => !(JSON.parse(files[PROJECT_FILE]).version >= FORMAT_VERSION);

const clampRatio = (v: unknown) => (typeof v === 'number' && v >= 0.15 && v <= 0.85 ? v : 0.5);

/** Only the places that can be gone back to: the novel is there, and the scene or chapter is still in it. Read and written alike, so that opening a project changes no file. */
function withPlaces({ places, ...w }: WorkspaceState, novels: Novel[]): WorkspaceState {
  const kept = Object.entries(places ?? {}).flatMap(([id, x]): [string, Place][] => {
    const there = novels.find((n) => n.id === id)?.contents.some((y) => ('scene' in y ? y.scene : y.chapter) === x?.item);
    return there && Number.isInteger(x.at) && x.at >= 0 ? [[id, { item: x.item, at: x.at }]] : [];
  });
  return kept.length ? { ...w, places: Object.fromEntries(kept) } : w;
}

/** What `workspace` says about novels that are not there, because a file of one is damaged. */
function novelsAside(w: any, novels: Novel[]): NonNullable<Aside['novels']> {
  const isThere = (id: unknown) => novels.some((n) => n.id === id);
  const all = Object.entries((w?.places && typeof w.places === 'object' ? w.places : {}) as Record<string, any>).flatMap(([id, x]): [string, Place][] =>
    typeof x?.item === 'string' && Number.isInteger(x.at) && x.at >= 0 ? [[id, { item: x.item, at: x.at }]] : [],
  );
  const last = typeof w?.novel === 'string' && !isThere(w.novel) ? { novel: w.novel, ...(typeof w.novelScene === 'string' ? { novelScene: w.novelScene } : {}) } : undefined;
  return { places: putAside(all, ([id]) => isThere(id), placeId).aside, ...(last ? { last } : {}) };
}

/** The workspace for the file: with what is set aside, and always in one order, so that opening a project changes no file. */
function workspaceInFile(p: Project): WorkspaceState {
  const { tabs, novels } = p.aside ?? {};
  const now = p.view.workspace.places ?? {};
  const all = putBack(Object.entries(now), novels?.places.filter(({ item: [id] }) => !(id in now)), placeId);
  const { novel, novelScene, places: _, ...w } = p.view.workspace;
  // a novel can be there again, from the version history
  const isThere = (id: string) => p.novels.some((n) => n.id === id);
  const valid = withPlaces({ ...p.view.workspace, places: Object.fromEntries(all) }, p.novels).places ?? {};
  const places = Object.fromEntries(all.flatMap(([id, x]): [string, Place][] => (valid[id] ? [[id, valid[id]]] : novels && !isThere(id) && !(id in now) ? [[id, x]] : [])));
  const last = novel === undefined ? novels?.last : { novel, novelScene };
  let { panes } = w;
  if (tabs?.shown === panes) panes = tabs.inFile;
  else if (tabs) {
    // other tabs are open now; those of a damaged entry wait
    const waits = waitingIds(p);
    const id = (x: string) => x;
    panes = panes.map((pane, i) => {
      const aside = putAside(tabs.inFile[i].tabs, (x) => tabs.shown[i].tabs.includes(x), id).aside.filter((x) => waits.has(x.item));
      if (!aside.length) return pane;
      const all = putBack(pane.tabs, aside, id);
      return { tabs: all, active: pane.active ?? all[0] };
    });
  }
  return {
    ...w,
    panes,
    ...(last?.novel !== undefined ? { novel: last.novel } : {}),
    ...(last?.novelScene !== undefined ? { novelScene: last.novelScene } : {}),
    ...(Object.keys(places).length ? { places } : {}), // last, as it always was
  };
}

function parseWorkspace(w: any, isThere: (id: string) => boolean, novels: Novel[]): WorkspaceState {
  const d = defaultWorkspace();
  if (!w || typeof w !== 'object') return d;
  const panes = d.panes.map((empty, i) => {
    const p = Array.isArray(w.panes) ? w.panes[i] : null;
    if (!p || !Array.isArray(p.tabs)) return empty;
    const tabs = p.tabs.map(String).filter(isThere);
    const active = typeof p.active === 'string' && tabs.includes(p.active) ? p.active : tabs[0] ?? null;
    return { tabs, active };
  });
  // when the last novel is gone, or the scene is no longer in it, there is nothing to go back to
  const novel = novels.find((n) => n.id === w.novel);
  const inNovel = novel?.contents.some((x) => 'scene' in x && x.scene === w.novelScene);
  const { places } = withPlaces({ ...d, places: w.places }, novels);
  return {
    mode: w.mode === 'write' || w.mode === 'novel' ? w.mode : 'timeline',
    layout: ['single', 'columns', 'rows', 'grid'].includes(w.layout) ? w.layout : 'single',
    panes,
    focused: Number.isInteger(w.focused) && w.focused >= 0 && w.focused < 4 ? w.focused : 0,
    split: { x: clampRatio(w.split?.x), y: clampRatio(w.split?.y) },
    sidebar: w.sidebar !== false,
    details: w.details !== false,
    listGroup: typeof w.listGroup === 'string' && /^(category|era|type|none|tag:.+)$/.test(w.listGroup) ? w.listGroup : 'category',
    collapsed: Array.isArray(w.collapsed) ? w.collapsed.map(String).filter((k: string) => k !== 'type:bible') : [],
    timelineList: w.timelineList === true,
    ...(novel ? { novel: novel.id } : {}),
    ...(places ? { places } : {}),
    ...(inNovel ? { novelScene: w.novelScene } : {}),
  };
}

/**
 * Which files changed between two serialized snapshots. New files come first: when text moves to a new file and the
 * save is cut short, the text is then there twice instead of missing.
 */
export function diffFiles(prev: Record<string, string>, next: Record<string, string>) {
  const write: Record<string, string> = {};
  const remove: string[] = [];
  for (const [k, v] of Object.entries(next)) if (!(k in prev)) write[k] = v;
  for (const [k, v] of Object.entries(next)) if (k in prev && prev[k] !== v) write[k] = v;
  for (const k of Object.keys(prev)) if (!(k in next)) remove.push(k);
  return { write, remove };
}

/**
 * Entry files to copy to `.trash` before a save. When the save leaves an entry empty that had text, this returns the
 * previous files of every entry it changes: one key press after "Select all" can empty many entries at once.
 * (A renamed entry's old file is removed by the save, and removed files go to `.trash` anyway.)
 */
export function rescueFiles(prev: Record<string, string>, write: Record<string, string>): Record<string, string> {
  const isEntry = (k: string) => k.startsWith(`${ENTRIES_DIR}/`);
  const textIn = (file: string) => hasText(file.replace(FRONT, ''));
  const idOf = (k: string) => k.slice(k.lastIndexOf('--'));
  const changed = Object.keys(write).filter(isEntry);
  const emptied = changed.filter((k) => !textIn(write[k])).map(idOf);
  if (!Object.keys(prev).some((k) => isEntry(k) && emptied.includes(idOf(k)) && textIn(prev[k]))) return {};
  return Object.fromEntries(changed.filter((k) => k in prev).map((k) => [k, prev[k]]));
}

function parseTypeDefaults(v: unknown): Project['typeDefaults'] {
  const out: Project['typeDefaults'] = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, d] of Object.entries(v as Record<string, unknown>)) {
    const type = ENTRY_TYPES.find((t) => t.id === k)?.id;
    if (type && d && typeof d === 'object') out[type] = { timeline: (d as { timeline?: unknown }).timeline !== false };
  }
  return out;
}
