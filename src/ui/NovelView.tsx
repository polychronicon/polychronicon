// The novel view: the panel with the novel's chapters and scenes, the page with their text, and its footer.

import type { Editor } from '@tiptap/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { systemOf } from '../core/cal/system';
import { minutesToRead } from '../core/markdown';
import { type Entry, isTimeTag, makeId, type Novel, type NovelItem, type Place, type Project, type Tag, type WorkspaceState } from '../core/model';
import type { At } from '../core/novel';
import { moveItem, newChapter, newScene, takeOut } from '../core/novelDoc';
import { type DateConflict, whyNotFitting } from '../core/novelSync';
import { setTags } from '../core/ops';
import type { MenuItem, MenuState } from './ContextMenu';
import { DateEditor } from './DateEditor';
import { shownDate } from '../core/cal/dateLabel';
import { NovelEditor, type NovelPage } from './editor/NovelEditor';
import { kbd } from './platform';
import type { Settings } from './settings';
import { isSave, useModal } from './useModal';
import type { CommitOptions } from './useProject';

const DRAG_TYPE = 'application/x-polychronicon-novel-item';
const idOf = (x: NovelItem) => ('scene' in x ? x.scene : x.chapter);

/** the novels as a menu lists them */
export const novelsByName = (p: Project) => [...p.novels].sort((a, b) => a.name.localeCompare(b.name));
/** the novel to show: the last one, or else the first by name */
export const shownNovel = (p: Project): Novel | undefined => p.novels.find((n) => n.id === p.view.workspace.novel) ?? novelsByName(p)[0];

interface Props {
  project: Project;
  ws: WorkspaceState;
  settings: Settings;
  focusMode: boolean;
  sessionDelta: number;
  projectWords: number;
  wordsOf: (id: string) => number;
  page: React.MutableRefObject<NovelPage | null>;
  onUpdate: (fn: (p: Project) => Project, opts?: CommitOptions) => void;
  /** pass typed text on at once: before another novel opens */
  onHandOver: () => void;
  onEditor: (editor: Editor | null) => void;
  /** the writer is in this scene (null = in none) */
  onScene: (scene: string | null) => void;
  /** where the novel opens next time */
  onPlace: (novel: string, place: Place | null) => void;
  onMenu: (menu: MenuState) => void;
  /** open the window that adds scenes, for this place in the novel */
  onAddScenes: (at: At) => void;
  /** open the window that makes a file of this novel */
  onExport: (novel: string) => void;
  /** changes when something was put back from the version history: the page then starts anew, with what is in the project */
  restored: number;
  onAskName: (title: string, initial: string, onName: (name: string) => void) => void;
  onMessage: (text: string) => void;
  onRefused: () => void;
}

