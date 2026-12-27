// Novels: named, ordered lists of scenes and chapters. The scenes stay ordinary entries of the project.

import { changeLinks } from './aside';
import { type Entry, newEntry, type Novel, type NovelItem, type Project } from './model';

/** Where scenes go in: after a scene (or after a chapter's title), at the end of a chapter, or at the end of the novel. */
export type At = { after: string } | { chapter: string } | 'end';

const idOf = (item: NovelItem) => ('scene' in item ? item.scene : item.chapter);

/** Add scenes in the given order. Those already in the novel stay where they are and are counted as skipped. */
export function insertScenes(contents: NovelItem[], ids: string[], at: At): { contents: NovelItem[]; skipped: number } {
  const there = new Set(contents.map(idOf));
  const fresh = [...new Set(ids)].filter((id) => !there.has(id));
  let place = contents.length;
  if (at !== 'end') {
    const from = contents.findIndex((x) => idOf(x) === ('after' in at ? at.after : at.chapter));
    // a place that is gone counts as the end
    if (from >= 0) place = from + 1;
    if (from >= 0 && 'chapter' in at) while (place < contents.length && 'scene' in contents[place]) place++;
  }
  const scenes = fresh.map((scene) => ({ scene }));
  return { contents: [...contents.slice(0, place), ...scenes, ...contents.slice(place)], skipped: ids.length - fresh.length };
}

/** Take scenes out of every novel. Novels without them stay the same objects. */
export function removeFromNovels(novels: Novel[], ids: string[]): Novel[] {
  const gone = (x: NovelItem) => 'scene' in x && ids.includes(x.scene);
  return novels.map((n) => (n.contents.some(gone) ? { ...n, contents: n.contents.filter((x) => !gone(x)) } : n));
}

/** The new entry for the second half of a split. The image and unknown header keys stay with the first half. */
export function secondHalf(first: Entry, body: string): Entry {
  const e: Entry = { ...newEntry(`${first.title} (2)`, first.type), tags: first.tags.map((t) => ({ ...t })), body };
  if (first.category) e.category = first.category;
  if (first.hidden) e.hidden = true;
  return e;
}

/** the connection between two halves; its id follows from the second half, so splitting again after an undo gives the same project */
const joinId = (second: string) => `l-${second}`;

/**
 * Put the second half of a split directly after the first: on the timeline, where it takes over the connections that
 * led on from the first half, and in each novel that has the first half. The first half's text is left to the caller.
 */
export function splitEntry(p: Project, first: string, second: Entry): Project {
  const next = changeLinks(p, (l) => (l.source === first ? { ...l, source: second.id } : l));
  next.links.push({ id: joinId(second.id), source: first, target: second.id, note: '' });
  const novels = p.novels.map((n) =>
    n.contents.some((x) => 'scene' in x && x.scene === first) ? { ...n, contents: insertScenes(n.contents, [second.id], { after: first }).contents } : n,
  );
  return { ...next, entries: { ...p.entries, [second.id]: second }, novels };
}

/** Undo a split: the second half goes, and the first half gets its connections back with their notes. */
export function undoSplit(p: Project, first: string, second: string): Project {
  const entries = { ...p.entries };
  delete entries[second];
  const manual = { ...p.manual };
  delete manual[second];
  const next = changeLinks(p, (l) => (l.target === second ? null : l.source === second ? { ...l, source: first } : l));
  return { ...next, entries, manual, novels: removeFromNovels(p.novels, [second]) };
}
