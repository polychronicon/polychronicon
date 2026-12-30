import { kbd } from './platform';
import { useEffect, useMemo, useRef, useState } from 'react';
import { systemOf } from '../core/cal/system';
import { DateEditor } from './DateEditor';
import { backlinks, matchEntries } from '../core/links';
import { ENTRY_TYPES, type Entry, type EntryType, isTimeTag, type Project, startsOnTimeline, type Tag, TIME_TAG_TYPES } from '../core/model';
import type { Signs } from '../core/mistakes';
import { ALIAS_TYPE } from '../core/tagTypes';
import { api } from '../platform/api';
import { type Selection, selectEntries } from './Timeline';
import { TitleField } from './TitleField';
import { useAsset } from './useAsset';
import { useWhenNew } from './useWhenNew';
import { type OnMeant, Reasons } from './Mistakes';

interface Props {
  root: string;
  project: Project;
  selection: Selection;
  focusTitleToken: number;
  /** the cursor is in the title now: the request is used up */
  onTitleFocused: () => void;
  writing: boolean;
  /** beside a novel, nothing here can create or delete entries or connections */
  inNovel: boolean;
  wordsOf: (id: string) => number;
  projectWords: number;
  onOpenWriting: (id: string) => void;
  onSelect: (s: Selection) => void;
  onRename: (id: string, title: string) => void;
  onPatch: (id: string, patch: Partial<Entry>) => void;
  /** the tags, or what makes them from those that the entry has now */
  onSetTags: (id: string, tags: Tag[] | ((now: Tag[]) => Tag[])) => string | null;
  onTypingDate: (id: string | null) => void;
  onAddTagType: (name: string) => void;
  onNext: (id: string) => void;
  onBranch: (id: string) => void;
  onParallel: (id: string) => void;
  onDelete: (id: string) => void;
  onDeleteMany: (ids: string[]) => void;
  onCopy: (ids: string[]) => void;
  onCut: (ids: string[]) => void;
  onDuplicate: (ids: string[]) => void;
  onSetType: (ids: string[], type: EntryType) => void;
  onSetCategory: (ids: string[], category: string | null) => void;
  onNewCategory: (ids: string[]) => void;
  isPinned: (id: string) => boolean;
  onSetPinned: (ids: string[], pinned: boolean) => void;
  signs: Signs;
  onMeant: OnMeant;
  onPutBack: (id: string) => void;
  onSetHidden: (ids: string[], hidden: boolean) => void;
  onLinkNote: (id: string, note: string) => void;
  onDeleteLink: (id: string) => void;
  onInsertOnLink: (id: string) => void;
  onRenameProject: (name: string) => void;
  onOpenCalendars: () => void;
  onOpenTagTypes: () => void;
  onUpdateProject: (fn: (p: Project) => Project) => void;
  onError: (msg: string) => void;
}

/** Entries a tag value could point at, while typing it. */
function tagSuggestions(p: Project, text: string, exclude: string): Entry[] {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const best = matchEntries(p, text, { exclude, limit: 6 }).map((m) => p.entries[m.id]);
  const seen = new Set(best.map((e) => e.id));
  const more = Object.values(p.entries)
    .filter((e) => e.id !== exclude && !seen.has(e.id) && e.title.toLowerCase().includes(q))
    .sort((a, b) => a.title.localeCompare(b.title));
  return [...best, ...more].slice(0, 6);
}

/** an exact, unambiguous match for a typed tag value */
function exactEntry(p: Project, text: string, exclude: string): string | null {
  const m = matchEntries(p, text, { exclude, limit: 3 }).filter((x) => x.score >= 2);
  return m.length === 1 ? m[0].id : null;
}

export function Inspector(props: Props) {
  const { project, selection } = props;
  if (selection?.kind === 'entries') {
    const live = selection.ids.filter((id) => project.entries[id]);
    if (live.length === 1) return <EntryPanel {...props} entry={project.entries[live[0]]} />;
    if (live.length > 1) return <MultiPanel {...props} ids={live} />;
  }
  if (selection?.kind === 'link') {
    const link = project.links.find((l) => l.id === selection.id);
    if (link) return <LinkPanel {...props} linkId={link.id} />;
  }
  return <ProjectPanel {...props} />;
}

