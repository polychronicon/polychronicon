// The editor's document model, shared by the editor UI and the Markdown converter.
// Kept free of React and DOM so it can be tested in Node.

import { type AnyExtension, getSchema, Mark, mergeAttributes } from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import { BulletList, OrderedList } from '@tiptap/extension-list';
import StarterKit from '@tiptap/starter-kit';

export const HIGHLIGHT_COLORS = [
  { id: 'yellow', label: 'Yellow' },
  { id: 'green', label: 'Green' },
  { id: 'blue', label: 'Blue' },
  { id: 'pink', label: 'Pink' },
  { id: 'orange', label: 'Orange' },
  { id: 'purple', label: 'Purple' },
] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number]['id'];

/** Lists remember whether they are tight (no blank lines between items) so Markdown round-trips. */
const tightAttr = {
  tight: {
    default: true,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-tight') !== 'false',
    renderHTML: (attrs: { tight?: boolean }) => (attrs.tight === false ? { 'data-tight': 'false' } : {}),
  },
};

const TightBulletList = BulletList.extend({
  addAttributes() {
    return { ...this.parent?.(), ...tightAttr };
  },
});
const TightOrderedList = OrderedList.extend({
  addAttributes() {
    return { ...this.parent?.(), ...tightAttr };
  },
});

/** Highlights are stored by colour name; the stylesheet decides what each colour looks like. */
const NamedHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: 'yellow',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-color') || 'yellow',
        renderHTML: (attrs: { color?: string }) => ({ 'data-color': attrs.color || 'yellow' }),
      },
    };
  },
}).configure({ multicolor: true });

/**
 * A phrase linked to an entry in the project. Stored in Markdown as [phrase](entry:ID).
 * It can't overlap an ordinary web link.
 */
export const EntryLink = Mark.create({
  name: 'entryLink',
  inclusive: false,
  excludes: 'entryLink link',
  priority: 1001,
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-entry'),
        renderHTML: (attrs: { id?: string | null }) => (attrs.id ? { 'data-entry': attrs.id } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'a[data-entry]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { class: 'entry-link' }), 0];
  },
});

function extensions(options: { document?: false }): AnyExtension[] {
  return [
    StarterKit.configure({
      ...options,
      bulletList: false,
      orderedList: false,
      trailingNode: false,
      link: { openOnClick: false, autolink: false, linkOnPaste: true },
    }),
    TightBulletList,
    TightOrderedList,
    NamedHighlight,
    EntryLink,
  ];
}

/** Extensions that define the document. The editor adds behaviour-only extensions on top. */
export const documentExtensions = () => extensions({});

/** The same text formats without a document around them. The novel page brings its own (novelDoc.ts). */
export const textExtensions = () => extensions({ document: false });

let cached: ReturnType<typeof getSchema> | null = null;
export function editorSchema() {
  if (!cached) cached = getSchema(documentExtensions());
  return cached;
}
