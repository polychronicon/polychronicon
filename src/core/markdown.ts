// Markdown <-> editor document, without losing anything the editor can express.
//
//   **bold**  *italic*  ~~strike~~  `code`  [link](url "title")  [phrase](entry:ID)
//   <u>underline</u>   <mark data-color="green">highlight</mark>
//   # headings, > quotes, - / 1. lists (tight or loose), ``` code ```, ---
//
// Highlights and underline use inline HTML so other Markdown viewers still show them.
// Edge cases the plain format can't hold are written as entities: an empty paragraph is
// "&nbsp;", and spaces at the start or end of a paragraph are "&#32;".

import MarkdownIt from 'markdown-it';
type Token = ReturnType<ReturnType<typeof MarkdownIt>['parse']>[number];
import { Fragment, type Mark, type Node as PMNode } from '@tiptap/pm/model';
import { MarkdownParser, MarkdownSerializer, type MarkdownSerializerState } from 'prosemirror-markdown';
import { editorSchema } from './editorSchema';

const MARK_OPEN = /^<mark(?:\s+data-color="([a-z-]+)")?\s*>$/i;
const MARK_CLOSE = /^<\/mark\s*>$/i;
const U_OPEN = /^<u\s*>$/i;
const U_CLOSE = /^<\/u\s*>$/i;
/** HTML emphasis, used when Markdown delimiters can't express a paragraph exactly. */
const HTML_MARKS: [RegExp, string, string][] = [
  [/^<(strong|b)\s*>$/i, 'strong_open', 'strong'],
  [/^<\/(strong|b)\s*>$/i, 'strong_close', 'strong'],
  [/^<(em|i)\s*>$/i, 'em_open', 'em'],
  [/^<\/(em|i)\s*>$/i, 'em_close', 'em'],
  [/^<(s|del|strike)\s*>$/i, 's_open', 's'],
  [/^<\/(s|del|strike)\s*>$/i, 's_close', 's'],
];
const LINE_BREAK = /^<br\s*\/?>$/i;
const NBSP = ' ';

function tokenizer() {
  // Markdown-it skips text that is nested deeper than its limit, so there must be none.
  const md = MarkdownIt('commonmark', { html: true, maxNesting: Infinity }).enable('strikethrough');
  // A paragraph with only a line break. Markdown takes a line with nothing but a tag for a block of HTML.
  md.block.ruler.before('html_block', 'lone_break', (state, line, endLine) => {
    const text = state.getLines(line, line + 1, state.blkIndent, false).replace(/^[ \t]+|[ \t]+$/g, '');
    const next = line + 1;
    if (!LINE_BREAK.test(text.trimEnd()) || (next < endLine && !state.isEmpty(next) && state.sCount[next] >= state.blkIndent)) return false;
    state.push('paragraph_open', 'p', 1);
    const inline = state.push('inline', '', 0);
    inline.content = text;
    inline.children = [];
    state.push('paragraph_close', 'p', -1);
    state.line = next;
    return true;
  });
  // Turn our inline HTML into mark tokens, and any other HTML into plain text.
  md.core.ruler.push('polychronicon_tokens', (state) => {
    const out: Token[] = [];
    for (const tok of state.tokens) {
      // "<!-- -->" only separates two lists that would otherwise merge.
      if (tok.type === 'html_block' && /^<!--\s*-->\s*$/.test(tok.content)) continue;
      if (tok.type === 'html_block') {
        const p1 = new state.Token('paragraph_open', 'p', 1);
        const inline = new state.Token('inline', '', 0);
        const text = new state.Token('text', '', 0);
        text.content = tok.content.replace(/\n+$/, '');
        inline.content = text.content;
        inline.children = [text];
        const p2 = new state.Token('paragraph_close', 'p', -1);
        out.push(p1, inline, p2);
        continue;
      }
      if (tok.type === 'inline' && tok.children) {
        // Links to entries (entry:ID) become their own mark; a stack pairs each close with its open.
        const linkStack: boolean[] = [];
        for (const c of tok.children) {
          if (c.type === 'link_open') {
            const href = String(c.attrGet('href') ?? '');
            const isEntry = href.startsWith('entry:') && href.length > 6;
            linkStack.push(isEntry);
            if (isEntry) {
              c.type = 'entry_link_open';
              c.attrs = [['id', href.slice(6)]];
            }
          } else if (c.type === 'link_close' && linkStack.pop()) c.type = 'entry_link_close';
        }
        // A paragraph that is only "&nbsp;" is an empty paragraph.
        if (tok.content.trim() === '&nbsp;' && tok.children.length === 1 && tok.children[0].content === NBSP) tok.children = [];
        const kids: Token[] = [];
        for (const c of tok.children) {
          if (c.type === 'html_inline') {
            const m = MARK_OPEN.exec(c.content);
            if (m) {
              const t = new state.Token('highlight_open', 'mark', 1);
              t.attrSet('color', m[1] || 'yellow');
              kids.push(t);
            } else if (MARK_CLOSE.test(c.content)) kids.push(new state.Token('highlight_close', 'mark', -1));
            else if (U_OPEN.test(c.content)) kids.push(new state.Token('underline_open', 'u', 1));
            else if (U_CLOSE.test(c.content)) kids.push(new state.Token('underline_close', 'u', -1));
            else if (LINE_BREAK.test(c.content)) kids.push(new state.Token('hardbreak', 'br', 0));
            else if (HTML_MARKS.some(([re]) => re.test(c.content))) {
              const [, type, tag] = HTML_MARKS.find(([re]) => re.test(c.content))!;
              kids.push(new state.Token(type, tag, type.endsWith('_open') ? 1 : -1));
            } else {
              const t = new state.Token('text', '', 0);
              t.content = c.content;
              kids.push(t);
            }
          } else if (c.type === 'softbreak') {
            const t = new state.Token('text', '', 0);
            t.content = ' ';
            kids.push(t);
          } else kids.push(c);
        }
        tok.children = kids;
      }
      out.push(tok);
    }
    state.tokens = out;
  });
  return md;
}