export function NovelView(props: Props) {
  const { project, ws, settings, focusMode, wordsOf, page, onUpdate } = props;
  const novel = shownNovel(project);
  const scroll = useRef<HTMLDivElement>(null);
  const scrollEl = useCallback(() => scroll.current, []);
  const [current, setCurrent] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const [conflicts, setConflicts] = useState<DateConflict[]>([]);
  const editorStyle = useMemo(() => ({ ['--editor-size' as string]: `${settings.editorSize}px` }), [settings.editorSize]);

  const change = (fn: (p: Project) => Project) => {
    props.onHandOver();
    onUpdate(fn);
  };
  const show = (id: string) => {
    props.onHandOver();
    onUpdate((p) => ({ ...p, view: { ...p.view, workspace: { ...p.view.workspace, novel: id } } }), { noUndo: true, quiet: true });
  };
  const create = () =>
    props.onAskName('New novel', 'New novel', (name) => {
      const id = makeId('n');
      change((p) => ({ ...p, novels: [...p.novels, { id, name, contents: [] }] }));
      show(id);
    });

  if (!novel)
    return (
      <div className="writing">
        <div className="pane-empty novel-none">
          <p>A novel shows the scenes you choose as one text, in the order you set. Each scene stays an entry of its own.</p>
          {project.damaged?.some((d) => d.path.startsWith('novels/')) && <p className="muted small" data-testid="novel-damaged">There is a novel whose file can’t be read. The list of mistakes (⚠ in the toolbar) names it.</p>}
          <button className="primary" onClick={create} data-testid="create-novel">Create a novel</button>
        </div>
      </div>
    );

  const items = novel.contents; // also the scenes with a missing file, which are not on the page
  const wordsIn = (list: NovelItem[]) => list.reduce((sum, x) => sum + ('scene' in x ? wordsOf(x.scene) : 0), 0);
  const words = wordsIn(items);
  const empty = !items.some((x) => 'scene' in x && project.entries[x.scene]);

  const openNovelMenu = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const list = novelsByName(project).map((n, i): MenuItem => ({ label: `${n.id === novel.id ? '✓ ' : ''}${n.name}`, onSelect: () => show(n.id), testId: `novel-choose-${i}` }));
    props.onMenu({
      x: r.left,
      y: r.bottom + 4,
      items: [
        ...list,
        { separator: true },
        { label: 'New novel…', onSelect: create, testId: 'novel-create' },
        {
          label: 'Rename…',
          onSelect: () => props.onAskName('Rename novel', novel.name, (name) => {
            change((p) => ({ ...p, novels: p.novels.map((n) => (n.id === novel.id ? { ...n, name } : n)) }));
            if (ws.novel !== novel.id) show(novel.id); // it was the first by name, and may not be that any more
          }),
          testId: 'novel-rename',
        },
        { label: 'Export…', onSelect: () => props.onExport(novel.id), testId: 'novel-export' },
        {
          label: 'Delete',
          danger: true,
          onSelect: () => {
            change((p) => ({ ...p, novels: p.novels.filter((n) => n.id !== novel.id) }));
            props.onMessage(`“${novel.name}” deleted. Its scenes stay in the project. ${kbd('Ctrl+Z')} in the Timeline undoes it; the file is kept in the project’s .trash folder.`);
          },
          testId: 'novel-delete',
        },
      ],
    });
  };
  const tookOut = (id: string) => {
    const entry = project.entries[id];
    props.onMessage(`${entry ? `“${entry.title || 'Untitled'}” taken out of the novel. The entry stays in the project.` : 'The scene with the missing file was taken out of the novel.'} ${kbd('Ctrl+Z')} undoes it.`);
  };
  const openItemMenu = (x: NovelItem, client: { x: number; y: number }) => {
    const id = idOf(x);
    const run = page.current?.run;
    const out: MenuItem = { label: 'Take out of novel', onSelect: () => run?.((s) => takeOut(s, id)) && tookOut(id), testId: 'cm-take-out' };
    if ('scene' in x && !project.entries[id]) return props.onMenu({ ...client, items: [out] });
    props.onMenu({
      ...client,
      items: [
        { label: 'New scene', onSelect: () => run?.((s) => newScene(s, id), true), testId: 'cm-new-scene' },
        ...('scene' in x
          ? [
              { label: 'Start chapter here', onSelect: () => run?.((s) => newChapter(s, id), true), testId: 'cm-start-chapter' },
              { separator: true } as MenuItem,
              out,
            ]
          : [
              { label: 'Add scenes here', onSelect: () => props.onAddScenes({ chapter: id }), testId: 'cm-add-scenes' },
              { separator: true } as MenuItem,
              { label: 'Remove chapter', onSelect: () => run?.((s) => takeOut(s, id)), testId: 'cm-remove-chapter' },
            ]),
      ],
    });
  };

  return (
    <div className="writing">
      {ws.sidebar && !focusMode && (
        <NovelPanel
          project={project}
          name={novel.name}
          items={items}
          current={current}
          words={words}
          wordsIn={wordsIn}
          onNovelMenu={openNovelMenu}
          onNewScene={() => page.current?.run(newScene, true)}
          onNewChapter={() => page.current?.run((s) => newChapter(s), true)}
          onAddScenes={() => props.onAddScenes(current ? { after: current } : 'end')}
          onGoTo={(id) => {
            page.current?.goTo(id);
            if (project.entries[id]) props.onScene(id); // also when another entry's details were open
          }}
          onItemMenu={openItemMenu}
          onMove={(id, after) => page.current?.run((s) => moveItem(s, id, after))}
        />
      )}
      <section className={`pane novel-pane borders-${settings.sceneBorder} ${focusMode ? 'focus-pane' : ''} ${empty ? 'no-scenes' : ''}`}>
        <div className={`pane-scroll font-${settings.editorFont} width-${settings.lineWidth} ${focusMode && settings.typewriter ? 'typewriter' : ''}`} ref={scroll} style={editorStyle}>
          <NovelEditor
            key={`${novel.id} ${props.restored}`}
            project={project}
            novelId={novel.id}
            openAt={ws.places?.[novel.id] ?? (ws.novel === novel.id && ws.novelScene ? { item: ws.novelScene, at: 0 } : undefined)}
            settings={settings}
            focusMode={focusMode}
            scrollEl={scrollEl}
            page={page}
            onUpdate={onUpdate}
            onEditor={props.onEditor}
            onCurrent={(item, scene) => {
              if (item !== current) setCurrent(item);
              props.onScene(scene);
            }}
            onPlace={(place) => props.onPlace(novel.id, place)}
            onSelected={setSelected}
            onTakeOut={tookOut}
            onAddScenes={(chapter) => props.onAddScenes({ chapter })}
            onConflicts={(list) => setConflicts((c) => [...c, ...list])}
            onRefused={props.onRefused}
          />
          {empty && (
            <div className="pane-empty">
              <p>There is no scene in this novel yet.</p>
              <div className="btn-row">
                <button className="primary" onClick={() => page.current?.run(newScene, true)} data-testid="novel-first-scene">New scene</button>
                <button onClick={() => props.onAddScenes(current ? { after: current } : 'end')} data-testid="novel-first-add">Add scenes</button>
              </div>
            </div>
          )}
        </div>
        <footer className="pane-footer" data-testid="novel-footer">
          <span>{words.toLocaleString()} words</span>
          {selected > 0 && <span>{selected.toLocaleString()} selected</span>}
          <span>{minutesToRead(words).toLocaleString()} min read</span>
          <span className="spacer" />
          <span title="All entries in the project">{props.projectWords.toLocaleString()} in project</span>
          <span className={props.sessionDelta >= 0 ? 'ok' : ''} title="Words added since you opened the project">
            {props.sessionDelta >= 0 ? '+' : ''}
            {props.sessionDelta.toLocaleString()} this session
          </span>
          {focusMode && <span className="muted">Esc leaves focus mode</span>}
        </footer>
      </section>
      {conflicts.length > 0 && project.entries[conflicts[0].id] && (
        <DateWindow
          key={conflicts[0].id}
          project={project}
          conflict={conflicts[0]}
          onDone={(tags) => {
            const { id } = conflicts[0];
            onUpdate((p) => {
              const r = setTags(p, id, tags);
              return r.ok ? r.project : p;
            });
            setConflicts((c) => c.slice(1));
          }}
          onClosed={() => page.current?.focus()}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- panel

function NovelPanel(props: {
  project: Project;
  name: string;
  items: NovelItem[];
  current: string | null;
  words: number;
  wordsIn: (list: NovelItem[]) => number;
  onNovelMenu: (e: React.MouseEvent) => void;
  onNewScene: () => void;
  onNewChapter: () => void;
  onAddScenes: () => void;
  onGoTo: (id: string) => void;
  onItemMenu: (item: NovelItem, client: { x: number; y: number }) => void;
  onMove: (id: string, after: string | null) => void;
}) {
  const { project, items, current } = props;
  const list = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<NovelItem | null>(null);
  /** the row before which the dragged item would land; items.length = at the end */
  const [drop, setDrop] = useState<number | null>(null);
  useEffect(() => {
    if (current) list.current?.querySelector(`[data-item="${current}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const placeAt = (y: number) => {
    const rows = [...list.current!.querySelectorAll('[data-item]')].map((r) => r.getBoundingClientRect());
    let i = rows.findIndex((r) => y < r.top + r.height / 2);
    if (i < 0) i = items.length;
    // a chapter goes to the end of the chapter it lands in
    if (dragging && 'chapter' in dragging) while (i < items.length && 'scene' in items[i]) i++;
    return i;
  };
  const endDrag = () => {
    setDragging(null);
    setDrop(null);
  };
  /** the scenes of the chapter that starts at row i */
  const chapterFrom = (i: number) => {
    const next = items.findIndex((x, k) => k > i && 'chapter' in x);
    return items.slice(i + 1, next < 0 ? undefined : next);
  };

  return (
    <aside className="entry-list novel-panel" data-testid="novel-panel">
      <div className="entry-list-head">
        <button className="novel-menu" onClick={props.onNovelMenu} title="Choose, create, rename, export or delete a novel" data-testid="novel-menu">
          <span>{props.name}</span> ▾
        </button>
        <div className="btn-row">
          <button onClick={props.onNewScene} title={kbd('Start a scene after the current one (Ctrl+Shift+Enter)')} data-testid="novel-new-scene">+ Scene</button>
          <button onClick={props.onNewChapter} title="Add an empty chapter at the end" data-testid="novel-new-chapter">+ Chapter</button>
        </div>
        <button onClick={props.onAddScenes} title="Add scenes that exist already, after the current one" data-testid="novel-add-scenes">Add scenes</button>
        <span className="muted small" data-testid="novel-words">{props.words.toLocaleString()} words</span>
      </div>
      <div
        className="entry-items"
        ref={list}
        onDragOver={(e) => {
          if (!dragging) return;
          e.preventDefault();
          setDrop(placeAt(e.clientY));
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null);
        }}
        onDrop={(e) => {
          if (!dragging) return;
          e.preventDefault();
          const i = placeAt(e.clientY);
          props.onMove(idOf(dragging), i ? idOf(items[i - 1]) : null);
          endDrag();
        }}
      >
        {items.map((x, i) => {
          const id = idOf(x);
          const mark = drop === i ? 'drop-before' : drop === items.length && i === items.length - 1 ? 'drop-after' : '';
          const row = {
            'data-item': id,
            draggable: true,
            onDragStart: (e: React.DragEvent) => {
              e.dataTransfer.setData(DRAG_TYPE, id);
              e.dataTransfer.effectAllowed = 'move';
              setDragging(x);
            },
            onDragEnd: endDrag,
            onClick: () => props.onGoTo(id),
            onContextMenu: (e: React.MouseEvent) => {
              e.preventDefault();
              props.onItemMenu(x, { x: e.clientX, y: e.clientY });
            },
            'aria-current': id === current ? ('true' as const) : undefined,
          };
          if ('chapter' in x)
            return (
              <button key={id} {...row} className={`novel-row novel-chapter ${mark}`} title="Click to go to it · drag to move it with its scenes · right-click for options" data-testid="novel-chapter-row">
                <span className="nr-title">{x.title || 'Untitled chapter'}</span>
                <span className="ei-meta">{props.wordsIn(chapterFrom(i)).toLocaleString()} w</span>
              </button>
            );
          const entry = project.entries[id];
          if (!entry)
            return (
              <button key={id} {...row} className={`novel-row entry-item novel-missing ${mark}`} title={`The file “…--${id}.md” is not in the folder “entries” of the project. Put it back and open the project again, and the scene is here again. · drag to move it · right-click to take it out of the novel`} data-testid="novel-missing-row">
                <span className="nr-title">file missing</span>
              </button>
            );
          return (
            <button key={id} {...row} className={`novel-row entry-item type-${entry.type} ${mark}`} title="Click to go to it · drag to move it · right-click for options" data-testid="novel-scene-row">
              <span className="nr-title">{entry.title || 'Untitled'}</span>
              <span className="ei-meta">{props.wordsIn([x]).toLocaleString()} w</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- a date for a second half

/**
 * A split was redone, and the second half's own date no longer fits. It has the first half's date for now, so the project
 * is in order. The writer has to choose before going on: a date that fits, or none.
 */
function DateWindow({ project, conflict, onDone, onClosed }: { project: Project; conflict: DateConflict; onDone: (tags: Tag[]) => void; onClosed: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const second = project.entries[conflict.id];
  const first = project.entries[conflict.splitFrom];
  const [draft, setDraft] = useState<Entry>(second);
  const [missing, setMissing] = useState(false);
  // read at the click that follows the change
  const chosen = useRef({ tags: second.tags, refused: false });
  const title = (e: Entry) => `“${e.title || 'Untitled'}”`;
  const sys = systemOf(project);
  const dateOf = (tags: Tag[]) => shownDate(sys, project.view.calendar, tags)?.text ?? null;
  const firstDate = dateOf(first.tags);

  useModal(ref, { onClosed }); // nothing else can be used until this is answered

  return createPortal(
    <div className="modal-backdrop">
      <div
        className="modal date-window"
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        ref={ref}
        onKeyDown={(e) => {
          if (!isSave(e)) e.stopPropagation();
        }}
        data-testid="date-window"
      >
        <div className="modal-title">Choose a date for {title(second)}</div>
        <p className="small">
          The split of {title(first)} is back, and {title(second)} with it. Its date was {dateOf(conflict.was) ?? 'not set'}, which no longer fits. {conflict.reason}
        </p>
        <p className="small">
          {title(first)} {firstDate ? `has the date ${firstDate}` : 'has no date'}, so {title(second)} has {firstDate ? 'that date' : 'none'} for now. Keep it, or change it here.
        </p>
        <DateEditor
          project={project}
          entry={draft}
          onSetTags={(_, make) => {
            const tags = make(draft.tags);
            const reason = whyNotFitting(project, conflict, tags);
            chosen.current = { tags: reason ? chosen.current.tags : tags, refused: !!reason };
            setMissing(false);
            if (!reason) setDraft((e) => ({ ...e, tags }));
            return reason;
          }}
        />
        {missing && <p className="error small">Enter a date, or choose “No date”.</p>}
        <div className="modal-actions">
          <button onClick={() => onDone(second.tags.filter((t) => !isTimeTag(t)))} data-testid="date-window-none">No date</button>
          <button
            className="primary"
            onMouseDown={(e) => e.preventDefault()} // leaving the field can change the window's height, and the click would miss
            onClick={() => {
              (document.activeElement as HTMLElement | null)?.blur(); // takes over what was typed
              const { tags, refused } = chosen.current;
              if (refused) return; // the reason is shown at the date
              if (tags.some(isTimeTag)) onDone(tags);
              else setMissing(true);
            }}
            data-testid="date-window-ok"
          >
            Use this date
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
