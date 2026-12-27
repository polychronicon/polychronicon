// The window that asks which version of an entry to keep: when a project opens, and when a file changed on disk while the
// project was open. Nothing in the project or its folder changes before every question is answered.

import { Component, type ReactNode, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Choice, type Conflict, detailsThatDiffer, type Settled } from '../core/conflicts';
import { type Cell, compareTexts, type Row } from '../core/diff';
import type { Entry } from '../core/model';
import type { Question } from './useProject';
import { isSave, useModal } from './useModal';

const dateText = (date: number) => new Date(date).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });

/** An error while drawing the window must not take the app with it, nor leave a save waiting for an answer. */
export class Conflicts extends Component<Question> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch(err: Error) {
    this.props.onError(new Error(`The versions of an entry could not be shown: ${err.message}`));
  }
  render() {
    return this.state.failed ? null : <ChooseVersions {...this.props} />;
  }
}

function ChooseVersions({ conflicts, opening, onDone }: Question) {
  const ref = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState<Settled[]>([]);
  const [was] = useState(() => document.activeElement as HTMLElement | null);
  const cancel = () => opening && onDone(null);
  // The window itself gets the focus, never a button: a key that was meant for the text must not answer the question.
  useModal(ref, { onEscape: cancel, onClosed: () => was?.isConnected && was.focus() });

  const conflict = conflicts[settled.length];
  if (!conflict) return null;
  const n = conflict.versions.length;
  const [title, second] = conflict.versions.map((v) => v.entry.title || 'Untitled');
  const answer = (choice: Choice) => {
    const all = [...settled, { conflict, choice }];
    setSettled(all);
    ref.current?.focus();
    if (all.length === conflicts.length) onDone(all);
  };

  return createPortal(
    <div className="modal-backdrop">
      <div
        className="modal conflict"
        role="dialog"
        aria-modal="true"
        aria-label="Choose a version"
        tabIndex={-1}
        ref={ref}
        onKeyDown={(e) => {
          if (isSave(e)) return;
          e.stopPropagation();
          if (e.key === 'Escape') cancel();
        }}
        data-testid="conflict-window"
      >
        <div className="conflict-title">
          <div className="modal-title">There are {n} versions of “{title}”</div>
          {conflicts.length > 1 && <span className="muted small" data-testid="conflict-count">{settled.length + 1} of {conflicts.length}</span>}
        </div>
        <p className="small">
          {opening
            ? 'The project folder has more than one file for this entry, and they are not the same. A sync program does that when two computers change the same entry.'
            : 'The file of this entry was changed outside Polychronicon while the project was open, for example by a sync.'}{' '}
          What is only in one version is marked.
        </p>
        <Versions key={conflict.id} conflict={conflict} opening={opening} />
        <p className="muted small">
          {n === 2
            ? `A version that you don’t keep goes to the project’s .trash folder. With “Keep both”, version 2 becomes an entry of its own, “${second} (copy)”.`
            : 'Versions that you don’t keep go to the project’s .trash folder. With “Keep all”, version 1 stays the entry that it is, and the others become entries of their own, with “(copy)” behind the title.'}
          {opening && ' No file is changed before the last question is answered.'}
        </p>
        <div className="modal-actions conflict-actions">
          {opening && <button onClick={cancel} title="Leaves the project closed, and every file as it is" data-testid="conflict-cancel">Cancel</button>}
          <span className="spacer" />
          {conflict.versions.map((_, i) => (
            <button key={i} onClick={() => answer(i)} data-testid={`conflict-keep-${i + 1}`}>Keep version {i + 1}</button>
          ))}
          <button onClick={() => answer('all')} data-testid="conflict-keep-all">{n === 2 ? 'Keep both' : `Keep all ${n}`}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** the versions beside each other */
function Versions({ conflict: { versions }, opening }: { conflict: Conflict; opening: boolean }) {
  return (
    <div className="conflict-body">
      <SideBySide
        entries={versions.map((v) => v.entry)}
        texts={versions.map((v) => v.entry.body)}
        heads={versions.map((v, i) => (
          <>
            <b>Version {i + 1}</b>
            {v.newest && <span className="conflict-newest">{versions.length === 2 ? 'newer' : 'newest'}</span>}
            <div className="small">{v.date === null ? 'Date not known' : `Changed ${dateText(v.date)}`}</div>
            <div className="muted small conflict-file">{opening ? v.path?.split('/').pop() : v.path ? 'In the file on disk' : 'In Polychronicon now'}</div>
          </>
        ))}
      />
    </div>
  );
}

/** Texts (Markdown) beside each other, with what differs marked. `entries`: also show where their details differ. */
export function SideBySide({ heads, entries, texts }: { heads: ReactNode[]; entries?: Entry[]; texts: string[] }) {
  const details = useMemo(() => (entries ? detailsThatDiffer(entries) : []), [entries && JSON.stringify(entries)]);
  const rows = useMemo(() => compareTexts(texts), [JSON.stringify(texts)]);
  const differs = rows.some((r) => !r.same);
  return (
    <div className="conflict-grid" style={{ gridTemplateColumns: `repeat(${texts.length}, minmax(0, 1fr))` }}>
      {heads.map((head, i) => (
        <div key={i} className="conflict-head" data-testid="conflict-version">
          {head}
        </div>
      ))}
      {details.map((d) =>
        d.values.map((list, i) => (
          <div key={`${d.label} ${i}`} className="conflict-detail small" data-testid="conflict-detail">
            <span className="muted">{d.label}</span> {list.length ? list.map((x, k) => <span key={k} className={`conflict-value ${x.changed ? 'conflict-mark' : ''}`}>{x.text}</span>) : <span className="muted conflict-value">none</span>}
          </div>
        )),
      )}
      {differs ? <Text rows={rows} empty={texts.map((x) => !x.trim())} /> : (
        <p className="muted small conflict-wide" data-testid="conflict-same-text">
          {details.length ? 'The text is the same in all versions.' : 'The words are the same. Only the layout of the text differs, for example the numbers of a list.'}
        </p>
      )}
    </div>
  );
}

/** from this many paragraphs on that are the same, they are folded up */
const FOLD = 3;

function Text({ rows, empty }: { rows: Row[]; empty: boolean[] }) {
  const [unfolded, setUnfolded] = useState<number[]>([]);
  const out: ReactNode[] = [];
  const show = (i: number) =>
    rows[i].cells.forEach((cell, k) => out.push(<Paragraph key={`${i} ${k}`} cell={cell} empty={empty[k] ? !i : null} />));
  for (let i = 0; i < rows.length; ) {
    let end = i;
    while (end < rows.length && rows[end].same) end++;
    // one paragraph stays on each side of a difference, to see where it is
    const [from, to] = [i ? i + 1 : i, end < rows.length ? end - 1 : end];
    const start = i;
    if (to - from >= FOLD && !unfolded.includes(start)) {
      if (from > i) show(i);
      out.push(
        <button key={`fold ${start}`} className="conflict-fold small" onClick={() => setUnfolded((u) => [...u, start])} data-testid="conflict-fold">
          {(to - from).toLocaleString('en')} paragraphs are the same. Show them
        </button>,
      );
      i = to;
    }
    for (; i < end; i++) show(i);
    if (i < rows.length) show(i++);
  }
  return <>{out}</>;
}

/** `empty`: this version has no text at all; true for the paragraph that says so */
function Paragraph({ cell, empty }: { cell: Cell | null; empty: boolean | null }) {
  if (empty) return <div className="conflict-text muted">No text</div>;
  if (!cell || empty === false) return <div className="conflict-text conflict-none" />;
  const kinds = cell.kind.split(' ');
  const last = kinds[kinds.length - 1];
  const depth = kinds.filter((k) => k === 'listItem').length;
  const look = [last.startsWith('heading') && 'conflict-heading', last === 'codeBlock' && 'conflict-code', kinds.includes('blockquote') && 'conflict-quote'].filter(Boolean).join(' ');
  return (
    <div className={`conflict-text ${look}`} style={depth ? { paddingLeft: `${depth * 1.2 + 0.6}em` } : undefined} data-testid="conflict-text">
      {cell.lead && <span className="muted">{cell.lead} </span>}
      {last === 'horizontalRule' ? (
        <span className={cell.changed ? 'conflict-mark' : 'muted'}>⁂</span>
      ) : cell.runs.length ? (
        cell.runs.map((r, i) => (
          <span key={i} className={[...r.marks.map((m) => `look-${m}`), r.changed && 'conflict-mark'].filter(Boolean).join(' ') || undefined}>
            {r.changed ? r.text.replace(/\n/g, '↵\n') : r.text}
          </span>
        ))
      ) : (
        <span className={cell.changed ? 'conflict-mark small' : 'muted small'}>(empty line)</span>
      )}
    </div>
  );
}
