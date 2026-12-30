import type { Editor } from '@tiptap/react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { GROUP_MODES, type Group, groupEntries } from '../core/categories';
import { systemOf } from '../core/cal/system';
import { shownDate } from '../core/cal/dateLabel';
import type { Signs } from '../core/mistakes';
import { SignOf } from './Mistakes';
import { minutesToRead, wordsInMarkdown } from '../core/markdown';
import { type Entry, type Project, VISIBLE_PANES, type WorkspaceState } from '../core/model';
import { type Counts, RichEditor } from './editor/RichEditor';
import { isAdditive, kbd } from './platform';
import type { Settings } from './settings';

const DRAG_TYPE = 'application/x-polychronicon-entry';

interface Props {
  project: Project;
  ws: WorkspaceState;
  order: string[];
  signs: Signs;
  settings: Settings;
  focusMode: boolean;
  sessionDelta: number;
  projectWords: number;
  wordsOf: (id: string) => number;
  selected: Set<string>;
  onWorkspace: (ws: WorkspaceState) => void;
  onOpen: (id: string, pane?: number) => void;
  /** Ctrl or Shift+click on row `i` of the list */
  onSelect: (e: React.MouseEvent, rows: string[], i: number) => void;
  onChangeBody: (id: string, md: string) => void;
  onRename: (id: string, title: string) => void;
  /** the writer is at work in the text of this pane */
  onWriting: (editor: Editor, pane: number) => void;
  onShowOnTimeline: (id: string) => void;
  onNewEntry: (pane: number) => void;
  onEntryMenu: (id: string, client: { x: number; y: number }, tab?: { pane: number }) => void;
  onGroupMenu: (g: Group, client: { x: number; y: number }) => void;
  onSetCategory: (ids: string[], category: string | null) => void;
  onNewCategory: () => void;
}

