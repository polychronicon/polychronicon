import { crc32, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { zip } from '../../electron/zip';
import { bookOf, fileNameOf, toMarkdown, toPlainText, webAddress, type What } from './book';
import { ON_PAPER, toDocx } from './docx';
import { editorSchema, HIGHLIGHT_COLORS } from './editorSchema';
import { docToMarkdown, markdownToDoc } from './markdown';
import { newEntry, newProject, type Project } from './model';
import { toWebPage } from './webPage';

/** every format of the editor */
const ALL = `# One

## Two

A **bold** *italic* ~~struck~~ <u>under</u> \`code\` word, all: ***<u>~~four~~</u>***.\\
After a break <mark>yellow</mark> <mark data-color="green">green</mark> <mark data-color="blue">blue</mark> <mark data-color="pink">pink</mark> <mark data-color="orange">orange</mark> <mark data-color="purple">purple</mark>.

A [web **link**](https://example.com/a?b=1&c=2), [here](entry:b), [away](entry:gone) and [no address](notes.txt).

> A quote
>
> > in a quote
>
> - with a list

- dot
  - deeper

    more of it
- dot two

3. three
4. four
   1. inside

&nbsp;

---

\`\`\`js
let a = "<b>";
	tab  two
\`\`\`

###### Six`;

function world(bodies: Record<string, string>, novel?: Project['novels'][number]): Project {
  const p = newProject('My: World');
  for (const [id, body] of Object.entries(bodies)) p.entries[id] = { ...newEntry(id.toUpperCase()), id, body };
  if (novel) p.novels = [novel];
  return p;
}
const all: What = { kind: 'all' };
const full = () => world({ a: ALL, b: 'Second & <last>.' });
const make = (p: Project, what: What = all) => bookOf(p, Object.keys(p.entries), what);

/** the texts of a file, after a check that every element is closed where it should be */
function wellFormed(text: string): string[] {
  const open: string[] = [];
  const out: string[] = [];
  for (const [, words, tag] of text.replace(/^<\?xml[^>]*\?>|^<!doctype html>/, '').matchAll(/([^<]*)(<[^>]*>)?/g)) {
    expect(words.replace(/&(amp|lt|gt|quot|nbsp);/g, '')).not.toMatch(/&/);
    if (words.trim()) out.push(words);
    if (!tag) continue;
    expect(tag).toMatch(/^<\/[\w:-]+>$|^<[\w:-]+(\s+[\w:-]+="[^"<]*")*\s*\/?>$/);
    const name = /[\w:-]+/.exec(tag)![0];
    if (tag[1] === '/') expect(open.pop()).toBe(name);
    else if (!tag.endsWith('/>') && !['br', 'meta'].includes(name)) open.push(name);
  }
  expect(open).toEqual([]);
  return out;
}
const unXml = (s: string) => s.replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
/** the paragraphs of a Word file: their style and their text */
const paragraphs = (parts: Record<string, string>) =>
  [...parts['word/document.xml'].matchAll(/<w:p>(.*?)<\/w:p>/g)].map(([, x]) => [
    /<w:pStyle w:val="(\w+)"/.exec(x)?.[1] ?? '',
    unXml(x.replace(/<w:br\/>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '')),
  ]);

describe('what goes into an exported file', () => {
  it('the text for these tests has every format of the editor', () => {
    const seen = new Set<string>();
    const doc = markdownToDoc(ALL);
    doc.descendants((n) => {
      seen.add(n.type.name);
      for (const m of n.marks) seen.add(m.type.name);
    });
    const { nodes, marks } = editorSchema();
    expect([...Object.keys(nodes), ...Object.keys(marks)].filter((x) => x !== 'doc' && !seen.has(x))).toEqual([]);
    expect(Object.keys(ON_PAPER)).toEqual(HIGHLIGHT_COLORS.map((c) => c.id));
  });

  it('entries come in timeline order, chosen or all', () => {
    const p = world({ a: 'x', b: 'y', c: 'z' });
    const titles = (what: What) => bookOf(p, ['c', 'a', 'b'], what).parts.map((x) => x.title);
    expect(titles(all)).toEqual(['C', 'A', 'B']);
    expect(titles({ kind: 'entries', ids: ['b', 'c', 'gone'] })).toEqual(['C', 'B']);
    expect(bookOf(p, ['c', 'a', 'b'], { kind: 'entries', ids: ['b'] }).name).toBe('B');
  });

  const novel = { id: 'n', name: 'The Novel', contents: [{ scene: 'a' }, { chapter: 'c1', title: 'Start' }, { scene: 'b' }, { scene: 'empty' }, { scene: 'gone' }, { scene: 'c' }, { chapter: 'c2', title: 'End' }, { scene: 'd' }] };
  const book = (sceneTitles: boolean) => make(world({ a: 'Text a', b: '# In b\n\nText b', c: 'Text c, [to d](entry:d)', d: 'Text d', empty: '' }, novel), { kind: 'novel', id: 'n', sceneTitles });

  it('a novel: its order, stars only between two scenes of one chapter, and scenes without a file counted', () => {
    expect(book(false).parts.map((x) => [x.id, x.title, x.apart])).toEqual([
      ['a', null, false], ['c1', 'Start', false], ['b', null, false], ['empty', null, false], ['c', null, true], ['c2', 'End', false], ['d', null, false],
    ]);
    expect(book(false).missing).toBe(1);
    expect(toMarkdown(book(false))).toBe('# The Novel\n\nText a\n\n## Start\n\n### In b\n\nText b\n\n---\n\nText c, to d\n\n## End\n\nText d\n');
    expect(paragraphs(toDocx(book(false)))).toEqual([
      ['Title', 'The Novel'], ['', 'Text a'], ['Heading1', 'Start'], ['Heading2', 'In b'], ['', 'Text b'], ['SceneBreak', '⁂'], ['', 'Text c, to d'], ['Heading1', 'End'], ['', 'Text d'],
    ]);
    expect(toDocx(book(false))['word/document.xml'].match(/<w:pStyle w:val="Heading1"\/><w:pageBreakBefore\/>/g)).toHaveLength(2);
    expect(toPlainText(book(false)).replace(/\r/g, '')).toBe('\uFEFFThe Novel\n\nText a\n\nStart\n\nIn b\n\nText b\n\n⁂\n\nText c, to d\n\nEnd\n\nText d\n');
  });
  it('a novel with the titles of its scenes, which stand below the chapters', () => {
    expect(paragraphs(toDocx(book(true))).filter(([style]) => style).map((x) => x.join(' '))).toEqual(['Title The Novel', 'Heading2 A', 'Heading1 Start', 'Heading2 B', 'Heading3 In b', 'Heading2 EMPTY', 'Heading2 C', 'Heading1 End', 'Heading2 D']);
    expect(toMarkdown(book(true))).toContain('### C\n\nText c, [to d](#d)');
    expect(toWebPage(book(true))).toContain('<h2 id="entry-5">C</h2>\n<p>Text c, <a href="#entry-7">to d</a></p>');
  });
});

describe('no address of the app is left, and links lead somewhere', () => {
  it.each([['Word', (b: ReturnType<typeof make>) => Object.values(toDocx(b)).join('\n')], ['a web page', toWebPage], ['Markdown', toMarkdown], ['plain text', toPlainText]])('in %s', (name, write) => {
    for (const what of [all, { kind: 'entries', ids: ['a'] } as What]) {
      const text = write(make(full(), what));
      expect(text).not.toContain('entry:');
      if (name !== 'Markdown') expect(text).not.toContain('notes.txt'); // no program finds a file beside the project; Markdown keeps what the writer typed
      expect(text).toContain('away');
      expect(text).toContain('https://example.com/a?b=1');
    }
  });
  it('Word: a link leads to a bookmark that is there, or to a relation', () => {
    const parts = toDocx(make(full()));
    const doc = parts['word/document.xml'];
    const anchors = [...doc.matchAll(/w:anchor="(\w+)"/g)].map((x) => x[1]);
    expect(anchors).toEqual(['entry_2']);
    expect(doc).toContain('<w:bookmarkStart w:id="1" w:name="entry_2"/><w:bookmarkEnd w:id="1"/><w:r><w:t xml:space="preserve">B</w:t>');
    const ids = [...doc.matchAll(/r:id="(\w+)"/g)].map((x) => x[1]);
    expect(ids).toEqual(['rIdLink1']); // one link, although a part of it is bold
    expect(parts['word/_rels/document.xml.rels']).toContain('Id="rIdLink1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/a?b=1&amp;c=2" TargetMode="External"');
  });
  it('addresses', () => {
    expect(webAddress('www.example.com')).toBe('https://www.example.com/');
    expect(webAddress('mailto:a@example.com')).toBe('mailto:a@example.com');
    expect(webAddress('https://example.com/a b"<c>')).not.toMatch(/[ "<>]/);
    for (const bad of ['notes.txt', 'javascript:alert(1)', 'file:///c:/x', 'https://', '', null, `https://example.com/${'a'.repeat(3000)}`]) expect(webAddress(bad)).toBeNull();
  });
});

describe('Word', () => {
  const parts = toDocx(make(full()));
  const doc = parts['word/document.xml'];

  it('every part is well-formed', () => {
    for (const text of Object.values(parts)) wellFormed(text);
  });
  it('every letter arrives, in a paragraph with the right style', () => {
    expect(paragraphs(parts)).toEqual([
      ['Heading1', 'A'], ['Heading2', 'One'], ['Heading3', 'Two'],
      ['', 'A bold italic struck under code word, all: four.\nAfter a break yellow green blue pink orange purple.'],
      ['', 'A web link, here, away and no address.'],
      ['Quote', 'A quote'], ['Quote', 'in a quote'], ['ListParagraph', 'with a list'],
      ['ListParagraph', 'dot'], ['ListParagraph', 'deeper'], ['ListParagraph', 'more of it'], ['ListParagraph', 'dot two'],
      ['ListParagraph', 'three'], ['ListParagraph', 'four'], ['ListParagraph', 'inside'],
      ['', ''], ['SceneBreak', '⁂'], ['Code', 'let a = "<b>";\n\ttab  two'], ['Heading6', 'Six'],
      ['Heading1', 'B'], ['', 'Second & <last>.'],
    ]);
  });
  const lookOf = (text: string) => new RegExp(`<w:r>(?:<w:rPr>((?:(?!</w:rPr>).)*)</w:rPr>)?<w:t xml:space="preserve">${text}</w:t>`).exec(doc)![1] ?? '';
  it('the look of the letters', () => {
    expect(lookOf('bold')).toBe('<w:b/>');
    expect(lookOf('italic')).toBe('<w:i/>');
    expect(lookOf('struck')).toBe('<w:strike/>');
    expect(lookOf('under')).toBe('<w:u w:val="single"/>');
    expect(lookOf('four')).toBe('<w:b/><w:i/><w:strike/><w:u w:val="single"/>');
    expect(lookOf('code')).toContain('Consolas');
    for (const { id } of HIGHLIGHT_COLORS) expect(lookOf(id)).toBe(`<w:shd w:val="clear" w:color="auto" w:fill="${ON_PAPER[id]}"/>`);
    expect(new Set(Object.values(ON_PAPER)).size).toBe(6);
  });
  it('lists: a sign for the first paragraph of an item only, the depth, and each numbered list from its own number', () => {
    const at = (text: string) => new RegExp(`<w:pPr>((?:(?!</w:pPr>).)*)</w:pPr><w:r><w:t xml:space="preserve">${text}<`).exec(doc)![1];
    const num = (level: number, id: number) => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;
    expect(at('dot')).toContain(num(0, 1));
    expect(at('deeper')).toContain(num(1, 1));
    expect(at('more of it')).not.toContain('numPr');
    expect(at('three')).toContain(num(0, 2));
    expect(at('four')).toContain(num(0, 2));
    expect(at('inside')).toContain(num(1, 3));
    expect(parts['word/numbering.xml']).toContain('<w:num w:numId="2"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"/>');
    expect(parts['word/numbering.xml']).toContain('<w:num w:numId="3"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="1"><w:startOverride w:val="1"/>');
  });
  it('signs that XML does not allow are left out, and very deep lists stay on the paper', () => {
    const deep = Array.from({ length: 14 }, (_, i) => `${'  '.repeat(i)}- level ${i}`).join('\n');
    const odd = toDocx(make(world({ a: `half \ud83d of an emoji, \u0001 and \uffff, a whole one 😀\n\n${deep}` })));
    for (const text of Object.values(odd)) wellFormed(text);
    expect(paragraphs(odd)[1][1]).toBe('half  of an emoji,  and , a whole one 😀');
    expect(Math.max(...[...odd['word/document.xml'].matchAll(/w:ilvl w:val="(\d+)"/g)].map((x) => +x[1]))).toBe(8);
    expect(Math.max(...[...odd['word/document.xml'].matchAll(/w:left="(\d+)"/g)].map((x) => +x[1]).filter((x) => x !== 1440))).toBe(6000);
  });

  it('the file is a zip that gives back every part', () => {
    const file = zip(parts);
    const end = file.length - 22;
    expect(file.readUInt32LE(end)).toBe(0x06054b50);
    let at = file.readUInt32LE(end + 16);
    const back: Record<string, string> = {};
    for (let i = 0; i < file.readUInt16LE(end + 10); i++) {
      expect(file.readUInt32LE(at)).toBe(0x02014b50);
      const [packed, size, name, start] = [file.readUInt32LE(at + 20), file.readUInt32LE(at + 24), file.readUInt16LE(at + 28), file.readUInt32LE(at + 42)];
      const path = file.toString('utf8', at + 46, at + 46 + name);
      const from = start + 30 + name;
      expect(file.toString('utf8', start + 30, from)).toBe(path);
      const text = inflateRawSync(file.subarray(from, from + packed));
      expect(text.length).toBe(size);
      expect([file.readUInt32LE(at + 16), file.readUInt32LE(start + 14)]).toEqual([crc32(text), crc32(text)]);
      back[path] = text.toString('utf8');
      at += 46 + name;
    }
    expect(at).toBe(end);
    expect(back).toEqual(parts);
    expect(Object.keys(back)[0]).toBe('[Content_Types].xml');
  });
});

describe('the web page, Markdown and plain text', () => {
  it('web page: well-formed, with every format', () => {
    const page = toWebPage(make(full()));
    wellFormed(page);
    for (const part of [
      '<title>My: World</title>', '<h1 id="entry-1">A</h1>', '<h2>One</h2>', '<h3>Two</h3>', '<h6>Six</h6>', '<strong>bold</strong>', '<em>italic</em>', '<s>struck</s>', '<u>under</u>', '<code>code</code>', '<br>',
      `<span style="background-color:#${ON_PAPER.purple}">purple</span>`, '<a href="https://example.com/a?b=1&amp;c=2">web </a>', '<a href="#entry-2">here</a>', 'away and no address',
      '<blockquote>\n<p>A quote</p>\n<blockquote>\n<p>in a quote</p>', '<ol start="3">', '<pre><code>let a = &quot;&lt;b&gt;&quot;;\n\ttab  two</code></pre>', '⁂', '<p>&nbsp;</p>', 'Second &amp; &lt;last&gt;.',
    ])
      expect(page).toContain(part);
  });
  it('Markdown: entries as they always were, exactly as in their files', () => {
    const p = world({ a: '\n* a star list\n* two\n\n__bold__  ', b: 'See [A](entry:a) and [gone](entry:x) **now**.' });
    p.entries.a.title = 'The Gate, 2';
    expect(toMarkdown(make(p))).toBe('# The Gate, 2\n\n* a star list\n* two\n\n__bold__\n\n# B\n\nSee [A](#the-gate-2) and gone **now**.\n');
  });
  /** entries with these titles and texts, and a last one with a link to each of them: where those links lead */
  const leadsTo = (entries: [title: string, body: string][], novel?: string) => {
    const p = world({});
    entries.forEach(([title, body], i) => (p.entries[`e${i}`] = { ...newEntry(title), id: `e${i}`, body }));
    p.entries.last = { ...newEntry('Links'), id: 'last', body: entries.map((_, i) => `[to ${i}](entry:e${i})`).join(' and ') };
    if (novel) p.novels = [{ id: 'n', name: novel, contents: Object.keys(p.entries).map((scene) => ({ scene })) }];
    const text = toMarkdown(make(p, novel ? { kind: 'novel', id: 'n', sceneTitles: true } : all));
    return [...text.matchAll(/\[to \d+\]\(([^)]*)\)/g)].map((x) => x[1]);
  };
  it('Markdown: links to entries with the same title lead to each of them', () => {
    expect(leadsTo([['The storm', ''], ['The Storm!', ''], ['The storm', '']])).toEqual(['#the-storm', '#the-storm-1', '#the-storm-2']);
    // a number that another title has already
    expect(leadsTo([['The storm 1', ''], ['The storm', ''], ['The storm', '']])).toEqual(['#the-storm-1', '#the-storm', '#the-storm-2']);
    expect(leadsTo([['The storm', ''], ['The storm', ''], ['The storm 1', ''], ['The storm', '']])).toEqual(['#the-storm', '#the-storm-1', '#the-storm-1-1', '#the-storm-2']);
  });
  it('Markdown: every heading of the file counts for that, in a text and the name of a novel too', () => {
    expect(leadsTo([['A', 'x\n\n## The *storm*\n\n> ### The storm\n\nThe storm\n---'], ['The storm', '# Links'], ['Not a # storm', '```\n# Z\n```'], ['Z', '']])).toEqual(['#a', '#the-storm-3', '#not-a--storm', '#z']);
    expect(leadsTo([['The storm', ''], ['The storm', '']], 'The storm')).toEqual(['#the-storm-1', '#the-storm-2']);
  });
  it('Markdown: the anchor is made from a title as other programs read it', () => {
    expect(leadsTo([['The *Old*  Gate', ''], ['The old gate', ''], ['old_gate', ''], ['Cafe\u0301', ''], ['C #', '']])).toEqual(['#the-old-gate', '#the-old-gate-1', '#old_gate', '#cafe\u0301', '#c']);
  });
  it('Markdown: a text with every format reads back as the same text', () => {
    const p = world({ a: ALL.replace(/\[(here|away|no address)\]\([^)]*\)/g, '$1') });
    expect(docToMarkdown(markdownToDoc(toMarkdown(make(p)).replace(/^# A\n\n/, '')))).toBe(docToMarkdown(markdownToDoc(p.entries.a.body)));
  });
  it('plain text', () => {
    const text = toPlainText(make(full())).replace(/\r/g, '');
    expect(text).toContain('A web link (https://example.com/a?b=1&c=2), here, away and no address.');
    expect(text).toContain('    A quote\n\n        in a quote\n\n    • with a list');
    expect(text).toContain('• dot\n    • deeper\n\n        more of it\n• dot two');
    expect(toPlainText(make(world({ a: '- x\n\n- y' })))).toContain('• x\r\n\r\n• y');
    expect(text).toContain('3. three\n4. four\n    1. inside');
    expect(text).toContain('let a = "<b>";\n\ttab  two');
    expect(toPlainText(make(full()))).not.toMatch(/[^\r]\n/);
  });
  it('nothing says who made a Word file: its properties are only the title', () => {
    const parts = toDocx(make(full()));
    expect(Object.keys(parts).filter((x) => x.startsWith('docProps/'))).toEqual(['docProps/core.xml']);
    expect([...parts['docProps/core.xml'].matchAll(/<(\w+:\w+)[ >]/g)].map((x) => x[1])).toEqual(['cp:coreProperties', 'dc:title']);
    expect(Object.values(parts).join('')).not.toMatch(/w:author|w:rsid|creator|lastModifiedBy/);
  });
  it('names of files', () => {
    expect(fileNameOf('Who: "me"/you?')).toBe('Who me you');
    expect(fileNameOf('...')).toBe('Export');
    expect(fileNameOf(`${'a'.repeat(99)} b`)).toBe('a'.repeat(99));
  });
});
