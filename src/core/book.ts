// What goes into an exported file, and the two formats that are plain text. docx.ts makes the Word file, webPage.ts the web page.
// All of them read the entries as the editor does (markdownToDoc), so what the editor shows is what arrives.

import type { Mark, Node as PMNode } from '@tiptap/pm/model';
import { headingAnchors } from './links';
import { docToMarkdown, markdownToDoc } from './markdown';
import type { Project } from './model';

export type What = { kind: 'all' } | { kind: 'entries'; ids: string[] } | { kind: 'novel'; id: string; sceneTitles: boolean };

export interface Part {
  /** of an entry or a chapter; links lead here */
  id: string;
  /** null: a scene of a novel that goes without its title */
  title: string | null;
  /** of the title */
  level: 1 | 2;
  /** Markdown */
  body: string;
  /** the start of a chapter, which has no text of its own */
  chapter?: true;
  /** stars go before it, because nothing else says that a new scene begins */
  apart: boolean;
}

export interface Book {
  /** for the name of the file, and the title that programs show */
  name: string;
  /** a novel starts with its name */
  isNovel: boolean;
  parts: Part[];
  /** headings in a text come below the titles above them */
  shift: number;
  /** scenes of the novel whose file is missing */
  missing: number;
}

/** What stands for a scene break in a text, as in the app, and between two scenes without titles. */
export const STARS = '⁂';

const titleOf = (title: string) => title.trim() || 'Untitled';

/** `order`: all entries in timeline order */
export function bookOf(p: Project, order: string[], what: What): Book {
  if (what.kind !== 'novel') {
    const chosen = what.kind === 'all' ? null : new Set(what.ids);
    const entries = order.flatMap((id) => (p.entries[id] && (!chosen || chosen.has(id)) ? [p.entries[id]] : []));
    const name = what.kind === 'all' ? p.name : entries.length === 1 ? titleOf(entries[0].title) : `${p.name} (${entries.length} entries)`;
    return { name, isNovel: false, parts: entries.map((e) => ({ id: e.id, title: titleOf(e.title), level: 1, body: e.body, apart: false })), shift: 1, missing: 0 };
  }
  const novel = p.novels.find((n) => n.id === what.id);
  if (!novel) throw new Error('That novel no longer exists.');
  const level = novel.contents.some((x) => 'chapter' in x) ? 2 : 1;
  const parts: Part[] = [];
  let missing = 0;
  let after = false; // a scene with a text stands right before this one
  for (const x of novel.contents) {
    if ('chapter' in x) {
      parts.push({ id: x.chapter, title: titleOf(x.title), level: 1, body: '', chapter: true, apart: false });
      after = false;
      continue;
    }
    const e = p.entries[x.scene];
    if (!e) missing++;
    else {
      const written = !!e.body.trim();
      parts.push({ id: e.id, title: what.sceneTitles ? titleOf(e.title) : null, level, body: e.body, apart: !what.sceneTitles && after && written });
      after ||= written;
    }
  }
  return { name: titleOf(novel.name), isNovel: true, parts, shift: what.sceneTitles ? level : level - 1, missing };
}

/** A name that every system takes for a file. */
export const fileNameOf = (name: string) =>
  name
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 100)
    .replace(/^[ .]+|[ .]+$/g, '') || 'Export';

/** The address of a web link, or null when it is none that a program can open. */
export function webAddress(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  try {
    const url = new URL(/^www\./i.test(href) ? `https://${href}` : href.trim());
    const text = url.href.replace(/ /g, '%20');
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) && text.length < 2000 ? text : null; // Word refuses a whole file for a longer one
  } catch {
    return null;
  }
}

export const markOf = (n: PMNode, name: string): Mark | undefined => n.marks.find((m) => m.type.name === name);
/** the text of a part, or null when there is none */
export const docOf = (part: Part): PMNode | null => (part.body.trim() ? markdownToDoc(part.body) : null);

// ---- Markdown -----------------------------------------------------------------

const oneLine = (title: string) => title.replace(/\s+/g, ' ');
/** the line with a title, which other programs read as Markdown too */
const titleLine = (level: number, title: string) => `${'#'.repeat(level)} ${oneLine(title)}`;

