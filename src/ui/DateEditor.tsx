// The "When" section of an entry: its date in one or more calendars, plus that
// moment shown in every other calendar of the project.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CalendarEngine } from '../core/cal/engine';
import { convertedDate, dateGroups, switchedDate, systemOf } from '../core/cal/system';
import { inNewForm, ownDate, resolveLocal, shownWord, splitDate, type UnreadWord, unreadWords, withExtras, withoutWord, yearTag, yearToField } from '../core/dates';
import { aboutEra } from '../core/mistakes';
import { type Entry, isTimeTag, type Project, type Tag } from '../core/model';
import { useHandOver } from './editor/links';
import { useWhenNew } from './useWhenNew';

interface Props {
  project: Project;
  entry: Entry;
  /** `make` gives the new tags from those that the entry has now, or the same ones when nothing changes. Returns why they are refused. */
  onSetTags: (id: string, make: (now: Tag[]) => Tag[]) => string | null;
  /** the date of this entry is being typed, or (null) no longer */
  onTyping?: (id: string | null) => void;
  /** what is wrong with the date as it is now */
  children?: ReactNode;
}

const FIELDS = ['era', 'year', 'month', 'day', 'hour', 'minute', 'count'] as const;
type Draft = Record<(typeof FIELDS)[number], string>;
/** by calendar: the fields in which something was typed that is not passed on yet */
type Drafts = Record<string, Partial<Draft>>;
type Group = { calendar: string; tags: Tag[] };

const ofYear = (tags: Tag[]) => tags.filter((t) => t.type === 'era' || t.type === 'year');

const emptyDraft = (): Draft => ({ era: '', year: '', month: '', day: '', hour: '', minute: '', count: '' });
/** What is in the fields: the year as the writer sees it, and in `era` the name of the era that was chosen. */
export function draftOf(eng: CalendarEngine | undefined, tags: Tag[]): Draft {
  const d = emptyDraft();
  for (const t of splitDate(tags).read) if ((FIELDS as readonly string[]).includes(t.type)) d[t.type as keyof Draft] = t.value;
  if (!eng || eng.isCount) return d;
  const own = ownDate(eng, tags) ?? ownDate(eng, ofYear(tags));
  return { ...d, year: yearToField(eng, tags), era: own ? (own.era ?? '') : tags.find((t) => t.type === 'year')?.era || d.era };
}
const sameDraft = (a: Draft, b: Draft) => FIELDS.every((k) => a[k].trim() === b[k].trim());
const sameTags = (a: Tag[], b: Tag[]) => {
  const text = (tags: Tag[]) => JSON.stringify(tags.map((t) => [t.type, t.value, t.era, t.typed]));
  return text(a) === text(b);
};

/** What the fields say, always in the new form, see dates.ts. `before`: the date that was in them. */
export function tagsFromDraft(eng: CalendarEngine | undefined, d: Draft, before: Tag[]): Tag[] {
  if (sameDraft(d, draftOf(eng, before))) return before; // nothing was changed, or it was changed back: a date is not written anew for that
  // a second year and such stays as it is, whatever is typed
  const { read, extra } = splitDate(before);
  return withExtras(written(eng, d, read), extra);
}
function written(eng: CalendarEngine | undefined, d: Draft, before: Tag[]): Tag[] {
  const tags: Tag[] = FIELDS.filter((k) => d[k].trim()).map((k) => ({ type: k, value: d[k].trim() }));
  // words that a count has no fields for stay
  const counted = (t: Tag) => t.type === 'count' || t.type === 'hour' || t.type === 'minute';
  if (eng?.isCount) return [...tags.filter(counted), ...before.filter((t) => !counted(t))];
  if (!eng || !d.year.trim()) return tags;
  // the year of an era can't be counted on while the calendar has a fault
  if (!eng.ok && before.some((t) => t.type === 'era')) return tags;
  const own = ownDate(eng, before);
  // only the era is another one: the date stays where it is, also when it stands on a day that it does not name
  if (own && sameDraft({ ...d, era: '' }, { ...draftOf(eng, before), era: '' })) return inNewForm(eng, before, own, d.era);
  // a year that can't be read, such as one in an era that is not there, keeps its form: in the other one it could mean another year
  const was = draftOf(eng, before);
  if (d.year === was.year && d.era === was.era && !ownDate(eng, ofYear(before))) return [...ofYear(before), ...tags.filter((t) => t.type !== 'era' && t.type !== 'year')];
  const year = yearTag(eng, d.year, d.era);
  return tags.flatMap((t) => (t.type === 'era' ? [] : t.type === 'year' ? [year] : [t]));
}

