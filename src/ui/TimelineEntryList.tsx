// The list of every entry, next to the timeline: find a card, or put a hidden one back.

import { useMemo, useState } from 'react';
import { groupEntries } from '../core/categories';
import { systemOf } from '../core/cal/system';
import { ENTRY_TYPES, type Project } from '../core/model';
import { shownDate } from '../core/cal/dateLabel';
import type { Signs } from '../core/mistakes';
import { SignOf } from './Mistakes';
import { isAdditive } from './platform';

interface Props {
  project: Project;
  order: string[];
  selected: Set<string>;
  signs: Signs;
  onPick: (id: string) => void;
  /** Ctrl or Shift+click on row `i` */
  onSelect: (e: React.MouseEvent, rows: string[], i: number) => void;
  onSetHidden: (ids: string[], hidden: boolean) => void;
  onEntryMenu: (id: string, client: { x: number; y: number }) => void;
  onClose: () => void;
}

type Filter = 'all' | 'shown' | 'hidden';

export function TimelineEntryList({ project, order, selected, signs, onPick, onSelect, onSetHidden, onEntryMenu, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const sys = systemOf(project);
  const all = Object.values(project.entries);
  const hiddenCount = all.filter((e) => e.hidden).length;
  const groups = useMemo(() => groupEntries(project, order, 'category'), [project, order]);
  const q = query.trim().toLowerCase();
  const keep = (id: string) => {
    const e = project.entries[id];
    if (!e) return false;
    if (filter === 'shown' && e.hidden) return false;
    if (filter === 'hidden' && !e.hidden) return false;
    return !q || e.title.toLowerCase().includes(q) || e.tags.some((t) => t.value.toLowerCase().includes(q));
  };
  const typeLabel = (t: string) => ENTRY_TYPES.find((x) => x.id === t)?.label ?? t;
  const isClosed = (key: string) => collapsed.has(key) && !q;
  const rows = groups.flatMap((g) => (isClosed(g.key) ? [] : g.ids.filter(keep)));

  return (
    <aside className="tl-list" data-testid="timeline-entry-list">
      <div className="tl-list-head">
        <b>Entries</b>
        <span className="muted small">
          {all.length} · {hiddenCount} hidden
        </span>
        <button className="ghost" onClick={onClose} title="Close the list" data-testid="tl-list-close">
          ×
        </button>
      </div>
      <input placeholder="Search titles and tags…" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="tl-list-search" />
      <div className="segmented small-seg">
        {(
          [
            ['all', 'All'],
            ['shown', 'On timeline'],
            ['hidden', `Hidden (${hiddenCount})`],
          ] as const
        ).map(([f, l]) => (
          <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)} data-testid={`tl-filter-${f}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="tl-list-body">
        {groups.map((g) => {
          const ids = g.ids.filter(keep);
          if (!ids.length) return null;
          const closed = isClosed(g.key);
          const allHidden = ids.every((id) => project.entries[id].hidden);
          return (
            <div key={g.key} className="tl-group">
              <div className="tl-group-head">
                <button className="ghost" onClick={() => setCollapsed((c) => new Set(c.has(g.key) ? [...c].filter((k) => k !== g.key) : [...c, g.key]))}>
                  {closed ? '▸' : '▾'} {g.label} <span className="muted">{ids.length}</span>
                </button>
                <button
                  className="ghost small"
                  onClick={() => onSetHidden(ids, !allHidden)}
                  title={allHidden ? 'Put all of these back on the timeline' : 'Hide all of these from the timeline'}
                  data-testid="tl-group-toggle"
                >
                  {allHidden ? 'show all' : 'hide all'}
                </button>
              </div>
              {!closed &&
                ids.map((id) => {
                  const e = project.entries[id];
                  const label = shownDate(sys, project.view.calendar, e.tags)?.text ?? 'undated';
                  return (
                    <div
                      key={id}
                      className={`tl-row ${e.hidden ? 'hidden' : ''} ${selected.has(id) ? 'on' : ''}`}
                      onClick={(ev) => (isAdditive(ev) ? onSelect(ev, rows, rows.indexOf(id)) : onPick(id))}
                      onContextMenu={(ev) => {
                        ev.preventDefault();
                        onEntryMenu(id, { x: ev.clientX, y: ev.clientY });
                      }}
                      title={e.hidden ? 'Hidden from the timeline' : 'Click to find it on the timeline'}
                      data-testid="tl-row"
                    >
                      <input
                        type="checkbox"
                        checked={!e.hidden}
                        onClick={(ev) => ev.stopPropagation()}
                        onChange={(ev) => onSetHidden([id], !ev.target.checked)}
                        title={e.hidden ? 'Show on the timeline' : 'Hide from the timeline'}
                        data-testid="tl-row-toggle"
                      />
                      <span className="tl-row-title">{e.title || 'Untitled'}</span>
                      <span className="tl-row-meta">
                        {typeLabel(e.type)} · {label} <SignOf list={signs.card(id)} />
                      </span>
                    </div>
                  );
                })}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
