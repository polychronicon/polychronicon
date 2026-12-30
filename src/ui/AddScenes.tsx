// The "Add scenes" window: tick entries, choose the novel and the place in it, and put the paths of each branch in order.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { groupEntries } from '../core/categories';
import { systemOf } from '../core/cal/system';
import type { Project } from '../core/model';
import type { At } from '../core/novel';
import { nameOfFn } from '../core/ops';
import { type Answer, type Question, settle, timelineOrder } from '../core/order';
import { shownDate } from '../core/cal/dateLabel';
import type { Signs } from '../core/mistakes';
import { SignOf } from './Mistakes';
import { typeLabel } from './editor/links';
import { novelsByName, shownNovel } from './NovelView';
import { between } from './range';
import { isSave, useModal } from './useModal';

/** How the window opens. */
export interface AddRequest {
  ticked: string[];
  /** a place in the novel that is shown; without it, the end */
  at?: At;
}

/** What the writer decided. */
export interface Addition {
  /** null = a new novel */
  novel: string | null;
  name: string;
  /** in the order in which they go in; none of them is in the novel yet */
  ids: string[];
  at: At;
  /** how many ticked scenes were in the novel already */
  skipped: number;
}

interface Props {
  project: Project;
  /** all entries in timeline order */
  order: string[];
  signs: Signs;
  request: AddRequest;
  onAdd: (addition: Addition) => void;
  onClose: () => void;
  onClosed: () => void;
}