/** Where a link to each part leads: to its title, by the name that programs give it. Every heading in the file counts for that, also one in a text. */
function anchorsOf(book: Book): Map<string, string> {
  const headings: { id?: string; text: string }[] = [];
  const add = (doc: PMNode | null, id?: string) => doc?.descendants((n) => void (n.type.name === 'heading' && headings.push({ id, text: n.textContent })));
  if (book.isNovel) add(markdownToDoc(titleLine(1, book.name)));
  for (const part of book.parts) {
    if (part.title !== null) add(markdownToDoc(titleLine(1, part.title)), part.id);
    add(docOf(part));
  }
  const names = headingAnchors(headings.map((x) => x.text));
  return new Map(headings.flatMap(({ id }, i) => (id === undefined ? [] : [[id, names[i]]])));
}

/** No address of the app may be left: a link to an entry leads to its title in this file, or becomes ordinary text. */
function forMarkdown(doc: PMNode, anchors: Map<string, string>, shift: number): PMNode {
  const { schema } = doc.type;
  const change = (n: PMNode): PMNode => {
    if (n.isText) {
      const link = markOf(n, 'entryLink');
      if (!link) return n;
      const href = anchors.get(link.attrs.id);
      const others = link.removeFromSet(n.marks);
      return n.mark(href === undefined ? others : schema.mark('link', { href }).addToSet(others));
    }
    if (n.isLeaf) return n;
    const kids: PMNode[] = [];
    n.forEach((x) => kids.push(change(x)));
    const attrs = n.type.name === 'heading' ? { ...n.attrs, level: Math.min(6, n.attrs.level + shift) } : n.attrs;
    return n.type.create(attrs, kids, n.marks);
  };
  return change(doc);
}

/** Without details of the app. Entries stand as they are in their files, so that nothing in them is written in another way. */
export function toMarkdown(book: Book): string {
  const linked = (part: Part) => part.body.includes('](entry:');
  const anchors = book.parts.some(linked) ? anchorsOf(book) : new Map<string, string>();
  const shift = book.isNovel ? book.shift + 1 : 0;
  const text = (part: Part) => {
    const doc = shift || linked(part) ? docOf(part) : null;
    return doc ? docToMarkdown(forMarkdown(doc, anchors, shift)) : part.body.trim();
  };
  const start = book.isNovel ? `${titleLine(1, book.name)}\n` : '';
  const parts = book.parts.map((part) => {
    const title = part.title === null ? (part.apart ? '---' : '') : titleLine(part.level + (book.isNovel ? 1 : 0), part.title);
    if (!book.isNovel) return `${title}\n\n${text(part)}\n`;
    const all = [title, text(part)].filter(Boolean).join('\n\n');
    return all && `${all}\n`;
  });
  return [start, ...parts].filter(Boolean).join('\n');
}

// ---- plain text -----------------------------------------------------------------

function inline(block: PMNode): string {
  let out = '';
  block.forEach((n, _offset, i) => {
    if (!n.isText) return void (out += '\n');
    out += n.text;
    const link = markOf(n, 'link');
    if (!link || (i + 1 < block.childCount && link.isInSet(block.child(i + 1).marks))) return;
    const address = webAddress(link.attrs.href);
    if (address && !out.endsWith(link.attrs.href)) out += ` (${address})`;
  });
  return out;
}

/** `tight`: an item of a list without space between its lines */
function plain(parent: PMNode, tight = false): string {
  const blocks: string[] = [];
  const indent = (text: string, by: string) => text.replace(/^(?=.)/gm, by);
  parent.forEach((n) => {
    const name = n.type.name;
    if (name === 'horizontalRule') blocks.push(STARS);
    else if (name === 'blockquote') blocks.push(indent(plain(n), '    '));
    else if (name === 'bulletList' || name === 'orderedList') {
      const items: string[] = [];
      n.forEach((item, _offset, i) => {
        const sign = name === 'bulletList' ? '•' : `${(n.attrs.start ?? 1) + i}.`;
        items.push(`${sign} ${indent(plain(item, n.attrs.tight !== false), '    ').trimStart()}`);
      });
      blocks.push(items.join(n.attrs.tight === false ? '\n\n' : '\n'));
    } else blocks.push(inline(n));
  });
  return blocks.join(tight ? '\n' : '\n\n');
}

/** Only the words. The mark at the start tells Word and Notepad how the letters are written. */
export function toPlainText(book: Book): string {
  const parts = book.parts.map((part) => {
    const doc = docOf(part);
    return [part.apart ? STARS : null, part.title, doc && plain(doc)].filter((x) => x !== null).join('\n\n');
  });
  const all = [...(book.isNovel ? [book.name] : []), ...parts].filter(Boolean).join(book.isNovel ? '\n\n' : '\n\n\n');
  return `\uFEFF${all}\n`.replace(/\r?\n/g, '\r\n');
}
