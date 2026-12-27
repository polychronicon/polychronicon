// A Word file (.docx) of what is exported: its parts by name. The main process puts them together in one file (electron/zip.ts).
// A .docx is a zip with XML in it, as in the standard ECMA-376. Word is strict: in w:pPr and w:rPr the order of the elements counts,
// and one sign or address that is not allowed makes it refuse the whole file.

import type { Node as PMNode } from '@tiptap/pm/model';
import { type Book, docOf, markOf, STARS, webAddress } from './book';
import type { HighlightColor } from './editorSchema';

/** The six highlights on white paper. As a background, because the highlights of Word itself have no such orange or purple. */
export const ON_PAPER: Record<HighlightColor, string> = { yellow: 'FFF0A6', green: 'C9EBCF', blue: 'CDE0FF', pink: 'FBD3E6', orange: 'FFDDB8', purple: 'E4D6FA' };

/** Without the signs that XML does not allow, such as half of an emoji. */
export const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

const SERIF = 'Georgia';
const MONO = 'Consolas';
const font = (name: string) => `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:cs="${name}"/>`;

/** one step to the right, in twentieths of a point (half an inch) */
const STEP = 720;
/** more to the right than this, there is no room left for the text */
const MOST = 6000;
/** Word has nine levels of a list */
const LEVELS = 9;

/** where a block stands */
interface Around {
  quotes: number;
  /** the lists around it */
  lists: number;
  tight: boolean;
  /** the numbering that gives this paragraph its sign */
  num?: number;
}

