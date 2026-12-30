import { describe, expect, it } from 'vitest';
import { tagsForLocal } from '../dates';
import { newEntry, newProject, type Project } from '../model';
import { mistakesOf } from '../mistakes';
import { sampleProject } from '../sample';
import { compile } from './engine';
import { checkCalendar } from './checks';
import { CalSystem, systemOf } from './system';
import { standardCalendar, TEMPLATES } from './templates';

const tpl = (id: string) => TEMPLATES.find((t) => t.id === id)!.build();

describe('several calendars', () => {
  it('matches the sample world calendars through a shared event', () => {
    const p = sampleProject();
    const sys = systemOf(p);
    const [ald, elv] = p.calendars;
    expect(sys.status.get(elv.id)).toBe('matched');
    expect(sys.matchStates[0].role).toBe('anchor');
    const pact = Object.values(p.entries).find((e) => e.title === 'The Ember Pact')!;
    const d = sys.entryDate(pact)!;
    expect(d.calendar).toBe(ald.id);
    expect(d.others).toHaveLength(1);
    expect(d.others[0].diff).toBe(0);
    expect(sys.format(elv.id, d.day)).toBe('1 First Leaf 1');
    // the day before is the last day of the elves' reckoning before the pact
    expect(sys.format(elv.id, d.day - 1)).toMatch(/Hush Moon 0$/);
    // both calendars see the Silvermoon new on that day
    expect(sys.engine(ald.id)!.moonPhaseName(ald.moons[0], sys.local(ald.id, d.day))).toBe('new');
    expect(sys.engine(elv.id)!.moonPhaseName(elv.moons[0], sys.local(elv.id, d.day))).toBe('new');
  });

  it('places entries dated only in another calendar', () => {
    let p = sampleProject();
    const elv = p.calendars[1];
    const e = newEntry('Elven feast');
    e.tags = [
      { type: 'era', value: 'SP', calendar: elv.id },
      { type: 'year', value: '3', calendar: elv.id },
      { type: 'month', value: 'Bud Moon', calendar: elv.id },
      { type: 'day', value: '10', calendar: elv.id },
    ];
    p = { ...p, entries: { ...p.entries, [e.id]: e } };
    const sys = systemOf(p);
    const d = sys.entryDate(e)!;
    expect(d.calendar).toBe(elv.id);
    expect(sys.format(elv.id, d.day)).toBe('10 Bud Moon 3');
    expect(sys.format(p.calendars[0].id, d.day)).toMatch(/^\d+ [A-Z]\w+ 2952$/); // in the Age of Embers
  });

  it('uses extra matches as checks and reports disagreements', () => {
    const a = standardCalendar();
    const b = tpl('thirty');
    const c = tpl('tabular-lunar');
    const sys = new CalSystem(
      [a, b, c],
      [
        { id: 'm1', a: a.id, b: b.id, kind: 'dates', aDate: { year: 2000, item: 0, day: 1 }, bDate: { year: 10, item: 0, day: 1 } },
        { id: 'm2', a: b.id, b: c.id, kind: 'dates', aDate: { year: 10, item: 0, day: 1 }, bDate: { year: 1, item: 0, day: 1 } },
        { id: 'm3', a: a.id, b: c.id, kind: 'dates', aDate: { year: 2000, item: 0, day: 1 }, bDate: { year: 1, item: 0, day: 4 } },
      ],
      {},
    );
    expect(sys.status.get(b.id)).toBe('matched');
    expect(sys.status.get(c.id)).toBe('matched');
    expect(sys.matchStates.map((m) => m.role)).toEqual(['anchor', 'anchor', 'check']);
    expect(sys.matchStates[2].ok).toBe(false);
    expect(sys.matchStates[2].diff).toBe(3);
    const day = sys.abs(a.id, compile(a).toDay({ year: 2000, item: 0, day: 1 }) as number);
    expect(sys.format(b.id, day)).toBe('1 Month 1 X');
  });

  it('leaves unmatched calendars at offset 0 and flags them', () => {
    const p: Project = newProject('x');
    const extra = tpl('julian');
    const sys = new CalSystem([...p.calendars, extra], [], {});
    expect(sys.status.get(extra.id)).toBe('unmatched');
    expect(sys.epoch.get(extra.id)).toBe(0);
  });

  it('writes dates back as tags that resolve to the same day, in every template', () => {
    for (const t of TEMPLATES) {
      const def = t.build();
      const eng = compile(def);
      const sys = new CalSystem([def], [], {});
      for (const local of [-12345, -400, 0, 17, 999, 54321]) {
        const tags = tagsForLocal(eng, local, 'day');
        const r = sys.resolve(tags);
        expect(r.dates[0].problems, `${t.id} ${local}`).toEqual([]);
        expect(Math.floor(r.date!.day), `${t.id} ${local} ${JSON.stringify(tags)}`).toBe(local);
      }
    }
  });

  it('every template passes its own checks', () => {
    for (const t of TEMPLATES) {
      const r = checkCalendar(t.build(), 2000);
      expect(r.errors, t.id).toEqual([]);
    }
  });
});

