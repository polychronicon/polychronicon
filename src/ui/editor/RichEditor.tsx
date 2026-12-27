import { type Editor, EditorContent, useEditor } from '@tiptap/react';
import { useCallback, useEffect, useRef } from 'react';
import { docToMarkdown, markdownToDoc, wordsInDoc } from '../../core/markdown';
import type { Entry } from '../../core/model';
import type { Settings } from '../settings';
import { editorExtensions } from './extensions';
import { useHandOver, useLinks, wordsOnly } from './links';
import { TitleField } from '../TitleField';
import { openWebLink, useTextTools } from './useTextTools';

export interface Counts {
  words: number;
  selection: number;
}

interface Props {
  entry: Entry;
  settings: Settings;
  focusMode: boolean;
  scrollEl: () => HTMLElement | null;
  onChangeBody: (id: string, md: string) => void;
  onRename: (id: string, title: string) => void;
  /** the writer is at work here: the focus, a click, a key or the cursor. Not a change that comes from elsewhere. */
  onWriting: (editor: Editor) => void;
  onCounts: (c: Counts) => void;
}

const EMIT_DELAY = 300;

/** One entry's text. Edits are written back as Markdown shortly after typing pauses. */
export function RichEditor({ entry, settings, focusMode, scrollEl, onChangeBody, onRename, onWriting, onCounts }: Props) {
  const lastMd = useRef(entry.body);
  const timer = useRef<number | null>(null);
  const live = useRef({ entry, onChangeBody, onCounts, onWriting });
  live.current = { entry, onChangeBody, onCounts, onWriting };
  const links = useLinks();
  const linksRef = useRef(links);
  linksRef.current = links;

  const emit = useCallback((ed: Editor) => {
    const md = docToMarkdown(ed.state.doc); // after an error the text is still due
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (md !== lastMd.current) {
      lastMd.current = md;
      live.current.onChangeBody(live.current.entry.id, md);
    }
  }, []);

  const report = useCallback((ed: Editor) => {
    const { from, to } = ed.state.selection;
    live.current.onCounts({
      words: wordsInDoc(ed.state.doc),
      selection: from === to ? 0 : wordsInDoc(ed.state.doc, from, to),
    });
  }, []);

  const editor = useEditor(
    {
      extensions: editorExtensions({ exists: () => (id) => !linksRef.current || !!linksRef.current.project.entries[id] }),
      content: markdownToDoc(entry.body).toJSON(),
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      editorProps: {
        attributes: { class: 'prose', spellcheck: 'true', 'data-testid': 'editor' },
        handleClickOn: openWebLink,
      },
      onUpdate: ({ editor: ed }) => {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => passOn(ed), EMIT_DELAY);
        if (ed.isFocused) live.current.onWriting(ed);
        report(ed);
      },
      onSelectionUpdate: ({ editor: ed }) => {
        if (ed.isFocused) live.current.onWriting(ed);
        report(ed);
      },
      onFocus: ({ editor: ed }) => {
        live.current.onWriting(ed);
        report(ed);
      },
      onBlur: ({ editor: ed }) => passOn(ed),
      onCreate: ({ editor: ed }) => report(ed),
    },
    [entry.id],
  );

  const pass = useHandOver(() => {
    if (timer.current && editor && !editor.isDestroyed) emit(editor);
  }, `“${entry.title || 'Untitled'}”`);
  /** only text that was typed counts as not saved when it can't be passed on */
  const passOn = useCallback((ed: Editor, words?: () => string) => (timer.current ? pass(() => emit(ed), words) : emit(ed)), [emit, pass]);
  // Write out pending edits when this editor goes away.
  useEffect(
    () => () => {
      if (editor && !editor.isDestroyed) passOn(editor, () => wordsOnly(editor));
    },
    [editor, passOn],
  );

  // Changes from elsewhere (undo in the toolbar, the same entry open in another pane).
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (entry.body === lastMd.current) return;
    if (timer.current) return; // our own unsaved typing wins; it is written out in a moment
    lastMd.current = entry.body;
    const { from, to } = editor.state.selection;
    // in one go, so that a redo finds the cursor again
    editor.chain().setContent(markdownToDoc(entry.body).toJSON(), { emitUpdate: false }).setTextSelection({ from, to }).run();
    report(editor);
  }, [entry.body, editor, report]);

  const writing = () => editor && onWriting(editor);
  const tools = useTextTools(editor, { entryId: entry.id, typewriter: focusMode && settings.typewriter, scrollEl });

  return (
    <div className="doc-column" {...tools.handlers}>
      <TitleField
        className="doc-title"
        value={entry.title}
        placeholder="Untitled"
        onRename={(title) => (writing(), onRename(entry.id, title))}
        onFocus={writing}
        onClick={writing}
        onKeyDown={(e) => {
          // in a title of several lines, the arrow first goes down to the end of the title
          const { selectionEnd, value, clientHeight } = e.currentTarget;
          const last = selectionEnd === value.length || clientHeight < 2 * parseFloat(getComputedStyle(e.currentTarget).lineHeight);
          if (e.key === 'Enter' || (e.key === 'ArrowDown' && last)) {
            e.preventDefault();
            editor?.commands.focus('start');
          }
        }}
        data-testid="doc-title"
      />
      <EditorContent editor={editor} onClick={writing} />
      {tools.overlays}
    </div>
  );
}
