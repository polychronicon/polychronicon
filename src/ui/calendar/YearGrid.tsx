// A live picture of one year: months as weekday grids, days outside months marked,
// festivals, new and full moons, and which leap rules apply.

import type { CalendarEngine, PhasedLayoutItem } from '../../core/cal/engine';

export function YearGrid({ eng, year }: { eng: CalendarEngine; year: number }) {
  if (!eng.ok) return <p className="error small">Fix the errors to see a preview.</p>;
  if (eng.isCount) return <CountPreview eng={eng} start={year} />;
  const lay = eng.layout(year);
  const rules = eng.rulesFiring(year);
  const len = eng.yearLength(year);
  return (
    <div className="yg" data-testid="year-grid">
      <div className="yg-head">
        <b>{eng.yearLabelOfYear(year)}</b> · {len} days{rules.length ? ` · ${rules.join(', ')}` : ''}
      </div>
      <div className="yg-months">
        {lay.map((l, i) => (
          <MonthBlock key={`${l.index}-${l.phase}-${i}`} eng={eng} l={l} prevGroup={lay[i - 1]?.item.group} />
        ))}
      </div>
      {eng.def.moons.length > 0 && (
        <div className="yg-legend muted small">
          {eng.def.moons.map((m) => (
            <span key={m.id}>
              <i style={{ background: m.color ?? '#ddd' }} /> {m.name} new ● full ○
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function MonthBlock({ eng, l, prevGroup }: { eng: CalendarEngine; l: PhasedLayoutItem; prevGroup?: string }) {
  const W = eng.def.week;
  const ownWeek = l.item.week?.length ?? 0;
  const wl = ownWeek || W.names.length || W.length;
  const first = eng.weekday(l.start);
  const gridded = wl > 0 && wl <= 14 && first !== null;
  const cols = gridded ? wl : Math.min(10, Math.max(1, l.length));
  const lead = gridded ? first!.index : 0;
  const names = ownWeek ? l.item.week! : W.names;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(<span key={`b${i}`} className="yg-blank" />);
  for (let i = 0; i < l.length; i++) {
    const n = l.start + i;
    const fests = eng.festivalsOn(n);
    const moons = eng.def.moons
      .map((m) => ({ m, p: eng.moonEvent(m, n) }))
      .filter((x) => x.p !== null);
    cells.push(
      <span
        key={i}
        className={`yg-day ${fests.length ? 'fest' : ''}`}
        style={fests[0]?.color ? { borderColor: fests[0].color } : undefined}
        title={[eng.format(n), ...fests.map((f) => f.name), ...moons.map((x) => `${x.m.name} ${x.p}`)].join(' · ')}
      >
        {l.firstDay + i}
        {moons.map((x) => (
          <i key={x.m.id} className={`yg-moon ${x.p}`} style={{ color: x.m.color ?? '#ddd' }}>
            {x.p === 'new' ? '●' : '○'}
          </i>
        ))}
      </span>,
    );
  }
  return (
    <div className={`yg-month ${l.item.kind === 'intercalary' ? 'intercalary' : ''}`} style={l.item.color ? { borderTopColor: l.item.color } : undefined}>
      {l.item.group && l.item.group !== prevGroup && <div className="yg-group">{l.item.group}</div>}
      <div className="yg-name">
        {l.item.name} <span className="muted">{l.length}</span>
      </div>
      {gridded && (
        <div className="yg-grid yg-wd" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {Array.from({ length: wl }, (_, i) => (
            <span key={i}>{(names[i] ?? String(i + 1)).slice(0, 2)}</span>
          ))}
        </div>
      )}
      <div className="yg-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {cells}
      </div>
      {!gridded && l.item.kind === 'intercalary' && !l.item.inWeek && wl > 0 && <div className="muted tiny">outside the week</div>}
    </div>
  );
}

function CountPreview({ eng, start }: { eng: CalendarEngine; start: number }) {
  const units = eng.def.structure.units ?? [];
  const days = eng.phases[0].engine.unitDays;
  const base = Math.max(0, start) * (days[Math.min(2, days.length - 1)] ?? 1);
  const rows = Array.from({ length: 14 }, (_, i) => base + i);
  return (
    <div className="yg" data-testid="year-grid">
      <div className="yg-head">
        <b>Running count</b> · {units.map((u, i) => `${u.name} = ${days[i]?.toLocaleString('en')} d`).join(' · ')}
      </div>
      <table className="cf-table">
        <thead>
          <tr>
            <th>Count</th>
            {eng.def.week.length > 0 && <th>Weekday</th>}
            {eng.def.cycles.map((c) => (
              <th key={c.id}>{c.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((n) => (
            <tr key={n}>
              <td>{eng.countDigits(n).join('.')}</td>
              {eng.def.week.length > 0 && <td>{eng.weekday(n)?.name}</td>}
              {eng.def.cycles.map((c) => (
                <td key={c.id}>{eng.cycleValue(c, n)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
