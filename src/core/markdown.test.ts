import { describe, expect, it } from 'vitest';
import type { Mark, Node as PMNode } from '@tiptap/pm/model';
import { Fragment, Slice } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { editorSchema, HIGHLIGHT_COLORS } from './editorSchema';
import { countWords, docToMarkdown, markdownToDoc, minutesToRead, normalizeForMarkdown, wordsInMarkdown } from './markdown';
import { pageSchema, sceneToMarkdown, toScene } from './novelDoc';

const schema = editorSchema();
const s = schema;

function roundTrip(doc: PMNode) {
  const md = docToMarkdown(doc);
  const back = markdownToDoc(md);
  return { md, back };
}

function expectLossless(doc: PMNode) {
  const { md, back } = roundTrip(doc);
  expect(back.toJSON(), `markdown was:\n${md}`).toEqual(normalizeForMarkdown(doc).toJSON());
  expect(docToMarkdown(back)).toBe(md); // stable on re-save
}

/** the same text in a scene on the novel page gives the same Markdown, and reads back the same */
function sameInScene(doc: PMNode, md: string) {
  const page = pageSchema();
  const scene = (d: PMNode) => page.node('scene', { id: 'e1' }, Fragment.fromJSON(page, d.content.toJSON()));
  return sceneToMarkdown(scene(doc)) === md && toScene(page, 'e1', md).eq(scene(normalizeForMarkdown(doc)));
}

const wordsOnPage = (d: PMNode) => countWords(d.textBetween(0, d.content.size, '\n', ' ')); // as in RichEditor

const p = (...content: (PMNode | string)[]) =>
  s.node('paragraph', null, Fragment.fromArray(content.map((c) => (typeof c === 'string' ? s.text(c) : c))));
const t = (text: string, ...marks: Mark[]) => s.text(text, marks);
const m = (name: string, attrs?: Record<string, unknown>) => s.mark(name, attrs);
const doc = (...blocks: PMNode[]) => s.node('doc', null, blocks);