function ProjectPanel({ project, signs, onMeant, onRenameProject, projectWords: words, onOpenCalendars, onOpenTagTypes, onUpdateProject }: Props) {
  const entries = Object.values(project.entries);
  const sys = systemOf(project);
  const dated = entries.filter((e) => sys.entryDate(e)).length;
  return (
    <aside className="inspector">
      <section>
        <label className="field-label">Project</label>
        <TitleField className="title-input" value={project.name} onRename={onRenameProject} />
      </section>
      <section className="stats">
        <div><b>{entries.length}</b> entries</div>
        <div><b>{dated}</b> dated</div>
        <div><b>{project.links.length}</b> connections</div>
        <div><b>{words.toLocaleString()}</b> words</div>
      </section>
      <section data-testid="calendar-summary">
        <label className="field-label">Calendars</label>
        {project.calendars.map((c, i) => (
          <div key={c.id}>
            <div className="cal-summary">
              <b>{c.name}</b>
              <span className="muted small">
                {i === 0 ? 'main' : sys.status.get(c.id) === 'matched' ? 'matched' : 'not matched yet'}
                {project.view.calendar === c.id ? ' · viewing' : ''}
              </span>
            </div>
            <Reasons list={signs.calendar(c.id)} onMeant={onMeant} />
          </div>
        ))}
        <button onClick={onOpenCalendars} data-testid="open-calendars">
          Edit calendars…
        </button>
      </section>
      <section data-testid="type-defaults">
        <label className="field-label">New entries start on the timeline</label>
        {ENTRY_TYPES.map((t) => (
          <label key={t.id} className="check">
            <input
              type="checkbox"
              checked={startsOnTimeline(project, t.id)}
              onChange={({ target }) => onUpdateProject((p) => ({ ...p, typeDefaults: { ...p.typeDefaults, [t.id]: { timeline: target.checked } } }))}
              data-testid={`type-default-${t.id}`}
            />
            <span>{t.label}</span>
          </label>
        ))}
        <p className="muted small">Entries already made keep their own “Show on timeline” setting.</p>
      </section>
      <section>
        <label className="field-label">Tag types</label>
        <div className="chips">
          {project.tagTypes.map((t) => (
            <span key={t} className={`chip tagc-${project.tagColors[t] ?? 'gray'}`}>
              {t}
            </span>
          ))}
        </div>
        <button onClick={onOpenTagTypes} data-testid="open-tag-types">
          Manage tag types…
        </button>
      </section>
      <section className="help">
        <label className="field-label">How it works</label>
        <ul>
          <li>Double-click empty space to add an entry.</li>
          <li>Drag from the dot on a card’s right edge onto a later entry to connect them.</li>
          <li>Hover a connection’s dot to read why they’re linked; click it to edit.</li>
          <li>{kbd(`Scroll to zoom through time. Ctrl+scroll zooms the view. Drag empty space to pan.`)}</li>
          <li>With an entry selected: <kbd>N</kbd> next, <kbd>B</kbd> branch, <kbd>P</kbd> parallel, <kbd>Del</kbd> delete.</li>
          <li>{kbd(`Right-click anything for its options. Ctrl/Shift+click or Shift+drag selects several cards to move, copy or delete together.`)}</li>
          <li>{kbd(`Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D copy, cut, paste and duplicate entries.`)}</li>
          <li>{kbd(`With several calendars, the toolbar picks the calendar dates are shown in; Ctrl+Shift+C swaps back.`)}</li>
          <li>{kbd(`Double-click a card (or press Enter) to write in it. Ctrl+1 / Ctrl+2 / Ctrl+3 switch between Timeline, Write and Novel; Ctrl+Shift+F is focus mode.`)}</li>
          <li>{kbd(`In the text, select words and right-click to link them to an entry (or make a new one). Hover a linked phrase to read that entry, click to edit it there, Ctrl+click to open it beside.`)}</li>
        </ul>
      </section>
    </aside>
  );
}

