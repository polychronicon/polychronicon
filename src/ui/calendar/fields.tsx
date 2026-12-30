// Small form controls for the calendar editor. Number and list inputs keep their own text while you type and only apply a value when it makes
// sense (on blur or Enter). Otherwise what was typed stays in them, see kept.tsx.

import type { ReactNode } from 'react';
import type { CalendarEngine } from '../../core/cal/engine';
import type { DateParts } from '../../core/cal/types';
import { yearFromField, yearText } from '../../core/dates';
import { useTyped } from './kept';

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`cf-field ${wide ? 'wide' : ''}`}>
      <span className="cf-label">{label}</span>
      {children}
      {hint && <span className="cf-hint">{hint}</span>}
    </label>
  );
}

/** Why a text is no number for a field; the number when it is one. */
export function readNumber(text: string, { int = true, min, max }: { int?: boolean; min?: number; max?: number }): number | string {
  const t = text.trim();
  const n = Number(t.replace(',', '.'));
  if (!t || !Number.isFinite(n)) return `“${t}” is not a number.`;
  if (int && !Number.isInteger(n)) return `“${t}” is not a whole number.`;
  if (min !== undefined && n < min) return `“${t}” is too low: the lowest is ${min}.`;
  if (max !== undefined && n > max) return `“${t}” is too high: the highest is ${max}.`;
  return n;
}

export function NumInput({
  id,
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
  /** see `useTyped` */
  id: string | null;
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
  const field = useTyped(id, value === undefined ? '' : String(value), (text) => {
    if (!text.trim()) return allowEmpty && onChange(undefined), null;
    const v = readNumber(text, { int, min, max });
    if (typeof v === 'string') return v;
    if (v !== value) onChange(v);
    return null;
  });
  return (
    <>
      <input
        className="cf-num"
        style={{ width }}
        inputMode={int ? 'numeric' : 'decimal'}
        value={field.value}
        placeholder={placeholder}
        onChange={field.onChange}
        onBlur={field.commit}
        onKeyDown={(e) => e.key === 'Enter' && field.commit()}
        data-testid={testId}
      />
      {field.note}
    </>
  );
}

export function TextInput({ value, onChange, placeholder, testId, width }: { value: string; onChange: (v: string) => void; placeholder?: string; testId?: string; width?: number | string }) {
  return <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} data-testid={testId} className={width ? undefined : 'cf-text'} style={width ? { width } : undefined} />;
}

/** Why a text is no year of the calendar; the calendar's own year when it is one. */
function readYear(eng: CalendarEngine, text: string): number | string {
  const own = yearFromField(eng, text);
  return own === null ? `“${text.trim()}” is not a year.` : typeof own === 'number' ? own : own.error;
}

/** A year of the calendar. The writer sees and types it as everywhere else; `value` and `onChange` have the calendar's own year. */
export function YearInput({
  id,
  eng,
  value,
  onChange,
  allowEmpty,
  width = 80,
  placeholder,
  testId,
}: {
  /** see `useTyped` */
  id: string | null;
  eng: CalendarEngine;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  allowEmpty?: boolean;
  width?: number;
  placeholder?: string;
  testId?: string;
}) {
  const field = useTyped(id, value === undefined ? '' : yearText(eng, value, false), (text) => {
    if (!text.trim()) return allowEmpty && onChange(undefined), null;
    const own = readYear(eng, text);
    if (typeof own === 'string') return own;
    if (own !== value) onChange(own);
    return null;
  });
  return (
    <>
      <input
        className="cf-num"
        style={{ width }}
        value={field.value}
        placeholder={placeholder}
        onChange={field.onChange}
        onBlur={field.commit}
        onKeyDown={(e) => e.key === 'Enter' && field.commit()}
        data-testid={testId}
      />
      {field.note}
    </>
  );
}

