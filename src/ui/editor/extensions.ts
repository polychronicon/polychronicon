import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Placeholder } from '@tiptap/extensions';
import { documentExtensions } from '../../core/editorSchema';
import { keepCursor, pageExtensions } from '../../core/novelDoc';

/** Marks the top-level block that holds the cursor, so focus mode can dim everything else. */
export const CurrentBlock = Extension.create({
  name: 'currentBlock',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('currentBlock'),
        props: {
          decorations(state) {
            const { doc, selection } = state;
            if (!doc.childCount) return DecorationSet.empty;
            const $pos = doc.resolve(Math.min(selection.head, doc.content.size));
            const index = $pos.index(0);
            let pos = 0;
            for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
            const node = doc.maybeChild(index);
            if (!node) return DecorationSet.empty;
            return DecorationSet.create(doc, [Decoration.node(pos, pos + node.nodeSize, { class: 'is-current' })]);
          },
        },
      }),
    ];
  },
});

/** The same on the novel page, where the outermost level holds whole scenes: marks the block inside the scene, or the chapter title. */
const CurrentPageBlock = Extension.create({
  name: 'currentPageBlock',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('currentPageBlock'),
        props: {
          decorations({ doc, selection: { $head, $from } }) {
            if (!$head.depth) return DecorationSet.empty;
            // a selected scene break lies directly in the scene
            const pos = $head.depth > 1 ? $head.before(2) : $head.parent.type.name === 'scene' ? $from.pos : $head.before(1);
            const node = doc.nodeAt(pos);
            if (!node) return DecorationSet.empty;
            return DecorationSet.create(doc, [Decoration.node(pos, pos + node.nodeSize, { class: 'is-current' })]);
          },
        },
      }),
    ];
  },
});

/** What the novel page shows in a scene without text, and in an empty chapter title. */
const EmptyPlaces = Extension.create({
  name: 'emptyPlaces',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('emptyPlaces'),
        props: {
          decorations({ doc }) {
            const decos: Decoration[] = [];
            const mark = (pos: number, text: string) => decos.push(Decoration.node(pos, pos + 2, { class: 'is-empty', 'data-placeholder': text }));
            doc.forEach((node, pos) => {
              const first = node.firstChild;
              if (node.type.name === 'chapter') {
                if (!first) mark(pos, 'Chapter title');
              } else if (node.childCount === 1 && first!.type.name === 'paragraph' && !first!.childCount) mark(pos + 1, 'Start writing…');
            });
            return DecorationSet.create(doc, decos);
          },
        },
      }),
    ];
  },
});

/** Shows links to entries that no longer exist. `exists` is read on every redraw. */
export function brokenLinks(exists: () => (id: string) => boolean) {
  return Extension.create({
    name: 'brokenLinks',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey('brokenLinks'),
          props: {
            decorations(state) {
              const has = exists();
              const decos: Decoration[] = [];
              state.doc.descendants((node, pos) => {
                if (!node.isText) return;
                const mk = node.marks.find((m) => m.type.name === 'entryLink');
                if (mk && !has(mk.attrs.id)) decos.push(Decoration.inline(pos, pos + node.nodeSize, { class: 'broken' }));
              });
              return decos.length ? DecorationSet.create(state.doc, decos) : DecorationSet.empty;
            },
          },
        }),
      ];
    },
  });
}

const KeepCursor = Extension.create({
  name: 'keepCursor',
  priority: 50, // after the history
  addProseMirrorPlugins: () => [keepCursor()],
});

export function editorExtensions(opts: { exists?: () => (id: string) => boolean } = {}) {
  return [
    ...documentExtensions(),
    Placeholder.configure({ placeholder: 'Start writing…' }),
    CurrentBlock,
    KeepCursor,
    ...(opts.exists ? [brokenLinks(opts.exists)] : []),
  ];
}

/** The same for the novel page, which has its own structure. */
export const pageEditorExtensions = (exists: () => (id: string) => boolean) => [...pageExtensions(), CurrentPageBlock, EmptyPlaces, KeepCursor, brokenLinks(exists)];