const NEW = 'new';
const DRAG_TYPE = 'application/x-polychronicon-path';
export const scenes = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'scene' : 'scenes'}`;
const without = (list: string[], id: string) => list.filter((x) => x !== id);

export function AddScenes({ project, order, signs, request, onAdd, onClose, onClosed }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useModal(ref, { onEscape: onClose, onClosed });

  const shown = shownNovel(project);
  const [novelId, setNovelId] = useState(shown?.id ?? NEW);
  const [name, setName] = useState('New novel');
  const novel = project.novels.find((n) => n.id === novelId);

  // ---- the place: each one the novel has, by a key for the list
  const nameOf = nameOfFn(project);
  const places: { key: string; label: string; at: At }[] = [{ key: 'end', label: 'The end of the novel', at: 'end' }];
  const { at } = request;
  if (novel && novel === shown && at && at !== 'end' && 'after' in at) {
    const chapter = novel.contents.find((x) => 'chapter' in x && x.chapter === at.after);
    places.unshift({ key: 'after', label: chapter && 'chapter' in chapter ? `The start of “${chapter.title || 'Untitled chapter'}”` : `After “${nameOf(at.after)}”`, at });
  }
  for (const x of novel?.contents ?? []) if ('chapter' in x) places.push({ key: x.chapter, label: `The end of “${x.title || 'Untitled chapter'}”`, at: { chapter: x.chapter } });
  const [placeKey, setPlaceKey] = useState(!at || at === 'end' ? 'end' : 'after' in at ? 'after' : at.chapter);
  const place = places.find((x) => x.key === placeKey) ?? places[0];
  const chooseNovel = (id: string) => {
    setNovelId(id);
    setPlaceKey('end');
  };

  // ---- the scenes and their order
  const [ticked, setTicked] = useState(() => new Set(request.ticked));
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const there = useMemo(() => new Set(novel?.contents.flatMap((x) => ('scene' in x ? [x.scene] : []))), [novel]);
  const fresh = useMemo(() => order.filter((id) => ticked.has(id) && !there.has(id)), [order, ticked, there]);
  const { ids, choices, questions } = useMemo(() => settle(project, fresh, answers), [project, fresh, answers]);
  const result = useMemo(() => timelineOrder(project, ids, choices), [project, ids, choices]);
  const skipped = [...ticked].filter((id) => there.has(id)).length;
  const tick = (list: string[], on: boolean) =>
    setTicked((t) => {
      const next = new Set(t);
      for (const id of list) next[on ? 'add' : 'delete'](id);
      return next;
    });
  /** the last answer goes to the end, because `settle` lets the last one count */
  const answer = (key: string, a: Answer) =>
    setAnswers((all) => {
      const { [key]: _was, ...rest } = all;
      return { ...rest, [key]: a };
    });

  // ---- the list of entries
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const groups = useMemo(() => groupEntries(project, order, 'category'), [project, order]);
  const sys = systemOf(project);
  const dateOf = (id: string) => shownDate(sys, project.view.calendar, project.entries[id].tags)?.text ?? 'undated';
  const matches = groups.map((g) => ({ ...g, ids: g.ids.filter((id) => !q || project.entries[id].title.toLowerCase().includes(q)) })).filter((g) => g.ids.length);

  const rows = matches.flatMap((g) => g.ids);
  const lastTicked = useRef<string>();
  /** Shift+click takes everything since the last one clicked, and gives it the state that this one gets */
  const tickRow = (id: string, on: boolean, shift: boolean) => {
    const range = shift && between(rows, lastTicked.current, rows.indexOf(id));
    tick(range ? range.filter((x) => !there.has(x)) : [id], on);
    lastTicked.current = id;
  };

  useEffect(() => {
    list.current?.querySelector('input:checked:not(:disabled)')?.scrollIntoView({ block: 'center' });
  }, []);

  const problem = !result.length
    ? skipped
      ? 'Everything that is ticked is in this novel already.'
      : 'Nothing to add yet.'
    : !novel && !name.trim()
      ? 'The novel needs a name.'
      : null;

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()}>
      <div
        className="modal add-scenes"
        role="dialog"
        aria-modal="true"
        aria-label="Add scenes"
        tabIndex={-1}
        ref={ref}
        onKeyDown={(e) => {
          if (isSave(e)) return;
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
        data-testid="add-scenes"
      >
        <div className="modal-title">Add scenes</div>
        <div className="add-target">
          <label>
            <span className="muted small">Novel</span>
            <select value={novelId} onChange={(e) => chooseNovel(e.target.value)} data-testid="add-novel">
              {novelsByName(project).map((n) => (
                <option key={n.id} value={n.id}>{n.name}</option>
              ))}
              <option value={NEW}>New novel</option>
            </select>
          </label>
          {!novel && (
            <label>
              <span className="muted small">Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} data-testid="add-novel-name" />
            </label>
          )}
          {places.length > 1 && (
            <label>
              <span className="muted small">Place</span>
              <select value={place.key} onChange={(e) => setPlaceKey(e.target.value)} data-testid="add-place">
                {places.map((x) => (
                  <option key={x.key} value={x.key}>{x.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="add-columns">
          <div className="add-column">
            <input autoFocus placeholder="Search titles…" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="add-search" />
            <div className="add-list" ref={list}>
              {matches.map((g) => (
                <div key={g.key} className="add-group">
                  <GroupTick label={g.label} searched={!!q} free={g.ids.filter((id) => !there.has(id))} ticked={ticked} onTick={tick} />
                  {g.ids.map((id) => (
                    <label key={id} className="tl-row" data-testid="add-row" data-entry-item={id}>
                      <input type="checkbox" checked={ticked.has(id) || there.has(id)} disabled={there.has(id)} onChange={(e) => tickRow(id, e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)} />
                      <span className="tl-row-title">{nameOf(id)}</span>
                      <span className="tl-row-meta">
                        {typeLabel(project.entries[id].type)} · {dateOf(id)} <SignOf list={signs.card(id)} />
                        {there.has(id) && ' · in this novel already'}
                      </span>
                    </label>
                  ))}
                </div>
              ))}
              {!matches.length && <p className="muted small">{q ? 'No entries match.' : 'No entries yet.'}</p>}
            </div>
          </div>
          <div className="add-column add-order">
            {questions.map((x) => (
              <PathQuestion
                key={x.key}
                question={x}
                nameOf={nameOf}
                dateOf={dateOf}
                onAnswer={(a) => answer(x.key, a)}
              />
            ))}
            {result.length > 0 && (
              <div>
                <div className="field-label">They go in like this</div>
                <ol data-testid="add-result">
                  {result.map((id) => (
                    <li key={id}>{nameOf(id)}</li>
                  ))}
                </ol>
              </div>
            )}
            {!questions.length && !result.length && <p className="muted small">Tick the scenes to add. They go in by timeline order. Where the timeline branches, the paths go in by date, and you can put them in another order here.</p>}
          </div>
        </div>
        <div className="modal-actions">
          <span className="muted small add-status" data-testid="add-status">
            {problem ?? (skipped > 0 && `${skipped.toLocaleString()} of the ticked ${skipped === 1 ? 'is' : 'are'} in this novel already.`)}
          </span>
          <button onClick={onClose} data-testid="add-cancel">Cancel</button>
          <button
            className="primary"
            disabled={problem !== null}
            onClick={() => onAdd({ novel: novel?.id ?? null, name: novel?.name ?? name.trim(), ids: result, at: place.at, skipped })}
            data-testid="add-ok"
          >
            {result.length ? `Add ${scenes(result.length)}` : 'Add'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The name of a group, with a tick box for everything it shows that is not in the novel yet. */
function GroupTick(props: { label: string; searched: boolean; free: string[]; ticked: Set<string>; onTick: (ids: string[], on: boolean) => void }) {
  const { label, free, ticked } = props;
  const n = free.filter((id) => ticked.has(id)).length;
  const all = n === free.length;
  return (
    <label className="add-group-head field-label" title={!free.length ? 'Everything in this group is in this novel already' : props.searched ? 'Tick everything that the search shows in this group' : 'Tick everything in this group'}>
      <input
        type="checkbox"
        checked={all}
        disabled={!free.length}
        ref={(el) => {
          if (el) el.indeterminate = n > 0 && !all;
        }}
        onChange={() => props.onTick(free, !all)}
        data-testid="add-group-tick"
      />
      <span>{label}</span>
    </label>
  );
}

/** One branch: its paths in the order in which they are told. A path is dragged or moved with the arrow keys, and can be left out. */
function PathQuestion(props: { question: Question; nameOf: (id: string) => string; dateOf: (id: string) => string; onAnswer: (answer: Answer) => void }) {
  const { question, nameOf } = props;
  const { after, paths } = question;
  const rows = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  /** the row before which the dragged path would land; paths.length = at the end */
  const [drop, setDrop] = useState<number | null>(null);
  const order = paths.map((x) => x.first);
  const leftOut = paths.filter((x) => x.leftOut).map((x) => x.first);
  const told = order.filter((first) => !leftOut.includes(first));

  /** `i`: its place among the others */
  const move = (first: string, i: number) => {
    const others = without(order, first);
    props.onAnswer({ order: [...others.slice(0, i), first, ...others.slice(i)], leftOut });
  };
  const placeAt = (y: number) => {
    const i = [...rows.current!.children].map((r) => r.getBoundingClientRect()).findIndex((r) => y < r.top + r.height / 2);
    return i < 0 ? paths.length : i;
  };
  const endDrag = () => {
    setDragging(null);
    setDrop(null);
  };
  return (
    <div className="path-question" data-testid="path-question">
      <p>
        {after === null ? 'Several lines start separately and meet later.' : `After “${nameOf(after)}”, the timeline branches.`}{' '}
        {told.length > 1 && 'Drag the paths into the order in which they are told, or move them with the arrow keys.'}
      </p>
      <div
        className="paths"
        ref={rows}
        onDragOver={(e) => {
          if (dragging === null) return;
          e.preventDefault();
          setDrop(placeAt(e.clientY));
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null);
        }}
        onDrop={(e) => {
          if (dragging === null) return;
          e.preventDefault();
          const i = placeAt(e.clientY);
          move(dragging, i > order.indexOf(dragging) ? i - 1 : i);
          endDrag();
        }}
      >
        {paths.map(({ first, scenes: own, leftOut: out }, i) => (
          <div key={first} className={`path ${out ? 'left-out' : ''} ${drop === i ? 'drop-before' : drop === paths.length && i === paths.length - 1 ? 'drop-after' : ''}`} data-testid="path">
            <button
              className="path-pick"
              disabled={out || told.length === 1}
              draggable={!out && told.length > 1}
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, first);
                e.dataTransfer.effectAllowed = 'move';
                setDragging(first);
              }}
              onDragEnd={endDrag}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                if (!step) return;
                e.preventDefault();
                // past the next path that is told, not past one that is left out
                const next = told[told.indexOf(first) + step];
                if (next !== undefined) move(first, order.indexOf(next));
              }}
              title={`${scenes(own.length)} until the paths meet: ${own.map(nameOf).join(', ')}`}
              data-testid="path-pick"
            >
              <span className="path-place">{out ? '–' : told.indexOf(first) + 1}</span>
              <span className="path-first">{nameOf(first)}</span>
              <span className="path-meta">
                {props.dateOf(first)} · {scenes(own.length)}
              </span>
            </button>
            <button
              className="ghost small"
              onClick={() => props.onAnswer({ order: question.order, leftOut: out ? without(leftOut, first) : [...leftOut, first] })}
              data-testid="path-leave-out"
            >
              {out ? 'Put back' : 'Leave out'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
