// The page of the novel view: one document with the scenes and chapter titles of a novel, and the rules for changing it.
// Scenes never merge: an edit across a border is done scene by scene (replaceSelected, pressEnter, dropText), and any
// other change to the list of scenes and chapters is refused (pageRules), unless it is one of the commands below or an
// undo or redo. Kept free of React and DOM so it can be tested in Node. novelSync.ts takes the page to the project.

import { type AnyExtension, createChainableState, getSchema, Node } from '@tiptap/core';
import { splitBlock } from '@tiptap/pm/commands';
import { closeHistory, isHistoryTransaction, undoDepth } from '@tiptap/pm/history';
import { Fragment, type Node as PMNode, type ResolvedPos, type Schema, Slice } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey, Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { Transform } from '@tiptap/pm/transform';
import { editorSchema, textExtensions } from './editorSchema';
import { docToMarkdown, markdownToDoc } from './markdown';
import { makeId, type NovelItem, type Place, type Project } from './model';
import { type At, insertScenes } from './novel';

// ---- structure --------------------------------------------------------------

/** A scene that was created on this page; for the second half of a split, also the scene it was split from. */
export interface Made {
  id: string;
  splitFrom?: string;
}
/** A scene whose entry file is missing, and the item on the page that it follows (null = the start of the novel). */
export interface Missing {
  id: string;
  after: string | null;
}
/** the whole document */
export type Page = PMNode;

const PageDoc = Node.create({
  name: 'doc',
  topNode: true,
  content: '(scene | chapter)*',
  addAttributes() {
    return { made: { default: [], rendered: false }, missing: { default: [], rendered: false } };
  },
});

const idAttr = (name: string) => ({
  id: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute(name),
    renderHTML: (attrs: { id?: string | null }) => ({ [name]: attrs.id }),
  },
});

