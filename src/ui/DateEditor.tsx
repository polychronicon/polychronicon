// The "When" section of an entry: its date in one or more calendars, plus that
// moment shown in every other calendar of the project.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CalendarEngine, Precision } from '../core/cal/engine';
import { dateGroups, systemOf } from '../core/cal/system';
import { inNewForm, ownDate, resolveLocal, tagsForLocal, yearTag, yearToField } from '../core/dates';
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
/** What is in the fields: the year as the writer sees it, and in `era` the name of the era that was chosen. */
function draftOf(eng: CalendarEngine | undefined, tags: Tag[]): Draft {
  const d = emptyDraft();
  for (const t of tags) if ((FIELDS as readonly string[]).includes(t.type)) d[t.type as keyof Draft] = t.value;
  if (!eng?.ok || eng.isCount) return d;
  const own = ownDate(eng, tags);
  return { ...d, year: yearToField(eng, tags), era: own ? (own.era ?? '') : tags.find((t) => t.type === 'year')?.era || d.era };
}
const sameDraft = (a: Draft, b: Draft) => FIELDS.every((k) => a[k].trim() === b[k].trim());

/** What the fields say about the era of a date: the year inside it, the era that it has by itself, and what is wrong. */
function aboutEra(eng: CalendarEngine, tags: Tag[]): { year: string | null; automatic: string | null; wrong: string | null } | null {
  const r = resolveLocal(eng, tags);
  if (!r.ok || !r.date) return null;
  const { local, precision, chosen } = r.date;
  const from = Math.floor(local);
  const shown = eng.eraShown(from, eng.lastDayOf(local, precision), chosen?.id);
  const automatic = eng.eraAt(from)?.name ?? null;
  const year = shown && eng.eraYearLabel(shown.era, shown.day);
  if (chosen && !chosen.id) return { year, automatic, wrong: `There is no era called ${chosen.name}.` };
  if (chosen && shown && shown.day === null) {
    const { first, last } = eng.rangeOf(chosen.id!)!;
    const ended = last < from;
    return { year, automatic, wrong: `${shown.era.name} ${ended ? 'ended' : 'begins'} in ${eng.yearLabelOfYear(eng.yearOf(ended ? last : first))}.` };
  }
  const gap = !chosen && eng.gaps().some((g) => g.first <= from && from <= g.last);
  return { year, automatic, wrong: gap ? `There is no era in ${eng.yearLabelOfYear(eng.yearOf(from))}.` : null };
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
        if (t.era) tag.era = t.era;
        time.push(tag);
      }
    const err = onSetTags(entry.id, [...time, ...others]);
    refuse(err);
    return err;
  };
  const refuse = (why: string | null) => {
    setError(why);
    refused.current = why;
  };

  /** Always in the new form, see dates.ts. A string: why the year is refused. */
  const tagsFromDraft = (cal: string, d: Draft): Tag[] | string => {
    const eng = sys.engine(cal);
    const tags: Tag[] = FIELDS.filter((k) => d[k].trim()).map((k) => ({ type: k, value: d[k].trim() }));
    if (!eng?.ok || eng.isCount || !d.year.trim()) return tags;
    const before = shown.find((g) => g.calendar === cal)!.tags;
    const own = ownDate(eng, before);
    // only the era is another one: the date stays where it is, also when it stands on a day that it does not name
    if (own && sameDraft({ ...d, era: '' }, { ...draftOf(eng, before), era: '' })) return inNewForm(eng, before, own, d.era);
    const year = yearTag(eng, d.year, d.era);
    return 'error' in year ? year.error : tags.flatMap((t) => (t.type === 'era' ? [] : t.type === 'year' ? [year] : [t]));
  };

  const apply = (cal: string, d: Draft) => {
    const before = shown.find((g) => g.calendar === cal)!.tags;
    if (sameDraft(d, draftOf(sys.engine(cal), before))) {
      // nothing was changed, or it was changed back: a date is not written anew for that
      setDrafts(({ [cal]: _, ...x }) => x);
      return refuse(null);
    }
    setDrafts((x) => ({ ...x, [cal]: d }));
    const tags = tagsFromDraft(cal, d);
    if (typeof tags === 'string') return refuse(tags);
    writeTags(shown.map((g) => ({ calendar: g.calendar, tags: g.calendar === cal ? tags : g.tags })));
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
        const d = drafts[g.calendar] ?? draftOf(eng, g.tags);
        const now = drafts[g.calendar] ? tagsFromDraft(g.calendar, d) : g.tags;
        const about = eng?.ok && !eng.isCount && typeof now !== 'string' ? aboutEra(eng, now) : null;
        const set = (k: keyof Draft, v: string) => setDrafts((x) => ({ ...x, [g.calendar]: { ...d, [k]: v } }));
        const commit = (k: keyof Draft, v: string) => apply(g.calendar, { ...d, [k]: v });
        const textField = (k: keyof Draft, label: string, testId: string, placeholder = '—', beside?: string | null) => (
          <label>
            <span>
              {label}
              {beside && (
                <span className="era-year" data-testid={gi === 0 ? 'date-era-year' : `date-era-year-${gi}`}>
                  {beside}
                </span>
              )}
            </span>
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
                {textField('year', 'Year', 'date-year', '—', about?.year && `= ${about.year}`)}
                <label>
                  Era
                  <select value={d.era} onChange={(e) => commit('era', e.target.value)} data-testid={gi === 0 ? 'date-era' : `date-era-${gi}`}>
                    <option value="">{about ? `By date (${about.automatic ?? 'no era'})` : 'By date'}</option>
                    {[...new Set(eng!.def.eras.map((er) => er.name))].map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    {d.era && !eng!.def.eras.some((er) => er.name === d.era) && <option value={d.era}>{d.era}</option>}
                  </select>
                </label>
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
            {about?.wrong && (
              <p className="warn small" data-testid={gi === 0 ? 'date-era-wrong' : `date-era-wrong-${gi}`}>
                {about.wrong}
              </p>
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
                  const s = sys.format(c.id, date.day, date.precision, { chosen: date.others.find((o) => o.calendar === c.id)?.chosen?.id });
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
