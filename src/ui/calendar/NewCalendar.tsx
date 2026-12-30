// Starting a new calendar: from a template, as a copy, or step by step.

import { useContext, useEffect, useState } from 'react';
import { blankDef, duplicateDef, era, festivalDays, month, moon, rule, TEMPLATES, week } from '../../core/cal/templates';
import type { CalendarDef, Structure, YearItem } from '../../core/cal/types';
import { Field, ListInput, NumInput, readNumber, Seg, TextInput, Toggle } from './fields';
import { KeptContext, KeptIn, STEPS } from './kept';

/** `then` after a question, when something is in the fields that can't be used. `creating`: the steps end, so that they are not finished is no reason to ask. */
type Leave = (say: string, then: () => void, creating?: boolean) => void;

export function NewCalendar({ calendars, onCreate, onCancel, leave }: { calendars: CalendarDef[]; onCreate: (d: CalendarDef) => void; onCancel?: () => void; leave: Leave }) {
  const [wizard, setWizard] = useState(false);
  const [copyOf, setCopyOf] = useState(calendars[0]?.id ?? '');
  if (wizard) return <Wizard onCreate={onCreate} onCancel={() => setWizard(false)} leave={leave} />;
  return (
    <div className="cf-new" data-testid="cf-new">
      <h3>New calendar</h3>
      <p className="muted small">Pick a starting point; everything can be changed afterwards.</p>
      <div className="tpl-grid">
        <button className="tpl wizard" onClick={() => setWizard(true)} data-testid="tpl-wizard" type="button">
          <b>Step by step</b>
          <span>Answer a few questions and build it from scratch.</span>
        </button>
        {TEMPLATES.map((t) => (
          <button key={t.id} className="tpl" onClick={() => onCreate(t.build())} data-testid={`tpl-${t.id}`} type="button">
            <b>{t.label}</b>
            <span>{t.description}</span>
          </button>
        ))}
        {calendars.length > 0 && (
          <div className="tpl">
            <b>Copy of an existing calendar</b>
            <select value={copyOf} onChange={(e) => setCopyOf(e.target.value)}>
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button onClick={() => onCreate(duplicateDef(calendars.find((c) => c.id === copyOf)!))} type="button">
              Copy
            </button>
          </div>
        )}
      </div>
      {onCancel && (
        <button className="ghost" onClick={onCancel} type="button">
          Cancel
        </button>
      )}
    </div>
  );
}

type Shape = 'fixed' | 'moon' | 'lunisolar' | 'count';
type Leap = 'none' | 'every' | 'gregorian';

/** Why a line of the units can't be used. The first one is the day itself. */
function wrongUnit(line: string, i: number): string | null {
  const [, ...size] = line.split(':');
  if (!i) return size.length && Number(size.join(':')) !== 1 ? `“${line}”: the first unit is always one day.` : null;
  if (!size.length) return `“${line}” needs a number after it, as in “score: 20”.`;
  const n = readNumber(size.join(':'), { min: 1 });
  return typeof n === 'string' ? n : null;
}

const stepsOf = (shape: Shape) => (shape === 'count' ? ['Basics', 'Units', 'Week', 'Moons'] : ['Basics', 'Months', shape === 'fixed' ? 'Leap years' : 'Leap months', 'Week', 'Years', 'Moons']);

