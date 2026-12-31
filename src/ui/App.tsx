import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import logo from '../../build/logo-with-name.svg';
import { type Clip, copyEntries, insertOnLink, parseClip, pasteClip, serializeClip, setTypes } from '../core/clipboard';
import { addCategory, deleteCategory, type Group, moveCategory, renameCategory, setCategory } from '../core/categories';
import { AXIS_HALF, CARD_H, CARD_W, clampLane, keepInPlace, type LayoutResult, placeAt, ROW_H, STEP_PX, zoomToFit } from '../core/layout';
import { chosenView, type Entry, ENTRY_TYPES, type EntryType, makeId, type ManualPos, type PaneLayout, type Place, type Project, newProject, type Tag, VISIBLE_PANES, type WorkspaceState } from '../core/model';
import { wordsInMarkdown } from '../core/markdown';
import type { Editor } from '@tiptap/react';
import { FormatBar } from './editor/FormatBar';
import { WritingView } from './WritingView';
import type { NovelPage } from './editor/NovelEditor';
import { NovelView, shownNovel } from './NovelView';
import { type Addition, type AddRequest, AddScenes, scenes } from './AddScenes';
import { insertScenes } from '../core/novel';
import { addScenes, newScene } from '../core/novelDoc';
import { follow, timelineOrder } from '../core/order';
import * as ops from '../core/ops';
import { arrangeByHand, arrangeFree, backToPlace, keepPlaces, layoutOf, placeFreely, shownLayout } from '../core/places';
import { sampleProject } from '../core/sample';
import { api } from '../platform/api';
import { Conflicts } from './Conflicts';
import { ContextMenu, type MenuItem, type MenuState } from './ContextMenu';
import { type ExportRequest, ExportWindow } from './Export';
import { HistoryWindow } from './History';
import { Inspector } from './Inspector';
import { type Settings, useSettings } from './settings';
import { AXIS_EDGE, type ContextTarget, MAX_PX, MIN_PX, type Selection, selectedIds, selectEntries, Timeline, type Viewport } from './Timeline';
import { type CommitOptions, useProject } from './useProject';
import { kbd, withCtrl } from './platform';
import { between } from './range';
import { TimelineEntryList } from './TimelineEntryList';
import { timelineView } from '../core/visibility';
import { CalendarEditor } from './calendar/CalendarEditor';
import { applyCalendars } from '../core/cal/projectOps';
import { axisRoom } from '../core/cal/eraSpans';
import type { CalendarDef, CalendarMatch } from '../core/cal/types';
import { linkMatchingTags, renameWithTags } from '../core/links';
import { systemOf } from '../core/cal/system';
import { chooseTickScale, scaleAim, type ScaleStop, scalesOf } from '../core/cal/ticks';
import { isSideBySide, type Move, placeAfter, placeOfSpot, placesOfDrop, ROOM_FOR_LINES, rowAt, rowsIn } from '../core/sideBySide';
import { fitsFrom, landing, nearestCard, viewAt } from '../core/onScreen';
import { type ZoomInput, zoomStep, zoomToShow, zoomToWidth } from '../core/zoomLimit';
import { shownDate } from '../core/cal/dateLabel';
import { type Mistake, mistakesOf, setMeant, signsOf } from '../core/mistakes';
import { MistakesButton, MistakesList } from './Mistakes';
import { type JumpItem, scaleItems, viewItems } from './viewItems';
import { ViewMenu } from './ViewMenu';
import { type LinkApi, LinkContext } from './editor/links';
import { TagTypeManager } from './TagTypes';

interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error';
  /** stays until the writer has seen it */
  stay?: boolean;
}

export function App() {
  const { settings, update: updateSettings } = useSettings();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const toast = useCallback((text: string, kind: Toast['kind'] = 'info', ms = kind === 'error' ? 6000 : 3500) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.filter((x) => x.stay), ...t.filter((x) => !x.stay).slice(-3), { id, text, kind }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);
  /** for what comes up by itself: the writer can be typing, or looking away */
  const tell = useCallback((text: string | null) => {
    if (text === null) return setToasts((t) => t.filter((x) => !x.stay));
    const id = ++toastId.current;
    setToasts((t) => [...t.filter((x) => x.stay && x.text !== text).slice(-3), { id, text, kind: 'info', stay: true }, ...t.filter((x) => !x.stay)]);
  }, []);

  const store = useProject(settings.autosaveMinutes, tell);
  const { project, root } = store;

  return (
    <>
      {!project || !root ? <Welcome store={store} toast={toast} /> : <Workspace key={root} project={project} store={store} toast={toast} settings={settings} updateSettings={updateSettings} />}
      <Toasts toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
      {store.question && <Conflicts {...store.question} />}
    </>
  );
}

type Store = ReturnType<typeof useProject>;