/** the field that something is typed or chosen in, and not a button beside it */
const isField = (el: EventTarget | null) => el instanceof Element && el.matches('.date-group input, .date-group select');

export function DateEditor({ project, entry, onSetTags, onTyping, children }: Props) {
  const sys = systemOf(project);
  const main = sys.mainId;
  const [drafts, setDrafts] = useState<Drafts>({});
  const [error, setError] = useState<string | null>(null);
  const [showTime, setShowTime] = useState(false);
  // an undated entry can pick which calendar to type its date in
  const [override, setOverride] = useState<string | null>(null);
  /** calendars with empty fields for a date beside the first one */
  const [added, setAdded] = useState<string[]>([]);
  const written = useMemo(() => dateGroups(entry.tags, main), [entry.tags, main]);
  const groups: Group[] = written.length ? written : [{ calendar: sys.pick(override ?? project.view.calendar), tags: [] }];
  const shown: Group[] = [...groups, ...added.filter((c) => sys.engine(c) && !groups.some((g) => g.calendar === c)).map((calendar) => ({ calendar, tags: [] }))];
  const timeShown = showTime || written.some((g) => g.tags.some((t) => t.type === 'hour' || t.type === 'minute'));
  // what is typed belongs to the entry. It is passed on below, before it goes
  useWhenNew(entry.id, () => {
    setDrafts({});
    setError(null);
    setShowTime(false);
    setOverride(null);
    setAdded([]);
  });

  const join = (list: Group[], now: Tag[]): Tag[] => {
    const time = list.flatMap((g) =>
      g.tags.map((t): Tag => {
        const { calendar: _, ...tag } = t;
        return g.calendar === main ? tag : { ...tag, calendar: g.calendar };
      }),
    );
    return [...time, ...now.filter((t) => !isTimeTag(t))];
  };
  /** the tags of the entry with what is typed in the fields */
  const withTyped = (now: Tag[], typed: Drafts): Tag[] => {
    const list = dateGroups(now, main).map((g): Group => ({ ...g }));
    let changed = false;
    for (const [calendar, d] of Object.entries(typed)) {
      const g = list.find((x) => x.calendar === calendar);
      const eng = sys.engine(calendar);
      const before = g?.tags ?? [];
      const tags = tagsFromDraft(eng, { ...draftOf(eng, before), ...d }, before);
      if (sameTags(tags, before)) continue;
      changed = true;
      if (g) g.tags = tags;
      else list.push({ calendar, tags });
    }
    return changed ? join(list, now) : now;
  };
  const write = (make: (now: Tag[]) => Tag[]) => {
    const why = onSetTags(entry.id, make);
    setError(why);
    return why;
  };
  const type = (cal: string, k: keyof Draft, v: string) => {
    if (!written.length && cal === groups[0].calendar) setOverride(cal); // the fields stay in this calendar when another one is chosen for the views
    setDrafts((x) => ({ ...x, [cal]: { ...x[cal], [k]: v } }));
    onTyping?.(entry.id);
  };
  /** what was typed in the fields of a calendar becomes the date */
  const apply = (cal: string, chosen: Partial<Draft> = {}) => {
    const d = { ...drafts[cal], ...chosen };
    if (!Object.keys(d).length) return;
    const why = write((now) => withTyped(now, { [cal]: d }));
    setDrafts(({ [cal]: _, ...x }) => (why ? { ...x, [cal]: d } : x));
  };

  // A field passes on what was typed when it is left. A save, closing, or another entry or view can come before that. The words then stay in the
  // field too: the writer can be in the middle of them.
  const live = useRef({ entry, drafts, withTyped, onSetTags, onTyping });
  useLayoutEffect(() => {
    live.current = { entry, drafts, withTyped, onSetTags, onTyping };
  });
  const passOn = () => {
    const { entry: e, drafts: typed, withTyped: make, onSetTags: set } = live.current;
    if (Object.keys(typed).length) set(e.id, (now) => make(now, typed));
  };
  const pass = useHandOver(passOn, `The date of “${entry.title || 'Untitled'}”`);
  // a layout effect: its end comes before `live` has the next entry
  useLayoutEffect(
    () => () => {
      const { drafts: typed, onTyping: say } = live.current;
      if (Object.keys(typed).length) pass(passOn, () => Object.values(typed).flatMap((d) => Object.values(d)).join(' '));
      say?.(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entry.id],
  );

  const switchCalendar = (from: string, to: string) => {
    if (added.includes(from)) return setAdded((x) => x.map((c) => (c === from ? to : c)));
    // nothing written yet: just switch the calendar the fields are in
    if (!written.length) return setOverride(to);
    write((now) =>
      join(
        dateGroups(now, main).map((x) => {
          return x.calendar === from ? { calendar: to, tags: switchedDate(sys, from, to, x.tags) } : x;
        }),
        now,
      ),
    );
  };

  const used = new Set(shown.map((g) => g.calendar));
  const addCalendar = () => {
    const to = project.calendars.find((c) => !used.has(c.id))?.id;
    if (!to) return;
    const tags = convertedDate(sys, shown[0].calendar, to, shown[0].tags);
    if (tags) write((now) => join([...dateGroups(now, main), { calendar: to, tags }], now));
    else setAdded((x) => [...x, to]);
  };
  const removeWord = (cal: string, word: UnreadWord) =>
    write((now) =>
      join(
        dateGroups(now, main).map((g) => (g.calendar === cal ? { calendar: cal, tags: withoutWord(g.tags, word) } : g)),
        now,
      ),
    );
  const removeGroup = (cal: string) => {
    setAdded((x) => x.filter((c) => c !== cal));
    setDrafts(({ [cal]: _, ...x }) => x);
    if (written.some((g) => g.calendar === cal)) write((now) => join(dateGroups(now, main).filter((g) => g.calendar !== cal), now));
  };

  const { date, dates } = sys.resolve(entry.tags);

  return (
    <section
      onFocus={(e) => isField(e.target) && onTyping?.(entry.id)}
      onBlur={(e) => isField(e.relatedTarget) && e.currentTarget.contains(e.relatedTarget) || onTyping?.(null)}
      data-testid="date-editor"
    >
      <label className="field-label">When</label>
      {shown.map((g, gi) => {
        const eng = sys.engine(g.calendar);
        const d = { ...draftOf(eng, g.tags), ...drafts[g.calendar] };
        const read = eng?.ok && !eng.isCount ? resolveLocal(eng, tagsFromDraft(eng, d, g.tags)).date : null;
        const about = read && aboutEra(eng!, read);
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
              onChange={(e) => type(g.calendar, k, e.target.value)}
              onBlur={() => apply(g.calendar)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                apply(g.calendar);
                onTyping?.(null);
              }}
              data-testid={gi === 0 ? testId : `${testId}-${gi}`}
            />
          </label>
        );
        const itemNames = eng
          ? [...new Map(eng.phases.flatMap((p) => p.engine.items).map((it) => [it.name, it])).values()]
          : [];
        const unknown = !eng;
        const unread = unreadWords(eng, g.tags);
        const words = (noPlace: boolean, heading: string) => {
          const list = unread.filter((w) => w.noPlace === noPlace);
          if (!list.length) return null;
          return (
            <div className="unread small" data-testid={noPlace ? 'date-no-place' : 'date-second'}>
              <span className="muted">{heading}</span>
              {list.map((w) => {
                const value = shownWord(eng, g.tags, w.atYear ? w : g.tags[w.at]);
                return (
                  <span className="unread-word" key={`${w.at} ${w.atYear ?? ''}`}>
                    <span>
                      {w.type} “{value}”{w.era ? `, era “${w.era}”` : ''}
                    </span>
                    <button className="link-btn" onClick={() => removeWord(g.calendar, w)} title="Take this word away" aria-label={`Take away ${w.type} ${value}`}>
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          );
        };
        return (
          <div className="date-group" key={gi}>
            {(project.calendars.length > 1 || shown.length > 1) && (
              <div className="date-cal-row">
                <select
                  value={g.calendar}
                  onChange={(e) => switchCalendar(g.calendar, e.target.value)}
                  title="The calendar this date is written in. Switching converts the date between matched calendars. Otherwise, and when it can’t be read, its words stay."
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
              <p className="small" data-testid="date-written">{dates.find((x) => x.calendar === g.calendar)?.written}</p>
            ) : eng!.isCount ? (
              <div className="date-grid">
                {textField('count', `Count (${(eng!.def.structure.units ?? []).map((u) => u.name).reverse().join('.')})`, 'date-count', '0.0.0.0.0')}
                {timeShown && textField('hour', `Hour (0–${eng!.def.time.hours - 1})`, 'date-hour')}
                {timeShown && textField('minute', 'Minute', 'date-minute')}
              </div>
            ) : (
              <div className="date-grid">
                {textField('year', 'Year', 'date-year', '—', about?.year && `= ${about.year}`)}
                <label>
                  Era
                  <select value={d.era} onChange={(e) => apply(g.calendar, { era: e.target.value })} data-testid={gi === 0 ? 'date-era' : `date-era-${gi}`}>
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
                  <select value={d.month} onChange={(e) => apply(g.calendar, { month: e.target.value })} data-testid={gi === 0 ? 'date-month' : `date-month-${gi}`}>
                    <option value="">—</option>
                    {itemNames.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                        {m.kind === 'intercalary' ? ' (festival)' : ''}
                      </option>
                    ))}
                    {d.month && !itemNames.some((m) => m.name === d.month) && <option value={d.month}>{d.month}</option>}
                  </select>
                </label>
                {textField('day', 'Day', 'date-day')}
                {timeShown && textField('hour', `Hour (0–${eng!.def.time.hours - 1})`, 'date-hour')}
                {timeShown && textField('minute', 'Minute', 'date-minute')}
              </div>
            )}
            {words(true, 'This calendar has no place for:')}
            {words(false, 'Not read, as the date has one already:')}
            {/* of what is typed; of the date as it is, it stands below */}
            {about?.wrong && drafts[g.calendar] && (
              <p className="warn small" data-testid={gi === 0 ? 'date-era-wrong' : `date-era-wrong-${gi}`}>
                {about.wrong}
              </p>
            )}
          </div>
        );
      })}
      <div className="date-actions">
        {!timeShown && (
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
      ) : null}
      {children}
      {date ? (
        <>
          <p className="muted small" data-testid="date-label">
            {date.label}
            {date.precision === 'day' && sys.dayDetails(date.calendar, date.day).length ? ` · ${sys.dayDetails(date.calendar, date.day).join(' · ')}` : ''}
          </p>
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
      ) : !dates.length ? (
        <p className="muted small">Undated — placed by its connections.</p>
      ) : null}
    </section>
  );
}