export function toDocx(book: Book): Record<string, string> {
  const links: string[] = [];
  /** the first number of each numbered list; its place here gives the numbering */
  const starts: { level: number; start: number }[] = [];
  const places = new Map(book.parts.map((x, i) => [x.id, i]));
  const bookmark = (i: number) => `entry_${i + 1}`;

  const run = (n: PMNode, linked: boolean): string => {
    if (n.type.name === 'hardBreak') return '<w:r><w:br/></w:r>';
    const has = (name: string) => !!markOf(n, name);
    const color = markOf(n, 'highlight')?.attrs.color as HighlightColor | undefined;
    const shade = color ? (ON_PAPER[color] ?? ON_PAPER.yellow) : has('code') ? 'F0F0F0' : null;
    const look = [
      linked && '<w:rStyle w:val="Hyperlink"/>',
      has('code') && font(MONO),
      has('bold') && '<w:b/>',
      has('italic') && '<w:i/>',
      has('strike') && '<w:strike/>',
      has('code') && '<w:sz w:val="21"/>',
      has('underline') && '<w:u w:val="single"/>',
      shade && `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>`,
    ].filter(Boolean);
    return `<w:r>${look.length ? `<w:rPr>${look.join('')}</w:rPr>` : ''}${letters(n.text!)}</w:r>`;
  };

  /** the runs of a paragraph, with those of one link together */
  const inline = (block: PMNode): string => {
    let out = '';
    let open: string | null = null;
    const close = () => {
      if (open) out += '</w:hyperlink>';
      open = null;
    };
    block.forEach((n) => {
      const to = linkOf(n);
      if (to !== open) {
        close();
        if (to) out += to;
        open = to;
      }
      out += run(n, !!to);
    });
    close();
    return out;
  };
  /** the start of a link, or null */
  const linkOf = (n: PMNode): string | null => {
    const entry = markOf(n, 'entryLink');
    if (entry) return places.has(entry.attrs.id) ? `<w:hyperlink w:anchor="${bookmark(places.get(entry.attrs.id)!)}" w:history="1">` : null;
    const address = webAddress(markOf(n, 'link')?.attrs.href);
    if (!address) return null;
    if (!links.includes(address)) links.push(address);
    return `<w:hyperlink r:id="rIdLink${links.indexOf(address) + 1}" w:history="1">`;
  };

  const paragraph = (style: string | null, content: string, at: Around): string => {
    const left = Math.min(MOST, STEP * (at.quotes + at.lists));
    const props = [
      style && `<w:pStyle w:val="${style}"/>`,
      at.num && `<w:numPr><w:ilvl w:val="${Math.min(LEVELS, at.lists) - 1}"/><w:numId w:val="${at.num}"/></w:numPr>`,
      left && `<w:ind w:left="${left}"${at.num ? ' w:hanging="360"' : ''}/>`,
      at.lists && !at.tight && '<w:contextualSpacing w:val="0"/>',
    ].filter(Boolean);
    return `<w:p>${props.length ? `<w:pPr>${props.join('')}</w:pPr>` : ''}${content}</w:p>`;
  };

  const blocks = (parent: PMNode, around: Around): string => {
    let out = '';
    parent.forEach((n, _offset, i) => {
      const name = n.type.name;
      const at = { ...around, num: i ? undefined : around.num }; // only the first paragraph of an item has its sign
      if (name === 'blockquote') out += blocks(n, { ...at, quotes: at.quotes + 1 });
      else if (name === 'bulletList' || name === 'orderedList') {
        const lists = at.lists + 1;
        let num = 1;
        if (name === 'orderedList') num = starts.push({ level: Math.min(LEVELS, lists) - 1, start: Math.max(0, n.attrs.start ?? 1) }) + 1;
        n.forEach((item) => void (out += blocks(item, { ...at, lists, tight: n.attrs.tight !== false, num })));
      } else if (name === 'horizontalRule') out += stars();
      else if (name === 'heading') out += paragraph(`Heading${Math.min(6, n.attrs.level + book.shift)}`, inline(n), at);
      else if (name === 'codeBlock') out += paragraph('Code', n.textContent ? `<w:r>${letters(n.textContent)}</w:r>` : '', at);
      else out += paragraph(at.lists ? 'ListParagraph' : at.quotes ? 'Quote' : null, inline(n), at);
    });
    return out;
  };

  let body = book.isNovel ? `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r>${letters(book.name)}</w:r></w:p>` : '';
  book.parts.forEach((part, i) => {
    const here = `<w:bookmarkStart w:id="${i}" w:name="${bookmark(i)}"/><w:bookmarkEnd w:id="${i}"/>`;
    if (part.apart) body += stars();
    if (part.title === null) body += here;
    else body += `<w:p><w:pPr><w:pStyle w:val="Heading${part.level}"/>${part.chapter ? '<w:pageBreakBefore/>' : ''}</w:pPr>${here}<w:r>${letters(part.title)}</w:r></w:p>`;
    const doc = docOf(part);
    if (doc) body += blocks(doc, { quotes: 0, lists: 0, tight: true });
  });

  return {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${TYPE}.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="${TYPE}.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${PACKAGE}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${HEAD}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(book.name)}</dc:title></cp:coreProperties>`,
    'word/document.xml': `${HEAD}<w:document ${W} ${R}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${OFFICE}/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="${OFFICE}/settings" Target="settings.xml"/>${links.map((href, i) => `<Relationship Id="rIdLink${i + 1}" Type="${OFFICE}/hyperlink" Target="${xml(href)}" TargetMode="External"/>`).join('')}</Relationships>`,
    'word/styles.xml': STYLES,
    'word/numbering.xml': numbering(starts),
    // without this, Word opens the file as one of an old version
    'word/settings.xml': `${HEAD}<w:settings ${W}><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
  };
}

const stars = () => `<w:p><w:pPr><w:pStyle w:val="SceneBreak"/></w:pPr><w:r><w:t>${STARS}</w:t></w:r></w:p>`;

/** text in a run; a tab and a new line are elements of their own */
const letters = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .split(/([\n\t])/)
    .map((x) => (x === '\n' ? '<w:br/>' : x === '\t' ? '<w:tab/>' : xml(x) && `<w:t xml:space="preserve">${xml(x)}</w:t>`))
    .join('');

// ---- numbering.xml ------------------------------------------------------------

/** Numbering 1 is for all lists with dots. Every numbered list has one of its own, so that each starts at its own number. */
function numbering(starts: { level: number; start: number }[]): string {
  const levels = (format: string, sign: (i: number) => string) =>
    Array.from({ length: LEVELS }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${sign(i)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${STEP * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
  return `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${levels('bullet', () => '•')}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${levels('decimal', (i) => `%${i + 1}.`)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${starts
    .map(({ level, start }, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`)
    .join('')}</w:numbering>`;
}

// ---- styles.xml -----------------------------------------------------------------

const style = (id: string, name: string, paragraph: string, letters = '', based = 'Normal') =>
  `<w:style w:type="paragraph"${/^(Code|SceneBreak)$/.test(id) ? ' w:customStyle="1"' : ''} w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based}"/>${/^(Title|heading)/.test(name) ? '<w:next w:val="Normal"/>' : ''}<w:qFormat/>${paragraph && `<w:pPr>${paragraph}</w:pPr>`}${letters && `<w:rPr>${letters}</w:rPr>`}</w:style>`;

/** Built-in names, so that the headings come up in the navigation of Word and the outline of Google Docs. */
const STYLES = `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr>${font(SERIF)}<w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>${[
  style('Title', 'Title', '<w:spacing w:before="1200" w:after="600"/><w:jc w:val="center"/>', '<w:b/><w:sz w:val="52"/>'),
  ...[36, 30, 27, 25, 23, 23].map((size, i) =>
    style(`Heading${i + 1}`, `heading ${i + 1}`, `<w:keepNext/><w:keepLines/><w:spacing w:before="${i ? 280 : 480}" w:after="120" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="${i}"/>`, `<w:b/>${i === 5 ? '<w:i/>' : ''}<w:sz w:val="${size}"/>`),
  ),
  style('Quote', 'Quote', `<w:pBdr><w:left w:val="single" w:sz="12" w:space="10" w:color="C8C8C8"/></w:pBdr><w:ind w:left="${STEP}"/>`),
  style('ListParagraph', 'List Paragraph', `<w:ind w:left="${STEP}"/><w:contextualSpacing/>`),
  style('Code', 'Code', '<w:shd w:val="clear" w:color="auto" w:fill="F5F5F5"/><w:spacing w:line="252" w:lineRule="auto"/>', `${font(MONO)}<w:sz w:val="20"/>`),
  style('SceneBreak', 'Scene Break', '<w:spacing w:before="240" w:after="240"/><w:jc w:val="center"/>'),
].join('')}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
