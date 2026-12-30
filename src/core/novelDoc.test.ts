import { describe, expect, it } from 'vitest';
import { closeHistory, history, isHistoryTransaction, redo, redoDepth, undo, undoDepth } from '@tiptap/pm/history';
import type { Node as PMNode, Slice } from '@tiptap/pm/model';
import { AllSelection, type Command, EditorState, Plugin, Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { serializeProject } from './format';
import { docToMarkdown, markdownToDoc } from './markdown';
import { type Entry, isTimeTag, newEntry, type Novel, type NovelItem, type Project } from './model';
import {
  addScenes, buildPage, contentsOf, crossesBorder, cursorAt, dropText, keepCursor, type Made, moveItem, newChapter, newScene, type Page, pageRules, pageSchema, placeOf, pressEnter,
  renameChapter, renewScenes, replaceSelected, sceneToMarkdown, splitScene, takeOut, toScene, unwrapScenes,
} from './novelDoc';
import { insertScenes } from './novel';
import { type DateConflict, type Memory, syncPage, whyNotFitting } from './novelSync';
import { setTags, updateEntry } from './ops';
import { numbers, randomTimeline, timeline } from './testTimeline';

const S = (scene: string): NovelItem => ({ scene });
const C = (chapter: string, title = chapter.toUpperCase()): NovelItem => ({ chapter, title });
const nameOf = (x: NovelItem) => ('scene' in x ? x.scene : x.chapter);
/** a contents list in short: scenes by id, chapters as [id] */
const short = (contents: NovelItem[]) => contents.map((x) => ('scene' in x ? x.scene : `[${x.chapter}]`)).join(' ');

/** Texts by scene id, and titles by chapter id (ids that start with "c"), in one novel "n". An id with "?" has no entry file. */
function novelOf(texts: Record<string, string>): Project {
  const ids = Object.keys(texts);
  const p = timeline(Object.fromEntries(ids.filter((id) => !/^c|\?/.test(id)).map((id) => [id, null])));
  for (const e of Object.values(p.entries)) e.body = texts[e.id];
  p.novels = [{ id: 'n', name: 'N', contents: ids.map((id) => (id.startsWith('c') ? C(id, texts[id]) : S(id))) }];
  return p;
}

const open = (doc: Page, refused?: () => void) => EditorState.create({ doc, plugins: [history(), pageRules(refused), keepCursor()] });
const found = (doc: Page, text: string) => {
  let at = -1;
  doc.descendants((n, pos) => {
    if (n.isText && n.text!.includes(text)) at = pos + n.text!.indexOf(text);
  });
  return at;
};

/** The page of such a novel. "{" and "}" in the texts are where the selection starts and ends; "{" alone is the cursor. */
function pageOf(texts: Record<string, string>, refused?: () => void): EditorState {
  let s = EditorState.create({ doc: buildPage(novelOf(texts), 'n') });
  const to = found(s.doc, '}');
  if (to >= 0) s = s.apply(s.tr.delete(to, to + 1));
  const from = found(s.doc, '{');
  if (from >= 0) s = s.apply(s.tr.delete(from, from + 1));
  const ready = open(s.doc, refused);
  return from < 0 ? ready : ready.apply(ready.tr.setSelection(TextSelection.create(s.doc, from, to < 0 ? from : to - 1)));
}

/** the page as texts by id again, with "^" at the cursor */
function shown(s: EditorState | null, cursor = true): Record<string, string> | null {
  if (!s) return null;
  s.doc.check();
  const { doc } = cursor ? s.tr.insertText('^', s.selection.head) : s;
  return Object.fromEntries(doc.children.map((n) => [n.attrs.id, n.type.name === 'chapter' ? n.textContent : sceneToMarkdown(n)]));
}

const after = (s: EditorState, tr: Transaction | null) => (tr ? s.apply(tr) : null);
const run = (s: EditorState, command: Command) => {
  let next = s;
  command(s, (tr) => void (next = s.apply(tr)));
  return next;
};
const selectAll = (s: EditorState) => s.apply(s.tr.setSelection(new AllSelection(s.doc)));
const cursorIn = (s: EditorState, text: string, plus = 0) => s.apply(s.tr.setSelection(TextSelection.create(s.doc, found(s.doc, text) + plus)));
/** the new ids that commands make up, as they appear on the page */
const madeIds = (s: EditorState) => (s.doc.attrs.made as Made[]).map((m) => m.id);

describe('the page of a novel', () => {
  it('holds the scenes and chapter titles in order; a scene with a missing file keeps its place out of sight', () => {
    const p = novelOf({ 'x?': '', a: 'One.', 'y?': '', 'z?': '', c1: 'The flight', b: '', c2: '' });
    const page = buildPage(p, 'n');
    expect(page.toString()).toBe('doc(scene(paragraph("One.")), chapter("The flight"), scene(paragraph), chapter)');
    expect(page.attrs).toEqual({ made: [], missing: [{ id: 'x?', after: null }, { id: 'y?', after: 'a' }, { id: 'z?', after: 'a' }] });
    expect(contentsOf(page)).toEqual(p.novels[0].contents);
    expect(buildPage({ ...p, novels: [] }, 'n').childCount).toBe(0);
  });

  it('opening a novel and closing it changes no entry and no novel file, whatever Markdown style the text has', () => {
    const p = novelOf({ a: '* one\n* two\n\n__bold__ and _italic_', c1: 'Title', 'x?': '', b: 'Setext\n======\n\n\n\ntext  \nbreak\n', d: '' });
    p.novels.push({ id: 'n2', name: 'Other', contents: [S('b'), S('a')] });
    const files = serializeProject(p);
    const page = buildPage(p, 'n');
    expect(syncPage(p, 'n', page, buildPage(p, 'n'), new Map()).project).toBe(p);

    // and an edit writes the scene it was made in, and nothing else
    const s = cursorIn(open(page), 'break');
    const next = syncPage(p, 'n', page, s.apply(s.tr.insertText('a ')).doc, new Map()).project;
    const now = serializeProject(next);
    expect(Object.keys(now).filter((f) => now[f] !== files[f])).toEqual(['entries/b--b.md']);
    expect(next.entries.b.body).toBe('# Setext\n\ntext\\\na break');
  });

  it('a scene gives the same Markdown as the Write view, and comes back the same', () => {
    const text = '# Head\n\nShe *ran* to [the gate](entry:e1).\n\n> A quote\n\n- one\n- <mark data-color="green">two</mark>\n\n---\n\n```js\ncode\n```';
    const scene = toScene(pageSchema(), 'a', text);
    expect(sceneToMarkdown(scene)).toBe(docToMarkdown(markdownToDoc(text)));
    expect(toScene(pageSchema(), 'a', sceneToMarkdown(scene)).eq(scene)).toBe(true);
  });
});

describe('editing across a border', () => {
  const cases: { what: string; page: Record<string, string>; deleted: Record<string, string>; typed: Record<string, string>; enter?: Record<string, string> }[] = [
    {
      what: 'removes the selected part of each scene; a chapter title in between stays, and a whole scene stays empty',
      page: { a: 'one\n\ntw{o\n\nthree', c1: 'Title', b: 'whole\n\nscene', d: 'x}y\n\nz' },
      deleted: { a: 'one\n\ntw^', c1: 'Title', b: '', d: 'y\n\nz' },
      typed: { a: 'one\n\ntwNEW^', c1: 'Title', b: '', d: 'y\n\nz' },
      enter: { a: 'one\n\ntw\n\n^', c1: 'Title', b: '', d: 'y\n\nz' },
    },
    {
      what: 'a line, bullet or quote that is selected to its end goes, and leaves no empty one behind',
      page: { a: '- one\n- tw{o', b: '> first\n\n- x}\n- y' },
      deleted: { a: '- one\n- tw^', b: '- y' },
      typed: { a: '- one\n- twNEW^', b: '- y' },
      enter: { a: '- one\n\n- tw\n\n  ^', b: '- y' },
    },
    {
      what: 'a scene that is selected from its first letter stays empty, also when it starts with a list',
      page: { a: '- {one\n  - two\n\nthree', b: 'x}y' },
      deleted: { a: '^', b: 'y' },
      typed: { a: 'NEW^', b: 'y' },
      enter: { a: '&nbsp;\n\n^', b: 'y' },
    },
    {
      what: 'a selected scene break goes too, at the end and at the start',
      page: { a: 'on{e\n\n---', b: '---\n\nx}y' },
      deleted: { a: 'on^', b: 'y' },
      typed: { a: 'onNEW^', b: 'y' },
    },
    {
      what: 'only a border is selected: no text goes',
      page: { a: 'one{', b: '}xy' },
      deleted: { a: 'one^', b: 'xy' },
      typed: { a: 'oneNEW^', b: 'xy' },
      enter: { a: 'one\n\n^', b: 'xy' },
    },
    {
      what: 'new text takes the format of the text it replaces',
      page: { a: 'one **t{wo** x', b: 'x}y' },
      deleted: { a: 'one **t^**', b: 'y' },
      typed: { a: 'one **tNEW^**', b: 'y' },
    },
    {
      what: 'from a chapter title: the title stays, and new text goes into the first selected scene',
      page: { c1: 'Ti{tle', a: 'one two', b: 'x}y' },
      deleted: { c1: 'Title', a: '^', b: 'y' },
      typed: { c1: 'Title', a: 'NEW^', b: 'y' },
    },
    {
      what: 'from a chapter title into one scene',
      page: { c1: 'Ti{tle', a: 'one t}wo\n\nthree' },
      deleted: { c1: 'Title', a: '^wo\n\nthree' },
      typed: { c1: 'Title', a: 'NEW^wo\n\nthree' },
    },
    {
      what: 'from a chapter title to the end of a line: new text gets a line of its own',
      page: { c1: 'Ti{tle', a: 'one}\n\nthree' },
      deleted: { c1: 'Title', a: '^\n\nthree' },
      typed: { c1: 'Title', a: 'NEW^\n\nthree' },
    },
    {
      what: 'into a chapter title: the title stays',
      page: { a: 'o{ne\n\ntwo', c1: 'Ti}tle', b: 'xy' },
      deleted: { a: 'o^', c1: 'Title', b: 'xy' },
      typed: { a: 'oNEW^', c1: 'Title', b: 'xy' },
    },
    {
      what: 'a line inside a bullet that holds another list: the inner list stays valid',
      page: { a: 'on{e', b: '- xy}\n  - z' },
      deleted: { a: 'on^', b: '- &nbsp;\n\n  - z' },
      typed: { a: 'onNEW^', b: '- &nbsp;\n\n  - z' },
    },
  ];
  for (const { what, page, deleted, typed, enter } of cases)
    it(what, () => {
      const s = pageOf(page);
      expect(crossesBorder(s.selection)).toBe(true);
      expect(shown(after(s, replaceSelected(s, '')))).toEqual(deleted);
      const t = after(s, replaceSelected(s, 'NEW'))!;
      expect(shown(t)).toEqual(typed);
      if (enter) expect(shown(after(s, pressEnter(s)))).toEqual(enter);
      expect(run(t, undo).doc.eq(s.doc)).toBe(true); // one undo restores every scene
    });

  it('"Select all" and one key press empties every scene and keeps them all', () => {
    const s = selectAll(pageOf({ a: 'one', c1: 'Title', b: '- two\n- three\n\n---', d: '' }));
    expect(shown(after(s, replaceSelected(s, '')))).toEqual({ a: '^', c1: 'Title', b: '', d: '' });
    expect(shown(after(s, replaceSelected(s, 'X')))).toEqual({ a: 'X^', c1: 'Title', b: '', d: '' });
  });

  it('is not possible when no scene is selected', () => {
    const titles = pageOf({ a: 'one', c1: 'Ti{tle', c2: 'Two}', b: 'x' });
    const empty = selectAll(pageOf({}));
    for (const s of [titles, empty]) {
      expect([replaceSelected(s, ''), replaceSelected(s, 'X'), replaceSelected(s, s.selection.content()), pressEnter(s)]).toEqual([null, null, null, null]);
    }
  });

  it('inside one scene or one title it is an ordinary edit', () => {
    const s = pageOf({ a: 'one {two} three', c1: 'Title' });
    expect(shown(after(s, replaceSelected(s, 'NEW')))).toEqual({ a: 'one NEW^ three', c1: 'Title' });
    const t = pageOf({ a: 'one', c1: 'T{itl}e' });
    expect(shown(after(t, replaceSelected(t, '')))).toEqual({ a: 'one', c1: 'T^e' });
  });

  it('text copied across a border arrives as ordinary paragraphs, and chapter titles as headings', () => {
    const copied = pageOf({ a: 'one\n\nt{wo', c1: 'Title', b: '- x\n- y', d: 'last} one' }).selection.content();
    expect(copied.content.firstChild!.type.name).toBe('scene');
    const into = pageOf({ e: 'in{side', c9: 'T' });
    expect(shown(after(into, replaceSelected(into, copied)))).toEqual({ e: 'inwo\n\n## Title\n\n- x\n- y\n\nlast^side', c9: 'T' });
    const across = pageOf({ e: 'in{side', c9: 'T', f: 'ou}t' });
    expect(shown(after(across, replaceSelected(across, copied)))).toEqual({ e: 'inwo\n\n## Title\n\n- x\n- y\n\nlast^', c9: 'T', f: 't' });
    // a copy of the whole page
    const all = selectAll(pageOf({ a: 'one', c1: 'Title', b: 'two' })).selection.content();
    expect(unwrapScenes(all).content.toString()).toBe('<paragraph("one"), heading("Title"), paragraph("two")>');
  });

  it('text pasted into a title is added as one line without formatting', () => {
    const copied = pageOf({ a: '# o{ne\n\n**two**\\\nthree', b: 'four}' }).selection.content();
    const s = pageOf({ c1: 'The {old }end', a: 'x' });
    const pasted = after(s, replaceSelected(s, copied))!;
    expect(shown(pasted)).toEqual({ c1: 'The ne two three four^end', a: 'x' });
  });

  it('Enter in a title moves the cursor to the text below it', () => {
    const s = pageOf({ c1: 'Ti{tle', a: 'one', c2: '' });
    expect(shown(after(s, pressEnter(s)))).toEqual({ c1: 'Title', a: '^one', c2: '' });
    expect(pressEnter(cursorIn(s, 'one'))).toBeNull(); // in a scene, Enter is the editor's own
    const last = pageOf({ a: 'one', c1: 'Ti{tle' });
    expect(pressEnter(last)).toBeNull();
  });

  describe('dropped text', () => {
    const page = { a: 'one t{wo', c1: 'Title', b: 'x}y', d: 'last\n\n---' };
    const drop = (texts: Record<string, string>, at: (s: EditorState) => number, move = true, slice?: Slice) => {
      const s = pageOf(texts);
      const next = after(s, dropText(s, slice ?? s.selection.content(), at(s), move));
      if (next) expect(run(next, undo).doc.eq(s.doc)).toBe(true);
      return shown(next);
    };
    it('goes from each scene and arrives in the scene it is dropped in', () => {
      expect(drop(page, (s) => found(s.doc, 'last') + 2)).toEqual({ a: 'one t', c1: 'Title', b: 'y', d: 'lawo\n\n## Title\n\nx^st\n\n---' });
      expect(drop(page, (s) => found(s.doc, 'one'))).toEqual({ a: 'wo\n\n## Title\n\nx^one t', c1: 'Title', b: 'y', d: 'last\n\n---' });
      expect(drop(page, (s) => found(s.doc, 'last') + 2, false)).toEqual({ a: 'one two', c1: 'Title', b: 'xy', d: 'lawo\n\n## Title\n\nx^st\n\n---' });
    });
    it('between two items it goes to the end of the scene above, or the start of the one below', () => {
      const between = (id: string) => (s: EditorState) => s.doc.children.slice(0, s.doc.children.findIndex((n) => n.attrs.id === id)).reduce((sum, n) => sum + n.nodeSize, 0);
      const one = { a: 'the {word} here', b: 'x\n\n---', c1: 'T', d: 'y' };
      expect(drop(one, between('c1'))).toEqual({ a: 'the  here', b: 'x\n\n---\n\nword^', c1: 'T', d: 'y' });
      expect(drop(one, between('d'))).toEqual({ a: 'the  here', b: 'x\n\n---', c1: 'T', d: 'word^\n\ny' });
      expect(drop({ a: 'the {word}', c1: 'T', c2: 'U' }, between('c2'))).toBeNull();
    });
    it('in a title it becomes one line; onto itself it does nothing', () => {
      expect(drop(page, (s) => found(s.doc, 'Title') + 5, false)).toEqual({ a: 'one two', c1: 'Titlewo Title x^', b: 'xy', d: 'last\n\n---' });
      expect(drop(page, (s) => found(s.doc, 'Title') + 2)).toBeNull();
      expect(drop({ a: 'one {two} three' }, (s) => s.selection.to)).toBeNull();
    });
  });
});

describe('any other change to the list of scenes and chapters', () => {
  it('is refused and reported, and the page stays as it is', () => {
    let refused = 0;
    const s = pageOf({ a: 'one', c1: 'Title', b: 'two\n\nmore', d: 'three' }, () => refused++);
    const { schema } = s;
    const scene = toScene(schema, 'new', 'x');
    const [a, c1, b] = s.doc.children.map((n) => n.nodeSize);
    const changes: Record<string, Transaction> = {
      'delete across a border': s.tr.delete(found(s.doc, 'one') + 1, found(s.doc, 'two') + 1),
      // the list stays the same here, and "two" would become a part of the title
      'delete from a title into the scene below it': s.tr.delete(found(s.doc, 'Title') + 2, found(s.doc, 'two')),
      'join two scenes': s.tr.join(a + c1 + b),
      'add a scene': s.tr.insert(0, scene),
      'remove a scene': s.tr.delete(0, a),
      'remove a chapter': s.tr.delete(a, a + c1),
      'swap a scene for another': s.tr.replaceWith(0, a, scene),
      'give a scene another id': s.tr.setNodeMarkup(0, null, { id: 'b2' }),
      'split a scene': s.tr.split(found(s.doc, 'one') + 1, 2),
      'replace everything': s.tr.replaceWith(0, s.doc.content.size, scene),
    };
    for (const [what, tr] of Object.entries(changes)) {
      expect(tr.docChanged, what).toBe(true);
      expect(s.apply(tr), what).toBe(s);
    }
    expect(refused).toBe(Object.keys(changes).length);
    // text, formats and the cursor are not its business
    s.apply(s.tr.insertText('X', 2));
    s.apply(s.tr.addMark(0, s.doc.content.size, schema.mark('bold')));
    s.apply(s.tr.setSelection(new AllSelection(s.doc)));
    expect(refused).toBe(Object.keys(changes).length);
  });
});

describe('commands', () => {
  /** apply a command, check that one undo and one redo take it back and forth, and show the list with the missing scenes */
  const apply = (s: EditorState, command: (s: EditorState) => Transaction | null) => {
    const tr = command(s);
    if (!tr) return null;
    const next = s.applyTransaction(tr).state;
    expect(undoDepth(next)).toBe(undoDepth(s) + 1);
    const back = run(next, undo);
    expect(back.doc.eq(s.doc)).toBe(true);
    expect(run(back, redo).doc.eq(next.doc)).toBe(true);
    next.doc.check();
    return next;
  };
  const list = (s: EditorState | null) => {
    if (!s) return null;
    const ids = madeIds(s);
    return contentsOf(s.doc).map((x) => ('scene' in x ? (ids.includes(x.scene) ? `new${ids.indexOf(x.scene) + 1}` : x.scene) : `[${x.title}]`)).join(' ');
  };
  const texts = { 'm0?': '', a: 'one', 'm1?': '', 'm2?': '', b: 'two', c1: 'C1', 'm3?': '', d: 'three', e: 'four', c2: 'C2', c3: 'C3', f: 'five' };

  it('each is an undo step of its own, and typing right before or after it does not join it', () => {
    let s = pageOf({ a: 'one{', b: 'two' });
    const type = () => (s = s.apply(s.tr.insertText('x')));
    type();
    type();
    expect(undoDepth(s)).toBe(1); // letters typed quickly are one step
    s = s.applyTransaction(newScene(s)).state;
    type();
    type();
    expect(undoDepth(s)).toBe(3);
    s = run(s, undo);
    expect(Object.values(shown(s, false)!)).toEqual(['onexx', '', 'two']);
    s = run(s, undo);
    expect(shown(s)).toEqual({ a: 'onexx^', b: 'two' });
  });

  it('new scene: after the current scene, first in a chapter, first in an empty novel', () => {
    const s = pageOf(texts);
    expect(list(apply(cursorIn(s, 'one'), newScene))).toBe('m0? a new1 m1? m2? b [C1] m3? d e [C2] [C3] f');
    expect(list(apply(cursorIn(s, 'C1'), newScene))).toBe('m0? a m1? m2? b [C1] new1 m3? d e [C2] [C3] f');
    expect(list(apply(cursorIn(s, 'one'), (x) => newScene(x, 'c2')))).toBe('m0? a m1? m2? b [C1] m3? d e [C2] new1 [C3] f');
    expect(list(apply(selectAll(s), newScene))).toBe('m0? a m1? m2? b [C1] m3? d e [C2] [C3] f new1');
    const empty = apply(pageOf({ 'x?': '' }), newScene)!;
    expect(list(empty)).toBe('x? new1');
    expect(empty.selection.$head.node(1).attrs.id).toBe(madeIds(empty)[0]); // typing goes on in the new scene
    expect(empty.doc.attrs.made).toEqual([{ id: madeIds(empty)[0] }]);
  });

  it('split: the second half follows directly, before scenes with a missing file', () => {
    const s = apply(cursorIn(pageOf(texts), 'one', 1), splitScene)!;
    expect(list(s)).toBe('m0? a new1 m1? m2? b [C1] m3? d e [C2] [C3] f');
    expect(s.doc.attrs.made).toEqual([{ id: madeIds(s)[0], splitFrom: 'a' }]);
    expect([shown(s)!.a, shown(s)![madeIds(s)[0]]]).toEqual(['o', '^ne']);
  });

  const halves: [string, string, string][] = [
    ['one\n\ntw{o\n\nthree', 'one\n\ntw', '^o\n\nthree'],
    ['one{\n\ntwo', 'one', '^two'],
    ['one\n\n{two', 'one', '^two'],
    ['- one\n- t{wo\n- three', '- one\n- t', '- ^wo\n- three'],
    ['- one{\n- two', '- one', '- ^two'],
    ['- one\n- {two', '- one', '- ^two'],
    ['> a\n>\n> - b{c', '> a\n>\n> - b', '> - ^c'],
    ['a **bo{ld** b', 'a **bo**', '**^ld** b'],
    // the first line of a bullet has to be a paragraph
    ['- one{\n  - two', '- one', '- ^\n\n  - two'],
    ['- one\n\n  # he{ad', '- one\n\n  # he', '- ^\n\n  # ad'],
    ['- one\n\n  ```\n  co{de\n  ```', '- one\n\n  ```\n  co\n  ```', '- ^\n\n  ```\n  de\n  ```'],
  ];
  it.each(halves)('split %j', (text, first, second) => {
    const s = apply(pageOf({ a: text }), splitScene)!;
    expect(Object.values(shown(s)!)).toEqual([first, second]);
  });

  it('a split needs text on both sides of the cursor', () => {
    for (const text of ['{one', 'one{', '---\n\n{one', 'one {  ', '&nbsp;\n\n{one', '{']) expect(splitScene(pageOf({ a: text })), text).toBeNull();
    expect(splitScene(pageOf({ a: 'one', c1: 'Ti{tle', b: 'two' }))).toBeNull();
    expect(splitScene(selectAll(pageOf({ a: 'one' })))).toBeNull();
  });

  it('take out: scenes with a missing file then follow the item before it', () => {
    const s = pageOf(texts);
    expect(list(apply(s, (x) => takeOut(x, 'a')))).toBe('m0? m1? m2? b [C1] m3? d e [C2] [C3] f');
    const two = apply(apply(s, (x) => takeOut(x, 'a'))!, (x) => takeOut(x, 'c1'))!;
    expect(list(two)).toBe('m0? m1? m2? b m3? d e [C2] [C3] f'); // the scenes of a removed chapter join the one before it
    expect(two.doc.attrs.missing).toEqual([{ id: 'm0?', after: null }, { id: 'm1?', after: null }, { id: 'm2?', after: null }, { id: 'm3?', after: 'b' }]);
    expect(list(apply(s, (x) => takeOut(x, 'm1?')))).toBe('m0? a m2? b [C1] m3? d e [C2] [C3] f'); // one of them itself
    expect(list(apply(pageOf({ 'x?': '' }), (x) => takeOut(x, 'x?')))).toBe('');
    expect(takeOut(s, 'gone')).toBeNull();
    const none = apply(pageOf({ a: 'one' }), (x) => takeOut(x, 'a'))!;
    expect(none.doc.childCount).toBe(0);
  });

  it('add scenes: at the three places, and those already there are skipped', () => {
    const p = novelOf(texts);
    for (const id of ['x', 'y']) p.entries[id] = { ...newEntry(id), id, body: `text of ${id}` };
    const s = pageOf(texts);
    const add = (ids: string[], at: Parameters<typeof addScenes>[3], to = s) => {
      const { tr, skipped } = addScenes(to, p, ids, at);
      return [list(apply(to, () => tr)), skipped];
    };
    expect(add(['x', 'y'], { after: 'a' })).toEqual(['m0? a x y m1? m2? b [C1] m3? d e [C2] [C3] f', 0]);
    expect(add(['y', 'a', 'x'], { chapter: 'c1' })).toEqual(['m0? a m1? m2? b [C1] m3? d e y x [C2] [C3] f', 1]);
    expect(add(['x'], { chapter: 'c2' })).toEqual(['m0? a m1? m2? b [C1] m3? d e [C2] x [C3] f', 0]);
    expect(add(['x'], 'end')).toEqual(['m0? a m1? m2? b [C1] m3? d e [C2] [C3] f x', 0]);
    expect(add(['a', 'f'], 'end')).toEqual([null, 2]);
    // the cursor goes to the last scene that was added, also when others follow it
    const more = apply(s, (x) => addScenes(x, p, ['x', 'y', 'a'], { after: 'a' }).tr)!;
    expect(shown(more)).toMatchObject({ x: 'text of x', y: '^text of y' });
    // on an empty page too: the next letter must not replace the text that was added
    const empty = pageOf({});
    const filled = empty.apply(addScenes(empty, p, ['x', 'y'], 'end').tr!);
    expect(shown(filled)).toEqual({ x: 'text of x', y: '^text of y' });
    expect(filled.doc.attrs.made).toEqual([]);
  });

  it('renew: the texts of these scenes come from the project again, the rest stays, and the cursor stays in its scene', () => {
    const project = novelOf({ a: 'one, from the file', b: 'two, from\n\nthe file', c1: 'other title', d: 'three, from the file' });
    const s = pageOf({ 'm0?': '', a: 'one{', b: 'two', c1: 'C1', d: 'three' });
    expect(shown(apply(s, (x) => renewScenes(x, project, ['b'])))).toMatchObject({ a: 'one^', b: 'two, from\n\nthe file', c1: 'C1', d: 'three' });
    const own = shown(apply(s, (x) => renewScenes(x, project, ['a', 'd'])), true)!;
    expect(own.a.replace('^', '')).toBe('one, from the file');
    expect(own.a).toContain('^');
    expect([own.b, own.c1, own.d]).toEqual(['two', 'C1', 'three, from the file']);
    // the cursor behind a scene that gets longer, and one in a text that gets shorter
    expect(shown(apply(pageOf({ a: 'one', b: 'tw{o' }), (x) => renewScenes(x, project, ['a'])))).toEqual({ a: 'one, from the file', b: 'tw^o' });
    const short = novelOf({ a: 'x', b: 'y' });
    expect(shown(apply(pageOf({ a: 'a long text with the cursor at the end{', b: 'two' }), (x) => renewScenes(x, short, ['a'])))).toEqual({ a: 'x^', b: 'two' });
  });

  it('renew: one undo takes back only that, also right after typing', () => {
    let s = pageOf({ a: 'one{', b: 'two' });
    s = s.apply(s.tr.insertText('x'));
    s = s.apply(renewScenes(s, novelOf({ a: 'from the file', b: 'two' }), ['a'])!);
    s = s.apply(s.tr.insertText('y', found(s.doc, 'from')));
    expect(shown(s, false)).toEqual({ a: 'yfrom the file', b: 'two' });
    s = run(s, undo);
    expect(shown(s, false)).toEqual({ a: 'from the file', b: 'two' });
    s = run(s, undo);
    expect(shown(s, false)).toEqual({ a: 'onex', b: 'two' });
  });

  it('renew: nothing happens for the same text, for an entry that is not on the page, and for one that is gone', () => {
    const s = pageOf({ a: 'one{', b: 'two' });
    for (const ids of [['a'], ['a', 'b'], ['z'], []]) expect(renewScenes(s, novelOf({ a: 'one', b: 'two', z: 'zzz' }), ids)).toBe(null);
    expect(renewScenes(s, novelOf({ b: 'two' }), ['a'])).toBe(null);
  });

  it('move: a scene goes directly after another item, and the rest of the list stays as it is, also the scenes with a missing file', () => {
    const s = pageOf(texts);
    const move = (id: string, to: string | null) => list(apply(s, (x) => moveItem(x, id, to)));
    expect(move('a', 'e')).toBe('m0? m1? m2? b [C1] m3? d e a [C2] [C3] f');
    expect(move('f', null)).toBe('f m0? a m1? m2? b [C1] m3? d e [C2] [C3]');
    expect(move('f', 'a')).toBe('m0? a f m1? m2? b [C1] m3? d e [C2] [C3]');
    expect(move('e', 'c1')).toBe('m0? a m1? m2? b [C1] e m3? d [C2] [C3] f');
    expect([move('e', 'd'), move('a', 'm0?'), move('a', 'a'), move('a', 'gone'), move('gone', 'a')]).toEqual([null, null, null, null, null]);
    // next to a scene with a missing file, and such a scene itself
    expect(move('f', 'm1?')).toBe('m0? a m1? f m2? b [C1] m3? d e [C2] [C3]');
    expect(move('a', 'm2?')).toBe('m0? m1? m2? a b [C1] m3? d e [C2] [C3] f');
    expect(move('a', null)).toBe('a m0? m1? m2? b [C1] m3? d e [C2] [C3] f');
    expect(move('d', 'c1')).toBe('m0? a m1? m2? b [C1] d m3? e [C2] [C3] f');
    expect(move('m2?', 'c2')).toBe('m0? a m1? b [C1] m3? d e [C2] m2? [C3] f');
    expect(move('m3?', null)).toBe('m3? m0? a m1? m2? b [C1] d e [C2] [C3] f');
    expect(move('m0?', 'f')).toBe('a m1? m2? b [C1] m3? d e [C2] [C3] f m0?');
  });

  it('move: a chapter goes with its scenes, to the end of the chapter it lands in', () => {
    const s = pageOf(texts);
    const move = (id: string, to: string | null) => list(apply(s, (x) => moveItem(x, id, to)));
    expect(move('c1', 'f')).toBe('m0? a m1? m2? b [C2] [C3] f [C1] m3? d e');
    expect(move('c3', 'd')).toBe('m0? a m1? m2? b [C1] m3? d e [C3] f [C2]');
    expect(move('c3', 'm3?')).toBe('m0? a m1? m2? b [C1] m3? d e [C3] f [C2]');
    expect(move('c3', 'c1')).toBe('m0? a m1? m2? b [C1] m3? d e [C3] f [C2]');
    expect(move('c3', null)).toBe('m0? a m1? m2? b [C3] f [C1] m3? d e [C2]');
    expect([move('c1', 'd'), move('c1', 'b'), move('c1', 'a'), move('c1', null)]).toEqual([null, null, null, null]);
  });

  it('move: the cursor stays in the text that moves', () => {
    const s = cursorIn(pageOf(texts), 'three', 2);
    expect(shown(apply(s, (x) => moveItem(x, 'd', 'f')))!.d).toBe('th^ree');
    expect(shown(apply(s, (x) => moveItem(x, 'c1', 'f')))!.d).toBe('th^ree');
    expect(shown(apply(s, (x) => moveItem(x, 'd', 'a')))!.d).toBe('th^ree');
    expect(shown(apply(s, (x) => moveItem(x, 'f', 'a')))!.d).toBe('th^ree');
  });

  it('chapters: an empty one at the end, one that begins with a scene, and a new title', () => {
    const s = pageOf(texts);
    const end = apply(s, newChapter)!;
    expect(list(end)).toBe('m0? a m1? m2? b [C1] m3? d e [C2] [C3] f [New chapter]');
    expect(shown(after(end, replaceSelected(end, 'Four')))![contentsOf(end.doc).map(nameOf).pop()!]).toBe('Four^'); // ready to be typed over
    expect(list(apply(s, (x) => newChapter(x, 'b')))).toBe('m0? a m1? m2? [New chapter] b [C1] m3? d e [C2] [C3] f');
    expect(list(apply(s, (x) => newChapter(x, 'a')))).toBe('m0? [New chapter] a m1? m2? b [C1] m3? d e [C2] [C3] f');
    expect([newChapter(s, 'c1'), newChapter(s, 'gone')]).toEqual([null, null]);
    expect(list(apply(s, (x) => renameChapter(x, 'c2', ' The \n flight ')))).toBe('m0? a m1? m2? b [C1] m3? d e [The flight] [C3] f');
    expect(list(apply(s, (x) => renameChapter(x, 'c2', '')))).toBe('m0? a m1? m2? b [C1] m3? d e [] [C3] f');
    expect(renameChapter(s, 'a', 'x')).toBeNull();
  });
});

/** The page as step 4 will use it: a text editor's state, the page of the last sync, and the project. */
class Desk {
  state: EditorState;
  seen: Page;
  memory: Memory = new Map();
  conflicts: DateConflict[] = [];
  constructor(public project: Project, public novel = 'n', public handOver = true) {
    this.seen = buildPage(project, novel);
    this.state = open(this.seen);
  }
  sync() {
    const r = syncPage(this.project, this.novel, this.seen, this.state.doc, this.memory);
    this.project = r.project;
    this.memory = r.memory;
    this.conflicts = r.conflicts;
    this.seen = this.state.doc;
  }
  edit(tr: Transaction | null) {
    if (tr) this.state = this.state.applyTransaction(tr).state;
    return !!tr;
  }
  /** a change to the list of scenes and chapters, or an undo or redo: typed text is handed over before it */
  command(make: (s: EditorState) => Transaction | null) {
    if (this.handOver) this.sync();
    return this.edit(make(this.state));
  }
  travel(command: Command) {
    if (this.handOver) this.sync();
    this.state = run(this.state, command);
  }
  type(text: string, at: string, plus = 0) {
    this.state = cursorIn(this.state, at, plus);
    this.edit(closeHistory(this.state.tr.insertText(text)));
  }
}
/** a project without the times of the last change, and with its entries in a fixed order */
const plain = (p: Project) => JSON.stringify({ ...p, entries: Object.values(p.entries).map((e) => ({ ...e, updated: '' })).sort((x, y) => (x.id < y.id ? -1 : 1)) });
const bodies = (p: Project) => Object.fromEntries(Object.values(p.entries).map((e) => [e.id, e.body]));

describe('the page sync', () => {
  it('writes an edit across a border to both scenes in one step, and one undo restores both', () => {
    const desk = new Desk(novelOf({ a: 'one two', c1: 'Title', b: 'three four' }));
    const start = desk.project;
    const s = desk.state;
    desk.edit(s.tr.setSelection(TextSelection.create(s.doc, found(s.doc, 'two'), found(s.doc, 'four'))));
    desk.edit(replaceSelected(desk.state, 'new'));
    desk.sync();
    expect(bodies(desk.project)).toEqual({ a: 'one new', b: 'four' });
    expect(desk.project.novels).toBe(start.novels);
    desk.travel(undo);
    desk.sync();
    expect(plain(desk.project)).toBe(plain(start));
  });

  it('sets the time of the last change only on a scene whose text changed', () => {
    const p = novelOf({ a: 'one', c1: 'Title', b: 'two' });
    for (const e of Object.values(p.entries)) e.updated = 'before';
    const desk = new Desk(p);
    desk.type('x', 'one');
    desk.command((s) => moveItem(s, 'b', null));
    desk.sync();
    expect([desk.project.entries.a.updated === 'before', desk.project.entries.b]).toEqual([false, p.entries.b]);
    expect(short(desk.project.novels[0].contents)).toBe('b a [c1]');
  });

  it('chapter titles, order and scenes taken out reach the novel, and change no entry', () => {
    const p = novelOf({ a: 'one', 'x?': '', c1: 'Title', b: 'two' });
    p.novels.push({ id: 'n2', name: 'Other', contents: [S('b'), S('a')] });
    const desk = new Desk(p);
    desk.type('!', 'Title', 5);
    desk.sync();
    expect(desk.project.novels[0].contents).toEqual([S('a'), S('x?'), C('c1', 'Title!'), S('b')]);
    desk.command((s) => takeOut(s, 'a'));
    desk.sync();
    expect(short(desk.project.novels[0].contents)).toBe('x? [c1] b');
    expect([desk.project.entries, desk.project.novels[1]]).toEqual([p.entries, p.novels[1]]);
    expect(desk.project.entries).toBe(p.entries);
  });

  it('a new scene gets a loose entry, on the timeline or off it as the project says', () => {
    for (const timelineToo of [true, false]) {
      const p = novelOf({ a: 'one' });
      p.typeDefaults = { scene: { timeline: timelineToo } };
      const desk = new Desk(p);
      desk.command(newScene);
      desk.sync();
      const [id] = madeIds(desk.state);
      const { title, type, body, tags, hidden } = desk.project.entries[id];
      expect({ title, type, body, tags, hidden: !!hidden }).toEqual({ title: 'New scene', type: 'scene', body: '', tags: [], hidden: !timelineToo });
      expect([desk.project.links, short(desk.project.novels[0].contents)]).toEqual([[], `a ${id}`]);
    }
  });

  /** "b" is dated, leads to "d" with a note, and is in two novels */
  const market = () => {
    const p = timeline({ a: 100, b: 200, d: 300 }, ['a>b', 'b>d']);
    p.links[1].note = 'because';
    p.entries.b = { ...p.entries.b, title: 'The market', category: 'Act 1', image: 'assets/m.png', body: 'one two' };
    p.novels = [{ id: 'n', name: 'Book one', contents: [S('a'), S('b'), S('gone'), C('c1'), S('d')] }, { id: 'n2', name: 'Short version', contents: [S('b'), S('d')] }];
    return p;
  };

  it('a split: the second half follows the first in both novels and on the timeline, and one undo restores everything', () => {
    const p = market();
    const desk = new Desk(p);
    desk.state = cursorIn(desk.state, 'one two', 4);
    desk.command(splitScene);
    desk.sync();
    const [id] = madeIds(desk.state);
    const { entries, links, novels } = desk.project;
    const { title, type, category, tags, image, body } = entries[id];
    expect({ title, type, category, tags, image, body }).toEqual({ title: 'The market (2)', type: 'scene', category: 'Act 1', tags: p.entries.b.tags, image: undefined, body: 'two' });
    expect([entries.b.body, entries.b.image]).toEqual(['one&#32;', 'assets/m.png']);
    expect(links.map((l) => `${l.source}>${l.target} ${l.note}`.trim())).toEqual(['a>b', `${id}>d because`, `b>${id}`]);
    expect(novels.map((n) => short(n.contents))).toEqual([`a b ${id} gone [c1] d`, `b ${id} d`]);
    const split = plain(desk.project);
    desk.travel(undo);
    desk.sync();
    expect(plain(desk.project)).toBe(plain(p));
    desk.travel(redo);
    desk.sync();
    expect(plain(desk.project)).toBe(split);
  });

  it('a scene whose creation is undone and redone comes back with the title and tags it was given since', () => {
    const desk = new Desk(market());
    desk.state = cursorIn(desk.state, 'one two', 4);
    desk.command(splitScene);
    desk.sync();
    const [id] = madeIds(desk.state);
    const tags = [...desk.project.entries[id].tags, { type: 'character', value: 'Mira' }];
    const r = updateEntry(desk.project, id, { title: 'Renamed' });
    if (!r.ok) throw new Error(r.reason);
    desk.project = { ...r.project, entries: { ...r.project.entries, [id]: { ...r.project.entries[id], tags } } };
    const named = desk.project;
    desk.travel(undo);
    desk.sync();
    expect([desk.project.entries[id], [...desk.memory.keys()]]).toEqual([undefined, [id]]);
    desk.travel(redo);
    desk.sync();
    expect(plain(desk.project)).toBe(plain(named));
    expect(desk.memory.size).toBe(0);
  });

  const year = (value: string) => ({ type: 'year', value });
  const dated = (desk: Desk, id: string, to: string) => {
    const r = setTags(desk.project, id, [...desk.project.entries[id].tags.filter((t) => !isTimeTag(t)), year(to)]);
    if (r.ok) desk.project = r.project;
    return r.ok;
  };
  const years = (desk: Desk, ...ids: string[]) => ids.map((id) => desk.project.entries[id].tags.find((t) => t.type === 'year')?.value);
  /** split "The market" (year 200), give the second half a year, undo that split, give another scene a year, and redo the split */
  const redated = (own: string, scene: string, to: string) => {
    const desk = new Desk(market());
    desk.state = cursorIn(desk.state, 'one two', 4);
    desk.command(splitScene);
    desk.sync();
    const [id] = madeIds(desk.state);
    expect(dated(desk, id, own)).toBe(true);
    desk.travel(undo);
    desk.sync();
    expect(dated(desk, scene, to)).toBe(true);
    desk.travel(redo);
    desk.sync();
    return { desk, id };
  };

  it('a split that is redone after the first half got a later date asks for a date that fits', () => {
    const { desk, id } = redated('200', 'b', '250');
    expect(desk.conflicts).toEqual([{ id, splitFrom: 'b', was: [year('200')], reason: 'That is earlier than “The market”, which comes before it.' }]);
    expect(years(desk, 'b', id, 'd')).toEqual(['250', '250', '300']); // for now, until the writer has chosen
    const fits = (to: string) => whyNotFitting(desk.project, { id, splitFrom: 'b' }, [year(to)]);
    expect([fits('200'), fits('310'), fits('soon'), fits('260')]).toEqual([
      'That is earlier than “The market”, which comes before it.', 'That is later than “d”, which comes after it.', '"soon" is not a year.', null,
    ]);
    expect(dated(desk, id, '260')).toBe(true);
    const chosen = plain(desk.project);
    for (const command of [undo, redo]) {
      desk.travel(command);
      desk.sync();
      expect(desk.conflicts).toEqual([]);
    }
    expect(plain(desk.project)).toBe(chosen);
  });

  it('it also asks when the scene after the split got an earlier date, and does not ask when the date still fits', () => {
    const next = redated('280', 'd', '220');
    expect(next.desk.conflicts).toEqual([{ id: next.id, splitFrom: 'b', was: [year('280')], reason: 'That is later than “d”, which comes after it.' }]);
    expect(years(next.desk, 'b', next.id, 'd')).toEqual(['200', '200', '220']);
    const fits = redated('200', 'b', '150');
    expect([fits.desk.conflicts, years(fits.desk, 'b', fits.id)]).toEqual([[], ['150', '200']]);
  });

  it('it does not ask about a date after the split that the first half goes against already', () => {
    const { desk, id } = redated('200', 'b', '350');
    expect(desk.conflicts).toHaveLength(1); // 200 is before 350
    const fits = (to: string) => whyNotFitting(desk.project, { id, splitFrom: 'b' }, [year(to)]);
    expect([fits('350'), fits('360')]).toEqual([null, null]); // d is 300
  });

  it('it does not ask when the date did not fit before the undo either: the writer gave it so', () => {
    const { desk, id } = redated('350', 'b', '210');
    expect([desk.conflicts, years(desk, 'b', id, 'd')]).toEqual([[], ['210', '350', '300']]);
  });

  it('a scene with a date that can’t be read, or against a connection, can be split without a question, also again after an undo', () => {
    for (const to of ['soon', '350']) {
      const desk = new Desk(market());
      expect(dated(desk, 'b', to)).toBe(true);
      desk.state = cursorIn(desk.state, 'one two', 4);
      desk.command(splitScene);
      desk.sync();
      const [id] = madeIds(desk.state);
      for (const command of [undo, redo]) {
        expect([desk.conflicts, desk.project.entries[id]?.tags ?? [year(to)]]).toEqual([[], [year(to)]]);
        desk.travel(command);
        desk.sync();
      }
      expect([desk.conflicts, years(desk, id)]).toEqual([[], [to]]);
    }
  });

  it('two splits, one in the half that the other made, are taken back in one sync', () => {
    const p = market();
    const desk = new Desk(p);
    for (const word of ['two', 'wo']) {
      desk.state = cursorIn(desk.state, word);
      expect(desk.command(splitScene)).toBe(true);
    }
    desk.sync();
    expect(madeIds(desk.state).map((id) => desk.project.entries[id].body)).toEqual(['t', 'wo']);
    desk.state = run(run(desk.state, undo), undo);
    desk.sync();
    expect(plain(desk.project)).toBe(plain(p));
  });

  it('a scene made here that was put in another novel leaves it with an undo, and returns to its place there with a redo', () => {
    const p = novelOf({ a: 'one', b: 'two' });
    p.novels.push({ id: 'n2', name: 'Other', contents: [S('b'), C('c1'), S('a')] }, { id: 'n3', name: 'Third', contents: [S('b')] });
    const desk = new Desk(p);
    desk.command(newScene);
    desk.sync();
    const [id] = madeIds(desk.state);
    const added = (contents: NovelItem[], at: Parameters<typeof insertScenes>[2]) => insertScenes(contents, [id], at).contents;
    const [n, n2, n3] = desk.project.novels;
    desk.project = { ...desk.project, novels: [n, { ...n2, contents: added(n2.contents, { after: 'c1' }) }, { ...n3, contents: [S(id), ...n3.contents] }] };
    const before = plain(desk.project);
    desk.travel(undo);
    desk.sync();
    expect(plain(desk.project)).toBe(plain(p));
    desk.travel(redo);
    desk.sync();
    expect(plain(desk.project)).toBe(before);
  });

  it('adding a scene and taking it out again rewrites no file, whatever Markdown style its text has', () => {
    const p = novelOf({ a: 'one', b: '* by hand\n* __bold__' });
    p.novels[0].contents.pop();
    const desk = new Desk(p);
    desk.command((s) => addScenes(s, desk.project, ['b'], 'end').tr);
    desk.sync();
    expect([desk.project.entries, short(desk.project.novels[0].contents)]).toEqual([p.entries, 'a b']);
    expect(desk.project.entries).toBe(p.entries);
    desk.command((s) => takeOut(s, 'b'));
    desk.travel(undo);
    desk.sync();
    expect(desk.project.entries).toBe(p.entries);
  });

  it('a new scene that is taken out again leaves the novel, and its entry stays', () => {
    const desk = new Desk(novelOf({ a: 'one' }));
    desk.command(newScene);
    const [id] = madeIds(desk.state);
    desk.edit(replaceSelected(desk.state, 'text'));
    desk.command((s) => takeOut(s, id));
    desk.sync();
    expect([desk.project.entries[id].body, short(desk.project.novels[0].contents)]).toEqual(['text', 'a']);
  });

  it('does not change the project and the memory it was given', () => {
    const desk = new Desk(market());
    desk.state = cursorIn(desk.state, 'one two', 4);
    desk.command(splitScene);
    desk.sync();
    const { project, memory, seen } = desk;
    const before = JSON.stringify(project);
    desk.travel(undo);
    const r = syncPage(project, 'n', seen, desk.state.doc, memory);
    expect([JSON.stringify(project), memory.size, r.memory.size]).toEqual([before, 0, 1]);
  });

  it('two quick undos after adding a scene and editing it leave the right text, thanks to handing over', () => {
    const quick = (handOver: boolean) => {
      const p = novelOf({ a: 'one', b: 'gamma text' });
      p.novels[0].contents.pop(); // "b" is in the project and not in the novel
      const desk = new Desk(p, 'n', handOver);
      desk.command((s) => addScenes(s, desk.project, ['b'], 'end').tr);
      desk.sync();
      const { doc } = desk.state;
      desk.edit(closeHistory(desk.state.tr.delete(found(doc, 'gamma'), found(doc, 'gamma') + 6)));
      desk.sync();
      desk.travel(undo);
      desk.travel(undo);
      desk.sync();
      return [desk.project.entries.b.body, short(desk.project.novels[0].contents)];
    };
    expect(quick(true)).toEqual(['gamma text', 'a']);
    expect(quick(false)).toEqual(['text', 'a']); // the fault that the rule removes
  });
});

// ---- random edits -----------------------------------------------------------

/** What the page and the project should hold, worked out without the page's own code: each scene is a plain list of lines. */
interface Model {
  /** the open novel, with the scenes that have a missing file */
  list: NovelItem[];
  /** the lines of every entry, on the page or not */
  lines: Record<string, string[]>;
  made: Made[];
  /** the other novels */
  others: Record<string, NovelItem[]>;
}
/** a place in the text: the scene or chapter, the line in it, and the number of letters before it */
interface Spot {
  id: string;
  line: number;
  at: number;
}
/** stands for a scene break (a line across the page) in a list of lines */
const RULE = '\u0000';
const MARK = '\u0001';

function linesOf(item: PMNode): string[] {
  const out: string[] = [];
  item.descendants((n) => {
    if (n.isTextblock) out.push(n.textBetween(0, n.content.size, '', '\n'));
    else if (n.type.name === 'horizontalRule') out.push(RULE);
    return !n.isTextblock;
  });
  return out;
}

function spotOf(doc: Page, pos: number): Spot {
  const $p = doc.resolve(pos);
  let line = 0;
  $p.node(1).descendants((n, at) => {
    if ((n.isTextblock || n.type.name === 'horizontalRule') && $p.start(1) + at + n.nodeSize <= pos) line++;
    return !n.isTextblock;
  });
  return { id: $p.node(1).attrs.id, line, at: $p.parentOffset };
}

const chapterIn = (m: Model, id: string) => m.list.find((x): x is Extract<NovelItem, { chapter: string }> => 'chapter' in x && x.chapter === id);
const textOf = (m: Model, id: string) => (chapterIn(m, id) ? [chapterIn(m, id)!.title] : m.lines[id]);
const setText = (m: Model, id: string, lines: string[]) => {
  const chapter = chapterIn(m, id);
  if (chapter) chapter.title = lines[0];
  else m.lines[id] = lines;
};
const lastSpot = (m: Model, id: string): Spot => {
  const l = textOf(m, id);
  return { id, line: l.length - 1, at: l[l.length - 1].length };
};
const headOf = (l: string[], s: Spot) => [...l.slice(0, s.line), l[s.line].slice(0, s.at)];
const tailOf = (l: string[], s: Spot) => [l[s.line].slice(s.at), ...l.slice(s.line + 1)];

/** put lines of text in at a place; a chapter title takes them as one line, but leaves typed letters as they are */
function put(m: Model, s: Spot, lines: string[], typed = false) {
  const l = textOf(m, s.id);
  const all = chapterIn(m, s.id) && !typed ? [lines.map((x) => (x === RULE ? ' ' : x)).join(' ').replace(/\s+/g, ' ')] : [...lines];
  all[0] = l[s.line].slice(0, s.at) + all[0];
  all[all.length - 1] += l[s.line].slice(s.at);
  setText(m, s.id, [...l.slice(0, s.line), ...all, ...l.slice(s.line + 1)]);
}

/** Take the text between two places out. `ids`: the items from the first to the last. Returns the place for new text. */
function cut(m: Model, ids: string[], from: Spot, to: Spot, across: boolean): Spot | null {
  if (!across) {
    const l = textOf(m, from.id);
    const [end, ...rest] = tailOf(l, to);
    const start = headOf(l, from);
    setText(m, from.id, [...start.slice(0, -1), start[start.length - 1] + end, ...rest]);
    return from;
  }
  let place: Spot | null = null;
  for (const id of ids.filter((x) => !chapterIn(m, x))) {
    const l = m.lines[id];
    const start = id === from.id ? from : { id, line: 0, at: 0 };
    if (id !== to.id || (from.id === to.id && to.line + to.at > 0)) m.lines[id] = headOf(l, start);
    else if (to.line || to.at) {
      // a line that is selected to its end goes, unless new text needs a place or the scene would have none
      const rest = tailOf(l, to);
      m.lines[id] = !rest[0] && rest.length > 1 && place ? rest.slice(1) : rest;
    }
    place ??= start;
  }
  return place;
}

// One line of code only: when several paragraphs land inside a longer code block, the line breaks after them become spaces
// in Markdown. The Write view does the same.
const PIECES = [
  'The river ran *dark* past Kessel, and Mira counted the lanterns.', '# The **flight**', '### A letter from ***home***', '> quoted\n>\n> twice', '- one\n- two\n- three', '3. third\n4. [linked](entry:e1)',
  '- outer\n  - inner\n  - more', '<mark data-color="green">marked</mark> and <mark data-color="pink">**bold**</mark>', 'one line\\\nand another', '---', '&nbsp;', '> - deep\n>   - deeper', '- text\n\n  ## head in a bullet',
  '```\nplain `code`\n```', '[a link](https://example.com) and ~~struck~~', 'x', '1. a\n\n   > quote in a list\n2. b',
];
const WORDS = ['x', 'river ', ' and', '*', '# ', '1. ', 'é…', '“so”', '\\', '<b>', '  '];

/**
 * Up to 80 random steps on one novel, each compared with the model. Then everything is undone, and redone.
 * Returns the number of edits, how often a redone split needed another date, and what was wrong or null.
 */
function randomRun(seed: number, handOver = true): { edits: number; asked: number; fault: string | null } {
  const rnd = numbers(seed);
  const pick = <T,>(a: readonly T[]) => a[rnd(a.length)];
  let edits = 0;
  let asked = 0;
  let trail = '';

  // a project with three novels that share scenes; each has scenes with a missing file, and the first is open on the page
  const start = randomTimeline(rnd);
  const ids = Object.keys(start.entries);
  for (const id of ids) start.entries[id].body = docToMarkdown(markdownToDoc(Array.from({ length: rnd(4) }, () => pick(PIECES)).join('\n\n')));
  start.novels = ['n', 'n2', 'n3'].map((n): Novel => {
    const contents = [...ids].sort(() => rnd(3) - 1).filter(() => rnd(10) < 6).flatMap((id) => [
      ...(rnd(4) ? [] : [C(`c${n}${id}`, pick(['The flight', '', 'Part  2 *']))]), S(id), ...(rnd(4) ? [] : [S(`gone${n}${id}`)]), ...(rnd(9) ? [] : [S(`lost${n}${id}`)]),
    ]);
    return { id: n, name: n, contents: rnd(5) ? contents : [S(`early${n}`), ...contents] };
  });
  if (rnd(2)) start.typeDefaults = { scene: { timeline: false } };

  const desk = new Desk(start, 'n', handOver);
  /** changed from outside the page, so not a part of what is undone there */
  const titles: Record<string, string> = Object.fromEntries(ids.map((id) => [id, id]));
  const tags: Record<string, Entry['tags']> = Object.fromEntries(ids.map((id) => [id, start.entries[id].tags]));
  let m: Model = structuredClone({
    list: start.novels[0].contents,
    lines: Object.fromEntries(ids.map((id) => [id, linesOf(markdownToDoc(start.entries[id].body))])),
    made: [],
    others: { n2: start.novels[1].contents, n3: start.novels[2].contents },
  });
  /** the model at each step of the page's undo history */
  const steps: Model[] = [structuredClone(m)];
  /** the cursor or selection just before and just after each step */
  const cursors: { before: Selection; after: Selection }[] = [];

  const same = (what: string, got: unknown, want: unknown) => {
    const [a, b] = [JSON.stringify(got), JSON.stringify(want)];
    if (a !== b) throw new Error(`${what}\n  is     ${a}\n  should ${b}`);
  };
  const shownIds = () => desk.state.doc.children.map((n): string => n.attrs.id);

  /** `loose`: scenes where the editor itself decides how lines are divided or joined, so there only the text counts */
  const checkPage = (loose: string[] = []) => {
    const { doc } = desk.state;
    doc.check();
    same('the list on the page', contentsOf(doc), m.list);
    same('the scenes made on the page', doc.attrs.made, m.made);
    for (const n of doc.children.filter((x) => x.type.name === 'scene')) {
      const id: string = n.attrs.id;
      const got = linesOf(n);
      const want = m.lines[id];
      if (loose.includes(id)) same(`the text of ${id}`, got.join(''), want.join(''));
      else same(`the lines of ${id}`, got.filter(Boolean), want.filter(Boolean));
      m.lines[id] = got; // the page decides where empty lines are
    }
  };
  /** whether the date of this second half goes against a connection in a way in which that of the first half does not */
  const against = (id: string, splitFrom: string) => {
    const { links } = desk.project;
    const yearOf = (x: string) => Number(tags[x].find((t) => t.type === 'year')?.value ?? NaN);
    const nearest = (x: string, from: 'source' | 'target', to: 'source' | 'target'): number[] =>
      links.filter((l) => l[from] === x).flatMap((l) => (yearOf(l[to]) ? [yearOf(l[to])] : nearest(l[to], from, to)));
    const year = yearOf(id);
    const later = Math.min(...nearest(id, 'source', 'target'));
    return year < Math.max(...nearest(id, 'target', 'source')) || (year > later && !(yearOf(splitFrom) > later));
  };
  // every sync is checked, also those that hand over typed text before a command, an undo or a redo
  const syncPageOf = desk.sync.bind(desk);
  let halves: Model['made'] = [];
  /** second halves that were undone with a date that did not fit: the writer gave that on purpose, so it comes back as it was */
  const clashed = new Set<string>();
  desk.sync = () => {
    for (const { id, splitFrom } of halves)
      if (splitFrom && !m.made.some((x) => x.id === id)) clashed[against(id, splitFrom) ? 'add' : 'delete'](id);
    syncPageOf();
    const { entries, novels } = desk.project;
    for (const { id, splitFrom } of m.made) {
      titles[id] ??= splitFrom ? `${titles[splitFrom]} (2)` : 'New scene';
      tags[id] ??= splitFrom ? tags[splitFrom] : [];
    }
    // a second half that comes back with a date that no longer fits gets the date of the first
    const conflicts: string[] = [];
    for (const { id, splitFrom } of m.made)
      if (splitFrom && !halves.some((x) => x.id === id) && !clashed.has(id) && against(id, splitFrom)) {
        tags[id] = [...tags[splitFrom].filter(isTimeTag), ...tags[id].filter((t) => !isTimeTag(t))];
        conflicts.push(id);
      }
    halves = [...m.made];
    same('the dates to choose', desk.conflicts.map((c) => c.id), conflicts);
    if (conflicts.length) asked++;
    const want = [...ids, ...m.made.map((x) => x.id)].sort();
    same('the entries of the project', Object.keys(entries).sort(), want);
    for (const id of want) {
      same(`the saved text of ${id}`, linesOf(markdownToDoc(entries[id].body)), m.lines[id]);
      same(`the title and tags of ${id}`, [entries[id].title, entries[id].tags], [titles[id], tags[id]]);
    }
    same('the novels', novels.map((n) => n.contents), [m.list, m.others.n2, m.others.n3]);
  };

  /** select something: often nothing or a few letters, now and then everything */
  const select = () => {
    const { state } = desk;
    const { doc } = state;
    const textAt = (pos: number) => {
      const $p = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
      return (Selection.findFrom($p, 1, true) ?? Selection.findFrom($p, -1, true))?.from ?? -1;
    };
    const a = textAt(rnd(doc.content.size + 1));
    if (a < 0) return null;
    const b = pick([() => a, () => textAt(a + rnd(20)), () => textAt(rnd(doc.content.size + 1))])();
    const all = !rnd(25);
    const selection = all ? new AllSelection(doc) : TextSelection.create(doc, Math.min(a, b), Math.max(a, b));
    desk.state = state.apply(state.tr.setSelection(selection));
    const items = shownIds();
    const from = all ? { id: items[0], line: 0, at: 0 } : spotOf(doc, selection.from);
    const to = all ? lastSpot(m, items[items.length - 1]) : spotOf(doc, selection.to);
    const range = items.slice(items.indexOf(from.id), items.indexOf(to.id) + 1);
    const across = all || from.id !== to.id;
    const possible = !across || range.some((id) => !chapterIn(m, id));
    // the editor joins the lines around a deletion inside one scene. After a deletion that began in a title, new text can
    // get a line of its own, because the first line of a bullet has to be a paragraph.
    const joins = (across ? !!chapterIn(m, from.id) : from.line !== to.line) ? range.filter((id) => !chapterIn(m, id)).slice(0, 1) : [];
    return { from, to, all, selection, range, across, possible, joins, at: textAt(rnd(doc.content.size + 1)) };
  };
  const note = (what: string, ...details: unknown[]) => void (trail += `\n${what} ${details.map((x) => JSON.stringify(x)).join(' ')}`);

  /** an edit of the text; `then` does the same to the model and returns the scenes to compare loosely */
  const edit = (tr: Transaction | null, possible: boolean, then: () => string[]) => {
    const was = desk.state;
    same('whether the edit is possible', !!tr, possible);
    if (!desk.edit(tr)) return;
    checkPage(then());
    if (desk.state.doc !== was.doc) record(was);
  };
  const record = (was: EditorState) => {
    const depth = undoDepth(desk.state);
    cursors[depth] = { before: depth > undoDepth(was) ? was.selection : cursors[depth].before, after: desk.state.selection };
    steps.length = depth;
    steps[depth] = structuredClone(m);
    edits++;
  };
  /** sometimes an edit joins the undo step before it, as quick typing does */
  const pause = () => void (rnd(3) && desk.edit(closeHistory(desk.state.tr)));

  const command = (make: (s: EditorState) => Transaction | null, possible: boolean, then: (fresh: string) => void) => {
    const was = desk.state;
    same('whether the command is possible', desk.command(make), possible);
    if (!possible) return;
    then(shownIds().find((id) => !m.list.some((x) => nameOf(x) === id)) ?? '');
    checkPage();
    same('the undo steps after a command', undoDepth(desk.state), undoDepth(was) + 1);
    record(was);
  };
  const travel = (which: Command, times: number) => {
    for (; times > 0; times--) {
      desk.travel(which);
      const depth = undoDepth(desk.state);
      m = structuredClone(steps[depth]);
      checkPage();
      same('the cursor after an undo or redo', desk.state.selection, which === undo ? cursors[depth + 1].before : cursors[depth].after);
    }
  };
  const putAfter = (list: NovelItem[], id: string | null, items: NovelItem[]) => {
    const i = id === null ? list.length : list.findIndex((x) => nameOf(x) === id) + 1;
    return [...list.slice(0, i), ...items, ...list.slice(i)];
  };
  const hasText = (l: string[]) => !!l.filter((x) => x !== RULE).join('').trim();

  /** give an entry another year, also one against a connection */
  const redate = (id: string) => {
    const r = setTags(desk.project, id, [{ type: 'year', value: String(1 + rnd(20)) }, ...tags[id].filter((t) => !isTimeTag(t))]);
    if (!r.ok) return;
    tags[id] = r.project.entries[id].tags;
    desk.project = r.project;
  };

  const actions: Record<string, () => void> = {
    type() {
      const s = select();
      if (!s) return;
      const word = rnd(4) ? pick(WORDS) : '';
      note('type', word, s.from, s.to);
      pause();
      edit(replaceSelected(desk.state, word), s.possible, () => {
        put(m, cut(m, s.range, s.from, s.to, s.across)!, [word], true);
        return s.joins;
      });
    },
    paste() {
      const s = select();
      if (!s) return;
      const lines = Array.from({ length: 1 + rnd(3) }, () => pick(['First', 'middle one', 'end.']));
      const copied = pageSchema().node('doc', null, [toScene(pageSchema(), 'copy', lines.join('\n\n'))]);
      note('paste', lines, s.from, s.to);
      pause();
      edit(replaceSelected(desk.state, copied.slice(2, copied.content.size - 2, true)), s.possible, () => {
        const place = cut(m, s.range, s.from, s.to, s.across)!;
        put(m, place, lines);
        return lines.length > 1 ? [...s.joins, place.id] : s.joins;
      });
    },
    enter() {
      const s = select();
      if (!s?.across) return;
      note('enter', s.from, s.to);
      pause();
      edit(pressEnter(desk.state), s.possible, () => {
        put(m, cut(m, s.range, s.from, s.to, true)!, ['', '']);
        return s.joins;
      });
    },
    /** drag the selected text to another place, or drop a copy of it there */
    drop() {
      const s = select();
      if (!s || s.selection.empty) return;
      const { doc } = desk.state;
      const move = !!rnd(2);
      const to = spotOf(doc, s.at);
      const copied = s.range.flatMap((id) => {
        const l = headOf(textOf(m, id), id === s.to.id ? s.to : lastSpot(m, id));
        return id === s.from.id ? tailOf(l, s.from) : l;
      });
      note(move ? 'move' : 'copy', s.from, s.to, 'to', to);
      pause();
      const onItself = s.at >= s.selection.from && s.at <= s.selection.to;
      edit(dropText(desk.state, s.selection.content(), s.at, move), !move || (s.possible && !onItself), () => {
        // a mark keeps the place while the text goes
        put(m, to, [MARK], true);
        const shifted = (x: Spot) => (x.id === to.id && x.line === to.line && x.at >= to.at ? { ...x, at: x.at + 1 } : x);
        if (move) cut(m, s.range, shifted(s.from), shifted(s.to), s.across);
        const l = textOf(m, to.id);
        const line = l.findIndex((x) => x.includes(MARK));
        const at = l[line].indexOf(MARK);
        setText(m, to.id, l.map((x) => x.replace(MARK, '')));
        put(m, { id: to.id, line, at }, copied);
        // as in Write, a part of a heading or of code gets a line of its own at the start of another line, and so does a whole paragraph
        return [...(move ? s.joins : []), ...(copied.length > 1 || copied[0].includes('\n') || !at || s.all ? [to.id] : [])];
      });
    },
    format() {
      const s = select();
      if (!s) return;
      const { schema, tr, selection } = desk.state;
      const { from, to } = selection;
      note('format', s.from, s.to);
      const marks = [schema.mark('bold'), schema.mark('highlight', { color: 'blue' }), schema.mark('entryLink', { id: 'e2' })];
      const change = pick([
        () => tr.addMark(from, to, pick(marks)),
        () => tr.removeMark(from, to, pick(marks)),
        () => tr.setBlockType(from, to, schema.nodes.heading, { level: 2 }),
        () => tr.setBlockType(from, to, schema.nodes.paragraph),
      ])();
      edit(change, true, () => []);
    },
    /** changes that are none of the page's own have to leave it alone */
    stray() {
      const s = select();
      if (!s?.across) return;
      const { doc, tr, selection, schema } = desk.state;
      const at = pick(doc.children.map((_, i) => doc.children.slice(0, i).reduce((sum, n) => sum + n.nodeSize, 0)));
      note('stray');
      desk.edit(pick([() => tr.delete(selection.from, selection.to), () => tr.insert(at, toScene(schema, 'stray', 'x')), () => tr.delete(at, at + doc.nodeAt(at)!.nodeSize)])());
      if (desk.state.doc !== doc) throw new Error('a stray change was not refused');
    },
    newScene() {
      const s = select();
      const after = s && !s.all ? s.to.id : null;
      if (!s && shownIds().length) return;
      note('new scene after', after);
      command(newScene, true, (id) => {
        m.list = putAfter(m.list, after, [S(id)]);
        m.lines[id] = [''];
        m.made.push({ id });
      });
    },
    split() {
      const s = select();
      if (!s) return;
      const l = textOf(m, s.to.id);
      const [first, second] = [headOf(l, s.to), tailOf(l, s.to)];
      note('split', s.to);
      command(splitScene, !s.all && !chapterIn(m, s.to.id) && hasText(first) && hasText(second), (id) => {
        m.lines[s.to.id] = first;
        m.lines[id] = second;
        m.list = putAfter(m.list, s.to.id, [S(id)]);
        for (const [n, list] of Object.entries(m.others)) if (list.some((x) => nameOf(x) === s.to.id)) m.others[n] = putAfter(list, s.to.id, [S(id)]);
        m.made.push({ id, splitFrom: s.to.id });
      });
      if (m.made.at(-1)?.splitFrom !== s.to.id || rnd(2)) return;
      // the first half gets another date between an undo and a redo
      note('undo, another date, redo');
      travel(undo, 1);
      desk.sync();
      redate(s.to.id);
      travel(redo, 1);
    },
    takeOut() {
      const id = pick(m.list.map(nameOf)); // also a scene with a missing file
      note('take out', id);
      if (id) command((s) => takeOut(s, id), true, () => void (m.list = m.list.filter((x) => nameOf(x) !== id)));
    },
    add() {
      if (handOver) desk.sync(); // so that the project has every scene that was made here
      const some = [pick(Object.keys(desk.project.entries)), pick(Object.keys(desk.project.entries))];
      const chapters = m.list.flatMap((x) => ('chapter' in x ? [x.chapter] : []));
      const [after, chapter] = [pick(shownIds()), pick(chapters)];
      const at = pick<Parameters<typeof addScenes>[3]>([after ? { after } : 'end', chapter ? { chapter } : 'end', 'end']);
      const fresh = [...new Set(some)].filter((id) => !m.list.some((x) => nameOf(x) === id));
      note('add', some, at);
      command((s) => addScenes(s, desk.project, some, at).tr, !!fresh.length, () => {
        let last: string | null = at === 'end' ? null : 'after' in at ? at.after : at.chapter;
        if (at !== 'end' && 'chapter' in at) for (let i = m.list.findIndex((x) => nameOf(x) === last) + 1; i < m.list.length && 'scene' in m.list[i]; i++) last = nameOf(m.list[i]);
        m.list = putAfter(m.list, last, fresh.map(S));
      });
    },
    move() {
      const ids = m.list.map(nameOf); // also the scenes with a missing file
      const [id, after] = [pick(ids), pick([null, ...ids])];
      if (!id) return;
      const chapterEnd = (i: number) => {
        while (i < ids.length && !chapterIn(m, ids[i])) i++;
        return i;
      };
      const i = ids.indexOf(id);
      const whole = !!chapterIn(m, id);
      const end = whole ? chapterEnd(i + 1) : i + 1;
      const below = after === null ? 0 : ids.indexOf(after) + 1;
      const to = whole ? chapterEnd(below) : below;
      note('move', id, 'after', after);
      command((s) => moveItem(s, id, after), to < i || to > end, () => {
        const moved = m.list.slice(i, end);
        m.list = [...m.list.filter((x, k) => k < to && !moved.includes(x)), ...moved, ...m.list.filter((x, k) => k >= to && !moved.includes(x))];
      });
    },
    chapter() {
      const chapters = m.list.flatMap((x) => ('chapter' in x ? [x.chapter] : []));
      const scene = pick(shownIds().filter((id) => !chapters.includes(id)));
      const old = pick(chapters);
      const kind = rnd(3);
      note('chapter', kind, scene, old);
      if (kind === 0) command(newChapter, true, (id) => void m.list.push(C(id, 'New chapter')));
      else if (kind === 1 && scene)
        command((s) => newChapter(s, scene), true, (id) => {
          const i = m.list.findIndex((x) => nameOf(x) === scene);
          m.list = [...m.list.slice(0, i), C(id, 'New chapter'), ...m.list.slice(i)];
        });
      else if (old) command((s) => renameChapter(s, old, ' A new\n title '), true, () => void (chapterIn(m, old)!.title = 'A new title'));
    },
    /** a title, tag or date is changed in the details panel */
    outside() {
      const id = pick(Object.keys(desk.project.entries));
      note('outside', id);
      if (!rnd(2)) return redate(id);
      if (rnd(2)) titles[id] = `Title ${rnd(100)}`;
      else tags[id] = [...tags[id], { type: 'character', value: `Mira ${rnd(100)}` }];
      desk.project = { ...desk.project, entries: { ...desk.project.entries, [id]: { ...desk.project.entries[id], title: titles[id], tags: tags[id] } } };
    },
    undo() {
      note('undo');
      travel(undo, Math.min(1 + rnd(3), undoDepth(desk.state)));
    },
    redo() {
      note('redo');
      travel(redo, Math.min(1 + rnd(3), redoDepth(desk.state)));
    },
    sync() {
      note('sync');
      desk.sync();
    },
  };
  const often = ['type', 'type', 'type', 'type', 'paste', 'drop', 'undo', 'undo', 'sync', 'sync', 'sync'];

  try {
    checkPage();
    for (let left = 20 + rnd(61); left > 0; left--) actions[pick([...Object.keys(actions), ...often])]();
    travel(redo, redoDepth(desk.state)); // steps that were undone last, so that "everything" includes them
    desk.sync();
    const end = plain(desk.project);

    note('undo everything');
    travel(undo, undoDepth(desk.state));
    desk.sync();
    const renamed = Object.values(start.entries).map((e) => [e.id, { ...e, title: titles[e.id], tags: tags[e.id] }]);
    same('the project after undoing everything', plain(desk.project), plain({ ...start, entries: Object.fromEntries(renamed) }));
    note('redo everything');
    travel(redo, redoDepth(desk.state));
    desk.sync();
    same('the project after redoing everything', plain(desk.project), end);
    return { edits, asked, fault: null };
  } catch (err) {
    return { edits, asked, fault: `seed ${seed}: ${(err as Error).message}${trail.split('\n').slice(-6).join('\n  after ')}` };
  }
}

describe('the cursor after undo and redo', () => {
  const p = novelOf({ a: 'one two', c1: 'Title', b: 'three four\n\nfive', c2: 'End', d: 'six' });
  p.entries.x = { ...newEntry('X'), id: 'x', body: 'new' };
  const start = () => cursorIn(open(buildPage(p, 'n')), 'two', 1);
  const over = (s: EditorState, from: string, to: string) => s.apply(s.tr.setSelection(TextSelection.create(s.doc, found(s.doc, from), found(s.doc, to))));
  const pasted = pageSchema().node('doc', null, [toScene(pageSchema(), 'copy', 'left\n\nright')]);
  type Change = (s: EditorState) => Transaction | null;
  const changes: Record<string, { from?: (s: EditorState) => EditorState; change: Change }> = {
    'adding scenes': { change: (s) => addScenes(s, p, ['x'], { after: 'a' }).tr },
    'adding scenes at the end': { change: (s) => addScenes(s, p, ['x'], 'end').tr },
    'a new scene': { change: (s) => newScene(s) },
    'splitting': { change: splitScene },
    'taking out the scene with the cursor': { change: (s) => takeOut(s, 'a') },
    'taking out another scene': { change: (s) => takeOut(s, 'b') },
    'moving the scene with the cursor': { change: (s) => moveItem(s, 'a', 'b') },
    'moving another scene': { change: (s) => moveItem(s, 'b', null) },
    'moving a chapter': { change: (s) => moveItem(s, 'c2', null) },
    'a new chapter': { change: (s) => newChapter(s, 'a') },
    'another chapter title': { change: (s) => renameChapter(s, 'c1', 'Other') },
    'typing': { change: (s) => s.tr.insertText('abc') },
    'typing over a selection': { from: (s) => over(s, 'our', 'five'), change: (s) => replaceSelected(s, 'z') },
    'typing in a chapter title': { from: (s) => cursorIn(s, 'Title', 2), change: (s) => s.tr.insertText('z') },
    'pasting': { change: (s) => replaceSelected(s, pasted.slice(2, pasted.content.size - 2, true)) },
    'formatting': { from: (s) => over(s, 'one', 'wo'), change: (s) => s.tr.addMark(s.selection.from, s.selection.to, s.schema.mark('bold')) },
    'deleting across scenes': { from: (s) => over(s, 'two', 'four'), change: (s) => replaceSelected(s, '') },
    'emptying everything': { from: selectAll, change: (s) => replaceSelected(s, '') },
    'moving text to another scene': { from: (s) => over(s, 'three', 'four'), change: (s) => dropText(s, s.selection.content(), found(s.doc, 'ix'), true) },
    'Enter across scenes': { from: (s) => over(s, 'two', 'four'), change: pressEnter },
  };
  const at = (s: EditorState) => ({ page: shown(s, false), selection: s.selection.toJSON() });
  /** the writer clicks somewhere else, which has no say in where the next undo or redo goes */
  const click = (s: EditorState, i: number) => s.apply(s.tr.setSelection(i % 2 ? Selection.atStart(s.doc) : Selection.atEnd(s.doc)));

  it.each(Object.entries(changes))('%s: every undo puts it where it was, every redo where the change had left it', (_, { from, change }) => {
    for (const clicks of [false, true]) {
      let s = from ? from(start()) : start();
      const before = at(s);
      s = s.applyTransaction(change(s)!).state;
      const later = at(s);
      expect(later.page).not.toBe(before.page);
      for (let i = 0; i < 4; i++) {
        if (clicks) s = click(s, i);
        s = run(s, undo);
        expect(at(s)).toEqual(before);
        if (clicks) s = click(s, i + 1);
        s = run(s, redo);
        expect(at(s)).toEqual(later);
      }
    }
  });

  it('holds for many steps in a row, also when the oldest are no longer kept', () => {
    let s = start();
    const places = [at(s)];
    const lefts = [at(s)];
    for (let i = 0; i < 130; i++) {
      s = i % 3 ? cursorIn(s, ['one', 'Title', 'five', 'six'][i % 4]) : s;
      places.push(at(s));
      const { state } = s.applyTransaction(i % 10 ? closeHistory(s.tr.insertText(String(i % 7))) : newScene(s, 'd'));
      s = state;
      lefts.push(at(s));
    }
    const kept = undoDepth(s);
    expect(kept).toBeLessThan(130);
    expect(s.plugins.at(-1)!.getState(s).steps).toHaveLength(kept);
    for (let round = 0; round < 2; round++) {
      for (let i = 130; i > 130 - kept; i--) expect(at((s = run(s, undo)))).toEqual(places[i]);
      expect(undoDepth(s)).toBe(0);
      for (let i = 131 - kept; i <= 130; i++) expect(at((s = run(s, redo)))).toEqual(lefts[i]);
      expect(redoDepth(s)).toBe(0);
    }
  });

  it('moves along when the editor tidies up by itself after an undo or redo, as it does on an emptied page', () => {
    const tidy = new Plugin({ appendTransaction: (trs, _, state) => (trs.some(isHistoryTransaction) ? state.tr.insertText('!', 2) : null) });
    for (const last of [[tidy, keepCursor()], [keepCursor(), tidy]]) {
      let s = EditorState.create({ doc: start().doc, plugins: [history(), pageRules(), ...last] });
      s = cursorIn(s, 'two', 1).applyTransaction(newChapter(cursorIn(s, 'two', 1), 'b')!).state;
      for (const tidied of ['!', '!!', '!!!']) {
        s = run(s, undo);
        expect(shown(s)!.a).toBe(`${tidied}one t^wo`);
        s = run(s, redo);
        expect(s.doc.textBetween(s.selection.from, s.selection.to)).toBe('New chapter');
      }
    }
  });

  it('what is typed after undo, redo and undo goes there, and is a step of its own', () => {
    let s = start().applyTransaction(newChapter(start(), 'b')!).state;
    for (const which of [undo, redo, undo]) s = run(s, which);
    s = s.applyTransaction(s.tr.insertText('X')).state;
    expect(shown(s)).toEqual({ a: 'one tX^wo', c1: 'Title', b: 'three four\n\nfive', c2: 'End', d: 'six' });
    expect([undoDepth(s), redoDepth(s)]).toEqual([1, 0]);
    expect(shown(run(s, undo))).toEqual({ a: 'one t^wo', c1: 'Title', b: 'three four\n\nfive', c2: 'End', d: 'six' });
  });
});

describe('the place to come back to', () => {
  const texts = { p: 'One.\n\nTwo **bold** words.', c1: 'The road', a: '- first\n- second\n\n> said', b: '', d: '---', e: 'Three.\n\n---', f: 'Four.' };
  /** the cursor there, in a page that was built anew from the files */
  const backAt = (texts: Record<string, string>, item: string, at: number) => {
    const s = open(buildPage(novelOf(texts), 'n'));
    const selection = cursorAt(s.doc, { item, at });
    return selection && s.apply(s.tr.setSelection(selection));
  };

  it('is the same after the page was built anew, for every place where the cursor can be', () => {
    const { doc } = pageOf(texts);
    let places = 0;
    doc.descendants((n, pos) => {
      if (!n.isTextblock) return;
      for (let at = pos + 1; at <= pos + 1 + n.content.size; at++) {
        const s = open(doc);
        const place = placeOf(s.apply(s.tr.setSelection(TextSelection.create(doc, at))))!;
        const back = backAt(texts, place.item, place.at)!;
        expect([back.selection.from, back.selection.to], JSON.stringify(place)).toEqual([at, at]);
        places++;
      }
    });
    expect(places).toBeGreaterThan(50);
  });

  it('a selection is left at the end that moves; with everything selected there is no place', () => {
    const s = pageOf({ a: 'On{e.', b: 'Tw}o.' });
    expect(placeOf(s)).toEqual({ item: 'b', at: 3 });
    expect(placeOf(selectAll(s))).toBeNull();
    expect(placeOf(open(buildPage(novelOf({}), 'n')))).toBeNull();
  });

  it('past the end of a text that got shorter, it is the end of that scene and never the next one', () => {
    for (const at of [6, 7, 500]) {
      expect(shown(backAt({ a: 'One.', b: 'Two.' }, 'a', at))).toEqual({ a: 'One.^', b: 'Two.' });
      expect(shown(backAt({ c1: 'Road', b: 'Two.' }, 'c1', at))).toEqual({ c1: 'Road^', b: 'Two.' });
      expect(shown(backAt({ a: 'One.', b: '', c: 'Two.' }, 'b', at))).toEqual({ a: 'One.', b: '^', c: 'Two.' });
    }
    expect(shown(backAt({ e: 'Three.\n\n---', f: 'Four.' }, 'e', 500))).toEqual({ e: 'Three.^\n\n---', f: 'Four.' });
  });

  it('a scene without any text to stand in keeps the cursor too', () => {
    const s = backAt({ a: 'One.', d: '---', f: 'Four.' }, 'd', 1)!;
    expect(s.selection.$from.node(1).attrs.id).toBe('d');
  });

  it('is gone when the scene is not on the page', () => {
    expect(backAt({ a: 'One.', 'x?': '' }, 'x?', 1)).toBeNull();
    expect(backAt({ a: 'One.' }, 'z', 1)).toBeNull();
  });
});

describe('random edits', () => {
  it('put no text in the wrong scene or file, and undoing and redoing everything gives back the same project', () => {
    let edits = 0;
    let asked = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = randomRun(seed);
      expect(r.fault).toBeNull();
      edits += r.edits;
      asked += r.asked;
    }
    console.log(`${edits} random edits, ${asked} redone splits needed another date`);
    expect(edits).toBeGreaterThan(5000);
    expect(asked).toBeGreaterThan(0);
  }, 60_000);

  it('do put text in the wrong place when typed text is not handed over before commands, undo and redo', () => {
    const faults = Array.from({ length: 100 }, (_, i) => randomRun(i + 1, false).fault).filter((x) => x !== null);
    console.log(`${faults.length} of 100 runs without handing over go wrong`);
    expect(faults.some((x) => x.includes('the saved text of'))).toBe(true);
  }, 60_000);
});
