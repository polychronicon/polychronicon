// The calendar editor: every calendar of the project, edited as a draft and applied
// together with Done (so a half-finished calendar never moves anything on the timeline).

import { useEffect, useMemo, useState } from 'react';
import { checkCalendar } from '../../core/cal/checks';
import { compile } from '../../core/cal/engine';
import { applyCalendars, keepErasAtFirst } from '../../core/cal/projectOps';
import { CalSystem, dateGroups } from '../../core/cal/system';
import { duplicateDef } from '../../core/cal/templates';
import type { CalendarDef, CalendarMatch } from '../../core/cal/types';
import type { Project } from '../../core/model';
import { YearInput } from './fields';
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
}

export function CalendarEditor({ project, initial, onApply, onClose }: Props) {
  const [cals, setCals] = useState<CalendarDef[]>(project.calendars);
  const [matches, setMatches] = useState<CalendarMatch[]>(project.matches);
  const [sel, setSel] = useState<string>(initial ?? project.view.calendar ?? project.calendars[0].id);
  const [tab, setTab] = useState<'edit' | 'relations'>('edit');
  const [section, setSection] = useState<SectionId>('basics');
  const [scope, setScope] = useState(-1);
  const [viewCal, setViewCal] = useState(project.view.calendar);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = cals !== project.calendars || matches !== project.matches || viewCal !== project.view.calendar;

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
  const impact = useMemo(() => (dirty ? applyCalendars(project, cals, matches).report : null), [dirty, project, cals, matches]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dirty) onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [dirty, onClose]);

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
  const datedIn = (id: string) =>
    Object.values(project.entries).filter((e) => dateGroups(e.tags, project.calendars[0].id).some((g) => g.calendar === id)).length;
  const remove = (id: string) => {
    const left = cals.filter((c) => c.id !== id);
    setCals(left);
    setMatches(matches.filter((m) => m.a !== id && m.b !== id));
    if (viewCal === id) setViewCal(left[0].id);
    setSel(left[0].id);
    setConfirmDelete(false);
  };
  const makeMain = (id: string) => setCals([cals.find((c) => c.id === id)!, ...cals.filter((c) => c.id !== id)]);

  const sectionProps: SectionProps | null = def && eng ? { def, eng, edit, scope: scope < def.reforms.length ? scope : -1, setScope: (i) => (setScope(i), setSection('year')) } : null;
  const report = def ? reports.get(def.id) : null;
  const sections = SECTIONS.filter((s) => !eng?.isCount || s.count);

  return (
    <div className="modal-backdrop cal-backdrop">
      <div className="cal-editor" role="dialog" aria-label="Calendars" data-testid="calendar-editor">
        <header className="cal-head">
          <b>Calendars</b>
          <div className="segmented small-seg">
            <button className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')} data-testid="cal-tab-edit">
              Edit
            </button>
            <button className={tab === 'relations' ? 'on' : ''} onClick={() => setTab('relations')} disabled={cals.length < 2} data-testid="cal-tab-relations">
              How they relate
            </button>
          </div>
          <span className="spacer" />
          {impact && (impact.lostDates.length > 0 || impact.backwards > 0 || impact.converted.length > 0) && (
            <span className="warn small" data-testid="cal-impact">
              {[
                impact.converted.length ? `${impact.converted.length} date(s) will be rewritten in ${cals[0].name}` : '',
                impact.lostDates.length ? `${impact.lostDates.length} dated entr${impact.lostDates.length === 1 ? 'y' : 'ies'} will no longer fit` : '',
                impact.backwards ? `${impact.backwards} connection(s) will run backwards in time` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
          {errorCount > 0 && <span className="error small">{errorCount} problem{errorCount === 1 ? '' : 's'} to fix</span>}
          <button onClick={onClose} data-testid="cal-cancel">
            {dirty ? 'Cancel' : 'Close'}
          </button>
          <button className="primary" disabled={!dirty || errorCount > 0} onClick={() => onApply(cals, matches, viewCal)} data-testid="cal-done">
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
                  <button key={c.id} className={`cal-item ${c.id === sel ? 'on' : ''}`} onClick={() => (setSel(c.id), setScope(-1), setConfirmDelete(false))} data-testid="cal-item">
                    <span className="cal-item-name">{c.name || 'Untitled'}</span>
                    <span className="cal-item-meta">
                      {i === 0 ? 'main' : st === 'matched' ? 'matched' : <span className="warn">not matched</span>}
                      {viewCal === c.id ? ' · viewing' : ''}
                      {r?.errors.length ? <span className="error"> · {r.errors.length} problem{r.errors.length === 1 ? '' : 's'}</span> : null}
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
                <NewCalendar calendars={cals} onCreate={create} />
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
                            {datedIn(def.id) ? `${datedIn(def.id)} entr${datedIn(def.id) === 1 ? 'y is' : 'ies are'} dated in it; dates only written in it are rewritten in the main calendar.` : ''}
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
                </div>
                <aside className="cal-preview" data-testid="cal-preview">
                  {!eng!.isCount && (
                    <div className="cf-sentence">
                      <button className="ghost" onClick={() => setYear(previewYear - 1)} type="button">
                        ◀
                      </button>
                      <YearInput eng={eng!} value={previewYear} onChange={(v) => v !== undefined && setYear(v)} width={80} testId="cal-preview-year" />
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
                      {!report.errors.length && !report.warnings.length && <p className="ok small">✓ No problems found.</p>}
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
    </div>
  );
}
