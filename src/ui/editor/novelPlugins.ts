// Connects the novel page's keys, paste, cut, drag and input methods to the rules in core/novelDoc.ts, and draws the
// borders between scenes. Inside one scene the editor works as in the writing view; these handlers take over where a
// selection reaches over a border, and in chapter titles.

import { type AnyExtension, type Command, commands as core, Extension, isNodeActive, type RawCommands } from '@tiptap/core';
import type { Node as PMNode, NodeType, Slice } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { crossesBorder, dropText, isPageStep, pageRules, pressEnter, replaceSelected, unwrapScenes } from '../../core/novelDoc';
import { isMac } from '../platform';

interface Options {
  titleOf: (id: string) => string;
  /** an edit was not possible */
  onRefused: () => void;
  onNewScene: () => void;
}

const inChapter = ({ selection: { $from } }: EditorState) => $from.depth > 0 && $from.node(1).type.name === 'chapter';

// ---- typing, pasting, dropping ------------------------------------------------

function pageInput({ onRefused, onNewScene }: Options): Plugin {
  const apply = (view: EditorView, tr: Transaction | null) => {
    if (tr) view.dispatch(tr.scrollIntoView());
    else onRefused();
    return true;
  };
  return new Plugin({
    props: {
      handleKeyDown(view, e) {
        const crosses = crossesBorder(view.state.selection);
        if (e.key === 'Enter') {
          if ((isMac ? e.metaKey : e.ctrlKey) && e.shiftKey) return onNewScene(), true;
          if (!crosses && !inChapter(view.state)) return false;
          const tr = pressEnter(view.state);
          // a title with nothing below it: there is no place to go to
          return !tr && !crosses ? true : apply(view, tr);
        }
        if (crosses && (e.key === 'Backspace' || e.key === 'Delete')) return apply(view, replaceSelected(view.state, ''));
        return false;
      },
      handleTextInput(view, from, to, text) {
        if (crossesBorder(view.state.selection)) return apply(view, replaceSelected(view.state, text));
        // typed as it is: in a title, "- " or "# " starts no list or heading
        return inChapter(view.state) && apply(view, view.state.tr.insertText(text, from, to));
      },
      handlePaste(view, _e, slice) {
        if (!crossesBorder(view.state.selection) && !inChapter(view.state)) return false;
        return slice.size ? apply(view, replaceSelected(view.state, slice)) : true;
      },
      transformPasted: (slice) => unwrapScenes(slice),
      handleDrop(view, e, slice, moved) {
        const at = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos;
        if (at === undefined) return false;
        const { selection, doc } = view.state;
        const $at = doc.resolve(at);
        const inScene = $at.depth > 0 && $at.node(1).type.name === 'scene';
        if (inScene && !(moved && crossesBorder(selection))) return false;
        if (!hasText(slice)) return true;
        const tr = dropText(view.state, slice, at, moved);
        view.focus();
        // dropped on itself: nothing to do
        return !tr && moved && at >= selection.from && at <= selection.to ? true : apply(view, tr);
      },
      handleDOMEvents: {
        // an input method writes into the page by itself, so what it replaces goes first
        compositionstart(view) {
          if (crossesBorder(view.state.selection)) apply(view, replaceSelected(view.state, ''));
          return false;
        },
        cut(view, e) {
          if (!crossesBorder(view.state.selection) || !e.clipboardData) return false;
          const { dom, text } = view.serializeForClipboard(view.state.selection.content());
          e.preventDefault();
          e.clipboardData.clearData();
          e.clipboardData.setData('text/html', dom.innerHTML);
          e.clipboardData.setData('text/plain', text);
          return apply(view, replaceSelected(view.state, ''));
        },
      },
    },
  });
}

const hasText = ({ content }: Slice) => !!content.textBetween(0, content.size, ' ', ' ').trim();

// ---- lists and quotes ---------------------------------------------------------

/**
 * A list or a quote goes around the selected lines, which can't be done around two scenes at once. So a selection that
 * reaches over a border gets one in each scene. As in one scene, a second press takes them away again.
 */
function sceneByScene(name: 'toggleList' | 'toggleWrap'): (type: string | NodeType, ...rest: unknown[]) => Command {
  return (type, ...rest) =>
    (props) => {
      const command = (core[name] as (...args: unknown[]) => Command)(type, ...rest);
      const { tr, dispatch, chain } = props;
      const { from, to } = tr.selection;
      if (!crossesBorder(tr.selection)) return command(props);
      const parts: { from: number; to: number; on: boolean }[] = [];
      tr.doc.forEach((n, pos) => {
        if (n.type.name !== 'scene' || pos >= to || pos + n.nodeSize <= from) return;
        const selection = TextSelection.between(tr.doc.resolve(Math.max(from, pos + 1)), tr.doc.resolve(Math.min(to, pos + n.nodeSize - 1)));
        parts.push({ from: selection.from, to: selection.to, on: isNodeActive({ doc: tr.doc, selection, schema: tr.doc.type.schema } as EditorState, type) });
      });
      if (!parts.length) return false;
      if (!dispatch) return true;
      const steps = tr.steps.length;
      const all = parts.every((p) => p.on);
      for (const p of parts.reverse()) {
        if (p.on && !all) continue;
        tr.setSelection(TextSelection.create(tr.doc, p.from, p.to));
        chain().command(command).run();
      }
      const now = tr.mapping.slice(steps);
      tr.setSelection(TextSelection.between(tr.doc.resolve(now.map(from)), tr.doc.resolve(now.map(to))));
      return true;
    };
}

const PageLists = Extension.create({
  name: 'pageLists',
  addCommands: () => ({ toggleList: sceneByScene('toggleList'), toggleWrap: sceneByScene('toggleWrap') }) as Partial<RawCommands>,
});

// ---- borders --------------------------------------------------------------------

const BORDERS = new PluginKey<DecorationSet>('sceneBorders');

function border(title: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'scene-border';
  el.contentEditable = 'false';
  el.dataset.testid = 'scene-border';
  el.append(document.createElement('span'));
  el.firstElementChild!.textContent = title;
  return el;
}

function drawBorders(doc: PMNode, titleOf: Options['titleOf']): DecorationSet {
  const borders: Decoration[] = [];
  doc.forEach((n, pos) => {
    if (n.type.name !== 'scene') return;
    const title = titleOf(n.attrs.id) || 'Untitled';
    borders.push(Decoration.widget(pos + 1, () => border(title), { side: -1, key: `${n.attrs.id} ${title}`, ignoreSelection: true }));
  });
  return DecorationSet.create(doc, borders);
}

/** draw the borders again, after a scene got another title */
export const redrawBorders = (state: EditorState) => state.tr.setMeta(BORDERS, true);

const sceneBorders = ({ titleOf }: Options) =>
  new Plugin<DecorationSet>({
    key: BORDERS,
    state: {
      init: (_, state) => drawBorders(state.doc, titleOf),
      // only a command, an undo or a redo changes which scenes there are
      apply: (tr, set) => (tr.getMeta(BORDERS) || isPageStep(tr) ? drawBorders(tr.doc, titleOf) : set.map(tr.mapping, tr.doc)),
    },
    props: { decorations: (state) => BORDERS.getState(state) },
  });

/** What makes an editor with the page's structure (pageExtensions) behave as the novel page. */
export const pageBehaviour = (options: Options): AnyExtension[] => [
  Extension.create({
    name: 'pageInput',
    priority: 2000, // before the editor's own keys
    addProseMirrorPlugins: () => [pageInput(options), pageRules(options.onRefused), sceneBorders(options)],
  }),
  PageLists,
];