function listIsTight(tokens: Token[], i: number) {
  while (++i < tokens.length) if (tokens[i].type !== 'list_item_open') return tokens[i].hidden;
  return false;
}

let parser: MarkdownParser | null = null;
function getParser() {
  if (parser) return parser;
  parser = new MarkdownParser(editorSchema(), tokenizer(), {
    blockquote: { block: 'blockquote' },
    paragraph: { block: 'paragraph' },
    list_item: { block: 'listItem' },
    bullet_list: { block: 'bulletList', getAttrs: (_t, tokens, i) => ({ tight: listIsTight(tokens, i) }) },
    ordered_list: {
      block: 'orderedList',
      getAttrs: (tok, tokens, i) => ({ start: +(tok.attrGet('start') ?? 1) || 1, tight: listIsTight(tokens, i) }),
    },
    heading: { block: 'heading', getAttrs: (tok) => ({ level: +tok.tag.slice(1) }) },
    code_block: { block: 'codeBlock', noCloseToken: true },
    fence: { block: 'codeBlock', getAttrs: (tok) => ({ language: tok.info.trim() || null }), noCloseToken: true },
    hr: { node: 'horizontalRule' },
    hardbreak: { node: 'hardBreak' },
    image: { ignore: true, noCloseToken: true },
    em: { mark: 'italic' },
    strong: { mark: 'bold' },
    s: { mark: 'strike' },
    code_inline: { mark: 'code', noCloseToken: true },
    link: { mark: 'link', getAttrs: (tok) => ({ href: tok.attrGet('href'), title: tok.attrGet('title') || null }) },
    entry_link: { mark: 'entryLink', getAttrs: (tok) => ({ id: tok.attrGet('id') }) },
    highlight: { mark: 'highlight', getAttrs: (tok) => ({ color: tok.attrGet('color') || 'yellow' }) },
    underline: { mark: 'underline' },
  });
  return parser;
}

const entity = (ch: string) => (ch === '\t' ? '&#9;' : '&#32;');

