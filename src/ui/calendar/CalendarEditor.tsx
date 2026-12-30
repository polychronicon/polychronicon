// The calendar editor: every calendar of the project, edited as a draft and applied
// together with Done (so a half-finished calendar never moves anything on the timeline).

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { checkCalendar } from '../../core/cal/checks';
import { compile } from '../../core/cal/engine';
import { applyCalendars, keepErasAtFirst } from '../../core/cal/projectOps';
import { CalSystem, dateGroups } from '../../core/cal/system';
import { duplicateDef } from '../../core/cal/templates';
import type { CalendarDef, CalendarMatch } from '../../core/cal/types';
import type { Project } from '../../core/model';
import { useModal } from '../useModal';
import type { Leaving } from '../useProject';
import { YearInput } from './fields';
import { AskKept, KeptIn, KeptProvider, type KeptText, STEPS, useKept } from './kept';
import { MatchingSection } from './Matching';
import { NewCalendar } from './NewCalendar';
import { Relationships } from './Relationships';
import { BasicsSection, ErasSection, MoonsSection, ReformsSection, RulesSection, SeasonsSection, type SectionProps, TimeSection, WeeksSection, YearSection } from './sections';
import { YearGrid } from './YearGrid';

type SectionId = 'basics' | 'year' | 'rules' | 'weeks' | 'eras' | 'moons' | 'seasons' | 'time' | 'reforms' | 'matching';

const SECTIONS: { id: SectionId; label: string; count: boolean }[] = [
  { id: 'basics', label: 'Basics', count: true },
  { id: 'year', label: 'Year', count: true },
  { id: 'rules', label: 'Leap rules', count: false },
  { id: 'weeks', label: 'Weeks & cycles', count: true },
  { id: 'eras', label: 'Years & eras', count: false },
  { id: 'moons', label: 'Moons', count: true },
  { id: 'seasons', label: 'Seasons & festivals', count: false },
  { id: 'time', label: 'Time of day', count: true },
  { id: 'reforms', label: 'Reforms', count: false },
  { id: 'matching', label: 'Matching', count: true },
];

interface Props {
  project: Project;
  initial?: string;
  onApply: (calendars: CalendarDef[], matches: CalendarMatch[], viewCalendar: string) => void;
  onClose: () => void;
  /** tells the app how to ask before it closes, or the project does */
  onLeaving: (ask: Leaving) => () => void;
}

/** by what is in them: a click can write a value that is there already, and a change can be taken back */
const differs = (a: unknown, b: unknown) => a !== b && JSON.stringify(a) !== JSON.stringify(b);

