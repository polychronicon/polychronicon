import { type Editor, EditorContent, useEditor } from '@tiptap/react';
import { type EditorState, Selection, type Transaction } from '@tiptap/pm/state';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { wordsInDoc } from '../../core/markdown';
import type { Place, Project } from '../../core/model';
import { buildPage, cursorAt, find, isPageStep, newChapter, newScene, placeOf, renewScenes, splitScene, takeOut } from '../../core/novelDoc';
import { type DateConflict, type Memory, syncPage } from '../../core/novelSync';
import type { MenuItem } from '../ContextMenu';
import type { Settings } from '../settings';
import type { CommitOptions } from '../useProject';
import { pageEditorExtensions } from './extensions';
import { type LinkApi, LinkContext, useHandOver, useLinks, useReplaced, wordsOnly } from './links';
import { pageBehaviour, redrawBorders } from './novelPlugins';
import { isOpenClick, openWebLink, useTextTools } from './useTextTools';

/**
 * What the novel panel, the keyboard and the windows can do with the page. Every change to the list of the open novel goes
 * through `run`: the page does not take over a change that is made to `project.novels` from outside.
 */
export interface NovelPage {
  /** apply one of the commands in core/novelDoc.ts; `show`: it sets the cursor, so go there to write on */
  run: (command: (state: EditorState) => Transaction | null, show?: boolean) => boolean;
  /** put the cursor at the start of a scene or chapter and bring it into view */
  goTo: (id: string) => void;
  undo: () => void;
  redo: () => void;
  focus: () => void;
}

interface Props {
  project: Project;
  novelId: string;
  /** the place to open at */
  openAt?: Place;
  settings: Settings;
  focusMode: boolean;
  scrollEl: () => HTMLElement | null;
  page: React.MutableRefObject<NovelPage | null>;
  onUpdate: (fn: (p: Project) => Project, opts?: CommitOptions) => void;
  onEditor: (editor: Editor | null) => void;
  /** the scene or chapter that holds the cursor, and the scene to show in the details panel (null = none); also when the writer goes on in the same one */
  onCurrent: (item: string | null, scene: string | null) => void;
  /** the place to come back to; told when the writer goes to another scene or chapter, and with every hand-over, so before each save and each way out */
  onPlace: (place: Place | null) => void;
  /** how many words are selected */
  onSelected: (words: number) => void;
  onTakeOut: (id: string) => void;
  /** open the window that adds scenes to this chapter */
  onAddScenes: (chapter: string) => void;
  /** second halves that need another date */
  onConflicts: (conflicts: DateConflict[]) => void;
  onRefused: () => void;
}

const EMIT_DELAY = 300;

