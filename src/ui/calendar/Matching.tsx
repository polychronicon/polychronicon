// Matching a calendar to the others: a date pair, or an entry dated in both.

import type { CalendarEngine } from '../../core/cal/engine';
import { type CalSystem, dateGroups } from '../../core/cal/system';
import type { CalendarDef, CalendarMatch } from '../../core/cal/types';
import { makeId } from '../../core/id';
import type { Entry } from '../../core/model';
import { DatePartsInput, Seg } from './fields';
import { useTyped } from './kept';

interface Props {
  def: CalendarDef;
  calendars: CalendarDef[];
  matches: CalendarMatch[];
  setMatches: (m: CalendarMatch[]) => void;
  entries: Record<string, Entry>;
  sys: CalSystem;
}

function CountInput({ id, eng, value, onChange }: { id: string; eng: CalendarEngine; value: number | undefined; onChange: (n: number) => void }) {
  const field = useTyped(id, value === undefined ? '' : eng.countDigits(value).join('.'), (text) => {
    if (!text.trim()) return null;
    const n = eng.parseCount(text);
    if (typeof n === 'string') return n;
    onChange(n);
    return null;
  });
  return (
    <span className="dp">
      <input value={field.value} placeholder="0.0.0.0.0" onChange={field.onChange} onBlur={field.commit} onKeyDown={(e) => e.key === 'Enter' && field.commit()} />
      {field.note}
    </span>
  );
}

