import type { Editor } from '@tiptap/react';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { useEffect, useRef, useState } from 'react';
import { HIGHLIGHT_COLORS } from '../../core/editorSchema';
import { matchEntries } from '../../core/links';
import { ENTRY_TYPES, type EntryType } from '../../core/model';
import { api } from '../../platform/api';
import { ContextMenu, type MenuItem, type MenuState } from '../ContextMenu';
import { isMac, kbd } from '../platform';
import { type CardState, EntryCard, EntryPicker, typeLabel, useLinks } from './links';

/** Ctrl+click (⌘+click on a Mac) */
export const isOpenClick = (e: MouseEvent | React.MouseEvent) => (isMac ? e.metaKey : e.ctrlKey || e.metaKey);
const HOVER_DELAY = 350;
const LEAVE_DELAY = 250;

interface Picker {
  x: number;
  y: number;
  initial: string;
  from: number;
  to: number;
}
type Card = CardState & { pos: number };

/** Ctrl/⌘+click opens web links (for `handleClickOn`). */
export const openWebLink = (_view: EditorView, _pos: number, _node: PMNode, _nodePos: number, event: MouseEvent) => {
  const a = (event.target as HTMLElement).closest('a');
  if (!a || a.hasAttribute('data-entry')) return false; // linked phrases: see onClickCapture
  // Ctrl/Cmd+click opens web links (plain clicks just place the cursor).
  if (isOpenClick(event)) {
    window.open(a.getAttribute('href') ?? '', '_blank');
    return true;
  }
  return false;
};

interface Options {
  /** the entry being written; it is not offered as a link target */
  entryId: string;
  typewriter: boolean;
  scrollEl: () => HTMLElement | null;
  /** more items for the right-click menu; asked for when it opens */
  moreItems?: () => MenuItem[];
}

/**
 * What a page of text offers besides the text: the right-click menu with spelling, linked phrases with their picker and
 * cards, and typewriter scrolling. Put `handlers` on the element around the editor and `overlays` inside it.
 */