/** Years of the calendar, separated by commas. */
export function YearsInput({ id, eng, value, onChange, testId }: { id: string; eng: CalendarEngine; value: number[]; onChange: (v: number[]) => void; testId?: string }) {
  const field = useTyped(
    id,
    value.map((y) => yearText(eng, y, false)).join(', '),
    (text) => {
      // "3, 5 BC", and also "3 4 5"
      const read = text
        .split(',')
        .filter((s) => s.trim())
        .flatMap((s): (number | string)[] => {
          const y = readYear(eng, s);
          if (typeof y === 'number') return [y];
          const parts = s.trim().split(/\s+/).map((x) => readYear(eng, x));
          return parts.every((x) => typeof x === 'number') ? parts : [y];
        });
      const wrong = read.find((y) => typeof y === 'string');
      if (wrong !== undefined) return wrong as string;
      onChange(read as number[]);
      return null;
    },
    value.length > 1,
  );
  return (
    <>
      <input value={field.value} onChange={field.onChange} onBlur={field.commit} onKeyDown={(e) => e.key === 'Enter' && field.commit()} data-testid={testId} />
      {field.note}
    </>
  );
}

/** A list typed as text: one entry per line (names) or separated by commas (numbers). */
export function ListInput({
  id,
  value,
  onChange,
  numbers,
  check,
  placeholder,
  rows = 4,
  testId,
}: {
  /** see `useTyped` */
  id: string;
  value: (string | number)[];
  onChange: (v: any[]) => void;
  numbers?: boolean;
  /** why a line can't be used */
  check?: (line: string, i: number) => string | null;
  placeholder?: string;
  rows?: number;
  testId?: string;
}) {
  const field = useTyped(
    id,
    value.join(numbers ? ', ' : '\n'),
    (text) => {
      if (!numbers) {
        const lines = text.split('\n').map((x) => x.trim()).filter(Boolean);
        const wrong = check && lines.map(check).find(Boolean);
        if (wrong) return wrong;
        onChange(lines);
        return null;
      }
      const read = text.split(/[,\s]+/).filter(Boolean).map((x) => readNumber(x, {}));
      const wrong = read.find((n) => typeof n === 'string');
      if (wrong !== undefined) return wrong as string;
      onChange(read);
      return null;
    },
    value.length > 1,
  );
  return (
    <>
      {numbers ? (
        <input value={field.value} placeholder={placeholder} onChange={field.onChange} onBlur={field.commit} onKeyDown={(e) => e.key === 'Enter' && field.commit()} data-testid={testId} />
      ) : (
        <textarea rows={rows} value={field.value} placeholder={placeholder} onChange={field.onChange} onBlur={field.commit} data-testid={testId} />
      )}
      {field.note}
    </>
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
export function DatePartsInput({ id, eng, value, onChange, testId }: { id: string; eng: CalendarEngine | null; value: DateParts | undefined; onChange: (v: DateParts | undefined) => void; testId?: string }) {
  const v = value ?? { year: 1, item: 0, day: 1 };
  const items = eng ? eng.itemsOf(eng.phaseOfYear(v.year)) : [];
  const result = eng && value ? eng.toDay(value) : null;
  return (
    <div className="dp" data-testid={testId}>
      {eng ? (
        <YearInput id={`${id} year`} eng={eng} value={value?.year} onChange={(y) => onChange(y === undefined ? undefined : { ...v, year: y })} allowEmpty placeholder="year" width={74} />
      ) : (
        <NumInput id={`${id} year`} value={value?.year} onChange={(y) => onChange(y === undefined ? undefined : { ...v, year: y })} allowEmpty placeholder="year" width={74} />
      )}
      <select value={v.item} onChange={(e) => onChange({ ...v, item: Number(e.target.value) })} disabled={!value}>
        {items.map((it, i) => (
          <option key={it.id} value={i}>
            {it.name}
          </option>
        ))}
      </select>
      <NumInput id={`${id} day`} value={value ? v.day : undefined} onChange={(d) => d !== undefined && onChange({ ...v, day: d })} min={1} width={52} placeholder="day" />
      {value && eng && (
        <span className={`dp-result ${typeof result === 'string' ? 'error' : 'muted'}`}>{typeof result === 'string' ? result : eng.format(result!)}</span>
      )}
    </div>
  );
}
