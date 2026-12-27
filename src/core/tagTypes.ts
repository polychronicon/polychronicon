// Managing tag types: the kinds of tag a project uses (character, location, …).

import { type Project, type Tag, TIME_TAG_TYPES } from './model';

/** A built-in tag type: another name for the entry, used when suggesting links. */
export const ALIAS_TYPE = 'alias';
export const TAG_COLORS = ['gray', 'yellow', 'green', 'blue', 'pink', 'orange', 'purple'] as const;

export function normalizeTypeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** why a name can't be used for a tag type, or null */
export function typeNameProblem(p: Project, name: string, renaming?: string): string | null {
  const n = normalizeTypeName(name);
  if (!n) return 'Give the tag type a name.';
  if ((TIME_TAG_TYPES as readonly string[]).includes(n)) return `“${n}” is used for dates.`;
  if (n === ALIAS_TYPE) return '“alias” is built in (another name for an entry).';
  if (n !== renaming && p.tagTypes.includes(n)) return `There is already a “${n}” tag type.`;
  return null;
}

/** how many tags of each type the project's entries carry */
export function tagTypeCounts(p: Project): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of Object.values(p.entries)) for (const t of e.tags) out.set(t.type, (out.get(t.type) ?? 0) + 1);
  return out;
}

function mapTags(p: Project, fn: (t: Tag) => Tag | null): Project {
  const entries = { ...p.entries };
  let changed = false;
  for (const e of Object.values(p.entries)) {
    const tags: Tag[] = [];
    let touched = false;
    for (const t of e.tags) {
      const n = fn(t);
      if (n !== t) touched = true;
      if (n) tags.push(n);
    }
    if (!touched) continue;
    // renaming into an existing type can make two identical tags; keep one
    const seen = new Set<string>();
    entries[e.id] = { ...e, tags: tags.filter((t) => (seen.has(`${t.type}\u0000${t.value}`) ? false : (seen.add(`${t.type}\u0000${t.value}`), true))) };
    changed = true;
  }
  return changed ? { ...p, entries } : p;
}

export function addTagType(p: Project, name: string): Project {
  const n = normalizeTypeName(name);
  if (typeNameProblem(p, n)) return p;
  return { ...p, tagTypes: [...p.tagTypes, n] };
}

/**
 * Rename a type everywhere: the list, every tag, its colour and any grouping by it.
 * Renaming onto another existing type merges the two when `merge` is set.
 */
export function renameTagType(p: Project, from: string, to: string, opts: { merge?: boolean } = {}): Project {
  const n = normalizeTypeName(to);
  if (n === from) return p;
  const merging = opts.merge && p.tagTypes.includes(n);
  if (!merging && typeNameProblem(p, n, from)) return p;
  let next = mapTags(p, (t) => (t.type === from ? { ...t, type: n } : t));
  const tagColors = { ...next.tagColors };
  if (from in tagColors) {
    if (!merging) tagColors[n] = tagColors[from];
    delete tagColors[from];
  }
  const ws = next.view.workspace;
  const listGroup = ws.listGroup === `tag:${from}` ? `tag:${n}` : ws.listGroup;
  const collapsed = ws.collapsed.map((k) => (k.startsWith(`tag:${from}:`) ? `tag:${n}:${k.slice(from.length + 5)}` : k));
  next = {
    ...next,
    tagTypes: merging ? next.tagTypes.filter((t) => t !== from) : next.tagTypes.map((t) => (t === from ? n : t)),
    tagColors,
    view: { ...next.view, workspace: { ...ws, listGroup, collapsed } },
  };
  return next;
}

/** Remove a type from the list; with `removeTags` its tags go too, otherwise they stay (and the type can be re-added). */
export function deleteTagType(p: Project, type: string, removeTags: boolean): Project {
  let next = removeTags ? mapTags(p, (t) => (t.type === type ? null : t)) : p;
  const tagColors = { ...next.tagColors };
  delete tagColors[type];
  const ws = next.view.workspace;
  next = {
    ...next,
    tagTypes: next.tagTypes.filter((t) => t !== type),
    tagColors,
    view: { ...next.view, workspace: { ...ws, listGroup: ws.listGroup === `tag:${type}` ? 'category' : ws.listGroup } },
  };
  return next;
}

export function moveTagType(p: Project, type: string, by: number): Project {
  const i = p.tagTypes.indexOf(type);
  const j = i + by;
  if (i < 0 || j < 0 || j >= p.tagTypes.length) return p;
  const list = [...p.tagTypes];
  [list[i], list[j]] = [list[j], list[i]];
  return { ...p, tagTypes: list };
}

export function setTagColor(p: Project, type: string, color: string | null): Project {
  const tagColors = { ...p.tagColors };
  if (color && color !== 'gray') tagColors[type] = color;
  else delete tagColors[type];
  return { ...p, tagColors };
}

/** Tag types used by entries but missing from the list (e.g. after a type was removed but its tags kept). */
export function unlistedTagTypes(p: Project): string[] {
  const listed = new Set([...p.tagTypes, ALIAS_TYPE, ...TIME_TAG_TYPES]);
  return [...tagTypeCounts(p).keys()].filter((t) => !listed.has(t)).sort();
}