function Toasts({ toasts, onClose }: { toasts: Toast[]; onClose: (id: number) => void }) {
  return (
    <div className="toasts" data-testid="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind} ${t.stay ? 'stay' : ''}`}>
          {t.stay ? <span>{t.text}</span> : t.text}
          {/* the cursor stays in the text that is being written */}
          {t.stay && <button onMouseDown={(e) => e.preventDefault()} onClick={() => onClose(t.id)} data-testid="toast-ok">OK</button>}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- welcome

function Welcome({ store, toast }: { store: Store; toast: (t: string, k?: 'info' | 'error') => void }) {
  const [recent, setRecent] = useState<{ path: string; name: string }[]>([]);
  useEffect(() => {
    api.getRecent().then(setRecent).catch(() => setRecent([]));
  }, []);
  const folderName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? 'My World';

  const create = async (sample: boolean) => {
    try {
      const dir = await api.newProjectDialog();
      if (!dir) return;
      const name = folderName(dir);
      await store.create(dir, sample ? sampleProject(name) : newProject(name));
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };
  const open = async (dir?: string | null) => {
    try {
      const d = dir ?? (await api.openProjectDialog());
      if (!d) return;
      await store.load(d);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <div className="welcome">
      <div className="welcome-card">
        <h1><img src={logo} alt="Polychronicon" /></h1>
        <p className="muted">Write and build worlds along a branching timeline.</p>
        <div className="welcome-actions">
          <button className="primary" onClick={() => create(false)} data-testid="new-project">New project…</button>
          <button onClick={() => open()} data-testid="open-project">Open project…</button>
          <button onClick={() => create(true)} data-testid="new-sample">New sample world…</button>
        </div>
        {recent.length > 0 && (
          <div className="recent">
            <label className="field-label">Recent</label>
            {recent.map((r) => (
              <button key={r.path} className="recent-item" onClick={() => open(r.path)}>
                <span>{r.name}</span>
                <span className="muted small">{r.path}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
// ---------------------------------------------------------------- workspace

/**
 * What the limit of zooming out in the compact scale and "Fit" look at. Only the compact scale has that limit: the other views and free
 * placement have none. `fits`: the rows there is height for, which say what stands side by side.
 */
const zoomInput = (p: Project, fits?: number): ZoomInput => ({ layoutAt: (px) => shownLayout(p, { pxPerDay: px, xOnly: true, fits }), min: MIN_PX, max: MAX_PX });
const limited = (p: Project) => p.view.scaleMode === 'compact' && !p.view.free;

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const joinPath = (a: string, b: string) => `${a.replace(/[\\/]+$/, '')}/${b}`;

/** the room left beside a card that the view goes to */
const BESIDE = 40;
/** the room left above and below all cards, in screen px */
const EDGE = 16;
/** the furthest out that "Fit" zooms the view */
const FIT_SCALE = 0.7;
/** The cards without a date and a connection that stand before the first date, unless the writer put them in another row. */
function looseBefore(p: Project, { pos, hasDates, scale, originDay }: LayoutResult): Set<string> {
  if (p.view.free || !hasDates) return new Set();
  const v = timelineView(p);
  const linked = new Set([...v.links, ...v.bridges].flatMap((c) => [c.source, c.target]));
  const dayOf = ops.dayOfFn(p);
  const [row, first] = [clampLane(0, p.view.axisAlign), scale.dayToX(originDay)];
  return new Set([...pos].flatMap(([id, q]) => (!linked.has(id) && dayOf(id) === null && (!q.held || q.lane === row) && q.own + CARD_W <= first ? [id] : [])));
}

/** All entries in timeline order. Sorted again only when a date, a connection or the set of entries changes, not while typing. */
function useTimelineOrder(p: Project): string[] {
  const last = useRef<{ p: Project; order: string[] } | null>(null);
  const was = last.current?.p;
  const ids = Object.keys(p.entries);
  const same =
    was &&
    was.links === p.links &&
    was.calendars === p.calendars &&
    was.matches === p.matches &&
    ids.length === Object.keys(was.entries).length &&
    ids.every((id) => was.entries[id]?.tags === p.entries[id].tags);
  if (!same) last.current = { p, order: timelineOrder(p, ids) };
  return last.current!.order;
}

function Workspace({
  project,
  store: outer,
  toast,
  settings,
  updateSettings,
}: {
  /** as last drawn: for what is on screen. Commands change the latest one, through `store.update`, `change` or `apply`. */
  project: Project;
  store: Omit<Store, 'project'>;
  toast: (t: string, k?: 'info' | 'error', ms?: number) => void;
  settings: Settings;
  updateSettings: (p: Partial<Settings>) => void;
}) {
  // Whatever changes the project here, every card keeps its place, and a new one gets one.
  const { update: change0, restore: restore0 } = outer;
  /** as on the screen: the room beside the line of years, and the number of rows that there is height for in the compact scale */
  const screen = useRef<{ axisHalf: number; fits?: number }>({ axisHalf: AXIS_HALF });
  const update = useCallback<Store['update']>((fn, opts) => change0((p) => keepPlaces(p, fn(p), screen.current.axisHalf, screen.current.fits), opts), [change0]);
  const restore = useCallback<Store['restore']>((make) => restore0((p) => keepPlaces(p, make(p), screen.current.axisHalf, screen.current.fits)), [restore0]);
  const store = { ...outer, update, restore };
  const root = store.root!;
  const [selection, setSelection] = useState<Selection>(null);
  const [viewport, setViewportRaw] = useState<Viewport>({ x: 120, y: 360, scale: 1 });
  const [focusTitle, setFocusTitle] = useState(0);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [calendarsOpen, setCalendarsOpen] = useState<string | null>(null);
  const [tagTypesOpen, setTagTypesOpen] = useState(false);
  const canvas = useRef<{ w: number; h: number; top?: number }>({ w: 1000, h: 700 });
  const [height, setHeight] = useState<number | null>(null); // of the timeline; null until it is measured
  const pointerWorld = useRef<{ x: number; y: number } | null>(null);
  const hintsShown = useRef(new Set<string>());
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const ws = project.view.workspace;
  const writing = ws.mode === 'write';
  const inNovel = ws.mode === 'novel';
  const onTimeline = !writing && !inNovel;
  const novelPage = useRef<NovelPage | null>(null);
  const align = project.view.axisAlign;
  const freely = !!project.view.free;
  const alignRef = useRef(align);
  alignRef.current = freely ? 'middle' : align;

  // Top/bottom alignment: content may scroll under the pinned axis but not away from it. In free placement the cards do not belong to the axis.
  const clampV = useCallback((v: Viewport): Viewport => {
    const a = alignRef.current;
    if (a === 'top') return { ...v, y: Math.min(v.y, AXIS_EDGE) };
    if (a === 'bottom') return { ...v, y: Math.max(v.y, canvas.current.h - AXIS_EDGE) };
    return v;
  }, []);
  const newest = useRef(viewport); // also when it is not drawn yet
  const setViewport = useCallback(
    (v: Viewport | ((v: Viewport) => Viewport)) => {
      newest.current = clampV(typeof v === 'function' ? v(newest.current) : v);
      setViewportRaw(newest.current);
    },
    [clampV],
  );

  const layoutFor = useCallback(
    (p: Project, pxPerDay = p.view.pxPerDay, autoLayout = p.view.autoLayout, axisHalf = AXIS_HALF, fits = screen.current.fits) =>
      shownLayout(p, { axisHalf, pxPerDay, autoLayout, fits }),
    [],
  );
  // Keep the band around the time axis, with the strip of the eras, readable at any view zoom.
  const axisHalfAt = useCallback((p: Project, scale: number) => {
    const sys = systemOf(p);
    return Math.max(p.view.scaleMode === 'compact' ? ROOM_FOR_LINES : AXIS_HALF, axisRoom(sys.engine(sys.pick(p.view.calendar))!) / scale);
  }, []);
  const axisHalf = axisHalfAt(project, viewport.scale);
  const rowsFor = (p: Project, scale: number) => {
    // A closer look at the cards folds no rows, so the zoom of the view counts only when it is out.
    const out = Math.min(1, scale);
    const beside = axisHalfAt(p, out) * out;
    return height === null ? undefined : rowsIn((height - (p.view.axisAlign === 'middle' ? 2 * (EDGE + beside) : AXIS_EDGE + beside + EDGE)) / out);
  };
  const fits = rowsFor(project, viewport.scale);
  screen.current = { axisHalf, fits };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `fits` goes in by `screen`
  const layout = useMemo(() => layoutFor(project, project.view.pxPerDay, project.view.autoLayout, axisHalf), [project, layoutFor, axisHalf, fits]);
  const mistakes = useMemo(() => mistakesOf(project, layout.pos), [project, layout]);
  const signsNow = useMemo(() => signsOf(mistakes), [mistakes]);
  /** While the date of an entry is typed, its signs wait: they are as they were at the start. The details panel says at once what is wrong. */
  const [typing, setTyping] = useState<{ id: string; was: Mistake[] } | null>(null);
  const typingDate = (id: string | null) =>
    setTyping((t) => (t?.id === id || (!t && !id) ? t : id ? { id, was: mistakes.filter((m) => m.on.includes(id)) } : null));
  const signs = useMemo(() => (typing ? signsOf([...mistakes.filter((m) => !m.on.includes(typing.id)), ...typing.was]) : signsNow), [mistakes, typing, signsNow]);
  const [mistakesOpen, setMistakesOpen] = useState(false);
  // a date that comes, goes or changes must not take the view away from where the writer is looking
  const drawn = useRef(layout);
  useLayoutEffect(() => {
    const was = drawn.current;
    drawn.current = layout;
    if (was === layout) return;
    setViewport((v) => {
      const by = keepInPlace(was, layout, (canvas.current.w / 2 - v.x) / v.scale);
      return by ? { ...v, x: v.x + by * v.scale } : v;
    });
  }, [layout, setViewport]);
  // In the compact scale no card is out of the window at the top or the bottom when rows come or go, or the window gets lower. When the writer
  // moves the view, it stays there.
  const outermost = layout.order && layout.pos.size ? [Math.min(...[...layout.pos.values()].map((q) => q.y)), Math.max(...[...layout.pos.values()].map((q) => q.y))].join() : '';
  useLayoutEffect(() => {
    if (!outermost || height === null) return;
    const [top, bottom] = outermost.split(',').map(Number);
    setViewport((v) => {
      if (v.scale > 1) return v;
      const [from, to] = [Math.min(top, -axisHalf) * v.scale + v.y - EDGE, (Math.max(bottom + CARD_H, axisHalf) * v.scale + v.y + EDGE) - height];
      const by = from < 0 ? -from : to > 0 ? -Math.min(to, from) : 0;
      return by ? { ...v, y: v.y + by } : v;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outermost, height, setViewport]);
  // “+ Entry” puts a loose card where the view may not be: go sideways to it, no further than it takes
  const comeIntoSight = useRef<string | null>(null);
  useLayoutEffect(() => {
    const p = comeIntoSight.current && layout.pos.get(comeIntoSight.current);
    if (!p) return;
    comeIntoSight.current = null;
    setViewport((v) => {
      const left = p.x * v.scale + v.x;
      const past = left + CARD_W * v.scale + BESIDE - canvas.current.w;
      const by = left < BESIDE ? BESIDE - left : past > 0 ? -past : 0;
      return by ? { ...v, x: v.x + by } : v;
    });
  }, [layout, setViewport]);
  const noLine = freely && !!project.view.hideLine;
  const ids = selectedIds(selection);
  /**
   * Ctrl or Shift+click on row `i` of an entry list. Ctrl adds an entry or takes it out. Shift takes everything from the
   * last one clicked, which stands last in the selection, to this one. Both keys add all of that.
   */
  const selectInList = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, rows: string[], i: number) => {
    const id = rows[i];
    const range = e.shiftKey ? between(rows, ids.at(-1), i) : null;
    if (range) setSelection(selectEntries(withCtrl(e) ? [...ids.filter((x) => !range.includes(x)), ...range] : range));
    else setSelection(selectEntries(!e.shiftKey && ids.includes(id) ? ids.filter((x) => x !== id) : [...ids.filter((x) => x !== id), id]));
  };

  // ---- word counts (cached per entry body)
  const wordCache = useRef(new Map<string, { body: string; n: number }>());
  const wordsOf = useCallback(
    (id: string) => {
      const e = project.entries[id];
      if (!e) return 0;
      const hit = wordCache.current.get(id);
      if (hit && hit.body === e.body) return hit.n;
      const n = wordsInMarkdown(e.body);
      wordCache.current.set(id, { body: e.body, n });
      return n;
    },
    [project],
  );
  const projectWords = useMemo(() => Object.keys(project.entries).reduce((sum, id) => sum + wordsOf(id), 0), [project.entries, wordsOf]);
  const sessionStart = useRef<number | null>(null);
  if (sessionStart.current === null) sessionStart.current = projectWords;
  const order = useTimelineOrder(project);

  // ---- writing workspace
  const setWs = useCallback(
    (next: WorkspaceState | ((w: WorkspaceState) => WorkspaceState)) =>
      store.update((p) => ({ ...p, view: { ...p.view, workspace: typeof next === 'function' ? next(p.view.workspace) : next } }), { noUndo: true, quiet: true }),
    [store],
  );
  const openEntry = useCallback(
    (id: string, pane?: number) => {
      store.handOver(); // the entry opens with what was just typed
      store.update(
        (p) => {
          const w = p.view.workspace;
          const visible = VISIBLE_PANES[w.layout];
          let target = pane;
          if (target === undefined) target = visible.find((i) => w.panes[i].tabs.includes(id));
          if (target === undefined) target = visible.includes(w.focused) ? w.focused : visible[0];
          const panes = w.panes.map((q, i) => (i === target ? { tabs: q.tabs.includes(id) ? q.tabs : [...q.tabs, id], active: id } : q));
          return { ...p, view: { ...p.view, workspace: { ...w, mode: 'write', panes, focused: target } } };
        },
        { noUndo: true, quiet: true },
      );
      setSelection(selectEntries([id]));
    },
    [store],
  );
  const setMode = (mode: WorkspaceState['mode']) => {
    if (focusMode && (mode === 'timeline' || (mode === 'novel' && !project.novels.length))) exitFocus();
    store.handOver(); // the next view opens with what was just typed
    if (mode === 'novel' && !inNovel) {
      // the page picks its own scene and editor, and keeps the cursor
      setSelection(null);
      setActiveEditor(null);
      setFocusTitle(0);
    }
    store.update((p) => ({ ...p, view: { ...p.view, workspace: { ...p.view.workspace, mode } } }), { noUndo: true, quiet: true });
  };
  /** the details panel shows the entry being written in (null = none). Called on every key press, and then it nearly always does already. */
  const showWritten = (id: string | null) => {
    if (id ? ids.length === 1 && ids[0] === id : !selection) return;
    setFocusTitle(0); // a panel that is drawn anew must not take the cursor to its title
    setSelection(selectEntries(id ? [id] : []));
  };
  /** the novel opens here next time (null = there is nothing in it) */
  const keepPlace = (novel: string, place: Place | null) =>
    store.update(
      (p) => {
        const { novelScene: _, ...w } = p.view.workspace;
        const was = w.places?.[novel];
        // the last one shown waits for its file: that another is on the page until then was not chosen
        const waits = w.novel === undefined && !!p.aside?.novels?.last;
        if ((waits || w.novel === novel) && (!place || (was && was.item === place.item && was.at === place.at))) return p;
        return { ...p, view: { ...p.view, workspace: { ...w, ...(waits ? {} : { novel }), ...(place && { places: { ...w.places, [novel]: place } }) } } };
      },
      { noUndo: true, quiet: true },
    );
  const setLayout = (layout: PaneLayout) => {
    const visible = VISIBLE_PANES[layout];
    setWs({ ...ws, layout, focused: visible.includes(ws.focused) ? ws.focused : 0 });
  };
  const changeBody = useCallback(
    (id: string, md: string) =>
      store.update((p) => (p.entries[id] ? { ...p, entries: { ...p.entries, [id]: { ...p.entries[id], body: md, updated: new Date().toISOString() } } } : p), {
        coalesce: `body:${id}`,
      }),
    [store],
  );
  // tags pointing at the entry follow its new title
  const renameEntry = useCallback(
    (id: string, title: string) => store.update((p) => (p.entries[id] ? renameWithTags(p, id, title) : p), { coalesce: `title:${id}` }),
    [store],
  );
  /** open in another pane, splitting the writing view when only one pane shows */
  const openBeside = useCallback(
    (id: string) => {
      const w = store.latest()?.view.workspace;
      if (!w) return;
      const visible = VISIBLE_PANES[w.layout];
      if (visible.length === 1) {
        setWs((now) => ({ ...now, layout: 'columns' }));
        openEntry(id, 1);
        return;
      }
      openEntry(id, visible.find((i) => i !== w.focused) ?? visible[0]);
    },
    [store, setWs, openEntry],
  );
  const showOnTimeline = (id: string) => {
    if (focusMode) exitFocus();
    store.handOver();
    if (project.entries[id]?.hidden) {
      setWs({ ...ws, mode: 'timeline', timelineList: true });
      setSelection(selectEntries([id]));
      toast(`“${project.entries[id].title}” is hidden from the timeline. Tick “Show on timeline” to put it back.`);
      return;
    }
    setWs({ ...ws, mode: 'timeline' });
    setSelection(selectEntries([id]));
    const p = layout.pos.get(id);
    if (p) setViewport((v) => ({ ...v, x: canvas.current.w / 2 - (p.x + CARD_W / 2) * v.scale, y: canvas.current.h / 2 - (p.y + CARD_H / 2) * v.scale }));
  };
  /** from the list of mistakes to where one can be repaired */
  const goToMistake = (m: Mistake) => {
    const [id] = m.on;
    if (m.kind === 'damaged') return void api.showFile(root, id);
    if (m.kind === 'calendar') return setCalendarsOpen(id);
    if (writing) return openEntry(id);
    if (inNovel) {
      if (!ws.details) setWs({ ...ws, details: true });
      return showWritten(id);
    }
    showOnTimeline(id);
    const link = m.links.find((l) => project.links.some((x) => x.id === l && layout.pos.has(x.source) && layout.pos.has(x.target)));
    if (link) setSelection({ kind: 'link', id: link });
  };
  const newEntryInPane = (pane: number) => {
    const r = change((p) => ops.addEntry(p));
    if (r?.ok) openEntry(r.id!, pane);
  };

  const onMeant = (m: Mistake, meant: boolean) => store.update((p) => setMeant(p, m, meant));

  // ---- focus mode
  const enterFocus = () => {
    if (onTimeline || (inNovel && !project.novels.length)) return;
    setFocusMode(true);
    if (settings.focusFullscreen) void api.setFullScreen(true);
    requestAnimationFrame(() => activeEditor?.commands.focus());
  };
  const exitFocus = () => {
    setFocusMode(false);
    if (settings.focusFullscreen) void api.setFullScreen(false);
  };

  // Drop selection of things that no longer exist (after undo/delete).
  useEffect(() => {
    if (selection?.kind === 'entries') {
      const live = selection.ids.filter((id) => project.entries[id]);
      if (live.length !== selection.ids.length) setSelection(selectEntries(live));
    }
    if (selection?.kind === 'link' && !project.links.some((l) => l.id === selection.id)) setSelection(null);
  }, [project, selection]);

  const hint = useCallback(
    (key: string, msg: string) => {
      if (hintsShown.current.has(key)) return;
      hintsShown.current.add(key);
      toast(msg);
    },
    [toast],
  );

  /** Make a change to the latest project, which also decides whether it is possible. Null: the project was closed in the meantime. */
  const change = <R extends ops.OpResult>(op: (p: Project) => R, opts?: CommitOptions): R | null => {
    const p = store.latest();
    const r = p && op(p);
    if (r?.ok) store.update(() => r.project, opts);
    return r;
  };
  /** the same for a window or a field that shows the reason itself; null when done */
  const refusal = (op: (p: Project) => ops.OpResult) => {
    const r = change(op);
    return r && !r.ok ? r.reason : null;
  };
  const setTags = (id: string, tags: Tag[] | ((now: Tag[]) => Tag[])) =>
    refusal((p) => {
      const now = p.entries[id]?.tags;
      const next = typeof tags === 'function' ? tags(now ?? []) : tags;
      return now && next === now ? { ok: true, project: p } : ops.setTags(p, id, next);
    });
  /** the same for all other commands: the reason comes up as a message */
  const apply = (op: (p: Project) => ops.OpResult, opts?: { coalesce?: string; select?: boolean; focus?: boolean }) => {
    const r = change(op, { coalesce: opts?.coalesce });
    if (!r?.ok) {
      if (r) toast(r.reason, 'error');
      return null;
    }
    if (opts?.select && r.id) {
      setSelection(selectEntries([r.id]));
      if (opts.focus !== false) setFocusTitle((n) => n + 1);
    }
    return r;
  };

  // ---- positions <-> stored spots
  const toSpot = useCallback(
    (x: number, y: number): ManualPos => {
      const lane = rowAt(layout, y, align, axisHalf);
      return { ...placeAt(layout.scale, placeOfSpot(layout, x, lane)), lane };
    },
    [layout, axisHalf, align],
  );
  /** where the cards are, for a copy: in the compact scale their own places, as they are shown beside them */
  const posMap = useCallback(
    () => new Map([...layout.pos].map(([id, p]) => [id, { x: isSideBySide(layout) ? p.own : p.x, lane: p.ownLane ?? p.lane, ...(layout.free ? { y: p.y } : {}) }])),
    [layout],
  );

  const freeSpot = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
  /** the zoom of the line of years with that of the view, and where the line is in free placement */
  const withLine = (p: Project, pxPerDay: number, lineAt?: number): Project => {
    const { lineAt: _, ...view } = p.view;
    return { ...p, view: { ...view, pxPerDay, zoom: newest.current.scale, ...(lineAt ? { lineAt } : {}) } };
  };

  // The zoom of the view is kept at each change, so that closing right after it loses nothing. It only says how the window looks, so it is no
  // unsaved change, and opening writes nothing.
  const opened = useRef<number | null>(null);
  const kept = project.view.zoom;
  useEffect(() => {
    if (opened.current === null || viewport.scale === (kept ?? opened.current)) return;
    update((p) => ({ ...p, view: { ...p.view, zoom: newest.current.scale } }), { noUndo: true, quiet: true });
  }, [viewport.scale, kept, update]);

  // ---- fit view
  const fit = useCallback(
    (opening = false) => {
      const p = store.latest(); // the first time runs a frame after opening, and there can be a change by then
      if (!p) return;
      const W = canvas.current.w;
      const H = canvas.current.h;
      let px = p.view.pxPerDay;
      const dayOf = ops.dayOfFn(p);
      const days = timelineView(p).visible.map(dayOf).filter((d): d is number => d !== null);
      const free = !!p.view.free;
      const mode = p.view.scaleMode;
      // the zoom that the project was left with; one that has none yet is fitted
      const left = opening ? p.view.zoom : undefined;
      // In free placement the writer can have put the cards by the line, so opening leaves that as it was. There the cards stand
      // still, so with room for the lines the line is fitted as in the true scale.
      if ((mode === 'true' && left === undefined && !(free && opening)) || (mode === 'room' && free && !opening)) px = zoomToFit(days, W) ?? px;
      // In the compact scale only out, and only when the cards are wider than the view at its smallest; with room for the lines
      // in or out. Opening keeps the zoom in both: the level that was chosen comes back.
      // Cards without a date before the first one don't count: no zoom through time makes their row shorter.
      else if (mode !== 'true' && !free && !opening) {
        const input = zoomInput(p, screen.current.fits);
        const loose = looseBefore(p, layoutFor(p, px));
        const layoutAt = (at: number) => {
          const l = input.layoutAt(at);
          return { ...l, pos: new Map([...l.pos].filter(([id]) => !loose.has(id))) };
        };
        px = mode === 'compact' ? zoomToShow({ ...input, layoutAt }, px, (W - 80) / FIT_SCALE) : zoomToWidth({ ...input, layoutAt }, W - 80) ?? px;
      }
      const half = axisHalfAt(p, 1);
      const l = layoutFor(p, px, p.view.autoLayout, half);
      let xs = [...l.pos.values()];
      let across = xs.map((q) => q.x); // where cards begin, for the width to show
      // A row of such cards that is too long for the view does not push the story out of it: the view begins at the first date, or at
      // another card left of that, with room for the newest card of the row beside it.
      const row = looseBefore(p, l);
      if (row.size && (Math.max(...across) + CARD_W - Math.min(...across)) * (left ?? FIT_SCALE) > W - 80) {
        const rest = [...l.pos].flatMap(([id, q]) => (row.has(id) ? [] : [q]));
        const from = Math.min(l.scale.dayToX(l.originDay), ...rest.map((q) => q.x)) - STEP_PX;
        across = [from, ...rest.map((q) => q.x)];
        xs = rest.filter((q) => q.x < from + (W - 80) / (left ?? FIT_SCALE)); // only what is in the width shown counts for the height
      }
      const a = free ? 'middle' : p.view.axisAlign;
      let lineAt = p.view.lineAt;
      const yFor = (minY: number, maxY: number, scale: number) =>
        a === 'top' ? AXIS_EDGE : a === 'bottom' ? H - AXIS_EDGE : H / 2 - ((minY + maxY) / 2) * scale;
      if (!xs.length) {
        setViewport({ x: 120, y: yFor(0, 0, 1), scale: left ?? 1 });
      } else {
        const minX = Math.min(...across);
        const maxX = Math.max(...across) + CARD_W;
        const minY = Math.min(...xs.map((q) => q.y), free ? Infinity : -half);
        const maxY = Math.max(...xs.map((q) => q.y + CARD_H), free ? -Infinity : half);
        // the line begins where it does otherwise, or at the first card when that is out of sight
        if (free && !opening) lineAt = minX <= 0 && maxX >= 0 ? undefined : minX;
        const scale = left ?? Math.min(1, Math.max(FIT_SCALE, Math.min((W - 80) / (maxX - minX || 1), (H - 80) / (maxY - minY || 1))));
        const wide = (maxX - minX) * scale > W - 80;
        setViewport({ x: wide ? 40 - minX * scale : 40 + (W - 80 - (maxX - minX) * scale) / 2 - minX * scale, y: yFor(minY, maxY, scale), scale });
      }
      if (opening) opened.current = newest.current.scale;
      if (px !== p.view.pxPerDay || lineAt !== p.view.lineAt)
        store.update((q) => (opening ? { ...q, view: { ...q.view, pxPerDay: px } } : withLine(q, px, lineAt)), { noUndo: true, quiet: opening });
    },
    [layoutFor, axisHalfAt, store, setViewport],
  );

  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current) {
      fitted.current = true;
      requestAnimationFrame(() => fit(true)); // nobody asked for it, so it is no unsaved change
    }
  }, [fit]);

  // ---- creating
  const addAt = (x: number, y: number) =>
    apply(
      (p) => {
        const r = ops.addEntry(p);
        if (!r.ok) return r;
        const manual = { ...r.project.manual, [r.id!]: toSpot(x, y) };
        return { ...r, project: { ...r.project, manual, ...(freely ? { free: { ...r.project.free, [r.id!]: freeSpot(x, y) } } : {}) } };
      },
      { select: true },
    );
  const addFloating = () => {
    comeIntoSight.current = apply((p) => ops.addEntry(p), { select: true })?.id ?? null;
  };
  // In the writing view a new entry opens straight away; on the timeline it is selected.
  const created = (op: (p: Project) => ops.OpResult) => {
    const r = apply(op, { select: true, focus: !writing });
    if (writing && r?.id) openEntry(r.id);
  };
  const next = (id: string) => created((p) => ops.addNext(p, id));
  const branch = (id: string) => created((p) => ops.addBranch(p, id));
  const parallel = (id: string) => created((p) => ops.addParallel(p, id));
  const createFromDrop = (source: string, title: string, type: EntryType, x: number, y: number) =>
    apply(
      (now) => {
        const r = ops.addBranch(now, source, title);
        if (!r.ok) return r;
        let p = r.project;
        p = { ...p, entries: { ...p.entries, [r.id!]: { ...p.entries[r.id!], type } } };
        if (freely) p = { ...p, free: { ...p.free, [r.id!]: freeSpot(x, y) } };
        // The card before it can stand further right when free placement is off. Then the new one gets the place beside that, or it would be marked there.
        const wrong = freely && layoutOf(now).pos.get(source)!.x >= x;
        if (!p.view.autoLayout && !wrong) p = { ...p, manual: { ...p.manual, [r.id!]: toSpot(x, y) } };
        return { ...r, project: p };
      },
      { select: true, focus: false },
    );

  // ---- deleting
  const deleteMany = (list: string[]) => {
    const before = store.latest();
    store.update((p) => {
      for (const id of list) {
        const r = ops.deleteEntry(p, id);
        if (r.ok) p = r.project;
      }
      return p;
    });
    if (store.latest() === before) return;
    setSelection(null);
    toast(`${list.length === 1 ? 'Entry' : `${list.length} entries`} deleted. ${kbd('Ctrl+Z')} undoes it; the files are kept in the project’s .trash folder.`);
  };

  // ---- timeline visibility
  const setHidden = (list: string[], hidden: boolean) => {
    let n = 0;
    store.update((p) => {
      const entries = { ...p.entries };
      for (const id of list) {
        const e = entries[id];
        if (!e || !!e.hidden === hidden) continue;
        const next = { ...e, updated: new Date().toISOString() };
        if (hidden) next.hidden = true;
        else delete next.hidden;
        entries[id] = next;
        n++;
      }
      return n ? { ...p, entries } : p;
    });
    if (!n) return;
    if (onTimeline) toast(hidden ? `${n === 1 ? 'Card' : `${n} cards`} hidden from the timeline. Find ${n === 1 ? 'it' : 'them'} again under Entries.` : `${n === 1 ? 'Card' : `${n} cards`} back on the timeline.`);
  };
  const hideItem = (list: string[]): MenuItem => {
    const allHidden = list.every((id) => project.entries[id]?.hidden);
    return {
      label: allHidden ? (list.length > 1 ? `Show ${list.length} on timeline` : 'Show on timeline') : list.length > 1 ? `Hide ${list.length} from timeline` : 'Hide from timeline',
      hint: writing ? undefined : 'H',
      onSelect: () => setHidden(list, !allHidden),
      testId: 'cm-hide',
    };
  };

  // ---- pinning (exclude from / follow auto-arrange)
  const isPinned = (id: string) => !!project.manual[id]?.pinned;
  const setPinned = (list: string[], pinned: boolean) =>
    store.update((p) => {
      const manual = { ...p.manual };
      for (const id of list) {
        const pos = layout.pos.get(id);
        if (pinned) {
          if (pos) manual[id] = { ...placeAt(layout.scale, pos.own), lane: pos.ownLane ?? pos.lane, pinned: true, ...(pos.wrong?.kind === 'date' ? { offDate: true } : {}) };
        } else if (manual[id]) {
          if (p.view.autoLayout) delete manual[id];
          else {
            const { pinned: _, ...rest } = manual[id];
            manual[id] = rest;
          }
        }
      }
      return { ...p, manual };
    });

  const moveMany = (moves: Move[]) =>
    store.update((p) => {
      // at another place it is another mistake
      if (!freely) p = ops.withoutMeant(p, (x) => x.kind === 'place' && moves.some((m) => m.id === x.on[0]));
      if (freely) return { ...p, free: { ...p.free, ...Object.fromEntries(moves.map((m) => [m.id, freeSpot(m.x, m.y)])) } };
      return { ...p, manual: placesOfDrop(layout, p.manual, moves, { auto: p.view.autoLayout, align, axisHalf }) };
    });
  const putBack = (list: string[]) => store.update((p) => backToPlace(p, list));
  const backItem = (list: string[]): MenuItem[] => {
    const kinds = list.flatMap((id) => layout.pos.get(id)?.wrong?.kind ?? []);
    if (!kinds.length || !onTimeline) return [];
    return [{ label: kinds.every((k) => k === 'date') ? (kinds.length > 1 ? 'Back to their dates' : 'Back to its date') : kinds.length > 1 ? 'Back to their places' : 'Back to its place', onSelect: () => putBack(list), testId: 'cm-back' }];
  };

  // ---- clipboard
  const copy = async (list: string[], cut = false) => {
    const now = store.latest();
    const clip = now && copyEntries(now, list, posMap(), root);
    if (!clip) return;
    await api.writeClipboard(serializeClip(clip));
    if (cut) deleteMany(list);
    else toast(`Copied ${list.length === 1 ? '1 entry' : `${list.length} entries`}.`);
  };
  const readClip = async (): Promise<Clip | null> => {
    try {
      return parseClip(await api.readClipboard());
    } catch {
      return null;
    }
  };
  const paste = async (opts: { after?: string; at?: { x: number; lane: number; y?: number } }, given?: Clip | null) => {
    const clip = given ?? (await readClip());
    if (!clip) {
      toast('There is nothing to paste.');
      return;
    }
    // Pasting into another project: bring the background images along.
    const imageMap: Record<string, string | null> = {};
    if (clip.sourceRoot && clip.sourceRoot !== root) {
      for (const c of clip.entries)
        if (c.image && !(c.image in imageMap)) {
          try {
            imageMap[c.image] = await api.importImagePath(root, joinPath(clip.sourceRoot, c.image));
          } catch {
            imageMap[c.image] = null;
          }
        }
    }
    const r = change((p) => pasteClip(p, clip, { ...opts, placeAt: freely && opts.after ? undefined : (x) => placeAt(layout.scale, x), imageMap }));
    if (!r) return toast(`The paste was not finished, because “${project.name}” was closed while its pictures were copied.`, 'error');
    if (!r.ok) return toast(r.reason, 'error');
    setSelection(selectEntries(r.ids));
    if (r.skipped.length)
      toast(`Pasted, but ${r.skipped.length === 1 ? 'one connection was' : `${r.skipped.length} connections were`} left out: ${r.skipped[0]}`, 'error');
  };
  const freeRow = () => {
    const lanes = [...layout.pos.values()].map((p) => p.ownLane ?? p.lane);
    if (!lanes.length) return align === 'bottom' ? -1 : 0;
    return align === 'bottom' ? Math.min(...lanes) - 1 : Math.max(...lanes) + 1;
  };
  const duplicate = (list: string[]) => {
    const now = store.latest();
    const clip = now && copyEntries(now, list, posMap(), root);
    if (!clip) return;
    const at = posMap();
    const x = Math.min(...list.map((id) => at.get(id)?.x ?? 0));
    void paste({ at: { x, lane: freeRow(), ...(freely ? { y: below(list, clip) } : {}) } }, clip);
  };
  /** in free placement: the height of the leftmost card of a copy, so that all of it is below these cards */
  const below = (list: string[], clip: Clip) => {
    const ys = list.map((id) => (layout.pos.get(id)?.y ?? 0) + ROW_H);
    return Math.max(...(ys.length ? ys : [0])) - Math.min(...clip.entries.map((c) => c.dy ?? c.dlane * ROW_H));
  };
  const pasteAtWorld = async (w: { x: number; y: number } | null) => {
    const clip = await readClip();
    const row = w ? rowAt(layout, w.y - CARD_H / 2, align, axisHalf) : freeRow();
    const at = { x: w ? placeOfSpot(layout, w.x - CARD_W / 2, row) : 0, lane: row };
    void paste({ at: freely && clip ? { ...at, y: w ? w.y - CARD_H / 2 : below([...layout.pos.keys()], clip) } : at }, clip);
  };
  const pasteAfter = (id: string) => {
    const p = layout.pos.get(id);
    void paste({ after: id, at: p && freely ? { x: p.x + STEP_PX, lane: p.lane, y: p.y } : !project.view.autoLayout && p ? { x: placeAfter(layout, id), lane: p.ownLane ?? p.lane } : undefined });
  };

  // ---- view options
  const setAuto = (on: boolean) => {
    if (on) {
      store.update((p) => ({ ...p, view: { ...p.view, autoLayout: true } }));
      return;
    }
    store.update(arrangeByHand); // a card without a place of its own gets the one where auto-arrange put it
  };
  const rearrange = () =>
    store.update((p) => {
      if (freely) return arrangeFree(p, axisHalf, screen.current.fits);
      const { room: _, ...rest } = p; // the room on the line is worked out anew
      const auto = layoutOf(rest, { autoLayout: true, axisHalf }); // not as it is shown: these are saved
      const manual = { ...p.manual }; // a hidden card keeps its place
      for (const [id, q] of auto.pos) {
        // by the line that there will be, which can be another one than on the screen
        const spot: ManualPos = { ...placeAt(auto.scale, q.own), lane: q.lane };
        manual[id] = { ...spot, ...(p.manual[id]?.pinned ? { pinned: true } : {}), ...(q.wrong?.kind === 'date' ? { offDate: true } : {}) };
      }
      return { ...rest, manual };
    });
  /** Free placement on or off. The card nearest to the middle of the view stays where it is on the screen. */
  const setFreely = (on: boolean) => {
    const p = store.latest();
    if (!p) return;
    const next = keepPlaces(p, placeFreely(p, on), axisHalf, screen.current.fits);
    alignRef.current = on ? 'middle' : align;
    setViewport((v) => {
      const mid = { x: (canvas.current.w / 2 - v.x) / v.scale - CARD_W / 2, y: (canvas.current.h / 2 - v.y) / v.scale - CARD_H / 2 };
      const to = layoutFor(next, next.view.pxPerDay, next.view.autoLayout, axisHalf).pos;
      const far = ({ x, y }: { x: number; y: number }) => Math.hypot(x - mid.x, y - mid.y);
      const [near] = [...layout.pos].sort(([, a], [, b]) => far(a) - far(b));
      const q = near && to.get(near[0]);
      return q ? { ...v, x: v.x + (near[1].x - q.x) * v.scale, y: v.y + (near[1].y - q.y) * v.scale } : v;
    });
    store.update((q) => placeFreely(q, on));
  };
  const toggleLine = () =>
    store.update(
      (p) => {
        const { hideLine, ...view } = p.view;
        return { ...p, view: hideLine ? view : { ...view, hideLine: true } };
      },
      { noUndo: true },
    );
  const releaseAllPins = () =>
    store.update((p) => {
      const manual: Project['manual'] = {};
      for (const [id, m] of Object.entries(p.manual)) if (!m.pinned) manual[id] = m;
      return { ...p, manual };
    });
  /**
   * The line of years gets another scale, and the date at `cx` on the screen stays there. Otherwise the view moves along for that. In
   * free placement the cards stand still, so the line itself moves: this gives where it is then.
   */
  const holdDay = useCallback(
    (p: Project, from: LayoutResult['scale'], to: LayoutResult['scale'], cx: number) => {
      const lineWith = (x: number) => x - to.dayToX(from.xToDay(x - (p.view.lineAt ?? 0)));
      if (p.view.free) return lineWith((cx - newest.current.x) / newest.current.scale);
      setViewport((v) => ({ ...v, x: cx - to.dayToX(from.xToDay((cx - v.x) / v.scale)) * v.scale }));
      return p.view.lineAt === undefined ? undefined : lineWith(0); // so that it is still by the cards when free placement comes back
    },
    [setViewport],
  );
  /** Another view, at the same level. The view goes where a jump would: to the nearest card. */
  const setScaleMode = (mode: Project['view']['scaleMode']) => {
    const p = store.latest();
    if (!p) return;
    if (p.view.scaleMode !== mode) return zoomTo(p, mode, p.view.pxPerDay);
    // Compact stood in, and is what the writer wants now: nothing moves
    if (p.view.chosen) store.update((q) => ({ ...q, view: { ...q.view, chosen: undefined } }), { noUndo: true });
  };
  /** show every date in another calendar; the previous one is remembered for swapping back */
  const setViewCalendar = (id: string) =>
    store.update(
      (p) => (id === p.view.calendar || !p.calendars.some((c) => c.id === id) ? p : { ...p, view: { ...p.view, calendar: id, prevCalendar: p.view.calendar } }),
      { noUndo: true },
    );
  const swapCalendar = () => {
    const p = store.latest();
    if (!p || p.calendars.length < 2) return;
    const target = p.view.prevCalendar && p.view.prevCalendar !== p.view.calendar ? p.view.prevCalendar : p.calendars.find((c) => c.id !== p.view.calendar)!.id;
    setViewCalendar(target);
    toast(`Showing dates in ${p.calendars.find((c) => c.id === target)!.name}`);
  };
  const applyCalendarEdits = (calendars: CalendarDef[], matches: CalendarMatch[], view?: string) => {
    const p = store.latest();
    if (!p) return;
    const { project: next, report } = applyCalendars(p, calendars, matches);
    const withView = view && next.calendars.some((c) => c.id === view) ? { ...next, view: { ...next.view, calendar: view, prevCalendar: next.view.calendar !== view ? next.view.calendar : next.view.prevCalendar } } : next;
    store.update(() => withView);
    const n = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`;
    const notes: string[] = [];
    if (report.converted.length) notes.push(`${report.converted.length} date${report.converted.length === 1 ? ' was' : 's were'} rewritten in ${calendars[0].name}`);
    if (report.lostDates.length) notes.push(`${report.lostDates.length} entr${report.lostDates.length === 1 ? 'y has a date' : 'ies have dates'} that no longer fit the calendar`);
    if (report.backwards) notes.push(`${report.backwards} connection${report.backwards === 1 ? ' now runs' : 's now run'} backwards in time`);
    if (report.other) notes.push(`${n(report.other, 'other mistake', 'other mistakes')} came up`);
    if (report.noPlace.length) notes.push(`${n(report.noPlace.length, 'entry has', 'entries have')} no place until the faults in their calendar are repaired`);
    if (notes.length) toast(`Calendars saved. ${notes.join('; ')}.`, notes.length > (report.converted.length ? 1 : 0) ? 'error' : 'info');
  };
  const setAlign = (a: Project['view']['axisAlign']) => {
    if (!freely) alignRef.current = a;
    const H = canvas.current.h;
    if (!freely) setViewport((v) => ({ ...v, y: a === 'top' ? AXIS_EDGE : a === 'bottom' ? H - AXIS_EDGE : H / 2 }));
    store.update((p) => ({ ...p, view: { ...p.view, axisAlign: a } }), { noUndo: true });
  };
  /** the scales that there are at this zoom of the view, from the closest to the widest */
  const levelsOf = useCallback((p: Project) => {
    const sys = systemOf(p);
    return scalesOf(sys.engine(sys.pick(p.view.calendar))!, MIN_PX * newest.current.scale, MAX_PX * newest.current.scale);
  }, []);
  const onZoomTime = useCallback(
    (zoom: (pxPerDay: number) => number, at: { x: number; y: number }) => {
      const p = store.latest();
      if (!p) return;
      const v = newest.current;
      const px = limited(p) ? zoomStep(zoomInput(p, screen.current.fits), scaleAim(levelsOf(p).slice(-1)[0]) / v.scale, p.view.pxPerDay, zoom) : zoom(p.view.pxPerDay);
      if (limited(p) && px === p.view.pxPerDay) return; // as far out as there is something to see
      // the cards as they stand before and after: hidden entries and the room for undated ones count
      const half = screen.current.axisHalf;
      const from = layoutFor(p, p.view.pxPerDay, p.view.autoLayout, half);
      const to = layoutFor(p, px, p.view.autoLayout, half);
      const lineAt = holdDay(p, from.scale, to.scale, at.x);
      // A card that stands beside its date stays under the pointer. With the date held, zooming in would drive it out of the window.
      if (isSideBySide(from)) {
        const { w, h } = canvas.current;
        const away = (a: number, size: number, c: number) => Math.max(a - c, 0, c - a - size * v.scale);
        const [near] = [...from.pos].flatMap(([id, q]) => {
          const [x, y] = [q.x * v.scale + v.x, q.y * v.scale + v.y];
          const inView = x < w && x + CARD_W * v.scale > 0 && y < h && y + CARD_H * v.scale > 0;
          return inView ? [{ id, q, far: Math.hypot(away(x, CARD_W, at.x), away(y, CARD_H, at.y)) }] : [];
        }).sort((a, b) => a.far - b.far);
        if (near && Math.abs(near.q.x - near.q.own) > 0.5) setViewport({ ...v, x: v.x + (near.q.x - to.pos.get(near.id)!.x) * v.scale });
      }
      store.update((q) => withLine(q, px, lineAt), { noUndo: true });
    },
    [store, holdDay, layoutFor, setViewport, levelsOf],
  );

  /** the zoom through time at which a jump shows a scale */
  const zoomFor = (stop: ScaleStop) => Math.min(MAX_PX, Math.max(MIN_PX, scaleAim(stop) / newest.current.scale));
  /** Straight to a scale, in the view that the writer chose. */
  const jumpToScale = (stop: ScaleStop) => {
    const p = store.latest();
    if (p) zoomTo(p, chosenView(p.view), zoomFor(stop));
  };
  /**
   * Another zoom or view. The card nearest to the middle, in view or not, comes to the middle sideways, so that this never ends on an empty
   * stretch. Its height, and when Compact is shown instead of the `chosen` view: `core/onScreen.ts`. In free placement the cards stand
   * still, and the line holds the date at the middle.
   */
  const zoomTo = (p: Project, chosen: Project['view']['scaleMode'], px: number) => {
    const v = newest.current;
    const { w, h } = canvas.current;
    const made = new Map<string, { l: LayoutResult; half: number }>();
    const at = (mode: typeof chosen, zoom: number) => {
      const key = `${mode} ${zoom}`;
      if (!made.has(key)) {
        const next = { ...p, view: { ...p.view, scaleMode: mode } };
        const half = axisHalfAt(next, v.scale);
        made.set(key, { l: layoutFor(next, zoom, p.view.autoLayout, half, rowsFor(next, v.scale)), half });
      }
      return made.get(key)!;
    };
    /** where a jump lands that starts from this view, with the view at `from`; null without a card to go to */
    const jumpFrom = ({ pos }: LayoutResult, from: Viewport) => {
      const card = p.view.free ? undefined : nearestCard(pos, from, canvas.current);
      if (!card) return null;
      return (mode: typeof chosen, zoom: number) => {
        const { l, half } = at(mode, zoom);
        return landing(l.pos, card, pos.get(card)!.y, from.y, { w, h, scale: v.scale, align: p.view.axisAlign, edge: AXIS_EDGE, axisHalf: half });
      };
    };
    const shown = at(p.view.scaleMode, p.view.pxPerDay).l;
    const jump = jumpFrom(shown, v);
    const { mode, landing: to } = jump ? viewAt(chosen, (m) => jump(m, px)) : { mode: chosen, landing: null };
    // the date at the middle, for when there is no card to go to; it also keeps the line of free placement by the cards
    const lineAt = holdDay(p, shown.scale, at(mode, px).l.scale, w / 2);
    if (to) setViewport({ ...v, x: to.x, y: to.y });
    const instead = mode !== chosen && chosen !== 'compact' ? chosen : undefined;
    store.update((q) => ({ ...q, view: { ...withLine(q, px, lineAt).view, scaleMode: mode, chosen: instead } }), { noUndo: true });
    if (!instead || !to) return;
    // to every closer scale, as the next jump will go
    const next = jumpFrom(at(mode, px).l, { ...v, x: to.x, y: to.y })!;
    const from = fitsFrom(levelsOf(p).filter((stop) => zoomFor(stop) > px * 1.001), (stop) => !next(instead, zoomFor(stop)).cut.length);
    const name = instead === 'true' ? 'True scale' : 'Room for the lines';
    toast(`Compact stands in for ${name}, which would put cards out of sight at the top or bottom here. ${from ? `${name} fits at ${capital(from.name)} and closer.` : `${name} does not fit at a closer scale either.`}`, 'info', 7000);
  };
  /** the scales that can be jumped to; the one with the name `present` is shown now */
  const jumpItems = (p: Project, present: string): JumpItem[] =>
    levelsOf(p).map((stop) => ({
      label: capital(stop.name),
      checked: stop.name === present,
      testId: `jump-${stop.name}`,
      onSelect: () => jumpToScale(stop),
    }));
  const openScaleMenu = (present: string, client: { x: number; y: number }) => {
    const p = store.latest();
    if (!p) return;
    setMenu({
      ...client,
      items: [
        { header: 'Jump to a scale' },
        ...jumpItems(p, present),
        { separator: true },
        ...scaleItems(chosenView(p.view), setScaleMode, !!p.view.chosen),
      ],
    });
  };
  /** what the View menu of the toolbar shows, made anew each time the menu is drawn */
  const viewMenuItems = (): MenuItem[] => {
    const p = project;
    const sys = systemOf(p);
    const present = chooseTickScale(sys.engine(sys.pick(p.view.calendar))!, p.view.pxPerDay * newest.current.scale).description;
    return viewItems(
      {
        autoLayout: p.view.autoLayout,
        free: freely,
        hideLine: !!p.view.hideLine,
        scaleMode: chosenView(p.view),
        standsIn: !!p.view.chosen,
        align,
        hasDates: layout.hasDates,
        jumps: layout.hasDates && !noLine ? jumpItems(p, present) : [],
      },
      { setAuto, setFreely, toggleLine, setScaleMode, setAlign },
    );
  };

  /** the window with the versions of the project, or of one entry */
  const [history, setHistory] = useState<{ entry?: string } | null>(null);
  const openHistory = (entry?: string) => {
    store.handOver(); // the present in it is as it was just typed
    setHistory({ entry });
  };
  const [exporting, setExporting] = useState<ExportRequest | null>(null);
  const openExport = (request: ExportRequest) => {
    store.handOver(); // what was just typed goes into the file too
    setExporting(request);
  };

  // ---- adding scenes to a novel
  const [adding, setAdding] = useState<AddRequest | null>(null);
  const openAddScenes = (request: AddRequest) => {
    store.handOver(); // the window, and the scenes that go in, are as they were just typed
    setAdding(request);
  };
  /** The novel on the page takes scenes there, so that Ctrl+Z on the page takes them back. Any other gets them in the project. */
  const addToNovel = ({ novel, name, ids: list, at, skipped }: Addition) => {
    setAdding(null);
    const now = store.latest();
    if (!now) return;
    const onPage = inNovel && novel !== null && novel === shownNovel(now)?.id;
    if (onPage) {
      novelPage.current?.run((s) => addScenes(s, now, list, at).tr, true);
    } else {
      const id = novel ?? makeId('n');
      store.update((p) => {
        const novels = novel === null ? [...p.novels, { id, name, contents: [] }] : p.novels;
        const view = novel === null ? { ...p.view, workspace: { ...p.view.workspace, novel: id } } : p.view; // a new novel is the one to show
        return { ...p, view, novels: novels.map((n) => (n.id === id ? { ...n, contents: insertScenes(n.contents, list, at).contents } : n)) };
      });
    }
    toast(
      `${scenes(list.length)} added to “${name}”.${skipped ? ` ${skipped.toLocaleString()} ${skipped === 1 ? 'was' : 'were'} in it already.` : ''} ${kbd('Ctrl+Z')}${onPage || onTimeline ? '' : ' in the Timeline'} undoes it.`,
    );
  };
  const novelItems = (list: string[]): MenuItem[] => [
    { label: 'Add to novel…', onSelect: () => openAddScenes({ ticked: list }), testId: 'cm-add-to-novel' },
    ...(list.length === 1
      ? [{ label: 'Add everything that follows…', disabled: follow(project, list[0]).length < 2, onSelect: () => openAddScenes({ ticked: follow(project, list[0]) }), testId: 'cm-add-following' }]
      : []),
    { separator: true },
  ];

  // ---- context menus
  const typeRow = (list: string[]): MenuItem => ({
    title: 'Type',
    row: ENTRY_TYPES.map((t) => ({
      label: t.label,
      on: list.every((id) => project.entries[id]?.type === t.id),
      onSelect: () => apply((p) => setTypes(p, list, t.id)),
    })),
  });
  const pinItem = (list: string[]): MenuItem[] => {
    if (freely) return []; // it has no effect here
    const allPinned = list.every(isPinned);
    return [allPinned
      ? { label: 'Follow auto-arrange', onSelect: () => setPinned(list, false), testId: 'cm-follow' }
      : { label: 'Exclude from auto-arrange', onSelect: () => setPinned(list, true), testId: 'cm-exclude' }];
  };

  // ---- categories
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const askNewCategory = (list: string[] = []) =>
    setPrompt({
      title: list.length ? `New category for ${list.length === 1 ? `“${project.entries[list[0]]?.title}”` : `${list.length} entries`}` : 'New category',
      placeholder: 'e.g. Book One, Appendix, Side stories',
      onSubmit: (name) => refusal((p) => (list.length ? setCategory(p, list, name) : addCategory(p, name))),
    });
  const categoryItems = (list: string[]): MenuItem[] => {
    const current = list.length === 1 ? project.entries[list[0]]?.category : undefined;
    const items: MenuItem[] = [{ header: 'Category' }];
    for (const c of project.categories.slice(0, 10))
      items.push({ label: `${current === c ? '✓ ' : ''}${c}`, onSelect: () => apply((p) => setCategory(p, list, c)) });
    items.push({ label: 'New category…', onSelect: () => askNewCategory(list), testId: 'cm-new-category' });
    if (list.some((i) => project.entries[i]?.category)) items.push({ label: 'Back to its era (no category)', onSelect: () => apply((p) => setCategory(p, list, null)) });
    return items;
  };
  const renameEntryPrompt = (id: string) =>
    setPrompt({
      title: 'Rename entry',
      initial: project.entries[id]?.title ?? '',
      onSubmit: (name) => {
        renameEntry(id, name.trim() || 'Untitled');
        return null;
      },
    });

  /** The menu for one or more entries, shared by timeline cards, the entry list and tabs. */
  const entryMenuItems = (list: string[], clip: Clip | null, extra: MenuItem[] = []): MenuItem[] => {
    if (list.length > 1)
      return [
        { header: `${list.length} entries selected` },
        { label: 'Copy', hint: writing ? undefined : 'Ctrl+C', onSelect: () => void copy(list) },
        { label: 'Cut', hint: writing ? undefined : 'Ctrl+X', onSelect: () => void copy(list, true) },
        { label: 'Duplicate', hint: writing ? undefined : 'Ctrl+D', onSelect: () => duplicate(list) },
        { label: 'Export…', onSelect: () => openExport({ entries: list }), testId: 'cm-export' },
        { separator: true },
        ...novelItems(list),
        typeRow(list),
        ...backItem(list),
        ...pinItem(list),
        hideItem(list),
        { separator: true },
        ...categoryItems(list),
        { separator: true },
        { label: `Delete ${list.length} entries`, hint: writing ? undefined : 'Del', danger: true, onSelect: () => deleteMany(list), testId: 'cm-delete' },
      ];
    const id = list[0];
    const visible = VISIBLE_PANES[ws.layout];
    const openItems: MenuItem[] = writing
      ? [
          { label: 'Open', onSelect: () => openEntry(id), testId: 'cm-open' },
          ...(visible.length > 1 ? visible.map((i) => ({ label: `Open in pane ${i + 1}`, onSelect: () => openEntry(id, i), testId: `cm-open-pane-${i + 1}` })) : []),
          { label: 'Find on timeline', onSelect: () => showOnTimeline(id), testId: 'cm-show-timeline' },
          { label: 'Rename…', onSelect: () => renameEntryPrompt(id), testId: 'cm-rename' },
        ]
      : [
          { label: 'Open in writing view', hint: 'Enter', onSelect: () => openEntry(id), testId: 'cm-open' },
          { label: 'Edit details', onSelect: () => setFocusTitle((n) => n + 1) },
        ];
    return [
      ...extra,
      ...openItems,
      { separator: true },
      { label: 'Add next', hint: writing ? undefined : 'N', onSelect: () => next(id), testId: 'cm-next' },
      { label: 'Add branch', hint: writing ? undefined : 'B', onSelect: () => branch(id) },
      { label: 'Add parallel', hint: writing ? undefined : 'P', onSelect: () => parallel(id) },
      { separator: true },
      { label: 'Copy', hint: writing ? undefined : 'Ctrl+C', onSelect: () => void copy([id]), testId: 'cm-copy' },
      { label: 'Cut', hint: writing ? undefined : 'Ctrl+X', onSelect: () => void copy([id], true) },
      { label: 'Duplicate', hint: writing ? undefined : 'Ctrl+D', onSelect: () => duplicate([id]) },
      { label: 'Paste after this', disabled: !clip, onSelect: () => pasteAfter(id), testId: 'cm-paste-after' },
      { label: 'Export…', onSelect: () => openExport({ entries: [id] }), testId: 'cm-export' },
      { label: 'Earlier versions…', onSelect: () => openHistory(id), testId: 'cm-versions' },
      { separator: true },
      ...novelItems([id]),
      typeRow([id]),
      ...backItem([id]),
      ...pinItem([id]),
      hideItem([id]),
      { separator: true },
      ...categoryItems([id]),
      { separator: true },
      { label: 'Delete', hint: writing ? undefined : 'Del', danger: true, onSelect: () => deleteMany([id]), testId: 'cm-delete' },
    ];
  };

  // ---- writing view menus
  const closeTabs = (pane: number, keep: (id: string) => boolean) =>
    setWs((w) => {
      const panes = w.panes.map((q, i) => {
        if (i !== pane) return q;
        const tabs = q.tabs.filter(keep);
        return { tabs, active: q.active && tabs.includes(q.active) ? q.active : tabs[0] ?? null };
      });
      return { ...w, panes };
    });
  const openEntryMenu = async (id: string, client: { x: number; y: number }, tab?: { pane: number }) => {
    const clip = await readClip();
    const list = !tab && ids.includes(id) ? ids : [id];
    if (list !== ids) setSelection(selectEntries(list));
    const extra: MenuItem[] = tab
      ? [
          { label: 'Close tab', onSelect: () => closeTabs(tab.pane, (t) => t !== id), testId: 'cm-close-tab' },
          { label: 'Close other tabs', onSelect: () => closeTabs(tab.pane, (t) => t === id) },
          { label: 'Close all tabs in this pane', onSelect: () => closeTabs(tab.pane, () => false) },
          { separator: true },
        ]
      : [];
    setMenu({ x: client.x, y: client.y, items: entryMenuItems(list, clip, extra) });
  };
  const openGroupMenu = (g: Group, client: { x: number; y: number }) => {
    const items: MenuItem[] = [];
    if (g.category) {
      const name = g.category;
      const i = project.categories.indexOf(name);
      items.push(
        { header: name },
        {
          label: 'Rename category…',
          onSelect: () =>
            setPrompt({
              title: 'Rename category',
              initial: name,
              onSubmit: (n) => refusal((p) => renameCategory(p, name, n)),
            }),
          testId: 'cm-rename-category',
        },
        { label: 'Move up', disabled: i <= 0, onSelect: () => apply((p) => moveCategory(p, name, -1)) },
        { label: 'Move down', disabled: i < 0 || i >= project.categories.length - 1, onSelect: () => apply((p) => moveCategory(p, name, 1)) },
        { separator: true },
        { label: 'Delete category', danger: true, onSelect: () => apply((p) => deleteCategory(p, name)), testId: 'cm-delete-category' },
      );
    } else items.push({ header: g.label });
    items.push({ separator: true }, { label: 'New category…', onSelect: () => askNewCategory() });
    setMenu({ x: client.x, y: client.y, items });
  };

  const openContextMenu = async (target: ContextTarget, client: { x: number; y: number }, world: { x: number; y: number }) => {
    const clip = await readClip();
    let items: MenuItem[] = [];
    if (target.kind === 'entry') {
      const list = ids.includes(target.id) ? ids : [target.id];
      if (!ids.includes(target.id)) setSelection(selectEntries([target.id]));
      items = entryMenuItems(list, clip);
    } else if (target.kind === 'link') {
      const id = target.id;
      setSelection({ kind: 'link', id });
      items = [
        { label: 'Edit note', onSelect: () => setSelection({ kind: 'link', id }) },
        { label: 'Insert entry here', onSelect: () => apply((p) => insertOnLink(p, id), { select: true }), testId: 'cm-insert' },
        { separator: true },
        { label: 'Remove connection', danger: true, onSelect: () => apply((p) => ops.disconnect(p, id)) },
      ];
    } else {
      items = [
        { label: 'New entry here', onSelect: () => addAt(world.x - CARD_W / 2, world.y - CARD_H / 2), testId: 'cm-new' },
        { label: 'Paste here', hint: 'Ctrl+V', disabled: !clip, onSelect: () => pasteAtWorld(world), testId: 'cm-paste' },
        { separator: true },
        { label: 'Select all', hint: 'Ctrl+A', onSelect: () => setSelection(selectEntries(timelineView(project).visible)) },
        { label: 'Fit view', hint: 'F', onSelect: () => fit() },
      ];
      if (project.view.autoLayout && !freely && Object.values(project.manual).some((m) => m.pinned))
        items.push({ label: 'Return all cards to auto-arrange', onSelect: releaseAllPins });
    }
    setMenu({ x: client.x, y: client.y, items });
  };

  const closeProject = async () => {
    try {
      await store.close();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  // the macOS application menu
  useEffect(() => api.onMenuCommand((cmd) => {
    if (cmd === 'settings') setShowSettings(true);
    if (cmd === 'save') void store.save();
  }));

  const openProjectMenu = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({
      x: r.right - 220,
      y: r.bottom + 4,
      items: [
        { label: 'Calendars…', onSelect: () => setCalendarsOpen(''), testId: 'pm-calendars' },
        { label: 'Tag types…', onSelect: () => setTagTypesOpen(true), testId: 'pm-tag-types' },
        {
          label: 'Point tags at matching entries',
          onSelect: () => {
            const p = store.latest();
            if (!p) return;
            const r = linkMatchingTags(p);
            if (r.linked) store.update(() => r.project);
            toast(
              r.linked
                ? `${r.linked} tag${r.linked === 1 ? '' : 's'} now point at the entry with that name. ${kbd('Ctrl+Z')} undoes it.`
                : 'No unlinked tag names exactly one entry.',
            );
          },
          testId: 'pm-link-tags',
        },
        { separator: true },
        { label: 'Version history…', onSelect: () => openHistory(), testId: 'pm-history' },
        { label: 'Export…', onSelect: () => openExport({ entries: ids }), testId: 'pm-export' },
        { label: 'Show project folder', onSelect: () => void api.showFolder(root) },
        { separator: true },
        { label: 'Close project', onSelect: () => void closeProject(), testId: 'close-project' },
      ],
    });
  };

  // ---- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable="true"]');
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 's') {
        e.preventDefault();
        void store.save();
        return;
      }
      if (mod && e.shiftKey && k === 'f') {
        e.preventDefault();
        if (focusMode) exitFocus();
        else enterFocus();
        return;
      }
      if (focusMode && e.key === 'Escape') {
        e.preventDefault();
        exitFocus();
        return;
      }
      if (mod && e.shiftKey && k === 'c') {
        e.preventDefault();
        swapCalendar();
        return;
      }
      if (calendarsOpen !== null) return;
      if (mod && (k === '1' || k === '2' || k === '3')) {
        e.preventDefault();
        setMode(k === '1' ? 'timeline' : k === '2' ? 'write' : 'novel');
        return;
      }
      if (typing || writing) return;
      if (inNovel) {
        // the focus is beside the page: undo, redo and a new scene still work, the keys of the timeline don't
        const undo = mod && k === 'z' && !e.shiftKey;
        const redo = mod && (k === 'y' || (k === 'z' && e.shiftKey));
        const scene = mod && e.shiftKey && e.key === 'Enter';
        if (!undo && !redo && !scene) return;
        e.preventDefault();
        if (scene) novelPage.current?.run(newScene, true);
        else if (undo) novelPage.current?.undo();
        else novelPage.current?.redo();
        return;
      }
      if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && k === 'y') return e.preventDefault(), store.redo();
      if (mod && k === 'a') return e.preventDefault(), setSelection(selectEntries(timelineView(project).visible));
      if (mod && k === 'c' && ids.length) return e.preventDefault(), void copy(ids);
      if (mod && k === 'x' && ids.length) return e.preventDefault(), void copy(ids, true);
      if (mod && k === 'd' && ids.length) return e.preventDefault(), duplicate(ids);
      if (mod && k === 'v') return e.preventDefault(), pasteAtWorld(pointerWorld.current);
      if (mod || e.altKey) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (ids.length) {
          e.preventDefault();
          deleteMany(ids);
        } else if (selection?.kind === 'link') {
          e.preventDefault();
          apply((p) => ops.disconnect(p, selection.id));
        }
        return;
      }
      if (ids.length === 1) {
        const id = ids[0];
        if (k === 'n') return e.preventDefault(), next(id);
        if (k === 'b') return e.preventDefault(), branch(id);
        if (k === 'p') return e.preventDefault(), parallel(id);
        if (e.key === 'Enter') return e.preventDefault(), openEntry(id);
      }
      if (k === 'h' && ids.length && !mod) return e.preventDefault(), setHidden(ids, !ids.every((id) => project.entries[id]?.hidden));
      if (e.key === 'Escape') setSelection(null);
      if (k === 'f') fit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const layoutIcon: Record<PaneLayout, string> = { single: '▢', columns: '◫', rows: '⊟', grid: '⊞' };
  const layoutName: Record<PaneLayout, string> = { single: 'One pane', columns: 'Side by side', rows: 'Stacked', grid: 'Four panes' };

  const linkApi: LinkApi = {
    project,
    createEntry: (title, type) => {
      const r = change((p) => ops.addEntry(p, title, type));
      return r?.ok ? r.id ?? null : null;
    },
    openEntry: (id, o) => (o?.beside ? openBeside(id) : openEntry(id)),
    changeBody,
    rename: renameEntry,
    findOnTimeline: showOnTimeline,
    dateOf: (id) => {
      const e = project.entries[id];
      return (e && shownDate(systemOf(project), project.view.calendar, e.tags)?.text) || '';
    },
    onHandOver: store.onHandOver,
    pass: store.pass,
    onReplaced: store.onReplaced,
  };

  return (
    <LinkContext.Provider value={linkApi}>
    <div className={`app ${focusMode ? 'focus-mode' : ''} ${focusMode && settings.focusDim ? 'focus-dim' : ''}`}>
      <header className="toolbar">
        <div className="brand">Polychronicon</div>
        <div className="segmented small-seg mode-switch" title={kbd("Ctrl+1 / Ctrl+2 / Ctrl+3")}>
          <button className={onTimeline ? 'on' : ''} onClick={() => setMode('timeline')} data-testid="mode-timeline">Timeline</button>
          <button className={writing ? 'on' : ''} onClick={() => setMode('write')} data-testid="mode-write">Write</button>
          <button className={inNovel ? 'on' : ''} onClick={() => setMode('novel')} data-testid="mode-novel">Novel</button>
        </div>
        {onTimeline ? (
          <>
            <div className="project-name" title={root}>{project.name}</div>
            <div className="tb-group">
              <button onClick={addFloating} title="Add an unconnected entry" data-testid="add-entry">+ Entry</button>
              <button onClick={store.undo} disabled={!store.canUndo} title={kbd("Undo (Ctrl+Z)")}>Undo</button>
              <button onClick={store.redo} disabled={!store.canRedo} title={kbd("Redo (Ctrl+Shift+Z)")}>Redo</button>
            </div>
            <div className="tb-group">
              <ViewMenu items={viewMenuItems} />
              {(freely || !project.view.autoLayout) && <button onClick={rearrange} title="Put every card back where auto-arrange would">Re-arrange</button>}
              <button onClick={() => fit()} title="Fit everything in view (F)">Fit</button>
            </div>
            <div className="tb-group">
              <button
                className={ws.timelineList ? 'on-btn' : ''}
                onClick={() => setWs({ ...ws, timelineList: !ws.timelineList })}
                title="List of every entry, including the ones hidden from the timeline"
                data-testid="toggle-entry-list"
              >
                Entries{Object.values(project.entries).some((e) => e.hidden) ? ` (${Object.values(project.entries).filter((e) => e.hidden).length} hidden)` : ''}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* the key: its buttons would keep looking at the editor before, until something is typed */}
            <FormatBar key={activeEditor?.instanceId} editor={activeEditor} />
            <div className="tb-group">
              {writing && (
                <div className="segmented small-seg layout-picker">
                  {(['single', 'columns', 'rows', 'grid'] as const).map((l) => (
                    <button key={l} className={ws.layout === l ? 'on' : ''} title={layoutName[l]} onClick={() => setLayout(l)} data-testid={`layout-${l}`}>
                      {layoutIcon[l]}
                    </button>
                  ))}
                </div>
              )}
              <button className={ws.sidebar ? 'on-btn' : ''} onClick={() => setWs({ ...ws, sidebar: !ws.sidebar })} title={writing ? 'Entry list' : 'Chapters and scenes'} data-testid="toggle-list">List</button>
              <button className={ws.details ? 'on-btn' : ''} onClick={() => setWs({ ...ws, details: !ws.details })} title="Details panel" data-testid="toggle-details">Details</button>
              <button onClick={enterFocus} disabled={inNovel && !project.novels.length} title={kbd("Focus mode (Ctrl+Shift+F)")} data-testid="focus-btn">Focus</button>
            </div>
          </>
        )}
        <div className="tb-end">
          <MistakesButton signs={signs} open={mistakesOpen} onClick={() => setMistakesOpen((o) => !o)} />
          {project.calendars.length > 1 && (
            <div className="tb-group cal-switch" title={kbd("Show every date in this calendar (Ctrl+Shift+C swaps back)")}>
              <select value={project.view.calendar} onChange={(e) => setViewCalendar(e.target.value)} data-testid="view-calendar">
                {project.calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button onClick={swapCalendar} title={kbd("Swap to the calendar viewed before (Ctrl+Shift+C)")} data-testid="swap-calendar">
                ⇄
              </button>
            </div>
          )}
          <div className="tb-group">
            <button onClick={() => setShowSettings((s) => !s)} data-testid="settings-btn">Settings</button>
            <button onClick={openProjectMenu} data-testid="project-menu">Project ▾</button>
          </div>
          <SaveBadge state={store.saveState} error={store.saveError} every={settings.autosaveMinutes} onSave={() => void store.save()} />
        </div>
      </header>
      <div className="main">
        {onTimeline && ws.timelineList && (
          <TimelineEntryList
            project={project}
            order={order}
            signs={signs}
            selected={new Set(selectedIds(selection))}
            onSelect={selectInList}
            onPick={(id) => {
              if (project.entries[id]?.hidden) setSelection(selectEntries([id]));
              else showOnTimeline(id);
            }}
            onSetHidden={setHidden}
            onEntryMenu={(id, c) => void openEntryMenu(id, c)}
            onClose={() => setWs({ ...ws, timelineList: false })}
          />
        )}
        {onTimeline ? (
          <Timeline
            root={root}
            project={project}
            layout={layout}
            viewport={viewport}
            setViewport={setViewport}
            selection={selection}
            signs={signs}
            settings={settings}
            axisHalf={axisHalf}
            onSelect={setSelection}
            onOpen={(id) => openEntry(id)}
            onConnect={(s, t) => apply((p) => ops.connect(p, s, t))}
            onPutBetween={(link, id) => apply((p) => ops.putBetween(p, link, id))}
            onMoveMany={moveMany}
            onZoomTime={onZoomTime}
            onScaleMenu={openScaleMenu}
            onCreateAt={addAt}
            onCreateFromDrop={createFromDrop}
            onContextMenu={(t, c, w) => void openContextMenu(t, c, w)}
            onPointerWorld={(w) => (pointerWorld.current = w)}
            onResize={(s) => {
              // a toolbar that gets or loses a row, as a new sign can make it do at any time, moves nothing on the screen
              const by = (canvas.current.top ?? s.top) - s.top;
              canvas.current = s;
              setHeight(s.h);
              setViewport((v) => (by ? { ...v, y: v.y + by } : v));
            }}
            onEditLinkNote={(id, note) => apply((p) => ops.setLinkNote(p, id, note))}
            onDeleteLink={(id) => apply((p) => ops.disconnect(p, id))}
            onHint={hint}
          />
        ) : inNovel ? (
          <NovelView
            project={project}
            ws={ws}
            settings={settings}
            focusMode={focusMode}
            sessionDelta={projectWords - (sessionStart.current ?? projectWords)}
            projectWords={projectWords}
            wordsOf={wordsOf}
            page={novelPage}
            onUpdate={store.update}
            onHandOver={store.handOver}
            restored={store.restored}
            onEditor={setActiveEditor}
            onScene={showWritten}
            onPlace={keepPlace}
            onMenu={setMenu}
            onAddScenes={(at) => openAddScenes({ ticked: [], at })}
            onExport={(novel) => openExport({ novel })}
            onAskName={(title, initial, onName) =>
              setPrompt({
                title,
                initial,
                onSubmit: (name) => {
                  if (!name.trim()) return 'A novel needs a name.';
                  onName(name.trim());
                  return null;
                },
              })
            }
            onMessage={toast}
            onRefused={() => hint('novel-border', 'That isn’t possible here. Text goes into a scene, and scenes stay apart. “+ Scene” starts a new one.')}
          />
        ) : (
          <WritingView
            project={project}
            ws={ws}
            order={order}
            signs={signs}
            settings={settings}
            focusMode={focusMode}
            sessionDelta={projectWords - (sessionStart.current ?? projectWords)}
            projectWords={projectWords}
            wordsOf={wordsOf}
            selected={new Set(ids)}
            onWorkspace={setWs}
            onOpen={openEntry}
            onSelect={selectInList}
            onChangeBody={changeBody}
            onRename={renameEntry}
            onWriting={(ed, pane) => {
              if (ed !== activeEditor) setActiveEditor(ed);
              const w = store.latest()?.view.workspace;
              if (!w) return;
              const id = w.panes[pane].active;
              if (w.focused !== pane) setWs((now) => ({ ...now, focused: pane }));
              if (id) showWritten(id);
            }}
            onShowOnTimeline={showOnTimeline}
            onNewEntry={newEntryInPane}
            onEntryMenu={(id, c, tab) => void openEntryMenu(id, c, tab)}
            onGroupMenu={openGroupMenu}
            onSetCategory={(list, cat) => apply((p) => setCategory(p, list, cat))}
            onNewCategory={() => askNewCategory()}
          />
        )}
        {mistakesOpen && !focusMode && (
          <MistakesList project={project} signs={signs} order={order} onGo={goToMistake} onMeant={onMeant} onClose={() => setMistakesOpen(false)} />
        )}
        {(onTimeline || (ws.details && !focusMode)) && (
          <Inspector
            root={root}
            project={project}
            signs={signsNow}
            onMeant={onMeant}
            selection={selection}
            focusTitleToken={focusTitle}
            onTitleFocused={() => setFocusTitle(0)}
            writing={writing}
            inNovel={inNovel}
            wordsOf={wordsOf}
            projectWords={projectWords}
            onOpenWriting={(id) => openEntry(id)}
            onSelect={setSelection}
            onRename={renameEntry}
            onPatch={(id, patch) => apply((p) => ops.updateEntry(p, id, patch))}
            onSetTags={setTags}
            onTypingDate={typingDate}
            onAddTagType={(name) => store.update((p) => (p.tagTypes.includes(name) ? p : { ...p, tagTypes: [...p.tagTypes, name] }))}
            onNext={next}
            onBranch={branch}
            onParallel={parallel}
            onDelete={(id) => deleteMany([id])}
            onDeleteMany={deleteMany}
            onCopy={(list) => void copy(list)}
            onCut={(list) => void copy(list, true)}
            onDuplicate={duplicate}
            onSetType={(list, t) => apply((p) => setTypes(p, list, t))}
            onSetCategory={(list, cat) => apply((p) => setCategory(p, list, cat))}
            onNewCategory={(list) => askNewCategory(list)}
            isPinned={isPinned}
            onSetPinned={setPinned}
            onPutBack={(id) => putBack([id])}
            onSetHidden={setHidden}
            onLinkNote={(id, note) => apply((p) => ops.setLinkNote(p, id, note), { coalesce: `note:${id}` })}
            onDeleteLink={(id) => apply((p) => ops.disconnect(p, id))}
            onInsertOnLink={(id) => apply((p) => insertOnLink(p, id), { select: true })}
            onRenameProject={(name) => store.update((p) => ({ ...p, name }), { coalesce: 'project-name' })}
            onOpenCalendars={() => setCalendarsOpen('')}
            onOpenTagTypes={() => setTagTypesOpen(true)}
            onUpdateProject={(fn) => store.update(fn)}
            onError={(m) => toast(m, 'error')}
          />
        )}
        {showSettings && <SettingsPanel settings={settings} update={updateSettings} onClose={() => setShowSettings(false)} />}
      </div>
      {calendarsOpen !== null && (
        <CalendarEditor
          project={project}
          initial={calendarsOpen || undefined}
          onLeaving={store.onLeaving}
          onApply={(cals, matches, view) => {
            applyCalendarEdits(cals, matches, view);
            setCalendarsOpen(null);
          }}
          onClose={() => setCalendarsOpen(null)}
        />
      )}
      {tagTypesOpen && <TagTypeManager project={project} onChange={(fn) => store.update(fn)} onClose={() => setTagTypesOpen(false)} />}
      {adding && (
        <AddScenes project={project} order={order} signs={signs} request={adding} onAdd={addToNovel} onClose={() => setAdding(null)} onClosed={() => novelPage.current?.focus()} />
      )}
      {exporting && <ExportWindow project={project} order={order} request={exporting} onDone={toast} onError={(m) => toast(m, 'error')} onClose={() => setExporting(null)} />}
      {history && <HistoryWindow root={root} project={store.latest() ?? project} store={store} entry={history.entry} onDone={toast} onError={(m) => toast(m, 'error')} onClose={() => setHistory(null)} />}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {prompt && <PromptDialog {...prompt} onClose={() => setPrompt(null)} />}
    </div>
    </LinkContext.Provider>
  );
}

interface PromptState {
  title: string;
  initial?: string;
  placeholder?: string;
  /** return an error message to keep the dialog open, or null when done */
  onSubmit: (value: string) => string | null;
}

function PromptDialog({ title, initial, placeholder, onSubmit, onClose }: PromptState & { onClose: () => void }) {
  const [value, setValue] = useState(initial ?? '');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const err = onSubmit(value);
    if (err) setError(err);
    else onClose();
  };
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" data-testid="prompt-dialog">
        <div className="modal-title">{title}</div>
        <input
          autoFocus
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') submit();
            if (e.key === 'Escape') onClose();
          }}
          data-testid="prompt-input"
        />
        {error && <p className="error small">{error}</p>}
        <div className="modal-actions">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={submit} data-testid="prompt-ok">
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsPanel({ settings, update, onClose }: { settings: Settings; update: (p: Partial<Settings>) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest('[data-testid=settings-btn]')) onClose();
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [onClose]);
  return (
    <div className="settings-panel" ref={ref} data-testid="settings-panel">
      <div className="field-label">Timeline</div>
      <label className="setting">
        <input type="checkbox" checked={settings.dropToCreate} onChange={(e) => update({ dropToCreate: e.target.checked })} data-testid="set-drop-create" />
        <span>
          <b>Create from a dropped connection</b>
          <small>Dropping a connection on empty space asks for a new entry there. Right-click while dragging to cancel the line.</small>
        </span>
      </label>
      <div className="setting">
        <span>
          <b>Dragging empty space</b>
          <small>The other action is on Shift+drag. The middle mouse button always pans.</small>
        </span>
      </div>
      <div className="segmented">
        <button className={settings.emptyDrag === 'pan' ? 'on' : ''} onClick={() => update({ emptyDrag: 'pan' })}>Moves the view</button>
        <button className={settings.emptyDrag === 'select' ? 'on' : ''} onClick={() => update({ emptyDrag: 'select' })} data-testid="set-drag-select">Selects cards</button>
      </div>

      <div className="field-label">Saving</div>
      <div className="setting">
        <span>
          <b>Autosave</b>
          <small>
            {kbd('Ctrl+S')} always saves straight away. With an interval, closing saves too, but a crash can lose up to that much work. With autosave off, nothing is saved until you press {kbd('Ctrl+S')}, and closing asks whether to save.
          </small>
        </span>
      </div>
      <div className="segmented autosave-seg">
        {([0, 5, 10, 15, 30, -1] as const).map((m) => (
          <button key={m} className={settings.autosaveMinutes === m ? 'on' : ''} onClick={() => update({ autosaveMinutes: m })} data-testid={`autosave-${m < 0 ? 'off' : m}`}>
            {m === 0 ? 'Every change' : m < 0 ? 'Off' : `${m} min`}
          </button>
        ))}
      </div>

      <div className="field-label">Writing</div>
      <div className="setting-row">
        <span>Font</span>
        <div className="segmented">
          <button className={settings.editorFont === 'serif' ? 'on' : ''} onClick={() => update({ editorFont: 'serif' })}>Serif</button>
          <button className={settings.editorFont === 'sans' ? 'on' : ''} onClick={() => update({ editorFont: 'sans' })}>Sans</button>
        </div>
      </div>
      <div className="setting-row">
        <span>Size</span>
        <div className="stepper">
          <button onClick={() => update({ editorSize: Math.max(13, settings.editorSize - 1) })}>−</button>
          <span data-testid="font-size">{settings.editorSize}px</span>
          <button onClick={() => update({ editorSize: Math.min(28, settings.editorSize + 1) })}>+</button>
        </div>
      </div>
      <div className="setting-row">
        <span>Line width</span>
        <div className="segmented">
          {(['narrow', 'medium', 'wide'] as const).map((w) => (
            <button key={w} className={settings.lineWidth === w ? 'on' : ''} onClick={() => update({ lineWidth: w })}>
              {w[0].toUpperCase() + w.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <div className="setting-row" title="Between the scenes of a novel. A line shows the title while the mouse is over it.">
        <span>Scene borders</span>
        <div className="segmented">
          <button className={settings.sceneBorder === 'line' ? 'on' : ''} onClick={() => update({ sceneBorder: 'line' })} data-testid="border-line">Line</button>
          <button className={settings.sceneBorder === 'title' ? 'on' : ''} onClick={() => update({ sceneBorder: 'title' })} data-testid="border-title">Title</button>
        </div>
      </div>
      <label className="setting">
        <input type="checkbox" checked={settings.focusFullscreen} onChange={(e) => update({ focusFullscreen: e.target.checked })} />
        <span><b>Focus mode fills the screen</b></span>
      </label>
      <label className="setting">
        <input type="checkbox" checked={settings.focusDim} onChange={(e) => update({ focusDim: e.target.checked })} />
        <span><b>Dim all but the current paragraph</b><small>In focus mode.</small></span>
      </label>
      <label className="setting">
        <input type="checkbox" checked={settings.typewriter} onChange={(e) => update({ typewriter: e.target.checked })} />
        <span><b>Typewriter scrolling</b><small>In focus mode, keeps the line you’re writing at the same height.</small></span>
      </label>
      <p className="muted small">Settings apply to every project.</p>
    </div>
  );
}

function SaveBadge({ state, error, every, onSave }: { state: string; error: string | null; every: number; onSave: () => void }) {
  const label = state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : state === 'pending' ? 'Unsaved' : 'Save failed';
  const how = every < 0 ? 'Autosave is off.' : every ? `Autosaves every ${every} minutes.` : 'Saves automatically after each change.';
  return (
    <button className={`save-badge ${state}`} title={error ?? `${how} Click or press ${kbd('Ctrl+S')} to save now.`} onClick={onSave} data-testid="save-state">
      {label}
    </button>
  );
}