/** Numbers from 0 up to, not including, 1 (mulberry32). Math.imul keeps the products exact, so they do not soon repeat. */
function random(seed: number) {
  let n = seed;
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let x = Math.imul(n ^ (n >>> 15), n | 1);
    x = (x + Math.imul(x ^ (x >>> 7), x | 61)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
}

describe('markdown round trip (hand-picked cases)', () => {
  it('keeps every mark, including colours and combinations', () => {
    expectLossless(
      doc(
        p('Plain, ', t('bold', m('bold')), ', ', t('italic', m('italic')), ', ', t('struck', m('strike')), ', ', t('under', m('underline')), ', ', t('code', m('code')), '.'),
        p(...HIGHLIGHT_COLORS.map((c) => t(`${c.label} `, m('highlight', { color: c.id })))),
        p(t('bold and green', m('bold'), m('highlight', { color: 'green' })), ' then ', t('italic underline pink', m('italic'), m('underline'), m('highlight', { color: 'pink' }))),
        p('A ', t('link', m('link', { href: 'https://example.com/a_(b)', title: 'Say "hi"' })), ' here.'),
      ),
    );
  });

  it('keeps structure: headings, quotes, lists, code, rules, hard breaks', () => {
    expectLossless(
      doc(
        s.node('heading', { level: 1 }, [s.text('Chapter One')]),
        s.node('heading', { level: 3 }, [s.text('A smaller heading')]),
        s.node('blockquote', null, [p('Quoted ', t('text', m('italic'))), p('second paragraph')]),
        s.node('bulletList', { tight: true }, [s.node('listItem', null, [p('one')]), s.node('listItem', null, [p('two'), s.node('bulletList', { tight: true }, [s.node('listItem', null, [p('nested')])])])]),
        s.node('orderedList', { start: 3, tight: false }, [s.node('listItem', null, [p('three')]), s.node('listItem', null, [p('four')])]),
        s.node('codeBlock', { language: 'js' }, [s.text('const a = `x` + "```";\n  indented')]),
        s.node('horizontalRule'),
        p('line one', s.node('hardBreak'), 'line two'),
      ),
    );
  });

  it('keeps characters Markdown would otherwise eat', () => {
    for (const text of [
      '*not italic* _nor this_ `nor code` [nor link](x)',
      '# not a heading',
      '- not a list',
      '1. not a list either',
      '> not a quote',
      '<mark data-color="red">typed by hand</mark> <b>tags</b> &amp; &nbsp; entities',
      'back\\slash and ~~tildes~~ and == equals ==',
      'Ünïcödé, emoji 🐉, “quotes” — dashes…',
      '    four leading spaces and two trailing  ',
      'a  b   c (inner spaces)',
      '---',
      '+ plus',
      '***',
    ])
      expectLossless(doc(p(text)));
  });

  it('keeps empty paragraphs, including at the start and end', () => {
    expectLossless(doc(p(), p('text'), p(), p(), p('more'), p()));
  });

  it('handles awkward mark edges', () => {
    expectLossless(doc(p(t('a.', m('bold')), 'b')));
    expectLossless(doc(p('x', t(' spaced ', m('italic')), 'y')));
    expectLossless(doc(p(t('`ticks`', m('code')), ' and ', t('**', m('bold')))));
    expectLossless(doc(p(t('word', m('bold')), t('word', m('italic')))));
  });

  it('reads hand-written and older plain-text bodies sensibly', () => {
    const d = markdownToDoc('First line\nsecond line\n\nNew paragraph\r\n');
    expect(d.childCount).toBe(2);
    expect(d.firstChild!.textContent).toBe('First line second line');
    expect(markdownToDoc('').childCount).toBe(1);
    expect(docToMarkdown(markdownToDoc(''))).toBe('');
    const html = markdownToDoc('<div>\nraw html block\n</div>\n\nafter');
    expect(html.textContent).toContain('raw html block');
  });
});

function compact(d: PMNode): string {
  const out: string[] = [];
  d.forEach((b) => {
    const segs: string[] = [];
    b.forEach((n) => segs.push(`${n.marks.map((mk) => mk.type.name[0] + (mk.attrs.color ? mk.attrs.color[0] : '')).join('')}{${n.text ?? n.type.name}}`));
    out.push(`${b.type.name}(${segs.join('')})`);
  });
  return out.join(' | ');
}

describe('entry links', () => {
  it('store as [text](entry:ID) and read back as entry links, separate from web links', () => {
    const d = doc(
      s.node('paragraph', null, [
        s.text('Ask '),
        s.text('Edith', [m('entryLink', { id: 'e1ab' })]),
        s.text(' or read '),
        s.text('this', [m('link', { href: 'https://example.com', title: null })]),
        s.text('.'),
      ]),
    );
    const md = docToMarkdown(d);
    expect(md).toBe('Ask [Edith](entry:e1ab) or read [this](https://example.com).');
    const back = markdownToDoc(md);
    expect(back.eq(d)).toBe(true);
  });
  it('keeps marks inside and around a linked phrase', () => {
    const d = doc(s.node('paragraph', null, [s.text('the '), s.text('Northern', [m('bold'), m('entryLink', { id: 'x' })]), s.text(' fleet', [m('bold')])]));
    const back = markdownToDoc(docToMarkdown(d));
    expect(back.eq(normalizeForMarkdown(d))).toBe(true);
  });
  it('a bare "entry:" link is an ordinary link', () => {
    const back = markdownToDoc('[x](entry:)');
    expect(back.firstChild!.firstChild!.marks.map((k) => k.type.name)).toEqual(['link']);
  });
});

describe('text that used to change or go missing when saved', () => {
  const heading = (...content: PMNode[]) => s.node('heading', { level: 2 }, content);
  const br = () => s.node('hardBreak');
  const item = (...blocks: PMNode[]) => s.node('listItem', null, blocks);
  const list = (...items: PMNode[]) => s.node('bulletList', { tight: true }, items);
  const nest = (depth: number, wrap: (inner: PMNode) => PMNode) => {
    let b = p('deepest');
    for (let i = 0; i < depth; i++) b = wrap(b);
    return b;
  };

  it('keeps deeply nested bullets and quotes, and the text after them', () => {
    for (const depth of [9, 10, 11, 40]) {
      expectLossless(doc(nest(depth, (b) => list(b.type.name === 'paragraph' ? item(b) : item(p('above'), b))), p('after')));
      expectLossless(doc(nest(depth * 2, (b) => s.node('blockquote', null, [b])), p('after')));
    }
  });

  it('keeps a paragraph that holds only a line break', () => {
    expectLossless(doc(p(br())));
    expectLossless(doc(p('before'), p(br()), p(br()), p('after')));
    expectLossless(doc(s.node('blockquote', null, [p(br()), p('quoted')])));
    expectLossless(doc(list(item(p(br())), item(p('two')), item(p(br())))));
    expectLossless(doc(list(item(p('one'), p(br()), p('more')))));
    // Next to a space that does not wrap, too.
    expectLossless(doc(p(br(), '\u00a0')));
    expectLossless(doc(p('\u00a0', br())));
    // Typed by hand, the same letters stay letters.
    expectLossless(doc(p('<br>')));
    expect(markdownToDoc('<br>\nand more').textContent).toBe('<br>\nand more');
  });

  it('keeps "#" at the end of a heading', () => {
    for (const text of ['New #', 'New ##', '# #', 'New\t#', 'New # ', 'C#', 'New \\#']) expectLossless(doc(heading(t(text))));
    expectLossless(doc(heading(t('New', m('bold')), t(' #'))));
    expect(docToMarkdown(doc(heading(t('New', m('bold')), t(' #'))))).toBe('## **New** \\#');
    // Only where Markdown would drop it, so that other headings are written as before.
    expect(docToMarkdown(doc(heading(t('C#'))))).toBe('## C#');
    expect(docToMarkdown(doc(heading(t('New #', m('italic')))))).toBe('## *New #*');
  });

  it('keeps the lines of a split code block as line breaks', () => {
    const start = doc(p('before'), s.node('codeBlock', null, [t('one\ntwo\n\n  three\nfour')]), p('after'));
    const inCode = 8 + 1 + 'one\nt'.length;
    const lines = [t('wo'), br(), br(), t('  three'), br(), t('four')];
    const editing = () => EditorState.create({ schema: s, doc: start }).tr;

    const dropped = editing().replaceRange(inCode, inCode, new Slice(Fragment.from([p('A'), p('B')]), 1, 1)).doc;
    expectLossless(dropped);
    expect(roundTrip(dropped).back.eq(doc(p('before'), s.node('codeBlock', null, [t('one\ntA')]), p('B', ...lines), p('after')))).toBe(true);

    const droppedHeading = editing().replaceRange(inCode, inCode, new Slice(Fragment.from([p('A'), heading(t('B'))]), 1, 1)).doc;
    expectLossless(droppedHeading);
    expect(roundTrip(droppedHeading).back.child(2).eq(heading(t('B'), ...lines))).toBe(true);

    const deleted = editing().delete(4, inCode).doc;
    expectLossless(deleted);
    expect(roundTrip(deleted).back.eq(doc(p('bef', ...lines), p('after')))).toBe(true);
  });

  it('keeps line breaks inside marked text', () => {
    expectLossless(doc(p(t('one\ntwo ', m('bold')), t('\nthree', m('code')), t('\n'))));
  });
});

describe('markdown round trip (random documents)', () => {
  const rnd = random(7);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const words = ['the', 'river', 'Kessel', '*', '_', '`', '#', '-', '1.', '>', '<', '&', '[', ']', '(', ')', '\\', '~', '!', '"', "'", '…', 'é', '  ', ' ', '.', ',', 'x*y', 'a_b', '==', '|', '+'];
  const markSets: (() => Mark[])[] = [
    () => [],
    () => [],
    () => [m('bold')],
    () => [m('italic')],
    () => [m('bold'), m('italic')],
    () => [m('strike')],
    () => [m('underline')],
    () => [m('code')],
    () => [m('highlight', { color: pick(HIGHLIGHT_COLORS).id })],
    () => [m('bold'), m('highlight', { color: pick(HIGHLIGHT_COLORS).id })],
    () => [m('italic'), m('underline')],
    () => [m('entryLink', { id: pick(['e1', 'eAb_9-x', 'z']) })],
    () => [m('bold'), m('entryLink', { id: 'e2' })],
    () => [m('entryLink', { id: 'e3' }), m('highlight', { color: 'green' })],
  ];
  const randText = () => {
    let out = '';
    const n = 1 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) out += (i ? ' ' : '') + pick(words);
    return out;
  };
  const randPara = () => {
    const parts: PMNode[] = [];
    const n = Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const text = randText();
      if (!text) continue;
      const marks = pick(markSets)();
      parts.push(s.text(text, marks.length ? schema.marks.bold.schema.marks ? marks : marks : marks));
    }
    return s.node('paragraph', null, Fragment.fromArray(parts));
  };

  it('5000 random paragraphs survive save and reload, also in a scene on the novel page', () => {
    const failures: string[] = [];
    let miscounted = 0;
    for (let i = 0; i < 5000; i++) {
      const d = doc(randPara(), randPara());
      const { md, back } = roundTrip(d);
      if (wordsInMarkdown(md) !== wordsOnPage(d)) miscounted++;
      if (JSON.stringify(back.toJSON()) !== JSON.stringify(normalizeForMarkdown(d).toJSON()) || docToMarkdown(back) !== md || !sameInScene(d, md)) failures.push(`WANT ${compact(d)}\nMD   ${JSON.stringify(md)}\nGOT  ${compact(back)}`);
    }
    if (failures.length) console.log(failures.length + ' failures\n' + failures.slice(0, 8).join('\n\n'));
    expect(failures.length).toBe(0);
    expect(miscounted, 'texts with another number of words in the list than on the page').toBe(0);
  });
});

