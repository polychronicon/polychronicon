import { systemOf } from '../core/cal/system';
import type { NodePos } from '../core/layout';
import type { Project } from '../core/model';
import { dateLabel } from './dateLabel';

/** Why a card has the sign of a wrong place: docs/designs/show-mistakes.md, "Places". */
export function whyWrong(p: Project, id: string, wrong: NonNullable<NodePos['wrong']>): string {
  if (wrong.kind === 'date') {
    const sys = systemOf(p);
    const date = sys.entryDate(p.entries[id]);
    return `This card does not stand at its date${date ? `, ${dateLabel(sys, p.view.calendar, date).text}` : ''}.`;
  }
  const other = `“${p.entries[wrong.other]?.title || 'Untitled'}”`;
  return wrong.kind === 'before' ? `This card stands before ${other}, which it follows.` : `This card stands after ${other}, which follows it.`;
}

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
