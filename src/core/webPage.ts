// What is exported as one web page, for a browser and for programs that take in HTML. The look of a letter stands with the letter
// itself, because such programs often leave out a list of styles.

import type { Node as PMNode } from '@tiptap/pm/model';
import { type Book, docOf, markOf, STARS, webAddress } from './book';
import { ON_PAPER, xml } from './docx';
import type { HighlightColor } from './editorSchema';

const STYLE = 'body{max-width:42em;margin:3em auto;padding:0 1em;font:1.05em/1.6 Georgia,serif;overflow-wrap:break-word}pre{white-space:pre-wrap;background:#f5f5f5;padding:.8em}blockquote{margin-left:1em;padding-left:1em;border-left:3px solid #c8c8c8}';

/** a web page takes several spaces for one */
const text = (s: string) => xml(s).replace(/ {2,}/g, (x) => `${'&nbsp;'.repeat(x.length - 1)} `);
const stars = `<p style="text-align:center">${STARS}</p>\n`;

export function toWebPage(book: Book): string {
  const places = new Map(book.parts.map((x, i) => [x.id, `entry-${i + 1}`]));

  const inline = (block: PMNode): string => {
    let out = '';
    block.forEach((n) => {
      if (!n.isText) return void (out += '<br>');
      let s = text(n.text!);
      const wrap = (name: string, open: string, close: string) => markOf(n, name) && (s = open + s + close);
      wrap('code', '<code>', '</code>');
      wrap('bold', '<strong>', '</strong>');
      wrap('italic', '<em>', '</em>');
      wrap('strike', '<s>', '</s>');
      wrap('underline', '<u>', '</u>');
      const color = markOf(n, 'highlight')?.attrs.color as HighlightColor;
      wrap('highlight', `<span style="background-color:#${ON_PAPER[color] ?? ON_PAPER.yellow}">`, '</span>');
      const id = places.get(markOf(n, 'entryLink')?.attrs.id);
      const address = id ? `#${id}` : webAddress(markOf(n, 'link')?.attrs.href);
      out += address ? `<a href="${xml(address)}">${s}</a>` : s;
    });
    return out;
  };

  const blocks = (parent: PMNode, tight = false): string => {
    let out = '';
    parent.forEach((n, _offset, i) => {
      const name = n.type.name;
      if (name === 'blockquote') out += `<blockquote>\n${blocks(n)}</blockquote>\n`;
      else if (name === 'bulletList' || name === 'orderedList') {
        const [open, close] = name === 'bulletList' ? ['ul', 'ul'] : [`ol${n.attrs.start !== 1 ? ` start="${n.attrs.start}"` : ''}`, 'ol'];
        out += `<${open}>\n`;
        n.forEach((item) => void (out += `<li>${blocks(item, n.attrs.tight !== false)}</li>\n`));
        out += `</${close}>\n`;
      } else if (name === 'horizontalRule') out += stars;
      else if (name === 'heading') {
        const h = `h${Math.min(6, n.attrs.level + book.shift)}`;
        out += `<${h}>${inline(n)}</${h}>\n`;
      } else if (name === 'codeBlock') out += `<pre><code>${xml(n.textContent)}</code></pre>\n`;
      else if (tight && !i) out += inline(n);
      else out += `<p>${inline(n) || '&nbsp;'}</p>\n`;
    });
    return out;
  };

  const parts = book.parts.map((part) => {
    const id = places.get(part.id);
    const title = part.title === null ? `<a id="${id}"></a>` : `<h${part.level} id="${id}">${text(part.title)}</h${part.level}>\n`;
    const doc = docOf(part);
    return `${part.apart ? stars : ''}${title}${doc ? blocks(doc) : ''}`;
  });
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>${xml(book.name)}</title>\n<style>${STYLE}</style>\n</head>\n<body>\n${book.isNovel ? `<h1 style="text-align:center">${text(book.name)}</h1>\n` : ''}${parts.join('\n')}</body>\n</html>\n`;
}