export function CalendarEditor({ project, initial, onApply, onClose, onLeaving }: Props) {
  const [cals, setCals] = useState<CalendarDef[]>(project.calendars);
  const [matches, setMatches] = useState<CalendarMatch[]>(project.matches);
  const [sel, setSel] = useState<string>(initial ?? project.view.calendar ?? project.calendars[0].id);
  const [tab, setTab] = useState<'edit' | 'relations'>('edit');
  const [section, setSection] = useState<SectionId>('basics');
  const [scope, setScope] = useState(-1);
  // null: none was picked here, so it is the one that is shown, also after Ctrl+Shift+C
  const [picked, setPicked] = useState<string | null>(null);
  const viewCal = picked ?? project.view.calendar;
  const setViewCal = (id: string) => setPicked(id === project.view.calendar ? null : id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = differs(cals, project.calendars) || differs(matches, project.matches) || viewCal !== project.view.calendar;

  // with the eras by which the dates are read, or a changed era moves the calendars that are matched by an entry
  const sys = useMemo(() => new CalSystem(keepErasAtFirst(project.calendars, cals), matches, project.entries), [cals, matches, project]);
  const def = cals.find((c) => c.id === sel);
  const eng = def ? compile(def) : null;

  // a day near the middle of the story, for previews
  const refDay = useMemo(() => {
    const old = new CalSystem(project.calendars, project.matches, project.entries);
    const days = Object.values(project.entries)
      .map((e) => old.entryDate(e)?.day)
      .filter((d): d is number => d !== undefined)
      .sort((a, b) => a - b);
    return days.length ? days[Math.floor(days.length / 2)] : 0;
  }, [project]);
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => setYear(null), [sel]);
  const previewYear = year ?? (eng && eng.ok && !eng.isCount ? eng.yearOf(sys.local(sel, refDay)) : 0);

  const reports = useMemo(() => new Map(cals.map((c) => [c.id, checkCalendar(c, previewYear)])), [cals, previewYear]);
  const errorCount = [...reports.values()].reduce((n, r) => n + r.errors.length, 0);
  const impact = useMemo(() => applyCalendars(project, cals, matches).report, [project, cals, matches]);
  const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  const changes = [
    impact.converted.length ? `${impact.converted.length} date(s) will be rewritten in ${cals[0].name}` : '',
    impact.lostDates.length ? `${impact.lostDates.length} dated entr${impact.lostDates.length === 1 ? 'y' : 'ies'} will no longer fit` : '',
    impact.backwards ? `${impact.backwards} connection(s) will run backwards in time` : '',
    impact.other ? count(impact.other, 'other mistake will come up', 'other mistakes will come up') : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const faults = errorCount
    ? `${count(errorCount, 'fault', 'faults')}.${impact.noPlace.length > 0 ? ` ${count(impact.noPlace.length, 'entry has', 'entries have')} no place until ${errorCount === 1 ? 'it is' : 'they are'} repaired.` : ''}`
    : '';

  const kept = useKept();
  const [asking, setAsking] = useState<{ list: KeptText[]; say: string; then: () => void } | null>(null);
  /** `then`, after a question when a field in this part of the editor holds something that can't be saved. `say`: the button that goes on. `but`: no reason to ask */
  const leave = (part: string, say: string, then: () => void, but?: string) => {
    const list = Object.entries(kept.texts).flatMap(([id, text]) => (id.startsWith(part) && id !== but ? [text] : []));
    const go = () => (kept.forget((id) => id.startsWith(part)), then());
    if (list.length) setAsking({ list, say, then: go });
    else go();
  };
  /** to another calendar or tab: the steps of a new calendar are gone then */
  const goTo = (then: () => void) => (sel === 'new' ? leave('new ', 'Leave without them', then) : then());
  const close = () => leave('', 'Close without them', onClose);
  const done = () => leave('', dirty ? 'Save without them' : 'Close without them', () => (dirty ? onApply(cals, matches, viewCal) : onClose()));

  // The app or the project is to close. What is only in this editor is asked about, in one question with the texts that can't be saved.
  const [quitting, setQuitting] = useState(false);
  const latest = useRef({ dirty, texts: 0, apply: () => {} });
  latest.current = { dirty, texts: Object.keys(kept.texts).length, apply: () => onApply(cals, matches, viewCal) };
  const pending = useRef<{ promise: ReturnType<Leaving>; end: (go: (() => void) | null) => void } | null>(null);
  const answer = (go: (() => void) | null) => {
    pending.current?.end(go);
    pending.current = null;
    setQuitting(false);
  };
  const ask: Leaving = () => {
    if (pending.current) return pending.current.promise;
    let end!: (go: (() => void) | null) => void;
    const promise = new Promise<(() => void) | null>((resolve) => (end = resolve));
    pending.current = { promise, end };
    (document.activeElement as HTMLElement | null)?.blur(); // takes over what was typed
    window.setTimeout(() => {
      if (!latest.current.dirty && !latest.current.texts) return answer(() => {});
      setAsking(null); // this question takes its place
      setQuitting(true);
    });
    return promise;
  };
  const asker = useRef(ask);
  asker.current = ask;
  useEffect(() => onLeaving(() => asker.current()), [onLeaving]);
  useEffect(() => () => pending.current?.end(null), []); // the editor goes away with the question unanswered
  /** the writer goes on without the changes. They stay here: when closing is cancelled after all, they are not lost. */
  const drop = () => answer(() => {});
  const stay = () => {
    Object.values(kept.texts)[0]?.go();
    answer(null);
  };

  const escape = useRef(() => {});
  escape.current = () => (quitting ? stay() : asking ? setAsking(null) : !dirty && close());
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      (document.activeElement as HTMLElement | null)?.blur(); // takes over what was typed
      window.setTimeout(() => escape.current());
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const edit = (fn: (d: CalendarDef) => void) =>
    setCals((list) =>
      list.map((c) => {
        if (c.id !== sel) return c;
        const copy = structuredClone(c);
        fn(copy);
        return copy;
      }),
    );

  const create = (d: CalendarDef) => {
    setCals((l) => [...l, d]);
    setSel(d.id);
    setSection('basics');
    setScope(-1);
  };
  /** what deleting a calendar does to the dates in it */
  const datesIn = (id: string) => {
    const groups = Object.values(project.entries).map((e) => dateGroups(e.tags, project.calendars[0].id).map((g) => g.calendar));
    const second = groups.filter((g) => g.includes(id) && g.length > 1).length;
    const only = groups.filter((g) => g.includes(id)).length - second;
    return [
      only ? `${count(only, 'entry is', 'entries are')} dated only in it: ${only === 1 ? 'that date is' : 'those dates are'} rewritten in the main calendar where possible.` : '',
      second ? `${count(second, 'entry has', 'entries have')} a date in it beside another one: the date in ${def?.name} goes.` : '',
    ].join(' ');
  };
  const remove = (id: string) => {
    const left = cals.filter((c) => c.id !== id);
    setCals(left);
    setMatches(matches.filter((m) => m.a !== id && m.b !== id));
    kept.forget((x) => x.startsWith(`${id} `));
    if (viewCal === id) setViewCal(left[0].id);
    setSel(left[0].id);
    setConfirmDelete(false);
  };
  const makeMain = (id: string) => setCals([cals.find((c) => c.id === id)!, ...cals.filter((c) => c.id !== id)]);

  const sectionProps: SectionProps | null = def && eng ? { def, eng, edit, scope: scope < def.reforms.length ? scope : -1, setScope: (i) => (setScope(i), setSection('year')) } : null;
  const report = def ? reports.get(def.id) : null;
  const reform = def?.reforms[scope]?.id ?? '';
  const sections = SECTIONS.filter((s) => !eng?.isCount || s.count);

  return (
    <KeptProvider kept={kept}>
    <div className="modal-backdrop cal-backdrop">
      <div className="cal-editor" role="dialog" aria-label="Calendars" data-testid="calendar-editor">
        <header className="cal-head">
          <b>Calendars</b>
          <div className="segmented small-seg">
            <button className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')} data-testid="cal-tab-edit">
              Edit
            </button>
            <button className={tab === 'relations' ? 'on' : ''} onClick={() => goTo(() => setTab('relations'))} disabled={cals.length < 2} data-testid="cal-tab-relations">
              How they relate
            </button>
          </div>
          <span className="spacer" />
          {changes && (
            <span className="warn small" data-testid="cal-impact">
              {changes}
            </span>
          )}
          {faults && (
            <span className="error small" data-testid="cal-faults">
              {faults}
            </span>
          )}
          <button onClick={close} data-testid="cal-cancel">
            {dirty ? 'Cancel' : 'Close'}
          </button>
          <button className="primary" onClick={done} data-testid="cal-done">
            Done
          </button>
        </header>
        {tab === 'relations' ? (
          <div className="cal-body single">
            <Relationships calendars={cals} sys={sys} startA={cals[0].id} startB={sel !== cals[0].id ? sel : undefined} refDay={refDay} />
          </div>
        ) : (
          <div className="cal-body">
            <nav className="cal-list" data-testid="cal-list">
              {cals.map((c, i) => {
                const r = reports.get(c.id);
                const st = sys.status.get(c.id);
                return (
                  <button key={c.id} className={`cal-item ${c.id === sel ? 'on' : ''}`} onClick={() => goTo(() => (setSel(c.id), setScope(-1), setConfirmDelete(false)))} data-testid="cal-item">
                    <span className="cal-item-name">{c.name || 'Untitled'}</span>
                    <span className="cal-item-meta">
                      {i === 0 ? 'main' : st === 'matched' ? 'matched' : <span className="warn">not matched</span>}
                      {viewCal === c.id ? ' · viewing' : ''}
                      {r?.errors.length ? <span className="error"> · {count(r.errors.length, 'fault', 'faults')}</span> : null}
                    </span>
                  </button>
                );
              })}
              <button className={`cal-item add ${sel === 'new' ? 'on' : ''}`} onClick={() => setSel('new')} data-testid="cal-new">
                + New calendar
              </button>
            </nav>
            {sel === 'new' || !def || !sectionProps ? (
              <div className="cal-main wide">
                <NewCalendar calendars={cals} onCreate={create} leave={(say, then, creating) => leave('new ', say, then, creating ? STEPS : undefined)} />
              </div>
            ) : (
              <>
                <nav className="cal-sections">
                  {sections.map((s) => (
                    <button key={s.id} className={section === s.id ? 'on' : ''} onClick={() => setSection(s.id)} data-testid={`cal-section-${s.id}`}>
                      {s.label}
                      {s.id === 'matching' && sys.status.get(def.id) === 'unmatched' && <span className="dot-warn" />}
                    </button>
                  ))}
                  <div className="cal-actions">
                    <label className="check tiny">
                      <input type="radio" checked={viewCal === def.id} onChange={() => setViewCal(def.id)} data-testid="cal-view-this" />
                      <span>Show dates in this calendar</span>
                    </label>
                    {cals[0].id !== def.id && (
                      <button className="small-btn" onClick={() => makeMain(def.id)} title="Make this the main calendar; dates already written stay the same" data-testid="cal-make-main">
                        Make main
                      </button>
                    )}
                    <button className="small-btn" onClick={() => create(duplicateDef(def))} data-testid="cal-duplicate">
                      Duplicate
                    </button>
                    {cals.length > 1 &&
                      (confirmDelete ? (
                        <div className="confirm">
                          <span className="small">
                            Delete {def.name}?{' '}
                            {datesIn(def.id)}
                          </span>
                          <button className="small-btn danger" onClick={() => remove(def.id)} data-testid="cal-delete-confirm">
                            Delete
                          </button>
                          <button className="small-btn" onClick={() => setConfirmDelete(false)}>
                            Keep
                          </button>
                        </div>
                      ) : (
                        <button className="small-btn danger" onClick={() => setConfirmDelete(true)} data-testid="cal-delete">
                          Delete…
                        </button>
                      ))}
                  </div>
                </nav>
                <div className="cal-main" data-testid="cal-main">
                  <KeptIn path={`${def.id} ${section} ${reform} `} go={() => (setTab('edit'), setSel(def.id), setSection(section), setScope(scope))}>
                  {section === 'basics' && <BasicsSection {...sectionProps} />}
                  {section === 'year' && <YearSection {...sectionProps} />}
                  {section === 'rules' && <RulesSection {...sectionProps} />}
                  {section === 'weeks' && <WeeksSection {...sectionProps} />}
                  {section === 'eras' && <ErasSection {...sectionProps} />}
                  {section === 'moons' && <MoonsSection {...sectionProps} />}
                  {section === 'seasons' && <SeasonsSection {...sectionProps} />}
                  {section === 'time' && <TimeSection {...sectionProps} />}
                  {section === 'reforms' && <ReformsSection {...sectionProps} />}
                  {section === 'matching' && <MatchingSection def={def} calendars={cals} matches={matches} setMatches={setMatches} entries={project.entries} sys={sys} />}
                  </KeptIn>
                </div>
                <aside className="cal-preview" data-testid="cal-preview">
                  {!eng!.isCount && (
                    <div className="cf-sentence">
                      <button className="ghost" onClick={() => setYear(previewYear - 1)} type="button">
                        ◀
                      </button>
                      <YearInput id={null} eng={eng!} value={previewYear} onChange={(v) => v !== undefined && setYear(v)} width={80} testId="cal-preview-year" />
                      <button className="ghost" onClick={() => setYear(previewYear + 1)} type="button">
                        ▶
                      </button>
                    </div>
                  )}
                  <YearGrid eng={eng!} year={previewYear} />
                  {report && (
                    <div className="checks" data-testid="cal-checks">
                      {report.errors.map((e, i) => (
                        <p key={`e${i}`} className="error small">
                          ✗ {e}
                        </p>
                      ))}
                      {report.warnings.map((e, i) => (
                        <p key={`w${i}`} className="warn small">
                          ! {e}
                        </p>
                      ))}
                      {!report.errors.length && !report.warnings.length && <p className="ok small">✓ No faults found.</p>}
                      <dl className="facts">
                        {report.facts.map((f, i) => (
                          <div key={i}>
                            <dt>{f.label}</dt>
                            <dd>{f.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </aside>
              </>
            )}
          </div>
        )}
      </div>
      {asking && (
        <AskKept
          list={asking.list}
          say={asking.say}
          onLeave={() => {
            setAsking(null);
            asking.then();
          }}
          onBack={() => setAsking(null)}
        />
      )}
      {quitting &&
        createPortal(
          <Over onBack={stay}>
            {dirty ? (
              <AskDraft changes={changes} faults={faults} texts={Object.values(kept.texts)} onSave={() => answer(latest.current.apply)} onDrop={drop} onBack={stay} />
            ) : (
              <AskKept list={Object.values(kept.texts)} say="Close without them" onLeave={drop} onBack={() => answer(null)} />
            )}
          </Over>,
          document.body,
        )}
    </div>
    </KeptProvider>
  );
}

/** While this is shown, nothing behind it can be used. */
function Over({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, { onEscape: onBack });
  return (
    <div ref={ref} tabIndex={-1}>
      {children}
    </div>
  );
}

/** Asks before the app or the project closes while the editor holds changes. */
function AskDraft({ changes, faults, texts, onSave, onDrop, onBack }: { changes: string; faults: string; texts: KeptText[]; onSave: () => void; onDrop: () => void; onBack: () => void }) {
  return (
    <div
      className="modal-backdrop"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onBack();
      }}
    >
      <div className="modal" role="alertdialog" aria-label="Not saved" data-testid="draft-question">
        <div className="modal-title">The changes to the calendars are not saved yet</div>
        <p className="small muted">Until “Done”, they are only in the calendar editor.</p>
        {changes && <p className="warn small">{changes}</p>}
        {faults && <p className="error small">{faults}</p>}
        {texts.length > 0 && (
          <>
            <p className="small">This can’t be saved, and is gone either way:</p>
            <ul className="kept-list">
              {texts.slice(0, 6).map((x, i) => (
                <li key={i}>
                  {x.why} {x.counts}
                </li>
              ))}
              {texts.length > 6 && <li>And {texts.length - 6} more.</li>}
            </ul>
          </>
        )}
        <div className="modal-actions">
          <button onClick={onDrop} data-testid="draft-drop">
            Close without them
          </button>
          <button onClick={onSave} data-testid="draft-save">
            Save them and close
          </button>
          <button className="primary" autoFocus onClick={onBack} data-testid="draft-back">
            Back to the editor
          </button>
        </div>
      </div>
    </div>
  );
}
