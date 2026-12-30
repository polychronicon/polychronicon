// The sections of the calendar editor. Each edits a draft calendar definition through
// `edit`, which hands the section a fresh copy to change.

import { useMemo, useState } from 'react';
import { type CalendarEngine, compile } from '../../core/cal/engine';
import { eraColor, freeEraColor } from '../../core/cal/eraSpans';
import { festivalDays, month, rule } from '../../core/cal/templates';
import type { CalendarDef, Cycle, Era, Festival, LeapRule, Season, Structure, YearItem } from '../../core/cal/types';
import { makeId } from '../../core/id';
import { DatePartsInput, Field, ListInput, move, NumInput, RowTools, Seg, TextInput, Toggle, YearInput, YearsInput } from './fields';
import { useRows } from './kept';

export interface SectionProps {
  def: CalendarDef;
  eng: CalendarEngine;
  edit: (fn: (d: CalendarDef) => void) => void;
  /** which rules the Year and Leap rule sections edit: -1 = the original ones, i = reform i */
  scope: number;
  setScope: (i: number) => void;
}

function structureOf(d: CalendarDef, scope: number): Structure {
  return scope >= 0 && d.reforms[scope] ? d.reforms[scope].structure : d.structure;
}

/** an engine that reads dates with the rules of one reform (for its "first new day") */
function engineFor(def: CalendarDef, s: Structure): CalendarEngine {
  return compile({ ...def, structure: s, reforms: [], inUse: {}, eras: [] });
}

