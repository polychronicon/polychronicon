import { kbd } from '../platform';
import { type Editor, useEditorState } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HIGHLIGHT_COLORS } from '../../core/editorSchema';

/** Formatting controls for whichever editor was used last. */
export function FormatBar({ editor }: { editor: Editor | null }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      if (!ed || ed.isDestroyed) return null;
      return {
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        underline: ed.isActive('underline'),
        strike: ed.isActive('strike'),
        h1: ed.isActive('heading', { level: 1 }),
        h2: ed.isActive('heading', { level: 2 }),
        h3: ed.isActive('heading', { level: 3 }),
        bullet: ed.isActive('bulletList'),
        ordered: ed.isActive('orderedList'),
        quote: ed.isActive('blockquote'),
        highlight: (HIGHLIGHT_COLORS.find((c) => ed.isActive('highlight', { color: c.id }))?.id ?? null) as string | null,
        link: ed.isActive('link'),
        canUndo: ed.can().undo(),
        canRedo: ed.can().redo(),
      };
    },
  });
  const [palette, setPalette] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const off = !editor || !state;
  const run = (fn: (e: Editor) => void) => () => {
    if (editor && !editor.isDestroyed) fn(editor);
  };
  const btn = (label: string, title: string, active: boolean | undefined, onClick: () => void, cls = '') => (
    <button className={`fmt ${active ? 'on' : ''} ${cls}`} title={title} disabled={off} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {label}
    </button>
  );
  return (
    <div className="format-bar" data-testid="format-bar">
      {btn('B', kbd('Bold (Ctrl+B)'), state?.bold, run((e) => e.chain().focus().toggleBold().run()), 'b')}
      {btn('I', kbd('Italic (Ctrl+I)'), state?.italic, run((e) => e.chain().focus().toggleItalic().run()), 'i')}
      {btn('U', kbd('Underline (Ctrl+U)'), state?.underline, run((e) => e.chain().focus().toggleUnderline().run()), 'u')}
      {btn('S', kbd('Strikethrough (Ctrl+Shift+S)'), state?.strike, run((e) => e.chain().focus().toggleStrike().run()), 's')}
      <span className="fmt-sep" />
      {btn('H1', 'Heading 1', state?.h1, run((e) => e.chain().focus().toggleHeading({ level: 1 }).run()))}
      {btn('H2', 'Heading 2', state?.h2, run((e) => e.chain().focus().toggleHeading({ level: 2 }).run()))}
      {btn('H3', 'Heading 3', state?.h3, run((e) => e.chain().focus().toggleHeading({ level: 3 }).run()))}
      <span className="fmt-sep" />
      {btn('•', 'Bulleted list', state?.bullet, run((e) => e.chain().focus().toggleBulletList().run()))}
      {btn('1.', 'Numbered list', state?.ordered, run((e) => e.chain().focus().toggleOrderedList().run()))}
      {btn('❝', 'Quote', state?.quote, run((e) => e.chain().focus().toggleBlockquote().run()))}
      {btn('—', 'Scene break', false, run((e) => e.chain().focus().setHorizontalRule().run()))}
      <span className="fmt-sep" />
      <div className="fmt-pop-wrap">
        <button
          className={`fmt hl-btn ${state?.highlight ? 'on' : ''}`}
          title={kbd("Highlight (Ctrl+Shift+H for yellow)")}
          disabled={off}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setPalette((p) => !p)}
          data-testid="highlight-btn"
        >
          <span className="hl-swatch" data-color={state?.highlight ?? 'yellow'} /> ▾
        </button>
        {palette && (
          <Popover onClose={() => setPalette(false)}>
            <div className="palette">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.id}
                  className={`swatch-btn ${state?.highlight === c.id ? 'on' : ''}`}
                  title={c.label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={run((e) => {
                    e.chain().focus().setHighlight({ color: c.id }).run();
                    setPalette(false);
                  })}
                  data-testid={`hl-${c.id}`}
                >
                  <span className="hl-swatch" data-color={c.id} />
                </button>
              ))}
              <button
                className="swatch-btn clear"
                title="Remove highlight"
                onMouseDown={(e) => e.preventDefault()}
                onClick={run((e) => {
                  e.chain().focus().unsetHighlight().run();
                  setPalette(false);
                })}
              >
                ⌀
              </button>
            </div>
          </Popover>
        )}
      </div>
      <div className="fmt-pop-wrap">
        {btn('🔗', 'Link', state?.link, () => setLinkOpen((o) => !o))}
        {linkOpen && editor && <LinkPopover editor={editor} onClose={() => setLinkOpen(false)} />}
      </div>
      <span className="fmt-sep" />
      {btn('↶', kbd('Undo (Ctrl+Z)'), false, run((e) => e.chain().focus().undo().run()))}
      {btn('↷', kbd('Redo (Ctrl+Shift+Z)'), false, run((e) => e.chain().focus().redo().run()))}
    </div>
  );
}

function Popover({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(0);
  // near the edge of the window it moves back inside
  useLayoutEffect(() => setLeft((x) => Math.min(0, x + window.innerWidth - 6 - ref.current!.getBoundingClientRect().right)), []);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return (
    <div className="fmt-pop" style={{ marginLeft: left }} ref={ref}>
      {children}
    </div>
  );
}

function LinkPopover({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [href, setHref] = useState<string>(editor.getAttributes('link').href ?? '');
  const apply = () => {
    const url = href.trim();
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: /^[a-z]+:/i.test(url) ? url : `https://${url}` }).run();
    onClose();
  };
  return (
    <Popover onClose={onClose}>
      <div className="link-pop">
        <input autoFocus placeholder="https://…" value={href} onChange={(e) => setHref(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} />
        <button className="primary" onClick={apply}>
          {href.trim() ? 'Set' : 'Remove'}
        </button>
      </div>
    </Popover>
  );
}