/** Escape whatever at the start of a line Markdown would read as structure (lists, headings, rules, quotes). */
function escapeLineStart(t: string): [string, string] {
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,9})([.)])(?=\s|$)/.exec(t))) return [`${m[1]}\\${m[2]}`, t.slice(m[0].length)];
  if ((m = /^[=\-]+[ \t]*$/.exec(t))) return [`\\${t[0]}`, t.slice(1)];
  if ((m = /^[+\-*](?=\s|$)/.exec(t))) return [`\\${m[0]}`, t.slice(1)];
  if ((m = /^#{1,6}(?=\s|$)/.exec(t))) return [`\\${m[0]}`, t.slice(m[0].length)];
  if (t.startsWith('>')) return ['\\>', t.slice(1)];
  return ['', t];
}

function backticksFor(node: PMNode, side: number) {
  const ticks = /`+/g;
  let m: RegExpExecArray | null;
  let len = 0;
  if (node.isText) while ((m = ticks.exec(node.text!))) len = Math.max(len, m[0].length);
  // Markdown drops one space from each end of a code span that starts and ends with a space
  // (unless it is all spaces), so such spans, and spans holding backticks, get one space of padding.
  const t = node.isText ? node.text! : '';
  const pad = len > 0 || (t.length > 1 && t.startsWith(' ') && t.endsWith(' ') && t.trim() !== '');
  let result = pad && side > 0 ? ' `' : '`';
  for (let i = 0; i < len; i++) result += '`';
  if (pad && side < 0) result += ' ';
  return result;
}

/** Two lists of the same kind in a row would merge into one when read back; keep them apart. */
function separateLists(state: MarkdownSerializerState, node: PMNode, parent: PMNode, index: number) {
  if (index > 0 && parent.child(index - 1).type === node.type) {
    state.write('<!-- -->');
    state.closeBlock(parent);
  }
}

type NodeSpecs = ConstructorParameters<typeof MarkdownSerializer>[0];
type MarkSpecs = ConstructorParameters<typeof MarkdownSerializer>[1];

function nodeSpecs(inline: (state: MarkdownSerializerState, node: PMNode) => void): NodeSpecs {
  return {
      blockquote(state, node) {
        state.wrapBlock('> ', null, node, () => state.renderContent(node));
      },
      codeBlock(state, node) {
        const backticks = node.textContent.match(/`{3,}/gm);
        const fence = backticks ? backticks.sort().slice(-1)[0] + '`' : '```';
        state.write(fence + (node.attrs.language || '') + '\n');
        state.text(node.textContent, false);
        state.write('\n');
        state.write(fence);
        state.closeBlock(node);
      },
      heading(state, node) {
        state.write(state.repeat('#', node.attrs.level) + ' ');
        inline(state, node);
        state.closeBlock(node);
      },
      horizontalRule(state, node) {
        state.write('---');
        state.closeBlock(node);
      },
      bulletList(state, node, parent, index) {
        separateLists(state, node, parent, index);
        state.renderList(node, '  ', () => '- ');
      },
      orderedList(state, node, parent, index) {
        separateLists(state, node, parent, index);
        const start = node.attrs.start ?? 1;
        const maxW = String(start + node.childCount - 1).length;
        const space = state.repeat(' ', maxW + 2);
        state.renderList(node, space, (i) => {
          const n = String(start + i);
          return state.repeat(' ', maxW - n.length) + n + '. ';
        });
      },
      listItem(state, node) {
        state.renderContent(node);
      },
      paragraph(state, node) {
        if (node.content.size === 0) state.write('&nbsp;');
        else inline(state, node);
        state.closeBlock(node);
      },
      hardBreak(state, _node, parent, index) {
        // Headings are single lines in Markdown, and a break can't start or end a paragraph there.
        const edge = index === 0 || index === parent.childCount - 1 || parent.child(index - 1).type.name === 'hardBreak';
        state.text(parent.type.name === 'heading' || edge ? '<br>' : '\\\n', false);
      },
      text(state: MarkdownSerializerState, node, parent, index) {
        let t = node.text ?? '';
        let lead = '';
        let trail = '';
        const lineStart = index === 0 || parent.child(index - 1).type.name === 'hardBreak';
        const lineEnd = index === parent.childCount - 1 || parent.child(index + 1).type.name === 'hardBreak';
        if (lineStart) {
          lead = /^[ \t]*/.exec(t)![0];
          t = t.slice(lead.length);
        }
        if (lineEnd) {
          trail = /[ \t]*$/.exec(t)![0];
          t = t.slice(0, t.length - trail.length);
        }
        let prefix = '';
        if (lineStart && !lead) [prefix, t] = escapeLineStart(t);
        // Inside a paragraph the serializer buffers text, so raw output goes through text(…, false).
        if (lead) state.text([...lead].map(entity).join(''), false);
        if (prefix) state.text(prefix, false);
        if (t) state.text(t, !(state as unknown as { inAutolink?: boolean }).inAutolink);
        if (trail) state.text([...trail].map(entity).join(''), false);
      },
  };
}

function markSpecs(html: boolean): MarkSpecs {
  return {
      italic: html ? { open: '<em>', close: '</em>', mixable: true } : { open: '*', close: '*', mixable: true, expelEnclosingWhitespace: true },
      bold: html ? { open: '<strong>', close: '</strong>', mixable: true } : { open: '**', close: '**', mixable: true, expelEnclosingWhitespace: true },
      strike: html ? { open: '<s>', close: '</s>', mixable: true } : { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
      underline: { open: '<u>', close: '</u>', mixable: true },
      highlight: {
        open: (_s: MarkdownSerializerState, mark: Mark) => `<mark data-color="${mark.attrs.color || 'yellow'}">`,
        close: '</mark>',
        mixable: true,
      },
      link: {
        open: () => '[',
        close: (_s: MarkdownSerializerState, mark: Mark) =>
          `](${String(mark.attrs.href).replace(/[()"]/g, '\\$&')}${mark.attrs.title ? ` "${String(mark.attrs.title).replace(/"/g, '\\"')}"` : ''})`,
        mixable: false,
      },
      entryLink: {
        open: () => '[',
        close: (_s: MarkdownSerializerState, mark: Mark) => `](entry:${mark.attrs.id})`,
        mixable: false,
      },
      code: {
        open: (_s: MarkdownSerializerState, _m: Mark, parent: PMNode, index: number) => backticksFor(parent.child(index), -1),
        close: (_s: MarkdownSerializerState, _m: Mark, parent: PMNode, index: number) => backticksFor(parent.child(index - 1), 1),
        escape: false,
      },
  };
}

const OPTIONS = { escapeExtraCharacters: /[<&]/g, hardBreakNodeName: 'hardBreak', strict: false };
const plainInline = (state: MarkdownSerializerState, node: PMNode) => state.renderInline(node, false);

let rawMd: MarkdownSerializer | null = null;
let rawHtml: MarkdownSerializer | null = null;
let serializer: MarkdownSerializer | null = null;

/**
 * Inline content of a paragraph or heading, written with Markdown symbols when they read back
 * exactly, and with HTML emphasis tags when they wouldn't (Markdown's emphasis rules can't
 * express every combination of marks and punctuation).
 */
function checkedInline(state: MarkdownSerializerState, node: PMNode) {
  // Use the node's own schema: the editor's schema has extra plugins but the same structure.
  const schema = node.type.schema;
  const block = normalizeInline(node);
  const single = schema.node('doc', null, [block]);
  // Markdown drops "#" after a space at the end of a heading, as a closing mark.
  const write = (serializer: MarkdownSerializer) => {
    const md = serializer.serialize(single);
    return node.type.name === 'heading' ? md.replace(/([ \t])(#+)$/, '$1\\$2') : md;
  };
  rawMd ??= new MarkdownSerializer(nodeSpecs(plainInline), markSpecs(false), OPTIONS);
  let out = write(rawMd);
  const back = markdownToDoc(out);
  const same = back.childCount === 1 && JSON.stringify(back.firstChild!.toJSON()) === JSON.stringify(block.toJSON());
  if (!same) {
    rawHtml ??= new MarkdownSerializer(nodeSpecs(plainInline), markSpecs(true), OPTIONS);
    out = write(rawHtml);
  }
  // The block's own prefix (e.g. "### ") is written by the caller.
  if (node.type.name === 'heading') out = out.replace(/^#{1,6} /, '');
  state.text(out, false);
}

function getSerializer() {
  serializer ??= new MarkdownSerializer(nodeSpecs(checkedInline), markSpecs(false), OPTIONS);
  return serializer;
}

const EXPELLED = new Set(['bold', 'italic', 'strike']);

/**
 * Deleting or dropping text across the edge of a code block can leave raw line breaks in a paragraph
 * or heading. Markdown can't hold those, so they become hard breaks, which look the same.
 */
function breakLines(block: PMNode): PMNode {
  if (block.type.spec.code || !block.textContent.includes('\n')) return block;
  const schema = block.type.schema;
  const parts: PMNode[] = [];
  block.forEach((n) => {
    if (!n.isText) return parts.push(n);
    n.text!.split('\n').forEach((line, i) => {
      if (i) parts.push(schema.node('hardBreak'));
      if (line) parts.push(schema.text(line, n.marks));
    });
  });
  return block.type.create(block.attrs, Fragment.fromArray(parts), block.marks);
}

/**
 * Spaces at the very edge of bold, italic or strikethrough can't be stored in Markdown and are
 * invisible anyway, so they are treated as unmarked. Everything else is kept exactly.
 */
function normalizeInline(block: PMNode): PMNode {
  // Pieces merge after a pass, which can expose new edges, so repeat until nothing changes.
  let cur = breakLines(block);
  for (let i = 0; i < 8; i++) {
    const next = normalizeOnce(cur);
    if (next.eq(cur)) return next;
    cur = next;
  }
  return cur;
}

function normalizeOnce(block: PMNode): PMNode {
  const schema = block.type.schema;
  const parts: PMNode[] = [];
  const kids: PMNode[] = [];
  block.forEach((n) => kids.push(n));
  kids.forEach((n, i) => {
    if (!n.isText || !n.marks.some((m) => EXPELLED.has(m.type.name))) return parts.push(n);
    const text = n.text!;
    const prev = kids[i - 1];
    const next = kids[i + 1];
    const edgeMarks = (other: PMNode | undefined) => n.marks.filter((m) => !(EXPELLED.has(m.type.name) && !(other && m.isInSet(other.marks))));
    const lead = /^\s*/.exec(text)![0];
    const trail = text.length > lead.length ? /\s*$/.exec(text)![0] : '';
    const core = text.slice(lead.length, text.length - trail.length);
    if (lead) parts.push(schema.text(lead, edgeMarks(prev)));
    if (core) parts.push(schema.text(core, n.marks));
    if (trail) parts.push(schema.text(trail, edgeMarks(next)));
  });
  return block.type.create(block.attrs, Fragment.fromArray(parts), block.marks);
}

/** The document as it will read back after saving (only changes that can't be seen). */
export function normalizeForMarkdown(doc: PMNode): PMNode {
  const map = (n: PMNode): PMNode => {
    if (n.isTextblock) return normalizeInline(n);
    if (n.isLeaf) return n;
    const kids: PMNode[] = [];
    n.forEach((c) => kids.push(map(c)));
    let attrs = n.attrs;
    if (n.type.name === 'bulletList' || n.type.name === 'orderedList') {
      // Markdown can only tell a loose list from a tight one by blank lines: an item with several
      // blocks is always loose, and a one-item list with one block is always tight.
      const multi = kids.some((k) => k.childCount > 1);
      const tight = multi ? false : kids.length === 1 ? true : n.attrs.tight !== false;
      if (tight !== n.attrs.tight) attrs = { ...n.attrs, tight };
    }
    return n.type.create(attrs, kids, n.marks);
  };
  return map(doc);
}

/** Parse Markdown into an editor document. Never throws: unreadable text becomes a paragraph. */
export function markdownToDoc(md: string): PMNode {
  const schema = editorSchema();
  try {
    const doc = getParser().parse(md.replace(/\r\n?/g, '\n'));
    if (doc && doc.childCount) return doc;
  } catch {
    /* fall through */
  }
  const text = md.trim();
  return schema.node('doc', null, [schema.node('paragraph', null, text ? [schema.text(text)] : [])]);
}

/** Serialize an editor document to Markdown. An empty document is an empty string. */
export function docToMarkdown(doc: PMNode): string {
  if (doc.childCount === 1 && doc.firstChild!.type.name === 'paragraph' && doc.firstChild!.content.size === 0) return '';
  return getSerializer().serialize(normalizeForMarkdown(doc), { tightLists: true });
}

// ---- word counts ------------------------------------------------------------

const WORD = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

/** Words in a document, or in a part of it. */
export function wordsInDoc(doc: PMNode, from = 0, to = doc.content.size): number {
  return countWords(doc.textBetween(from, to, '\n', ' '));
}

/** How long a text takes to read. Any text takes a minute, an empty one nothing. */
export const minutesToRead = (words: number) => (words ? Math.max(1, Math.round(words / 250)) : 0);

/** Words in a Markdown body. It is read as the page reads it, so the lists and the page give the same number. */
export function wordsInMarkdown(md: string): number {
  return wordsInDoc(markdownToDoc(md));
}