export function useTextTools(editor: Editor | null, { entryId, typewriter, scrollEl, moreItems }: Options) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const links = useLinks();
  const linksRef = useRef(links);
  linksRef.current = links;
  const [picker, setPicker] = useState<Picker | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const cardRef = useRef(card);
  cardRef.current = card;
  const hoverTimer = useRef<number | null>(null);
  const overCard = useRef(false);
  const clearHover = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  };

  // Redraw missing-link markers when entries are added or deleted.
  const entryCount = links ? Object.keys(links.project.entries).length : 0;
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('linksChanged', true));
  }, [editor, entryCount]);

  /** the card for a linked phrase on screen */
  function showCard(el: Element, id: string, pinned: boolean) {
    if (!editor || editor.isDestroyed) return;
    let pos = 0;
    try {
      pos = editor.view.posAtDOM(el, 0);
    } catch {
      return;
    }
    setCard({ id, rect: el.getBoundingClientRect(), pinned, pos });
  }
  // Linked phrases: Ctrl/⌘+click opens the entry beside, a plain click pins its card.
  const onMouseDownCapture = (e: React.MouseEvent) => {
    if (e.button !== 0 || !isOpenClick(e)) return;
    const a = (e.target as HTMLElement).closest?.('a.entry-link');
    if (!a) return;
    // keep the editor from treating Ctrl/⌘+click as "select this node"
    e.preventDefault();
    e.stopPropagation();
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const a = (e.target as HTMLElement).closest?.('a.entry-link');
    const id = a?.getAttribute('data-entry');
    if (!a || !id) return;
    clearHover();
    if (isOpenClick(e)) {
      e.preventDefault();
      e.stopPropagation();
      setCard(null);
      linksRef.current?.openEntry(id, { beside: true });
      return;
    }
    // a click that selected text (a drag) is not a click on the link
    if (editor && !editor.state.selection.empty) return;
    showCard(a, id, true);
  };
  const onMouseOver = (e: React.MouseEvent) => {
    if (cardRef.current?.pinned) return;
    const a = (e.target as HTMLElement).closest?.('a.entry-link');
    if (!a) return;
    const id = a.getAttribute('data-entry');
    if (!id) return;
    clearHover();
    hoverTimer.current = window.setTimeout(() => showCard(a, id, false), HOVER_DELAY);
  };
  const onMouseOut = (e: React.MouseEvent) => {
    if (cardRef.current?.pinned) return;
    const a = (e.target as HTMLElement).closest?.('a.entry-link');
    if (!a || a.contains(e.relatedTarget as Node)) return;
    clearHover();
    hoverTimer.current = window.setTimeout(() => {
      if (!overCard.current && !cardRef.current?.pinned) setCard(null);
    }, LEAVE_DELAY);
  };
  useEffect(() => () => clearHover(), []);

  /** the range of the linked phrase at a position */
  const linkRangeAt = (pos: number): { from: number; to: number } | null => {
    if (!editor) return null;
    const type = editor.schema.marks.entryLink;
    const $pos = editor.state.doc.resolve(Math.min(pos, editor.state.doc.content.size));
    const start = $pos.start();
    let found: { from: number; to: number } | null = null;
    let cur: { from: number; to: number; id: string } | null = null;
    $pos.parent.forEach((child, offset) => {
      const mk = child.marks.find((m) => m.type === type);
      const from = start + offset;
      const to = from + child.nodeSize;
      if (mk && cur && cur.id === mk.attrs.id && cur.to === from) cur.to = to;
      else cur = mk ? { from, to, id: mk.attrs.id } : null;
      if (cur && cur.from <= pos && pos <= cur.to) found = { from: cur.from, to: cur.to };
    });
    return found;
  };

  const linkRange = (from: number, to: number, id: string | null) => {
    if (!editor) return;
    const chain = editor.chain().focus().setTextSelection({ from, to });
    (id ? chain.setMark('entryLink', { id }) : chain.unsetMark('entryLink')).run();
  };

  /** the selection without spaces at either end */
  const trimmedSelection = () => {
    const { from, to } = editor!.state.selection;
    const doc = editor!.state.doc;
    let a = from;
    let b = to;
    while (a < b && /\s/.test(doc.textBetween(a, a + 1))) a++;
    while (b > a && /\s/.test(doc.textBetween(b - 1, b))) b--;
    return { from: a, to: b, text: doc.textBetween(a, b, ' ', ' ').replace(/\s+/g, ' ').trim() };
  };

  const createFrom = (from: number, to: number, title: string, type: EntryType) => {
    const l = linksRef.current;
    if (!l || !editor) return;
    const id = l.createEntry(title.slice(0, 120), type);
    if (!id) return;
    linkRange(from, to, id);
    // open its card so it can be written straight away
    window.setTimeout(() => {
      if (!editor || editor.isDestroyed) return;
      const a = editor.view.coordsAtPos(from);
      const b = editor.view.coordsAtPos(to);
      setCard({ id, rect: new DOMRect(a.left, a.top, Math.max(1, b.right - a.left), a.bottom - a.top), pinned: true, pos: from });
    }, 0);
  };

  const linkItems = (x: number, y: number): MenuItem[] => {
    const l = linksRef.current;
    if (!l || !editor) return [];
    if (editor.isActive('entryLink')) {
      const id = editor.getAttributes('entryLink').id as string;
      const range = linkRangeAt(editor.state.selection.from);
      const target = l.project.entries[id];
      return [
        ...(target
          ? [
              { label: `Open “${target.title || 'Untitled'}”`, onSelect: () => l.openEntry(id), testId: 'cm-open-link' },
              { label: 'Open beside', hint: kbd('Ctrl+click'), onSelect: () => l.openEntry(id, { beside: true }), testId: 'cm-open-link-beside' },
            ]
          : [{ header: 'Linked entry was deleted' } as MenuItem]),
        { label: 'Change link…', disabled: !range, onSelect: () => range && setPicker({ x, y, initial: '', from: range.from, to: range.to }), testId: 'cm-change-link' },
        { label: 'Remove link', disabled: !range, onSelect: () => range && linkRange(range.from, range.to, null), testId: 'cm-unlink' },
        { separator: true },
      ];
    }
    if (editor.state.selection.empty) return [];
    const sel = trimmedSelection();
    if (!sel.text || sel.from >= sel.to) return [];
    const suggestions = matchEntries(l.project, sel.text, { exclude: entryId, limit: 3 });
    return [
      ...suggestions.map(
        (m): MenuItem => ({
          label: `Link to “${l.project.entries[m.id].title}”`,
          hint: typeLabel(l.project.entries[m.id].type),
          onSelect: () => linkRange(sel.from, sel.to, m.id),
          testId: 'cm-link-suggested',
        }),
      ),
      { label: 'Link to entry…', onSelect: () => setPicker({ x, y, initial: sel.text, from: sel.from, to: sel.to }), testId: 'cm-link-entry' },
      { title: 'New entry from selection', row: ENTRY_TYPES.map((t) => ({ label: t.label, onSelect: () => createFrom(sel.from, sel.to, sel.text, t.id) })) },
      { separator: true },
    ];
  };

  // Typewriter scrolling: keep the line being written at the same height on screen.
  useEffect(() => {
    if (!editor || !typewriter) return;
    const center = () => {
      const el = scrollEl();
      if (!el || !editor.isFocused) return;
      const caret = editor.view.coordsAtPos(editor.state.selection.head);
      const box = el.getBoundingClientRect();
      const target = box.top + box.height * 0.45;
      el.scrollTop += caret.top - target;
    };
    editor.on('selectionUpdate', center);
    editor.on('update', center);
    center();
    return () => {
      editor.off('selectionUpdate', center);
      editor.off('update', center);
    };
  }, [editor, typewriter, scrollEl]);

  // Our own right-click menu (Electron has none), with spelling suggestions when available.
  const onContextMenu = (e: React.MouseEvent) => {
    if (!editor) return;
    // Electron shows no menu of its own, and only reports a misspelled word when the event is left alone
    if (!api.isElectron) e.preventDefault();
    // take in a selection change the editor hasn't read from the page yet (e.g. Shift+arrows just now)
    (editor.view as unknown as { domObserver?: { flush: () => void } }).domObserver?.flush();
    const x = e.clientX;
    const y = e.clientY;
    const hasSelection = !editor.state.selection.empty;
    // Right-clicking a linked phrase without a selection puts the cursor in it first.
    if (!hasSelection && (e.target as HTMLElement).closest?.('a.entry-link')) {
      const at = editor.view.posAtCoords({ left: x, top: y });
      if (at) editor.commands.setTextSelection(at.pos);
    }
    clearHover(); // a card about to open would cover the menu
    setCard(null);
    const base: MenuItem[] = [
      ...linkItems(x, y),
      { label: 'Cut', hint: 'Ctrl+X', disabled: !hasSelection, onSelect: () => void api.editCommand('cut') },
      { label: 'Copy', hint: 'Ctrl+C', disabled: !hasSelection, onSelect: () => void api.editCommand('copy') },
      { label: 'Paste', hint: 'Ctrl+V', onSelect: () => void api.editCommand('paste') },
      { label: 'Select all', hint: 'Ctrl+A', onSelect: () => editor.chain().focus().selectAll().run() },
      { separator: true },
      {
        title: 'Mark',
        row: HIGHLIGHT_COLORS.map((c) => ({
          label: c.label,
          on: editor.isActive('highlight', { color: c.id }),
          onSelect: () => editor.chain().focus().toggleHighlight({ color: c.id }).run(),
        })),
      },
      { label: 'Remove highlight', disabled: !editor.isActive('highlight'), onSelect: () => editor.chain().focus().unsetHighlight().run() },
      ...(moreItems?.() ?? []),
    ];
    setMenu({ x, y, items: base });
    const stop = api.onSpellParams((p) => {
      stop();
      if (!p.word) return;
      const spell: MenuItem[] = [
        ...(p.suggestions.length
          ? p.suggestions.slice(0, 6).map((sug) => ({ label: sug, onSelect: () => void api.replaceMisspelling(sug) }))
          : [{ header: 'No suggestions' } as MenuItem]),
        { label: `Add “${p.word}” to dictionary`, onSelect: () => void api.addToDictionary(p.word) },
        { separator: true },
      ];
      setMenu((m) => (m && m.x === x && m.y === y ? { ...m, items: [...spell, ...base] } : m));
    });
    window.setTimeout(stop, 600);
  };

  return {
    handlers: { onContextMenu, onMouseOver, onMouseOut, onMouseDownCapture, onClickCapture },
    /** where the phrase stands whose card is open */
    cardPos: card?.pos ?? null,
    overlays: (
      <>
        {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
        {picker && links && (
          <EntryPicker
            x={picker.x}
            y={picker.y}
            project={links.project}
            initial={picker.initial}
            exclude={entryId}
            onClose={() => setPicker(null)}
            onPick={(id) => {
              setPicker(null);
              linkRange(picker.from, picker.to, id);
            }}
            onCreate={(title, type) => {
              setPicker(null);
              createFrom(picker.from, picker.to, title, type);
            }}
          />
        )}
        {card && (
          <EntryCard
            card={card}
            onHover={(inside) => {
              overCard.current = inside;
              if (!inside && !cardRef.current?.pinned) {
                clearHover();
                hoverTimer.current = window.setTimeout(() => !overCard.current && !cardRef.current?.pinned && setCard(null), LEAVE_DELAY);
              }
            }}
            onPin={() => setCard((c) => (c ? { ...c, pinned: true } : c))}
            onClose={() => {
              overCard.current = false;
              setCard(null);
            }}
            onUnlink={() => {
              const r = linkRangeAt(card.pos + 1) ?? linkRangeAt(card.pos);
              if (r) linkRange(r.from, r.to, null);
              setCard(null);
            }}
          />
        )}
      </>
    ),
  };
}