function Wizard({ onCreate, onCancel, leave }: { onCreate: (d: CalendarDef) => void; onCancel: () => void; leave: Leave }) {
  const kept = useContext(KeptContext);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('My calendar');
  const [shape, setShape] = useState<Shape>('fixed');
  const [months, setMonths] = useState(12);
  const [days, setDays] = useState(30);
  const [names, setNames] = useState<string[]>([]);
  const [extra, setExtra] = useState(0);
  const [extraInWeek, setExtraInWeek] = useState(false);
  const [leap, setLeap] = useState<Leap>('every');
  const [leapEvery, setLeapEvery] = useState(4);
  const [leapMonth, setLeapMonth] = useState(0);
  const [cycleLen, setCycleLen] = useState(19);
  const [cyclePos, setCyclePos] = useState<number[]>([3, 6, 8, 11, 14, 17, 19]);
  const [weekLen, setWeekLen] = useState(7);
  const [weekNames, setWeekNames] = useState<string[]>([]);
  const [weekReset, setWeekReset] = useState<'never' | 'year' | 'month'>('never');
  const [eraName, setEraName] = useState('');
  const [eraAbbr, setEraAbbr] = useState('');
  const [yearZero, setYearZero] = useState(true);
  const [before, setBefore] = useState('');
  const [moonCount, setMoonCount] = useState(1);
  const [moonCycle, setMoonCycle] = useState(29.5306);
  const [units, setUnits] = useState<string[]>(['day', 'score: 20', 'term: 18', 'age: 20']);

  const steps = stepsOf(shape);
  const label = steps[step];

  // What was typed here is nowhere else: as soon as something differs from the start, leaving asks.
  const all = JSON.stringify([name, shape, months, days, names, extra, extraInWeek, leap, leapEvery, leapMonth, cycleLen, cyclePos, weekLen, weekNames, weekReset, eraName, eraAbbr, yearZero, before, moonCount, moonCycle, units]);
  const [start] = useState(all);
  const changed = all !== start;
  const keep = kept?.keep;
  const forget = kept?.forget;
  useEffect(() => {
    keep?.(STEPS, changed ? { text: name, why: `The new calendar “${name.trim() || 'Untitled'}” is not finished.`, counts: '', go: () => {}, whole: true } : null);
  }, [keep, changed, name]);
  useEffect(() => () => forget?.((id) => id === STEPS), [forget]);

  const build = (): CalendarDef => {
    if (shape === 'count') {
      const parsed = units.map((u, i) => {
        const [n, s] = u.split(':');
        return { name: n.trim() || `unit ${i + 1}`, size: i === 0 ? 1 : Number(s.replace(',', '.')) };
      });
      const c = blankDef(name, 'count', { mode: 'count', items: [], rules: [], units: parsed });
      c.week = week(weekNames, { length: weekNames.length || weekLen });
      c.moons = Array.from({ length: moonCount }, (_, i) => moon(i ? `Moon ${i + 1}` : 'Moon', i ? moonCycle * (1.7 + i) : moonCycle, 0));
      return c;
    }
    const items: YearItem[] = Array.from({ length: months }, (_, i) => month(names[i] ?? `Month ${i + 1}`, days));
    const st: Structure = { mode: shape === 'fixed' ? 'year' : 'moon', items, rules: [] };
    const moons = Array.from({ length: Math.max(shape === 'fixed' ? 0 : 1, moonCount) }, (_, i) => moon(i ? `Moon ${i + 1}` : 'Moon', i ? moonCycle * (1.7 + i) : moonCycle, 0));
    if (shape === 'fixed') {
      if (extra > 0) items.push(festivalDays('Extra Days', extra, extraInWeek ? { inWeek: true } : {}));
      const target = items[Math.min(leapMonth, items.length - 1)]?.id;
      if (leap === 'every' && target) st.rules.push(rule('Leap day', { every: leapEvery, effects: [{ item: target, days: 1 }] }));
      if (leap === 'gregorian' && target)
        st.rules.push(rule('Leap day', { every: 4, except: [{ every: 100, offset: 0 }, { every: 400, offset: 0 }], effects: [{ item: target, days: 1 }] }));
    } else {
      st.moon = moons[0].id;
      if (shape === 'lunisolar') {
        const r = rule('Leap month', { kind: 'cycle', every: cycleLen, positions: cyclePos });
        st.rules.push(r);
        items.push(month('Leap Month', 30, { when: { rule: r.id } }));
      }
    }
    const kind = shape === 'fixed' ? 'solar' : shape === 'moon' ? 'lunar' : 'lunisolar';
    const c = blankDef(name, kind, st);
    c.week = week(weekNames, { length: weekNames.length || weekLen, reset: weekReset });
    c.moons = moons;
    c.yearZero = yearZero;
    c.beforeLabel = yearZero ? '' : before;
    if (eraName.trim()) c.eras = [era(eraName.trim(), eraAbbr.trim(), 1)];
    return c;
  };

  return (
    <div className="cf-new wizard" data-testid="cf-wizard">
      <h3>
        New calendar, step {step + 1} of {steps.length}: {label}
      </h3>
      <KeptIn path={`new ${label} `} go={() => setStep(steps.indexOf(label))}>
      {label === 'Basics' && (
        <div className="cf-col">
          <Field label="Name">
            <TextInput value={name} onChange={setName} testId="wz-name" />
          </Field>
          <Field label="How is a year built?" wide>
            <Seg
              value={shape}
              options={[
                ['fixed', 'Months with set lengths'],
                ['moon', 'Months follow a moon'],
                ['lunisolar', 'Moon months + leap months'],
                ['count', 'No years: a running count'],
              ]}
              onChange={(v) => {
                setShape(v);
                setStep(0);
                kept?.forget((id) => id !== STEPS && id.startsWith('new ') && !stepsOf(v).some((s) => id.startsWith(`new ${s} `))); // of steps that are not there now
              }}
              testId="wz-shape"
            />
          </Field>
        </div>
      )}
      {label === 'Months' && (
        <div className="cf-col">
          <div className="cf-row">
            <Field label="Months in a year">
              <NumInput id="months" value={months} min={1} max={60} onChange={(v) => setMonths(v ?? 12)} testId="wz-months" />
            </Field>
            {shape === 'fixed' && (
              <Field label="Days in each month" hint="You can make them differ afterwards.">
                <NumInput id="days" value={days} min={1} onChange={(v) => setDays(v ?? 30)} testId="wz-days" />
              </Field>
            )}
          </div>
          <Field label="Month names (optional, one per line)" wide>
            <ListInput id="names" value={names} onChange={setNames} rows={5} />
          </Field>
          {shape === 'fixed' && (
            <div className="cf-row">
              <Field label="Days outside the months, at the end of the year">
                <NumInput id="extra" value={extra} min={0} onChange={(v) => setExtra(v ?? 0)} testId="wz-extra" />
              </Field>
              {extra > 0 && <Toggle checked={extraInWeek} onChange={setExtraInWeek} label="They take part in the week" />}
            </div>
          )}
          {shape === 'fixed' && <p className="muted small">That makes {months * days + extra} days a year before leap days.</p>}
        </div>
      )}
      {label === 'Leap years' && (
        <div className="cf-col">
          <Seg value={leap} options={[['none', 'No leap years'], ['every', 'Every N years'], ['gregorian', 'Every 4, except 100, but 400']]} onChange={setLeap} testId="wz-leap" />
          {leap !== 'none' && (
            <div className="cf-sentence">
              {leap === 'every' && (
                <>
                  Every <NumInput id="every" value={leapEvery} min={1} width={56} onChange={(v) => setLeapEvery(v ?? 4)} /> years,
                </>
              )}
              add a day to
              <select value={leapMonth} onChange={(e) => setLeapMonth(Number(e.target.value))}>
                {Array.from({ length: months }, (_, i) => (
                  <option key={i} value={i}>
                    {names[i] ?? `Month ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
      {label === 'Leap months' && (
        <div className="cf-col">
          {shape === 'moon' ? (
            <p className="muted small">A purely lunar year has no leap months: it drifts through the seasons. Choose “Moon months + leap months” on the first step to keep it in step with the sun.</p>
          ) : (
            <>
              <div className="cf-sentence">
                A cycle of <NumInput id="cycle" value={cycleLen} min={1} width={56} onChange={(v) => setCycleLen(v ?? 19)} /> years, with a leap month in years
              </div>
              <ListInput id="positions" numbers value={cyclePos} onChange={setCyclePos} />
              <p className="muted small">The defaults add 7 leap months every 19 years.</p>
            </>
          )}
        </div>
      )}
      {label === 'Week' && (
        <div className="cf-col">
          <Field label="Days in a week (0 for no week)">
            <NumInput id="week" value={weekNames.length || weekLen} min={0} onChange={(v) => setWeekLen(v ?? 7)} testId="wz-week" />
          </Field>
          <Field label="Weekday names (optional, one per line)" wide>
            <ListInput id="weekdays" value={weekNames} onChange={setWeekNames} rows={4} />
          </Field>
          {shape !== 'count' && (
            <Field label="The week restarts">
              <Seg value={weekReset} options={[['never', 'Never'], ['year', 'Each year'], ['month', 'Each month']]} onChange={setWeekReset} />
            </Field>
          )}
        </div>
      )}
      {label === 'Years' && (
        <div className="cf-col">
          <div className="cf-row">
            <Field label="First era (optional)">
              <TextInput value={eraName} onChange={setEraName} placeholder="Age of …" />
            </Field>
            <Field label="Abbreviation">
              <TextInput value={eraAbbr} onChange={setEraAbbr} width={70} />
            </Field>
          </div>
          <Toggle checked={yearZero} onChange={setYearZero} label="There is a year 0" />
          {!yearZero && (
            <Field label="Years before 1 are called">
              <TextInput value={before} onChange={setBefore} placeholder="BC" width={90} />
            </Field>
          )}
        </div>
      )}
      {label === 'Units' && (
        <Field label="Units, smallest first, as “name: how many of the one before”" wide>
          <ListInput id="units" value={units} onChange={setUnits} check={wrongUnit} testId="wz-units" rows={5} />
        </Field>
      )}
      {label === 'Moons' && (
        <div className="cf-row">
          <Field label="How many moons">
            <NumInput id="moons" value={moonCount} min={shape === 'fixed' || shape === 'count' ? 0 : 1} max={9} onChange={(v) => setMoonCount(v ?? 1)} />
          </Field>
          <Field label="The first moon’s cycle (days)">
            <NumInput id="moon cycle" value={moonCycle} int={false} min={1} width={100} onChange={(v) => setMoonCycle(v ?? 29.5)} />
          </Field>
        </div>
      )}
      </KeptIn>
      <div className="cf-row tight wizard-nav">
        <button className="ghost" onClick={() => (step === 0 ? leave('Leave without them', onCancel) : setStep(step - 1))} type="button">
          {step === 0 ? 'Back to templates' : 'Back'}
        </button>
        <span className="spacer" />
        {step < steps.length - 1 ? (
          <button className="primary" onClick={() => setStep(step + 1)} type="button" data-testid="wz-next">
            Next
          </button>
        ) : (
          <button className="primary" onClick={() => leave('Create without them', () => onCreate(build()), true)} type="button" data-testid="wz-create">
            Create calendar
          </button>
        )}
      </div>
    </div>
  );
}
