// How a mistake shows: the sign on cards, lines and in lists, its reason in the details panel, and the count with the list of all of them.
// What is a mistake is decided in core/mistakes.ts.

import type { Mistake, Signs } from '../core/mistakes';
import type { Project } from '../core/model';

/** The sign of a mistake. Its shape says it as well as its color. Without `why`, the reason stands beside it. */
export function Sign({ why }: { why: string }) {
  return (
    <span className="sign" {...(why ? { role: 'img', 'aria-label': why, title: why } : { 'aria-hidden': true })} data-testid="sign">
      <svg viewBox="0 0 16 15" width="13" height="12" aria-hidden="true">
        <path d="M8 1 15 14H1Z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M8 5.2v4.2M8 11.4v1" stroke="#201508" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** the reasons of several mistakes, for the one sign that stands for all of them */
export const reasonsOf = (list: Mistake[]) => list.map((m) => m.reason).join('\n');

/** The sign of an entry in a list; nothing when nothing is wrong. */
export const SignOf = ({ list }: { list: Mistake[] }) => (list.length ? <Sign why={reasonsOf(list)} /> : null);

export type OnMeant = (m: Mistake, meant: boolean) => void;

function MeantButton({ mistake: m, onMeant }: { mistake: Mistake; onMeant: OnMeant }) {
  if (m.kind === 'damaged') return null;
  return (
    <button
      className="linklike"
      onClick={() => onMeant(m, !m.meant)}
      title={m.meant ? 'Show the sign again, and count this' : 'Hide the sign. It stays in the list of mistakes, where you can bring it back.'}
      data-testid={m.meant ? 'show-again' : 'is-meant'}
    >
      {m.meant ? 'Show again' : 'This is meant'}
    </button>
  );
}

/** The reasons in the details panel, there where the mistakes can be repaired. */
export function Reasons({ list, onMeant, more }: { list: Mistake[]; onMeant: OnMeant; more?: (m: Mistake) => React.ReactNode }) {
  return (
    <>
      {list.map((m) => (
        <div key={m.key} className={`reason ${m.meant ? 'meant' : ''}`} data-testid="reason" data-kind={m.kind}>
          <Sign why="" />
          <div>
            {m.reason}
            <span className="reason-acts">
              {more?.(m)}
              <MeantButton mistake={m} onMeant={onMeant} />
            </span>
          </div>
        </div>
      ))}
    </>
  );
}

/** The count in the toolbar. It is not there when there is nothing to show. */
export function MistakesButton({ signs, open, onClick }: { signs: Signs; open: boolean; onClick: () => void }) {
  const n = signs.open.length;
  if (!n && !signs.meant.length && !open) return null;
  const say = n ? `${n.toLocaleString()} mistake${n === 1 ? '' : 's'} to look at` : signs.meant.length ? 'Every mistake is meant' : 'No mistakes';
  return (
    <button className={`mistakes-btn ${n ? '' : 'quiet'} ${open ? 'on-btn' : ''}`} onClick={onClick} title={say} aria-label={say} aria-expanded={open} data-testid="mistakes-btn">
      <Sign why="" />
      {n > 0 && <span data-testid="mistakes-count">{n.toLocaleString()}</span>}
    </button>
  );
}

/** What a mistake is about, for its line in the list. */
function nameOf(p: Project, m: Mistake): string {
  if (m.kind === 'damaged') return m.on[0];
  if (m.kind === 'calendar') return p.calendars.find((c) => c.id === m.on[0])?.name || 'Calendar';
  const title = (id: string) => p.entries[id]?.title || 'Untitled';
  return m.kind === 'order' ? `${title(m.on[0])} → ${title(m.on[1])}` : title(m.on[0]);
}

/** All mistakes: those to look at, and those that are meant, which can be brought back here. */
export function MistakesList(props: { project: Project; signs: Signs; order: string[]; onGo: (m: Mistake) => void; onMeant: OnMeant; onClose: () => void }) {
  const { project, signs } = props;
  const rank = new Map(props.order.map((id, i) => [id, i]));
  const sorted = (list: Mistake[]) => [...list].sort((a, b) => (rank.get(a.on[0]) ?? -1) - (rank.get(b.on[0]) ?? -1)); // files and calendars first
  const part = (list: Mistake[], label: string, testId: string) => (
    <div data-testid={testId}>
      <div className="field-label">{label}</div>
      {sorted(list).map((m) => (
        <div key={m.key} className={`mistake ${m.meant ? 'meant' : ''}`} data-testid="mistake" data-kind={m.kind}>
          <button className="mistake-go" onClick={() => props.onGo(m)} title={m.kind === 'damaged' ? 'Show the file in its folder' : m.kind === 'calendar' ? 'Open this calendar' : 'Go there'} data-testid="mistake-go">
            <b>{nameOf(project, m)}</b>
            <span>{m.reason}</span>
          </button>
          <MeantButton mistake={m} onMeant={props.onMeant} />
        </div>
      ))}
    </div>
  );
  return (
    <aside className="mistakes" aria-label="Mistakes" data-testid="mistakes-list">
      <div className="tl-list-head">
        <b>Mistakes</b>
        <span className="muted small">What can’t be right, or can’t be read</span>
        <button className="ghost" onClick={props.onClose} title="Close" aria-label="Close" data-testid="mistakes-close">
          ×
        </button>
      </div>
      <div className="tl-list-body">
        {!signs.open.length && <p className="muted small">Nothing to look at.</p>}
        {signs.open.length > 0 && part(signs.open, 'To look at', 'mistakes-open')}
        {signs.meant.length > 0 && part(signs.meant, 'Meant', 'mistakes-meant')}
      </div>
    </aside>
  );
}