function EntryPanel(props: Props & { entry: Entry }) {
  const { entry, project, root } = props;
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const img = useAsset(root, entry.image);

  useEffect(() => {
    if (props.focusTitleToken) {
      titleRef.current?.focus();
      titleRef.current?.select();
      props.onTitleFocused(); // or a panel that is drawn anew takes the cursor again, and keys overwrite the title
    }
  }, [props.focusTitleToken]);

  const otherTags = entry.tags.filter((t) => !isTimeTag(t));
  const [pickedTagType, setNewTagType] = useState(project.tagTypes[0] ?? 'tag');
  // the picked type may have been renamed or deleted since
  const newTagType = pickedTagType === ALIAS_TYPE || project.tagTypes.includes(pickedTagType) ? pickedTagType : project.tagTypes[0] ?? ALIAS_TYPE;
  const [newTagValue, setNewTagValue] = useState('');
  const [creatingType, setCreatingType] = useState(false);
  const [typeName, setTypeName] = useState('');

  const [suggestAt, setSuggestAt] = useState(-1);
  const [twice, setTwice] = useState(false);
  // what is half typed belongs to the entry it was typed for
  useWhenNew(entry.id, () => {
    setNewTagValue('');
    setTwice(false);
    setSuggestAt(-1);
    setCreatingType(false);
    setTypeName('');
  });
  const suggestions = newTagType === ALIAS_TYPE ? [] : tagSuggestions(project, newTagValue, entry.id);
  const addTag = (linkTo?: string | null) => {
    let v = newTagValue.trim();
    if (!v) return;
    // a value naming exactly one entry points at it
    const target = newTagType === ALIAS_TYPE ? null : linkTo !== undefined ? linkTo : exactEntry(project, v, entry.id);
    if (target && project.entries[target]) v = project.entries[target].title;
    if (otherTags.some((t) => t.type === newTagType && t.value === v)) return setTwice(true);
    const tag: Tag = { type: newTagType, value: v };
    if (target) tag.entry = target;
    props.onSetTags(entry.id, [...entry.tags, tag]);
    setNewTagValue('');
    setSuggestAt(-1);
  };
  const removeTag = (t: Tag) => props.onSetTags(entry.id, entry.tags.filter((x) => !(x.type === t.type && x.value === t.value)));
  const relinkTag = (t: Tag, to: string | null) =>
    props.onSetTags(
      entry.id,
      entry.tags.map((x) => {
        if (x.type !== t.type || x.value !== t.value) return x;
        if (!to) {
          const { entry: _gone, ...rest } = x;
          return rest;
        }
        return { ...x, entry: to, value: project.entries[to]?.title ?? x.value };
      }),
    );
  const back = useMemo(() => backlinks(project, entry.id), [project, entry.id]);
  const tagTypeOptions = project.tagTypes;

  const mistakes = props.signs.about(entry.id);
  const place = mistakes.filter((m) => m.kind === 'place');
  const order = mistakes.filter((m) => m.kind === 'order');

  const incoming = project.links.filter((l) => l.target === entry.id);
  const outgoing = project.links.filter((l) => l.source === entry.id);
  const title = (id: string) => project.entries[id]?.title || 'Untitled';

  return (
    <aside className="inspector" data-testid="entry-inspector">
      <section>
        <TitleField
          ref={titleRef}
          className="title-input"
          value={entry.title}
          placeholder="Title"
          onRename={(title) => props.onRename(entry.id, title)}
          data-testid="entry-title"
        />
        <div className="segmented">
          {ENTRY_TYPES.map((t) => (
            <button key={t.id} className={entry.type === t.id ? 'on' : ''} onClick={() => props.onPatch(entry.id, { type: t.id })}>
              {t.label}
            </button>
          ))}
        </div>
        <label className="check" title="Untick to leave this entry off the timeline; it stays in the entry list and the writing view">
          <input type="checkbox" checked={!entry.hidden} onChange={(e) => props.onSetHidden([entry.id], !e.target.checked)} data-testid="show-on-timeline" />
          <span>Show on timeline</span>
        </label>
        <label className="check" title="Turn off to keep this card where you put it, even while auto-arrange is on">
          <input
            type="checkbox"
            checked={!props.isPinned(entry.id)}
            onChange={(e) => props.onSetPinned([entry.id], !e.target.checked)}
            disabled={!!project.view.free}
            data-testid="follow-auto"
          />
          <span>Follow auto-arrange{project.view.free ? ' (not in free placement)' : project.view.autoLayout ? '' : ' (when it’s on)'}</span>
        </label>
        <label className="inline-field">
          <span className="muted small">Category</span>
          <select
            value={entry.category ?? ''}
            onChange={(e) => {
              if (e.target.value === '__new') props.onNewCategory([entry.id]);
              else props.onSetCategory([entry.id], e.target.value || null);
            }}
            data-testid="entry-category"
          >
            <option value="">By era (no category)</option>
            {project.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value="__new">New category…</option>
          </select>
        </label>
      </section>

      <section>
        <label className="field-label">Background image</label>
        <div className="image-row">
          <div className="thumb" style={{ backgroundImage: img ? `url("${img}")` : undefined }}>{img ? '' : 'None'}</div>
          <div className="col">
            <button
              onClick={async () => {
                try {
                  const rel = await api.pickImage(root);
                  if (rel) props.onPatch(entry.id, { image: rel });
                } catch (err) {
                  props.onError((err as Error).message);
                }
              }}
            >
              Choose image…
            </button>
            {entry.image && <button onClick={() => props.onPatch(entry.id, { image: undefined })}>Remove</button>}
          </div>
        </div>
      </section>

      <DateEditor project={project} entry={entry} onSetTags={props.onSetTags} onTyping={props.onTypingDate}>
        <Reasons list={mistakes.filter((m) => m.kind !== 'place' && m.kind !== 'order')} onMeant={props.onMeant} />
      </DateEditor>
      {place.length > 0 && (
        <section data-testid="wrong-place">
          <Reasons
            list={place}
            onMeant={props.onMeant}
            more={(m) => (
              <button className="linklike" onClick={() => props.onPutBack(entry.id)} data-testid="put-back">
                {m.on.length === 1 ? 'Back to its date' : 'Back to its place'}
              </button>
            )}
          />
        </section>
      )}

      <section>
        <label className="field-label">Tags</label>
        <div className="chips">
          {otherTags.map((t) => {
            const linked = t.entry && project.entries[t.entry];
            const could = !t.entry && t.type !== ALIAS_TYPE ? exactEntry(project, t.value, entry.id) : null;
            return (
              <span key={`${t.type}:${t.value}`} className={`chip tagc-${project.tagColors[t.type] ?? 'gray'} ${t.entry ? 'linked' : ''} ${t.entry && !linked ? 'broken' : ''}`} data-testid="tag-chip">
                <span className="chip-type">{t.type}</span>
                {linked ? (
                  <button className="chip-link" onClick={() => props.onSelect(selectEntries([t.entry!]))} title="Go to this entry" data-testid="tag-chip-link">
                    {t.value}
                  </button>
                ) : (
                  <span title={t.entry ? 'The entry this tag pointed at was deleted' : undefined}>{t.value}</span>
                )}
                {could && (
                  <button className="chip-act" onClick={() => relinkTag(t, could)} title={`Point this tag at “${project.entries[could].title}”`} data-testid="tag-chip-link-to">
                    link
                  </button>
                )}
                {t.entry && (
                  <button className="chip-act" onClick={() => relinkTag(t, null)} title="Keep the tag, stop pointing at the entry">
                    unlink
                  </button>
                )}
                <button onClick={() => removeTag(t)} aria-label="Remove tag">×</button>
              </span>
            );
          })}
          {!otherTags.length && <span className="muted small">No tags yet.</span>}
        </div>
        <div className="tag-add">
          {creatingType ? (
            <input
              autoFocus
              placeholder="New tag type"
              value={typeName}
              onChange={(e) => setTypeName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && typeName.trim()) {
                  const n = typeName.trim().toLowerCase();
                  if ((TIME_TAG_TYPES as readonly string[]).includes(n)) return props.onError('That name is reserved for dates.');
                  props.onAddTagType(n);
                  setNewTagType(n);
                  setCreatingType(false);
                  setTypeName('');
                }
                if (e.key === 'Escape') setCreatingType(false);
              }}
            />
          ) : (
            <select
              value={newTagType}
              onChange={(e) =>
                e.target.value === '__new' ? setCreatingType(true) : e.target.value === '__manage' ? props.onOpenTagTypes() : setNewTagType(e.target.value)
              }
              data-testid="tag-type-select"
            >
              {tagTypeOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              <option value={ALIAS_TYPE}>alias (another name)</option>
              <option value="__new">New type…</option>
              <option value="__manage">Manage tag types…</option>
            </select>
          )}
          <div className="tag-value">
            <input
              placeholder={newTagType === ALIAS_TYPE ? 'Another name' : 'Value or entry'}
              value={newTagValue}
              onChange={(e) => {
                setNewTagValue(e.target.value);
                setTwice(false);
                setSuggestAt(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && suggestions.length) {
                  e.preventDefault();
                  setSuggestAt((i) => Math.min(suggestions.length - 1, i + 1));
                } else if (e.key === 'ArrowUp' && suggestions.length) {
                  e.preventDefault();
                  setSuggestAt((i) => Math.max(-1, i - 1));
                } else if (e.key === 'Enter') addTag(suggestAt >= 0 ? suggestions[suggestAt]?.id : undefined);
                else if (e.key === 'Escape') setSuggestAt(-1);
              }}
              data-testid="tag-value"
            />
            {suggestions.length > 0 && (
              <div className="tag-suggest" data-testid="tag-suggest">
                {suggestions.map((s, i) => (
                  <button
                    key={s.id}
                    className={i === suggestAt ? 'active' : ''}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      addTag(s.id);
                    }}
                  >
                    <span>{s.title}</span>
                    <span className="muted">{ENTRY_TYPES.find((x) => x.id === s.type)?.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button onClick={() => addTag()}>Add</button>
        </div>
        {twice && <p className="error small" data-testid="tag-twice">This entry has that tag already.</p>}
      </section>

      {!props.inNovel && (
        <section>
          <label className="field-label">Add</label>
          <div className="btn-row">
            <button onClick={() => props.onNext(entry.id)} title="Insert the next entry in sequence (N)">+ Next</button>
            <button onClick={() => props.onBranch(entry.id)} title="Start a new branch from here (B)">+ Branch</button>
            <button onClick={() => props.onParallel(entry.id)} title="Something happening at the same time (P)">+ Parallel</button>
          </div>
        </section>
      )}

      <section>
        <label className="field-label">Connections</label>
        <Reasons list={order} onMeant={props.onMeant} />
        {!incoming.length && !outgoing.length && <p className="muted small">None yet. Drag from the dot on the card’s right edge.</p>}
        <ul className="link-list">
          {incoming.map((l) => (
            <li key={l.id}>
              <button className="linklike" onClick={() => props.onSelect(selectEntries([l.source]))}>← {title(l.source)}</button>
              <button className="ghost" onClick={() => props.onSelect({ kind: 'link', id: l.id })} title="Edit connection">{l.note ? '“…”' : '+ note'}</button>
            </li>
          ))}
          {outgoing.map((l) => (
            <li key={l.id}>
              <button className="linklike" onClick={() => props.onSelect(selectEntries([l.target]))}>→ {title(l.target)}</button>
              <button className="ghost" onClick={() => props.onSelect({ kind: 'link', id: l.id })} title="Edit connection">{l.note ? '“…”' : '+ note'}</button>
            </li>
          ))}
        </ul>
      </section>

      {(back.mentions.length > 0 || back.tagged.length > 0) && (
        <section data-testid="backlinks">
          <label className="field-label">Linked from</label>
          <ul className="link-list">
            {back.mentions.map((id) => (
              <li key={`m:${id}`}>
                <button className="linklike" onClick={() => props.onSelect(selectEntries([id]))} title="Mentioned in its text">
                  {title(id)}
                </button>
                <span className="muted small">mentions</span>
                <button className="ghost" onClick={() => props.onOpenWriting(id)} title="Open in the writing view">
                  open
                </button>
              </li>
            ))}
            {back.tagged.map((t) => (
              <li key={`t:${t.id}:${t.type}`}>
                <button className="linklike" onClick={() => props.onSelect(selectEntries([t.id]))} title={`Tagged as ${t.type}`}>
                  {title(t.id)}
                </button>
                <span className="muted small">{t.type}</span>
                <button className="ghost" onClick={() => props.onOpenWriting(t.id)} title="Open in the writing view">
                  open
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <label className="field-label">Text</label>
        <p className="muted small" data-testid="entry-words">{props.wordsOf(entry.id).toLocaleString()} words</p>
        {!props.writing && (
          <button className="primary wide" onClick={() => props.onOpenWriting(entry.id)} data-testid="open-writing">
            Open in writing view
          </button>
        )}
      </section>

      {!props.inNovel && (
        <section>
          <button className="danger wide" onClick={() => props.onDelete(entry.id)}>Delete entry</button>
        </section>
      )}
    </aside>
  );
}

function LinkPanel(props: Props & { linkId: string }) {
  const link = props.project.links.find((l) => l.id === props.linkId)!;
  const title = (id: string) => props.project.entries[id]?.title || 'Untitled';
  return (
    <aside className="inspector">
      <section>
        <label className="field-label">Connection</label>
        <p>
          <button className="linklike" onClick={() => props.onSelect(selectEntries([link.source]))}>{title(link.source)}</button>
          {' → '}
          <button className="linklike" onClick={() => props.onSelect(selectEntries([link.target]))}>{title(link.target)}</button>
        </p>
        <Reasons list={[...props.signs.open, ...props.signs.meant].filter((m) => m.links.includes(link.id))} onMeant={props.onMeant} />
      </section>
      <section className="grow">
        <label className="field-label">Why are these connected?</label>
        <textarea className="body-text" value={link.note} placeholder="Optional" onChange={(e) => props.onLinkNote(link.id, e.target.value)} />
      </section>
      {!props.inNovel && (
        <section>
          <button className="wide" onClick={() => props.onInsertOnLink(link.id)}>Insert entry on this connection</button>
          <button className="danger wide" onClick={() => props.onDeleteLink(link.id)}>Remove connection</button>
        </section>
      )}
    </aside>
  );
}

function MultiPanel(props: Props & { ids: string[] }) {
  const { ids, project } = props;
  const allPinned = ids.every(props.isPinned);
  const somePinned = ids.some(props.isPinned);
  const titles = ids.map((id) => project.entries[id]?.title || 'Untitled');
  return (
    <aside className="inspector" data-testid="multi-inspector">
      <section>
        <div className="title-input static">{ids.length} entries selected</div>
        <p className="muted small">{titles.slice(0, 6).join(' · ')}{titles.length > 6 ? ` · +${titles.length - 6} more` : ''}</p>
      </section>
      <section>
        <label className="field-label">Type</label>
        <div className="segmented">
          {ENTRY_TYPES.map((t) => (
            <button key={t.id} className={ids.every((id) => project.entries[id]?.type === t.id) ? 'on' : ''} onClick={() => props.onSetType(ids, t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={!allPinned}
            ref={(el) => {
              if (el) el.indeterminate = somePinned && !allPinned;
            }}
            onChange={(e) => props.onSetPinned(ids, !e.target.checked)}
          />
          <span>Follow auto-arrange</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={ids.every((id) => !project.entries[id]?.hidden)}
            ref={(el) => {
              if (el) el.indeterminate = ids.some((id) => project.entries[id]?.hidden) && !ids.every((id) => project.entries[id]?.hidden);
            }}
            onChange={(e) => props.onSetHidden(ids, !e.target.checked)}
            data-testid="show-on-timeline-multi"
          />
          <span>Show on timeline</span>
        </label>
      </section>
      <section>
        <div className="btn-row">
          <button onClick={() => props.onCopy(ids)}>Copy</button>
          <button onClick={() => props.onCut(ids)}>Cut</button>
          <button onClick={() => props.onDuplicate(ids)}>Duplicate</button>
        </div>
        {!props.writing && <p className="muted small">Drag any selected card to move them all. Connections are made one at a time from a card’s dot.</p>}
      </section>
      <section>
        <button className="danger wide" onClick={() => props.onDeleteMany(ids)} data-testid="delete-many">Delete {ids.length} entries</button>
      </section>
    </aside>
  );
}
