// The page sync: compares the novel page as it was at the last sync with the page as it is now, and passes the difference
// to the project. It is the only place where the page reaches the project. It has to run before every undo and redo on the
// page, and before every command that changes the list of scenes or chapters. Otherwise text can end up in the wrong file.

import type { Node as PMNode } from '@tiptap/pm/model';
import { canSetDay } from './graph';
import { type Entry, isTimeTag, type Novel, type Project, type Tag } from './model';
import { insertScenes, removeFromNovels, secondHalf, splitEntry, undoSplit } from './novel';
import { contentsOf, type Made, type Page, sceneToMarkdown, toScene } from './novelDoc';
import { dayOfFn, deleteEntry, graphOf, nameOfFn, typedEntry, updateEntry } from './ops';

/** A scene whose creation was undone: its entry as it was then, and the item it followed in each novel (null = the start). */
export interface Undone {
  entry: Entry;
  places: { novel: string; after: string | null }[];
}
/** by scene id, kept for a redo */
export type Memory = Map<string, Undone>;

/**
 * A second half whose split was redone while its own date no longer fits, because the date of the first half or of a scene
 * around it was changed after the undo. It has the first half's date for now, which always fits. The writer has to
 * choose its date before going on. `was`: its own date.
 */
export interface DateConflict {
  id: string;
  splitFrom: string;
  was: Tag[];
  reason: string;
}

function placesOf(novels: Novel[], id: string): Undone['places'] {
  return novels.flatMap(({ id: novel, contents }) => {
    const i = contents.findIndex((x) => 'scene' in x && x.scene === id);
    if (i < 0) return [];
    const before = contents[i - 1];
    return [{ novel, after: !before ? null : 'scene' in before ? before.scene : before.chapter }];
  });
}

function putBack(novels: Novel[], id: string, places: Undone['places']): Novel[] {
  return removeFromNovels(novels, [id]).map((n) => {
    const place = places.find((x) => x.novel === n.id);
    if (!place) return n;
    const contents = place.after === null ? [{ scene: id }, ...n.contents] : insertScenes(n.contents, [id], { after: place.after }).contents;
    return { ...n, contents };
  });
}

/**
 * Bring the project up to date with the page of the novel `novelId`. A scene is written only if its text on the page
 * changed, so opening a novel rewrites nothing. The project and the memory that were given stay as they are.
 * `before`: the editor's own document from the last sync. A page from `buildPage` never counts as equal, and then files
 * are rewritten without a sign.
 * `conflicts`: the scenes that need another date from the writer.
 */
export function syncPage(project: Project, novelId: string, before: Page, after: Page, memory: Memory): { project: Project; memory: Memory; conflicts: DateConflict[] } {
  if (before.eq(after)) return { project, memory, conflicts: [] };
  let p = project;
  const conflicts: DateConflict[] = [];
  const kept: Memory = new Map(memory);
  const was: Made[] = before.attrs.made;
  const now: Made[] = after.attrs.made;

  // scenes whose creation was undone, the last one first
  for (const { id, splitFrom } of [...was].reverse()) {
    if (now.some((m) => m.id === id) || !p.entries[id]) continue;
    kept.set(id, { entry: p.entries[id], places: placesOf(p.novels, id) });
    if (splitFrom) p = undoSplit(p, splitFrom, id);
    else {
      const r = deleteEntry(p, id);
      if (r.ok) p = r.project;
    }
  }

  // scenes that were created, or whose creation was redone; their text follows below
  for (const { id, splitFrom } of now) {
    if (was.some((m) => m.id === id)) continue;
    const undone = kept.get(id);
    kept.delete(id);
    const entry = undone?.entry ?? { ...(splitFrom ? secondHalf(p.entries[splitFrom], '') : typedEntry(p, 'New scene')), id };
    p = splitFrom ? splitEntry(p, splitFrom, entry) : { ...p, entries: { ...p.entries, [id]: entry } };
    const fits = canSetDay(graphOf(p), id, dayOfFn(p)(id), dayOfFn(p), nameOfFn(p));
    if (splitFrom && !fits.ok) {
      conflicts.push({ id, splitFrom, was: entry.tags.filter(isTimeTag), reason: fits.reason });
      const tags = [...p.entries[splitFrom].tags.filter(isTimeTag), ...entry.tags.filter((t) => !isTimeTag(t))];
      p = { ...p, entries: { ...p.entries, [id]: { ...entry, tags } } };
    }
    if (undone) p = { ...p, novels: putBack(p.novels, id, undone.places) };
  }

  const old = new Map<string, PMNode>();
  before.forEach((n) => void old.set(n.attrs.id, n));
  after.forEach((n) => {
    const id: string = n.attrs.id;
    const entry = p.entries[id];
    if (n.type.name !== 'scene' || !entry) return;
    // a scene that was not on the page is compared with its entry, which may be in another Markdown style than ours
    if (n.eq(old.get(id) ?? toScene(n.type.schema, id, entry.body))) return;
    const body = sceneToMarkdown(n);
    const r = body === entry.body ? null : updateEntry(p, id, { body });
    if (r?.ok) p = r.project;
  });

  const contents = contentsOf(after);
  const list = JSON.stringify(contents);
  if (p.novels.some((n) => n.id === novelId && JSON.stringify(n.contents) !== list))
    p = { ...p, novels: p.novels.map((n) => (n.id === novelId ? { ...n, contents } : n)) };
  return { project: p, memory: kept, conflicts };
}
