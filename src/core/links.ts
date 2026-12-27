// Links between entries that live in the text and in tags (not the timeline's order links).
//
// A linked phrase is stored as an ordinary Markdown link to `entry:<id>`, so the text stays
// readable in any Markdown tool:  [Edith](entry:e1ab2c…)
// A tag can point at an entry too ({ type: 'character', value: 'Edith Barlow', entry: id });
// its value follows the entry's title when the entry is renamed.

import type { Entry, EntryType, Project, Tag } from "./model";
import { isTimeTag } from "./model";

export const ENTRY_HREF = "entry:";
const LINK_RE = /\]\(entry:([A-Za-z0-9_-]+)\)/g;

export const entryHref = (id: string) => `${ENTRY_HREF}${id}`;
export const entryIdOfHref = (
  href: string | null | undefined,
): string | null =>
  href && href.startsWith(ENTRY_HREF)
    ? href.slice(ENTRY_HREF.length) || null
    : null;

/** ids of entries linked from a body of Markdown */
export function linkedIds(body: string): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(LINK_RE)) out.add(m[1]);
  return [...out];
}

/** other names an entry goes by: its `alias` tags */
export function aliasesOf(e: Entry): string[] {
  return e.tags
    .filter((t) => t.type === "alias" && t.value.trim())
    .map((t) => t.value.trim());
}

export interface Backlinks {
  /** entries whose text links here */
  mentions: string[];
  /** entries with a tag pointing here */
  tagged: { id: string; type: string }[];
}

export function backlinks(p: Project, id: string): Backlinks {
  const mentions: string[] = [];
  const tagged: { id: string; type: string }[] = [];
  const needle = `](${entryHref(id)})`;
  for (const e of Object.values(p.entries)) {
    if (e.id === id) continue;
    if (e.body.includes(needle)) mentions.push(e.id);
    for (const t of e.tags)
      if (t.entry === id) tagged.push({ id: e.id, type: t.type });
  }
  return { mentions, tagged };
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export interface Match {
  id: string;
  /** 3 = exact title, 2 = exact alias, 1 = title starts with / contains the text */
  score: number;
  via?: string;
}

/** Entries the text could refer to, best first. */
export function matchEntries(
  p: Project,
  text: string,
  opts: { exclude?: string; limit?: number } = {},
): Match[] {
  const q = norm(text);
  if (!q) return [];
  const out: Match[] = [];
  for (const e of Object.values(p.entries)) {
    if (e.id === opts.exclude) continue;
    const title = norm(e.title);
    if (title === q) {
      out.push({ id: e.id, score: 3 });
      continue;
    }
    const alias = aliasesOf(e).find((a) => norm(a) === q);
    if (alias) {
      out.push({ id: e.id, score: 2, via: alias });
      continue;
    }
    if (
      q.length >= 3 &&
      (title.startsWith(q) || title.includes(` ${q}`) || q.includes(title))
    )
      out.push({ id: e.id, score: 1 });
  }
  const typeRank: Record<EntryType, number> = {
    lore: 0,
    map: 1,
    scene: 2,
  };
  return out
    .sort(
      (a, b) =>
        b.score - a.score ||
        typeRank[p.entries[a.id].type] - typeRank[p.entries[b.id].type] ||
        p.entries[a.id].title.localeCompare(p.entries[b.id].title),
    )
    .slice(0, opts.limit ?? 6);
}

/** Rename an entry; tags pointing at it follow the new title. */
export function renameWithTags(p: Project, id: string, title: string): Project {
  const e = p.entries[id];
  if (!e) return p;
  const now = new Date().toISOString();
  const entries = { ...p.entries, [id]: { ...e, title, updated: now } };
  for (const other of Object.values(p.entries)) {
    if (!other.tags.some((t) => t.entry === id && t.value !== title)) continue;
    const cur = entries[other.id];
    entries[other.id] = {
      ...cur,
      tags: cur.tags.map((t) => (t.entry === id ? { ...t, value: title } : t)),
    };
  }
  return { ...p, entries };
}

/** Point every unlinked (non-date) tag at the entry whose title or alias it matches exactly, if only one does. */
export function linkMatchingTags(p: Project): {
  project: Project;
  linked: number;
} {
  const byName = new Map<string, string[]>();
  for (const e of Object.values(p.entries))
    for (const n of [e.title, ...aliasesOf(e)]) {
      const k = norm(n);
      if (!k) continue;
      byName.set(k, [...(byName.get(k) ?? []), e.id]);
    }
  let linked = 0;
  const entries = { ...p.entries };
  for (const e of Object.values(p.entries)) {
    let changed = false;
    const tags = e.tags.map((t): Tag => {
      if (t.entry || isTimeTag(t) || t.type === "alias") return t;
      const ids = [...new Set(byName.get(norm(t.value)) ?? [])].filter(
        (x) => x !== e.id,
      );
      if (ids.length !== 1) return t;
      changed = true;
      linked++;
      return { ...t, entry: ids[0], value: p.entries[ids[0]].title };
    });
    if (changed) entries[e.id] = { ...e, tags };
  }
  return { project: linked ? { ...p, entries } : p, linked };
}

/** Rewrite links in a body (pasting copies: old id → new id; ids not in the map stay). */
export function remapLinks(body: string, map: Map<string, string>): string {
  return body.replace(LINK_RE, (whole, id: string) =>
    map.has(id) ? `](${entryHref(map.get(id)!)})` : whole,
  );
}

/** GitHub-style heading anchor, for links inside an exported Markdown file. */
export function headingAnchor(title: string): string {
  return (
    "#" +
    title
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\s-]/gu, "")
      .replace(/\s/g, "-")
  );
}

/**
 * The anchors of all headings in one Markdown file, in their order. Programs that show Markdown count: the second heading with the same words
 * gets "-1" behind it, and a number that another heading has already is passed over.
 */
export function headingAnchors(headings: string[]): string[] {
  const taken = new Map<string, number>();
  return headings.map((text) => {
    const plain = headingAnchor(text);
    let anchor = plain;
    while (taken.has(anchor)) {
      const n = taken.get(plain)! + 1;
      taken.set(plain, n);
      anchor = `${plain}-${n}`;
    }
    taken.set(anchor, 0);
    return anchor;
  });
}