const Scene = Node.create({
  name: 'scene',
  content: 'block+',
  isolating: true,
  selectable: false,
  addAttributes() {
    return idAttr('data-scene');
  },
  parseHTML() {
    return [{ tag: 'section[data-scene]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['section', HTMLAttributes, 0];
  },
});

const Chapter = Node.create({
  name: 'chapter',
  content: 'text*',
  marks: '',
  isolating: true,
  selectable: false,
  addAttributes() {
    return idAttr('data-chapter');
  },
  parseHTML() {
    return [{ tag: 'h2[data-chapter]', priority: 60 }]; // before the ordinary heading
  },
  renderHTML({ HTMLAttributes }) {
    return ['h2', HTMLAttributes, 0];
  },
});

/** Extensions that define the page. The editor adds behaviour-only extensions on top. */
export const pageExtensions = (): AnyExtension[] => [PageDoc, Scene, Chapter, ...textExtensions()];

let cached: Schema | null = null;
export function pageSchema(): Schema {
  if (!cached) cached = getSchema(pageExtensions());
  return cached;
}

const isScene = (n: PMNode | null | undefined) => n?.type.name === 'scene';
const isChapter = (n: PMNode | null | undefined) => n?.type.name === 'chapter';
const paragraph = (schema: Schema) => schema.nodes.paragraph.create();

/** An entry's text as a scene of the page. */
export function toScene(schema: Schema, id: string, body: string): PMNode {
  return schema.node('scene', { id }, Fragment.fromJSON(schema, markdownToDoc(body).content.toJSON()));
}

/** A scene's text as Markdown. It becomes a single entry first, because the Markdown code accepts nothing else. */
export function sceneToMarkdown(scene: PMNode): string {
  const schema = editorSchema();
  return docToMarkdown(schema.node('doc', null, Fragment.fromJSON(schema, scene.content.toJSON())));
}

const toChapter = (schema: Schema, id: string, title: string) => schema.node('chapter', { id }, title ? [schema.text(title)] : []);

const idOf = (item: NovelItem) => ('scene' in item ? item.scene : item.chapter);

/** The novel's list as the page holds it, with the scenes that have a missing file in their places. */
export function contentsOf(page: Page): NovelItem[] {
  const missingAfter = (id: string | null) => (page.attrs.missing as Missing[]).filter((m) => m.after === id).map((m) => ({ scene: m.id }));
  const out: NovelItem[] = missingAfter(null);
  page.forEach((n) => {
    const id: string = n.attrs.id;
    out.push(isScene(n) ? { scene: id } : { chapter: id, title: n.textContent }, ...missingAfter(id));
  });
  return out;
}

/** the items of the list that are not on the page, each with the item on the page that comes before it */
function missingIn(contents: NovelItem[], shown: readonly PMNode[]): Missing[] {
  const ids = new Set(shown.map((n) => n.attrs.id));
  const out: Missing[] = [];
  let after: string | null = null;
  for (const id of contents.map(idOf)) {
    if (ids.has(id)) after = id;
    else out.push({ id, after });
  }
  return out;
}

/** The page of a novel, as it opens. */
export function buildPage(project: Project, novelId: string): Page {
  const schema = pageSchema();
  const contents = project.novels.find((n) => n.id === novelId)?.contents ?? [];
  const nodes = contents.flatMap((x) => {
    if ('chapter' in x) return [toChapter(schema, x.chapter, x.title)];
    const entry = project.entries[x.scene];
    return entry ? [toScene(schema, x.scene, entry.body)] : [];
  });
  return schema.node('doc', { missing: missingIn(contents, nodes) }, nodes);
}

// ---- the place to come back to ------------------------------------------------

/** where the cursor is; null when everything is selected or there is nothing on the page */
export function placeOf({ selection: { $head } }: EditorState): Place | null {
  return $head.depth ? { item: $head.node(1).attrs.id, at: $head.pos - $head.start(1) } : null;
}

/** The cursor at that place, or at the end of that scene or chapter when its text no longer goes so far. Null when it is not on the page. */
export function cursorAt(page: Page, { item, at }: Place): Selection | null {
  const x = find(page, item);
  if (!x) return null;
  const $at = page.resolve(Math.min(x.pos + 1 + at, x.end - 1));
  const inside = (s: Selection | null) => (s && s.from > x.pos && s.to < x.end ? s : null);
  return inside(Selection.findFrom($at, 1, true)) ?? inside(Selection.findFrom($at, -1, true)) ?? Selection.near(page.resolve(x.pos + 1));
}

// ---- editing across borders -------------------------------------------------

/** Whether the selection reaches over the border of a scene or a chapter title. */
export const crossesBorder = ({ $from, $to }: Selection) => !$from.depth || !$to.depth || $from.index(0) !== $to.index(0);

/** nothing but the openings (or closings) of blocks lies between this place and the start (or end) of its scene */
const atStart = ($p: ResolvedPos) => $p.pos - $p.start(1) === $p.depth - 1;
const atEnd = ($p: ResolvedPos) => $p.end(1) - $p.pos === $p.depth - 1;

const firstText = (doc: PMNode, pos: number) => Selection.findFrom(doc.resolve(pos), 1, true);

/**
 * Delete the part of from..to that lies in the scene at `pos`. A scene whose whole text goes stays, empty.
 * `room`: where whole lines go at the start of the scene, leave an empty one for new text.
 */
function cutScene(tr: Transform, pos: number, from: number, to: number, room = false) {
  const scene = tr.doc.nodeAt(pos)!;
  const start = pos + 1;
  const end = pos + scene.nodeSize - 1;
  const $a = tr.doc.resolve(Math.max(from, start));
  const $b = tr.doc.resolve(Math.min(to, end));
  if (atEnd($a) || atStart($b)) return; // it only touches the border
  const empty = paragraph(scene.type.schema);
  if (!atStart($a)) tr.delete($a.pos, $b.pos);
  else if (atEnd($b)) tr.replaceWith(start, end, empty);
  else {
    // lines that are selected to their end go as a whole, and so do the lists and quotes that end with them
    let cut = $b.pos;
    for (let d = $b.depth; d > 1 && cut === $b.end(d); d--) cut = $b.after(d);
    if (room && cut > $b.pos) tr.replaceWith(start, cut, empty);
    else tr.delete(start, cut);
  }
}

/**
 * Delete from..to in each scene separately. Chapter titles stay as they are.
 * Returns the place for new text, in the first scene of the range, or null when there is no scene in it.
 */
function clearRange(tr: Transform, from: number, to: number): number | null {
  const scenes: number[] = [];
  tr.doc.forEach((n, pos) => {
    if (isScene(n) && pos < to && pos + n.nodeSize > from) scenes.push(pos);
  });
  if (!scenes.length) return null;
  const start = scenes[0] + 1;
  const inside = from > start && !atStart(tr.doc.resolve(from));
  for (const pos of [...scenes].reverse()) cutScene(tr, pos, from, to, pos === scenes[0]);
  return inside ? from : firstText(tr.doc, start)!.from;
}

/** Text that was copied on the page, without its scenes: they become ordinary paragraphs, and chapter titles headings. */
export function unwrapScenes(slice: Slice): Slice {
  const { content } = slice;
  let { openStart, openEnd } = slice;
  if (isScene(content.firstChild)) openStart = Math.max(0, openStart - 1);
  if (isScene(content.lastChild)) openEnd = Math.max(0, openEnd - 1);
  const blocks: PMNode[] = [];
  content.forEach((n) => {
    if (isScene(n)) n.forEach((b) => void blocks.push(b));
    else blocks.push(isChapter(n) ? n.type.schema.nodes.heading.create({ level: 2 }, n.content) : n);
  });
  return new Slice(Fragment.fromArray(blocks), openStart, openEnd);
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ');

/** put text at from..to, which lies in one scene or one title; a title takes it as one line without formatting */
function insertSlice(tr: Transaction, from: number, to: number, slice: Slice) {
  if (isChapter(tr.doc.resolve(from).parent)) tr.insertText(oneLine(slice.content.textBetween(0, slice.content.size, ' ', ' ')), from, to);
  else tr.replaceRange(from, to, unwrapScenes(slice));
}

/** put the cursor behind what the last steps inserted at `pos` */
function cursorAfter(tr: Transaction, pos: number, steps: number) {
  tr.setSelection(Selection.near(tr.doc.resolve(tr.mapping.slice(steps).map(pos)), -1));
}

/**
 * Put text in the place of the selected text: typing, pasting, a corrected word, letters from an input method. An empty
 * string deletes. Across a border the text goes from each scene separately, and new text goes where the selection
 * began. When it began in a chapter title, new text goes into the first selected scene. Null when no scene is selected:
 * the edit is not possible.
 */
export function replaceSelected(state: EditorState, insert: string | Slice): Transaction | null {
  const { tr, selection } = state;
  const { $from, $to } = selection;
  const text = typeof insert === 'string';
  if (crossesBorder(selection)) {
    const marks = state.storedMarks ?? $from.marksAcross($to) ?? [];
    const place = clearRange(tr, $from.pos, $to.pos);
    if (place === null) return null;
    tr.setSelection(TextSelection.create(tr.doc, place));
    if (text && insert) tr.replaceSelectionWith(state.schema.text(insert, marks), false);
  } else if (text) tr.insertText(insert);
  if (!text) {
    const { from, to } = tr.selection;
    const steps = tr.steps.length;
    insertSlice(tr, from, to, insert);
    cursorAfter(tr, to, steps);
  }
  return tr;
}

/**
 * Enter, for the two cases where the page has its own rule. Across a border, the selected text goes and a new line starts.
 * In a chapter title, the cursor moves to the text below it. Null when there is nothing to do.
 */
export function pressEnter(state: EditorState): Transaction | null {
  const { $from } = state.selection;
  if (crossesBorder(state.selection)) {
    const tr = replaceSelected(state, '');
    if (tr) splitBlock(createChainableState({ state, transaction: tr }), () => {});
    return tr;
  }
  if (!isChapter($from.parent)) return null;
  const below = firstText(state.doc, $from.after(1));
  return below && state.tr.setSelection(below);
}

/**
 * Drop text at `at`. `move`: it is the selected text, which goes from its old place, scene by scene.
 * Null when there is no place for it.
 */
export function dropText(state: EditorState, slice: Slice, at: number, move: boolean): Transaction | null {
  const { tr, selection } = state;
  if (move) {
    if (at >= selection.from && at <= selection.to) return null;
    if (!crossesBorder(selection)) tr.deleteSelection();
    else if (clearRange(tr, selection.from, selection.to) === null) return null;
  }
  let pos = tr.mapping.map(at);
  const $pos = tr.doc.resolve(pos);
  if (!$pos.depth) {
    // between two items: the end of the scene above, or else the start of the scene below
    if (isScene($pos.nodeBefore)) pos--;
    else if (isScene($pos.nodeAfter)) pos++;
    else return null;
  }
  const steps = tr.steps.length;
  insertSlice(tr, pos, pos, slice);
  cursorAfter(tr, pos, steps);
  return tr;
}

// ---- refusing everything else -----------------------------------------------

const COMMAND = 'novelCommand';

/** A command, an undo or a redo. The page has to be passed to the project just before and just after it (syncPage). */
export const isPageStep = (tr: Transaction) => !!tr.getMeta(COMMAND) || isHistoryTransaction(tr);

function sameItems(a: Page, b: Page): boolean {
  if (a.childCount !== b.childCount) return false;
  for (let i = 0; i < a.childCount; i++) {
    const x = a.child(i);
    const y = b.child(i);
    if (x !== y && (x.type !== y.type || x.attrs.id !== y.attrs.id)) return false;
  }
  return true;
}

/**
 * Whether one step replaces text from inside one item to inside another. The list can stay the same then, while a line
 * still moves over the border: a deletion from a title into the scene below it puts the rest of that line in the title.
 */
function crossesItems(tr: Transaction): boolean {
  let crosses = false;
  tr.steps.forEach((step, i) =>
    step.getMap().forEach((from, to) => {
      const [$from, $to] = [tr.docs[i].resolve(from), tr.docs[i].resolve(to)];
      if ($from.depth && $to.depth && $from.index(0) !== $to.index(0)) crosses = true;
    }),
  );
  return crosses;
}

/** Refuses every change to the list of scenes and chapters, or across a border, that is not a command, an undo or a redo. */
export function pageRules(onRefused: () => void = () => {}): Plugin {
  return new Plugin({
    filterTransaction(tr, state) {
      if (!tr.docChanged || isPageStep(tr)) return true;
      if (sameItems(tr.doc, state.doc) && !crossesItems(tr)) return true;
      onRefused();
      return false;
    },
    // a command is an undo step of its own, so typing after it starts a new one
    appendTransaction: (trs, _before, state) => (trs.some((tr) => tr.getMeta(COMMAND)) ? closeHistory(state.tr) : null),
  });
}

// ---- the cursor after undo and redo -------------------------------------------

/** the cursor or selection just before and just after each step that can be undone or redone; `done`: how many are done now */
interface Cursors {
  steps: { before: Selection; after: Selection }[];
  done: number;
}
const CURSORS = new PluginKey<Cursors>('keepCursor');

/**
 * Every undo puts the cursor where it was before the change, and every redo where the change had left it. The editor's
 * history does that only for the first undo and redo. After that it goes to the end of the changed text, which can be in
 * the next scene. This has to come after the history in the list of plugins, because it counts the history's steps.
 * Write and the cards use it too.
 */
export function keepCursor(): Plugin<Cursors> {
  return new Plugin<Cursors>({
    key: CURSORS,
    state: {
      init: () => ({ steps: [], done: 0 }),
      apply(tr, cursors, old, state) {
        if (!tr.docChanged) return cursors;
        const { steps, done } = cursors;
        const more = undoDepth(state) - undoDepth(old);
        if (isHistoryTransaction(tr)) return { steps, done: done + more };
        const first: Transaction | undefined = tr.getMeta('appendedTransaction');
        if (first && isHistoryTransaction(first)) {
          // the editor tidied up after an undo or redo: the two places on the page as it is now move along
          const moved = (s: Selection) => s.map(tr.doc, tr.mapping);
          return { steps: steps.map((s, i) => (i === done - 1 ? { ...s, after: moved(s.after) } : i === done ? { ...s, before: moved(s.before) } : s)), done };
        }
        const kept = steps.slice(0, done);
        const before = more ? old.selection : kept.pop()!.before; // quick typing joins the step before it
        const now = [...kept, { before, after: tr.selection }].slice(-undoDepth(state)); // no more than the history keeps: each holds on to a whole page
        return { steps: now, done: now.length };
      },
    },
    appendTransaction(trs, old, state) {
      if (!trs.some(isHistoryTransaction)) return null;
      const { steps, done } = CURSORS.getState(state)!;
      const place = done < CURSORS.getState(old)!.done ? steps[done].before : steps[done - 1].after;
      return state.tr.setSelection(place.getBookmark().resolve(state.doc));
    },
  });
}

// ---- commands ---------------------------------------------------------------
// Each returns the change to apply, or null when it is not possible. Before one is applied, text that was typed and not
// yet passed to the project has to be handed over (syncPage); undo and redo need the same.

/** `contents`: the new list. Scenes with a missing file have no node on the page, so this says where they are now. */
function command(state: EditorState, tr: Transaction, contents = contentsOf(tr.doc), made?: Made): Transaction {
  const missing = missingIn(contents, tr.doc.children);
  if (JSON.stringify(missing) !== JSON.stringify(state.doc.attrs.missing)) tr.setDocAttribute('missing', missing);
  if (made) tr.setDocAttribute('made', [...state.doc.attrs.made, made]);
  return closeHistory(tr).setMeta(COMMAND, true);
}

/** where a scene or chapter is on the page */
export function find(doc: Page, id: string): { index: number; pos: number; end: number; node: PMNode } | null {
  let pos = 0;
  for (let index = 0; index < doc.childCount; index++) {
    const node = doc.child(index);
    if (node.attrs.id === id) return { index, pos, end: pos + node.nodeSize, node };
    pos += node.nodeSize;
  }
  return null;
}

/** put new scenes on the page where the new list has them, one directly after another; returns the place of the first */
function insertNodes(tr: Transaction, contents: NovelItem[], scenes: PMNode[]): number {
  const ids = contents.map(idOf);
  let pos = 0;
  for (const id of ids.slice(0, ids.indexOf(scenes[0].attrs.id))) pos = find(tr.doc, id)?.end ?? pos;
  tr.insert(pos, scenes);
  return pos;
}

/** the id of the scene or chapter that holds the cursor */
const currentItem = ({ selection: { $head } }: EditorState): string | null => ($head.depth ? $head.node(1).attrs.id : null);

/** Start an empty scene after a scene, or as the first scene of a chapter. Without a cursor on the page, at the end. */
export function newScene(state: EditorState, after = currentItem(state)): Transaction {
  const id = makeId('e');
  const { contents } = insertScenes(contentsOf(state.doc), [id], after ? { after } : 'end');
  const { tr } = state;
  const pos = insertNodes(tr, contents, [toScene(state.schema, id, '')]);
  tr.setSelection(firstText(tr.doc, pos)!);
  return command(state, tr, contents, { id });
}

/** Split the scene at the cursor. Needs text on both sides of it. Both halves keep the list or quote the cursor is in. */
export function splitScene(state: EditorState): Transaction | null {
  const { $head } = state.selection;
  const scene = $head.depth ? $head.node(1) : null;
  if (!scene || !isScene(scene) || !$head.parent.isTextblock) return null;
  const hasText = (from: number, to: number) => !!state.doc.textBetween(from, to, ' ', ' ').trim();
  if (!hasText($head.start(1), $head.pos) || !hasText($head.pos, $head.end(1))) return null;

  const id = makeId('e');
  const { contents } = insertScenes(contentsOf(state.doc), [id], { after: scene.attrs.id });
  // a line that starts at the cursor goes to the second half, one that ends there stays: neither leaves an empty line behind
  let end = $head.pos;
  if ($head.parent.content.size) for (let d = $head.depth; d > 1 && end === $head.start(d); d--) end = $head.before(d);
  const second = new Transform(state.schema.node('doc', null, [scene.type.create({ id }, scene.content)]));
  cutScene(second, 0, 0, $head.pos - $head.before(1));

  const tr = state.tr.insert($head.after(1), second.doc.child(0)).delete(end, $head.end(1));
  tr.setSelection(firstText(tr.doc, find(tr.doc, id)!.pos)!);
  return command(state, tr, contents, { id, splitFrom: scene.attrs.id });
}

/** Add scenes that exist in the project. Those already in the novel stay where they are and are counted as skipped. */
export function addScenes(state: EditorState, project: Project, ids: string[], at: At): { tr: Transaction | null; skipped: number } {
  const old = new Set(contentsOf(state.doc).map(idOf));
  const { contents, skipped } = insertScenes(contentsOf(state.doc), ids.filter((id) => project.entries[id]), at);
  const added = contents.map(idOf).filter((id) => !old.has(id));
  if (!added.length) return { tr: null, skipped };
  const { tr } = state;
  insertNodes(tr, contents, added.map((id) => toScene(state.schema, id, project.entries[id].body)));
  // the cursor goes to the last one, so that scenes that are added next follow it
  const { pos } = find(tr.doc, added[added.length - 1])!;
  tr.setSelection(firstText(tr.doc, pos) ?? Selection.near(tr.doc.resolve(pos + 1)));
  return { tr: command(state, tr, contents), skipped };
}

/** Read the text of these entries from the project again, where they are on the page: it was changed outside the page. The cursor stays in its scene. */
export function renewScenes(state: EditorState, project: Project, ids: string[]): Transaction | null {
  const { tr } = state;
  const place = placeOf(state);
  for (const id of ids) {
    const at = find(tr.doc, id);
    const entry = project.entries[id];
    if (!at || !isScene(at.node) || !entry) continue;
    const scene = toScene(state.schema, id, entry.body);
    if (!scene.eq(at.node)) tr.replaceWith(at.pos, at.end, scene);
  }
  if (!tr.docChanged) return null;
  const cursor = place && cursorAt(tr.doc, place);
  if (cursor) tr.setSelection(cursor);
  return command(state, tr);
}

/** Take a scene out of the novel, or remove a chapter's title. The scenes of that chapter join the one before it, or none. */
export function takeOut(state: EditorState, id: string): Transaction | null {
  const contents = contentsOf(state.doc);
  const left = contents.filter((x) => idOf(x) !== id);
  if (left.length === contents.length) return null;
  const item = find(state.doc, id); // a scene with a missing file is only in the list
  return command(state, item ? state.tr.delete(item.pos, item.end) : state.tr, left);
}

/**
 * Move a scene, or a chapter with its scenes, to directly after another item (null = the start). A chapter goes to the
 * end of the chapter that it lands in, so no scene comes to belong to another chapter by it. The rest of the list stays as
 * it is, also the scenes with a missing file, which the writer sees in the list and can move too.
 */
export function moveItem(state: EditorState, id: string, after: string | null): Transaction | null {
  const { doc, selection, tr } = state;
  const old = contentsOf(doc);
  const ids = old.map(idOf);
  const row = ids.indexOf(id);
  if (row < 0 || (after !== null && !ids.includes(after))) return null;
  const toChapterEnd = (i: number) => {
    while (i < old.length && 'scene' in old[i]) i++;
    return i;
  };
  const whole = 'chapter' in old[row];
  const rowEnd = whole ? toChapterEnd(row + 1) : row + 1;
  const below = after === null ? 0 : ids.indexOf(after) + 1;
  const toRow = whole ? toChapterEnd(below) : below;
  if (toRow >= row && toRow <= rowEnd) return null; // it is there already
  const rest = [...old.slice(0, row), ...old.slice(rowEnd)];
  const at = toRow > row ? toRow - (rowEnd - row) : toRow;
  const contents = [...rest.slice(0, at), ...old.slice(row, rowEnd), ...rest.slice(at)];

  /** where the row begins on the page; a scene with a missing file takes no room there */
  const posOf = (i: number) => ids.slice(0, i).reduce((pos, x) => find(doc, x)?.end ?? pos, 0);
  const [start, end, to] = [posOf(row), posOf(rowEnd), posOf(toRow)];
  if (start === end || (to >= start && to <= end)) return command(state, tr, contents); // only rows with a missing file changed places
  const nodes = doc.slice(start, end).content;
  if (to > end) tr.insert(to, nodes).delete(start, end);
  else tr.delete(start, end).insert(to, nodes);
  if (selection instanceof TextSelection && selection.from > start && selection.to < end) {
    const by = (to > end ? to - nodes.size : to) - start;
    tr.setSelection(TextSelection.create(tr.doc, selection.anchor + by, selection.head + by));
  }
  return command(state, tr, contents);
}

/** Start a chapter that begins with a scene, or an empty one at the end of the novel. Its title is selected, ready to be typed over. */
export function newChapter(state: EditorState, before?: string): Transaction | null {
  const scene = before === undefined ? null : find(state.doc, before);
  if (before !== undefined && !isScene(scene?.node)) return null;
  const pos = scene ? scene.pos : state.doc.content.size;
  const chapter = toChapter(state.schema, makeId('c'), 'New chapter');
  const tr = state.tr.insert(pos, chapter);
  tr.setSelection(TextSelection.create(tr.doc, pos + 1, pos + 1 + chapter.content.size));
  return command(state, tr);
}

export function renameChapter(state: EditorState, id: string, title: string): Transaction | null {
  const item = find(state.doc, id);
  if (!item || !isChapter(item.node)) return null;
  return command(state, state.tr.insertText(oneLine(title).trim(), item.pos + 1, item.end - 1));
}