export function MatchingSection({ def, calendars, matches, setMatches, entries, sys }: Props) {
  const mine = matches.filter((m) => m.a === def.id || m.b === def.id);
  const others = calendars.filter((c) => c.id !== def.id);
  const isMain = calendars[0]?.id === def.id;
  const status = sys.status.get(def.id);
  const update = (id: string, fn: (m: CalendarMatch) => CalendarMatch) => setMatches(matches.map((m) => (m.id === id ? fn(m) : m)));
  const dated = Object.values(entries).filter((e) => e.tags.some((t) => ['year', 'count'].includes(t.type)));

  const add = (kind: CalendarMatch['kind']) => {
    const other = others[0];
    if (!other) return;
    const me = sys.engine(def.id)!;
    const ot = sys.engine(other.id)!;
    const m: CalendarMatch = { id: makeId('m'), a: def.id, b: other.id, kind };
    if (kind === 'dates') {
      if (me.isCount) m.aCount = 0;
      else m.aDate = { year: 1, item: 0, day: 1 };
      if (ot.isCount) m.bCount = 0;
      else m.bDate = { year: 1, item: 0, day: 1 };
    }
    setMatches([...matches, m]);
  };

  return (
    <div className="cf-section" data-testid="cf-matching">
      <p className={`small ${status === 'unmatched' ? 'warn' : 'muted'}`}>
        {isMain
          ? 'This is the main calendar: the others are matched to it, directly or through each other.'
          : status === 'matched'
            ? 'Matched: dates convert between this calendar and the others.'
            : 'Not matched yet: conversions to and from this calendar are placeholders until you add a match.'}
      </p>
      <p className="muted small">
        One match is enough to line two calendars up. Any further matches act as checks: if they disagree, you’ll see by how many days.
      </p>
      {mine.map((m) => {
        const flip = m.b === def.id;
        const myDate = flip ? m.bDate : m.aDate;
        const myCount = flip ? m.bCount : m.aCount;
        const otherId = flip ? m.a : m.b;
        const otherDate = flip ? m.aDate : m.bDate;
        const otherCount = flip ? m.aCount : m.bCount;
        const me = sys.engine(def.id);
        const ot = sys.engine(otherId);
        const st = sys.matchStates.find((s) => s.match.id === m.id);
        const setSide = (mineSide: boolean, patch: Partial<{ date: CalendarMatch['aDate']; count: number }>) =>
          update(m.id, (x) => {
            const aSide = mineSide !== flip;
            const y = { ...x };
            if ('date' in patch) y[aSide ? 'aDate' : 'bDate'] = patch.date;
            if ('count' in patch) y[aSide ? 'aCount' : 'bCount'] = patch.count;
            return y;
          });
        const entry = m.entry ? entries[m.entry] : undefined;
        const entryCals = entry ? new Set(dateGroups(entry.tags, calendars[0].id).map((g) => g.calendar)) : null;
        const needsDates = !!entryCals && !(entryCals.has(def.id) && entryCals.has(otherId));
        return (
          <div className={`cf-card match ${st?.ok ? '' : 'bad'}`} key={m.id} data-testid="cf-match">
            <div className="cf-row">
              <Seg value={m.kind} options={[['dates', 'Same day'], ['event', 'Shared event']]} onChange={(k) => update(m.id, (x) => ({ ...x, kind: k }))} />
              <span className="muted small">with</span>
              <select
                value={otherId}
                onChange={(e) =>
                  update(m.id, (x) => {
                    const o = e.target.value;
                    const oe = sys.engine(o);
                    return flip
                      ? { ...x, a: o, aDate: oe?.isCount ? undefined : { year: 1, item: 0, day: 1 }, aCount: oe?.isCount ? 0 : undefined }
                      : { ...x, b: o, bDate: oe?.isCount ? undefined : { year: 1, item: 0, day: 1 }, bCount: oe?.isCount ? 0 : undefined };
                  })
                }
                data-testid="cf-match-other"
              >
                {others.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button className="ghost danger" onClick={() => setMatches(matches.filter((x) => x.id !== m.id))} type="button" title="Remove this match">
                ×
              </button>
            </div>
            {m.kind === 'dates' ? (
              <div className="cf-col">
                <div className="cf-sentence">
                  <span className="muted small">{def.name}:</span>
                  {me?.isCount ? (
                    <CountInput id={`${m.id} mine`} eng={me} value={myCount} onChange={(n) => setSide(true, { count: n })} />
                  ) : (
                    <DatePartsInput id={`${m.id} mine`} eng={me ?? null} value={myDate} onChange={(v) => v && setSide(true, { date: v })} testId="cf-match-mine" />
                  )}
                </div>
                <div className="cf-sentence">
                  <span className="muted small">is the same day as {ot?.name}:</span>
                  {ot?.isCount ? (
                    <CountInput id={`${m.id} other`} eng={ot} value={otherCount} onChange={(n) => setSide(false, { count: n })} />
                  ) : (
                    <DatePartsInput id={`${m.id} other`} eng={ot ?? null} value={otherDate} onChange={(v) => v && setSide(false, { date: v })} testId="cf-match-other-date" />
                  )}
                </div>
              </div>
            ) : (
              <div className="cf-col">
                <select value={m.entry ?? ''} onChange={(e) => update(m.id, (x) => ({ ...x, entry: e.target.value || undefined }))} data-testid="cf-match-entry">
                  <option value="">(choose an entry dated in both calendars)</option>
                  {m.entry && !entry && <option value={m.entry}>(an entry whose file is missing or can’t be read)</option>}
                  {dated.map((e) => {
                    const cals = new Set(dateGroups(e.tags, calendars[0].id).map((g) => g.calendar));
                    const both = cals.has(def.id) && cals.has(otherId);
                    return (
                      <option key={e.id} value={e.id}>
                        {e.title || 'Untitled'}
                        {both ? ' ✓' : ''}
                      </option>
                    );
                  })}
                </select>
                {needsDates ? (
                  <p className="muted small">
                    Give this entry a date in both calendars (in its <b>When</b> section, “+ date in another calendar”). The two dates are taken to be the same day.
                  </p>
                ) : null}
              </div>
            )}
            {st && (
              <p className={`small ${st.ok ? 'ok' : st.role === 'check' ? 'error' : 'warn'}`}>
                {st.role === 'anchor' ? '● ' : st.role === 'check' ? (st.ok ? '✓ ' : '✗ ') : '○ '}
                {st.message}
                {st.role === 'unused' && ' Until then this match does not count.'}
              </p>
            )}
          </div>
        );
      })}
      <div className="cf-row tight">
        <button onClick={() => add('dates')} disabled={!others.length} type="button" data-testid="cf-add-match-dates">
          + Match by a date
        </button>
        <button onClick={() => add('event')} disabled={!others.length} type="button" data-testid="cf-add-match-event">
          + Match by a shared event
        </button>
      </div>
    </div>
  );
}
