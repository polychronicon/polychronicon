// The "When" section of an entry: its date in one or more calendars, plus that
// moment shown in every other calendar of the project.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Precision } from '../core/cal/engine';
import { dateGroups, systemOf } from '../core/cal/system';
import { resolveLocal, tagsForLocal } from '../core/dates';
import { type Entry, isTimeTag, type Project, type Tag } from '../core/model';
import { useWhenNew } from './useWhenNew';

interface Props {
  project: Project;
  entry: Entry;
  onSetTags: (id: string, tags: Tag[]) => string | null;
  /** the fields were cleared while a date was in them that was refused, for this reason */
  onDropped?: (entry: Entry, reason: string) => void;
}

const FIELDS = ['era', 'year', 'month', 'day', 'hour', 'minute', 'count'] as const;
type Draft = Record<(typeof FIELDS)[number], string>;

const emptyDraft = (): Draft => ({ era: '', year: '', month: '', day: '', hour: '', minute: '', count: '' });
function draftOf(tags: Tag[]): Draft {
  const d = emptyDraft();
  for (const t of tags) if ((FIELDS as readonly string[]).includes(t.type)) d[t.type as keyof Draft] = t.value;
  return d;
}

export function DateEditor({ project, entry, onSetTags, onDropped }: Props) {
  const sys = systemOf(project);
  const main = sys.mainId;
  const groups = useMemo(() => {
    const g = dateGroups(entry.tags, main);
    return g.length ? g : [{ calendar: sys.pick(project.view.calendar), tags: [] as Tag[] }];
  }, [entry.id, entry.tags, main, sys, project.view.calendar]);
  /** what is in the fields of a calendar, once something was typed there */
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState<string | null>(null);
  /** why the date that is in the fields now was refused */
  const refused = useRef<string | null>(null);
  const withTime = () => groups.some((g) => g.tags.some((t) => t.type === 'hour' || t.type === 'minute'));
  const [showTime, setShowTime] = useState(withTime);
  // an undated entry can pick which calendar to type its date in
  const [override, setOverride] = useState<string | null>(null);
  const shown = !entry.tags.some(isTimeTag) && override ? [{ calendar: override, tags: [] as Tag[] }] : groups;
  // what is typed belongs to the entry, and to the date that it had: undo can change that under the fields
  useWhenNew(groups, () => {
    setDrafts({});
    setError(null);
    setShowTime(withTime());
  });
  useWhenNew(entry.id, () => setOverride(null));
  useEffect(
    () => () => {
      if (refused.current) onDropped?.(entry, refused.current);
      refused.current = null;
    },
    [entry.id, groups],
  );

  const writeTags = (byCal: { calendar: string; tags: Tag[] }[]) => {
    const others = entry.tags.filter((t) => !isTimeTag(t));
    const time: Tag[] = [];
    for (const g of byCal)
      for (const t of g.tags) {
        const tag: Tag = { type: t.type, value: t.value };
        if (g.calendar !== main) tag.calendar = g.calendar;
        time.push(tag);
      }
    const err = onSetTags(entry.id, [...time, ...others]);
    setError(err);
    refused.current = err;
    return err;
  };

  const tagsFromDraft = (d: Draft): Tag[] =>
    FIELDS.filter((k) => d[k].trim()).map((k) => ({ type: k, value: d[k].trim() }));

  const apply = (cal: string, d: Draft) => {
    setDrafts((x) => ({ ...x, [cal]: d }));
    writeTags(shown.map((g) => ({ calendar: g.calendar, tags: g.calendar === cal ? tagsFromDraft(d) : g.tags })));
  };

  /** the moment of a group, for converting it into another calendar */
  const momentOf = (cal: string, tags: Tag[]): { abs: number; precision: Precision } | null => {
    const eng = sys.engine(cal);
    if (!eng) return null;
    const r = resolveLocal(eng, tags);
    return r.ok && r.date ? { abs: sys.abs(cal, r.date.local), precision: r.date.precision } : null;
  };

  const converted = (to: string, m: { abs: number; precision: Precision } | null): Tag[] => {
    const eng = sys.engine(to);
    if (!m || !eng || !eng.ok) return [];
    const local = sys.local(to, m.abs);
    if (!eng.inUse(Math.floor(local))) return [];
    return tagsForLocal(eng, local, m.precision);
  };

  const switchCalendar = (from: string, to: string) => {
    if (!entry.tags.some(isTimeTag)) {
      // nothing written yet: just switch the calendar the fields are in
      setDrafts((x) => ({ ...x, [to]: emptyDraft() }));
      setOverride(to);
      return;
    }
    const g = shown.find((x) => x.calendar === from)!;
    const m = momentOf(from, g.tags);
    writeTags(shown.map((x) => (x.calendar === from ? { calendar: to, tags: converted(to, m) } : x)));
  };

  const addCalendar = () => {
    const used = new Set(shown.map((g) => g.calendar));
    const to = project.calendars.find((c) => !used.has(c.id));
    if (!to) return;
    const m = momentOf(shown[0].calendar, shown[0].tags);
    writeTags([...shown.map((g) => ({ calendar: g.calendar, tags: g.tags })), { calendar: to.id, tags: converted(to.id, m) }]);
  };
  const removeGroup = (cal: string) => writeTags(shown.filter((g) => g.calendar !== cal));

  const resolved = sys.resolve(entry.tags);
  const date = resolved.ok ? resolved.date : null;
  const used = new Set(shown.map((g) => g.calendar));

  return (
    <section data-testid="date-editor">
      <label className="field-label">When</label>
      {shown.map((g, gi) => {
        const eng = sys.engine(g.calendar);
        const d = drafts[g.calendar] ?? draftOf(g.tags);
        const set = (k: keyof Draft, v: string) => setDrafts((x) => ({ ...x, [g.calendar]: { ...d, [k]: v } }));
        const commit = (k: keyof Draft, v: string) => apply(g.calendar, { ...d, [k]: v });
        const textField = (k: keyof Draft, label: string, testId: string, placeholder = '—') => (
          <label>
            {label}
            <input
              value={d[k]}
              placeholder={placeholder}
              onChange={(e) => set(k, e.target.value)}
              onBlur={() => apply(g.calendar, d)}
              onKeyDown={(e) => e.key === 'Enter' && apply(g.calendar, d)}
              data-testid={gi === 0 ? testId : `${testId}-${gi}`}
            />
          </label>
        );
        const itemNames = eng
          ? [...new Map(eng.phases.flatMap((p) => p.engine.items).map((it) => [it.name, it])).values()]
          : [];
        const unknown = !eng;
        return (
          <div className="date-group" key={g.calendar}>
            {(project.calendars.length > 1 || shown.length > 1) && (
              <div className="date-cal-row">
                <select
                  value={g.calendar}
                  onChange={(e) => switchCalendar(g.calendar, e.target.value)}
                  title="The calendar this date is written in. Switching converts the date."
                  data-testid={gi === 0 ? 'date-calendar' : `date-calendar-${gi}`}
                >
                  {unknown && <option value={g.calendar}>(missing calendar)</option>}
                  {project.calendars.map((c) => (
                    <option key={c.id} value={c.id} disabled={c.id !== g.calendar && used.has(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {shown.length > 1 && (
                  <button className="link-btn" onClick={() => removeGroup(g.calendar)} title="Remove this date">
                    ×
                  </button>
                )}
              </div>
            )}
            {unknown ? (
              <p className="error small">This date is written in a calendar that isn’t in this project.</p>
            ) : eng!.isCount ? (
              <div className="date-grid">{textField('count', `Count (${(eng!.def.structure.units ?? []).map((u) => u.name).reverse().join('.')})`, 'date-count', '0.0.0.0.0')}</div>
            ) : (
              <div className="date-grid">
                <label>
                  Era
                  <select value={d.era} onChange={(e) => commit('era', e.target.value)} data-testid={gi === 0 ? 'date-era' : `date-era-${gi}`}>
                    <option value="">—</option>
                    {eng!.def.eras.map((er) => (
                      <option key={er.id} value={er.name}>
                        {er.name}
                      </option>
                    ))}
                    {!eng!.def.yearZero && eng!.def.beforeLabel && <option value={eng!.def.beforeLabel}>{eng!.def.beforeLabel}</option>}
                  </select>
                </label>
                {textField('year', 'Year', 'date-year')}
                <label>
                  Month
                  <select value={d.month} onChange={(e) => commit('month', e.target.value)} data-testid={gi === 0 ? 'date-month' : `date-month-${gi}`}>
                    <option value="">—</option>
                    {itemNames.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                        {m.kind === 'intercalary' ? ' (festival)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {textField('day', 'Day', 'date-day')}
                {showTime && textField('hour', `Hour (0–${eng!.def.time.hours - 1})`, 'date-hour')}
                {showTime && textField('minute', 'Minute', 'date-minute')}
              </div>
            )}
          </div>
        );
      })}
      <div className="date-actions">
        {!showTime && (
          <button className="link-btn" onClick={() => setShowTime(true)}>
            + time of day
          </button>
        )}
        {project.calendars.length > shown.length && entry.tags.some(isTimeTag) && (
          <button className="link-btn" onClick={addCalendar} title="Record this moment in another calendar too, for example as it was written in that culture" data-testid="date-add-calendar">
            + date in another calendar
          </button>
        )}
      </div>
      {error ? (
        <p className="error small" data-testid="date-error">
          {error}
        </p>
      ) : !resolved.ok ? (
        <p className="error small" data-testid="date-error">
          {resolved.error}
        </p>
      ) : date ? (
        <>
          <p className="muted small" data-testid="date-label">
            {date.label}
            {date.precision === 'day' && sys.dayDetails(date.calendar, date.day).length ? ` · ${sys.dayDetails(date.calendar, date.day).join(' · ')}` : ''}
          </p>
          {date.others.map((o) =>
            o.diff ? (
              <p key={o.calendar} className="warn small">
                The {sys.def(o.calendar)?.name} date is {Math.abs(o.diff)} day{Math.abs(o.diff) === 1 ? '' : 's'} {o.diff > 0 ? 'later' : 'earlier'} than the{' '}
                {sys.def(date.calendar)?.name} one. The first date places the entry.
              </p>
            ) : null,
          )}
          {project.calendars.length > 1 && (
            <div className="concordance" data-testid="concordance">
              {project.calendars
                .filter((c) => c.id !== date.calendar)
                .map((c) => {
                  const s = sys.format(c.id, date.day, date.precision);
                  return (
                    <div key={c.id}>
                      <span className="muted">{c.name}</span>
                      <span>{s === '—' ? 'not in use' : date.precision === 'day' ? s : `≈ ${s}`}</span>
                      {sys.status.get(c.id) === 'unmatched' && <span className="warn" title="Not matched to the main calendar yet, so this conversion is a placeholder">not matched</span>}
                    </div>
                  );
                })}
            </div>
          )}
        </>
      ) : (
        <p className="muted small">Undated — placed by its connections.</p>
      )}
    </section>
  );
}
