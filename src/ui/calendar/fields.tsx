// Small form controls for the calendar editor. Number and list inputs keep their own
// text while you type and only apply a value when it makes sense (on blur or Enter).

import { type ReactNode, useEffect, useLayoutEffect, useState } from 'react';
import type { CalendarEngine } from '../../core/cal/engine';
import type { DateParts } from '../../core/cal/types';
import { yearFromField, yearText } from '../../core/dates';

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`cf-field ${wide ? 'wide' : ''}`}>
      <span className="cf-label">{label}</span>
      {children}
      {hint && <span className="cf-hint">{hint}</span>}
    </label>
  );
}

export function NumInput({
  value,
  onChange,
  int = true,
  min,
  max,
  allowEmpty,
  width = 80,
  placeholder,
  testId,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  int?: boolean;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
  width?: number;
  placeholder?: string;
  testId?: string;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  useEffect(() => setText(value === undefined ? '' : String(value)), [value]);
  const commit = () => {
    const t = text.trim();
    if (!t) {
      if (allowEmpty) onChange(undefined);
      else setText(value === undefined ? '' : String(value));
      return;
    }
    let v = Number(t.replace(',', '.'));
    if (!Number.isFinite(v)) return setText(value === undefined ? '' : String(value));
    if (int) v = Math.round(v);
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    setText(String(v));
    if (v !== value) onChange(v);
  };
  return (
    <input
      className="cf-num"
      style={{ width }}
      inputMode={int ? 'numeric' : 'decimal'}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      data-testid={testId}
    />
  );
}

export function TextInput({ value, onChange, placeholder, testId, width }: { value: string; onChange: (v: string) => void; placeholder?: string; testId?: string; width?: number | string }) {
  return <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} data-testid={testId} className={width ? undefined : 'cf-text'} style={width ? { width } : undefined} />;
}

/** A year of the calendar. The writer sees and types it as everywhere else; `value` and `onChange` have the calendar's own year. */
export function YearInput({
  eng,
  value,
  onChange,
  allowEmpty,
  width = 80,
  placeholder,
  testId,
}: {
  eng: CalendarEngine;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  allowEmpty?: boolean;
  width?: number;
  placeholder?: string;
  testId?: string;
}) {
  const shown = value === undefined ? '' : yearText(eng, value, false);
  const [text, setText] = useState(shown);
  // also when only the value is another one: the year that becomes year 1 is shown as 1 again, and what was typed must not be applied once more.
  // A layout effect, because leaving the field can follow Enter before any other effect has run
  useLayoutEffect(() => setText(shown), [shown, value]);
  const commit = () => {
    if (text.trim() === shown) return setText(shown);
    if (!text.trim()) return allowEmpty ? onChange(undefined) : setText(shown);
    const own = yearFromField(eng, text);
    if (typeof own !== 'number') return setText(shown);
    setText(yearText(eng, own, false));
    if (own !== value) onChange(own);
  };
  return (
    <input
      className="cf-num"
      style={{ width }}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      data-testid={testId}
    />
  );
}

/** Years of the calendar, separated by commas. */
export function YearsInput({ eng, value, onChange }: { eng: CalendarEngine; value: number[]; onChange: (v: number[]) => void }) {
  const shown = value.map((y) => yearText(eng, y, false)).join(', ');
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    if (text.trim() === shown) return setText(shown);
    const read = (s: string) => {
      const y = s.trim() ? yearFromField(eng, s) : null;
      return typeof y === 'number' ? [y] : [];
    };
    // "3, 5 BC", and also "3 4 5"
    const years = text.split(',').flatMap((s) => (read(s).length ? read(s) : s.split(/\s+/).flatMap(read)));
    onChange(years);
    setText(years.map((y) => yearText(eng, y, false)).join(', '));
  };
  return <input value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />;
}

/** A list typed as text: one entry per line (names) or separated by commas (numbers). */
export function ListInput({
  value,
  onChange,
  numbers,
  placeholder,
  rows = 4,
  testId,
}: {
  value: (string | number)[];
  onChange: (v: any[]) => void;
  numbers?: boolean;
  placeholder?: string;
  rows?: number;
  testId?: string;
}) {
  const join = (v: (string | number)[]) => v.join(numbers ? ', ' : '\n');
  const [text, setText] = useState(join(value));
  useEffect(() => setText(join(value)), [value.join('\u0000')]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    if (numbers) {
      const nums = text
        .split(/[,\s]+/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map(Number)
        .filter((n) => Number.isFinite(n))
        .map(Math.round);
      onChange(nums);
      setText(join(nums));
    } else onChange(text.split('\n').map((x) => x.trim()).filter(Boolean));
  };
  return numbers ? (
    <input value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} data-testid={testId} />
  ) : (
    <textarea rows={rows} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={commit} data-testid={testId} />
  );
}

export function Toggle({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId?: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <span>{label}</span>
    </label>
  );
}

export function Seg<T extends string>({ value, options, onChange, testId }: { value: T; options: [T, string][]; onChange: (v: T) => void; testId?: string }) {
  return (
    <div className="segmented small-seg" data-testid={testId}>
      {options.map(([v, l]) => (
        <button key={v} className={value === v ? 'on' : ''} onClick={() => onChange(v)} type="button">
          {l}
        </button>
      ))}
    </div>
  );
}

/** Up / down / remove buttons for a row in a list. */
export function RowTools({ i, n, onMove, onRemove }: { i: number; n: number; onMove: (from: number, to: number) => void; onRemove: () => void }) {
  return (
    <span className="row-tools">
      <button className="ghost" disabled={i === 0} onClick={() => onMove(i, i - 1)} title="Move up" type="button">
        ↑
      </button>
      <button className="ghost" disabled={i === n - 1} onClick={() => onMove(i, i + 1)} title="Move down" type="button">
        ↓
      </button>
      <button className="ghost danger" onClick={onRemove} title="Remove" type="button">
        ×
      </button>
    </span>
  );
}

export function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/** Year + month (or festival day) + day, written in a calendar, with the result shown. */
export function DatePartsInput({ eng, value, onChange, testId }: { eng: CalendarEngine | null; value: DateParts | undefined; onChange: (v: DateParts | undefined) => void; testId?: string }) {
  const v = value ?? { year: 1, item: 0, day: 1 };
  const items = eng ? eng.itemsOf(eng.phaseOfYear(v.year)) : [];
  const result = eng && value ? eng.toDay(value) : null;
  return (
    <div className="dp" data-testid={testId}>
      {eng ? (
        <YearInput eng={eng} value={value?.year} onChange={(y) => onChange(y === undefined ? undefined : { ...v, year: y })} allowEmpty placeholder="year" width={74} />
      ) : (
        <NumInput value={value?.year} onChange={(y) => onChange(y === undefined ? undefined : { ...v, year: y })} allowEmpty placeholder="year" width={74} />
      )}
      <select value={v.item} onChange={(e) => onChange({ ...v, item: Number(e.target.value) })} disabled={!value}>
        {items.map((it, i) => (
          <option key={it.id} value={i}>
            {it.name}
          </option>
        ))}
      </select>
      <NumInput value={value ? v.day : undefined} onChange={(d) => d !== undefined && onChange({ ...v, day: d })} min={1} width={52} placeholder="day" />
      {value && eng && (
        <span className={`dp-result ${typeof result === 'string' ? 'error' : 'muted'}`}>{typeof result === 'string' ? result : eng.format(result!)}</span>
      )}
    </div>
  );
}