export function WritingView(props: Props) {
  const { ws, project } = props;
  const visible = VISIBLE_PANES[ws.layout];
  const host = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState<{ x: number; y: number } | null>(null);
  const ratios = split ?? ws.split;

  const setFocused = (i: number) => {
    if (ws.focused !== i) props.onWorkspace({ ...ws, focused: i });
  };

  // Dragging a divider between panes.
  const startDrag = (axis: 'x' | 'y') => (e: React.PointerEvent) => {
    e.preventDefault();
    const box = host.current!.getBoundingClientRect();
    let cur = { ...ws.split };
    const move = (ev: PointerEvent) => {
      const r = axis === 'x' ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height;
      cur = { ...cur, [axis]: Math.min(0.85, Math.max(0.15, r)) };
      setSplit(cur);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setSplit(null);
      props.onWorkspace({ ...ws, split: cur });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const closeTab = (pane: number, id: string) => {
    const panes = ws.panes.map((p, i) => {
      if (i !== pane) return p;
      const idx = p.tabs.indexOf(id);
      const tabs = p.tabs.filter((t) => t !== id);
      const active = p.active === id ? tabs[Math.min(idx, tabs.length - 1)] ?? null : p.active;
      return { tabs, active };
    });
    props.onWorkspace({ ...ws, panes });
  };
  const activate = (pane: number, id: string) => {
    const panes = ws.panes.map((p, i) => (i === pane ? { ...p, active: id } : p));
    props.onWorkspace({ ...ws, panes, focused: pane });
    props.onOpen(id, pane);
  };
  const dropInto = (pane: number, e: React.DragEvent) => {
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    if (!raw) return;
    e.preventDefault();
    const { id, from } = JSON.parse(raw) as { id: string; from?: number };
    if (!project.entries[id]) return;
    let panes = ws.panes;
    if (from !== undefined && from !== pane) {
      panes = panes.map((p, i) => {
        if (i !== from) return p;
        const tabs = p.tabs.filter((t) => t !== id);
        return { tabs, active: p.active === id ? tabs[0] ?? null : p.active };
      });
    }
    panes = panes.map((p, i) => (i === pane ? { tabs: p.tabs.includes(id) ? p.tabs : [...p.tabs, id], active: id } : p));
    props.onWorkspace({ ...ws, panes, focused: pane });
    props.onOpen(id, pane);
  };

  const gridStyle: React.CSSProperties =
    ws.layout === 'columns'
      ? { gridTemplateColumns: `${ratios.x}fr 6px ${1 - ratios.x}fr`, gridTemplateRows: '1fr' }
      : ws.layout === 'rows'
        ? { gridTemplateRows: `${ratios.y}fr 6px ${1 - ratios.y}fr`, gridTemplateColumns: '1fr' }
        : ws.layout === 'grid'
          ? { gridTemplateColumns: `${ratios.x}fr 6px ${1 - ratios.x}fr`, gridTemplateRows: `${ratios.y}fr 6px ${1 - ratios.y}fr` }
          : { gridTemplateColumns: '1fr', gridTemplateRows: '1fr' };

  // Grid cell positions for panes and gutters.
  const cell = (i: number): React.CSSProperties => {
    if (ws.layout === 'columns') return { gridColumn: i === 0 ? 1 : 3, gridRow: 1 };
    if (ws.layout === 'rows') return { gridRow: i === 0 ? 1 : 3, gridColumn: 1 };
    if (ws.layout === 'grid') return { gridColumn: i % 2 === 0 ? 1 : 3, gridRow: i < 2 ? 1 : 3 };
    return {};
  };

  return (
    <div className="writing">
      {ws.sidebar && !props.focusMode && (
        <EntryList
          signs={props.signs}
          project={project}
          order={props.order}
          ws={ws}
          wordsOf={props.wordsOf}
          selected={props.selected}
          onOpen={(id) => props.onOpen(id)}
          onSelect={props.onSelect}
          onWorkspace={props.onWorkspace}
          onEntryMenu={props.onEntryMenu}
          onGroupMenu={props.onGroupMenu}
          onSetCategory={props.onSetCategory}
          onNewCategory={props.onNewCategory}
        />
      )}
      <div className={`panes layout-${ws.layout}`} style={gridStyle} ref={host}>
        {visible.map((i) => (
          <Pane
            key={i}
            index={i}
            style={cell(i)}
            focused={ws.focused === i}
            focusMode={props.focusMode}
            project={project}
            tabs={ws.panes[i].tabs.filter((id) => project.entries[id])}
            active={ws.panes[i].active && project.entries[ws.panes[i].active!] ? ws.panes[i].active : null}
            settings={props.settings}
            sessionDelta={props.sessionDelta}
            projectWords={props.projectWords}
            onFocusPane={() => setFocused(i)}
            onActivate={(id) => activate(i, id)}
            onClose={(id) => closeTab(i, id)}
            onDrop={(e) => dropInto(i, e)}
            onChangeBody={props.onChangeBody}
            onRename={props.onRename}
            onWriting={(ed) => props.onWriting(ed, i)}
            onShowOnTimeline={props.onShowOnTimeline}
            onNewEntry={() => props.onNewEntry(i)}
            onTabMenu={(id, c) => props.onEntryMenu(id, c, { pane: i })}
          />
        ))}
        {(ws.layout === 'columns' || ws.layout === 'grid') && (
          <div className="gutter gutter-x" style={{ gridColumn: 2, gridRow: '1 / -1' }} onPointerDown={startDrag('x')} />
        )}
        {(ws.layout === 'rows' || ws.layout === 'grid') && (
          <div className="gutter gutter-y" style={{ gridRow: 2, gridColumn: '1 / -1' }} onPointerDown={startDrag('y')} />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- entry list

function EntryList(props: {
  project: Project;
  order: string[];
  signs: Signs;
  ws: WorkspaceState;
  wordsOf: (id: string) => number;
  selected: Set<string>;
  onOpen: (id: string) => void;
  onSelect: (e: React.MouseEvent, rows: string[], i: number) => void;
  onWorkspace: (ws: WorkspaceState) => void;
  onEntryMenu: (id: string, client: { x: number; y: number }) => void;
  onGroupMenu: (g: Group, client: { x: number; y: number }) => void;
  onSetCategory: (ids: string[], category: string | null) => void;
  onNewCategory: () => void;
}) {
  const { project, order, ws, wordsOf } = props;
  const [q, setQ] = useState('');
  const [dropKey, setDropKey] = useState<string | null>(null);
  const open = new Set(VISIBLE_PANES[ws.layout].flatMap((i) => ws.panes[i].tabs));
  const mode = ws.listGroup;
  const groups = useMemo(() => groupEntries(project, order, mode), [project, order, mode]);
  const needle = q.trim().toLowerCase();
  const matches = (e: Entry) => !needle || e.title.toLowerCase().includes(needle);
  const collapsed = new Set(ws.collapsed);
  const toggle = (key: string) =>
    props.onWorkspace({ ...ws, collapsed: collapsed.has(key) ? ws.collapsed.filter((k) => k !== key) : [...ws.collapsed, key] });
  const canDrop = (g: Group) => mode === 'category' && (g.category !== undefined || g.eraFallback);
  const itemsOf = (g: Group) => g.ids.map((id) => project.entries[id]).filter((e): e is Entry => !!e && matches(e));
  const isCollapsed = (g: Group) => collapsed.has(g.key) && !needle;
  /** the rows as they are on screen; with tags, an entry can have several */
  const rows = groups.flatMap((g) => (isCollapsed(g) ? [] : itemsOf(g).map((e) => e.id)));
  let row = 0;
  const tagModes = project.tagTypes.map((t) => ({ id: `tag:${t}`, label: `Tag: ${t}` }));

  return (
    <aside className="entry-list" data-testid="entry-list">
      <div className="entry-list-head">
        <input className="entry-search" placeholder="Find entry…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="entry-group-row">
          <label className="muted small" htmlFor="group-by">Group</label>
          <select id="group-by" value={mode} onChange={(e) => props.onWorkspace({ ...ws, listGroup: e.target.value })} data-testid="group-by">
            {[...GROUP_MODES, ...tagModes].map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          {mode === 'category' && (
            <button className="ghost small-btn" onClick={props.onNewCategory} title="New category" data-testid="new-category">
              + Category
            </button>
          )}
        </div>
      </div>
      <div className="entry-items">
        {groups.map((g) => {
          const items = itemsOf(g);
          if (needle && !items.length) return null;
          const closed = isCollapsed(g);
          const words = g.ids.reduce((sum, id) => sum + wordsOf(id), 0);
          return (
            <div
              key={g.key}
              className={`entry-group ${dropKey === g.key ? 'drop-over' : ''}`}
              onDragOver={(e) => {
                if (canDrop(g) && e.dataTransfer.types.includes(DRAG_TYPE)) {
                  e.preventDefault();
                  setDropKey(g.key);
                }
              }}
              onDragLeave={(e) => {
                if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropKey(null);
              }}
              onDrop={(e) => {
                setDropKey(null);
                if (!canDrop(g)) return;
                const raw = e.dataTransfer.getData(DRAG_TYPE);
                if (!raw) return;
                e.preventDefault();
                e.stopPropagation();
                const { id, all } = JSON.parse(raw) as { id: string; all?: string[] };
                props.onSetCategory(all ?? [id], g.category ?? null);
              }}
              data-testid={`group-${g.label}`}
            >
              {(groups.length > 1 || g.category) && (
                <button
                  className={`group-head ${g.category ? 'is-category' : ''}`}
                  onClick={() => toggle(g.key)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    props.onGroupMenu(g, { x: e.clientX, y: e.clientY });
                  }}
                  title={g.eraFallback && mode === 'category' ? 'Entries without a category are grouped by era' : undefined}
                >
                  <span className="caret">{closed ? '▸' : '▾'}</span>
                  <span className="group-label">{g.label}</span>
                  <span className="group-count">
                    {g.ids.length} · {words.toLocaleString()} w
                  </span>
                </button>
              )}
              {!closed &&
                items.map((e) => {
                  const i = row++;
                  const date = shownDate(systemOf(project), project.view.calendar, e.tags);
                  return (
                    <button
                      key={e.id}
                      className={`entry-item type-${e.type} ${open.has(e.id) ? 'is-open' : ''} ${props.selected.has(e.id) ? 'on' : ''}`}
                      onClick={(ev) => (isAdditive(ev) ? props.onSelect(ev, rows, i) : props.onOpen(e.id))}
                      onContextMenu={(ev) => {
                        ev.preventDefault();
                        props.onEntryMenu(e.id, { x: ev.clientX, y: ev.clientY });
                      }}
                      draggable
                      onDragStart={(ev) => {
                        // a category takes all selected entries, a pane only this one
                        ev.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ id: e.id, ...(props.selected.has(e.id) ? { all: [...props.selected] } : {}) }));
                        ev.dataTransfer.effectAllowed = 'copyMove';
                      }}
                      title={kbd('Click to open · Ctrl+click to select one more, Shift+click for everything in between · drag onto a pane or a category · right-click for options')}
                      data-entry-item={e.id}
                    >
                      <span className="ei-title">{e.title || 'Untitled'}</span>
                      <span className="ei-meta">
                        {date ? date.text : 'undated'} <SignOf list={props.signs.card(e.id)} /> · {wordsOf(e.id).toLocaleString()} w
                      </span>
                    </button>
                  );
                })}
              {!closed && g.category && !g.ids.length && <p className="group-empty">Drag entries here</p>}
            </div>
          );
        })}
        {!groups.some((g) => g.ids.some((id) => project.entries[id] && matches(project.entries[id]))) && (
          <p className="muted small" style={{ padding: '8px 12px' }}>
            {needle ? 'No entries match.' : 'No entries yet.'}
          </p>
        )}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- pane

function Pane(props: {
  index: number;
  style: React.CSSProperties;
  focused: boolean;
  focusMode: boolean;
  project: Project;
  tabs: string[];
  active: string | null;
  settings: Settings;
  sessionDelta: number;
  projectWords: number;
  onFocusPane: () => void;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  onDrop: (e: React.DragEvent) => void;
  onChangeBody: (id: string, md: string) => void;
  onRename: (id: string, title: string) => void;
  onWriting: (ed: Editor) => void;
  onShowOnTimeline: (id: string) => void;
  onNewEntry: () => void;
  onTabMenu: (id: string, client: { x: number; y: number }) => void;
}) {
  const { project, tabs, active, settings } = props;
  const scroll = useRef<HTMLDivElement>(null);
  const scrollEl = useCallback(() => scroll.current, []);
  const [counts, setCounts] = useState<Record<string, Counts>>({});
  const [over, setOver] = useState(false);
  const c = active ? counts[active] : undefined;
  const focusPane = props.focusMode && props.focused;
  const fontClass = `font-${settings.editorFont} width-${settings.lineWidth}`;
  const editorStyle = useMemo(() => ({ ['--editor-size' as string]: `${settings.editorSize}px` }), [settings.editorSize]);

  return (
    <section
      className={`pane ${props.focused ? 'focused' : ''} ${focusPane ? 'focus-pane' : ''} ${over ? 'drop-over' : ''}`}
      style={props.style}
      onMouseDown={props.onFocusPane}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_TYPE)) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        props.onDrop(e);
      }}
      data-testid={`pane-${props.index}`}
    >
      <header className="pane-tabs">
        {tabs.map((id) => {
          const e = project.entries[id];
          return (
            <div
              key={id}
              className={`tab type-${e.type} ${id === active ? 'active' : ''}`}
              draggable
              onDragStart={(ev) => ev.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ id, from: props.index }))}
              onClick={() => props.onActivate(id)}
              onAuxClick={(ev) => ev.button === 1 && props.onClose(id)}
              onContextMenu={(ev) => {
                ev.preventDefault();
                props.onTabMenu(id, { x: ev.clientX, y: ev.clientY });
              }}
              title={e.title}
              data-testid="tab"
            >
              <span className="tab-title">{e.title || 'Untitled'}</span>
              <button
                className="tab-close"
                onClick={(ev) => {
                  ev.stopPropagation();
                  props.onClose(id);
                }}
                aria-label="Close tab"
              >
                ×
              </button>
            </div>
          );
        })}
        <span className="spacer" />
        {active && (
          <button className="ghost small-btn" onClick={() => props.onShowOnTimeline(active)} title="Show this entry on the timeline">
            ⇢ Timeline
          </button>
        )}
      </header>
      <div className={`pane-scroll ${fontClass} ${focusPane && settings.typewriter ? 'typewriter' : ''}`} ref={scroll} style={editorStyle}>
        {tabs.map((id) => (
          <div key={id} className="tab-body" style={{ display: id === active ? undefined : 'none' }}>
            <RichEditor
              entry={project.entries[id]}
              settings={settings}
              focusMode={focusPane}
              scrollEl={scrollEl}
              onChangeBody={props.onChangeBody}
              onRename={props.onRename}
              onWriting={props.onWriting}
              onCounts={(cnt) => setCounts((m) => (m[id]?.words === cnt.words && m[id]?.selection === cnt.selection ? m : { ...m, [id]: cnt }))}
            />
          </div>
        ))}
        {!tabs.length && (
          <div className="pane-empty">
            <p>Open an entry from the list, drag one here, or double-click a card on the timeline.</p>
            <button onClick={props.onNewEntry}>+ New entry here</button>
          </div>
        )}
      </div>
      <footer className="pane-footer" data-testid="pane-footer">
        {c ? (
          <>
            <span>{c.words.toLocaleString()} words</span>
            {c.selection > 0 && <span>{c.selection.toLocaleString()} selected</span>}
            <span>{minutesToRead(c.words).toLocaleString()} min read</span>
          </>
        ) : (
          <span>&nbsp;</span>
        )}
        <span className="spacer" />
        <span title="All entries in the project">{props.projectWords.toLocaleString()} in project</span>
        <span className={props.sessionDelta >= 0 ? 'ok' : ''} title="Words added since you opened the project">
          {props.sessionDelta >= 0 ? '+' : ''}
          {props.sessionDelta.toLocaleString()} this session
        </span>
        {focusPane && <span className="muted">Esc leaves focus mode</span>}
      </footer>
    </section>
  );
}
