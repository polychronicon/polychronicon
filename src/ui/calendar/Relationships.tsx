// How two calendars relate: how their years drift against each other, one year of
// one laid over the other, and a concordance table of New Years.

import { useMemo, useState } from 'react';
import type { CalSystem } from '../../core/cal/system';
import type { CalendarDef } from '../../core/cal/types';
import { YearInput } from './fields';

const fmt = (n: number, d = 2) => (Number.isInteger(n) ? String(n) : n.toFixed(d).replace(/0+$/, '').replace(/\.$/, ''));

export function Relationships({ calendars, sys, startA, startB, refDay }: { calendars: CalendarDef[]; sys: CalSystem; startA?: string; startB?: string; refDay: number }) {
  const [a, setA] = useState(startA ?? calendars[0]?.id);
  const [b, setB] = useState(startB && startB !== a ? startB : calendars.find((c) => c.id !== (startA ?? calendars[0]?.id))?.id);
  const ea = sys.engine(a);
  const eb = sys.engine(b);
  const [year, setYear] = useState<number>(() => (ea && ea.ok && !ea.isCount ? ea.yearOf(sys.local(a, refDay)) : 1));
  const [rows, setRows] = useState(20);

  if (calendars.length < 2) return <p className="muted">Add a second calendar to compare them.</p>;
  const picker = (value: string | undefined, set: (v: string) => void, other: string | undefined, testId: string) => (
    <select value={value} onChange={(e) => set(e.target.value)} data-testid={testId}>
      {calendars.map((c) => (
        <option key={c.id} value={c.id} disabled={c.id === other}>
          {c.name}
        </option>
      ))}
    </select>
  );
  const unmatched = [a, b].filter((id) => id && sys.status.get(id) === 'unmatched').map((id) => sys.def(id)!.name);

  return (
    <div className="rel" data-testid="relationships">
      <div className="cf-row">
        {picker(a, setA, b, 'rel-a')}
        <button className="ghost" onClick={() => (setA(b!), setB(a))} type="button" title="Swap">
          ⇄
        </button>
        {picker(b, setB, a, 'rel-b')}
      </div>
      {unmatched.length > 0 && <p className="warn small">{unmatched.join(' and ')} {unmatched.length === 1 ? 'is' : 'are'} not matched yet, so this comparison uses a placeholder alignment.</p>}
      {!ea?.ok || !eb?.ok ? (
        <p className="error small">One of these calendars has errors.</p>
      ) : (
        <>
          <Drift sys={sys} a={a!} b={b!} />
          {!ea.isCount && (
            <>
              <h4>One year side by side</h4>
              <div className="cf-sentence">
                {ea.name} year
                <YearInput id={null} eng={ea} value={year} onChange={(v) => v !== undefined && setYear(v)} width={80} testId="rel-year" />
                <button className="ghost" onClick={() => setYear(year - 1)} type="button">
                  ◀
                </button>
                <button className="ghost" onClick={() => setYear(year + 1)} type="button">
                  ▶
                </button>
                <b>{ea.yearLabelOfYear(year)}</b>
              </div>
              <Strip sys={sys} a={a!} b={b!} year={year} />
              <h4>New Years</h4>
              <div className="cf-sentence">
                <span className="muted small">Rows:</span>
                {[10, 20, 50, 100].map((n) => (
                  <button key={n} className={`ghost ${rows === n ? 'on-btn' : ''}`} onClick={() => setRows(n)} type="button">
                    {n}
                  </button>
                ))}
              </div>
              <Concordance sys={sys} a={a!} b={b!} from={year} rows={rows} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function Drift({ sys, a, b }: { sys: CalSystem; a: string; b: string }) {
  const ea = sys.engine(a)!;
  const eb = sys.engine(b)!;
  if (ea.isCount || eb.isCount) {
    const [cnt, other] = ea.isCount ? [ea, eb] : [eb, ea];
    return (
      <p className="rel-drift" data-testid="rel-drift">
        {cnt.name} counts days without years; {other.isCount ? `${other.name} does too.` : `${other.name} years average ${fmt(other.avgYear, 4)} days.`}
      </p>
    );
  }
  const x = ea.avgYear;
  const y = eb.avgYear;
  const diff = x - y;
  let text: string;
  if (Math.abs(diff) < 1e-9) text = `Both years average ${fmt(x, 4)} days, so ${eb.name}’s New Year stays on the same day of ${ea.name}’s year (apart from leap days).`;
  else {
    const dir = diff > 0 ? 'earlier' : 'later';
    const cycle = x / Math.abs(diff);
    text =
      `${ea.name} years average ${fmt(x, 4)} days and ${eb.name} years ${fmt(y, 4)}. ` +
      `So ${eb.name}’s New Year falls about ${fmt(Math.abs(diff), 2)} days ${dir} in ${ea.name}’s year each year, ` +
      (cycle < 1e7 ? `and comes back round to the same point after about ${fmt(cycle, 1)} years.` : 'and only very slowly drifts.');
  }
  return (
    <p className="rel-drift" data-testid="rel-drift">
      {text}
    </p>
  );
}

function Strip({ sys, a, b, year }: { sys: CalSystem; a: string; b: string; year: number }) {
  const ea = sys.engine(a)!;
  const eb = sys.engine(b)!;
  const data = useMemo(() => {
    const start = sys.abs(a, ea.yearStart(year));
    const end = sys.abs(a, ea.yearStart(year + 1));
    const total = Math.max(1, end - start);
    const top = ea.layout(year).map((l) => ({ name: l.item.name, x: (sys.abs(a, l.start) - start) / total, w: l.length / total, inter: l.item.kind === 'intercalary' }));
    const marks: { x: number; label: string; ny: boolean }[] = [];
    if (eb.isCount) return { top, marks, total };
    const y0 = eb.yearOf(sys.local(b, start));
    for (let y = y0; y <= y0 + 2; y++)
      eb.layout(y).forEach((l, i) => {
        const d = sys.abs(b, l.start);
        if (d >= start && d < end && eb.inUse(l.start)) marks.push({ x: (d - start) / total, label: i === 0 ? `${l.item.name} ${eb.yearLabelOfYear(y)}` : l.item.name, ny: i === 0 });
      });
    return { top, marks, total };
  }, [sys, a, b, ea, eb, year]);
  return (
    <div className="rel-strip" data-testid="rel-strip">
      <div className="rel-row">
        {data.top.map((s, i) => (
          <div key={i} className={`rel-seg ${s.inter ? 'inter' : ''}`} style={{ left: `${s.x * 100}%`, width: `${s.w * 100}%` }} title={s.name}>
            <span>{s.name}</span>
          </div>
        ))}
      </div>
      <div className="rel-marks">
        {data.marks.map((m, i) => (
          <div key={i} className={`rel-mark ${m.ny ? 'ny' : ''} ${m.x > 0.75 ? 'end' : ''}`} style={{ left: `${m.x * 100}%` }} title={m.label}>
            <span>{m.label}</span>
          </div>
        ))}
      </div>
      <div className="rel-legend muted small">
        Top: {ea.name}, {data.total} days. Below: where each month of {eb.name} begins; New Years are highlighted.
      </div>
    </div>
  );
}

function Concordance({ sys, a, b, from, rows }: { sys: CalSystem; a: string; b: string; from: number; rows: number }) {
  const ea = sys.engine(a)!;
  const eb = sys.engine(b)!;
  const list = useMemo(() => {
    const out: { y: number; label: string; inB: string; newYears: string[] }[] = [];
    for (let y = from; y < from + rows; y++) {
      const s = sys.abs(a, ea.yearStart(y));
      const e = sys.abs(a, ea.yearStart(y + 1));
      const newYears: string[] = [];
      if (!eb.isCount) {
        const y0 = eb.yearOf(sys.local(b, s));
        for (let yb = y0; yb <= y0 + 3; yb++) {
          const d = sys.abs(b, eb.yearStart(yb));
          if (d >= s && d < e && eb.inUse(sys.local(b, d))) newYears.push(`${eb.yearLabelOfYear(yb)} on ${sys.format(a, d)}`);
        }
      }
      out.push({ y, label: ea.yearLabelOfYear(y), inB: sys.format(b, s), newYears });
    }
    return out;
  }, [sys, a, b, ea, eb, from, rows]);
  return (
    <table className="cf-table rel-table" data-testid="rel-table">
      <thead>
        <tr>
          <th>{ea.name}</th>
          <th>Its New Year in {eb.name}</th>
          {!eb.isCount && <th>{eb.name} New Year(s) during it</th>}
        </tr>
      </thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.y}>
            <td>{r.label}</td>
            <td>{r.inB}</td>
            {!eb.isCount && <td>{r.newYears.join('; ') || '—'}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