describe('markdown round trip (random structure)', () => {
  const rnd = random(99);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const texts = ['Kessel', 'river *', '_x_', '1. one', '- dash', '# hash', '> q', 'a\\b', '<tag>', '&amp;', '  pad  ', 'é…', '`tick`', '+'];
  const marks = [[], [], ['bold'], ['italic'], ['highlight'], ['underline'], ['bold', 'italic'], ['strike'], ['entryLink'], ['italic', 'entryLink']];
  const inline = () => {
    const out: PMNode[] = [];
    const n = 1 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      if (i > 0 && rnd() < 0.15) out.push(s.node('hardBreak'));
      out.push(s.text(pick(texts), pick(marks).map((k) => (k === 'highlight' ? m(k, { color: pick(HIGHLIGHT_COLORS).id }) : k === 'entryLink' ? m(k, { id: pick(['e1', 'e2']) }) : m(k)))));
    }
    return Fragment.fromArray(out);
  };
  const para = () => (rnd() < 0.08 ? s.node('paragraph') : s.node('paragraph', null, inline()));
  const block = (depth: number): PMNode => {
    const r = rnd();
    if (depth < 2 && r < 0.15) return s.node('blockquote', null, [block(depth + 1), ...(rnd() < 0.5 ? [para()] : [])]);
    if (depth < 2 && r < 0.35) {
      const type = rnd() < 0.5 ? 'bulletList' : 'orderedList';
      const tight = rnd() < 0.6;
      const items = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () =>
        s.node('listItem', null, [para(), ...(!tight && rnd() < 0.3 ? [block(depth + 1)] : [])]),
      );
      return s.node(type, type === 'orderedList' ? { start: 1 + Math.floor(rnd() * 5), tight } : { tight }, items);
    }
    if (r < 0.45) return s.node('heading', { level: 1 + Math.floor(rnd() * 3) }, inline());
    if (r < 0.5) return s.node('horizontalRule');
    return para();
  };

  it('1000 random documents with lists, quotes and headings survive save and reload, also in a scene on the novel page', () => {
    const failures: string[] = [];
    let miscounted = 0;
    for (let i = 0; i < 1000; i++) {
      const d = s.node('doc', null, Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => block(0)));
      const md = docToMarkdown(d);
      const back = markdownToDoc(md);
      if (wordsInMarkdown(md) !== wordsOnPage(d)) miscounted++;
      if (!back.eq(normalizeForMarkdown(d)) || docToMarkdown(back) !== md || !sameInScene(d, md)) {
        const w = normalizeForMarkdown(d);
        let k = 0;
        while (k < Math.min(w.childCount, back.childCount) && w.child(k).eq(back.child(k))) k++;
        const show = (x: PMNode | null) => (x ? x.toString() : '∅');
        failures.push(`MD   ${JSON.stringify(md)}\nWANT ${show(k < w.childCount ? w.child(k) : null)}\nGOT  ${show(k < back.childCount ? back.child(k) : null)}`);
      }
    }
    if (failures.length) console.log(failures.length + ' failures\n' + failures.slice(0, 3).join('\n\n'));
    expect(failures.length).toBe(0);
    expect(miscounted, 'documents with another number of words in the list than on the page').toBe(0);
  });
});