/** The novel page: all scenes of a novel in one editor. Edits reach the project through the page sync (core/novelSync.ts). */
export function NovelEditor(props: Props) {
  const { project, novelId, settings, focusMode, scrollEl, page } = props;
  const live = useRef(props);
  live.current = props;
  const links = useLinks();
  const linksRef = useRef(links);
  linksRef.current = links;
  const timer = useRef<number | null>(null);
  /** the page as the project knows it */
  const synced = useRef<EditorState['doc'] | null>(null);
  const memory = useRef<Memory>(new Map());
  /** every scene that was on the page since it was opened: undo can bring it back, so its text is changed only here */
  const seen = useRef(new Set<string>());
  const [current, setCurrent] = useState<{ item: string | null; scene: string | null }>({ item: null, scene: null });
  const currentRef = useRef(current);

  const editor = useEditor(
    {
      extensions: [
        ...pageEditorExtensions(() => (id) => !linksRef.current || !!linksRef.current.project.entries[id]),
        ...pageBehaviour({
          titleOf: (id) => live.current.project.entries[id]?.title ?? '',
          onRefused: () => live.current.onRefused(),
          onNewScene: () => void page.current?.run(newScene, true),
        }),
      ],
      content: useMemo(() => buildPage(project, novelId).toJSON(), []), // eslint-disable-line react-hooks/exhaustive-deps -- as it is when the novel opens
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      editorProps: {
        attributes: { class: 'prose novel-prose', spellcheck: 'true', 'data-testid': 'novel-page' },
        handleClickOn: openWebLink,
      },
    },
    [],
  );
  if (editor && !synced.current) synced.current = editor.state.doc;
  const noteScenes = useCallback(() => editor?.state.doc.forEach((n) => void (n.type.name === 'scene' && seen.current.add(n.attrs.id))), [editor]);

  /** pass what changed on the page to the project; `opts`: how it joins the project's undo steps */
  const sync = useCallback(
    (opts: CommitOptions = {}) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = null;
      const before = synced.current; // after an error it is still the older page, so the next time passes this on too
      if (!editor || !before || editor.state.doc === before) return;
      const after = editor.state.doc;
      let conflicts: DateConflict[] = [];
      live.current.onUpdate((p) => {
        const r = syncPage(p, live.current.novelId, before, after, memory.current);
        synced.current = after;
        memory.current = r.memory;
        conflicts = r.conflicts;
        return r.project;
      }, opts);
      if (conflicts.length) live.current.onConflicts(conflicts);
    },
    [editor],
  );
  const syncTyped = useCallback(() => sync({ coalesce: `body:${currentRef.current.scene}` }), [sync]);
  const pass = useHandOver(() => {
    if (!editor || editor.isDestroyed) return;
    syncTyped();
    const place = placeOf(editor.state);
    if (place) live.current.onPlace(place);
  }, `The page of “${project.novels.find((n) => n.id === novelId)?.name ?? ''}”`);
  const passTyped = useCallback(() => pass(syncTyped), [pass, syncTyped]);

  /** where the cursor is, for the panels; `writing`: the writer is at work there, so tell it again if the details panel shows something else */
  const follow = useCallback((writing = false) => {
    if (!editor) return;
    const { doc, selection } = editor.state;
    const at = selection.$head.depth ? selection.$head.node(1) : null;
    if (!at && doc.childCount) return; // everything is selected
    const was = currentRef.current;
    const item: string | null = at?.attrs.id ?? null;
    // in a chapter title, the details panel keeps showing the scene that was there
    const scene = at?.type.name === 'scene' ? item : was.scene && find(doc, was.scene) ? was.scene : null;
    if (item !== was.item || scene !== was.scene) {
      currentRef.current = { item, scene };
      setCurrent(currentRef.current);
      live.current.onPlace(placeOf(editor.state));
    } else if (!writing) return;
    live.current.onCurrent(item, scene);
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    // two quick undos, or a command after typing, would otherwise put text in the wrong file
    const before = ({ transaction }: { transaction: Transaction }) => {
      if (isPageStep(transaction)) syncTyped();
    };
    const after = ({ transaction }: { transaction: Transaction }) => {
      if (isPageStep(transaction)) {
        noteScenes();
        sync();
      } else if (editor.state.doc !== synced.current) {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(passTyped, EMIT_DELAY);
      }
      follow(editor.isFocused && (transaction.docChanged || transaction.selectionSet));
    };
    const count = () => {
      const { from, to } = editor.state.selection;
      live.current.onSelected(from === to ? 0 : wordsInDoc(editor.state.doc, from, to));
    };
    editor.on('beforeTransaction', before);
    editor.on('transaction', after);
    editor.on('selectionUpdate', count);
    editor.on('blur', passTyped);
    return () => {
      editor.off('beforeTransaction', before);
      editor.off('transaction', after);
      editor.off('selectionUpdate', count);
      editor.off('blur', passTyped);
      if (!editor.isDestroyed) pass(syncTyped, () => wordsOnly(editor)); // the page goes away
    };
  }, [editor, noteScenes, sync, syncTyped, pass, passTyped, follow]);

  useReplaced((p, ids) => {
    const tr = editor && !editor.isDestroyed && renewScenes(editor.state, p, ids);
    if (tr) editor.view.dispatch(tr);
  });

  // What the rest of the view can do with the page.
  useEffect(() => {
    if (!editor) return;
    /** bring the cursor into view; the editor only does that itself while it has the focus */
    const reveal = () => {
      const box = scrollEl()?.getBoundingClientRect();
      if (!box) return;
      const caret = editor.view.coordsAtPos(editor.state.selection.head);
      if (caret.top < box.top + 40 || caret.bottom > box.bottom - 40) scrollEl()!.scrollTop += caret.top - box.top - box.height * 0.3;
    };
    const goTo = (id: string, cursor = cursorAt(editor.state.doc, { item: id, at: 0 })) => {
      const at = find(editor.state.doc, id);
      if (!at || !cursor) return;
      editor.view.dispatch(editor.state.tr.setSelection(cursor));
      const el = editor.view.nodeDOM(at.pos) as HTMLElement | null;
      const box = scrollEl();
      if (el && box) box.scrollTop = at.index ? box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 24 : 0;
    };
    page.current = {
      run: (command, show) => {
        const tr = command(editor.state);
        if (!tr) return false;
        editor.view.dispatch(tr);
        if (show) {
          editor.view.focus();
          reveal();
        }
        return true;
      },
      goTo,
      undo: () => void (editor.commands.undo(), reveal()),
      redo: () => void (editor.commands.redo(), reveal()),
      focus: () => editor.view.focus(),
    };
    noteScenes();
    const { openAt } = live.current;
    const first = editor.state.doc.children.find((n) => n.type.name === 'scene') ?? editor.state.doc.firstChild;
    const back = openAt && cursorAt(editor.state.doc, openAt);
    const at = back ? openAt.item : first?.attrs.id;
    if (at) goTo(at, back ?? undefined);
    if (at && at === first?.attrs.id) scrollEl()!.scrollTop = 0; // with the chapter title above it
    if (back) reveal();
    editor.view.focus();
    live.current.onEditor(editor);
    if (!editor.state.doc.childCount) {
      live.current.onCurrent(null, null);
      live.current.onPlace(null);
    }
    return () => {
      page.current = null;
      live.current.onEditor(null);
    };
  }, [editor, noteScenes, page, scrollEl]);

  // The borders show the titles of the entries.
  const titles = (project.novels.find((n) => n.id === novelId)?.contents ?? []).map((x) => ('scene' in x ? project.entries[x.scene]?.title : '')).join('\n');
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(redrawBorders(editor.state));
  }, [editor, titles]);

  /** the page's part of the right-click menu: about the place of the cursor */
  const moreItems = (): MenuItem[] => {
    const { item, scene } = currentRef.current;
    const inScene = !!item && item === scene;
    const inChapter = !!item && !inScene;
    return [
      { separator: true },
      { label: 'New scene', hint: 'Ctrl+Shift+Enter', onSelect: () => page.current?.run(newScene, true), testId: 'cm-new-scene' },
      ...(inScene
        ? [
            { label: 'Split scene here', disabled: !splitScene(editor!.state), onSelect: () => page.current?.run(splitScene, true), testId: 'cm-split-scene' },
            { label: 'Start chapter here', onSelect: () => page.current?.run((s) => newChapter(s, item), true), testId: 'cm-start-chapter' },
            { label: 'Take out of novel', onSelect: () => page.current?.run((s) => takeOut(s, item)) && live.current.onTakeOut(item), testId: 'cm-take-out' },
          ]
        : []),
      ...(inChapter
        ? [
            { label: 'Add scenes here', onSelect: () => live.current.onAddScenes(item), testId: 'cm-add-scenes' },
            { label: 'Remove chapter', onSelect: () => page.current?.run((s) => takeOut(s, item)), testId: 'cm-remove-chapter' },
          ]
        : []),
    ];
  };
  const tools = useTextTools(editor, { entryId: current.scene ?? '', typewriter: focusMode && settings.typewriter, scrollEl, moreItems });
  /** a link at `pos` is followed: the scene it stands in is the one to come back to */
  const leaveFrom = (pos: number | null) => {
    if (editor && pos !== null) editor.view.dispatch(editor.state.tr.setSelection(Selection.near(editor.state.doc.resolve(Math.min(pos, editor.state.doc.content.size)))));
  };
  const onClickCapture = (e: React.MouseEvent) => {
    const a = isOpenClick(e) && (e.target as HTMLElement).closest?.('a.entry-link');
    if (a && editor) leaveFrom(editor.view.posAtDOM(a, 0));
    tools.handlers.onClickCapture(e);
  };
  const cardLinks: LinkApi | null = links && {
    ...links,
    textLocked: (id) => seen.current.has(id),
    openEntry: (id, opts) => (leaveFrom(tools.cardPos), links.openEntry(id, opts)),
    findOnTimeline: (id) => (leaveFrom(tools.cardPos), links.findOnTimeline(id)),
  };

  return (
    <div className="doc-column" {...tools.handlers} onClickCapture={onClickCapture}>
      <EditorContent editor={editor} onClick={() => follow(true)} />
      <LinkContext.Provider value={cardLinks}>{tools.overlays}</LinkContext.Provider>
    </div>
  );
}