function ScopePicker({ def, scope, setScope }: SectionProps) {
  if (!def.reforms.length) return null;
  return (
    <div className="cf-scope">
      <span className="muted small">Rules in force:</span>
      <select value={scope} onChange={(e) => setScope(Number(e.target.value))} data-testid="cf-scope">
        <option value={-1}>Original rules</option>
        {def.reforms.map((f, i) => (
          <option key={f.id} value={i}>
            From {f.name}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---- Basics -----------------------------------------------------------------

const TOKENS: [string, string][] = [
  ['{d}', 'day'],
  ['{D}', '5th'],
  ['{M}', 'month'],
  ['{Ms}', 'short month'],
  ['{m}', 'month number'],
  ['{Y}', 'year, with the era if dates show it'],
  ['{y}', 'year of the era'],
  ['{E}', 'era name'],
  ['{e}', 'era abbreviation'],
  ['{w}', 'weekday'],
  ['{wd}', '3rd day of the week'],
  ['{wk}', 'second (week of month)'],
  ['{W}', 'what a week is called'],
  ['{G}', 'month group'],
  ['{S}', 'season'],
  ['{yn}', 'year name'],
  ['{c:Name}', 'a cycle'],
  ['{d?}', 'day, only for multi-day festivals'],
];

export function BasicsSection(p: SectionProps) {
  const { def, eng, edit } = p;
  const sampleDay = eng.ok ? (eng.isCount ? 1234567 : eng.yearStart(1) + 100) : 0;
  return (
    <div className="cf-section">
      <div className="cf-row">
        <Field label="Name">
          <TextInput value={def.name} onChange={(v) => edit((d) => (d.name = v))} testId="cf-name" />
        </Field>
        <Field label="Kind" hint="A label for you; the rules below decide how it works.">
          <select value={def.kind} onChange={(e) => edit((d) => (d.kind = e.target.value as CalendarDef['kind']))}>
            <option value="solar">Solar</option>
            <option value="lunar">Lunar</option>
            <option value="lunisolar">Lunisolar</option>
            <option value="count">Running count</option>
            <option value="custom">Custom</option>
          </select>
        </Field>
      </div>
      <Field label="Notes" wide>
        <textarea rows={2} value={def.notes ?? ''} onChange={(e) => edit((d) => (d.notes = e.target.value || undefined))} placeholder="Who uses this calendar, and where…" />
      </Field>
      {!eng.isCount && (
        <>
          <h4>Year numbers</h4>
          <div className="cf-row">
            <Toggle checked={def.yearZero} onChange={(v) => edit((d) => (d.yearZero = v))} label="There is a year 0" testId="cf-yearzero" />
            {!def.yearZero && (
              <Field label="Years before 1 are called" hint="e.g. BC — the year before 1 becomes 1 BC">
                <TextInput value={def.beforeLabel} onChange={(v) => edit((d) => (d.beforeLabel = v))} width={90} />
              </Field>
            )}
          </div>
          <div className="cf-row">
            <Field label="Show years as">
              <Seg value={def.yearStyle} options={[['number', '412'], ['roman', 'CDXII'], ['name', 'Year name']]} onChange={(v) => edit((d) => (d.yearStyle = v))} />
            </Field>
            <Field label="Era goes">
              <Seg value={def.eraPosition} options={[['after', '412 AM'], ['before', 'AM 412']]} onChange={(v) => edit((d) => (d.eraPosition = v))} />
            </Field>
          </div>
        </>
      )}
      <h4>In use</h4>
      <p className="muted small">Outside this range, dates in this calendar show as “—”. Leave empty for always.</p>
      {eng.isCount ? (
        <p className="muted small">Running counts are always in use.</p>
      ) : (
        <div className="cf-col">
          <Field label="First day in use">
            <div className="cf-row tight">
              <DatePartsInput id="from" eng={eng} value={def.inUse.from} onChange={(v) => edit((d) => (d.inUse = { ...d.inUse, from: v }))} />
              {def.inUse.from && (
                <button className="ghost" onClick={() => edit((d) => (d.inUse = { ...d.inUse, from: undefined }))} type="button">
                  clear
                </button>
              )}
            </div>
          </Field>
          <Field label="Last day in use">
            <div className="cf-row tight">
              <DatePartsInput id="until" eng={eng} value={def.inUse.until} onChange={(v) => edit((d) => (d.inUse = { ...d.inUse, until: v }))} />
              {def.inUse.until && (
                <button className="ghost" onClick={() => edit((d) => (d.inUse = { ...d.inUse, until: undefined }))} type="button">
                  clear
                </button>
              )}
            </div>
          </Field>
        </div>
      )}
      <h4>The sun</h4>
      <Field label="Length of the sun’s year (days)" hint="Used to warn about drift and for seasons that follow the sun. Leave empty if it doesn't matter.">
        <NumInput id="sun" value={def.solarYear} int={false} min={0} allowEmpty onChange={(v) => edit((d) => (d.solarYear = v && v > 0 ? v : undefined))} width={110} />
      </Field>
      {!eng.isCount && (
        <>
          <h4>How dates are written</h4>
          <div className="cf-formats">
            {(
              [
                ['date', 'A day'],
                ['month', 'A month'],
                ['year', 'A year'],
                ['intercalary', 'A day outside months'],
              ] as const
            ).map(([k, l]) => (
              <Field key={k} label={l}>
                <TextInput value={def.formats[k]} onChange={(v) => edit((d) => (d.formats[k] = v))} testId={`cf-format-${k}`} />
              </Field>
            ))}
          </div>
          {eng.ok && (
            <p className="muted small">
              Example: <b>{eng.format(sampleDay)}</b>
            </p>
          )}
          <details className="cf-tokens">
            <summary>Placeholders you can use</summary>
            <div>
              {TOKENS.map(([t, l]) => (
                <span key={t}>
                  <code>{t}</code> {l}
                </span>
              ))}
            </div>
          </details>
        </>
      )}
    </div>
  );
}

// ---- Year ---------------------------------------------------------------------

export function YearSection(p: SectionProps) {
  const { def, edit, scope } = p;
  const rows = useRows();
  const s = structureOf(def, scope);
  const editS = (fn: (s: Structure) => void) => edit((d) => fn(structureOf(d, scope)));
  const editItem = (i: number, fn: (it: YearItem) => void) => editS((x) => fn(x.items[i]));
  return (
    <div className="cf-section">
      <ScopePicker {...p} />
      <Field label="How a year is built" wide>
        <Seg
          value={s.mode}
          options={[
            ['year', 'Months with set lengths'],
            ['moon', 'Months follow a moon'],
            ['count', 'A running count, no years'],
          ]}
          onChange={(m) =>
            editS((x) => {
              x.mode = m;
              if (m === 'moon') {
                x.moon = x.moon ?? def.moons[0]?.id;
                x.items = x.items.filter((it) => it.kind === 'month');
              }
              if (m === 'count' && !x.units?.length)
                x.units = [
                  { name: 'day', size: 1 },
                  { name: 'score', size: 20 },
                  { name: 'term', size: 18 },
                ];
            })
          }
          testId="cf-mode"
        />
      </Field>
      {s.mode === 'count' ? (
        <>
          <p className="muted small">Smallest unit first. Each unit is made of a number of the unit before it; the first is always one day.</p>
          <table className="cf-table">
            <thead>
              <tr>
                <th>Unit</th>
                <th>Made of</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(s.units ?? []).map((u, i) => (
                <tr key={i}>
                  <td>
                    <TextInput value={u.name} onChange={(v) => editS((x) => (x.units![i].name = v))} />
                  </td>
                  <td>{i === 0 ? <span className="muted">1 day</span> : <NumInput id={`unit ${i} size`} value={u.size} min={1} onChange={(v) => editS((x) => (x.units![i].size = v ?? 1))} />}</td>
                  <td>
                    <RowTools i={i} n={s.units!.length} onMove={(a, b) => (rows.moved('unit ', a, b), editS((x) => (x.units = move(x.units!, a, b))))} onRemove={() => (rows.removed('unit ', i), editS((x) => x.units!.splice(i, 1)))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button onClick={() => editS((x) => (x.units = [...(x.units ?? []), { name: 'unit', size: 20 }]))} type="button">
            + Unit
          </button>
        </>
      ) : (
        <>
          {s.mode === 'moon' && (
            <div className="cf-row">
              <Field label="Months follow">
                <select value={s.moon ?? ''} onChange={(e) => editS((x) => (x.moon = e.target.value))} data-testid="cf-follow-moon">
                  <option value="">(choose a moon)</option>
                  {def.moons.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`Year ${p.eng.yearLabelOfYear(0, false)} starts at new moon no.`} hint="Counted from the moon’s own starting point (Moons section).">
                <NumInput id="lunation" value={s.lunationOffset ?? 0} onChange={(v) => editS((x) => (x.lunationOffset = v ?? 0))} />
              </Field>
            </div>
          )}
          <p className="muted small">
            In order through the year. {s.mode === 'year' ? 'Days outside months are festival or extra days that belong to no month.' : 'Each month lasts from one new moon to the next.'} A month can exist only in some years (a leap month) by tying it to a leap rule.
          </p>
          <table className="cf-table" data-testid="cf-items">
            <thead>
              <tr>
                <th>Kind</th>
                <th>Name</th>
                <th>Short</th>
                {s.mode === 'year' && <th>Days</th>}
                <th>Group</th>
                <th>Only in years…</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {s.items.map((it, i) => (
                <tr key={it.id} className={it.kind === 'intercalary' ? 'intercalary' : ''}>
                  <td>
                    {s.mode === 'year' ? (
                      <select value={it.kind} onChange={(e) => editItem(i, (x) => (x.kind = e.target.value as YearItem['kind']))}>
                        <option value="month">Month</option>
                        <option value="intercalary">Outside months</option>
                      </select>
                    ) : (
                      'Month'
                    )}
                  </td>
                  <td>
                    <TextInput value={it.name} onChange={(v) => editItem(i, (x) => (x.name = v))} />
                  </td>
                  <td>
                    <TextInput value={it.short ?? ''} onChange={(v) => editItem(i, (x) => (x.short = v || undefined))} width={60} />
                  </td>
                  {s.mode === 'year' && (
                    <td>
                      <NumInput id={`${it.id} days`} value={it.days} min={0} width={56} onChange={(v) => editItem(i, (x) => (x.days = v ?? 0))} />
                    </td>
                  )}
                  <td>
                    <TextInput value={it.group ?? ''} onChange={(v) => editItem(i, (x) => (x.group = v || undefined))} width={90} placeholder="—" />
                  </td>
                  <td>
                    <select
                      value={it.when ? `${it.when.not ? '!' : ''}${it.when.rule}` : ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        editItem(i, (x) => (x.when = v ? { rule: v.replace(/^!/, ''), ...(v.startsWith('!') ? { not: true } : {}) } : undefined));
                      }}
                    >
                      <option value="">every year</option>
                      {s.rules.map((r) => (
                        <option key={r.id} value={r.id}>
                          when “{r.name}” applies
                        </option>
                      ))}
                      {s.rules.map((r) => (
                        <option key={'!' + r.id} value={'!' + r.id}>
                          unless “{r.name}” applies
                        </option>
                      ))}
                    </select>
                    {it.kind === 'intercalary' && (
                      <label className="check tiny" title="Do these days take part in the week, or does the week pause?">
                        <input type="checkbox" checked={!!it.inWeek} onChange={(e) => editItem(i, (x) => (x.inWeek = e.target.checked || undefined))} />
                        <span>in the week</span>
                      </label>
                    )}
                    {it.kind === 'month' && (
                      <details className="own-week">
                        <summary>{it.week?.length ? `own ${it.week.length}-day week` : 'own week…'}</summary>
                        <ListInput id={`${it.id} week`} value={it.week ?? []} onChange={(v) => editItem(i, (x) => (x.week = v.length ? v : undefined))} placeholder="Day names, one per line (restarts each month)" rows={3} />
                      </details>
                    )}
                  </td>
                  <td>
                    <RowTools i={i} n={s.items.length} onMove={(a, b) => editS((x) => (x.items = move(x.items, a, b)))} onRemove={() => editS((x) => x.items.splice(i, 1))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="cf-row tight">
            <button onClick={() => editS((x) => x.items.push(month(`Month ${x.items.filter((i) => i.kind === 'month').length + 1}`, 30)))} type="button" data-testid="cf-add-month">
              + Month
            </button>
            {s.mode === 'year' && (
              <button onClick={() => editS((x) => x.items.push(festivalDays('Festival', 1)))} type="button" data-testid="cf-add-festival-days">
                + Days outside months
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---- Leap rules ----------------------------------------------------------------

export function RulesSection(p: SectionProps) {
  const { def, eng, edit, scope } = p;
  const rows = useRows();
  const s = structureOf(def, scope);
  const editS = (fn: (s: Structure) => void) => edit((d) => fn(structureOf(d, scope)));
  const editRule = (i: number, fn: (r: LeapRule) => void) => editS((x) => fn(x.rules[i]));
  const phase = scope < 0 ? 0 : eng.phases.findIndex((ph) => ph.reform?.id === def.reforms[scope]?.id);
  const phaseEng = eng.ok && phase >= 0 ? eng.phases[phase].engine : null;
  const fromYear = eng.ok && !eng.isCount ? eng.yearOf(eng.isCount ? 0 : eng.yearStart(1)) : 0;
  if (s.mode === 'count') return <p className="muted">Running counts have no years, so no leap rules.</p>;
  return (
    <div className="cf-section">
      <ScopePicker {...p} />
      <p className="muted small">
        A rule picks years. In those years it can add or remove days from months, and months or festival days can be tied to it (Year section) so they only exist then.
      </p>
      {s.rules.map((r, i) => {
        const next = phaseEng?.rules.get(r.id)?.next(fromYear, 6) ?? [];
        return (
          <div className="cf-card" key={r.id} data-testid="cf-rule">
            <div className="cf-row">
              <TextInput value={r.name} onChange={(v) => editRule(i, (x) => (x.name = v))} />
              <Seg
                value={r.kind}
                options={[
                  ['every', 'Every N years'],
                  ['cycle', 'Years in a cycle'],
                  ['years', 'Listed years'],
                ]}
                onChange={(k) => editRule(i, (x) => (x.kind = k))}
              />
              <RowTools i={i} n={s.rules.length} onMove={(a, b) => editS((x) => (x.rules = move(x.rules, a, b)))} onRemove={() => editS((x) => {
                const id = x.rules[i].id;
                x.rules.splice(i, 1);
                for (const it of x.items) if (it.when?.rule === id) delete it.when;
                for (const o of x.rules) o.also = o.also.filter((a) => a !== id);
              })} />
            </div>
            {r.kind === 'every' && (
              <div className="cf-col">
                <div className="cf-sentence">
                  Every <NumInput id={`${r.id} every`} value={r.every} min={1} width={60} onChange={(v) => editRule(i, (x) => (x.every = v ?? 1))} testId="cf-rule-every" /> years, counting from year{' '}
                  <YearInput id={`${r.id} offset`} eng={eng} value={r.offset} width={60} onChange={(v) => editRule(i, (x) => (x.offset = v ?? 0))} />
                </div>
                {r.except.map((e, k) => (
                  <div className="cf-sentence" key={k}>
                    {k % 2 === 0 ? 'except every' : 'but still every'}{' '}
                    <NumInput id={`${r.id} except ${k} every`} value={e.every} min={1} width={60} onChange={(v) => editRule(i, (x) => (x.except[k].every = v ?? 1))} /> years, from year{' '}
                    <YearInput id={`${r.id} except ${k} offset`} eng={eng} value={e.offset} width={60} onChange={(v) => editRule(i, (x) => (x.except[k].offset = v ?? 0))} />
                    <button className="ghost" onClick={() => editRule(i, (x) => x.except.splice(k))} type="button" title="Remove this and the ones after it">
                      ×
                    </button>
                  </div>
                ))}
                <button
                  className="linklike small"
                  onClick={() => editRule(i, (x) => x.except.push({ every: (x.except.at(-1)?.every ?? x.every) * (x.except.length ? 4 : 25), offset: x.offset }))}
                  type="button"
                >
                  + {r.except.length % 2 === 0 ? 'exception' : 'exception to the exception'}
                </button>
              </div>
            )}
            {r.kind === 'cycle' && (
              <div className="cf-col">
                <div className="cf-sentence">
                  A cycle of <NumInput id={`${r.id} every`} value={r.every} min={1} width={60} onChange={(v) => editRule(i, (x) => (x.every = v ?? 1))} /> years whose first year is year{' '}
                  <YearInput id={`${r.id} first`} eng={eng} value={r.offset + 1} width={60} onChange={(v) => editRule(i, (x) => (x.offset = (v ?? 1) - 1))} />
                </div>
                <Field label="Applies in these years of the cycle" hint="e.g. 3, 6, 8, 11, 14, 17, 19">
                  <ListInput id={`${r.id} positions`} numbers value={r.positions} onChange={(v) => editRule(i, (x) => (x.positions = v))} testId="cf-rule-positions" />
                </Field>
              </div>
            )}
            {r.kind === 'years' && (
              <Field label="Applies in these years" hint="One-off decrees, comets, whatever you like.">
                <YearsInput id={`${r.id} years`} eng={eng} value={r.years} onChange={(v) => editRule(i, (x) => (x.years = v))} />
              </Field>
            )}
            <div className="cf-sentence muted small">
              Only from year <YearInput id={`${r.id} from`} eng={eng} value={r.from} allowEmpty width={70} onChange={(v) => editRule(i, (x) => (x.from = v))} placeholder="any" /> until year{' '}
              <YearInput id={`${r.id} until`} eng={eng} value={r.until} allowEmpty width={70} onChange={(v) => editRule(i, (x) => (x.until = v))} placeholder="any" />
            </div>
            {s.rules.length > 1 && (
              <div className="cf-sentence muted small">
                Only when these apply too:
                {s.rules
                  .filter((o) => o.id !== r.id)
                  .map((o) => (
                    <label key={o.id} className="check tiny">
                      <input
                        type="checkbox"
                        checked={r.also.includes(o.id)}
                        onChange={(e) => editRule(i, (x) => (x.also = e.target.checked ? [...x.also, o.id] : x.also.filter((a) => a !== o.id)))}
                      />
                      <span>{o.name}</span>
                    </label>
                  ))}
              </div>
            )}
            {s.mode === 'year' && (
              <div className="cf-col">
                {r.effects.map((e, k) => (
                  <div className="cf-sentence" key={k}>
                    Add <NumInput id={`${r.id} effect ${k} days`} value={e.days} width={56} onChange={(v) => editRule(i, (x) => (x.effects[k].days = v ?? 0))} testId="cf-effect-days" /> day(s) to
                    <select value={e.item} onChange={(ev) => editRule(i, (x) => (x.effects[k].item = ev.target.value))}>
                      {s.items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name}
                        </option>
                      ))}
                    </select>
                    <button className="ghost" onClick={() => (rows.removed(`${r.id} effect `, k), editRule(i, (x) => x.effects.splice(k, 1)))} type="button">
                      ×
                    </button>
                  </div>
                ))}
                <button className="linklike small" onClick={() => editRule(i, (x) => x.effects.push({ item: s.items[0]?.id ?? '', days: 1 }))} type="button" disabled={!s.items.length}>
                  + add or remove days (use a negative number to remove)
                </button>
              </div>
            )}
            {phaseEng && <p className="muted small">Next years: {next.length ? next.map((y) => eng.yearLabelOfYear(y)).join(', ') : 'none'}</p>}
          </div>
        );
      })}
      <button onClick={() => editS((x) => x.rules.push(rule(`Rule ${x.rules.length + 1}`, { effects: [] })))} type="button" data-testid="cf-add-rule">
        + Leap rule
      </button>
    </div>
  );
}

// ---- Weeks and cycles ------------------------------------------------------------

export function WeeksSection(p: SectionProps) {
  const { def, eng, edit } = p;
  const rows = useRows();
  const w = def.week;
  const len = w.names.length || w.length;
  const editCycle = (i: number, fn: (c: Cycle) => void) => edit((d) => fn(d.cycles[i]));
  const sample = eng.ok ? (eng.isCount ? 0 : eng.yearStart(1)) : 0;
  return (
    <div className="cf-section">
      <h4>The week</h4>
      <div className="cf-row">
        <Field label="A week is called">
          <TextInput value={w.name} onChange={(v) => edit((d) => (d.week.name = v))} width={110} />
        </Field>
        <Field label="Days (when unnamed)">
          <NumInput id="week" value={w.names.length ? w.names.length : w.length} min={0} onChange={(v) => edit((d) => (d.week.length = v ?? 0))} />
        </Field>
        <Field label="Restarts">
          <Seg
            value={w.reset}
            options={[
              ['never', 'Never'],
              ['year', 'Each year'],
              ['month', 'Each month'],
            ]}
            onChange={(v) => edit((d) => (d.week.reset = v))}
          />
        </Field>
      </div>
      <Field label="Weekday names (one per line; leave empty for numbered days, 0 days for no week)" wide>
        <ListInput id="weekdays" value={w.names} onChange={(v) => edit((d) => ((d.week.names = v), (d.week.length = v.length || d.week.length)))} testId="cf-weekdays" />
      </Field>
      {len > 0 && eng.ok && (
        <div className="cf-sentence">
          The first day {eng.isCount ? 'of the count' : `of year ${eng.yearLabelOfYear(1, false)}`} ({eng.format(sample)}) is a
          <select
            value={eng.weekday(sample)?.index ?? 0}
            onChange={(e) =>
              edit((d) => {
                const cur = eng.weekday(sample)?.index ?? 0;
                d.week.offset = (((d.week.offset + Number(e.target.value) - cur) % len) + len) % len;
              })
            }
            data-testid="cf-weekday-anchor"
          >
            {Array.from({ length: len }, (_, i) => (
              <option key={i} value={i}>
                {w.names[i] ?? `day ${i + 1}`}
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="muted small">Days outside months can pause the week or take part in it (Year section). A month can also have a week of its own.</p>

      <h4>Other cycles</h4>
      <p className="muted small">
        Cycles run alongside the calendar: market days, a sacred count of numbers and names, a cycle of named years. Wheels turn together (13 numbers × 20 names); parts split one period (18 parts of 20 days + 5).
      </p>
      {def.cycles.map((c, i) => (
        <div className="cf-card" key={c.id}>
          <div className="cf-row">
            <TextInput value={c.name} onChange={(v) => editCycle(i, (x) => (x.name = v))} />
            <Seg value={c.unit} options={[['day', 'Of days'], ['year', 'Of years']]} onChange={(v) => editCycle(i, (x) => (x.unit = v))} />
            <Seg value={c.type} options={[['wheels', 'Wheels'], ['segments', 'Parts']]} onChange={(v) => editCycle(i, (x) => (x.type = v))} />
            <RowTools i={i} n={def.cycles.length} onMove={(a, b) => edit((d) => (d.cycles = move(d.cycles, a, b)))} onRemove={() => edit((d) => d.cycles.splice(i, 1))} />
          </div>
          {c.unit === 'day' && !eng.isCount && (
            <Field label="Restarts">
              <Seg value={c.reset} options={[['never', 'Never'], ['year', 'Each year'], ['month', 'Each month']]} onChange={(v) => editCycle(i, (x) => (x.reset = v))} />
            </Field>
          )}
          <Field label={`Shift (which position ${c.unit === 'day' ? 'day' : 'year'} 0 falls on)`}>
            <NumInput id={`${c.id} offset`} value={c.offset} onChange={(v) => editCycle(i, (x) => (x.offset = v ?? 0))} />
          </Field>
          {c.type === 'wheels' ? (
            <>
              {c.wheels.map((wh, k) => (
                <div className="cf-sentence" key={k}>
                  Wheel of <NumInput id={`${c.id} wheel ${k} length`} value={wh.length} min={1} width={56} onChange={(v) => editCycle(i, (x) => (x.wheels[k].length = v ?? 1))} /> numbered from{' '}
                  <NumInput id={`${c.id} wheel ${k} first`} value={wh.first} width={50} onChange={(v) => editCycle(i, (x) => (x.wheels[k].first = v ?? 1))} />, or named:
                  <ListInput id={`${c.id} wheel ${k} names`} value={wh.names ?? []} onChange={(v) => editCycle(i, (x) => (x.wheels[k].names = v.length ? v : undefined))} rows={2} placeholder="names, one per line" />
                  <button className="ghost" onClick={() => (rows.removed(`${c.id} wheel `, k), editCycle(i, (x) => x.wheels.splice(k, 1)))} type="button">
                    ×
                  </button>
                </div>
              ))}
              <button className="linklike small" onClick={() => editCycle(i, (x) => x.wheels.push({ length: 10, first: 1, offset: 0 }))} type="button">
                + wheel
              </button>
            </>
          ) : (
            <>
              {c.segments.map((g, k) => (
                <div className="cf-sentence" key={k}>
                  <TextInput value={g.name} onChange={(v) => editCycle(i, (x) => (x.segments[k].name = v))} width={140} />
                  <NumInput id={`${c.id} part ${k} days`} value={g.days} min={0} width={56} onChange={(v) => editCycle(i, (x) => (x.segments[k].days = v ?? 0))} /> {c.unit}s
                  <RowTools i={k} n={c.segments.length} onMove={(a, b) => (rows.moved(`${c.id} part `, a, b), editCycle(i, (x) => (x.segments = move(x.segments, a, b))))} onRemove={() => (rows.removed(`${c.id} part `, k), editCycle(i, (x) => x.segments.splice(k, 1)))} />
                </div>
              ))}
              <div className="cf-sentence">
                <button className="linklike small" onClick={() => editCycle(i, (x) => x.segments.push({ name: `Part ${x.segments.length + 1}`, days: 20 }))} type="button">
                  + part
                </button>
                <span className="muted small">numbered from</span>
                <NumInput id={`${c.id} first`} value={c.segFirst} width={50} onChange={(v) => editCycle(i, (x) => (x.segFirst = v ?? 0))} />
              </div>
            </>
          )}
          {eng.ok && (
            <p className="muted small">
              {c.unit === 'day' ? 'Today-ish' : 'This year'}: {[0, 1, 2].map((k) => eng.cycleValue(c, sample + (c.unit === 'day' ? k : k * eng.avgYear))).join(' → ')}
            </p>
          )}
        </div>
      ))}
      <button
        onClick={() =>
          edit((d) =>
            d.cycles.push({ id: makeId('y'), name: 'Market days', unit: 'day', type: 'wheels', wheels: [{ length: 8, first: 1, offset: 0 }], segments: [], segFirst: 1, offset: 0, reset: 'never' }),
          )
        }
        type="button"
        data-testid="cf-add-cycle"
      >
        + Cycle
      </button>
    </div>
  );
}

// ---- Years and eras --------------------------------------------------------------

/** Which year is year 1. It changes the numbers that the writer sees, and never the day of a date. */
function YearOne({ def, eng, edit }: SectionProps) {
  const one = def.yearOne ?? 1;
  const set = (own: number) => edit((d) => (d.yearOne = own === 1 ? undefined : own));
  const eras = def.eras.filter((e) => e.start);
  const [typing, setTyping] = useState(false);
  const era = typing ? undefined : eras.find((e) => e.start!.year === one);
  return (
    <div className="cf-sentence">
      Year 1 is
      <select
        value={era?.id ?? ''}
        onChange={(ev) => {
          const to = eras.find((e) => e.id === ev.target.value);
          setTyping(!to);
          if (to) set(to.start!.year);
        }}
        data-testid="cf-year-one"
      >
        <option value="">the year that is now numbered</option>
        {eras.map((e) => (
          <option key={e.id} value={e.id}>
            the first year of {e.name}
          </option>
        ))}
      </select>
      {!era && <YearInput id="one" eng={eng} value={one} onChange={(v) => v !== undefined && set(v)} width={64} testId="cf-year-one-typed" />}
    </div>
  );
}

function EraEnd({ eng, era, onChange }: { eng: CalendarEngine; era: Era; onChange: (end: Era['end']) => void }) {
  const { end } = era;
  const range = eng.rangeOf(era.id);
  const last = range && Number.isFinite(range.last) ? eng.yearOf(range.last) : undefined;
  const next = range && eng.eraRanges.find((r) => r.first === range.last + 1);
  const year = typeof end === 'object' ? end.year : (last ?? (era.start?.year ?? 0) + 1);
  return (
    <div className="cf-sentence">
      Ends
      <select
        value={end === undefined ? 'next' : end === 'never' ? 'never' : end.item === undefined ? 'year' : 'date'}
        onChange={(ev) => {
          const v = ev.target.value;
          onChange(v === 'next' ? undefined : v === 'never' ? 'never' : v === 'year' ? { year } : { year, item: 0, day: 1 });
        }}
        data-testid="cf-era-end"
      >
        <option value="next">when the next era begins</option>
        <option value="year">at the end of year</option>
        <option value="date">on a date</option>
        <option value="never">not at all</option>
      </select>
      {typeof end === 'object' && end.item === undefined && <YearInput id={`${era.id} end`} eng={eng} value={end.year} onChange={(v) => v !== undefined && onChange({ year: v })} testId="cf-era-end-year" />}
      {typeof end === 'object' && end.item !== undefined && <DatePartsInput id={`${era.id} end`} eng={eng} value={{ year: end.year, item: end.item, day: end.day ?? 1 }} onChange={(v) => v && onChange({ ...v })} />}
      {end === undefined && range && (
        <span className="muted small" data-testid="cf-era-end-now">
          {last === undefined ? 'No era begins after it, so it does not end.' : `Ends in ${eng.yearLabelOfYear(last)}${next ? `, when ${next.era.name} begins` : ''}.`}
        </span>
      )}
    </div>
  );
}

/** A year of the era and the same year in the calendar. The writer can fill in any pair; what is saved is the number of the first year (of the last one, when it counts down). */
function EraPair({ eng, era, onChange }: { eng: CalendarEngine; era: Era; onChange: (firstYear: number) => void }) {
  const known = era.direction === 'down' ? eng.downLastYear(era) : (era.start?.year ?? null);
  const [typed, setTyped] = useState<number | null>(null);
  const own = known === null ? null : (typed ?? known);
  /** how much higher the era's number is in that year than in its first (or last) one */
  const further = (y: number | null) => (y === null ? 0 : era.direction === 'down' ? known! - y : y - known!);
  const n = era.firstYear + further(own);
  return (
    <>
      Year <NumInput id={`${era.id} number`} value={n} width={60} onChange={(v) => v !== undefined && onChange(v - further(own))} testId="cf-era-year" /> of this era is{' '}
      {own === null ? (
        'its last year'
      ) : (
        <>
          year{' '}
          <YearInput
            id={`${era.id} overall`}
            eng={eng}
            value={own}
            width={74}
            onChange={(v) => {
              if (v === undefined) return;
              setTyped(v);
              onChange(n - further(v));
            }}
            testId="cf-era-overall"
          />
        </>
      )}
    </>
  );
}

export function ErasSection(p: SectionProps) {
  const { def, eng, edit } = p;
  const rows = useRows();
  const editEra = (i: number, fn: (e: Era) => void) => edit((d) => fn(d.eras[i]));
  if (eng.isCount) return <p className="muted">Running counts have no years or eras.</p>;
  return (
    <div className="cf-section">
      <p className="muted small">
        The years of a calendar count on without starting again. An era is a name for a part of them, with a count of its own beside the year. Eras can overlap, and adding or changing one never moves a date.
      </p>
      <YearOne {...p} />
      <div className="cf-row">
        <Field label="Eras on the timeline">
          <Toggle checked={def.eraStrip !== false} onChange={(v) => edit((d) => (d.eraStrip = v ? undefined : false))} label="Strip along the line of years" testId="cf-era-strip" />
          <Toggle checked={!!def.eraTint} onChange={(v) => edit((d) => (d.eraTint = v || undefined))} label="Tint behind the cards" testId="cf-era-tint" />
        </Field>
        <Field label="Eras in dates">
          <Seg
            value={def.eraInDates ?? 'no'}
            options={[['no', 'No'], ['year', 'Era year'], ['name', 'Name']]}
            onChange={(v) => edit((d) => (d.eraInDates = v === 'no' ? undefined : v))}
            testId="cf-era-in-dates"
          />
        </Field>
        <Toggle checked={def.eraGaps !== false} onChange={(v) => edit((d) => (d.eraGaps = v ? undefined : false))} label="There can be years without an era" testId="cf-era-gaps" />
      </div>
      {def.eras.map((e, i) => (
        <div className="cf-card" key={e.id} data-testid="cf-era">
          <div className="cf-row">
            <TextInput value={e.name} onChange={(v) => editEra(i, (x) => (x.name = v))} placeholder="Name" />
            <TextInput value={e.abbr} onChange={(v) => editEra(i, (x) => (x.abbr = v))} placeholder="Abbr." width={70} />
            <input type="color" value={eraColor(def, e)} onChange={(ev) => editEra(i, (x) => (x.color = ev.target.value))} title="Colour of the strip and the tint" data-testid="cf-era-color" />
            <RowTools i={i} n={def.eras.length} onMove={(a, b) => edit((d) => (d.eras = move(d.eras, a, b)))} onRemove={() => edit((d) => d.eras.splice(i, 1))} />
          </div>
          <div className="cf-row">
            <Seg value={e.direction} options={[['up', 'Counts up'], ['down', 'Counts down to its end']]} onChange={(v) => editEra(i, (x) => ((x.direction = v), v === 'down' && (x.mode = 'calendar')))} />
          </div>
          <div className="cf-sentence">
            Starts
            <select
              value={e.start ? (e.start.item !== undefined ? 'date' : 'year') : 'none'}
              onChange={(ev) =>
                editEra(i, (x) => {
                  const v = ev.target.value;
                  if (v === 'none') x.start = null;
                  else if (v === 'year') x.start = { year: x.start?.year ?? 1 };
                  else x.start = { year: x.start?.year ?? 1, item: 0, day: 1 };
                })
              }
            >
              {e.direction === 'down' && <option value="none">at the beginning of time</option>}
              <option value="year">at the start of year</option>
              <option value="date">on a date</option>
            </select>
            {e.start && e.start.item === undefined && <YearInput id={`${e.id} start`} eng={eng} value={e.start.year} onChange={(v) => editEra(i, (x) => (x.start = { year: v ?? 0 }))} testId="cf-era-start" />}
            {e.start && e.start.item !== undefined && (
              <DatePartsInput id={`${e.id} start`} eng={eng} value={{ year: e.start.year, item: e.start.item, day: e.start.day ?? 1 }} onChange={(v) => v && editEra(i, (x) => (x.start = { ...v }))} />
            )}
          </div>
          <EraEnd eng={eng} era={e} onChange={(end) => editEra(i, (x) => (x.end = end))} />
          <div className="cf-sentence">
            <EraPair eng={eng} era={e} onChange={(v) => editEra(i, (x) => (x.firstYear = v))} />
            {e.direction === 'up' && e.start?.item !== undefined && (
              <Seg value={e.mode} options={[['calendar', 'years follow the calendar'], ['anniversary', 'years run anniversary to anniversary']]} onChange={(v) => editEra(i, (x) => (x.mode = v))} />
            )}
          </div>
        </div>
      ))}
      <button onClick={() => edit((d) => d.eras.push({ id: makeId('a'), name: 'New era', abbr: '', start: { year: 1 }, firstYear: 1, direction: 'up', mode: 'calendar', color: freeEraColor(d) }))} type="button" data-testid="cf-add-era">
        + Era
      </button>
      <h4>Named years</h4>
      <p className="muted small">Give single years a name (shown with {'{yn}'}, or instead of the number when years are shown as names). For a repeating cycle of year names, add a cycle of years.</p>
      {def.yearNames.map((n, i) => (
        <div className="cf-sentence" key={i}>
          Year <YearInput id={`named ${i} year`} eng={eng} value={n.year} width={74} onChange={(v) => edit((d) => (d.yearNames[i].year = v ?? 0))} />
          <TextInput value={n.name} onChange={(v) => edit((d) => (d.yearNames[i].name = v))} placeholder="Year of the …" />
          <span className="muted small">{eng.ok ? eng.yearLabelOfYear(n.year) : ''}</span>
          <button className="ghost" onClick={() => (rows.removed('named ', i), edit((d) => d.yearNames.splice(i, 1)))} type="button">
            ×
          </button>
        </div>
      ))}
      <button onClick={() => edit((d) => d.yearNames.push({ year: (d.yearNames.at(-1)?.year ?? 0) + 1, name: '' }))} type="button">
        + Named year
      </button>
    </div>
  );
}

// ---- Moons -------------------------------------------------------------------------

export function MoonsSection(p: SectionProps) {
  const { def, eng, edit } = p;
  const sample = eng.ok && !eng.isCount ? eng.yearStart(1) : 0;
  return (
    <div className="cf-section">
      <p className="muted small">Each moon has an average cycle. An erratic moon wanders around that average, the same way every time.</p>
      {def.moons.map((m, i) => (
        <div className="cf-card" key={m.id} data-testid="cf-moon">
          <div className="cf-row">
            <TextInput value={m.name} onChange={(v) => edit((d) => (d.moons[i].name = v))} />
            <input type="color" value={m.color ?? '#d9d4c7'} onChange={(e) => edit((d) => (d.moons[i].color = e.target.value))} title="Colour" />
            <RowTools i={i} n={def.moons.length} onMove={(a, b) => edit((d) => (d.moons = move(d.moons, a, b)))} onRemove={() => edit((d) => d.moons.splice(i, 1))} />
          </div>
          <div className="cf-sentence">
            A full cycle takes <NumInput id={`${m.id} cycle`} value={m.cycle} int={false} min={0} width={90} onChange={(v) => edit((d) => (d.moons[i].cycle = v ?? 0))} testId="cf-moon-cycle" /> days
          </div>
          {!eng.isCount && eng.ok && (
            <div className="cf-sentence">
              New on
              <DatePartsInput
                id={`${m.id} new`}
                eng={eng}
                value={eng.fromDay(Math.round(m.offset))}
                onChange={(v) => {
                  if (!v) return;
                  const n = eng.toDay(v);
                  if (typeof n === 'number') edit((d) => (d.moons[i].offset = n));
                }}
              />
            </div>
          )}
          <div className="cf-sentence">
            Erratic: wanders up to ±<NumInput id={`${m.id} erratic`} value={Math.round(((m.erratic ?? 0) * 100) / 2)} min={0} max={45} width={50} onChange={(v) => edit((d) => (d.moons[i].erratic = v ? (v * 2) / 100 : undefined))} />% of its cycle
            {m.erratic ? (
              <>
                , pattern no. <NumInput id={`${m.id} seed`} value={m.seed ?? 1} width={56} onChange={(v) => edit((d) => (d.moons[i].seed = v ?? 1))} />
              </>
            ) : null}
          </div>
          {eng.ok && m.cycle > 0 && <p className="muted small">On {eng.format(sample)}: {eng.moonPhaseName(m, sample)}</p>}
        </div>
      ))}
      <button onClick={() => edit((d) => d.moons.push({ id: makeId('o'), name: `Moon ${d.moons.length + 1}`, cycle: 30, offset: 0, color: '#d9d4c7' }))} type="button" data-testid="cf-add-moon">
        + Moon
      </button>
    </div>
  );
}

// ---- Seasons and festivals ----------------------------------------------------------

export function SeasonsSection(p: SectionProps) {
  const { def, eng, edit } = p;
  const items = def.structure.items;
  const editSeason = (i: number, fn: (s: Season) => void) => edit((d) => fn(d.seasons[i]));
  const editFest = (i: number, fn: (f: Festival) => void) => edit((d) => fn(d.festivals[i]));
  const len = def.week.names.length || def.week.length;
  return (
    <div className="cf-section">
      <h4>Seasons</h4>
      <Field label="Seasons follow">
        <Seg value={def.seasonMode} options={[['calendar', 'The calendar (fixed dates)'], ['solar', 'The sun (they drift if the calendar does)']]} onChange={(v) => edit((d) => (d.seasonMode = v))} />
      </Field>
      {def.seasonMode === 'solar' && (
        <div className="cf-sentence">
          A sun’s year begins on day <NumInput id="solar" value={def.solarOffset} int={false} width={80} onChange={(v) => edit((d) => (d.solarOffset = v ?? 0))} /> of the calendar’s count
          {eng.ok && !eng.isCount && <span className="muted small">({eng.format(Math.floor(def.solarOffset))})</span>}
        </div>
      )}
      <table className="cf-table">
        <thead>
          <tr>
            <th>Season</th>
            <th>Starts</th>
            <th>Sunrise</th>
            <th>Sunset</th>
            <th>Weather</th>
            <th>Rain %</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {def.seasons.map((s, i) => (
            <tr key={s.id}>
              <td>
                <TextInput value={s.name} onChange={(v) => editSeason(i, (x) => (x.name = v))} width={100} />
              </td>
              <td>
                {def.seasonMode === 'solar' ? (
                  <span className="cf-sentence">
                    <NumInput id={`${s.id} fraction`} value={Math.round(s.startFraction * 1000) / 10} int={false} min={0} max={100} width={56} onChange={(v) => editSeason(i, (x) => (x.startFraction = (v ?? 0) / 100))} />% into the year
                  </span>
                ) : (
                  <span className="cf-sentence">
                    <select value={s.start.item} onChange={(e) => editSeason(i, (x) => (x.start.item = Number(e.target.value)))}>
                      {items.map((it, k) => (
                        <option key={it.id} value={k}>
                          {it.name}
                        </option>
                      ))}
                    </select>
                    <NumInput id={`${s.id} day`} value={s.start.day} min={1} width={48} onChange={(v) => editSeason(i, (x) => (x.start.day = v ?? 1))} />
                  </span>
                )}
              </td>
              <td>
                <TextInput value={s.sunrise ?? ''} onChange={(v) => editSeason(i, (x) => (x.sunrise = v || undefined))} width={60} placeholder="06:00" />
              </td>
              <td>
                <TextInput value={s.sunset ?? ''} onChange={(v) => editSeason(i, (x) => (x.sunset = v || undefined))} width={60} placeholder="18:00" />
              </td>
              <td>
                <TextInput value={s.temperature ?? ''} onChange={(v) => editSeason(i, (x) => (x.temperature = v || undefined))} width={100} placeholder="mild, 10–18°" />
              </td>
              <td>
                <NumInput id={`${s.id} rain`} value={s.precipitation} allowEmpty min={0} max={100} width={50} onChange={(v) => editSeason(i, (x) => (x.precipitation = v))} />
              </td>
              <td>
                <RowTools i={i} n={def.seasons.length} onMove={(a, b) => edit((d) => (d.seasons = move(d.seasons, a, b)))} onRemove={() => edit((d) => d.seasons.splice(i, 1))} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button onClick={() => edit((d) => d.seasons.push({ id: makeId('s'), name: `Season ${d.seasons.length + 1}`, start: { item: 0, day: 1 }, startFraction: 0 }))} type="button" data-testid="cf-add-season">
        + Season
      </button>

      <h4>Festivals and holidays</h4>
      <p className="muted small">Days outside months are festivals by themselves; these are holidays that fall on ordinary days.</p>
      {def.festivals.map((f, i) => (
        <div className="cf-card" key={f.id} data-testid="cf-festival">
          <div className="cf-row">
            <TextInput value={f.name} onChange={(v) => editFest(i, (x) => (x.name = v))} />
            <input type="color" value={f.color ?? '#e0a458'} onChange={(e) => editFest(i, (x) => (x.color = e.target.value))} />
            <RowTools i={i} n={def.festivals.length} onMove={(a, b) => edit((d) => (d.festivals = move(d.festivals, a, b)))} onRemove={() => edit((d) => d.festivals.splice(i, 1))} />
          </div>
          <Seg
            value={f.rule.kind}
            options={[['date', 'On a date'], ['weekday', 'On a weekday'], ['moon', 'By a moon']]}
            onChange={(k) =>
              editFest(i, (x) => {
                const item = x.rule.item;
                x.rule =
                  k === 'date'
                    ? { kind: 'date', item, day: 1 }
                    : k === 'weekday'
                      ? { kind: 'weekday', item, weekday: 0, nth: 1 }
                      : { kind: 'moon', moon: def.moons[0]?.id ?? '', phase: 'full', item, day: 1 };
              })
            }
          />
          <div className="cf-sentence">
            {f.rule.kind === 'weekday' && (
              <>
                The
                <select value={f.rule.nth} onChange={(e) => editFest(i, (x) => ((x.rule as any).nth = Number(e.target.value)))}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {['first', 'second', 'third', 'fourth', 'fifth'][n - 1]}
                    </option>
                  ))}
                  <option value={-1}>last</option>
                </select>
                <select value={f.rule.weekday} onChange={(e) => editFest(i, (x) => ((x.rule as any).weekday = Number(e.target.value)))}>
                  {Array.from({ length: len }, (_, k) => (
                    <option key={k} value={k}>
                      {def.week.names[k] ?? `day ${k + 1}`}
                    </option>
                  ))}
                </select>
                of
              </>
            )}
            {f.rule.kind === 'moon' && (
              <>
                The first
                <select value={f.rule.phase} onChange={(e) => editFest(i, (x) => ((x.rule as any).phase = e.target.value))}>
                  <option value="full">full</option>
                  <option value="new">new</option>
                </select>
                <select value={f.rule.moon} onChange={(e) => editFest(i, (x) => ((x.rule as any).moon = e.target.value))}>
                  {def.moons.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                on or after
              </>
            )}
            <select value={f.rule.item} onChange={(e) => editFest(i, (x) => (x.rule.item = Number(e.target.value)))}>
              {items.map((it, k) => (
                <option key={it.id} value={k}>
                  {it.name}
                </option>
              ))}
            </select>
            {f.rule.kind !== 'weekday' && <NumInput id={`${f.id} day`} value={(f.rule as any).day} min={1} width={48} onChange={(v) => editFest(i, (x) => ((x.rule as any).day = v ?? 1))} />}
          </div>
          <div className="cf-sentence muted small">
            Every <NumInput id={`${f.id} every`} value={f.every} min={1} width={48} onChange={(v) => editFest(i, (x) => (x.every = v ?? 1))} /> year(s), counting from year{' '}
            <YearInput id={`${f.id} offset`} eng={eng} value={f.offset} width={60} onChange={(v) => editFest(i, (x) => (x.offset = v ?? 0))} />; from <YearInput id={`${f.id} from`} eng={eng} value={f.from} allowEmpty width={64} placeholder="any" onChange={(v) => editFest(i, (x) => (x.from = v))} /> until{' '}
            <YearInput id={`${f.id} until`} eng={eng} value={f.until} allowEmpty width={64} placeholder="any" onChange={(v) => editFest(i, (x) => (x.until = v))} />
          </div>
          {eng.ok && !eng.isCount && (
            <p className="muted small">
              Next:{' '}
              {(() => {
                const y = eng.yearOf(eng.yearStart(1));
                const hits = [y, y + 1, y + 2, y + 3].flatMap((yy) => eng.festivalsInYear(yy).filter((h) => h.festival.id === f.id)).slice(0, 3);
                return hits.length ? hits.map((h) => eng.format(h.day)).join(', ') : 'not in the next few years';
              })()}
            </p>
          )}
        </div>
      ))}
      <button
        onClick={() => edit((d) => d.festivals.push({ id: makeId('v'), name: 'Festival', rule: { kind: 'date', item: 0, day: 1 }, every: 1, offset: 0 }))}
        type="button"
        disabled={!items.length}
        data-testid="cf-add-holiday"
      >
        + Holiday
      </button>
    </div>
  );
}

// ---- Time of day ------------------------------------------------------------------

export function TimeSection(p: SectionProps) {
  const { def, eng, edit } = p;
  const t = def.time;
  return (
    <div className="cf-section">
      <p className="muted small">How a day is divided. Entries can be given an hour and minute in their date.</p>
      <div className="cf-row">
        <Field label="Hours in a day">
          <NumInput id="hours" value={t.hours} min={1} onChange={(v) => edit((d) => (d.time.hours = v ?? 24))} />
        </Field>
        <Field label="Minutes in an hour">
          <NumInput id="minutes" value={t.minutes} min={1} onChange={(v) => edit((d) => (d.time.minutes = v ?? 60))} />
        </Field>
        <Field label="Hours are counted">
          <Seg value={t.scheme} options={[['equal', 'Round the clock'], ['daynight', 'Half for day, half for night']]} onChange={(v) => edit((d) => (d.time.scheme = v))} />
        </Field>
      </div>
      <Field label="Hour names (optional, one per line, from hour 0)" wide>
        <ListInput id="hour names" value={t.hourNames} onChange={(v) => edit((d) => (d.time.hourNames = v))} />
      </Field>
      {eng.ok && (
        <p className="muted small">
          Examples: {[0, 0.25, 0.5, 0.75].map((f) => eng.formatTime(f)).join(' · ')}
        </p>
      )}
      <p className="cf-hint">All calendars share the same day length for now.</p>
    </div>
  );
}

// ---- Reforms ------------------------------------------------------------------------

export function ReformsSection(p: SectionProps) {
  const { def, eng, edit, setScope } = p;
  const rulesBefore = (i: number) => (i === 0 ? def.structure : def.reforms[i - 1].structure);
  return (
    <div className="cf-section">
      <p className="muted small">
        A reform changes the rules from a given day on. Days can be skipped (the day after 4 October 1582 became 15 October) or repeated. Weekdays keep running through it.
      </p>
      {def.reforms.map((f, i) => {
        const before = engineFor(def, rulesBefore(i));
        const after = engineFor(def, f.structure);
        return (
          <div className="cf-card" key={f.id} data-testid="cf-reform">
            <div className="cf-row">
              <TextInput value={f.name} onChange={(v) => edit((d) => (d.reforms[i].name = v))} />
              <RowTools i={i} n={def.reforms.length} onMove={(a, b) => edit((d) => (d.reforms = move(d.reforms, a, b)))} onRemove={() => edit((d) => d.reforms.splice(i, 1))} />
            </div>
            <Field label="Last day under the old rules">
              <DatePartsInput id={`${f.id} after`} eng={before} value={f.after} onChange={(v) => v && edit((d) => (d.reforms[i].after = v))} />
            </Field>
            <Field label="The next day, under the new rules, is">
              <DatePartsInput id={`${f.id} new`} eng={after} value={f.from} onChange={(v) => v && edit((d) => (d.reforms[i].from = v))} />
            </Field>
            <button onClick={() => setScope(i)} type="button">
              Edit the new rules (Year and Leap rules sections)
            </button>
          </div>
        );
      })}
      <button
        onClick={() =>
          edit((d) => {
            const base = d.reforms.at(-1)?.structure ?? d.structure;
            const y = eng.ok && !eng.isCount ? eng.yearOf(eng.yearStart(1)) + 100 : 100;
            d.reforms.push({ id: makeId('f'), name: `Reform ${d.reforms.length + 1}`, after: { year: y, item: 0, day: 1 }, from: { year: y, item: 0, day: 2 }, structure: structuredClone(base) });
          })
        }
        type="button"
        disabled={eng.isCount}
        data-testid="cf-add-reform"
      >
        + Reform
      </button>
    </div>
  );
}

export function useEngine(def: CalendarDef) {
  return useMemo(() => compile(def), [def]);
}