describe('documents from the editor', () => {
  it('serializes a document built on the editor schema (extra plugins, same structure)', async () => {
    const { getSchema, Extension } = await import('@tiptap/core');
    const { documentExtensions } = await import('./editorSchema');
    const other = getSchema([...documentExtensions(), Extension.create({ name: 'extra' })]);
    const d = other.node('doc', null, [
      other.node('paragraph', null, [other.text('Hello '), other.text('there', [other.mark('bold')]), other.text(' a.', [other.mark('highlight', { color: 'green' })])]),
    ]);
    const md = docToMarkdown(d);
    expect(md).toBe('Hello **there**<mark data-color="green"> a.</mark>');
    expect(markdownToDoc(md).toJSON()).toEqual(d.toJSON());
  });
});

describe('word counts', () => {
  it('counts words in text and Markdown', () => {
    expect(countWords("The dwarves' hall — twenty-two doors, 3 keys.")).toBe(7);
    expect(wordsInMarkdown('# Title\n\n**Bold** words and <mark data-color="green">marked text</mark>.')).toBe(6);
    expect(wordsInMarkdown('')).toBe(0);
  });

  it('reading time: nothing for an empty text, and at least a minute for any other', () => {
    expect([0, 1, 250, 374, 375, 150_000].map(minutesToRead)).toEqual([0, 1, 1, 1, 2, 600]);
  });

  it('gives the same number for the file as for the page', () => {
    // written by hand or by the app, with the words the page shows
    for (const [md, n] of [
      ['1. one\n2. two', 2],
      ['9) nine\n10) ten', 2],
      ['- one\n- two', 2],
      ['1\\. typed as text', 4],
      ['one<br>two', 2],
      ['**bo**ld and twenty-**two**', 3],
      ['less \\< than, more > than', 4],
      ['\\<tag> and \\&amp;', 3],
      ['Tom &amp; Jerry', 2],
      ['&#9;tab, &#32;space&#32;', 2],
      ['[old Kessel](entry:e1-x) and [a site](https://x.y/z_\\(b\\) "its title")', 5],
      ['before\n\n---\n\nafter', 2],
      ['- one\n\n<!-- -->\n\n- two', 2],
      ['```js\nlet x\n```', 2],
      ['![a map](map.png) here', 1],
    ] as const) {
      expect(wordsOnPage(markdownToDoc(md)), md).toBe(n);
      expect(wordsInMarkdown(md), md).toBe(n);
    }
  });
});