describe('applying calendar edits', () => {
  it('changing the main calendar keeps every date and card where it was', async () => {
    const { applyCalendars } = await import('./projectOps');
    const p = sampleProject();
    const before = systemOf(p);
    const [ald, elv] = p.calendars;
    const anyId = Object.keys(p.entries)[0];
    p.manual = { [anyId]: { tDay: 1000, lane: 2 } };
    const { project, report } = applyCalendars(p, [elv, ald], p.matches);
    const after = systemOf(project);
    expect(report.lostDates).toEqual([]);
    expect(report.backwards).toBe(0);
    const shift = before.epoch.get(elv.id)!;
    for (const e of Object.values(p.entries)) {
      const a = before.entryDate(e);
      const b = after.entryDate(project.entries[e.id]);
      if (!a) continue;
      expect(after.format(ald.id, b!.day)).toBe(before.format(ald.id, a.day));
      expect(b!.day).toBe(a.day - shift);
    }
    expect(project.manual[anyId].tDay).toBe(1000 - shift);
    // dates once written without a calendar now name the old main calendar
    const crown = Object.values(project.entries).find((e) => e.title === 'The First Crown')!;
    expect(crown.tags.filter((t) => t.type === 'year')[0].calendar).toBe(ald.id);
  });

  it('deleting a calendar converts dates written only in it', async () => {
    const { applyCalendars } = await import('./projectOps');
    let p = sampleProject();
    const [ald, elv] = p.calendars;
    const e = newEntry('Elven only');
    e.tags = [
      { type: 'era', value: 'SP', calendar: elv.id },
      { type: 'year', value: '2', calendar: elv.id },
      { type: 'month', value: 'Bud Moon', calendar: elv.id },
      { type: 'day', value: '4', calendar: elv.id },
    ];
    p = { ...p, entries: { ...p.entries, [e.id]: e } };
    const day = systemOf(p).entryDate(e)!.day;
    const { project, report } = applyCalendars(p, [ald], []);
    expect(report.converted).toContain(e.id);
    const after = systemOf(project);
    expect(after.entryDate(project.entries[e.id])!.day).toBe(day);
    expect(project.entries[e.id].tags.every((t) => !t.calendar)).toBe(true);
    // the Ember Pact keeps its Aldmoor date and drops the elven one
    const pact = Object.values(project.entries).find((x) => x.title === 'The Ember Pact')!;
    expect(pact.tags.some((t) => t.calendar)).toBe(false);
    expect(project.matches).toEqual([]);
  });
});

describe('which date places the card', () => {
  const sample = () => {
    const p = sampleProject();
    const [ald, elv] = p.calendars;
    const pact = Object.values(p.entries).find((e) => e.title === 'The Ember Pact')!;
    return { p, ald, elv, pact };
  };
  /** the sample with another day in the main date of the Ember Pact, through which the calendars are matched */
  const withDay = (value: string) => {
    const { p, ald, elv, pact } = sample();
    const e = { ...pact, tags: pact.tags.map((t) => (t.type === 'day' && !t.calendar ? { ...t, value } : t)) };
    return { p: { ...p, entries: { ...p.entries, [e.id]: e } }, ald, elv, pact: e };
  };
  const byDay = (ald: string, elv: string) => ({ id: 'm', a: ald, b: elv, kind: 'dates' as const, aDate: { year: -51, item: 2, day: 1 }, bDate: { year: 1, item: 0, day: 1 } });

  it('a date in a matched calendar goes first, also when only a part of it can be read', () => {
    const { p, ald, elv, pact } = withDay('99');
    const sys = systemOf(p);
    expect(sys.status.get(elv.id)).toBe('unmatched');
    const d = sys.entryDate(pact)!;
    expect([d.calendar, d.label, d.precision, sys.format(ald.id, d.day, d.precision)]).toEqual([ald.id, '99 Highsun 2950', 'month', 'Highsun 2950']);
    // the other date can be read, and stays with the entry
    expect(d.others.map((o) => [o.calendar, o.label])).toEqual([[elv.id, '1 First Leaf 1']]);
    const found = mistakesOf(p);
    expect(found.map((m) => m.kind).sort()).toEqual(['date', 'match']);
    expect(found.find((m) => m.kind === 'date')!.reason).toMatch(/ The card stands at Highsun 2950\.$/);
  });

  it('a whole date in a matched calendar goes before one of which only a part can be read', () => {
    const { p, ald, elv, pact } = withDay('99');
    const sys = systemOf({ ...p, matches: [byDay(ald.id, elv.id)] });
    expect(sys.status.get(elv.id)).toBe('matched');
    const d = sys.entryDate(pact)!;
    expect([d.calendar, d.label, d.others]).toEqual([elv.id, '1 First Leaf 1', []]);
  });

  it('an entry with only a date in a calendar that is not matched is placed by it', () => {
    const { p, elv, pact } = sample();
    const tags = pact.tags.filter((t) => t.calendar === elv.id);
    const d = systemOf({ ...p, matches: [] }).resolve(tags).date!;
    expect([d.calendar, d.label, d.precision]).toEqual([elv.id, '1 First Leaf 1', 'day']);
  });

  it('of two dates that can be read the first places the card, matched or not', () => {
    for (const value of [true, false]) {
      const { p, ald, elv, pact } = sample();
      const d = systemOf(value ? p : { ...p, matches: [] }).entryDate(pact)!;
      expect([d.calendar, d.others.map((o) => o.calendar)]).toEqual([ald.id, [elv.id]]);
    }
  });
});
