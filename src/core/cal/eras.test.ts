import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { copyEntries, parseClip, pasteClip, serializeClip } from '../clipboard';
import { detailsThatDiffer, sameContent } from '../conflicts';
import { ownDate, resolveLocal, tagsForLocal, yearFromField, yearTag, yearText, yearToField } from '../dates';
import { openProject, parseEntry, parseProject, savedByOlderVersion, serializeEntry, serializeProject } from '../format';
import { type Entry, FORMAT_VERSION, newEntry, newProject, type Project, type Tag } from '../model';
import { differencesBetween, restoreSome, textOf } from '../restore';
import { numbers } from '../testTimeline';
import { checkCalendar } from './checks';
import { compile } from './engine';
import { applyCalendars } from './projectOps';
import { CalSystem, systemOf } from './system';
import { blankDef, duplicateDef, era, month } from './templates';
import type { CalendarDef } from './types';

/**
 * Dates as version 1.0.1 read them, recorded with its code before eras changed: every template, and random calendars, with eras that
 * count up, down, by anniversary and from the middle of a year, with and without a year 0. Each date is era, year, month, day and the
 * day on which it stands (null: it can't be read). Never make this file anew with later code: it would prove nothing.
 */
const recorded: { def: CalendarDef; dates: (string | number | null)[][] }[] = JSON.parse(readFileSync('src/core/cal/dates-1.0.1.json', 'utf8'));

const tagsOf = (row: (string | number | null)[]): Tag[] =>
  (row.length === 2 ? ['count'] : ['era', 'year', 'month', 'day']).flatMap((type, i) => (row[i] === '' ? [] : [{ type, value: String(row[i]) }]));

const entry = (id: string, tags: Tag[]): Entry => ({ ...newEntry(id), id, created: '2026-01-01T00:00:00.000Z', updated: '2026-01-01T00:00:00.000Z', tags });
const projectWith = (def: CalendarDef, dates: Tag[][]): Project => ({
  ...newProject('T'),
  calendars: [def],
  view: { ...newProject('T').view, calendar: def.id },
  entries: Object.fromEntries(dates.map((tags, i) => [`e${i}`, entry(`e${i}`, tags)])),
});
/** null: a part of it can't be read */
const wholeDaysOf = (p: Project) =>
  Object.fromEntries(Object.values(p.entries).map((e) => [e.id, systemOf(p).resolve(e.tags).dates.some((d) => d.problems.length) ? null : (systemOf(p).entryDate(e)?.day ?? null)]));
const daysOf = (p: Project) => Object.fromEntries(Object.values(p.entries).map((e) => [e.id, systemOf(p).entryDate(e)?.day ?? null]));
/** a project as version 1.0.1 left it on the disk */
const oldFiles = (def: CalendarDef, dates: Tag[][]) => {
  const files = serializeProject(projectWith(def, dates));
  for (const k of ['project.json', 'timeline.json']) files[k] = files[k].replace('"version": 3', '"version": 2');
  return files;
};

/** Age of Embers from own year -3000, Age of Men from own year 0 */
function aldmoor(change: Partial<CalendarDef> = {}): CalendarDef {
  const c = blankDef('Aldmoor', 'solar', { mode: 'year', items: [month('Thaw', 30), month('Highsun', 30), month('Frost', 30)], rules: [] });
  return { ...c, eras: [era('Age of Embers', 'AE', -3000), era('Age of Men', 'AM', 0)], ...change };
}
const old = (e: string, year: number | string, ...rest: string[]): Tag[] => [
  { type: 'era', value: e },
  { type: 'year', value: String(year) },
  ...rest.map((value, i) => ({ type: ['month', 'day'][i], value })),
];
const change = (p: Project, fn: (c: CalendarDef) => void): Project => {
  const c = structuredClone(p.calendars[0]);
  fn(c);
  return applyCalendars(p, [c], []).project;
};
const label = (p: Project, id = 'e0') => systemOf(p).entryDate(p.entries[id])?.label;

describe('dates of a project from version 1.0.1', () => {
  it('all stand on the same day', () => {
    expect(recorded.flatMap((x) => x.dates)).toHaveLength(7390);
    for (const { def, dates } of recorded) {
      const p = parseProject(oldFiles(def, dates.map(tagsOf)));
      expect(wholeDaysOf(p), def.name).toEqual(Object.fromEntries(dates.map((d, i) => [`e${i}`, d.at(-1)])));
    }
  });

  it('no file changes by opening, apart from the version', () => {
    for (const { def, dates } of recorded) {
      const files = oldFiles(def, dates.map(tagsOf));
      expect(JSON.parse(files['project.json']).calendars[0]).toEqual(def);
      const { project, known } = openProject(files);
      expect(savedByOlderVersion(known)).toBe(true); // so that opening writes nothing
      const now = serializeProject(project);
      expect(savedByOlderVersion(now)).toBe(false);
      // and the places that auto-arrange gave, with the setting that says that it is off now
      const rest = (k: string, text: string) => {
        if (!k.endsWith('.json')) return text;
        const { manual: _, version: __, view, ...all } = JSON.parse(text);
        const { autoLayout: ___, ...looks } = view ?? {};
        return JSON.stringify({ ...all, looks });
      };
      for (const [k, text] of Object.entries(now)) expect(rest(k, text), k).toBe(rest(k, files[k]));
    }
  });

  it('no change of eras or of year 1 moves them, also when an old version of an entry comes back', () => {
    const rnd = numbers(3);
    let done = 0;
    for (const { def, dates } of recorded) {
      if (def.structure.mode === 'count') continue;
      const before = projectWith(def, dates.map(tagsOf));
      const days = daysOf(before);
      let p = before;
      for (let k = 0; k < 6; k++) {
        p = change(p, (c) => {
          const e = c.eras[rnd(c.eras.length || 1)];
          const kind = rnd(9);
          if (!e || kind === 0) c.eras.push(era(`New ${k}`, `N${k}`, rnd(700) - 350, rnd(2) ? { end: { year: rnd(400) } } : {}));
          else if (kind === 1) c.eras.splice(c.eras.indexOf(e), 1);
          else if (kind === 2) e.start = { year: rnd(700) - 350 };
          else if (kind === 3) e.firstYear += 1 + rnd(9);
          else if (kind === 4) e.direction = e.direction === 'up' ? 'down' : 'up';
          else if (kind === 5) e.name = `Renamed ${k}`;
          else if (kind === 6) e.end = rnd(2) ? 'never' : { year: rnd(700) - 350 };
          else if (kind === 7) c.yearOne = rnd(2000) - 1000;
          else c.eras.reverse();
          done++;
        });
        expect(daysOf(p), `${def.name} ${k}`).toEqual(days);
      }
      expect(daysOf({ ...p, entries: before.entries }), `${def.name}, entries of before`).toEqual(days);
      expect(daysOf(parseProject(serializeProject(p))), `${def.name}, opened again`).toEqual(days);
    }
    expect(done).toBeGreaterThan(400);
  });

  it('an era that gets only an end does not change the years of the one before it', () => {
    const c = aldmoor({ eras: [era('Before', 'B', null, { direction: 'down' }), era('After', 'A', 100)] });
    const p = projectWith(c, [old('Before', 5)]);
    const next = change(p, (d) => (d.eras[0].end = { year: 50 }));
    expect(next.calendars[0].erasAtFirst).toBeUndefined();
    expect(daysOf(next)).toEqual(daysOf(p));
  });
});

describe('years as the writer sees them', () => {
  it('count on through all eras, from the year that the writer calls 1', () => {
    const p = projectWith(aldmoor(), [old('Age of Men', 412, 'Highsun', '14'), [{ type: 'year', value: '411' }]]);
    expect(label(p)).toBe('14 Highsun 411');
    const next = change(p, (c) => (c.yearOne = -3000));
    expect(label(next)).toBe('14 Highsun 3412');
    expect(label(next, 'e1')).toBe('3412');
    expect(next.entries).toEqual(p.entries);
    expect(daysOf(next)).toEqual(daysOf(p));
    const cal = systemOf(next).engine(undefined)!;
    expect(yearToField(cal, next.entries.e0.tags)).toBe('3412');
    expect(yearTag(cal, '3412', 'Age of Men')).toEqual({ type: 'year', value: '411', era: 'Age of Men' });
  });

  it('go from 1 BC to 1 without a year 0, also after year 1 was chosen', () => {
    const c = aldmoor({ yearZero: false, beforeLabel: 'BC', eras: [] });
    const cal = compile(c);
    expect([2, 1, 0, -1, -4].map((y) => cal.yearLabelOfYear(y))).toEqual(['2', '1', '1 BC', '2 BC', '5 BC']);
    expect(['5 BC', 'bc 5', '-5', '1', 'V BC'].map((s) => yearFromField(cal, s))).toEqual([-4, -4, -4, 1, -4]);
    expect(yearFromField(cal, '0')).toEqual({ error: 'Aldmoor has no year 0.' });
    expect(yearFromField(cal, '0 BC')).toEqual({ error: 'Years BC start at 1.' });
    expect(yearFromField(cal, 'soon')).toBeNull();
    const later = compile({ ...c, yearOne: 100 });
    expect([100, 99].map((y) => later.yearLabelOfYear(y))).toEqual(['1', '1 BC']);
    // in the file: -1 for 1 BC when the calendar had no eras at first, and 0 when it had
    expect(yearTag(cal, '1 BC')).toMatchObject({ value: '-1' });
    expect(yearTag(compile({ ...c, eras: [era('X', '', 5)], erasAtFirst: [] }), '1 BC')).toMatchObject({ value: '-1' });
    expect(yearTag(compile({ ...c, eras: [], erasAtFirst: [era('X', '', 5)] }), '1 BC')).toMatchObject({ value: '0' });
  });

  it('come back as they were typed, in every calendar', () => {
    const rnd = numbers(9);
    for (const { def } of recorded) {
      if (def.structure.mode === 'count') continue;
      for (const yearStyle of ['number', 'roman', 'name'] as const) {
        const cal = compile({ ...def, yearStyle, yearOne: rnd(400) - 200 });
        for (let k = 0; k < 20; k++) {
          const own = rnd(600) - 300;
          const text = yearText(cal, own);
          expect(yearFromField(cal, text), `${def.name} ${yearStyle} ${text}`).toBe(own);
          const tags = [yearTag(cal, text) as Tag];
          expect(ownDate(cal, tags)?.year).toBe(own);
          expect(yearToField(cal, tags)).toBe(text);
        }
      }
    }
  });

  it('of a date that the app writes are in the new form', () => {
    const cal = compile(aldmoor());
    expect(tagsForLocal(cal, cal.yearStart(411) + 43, 'day')).toEqual([{ type: 'year', value: '411' }, { type: 'month', value: 'Highsun' }, { type: 'day', value: '14' }]);
  });

  it('"5 BC" in the form of 1.0.1 follows year 1, and stays when the word for BC changes or goes', () => {
    const p = projectWith(aldmoor({ yearZero: false, beforeLabel: 'BC' }), [old('BC', 5)]);
    expect(label(p)).toBe('5 BC');
    expect(label(change(p, (c) => (c.yearOne = -3000)))).toBe('2997');
    for (const word of ['before', '']) {
      const next = change(p, (c) => (c.beforeLabel = word));
      expect(daysOf(next)).toEqual(daysOf(p));
      expect(next.entries.e0.tags).toEqual([{ type: 'year', value: '-4' }]);
    }
  });
});

describe('when eras run', () => {
  const war = () => era('Great War', 'GW', 100, { end: { year: 110 } });
  const men = () => era('Age of Men', 'AM', 0, { end: 'never' });

  it('several at a time; the one that started last is the era of a day', () => {
    const cal = compile(aldmoor({ eras: [men(), war()] }));
    expect([-1, 50, 100, 110, 111].map((y) => cal.eraAt(cal.yearStart(y))?.name)).toEqual([undefined, 'Age of Men', 'Great War', 'Great War', 'Age of Men']);
    expect(cal.eraAt(cal.yearStart(111) - 1)?.name).toBe('Great War');
    // without "never", the age ends when the war begins, and nothing runs after the war
    const cut = compile(aldmoor({ eras: [era('Age of Men', 'AM', 0), war()] }));
    expect(cut.yearOf(cut.eraRanges[0].last)).toBe(99);
    expect(cut.eraAt(cut.yearStart(111))).toBeNull();
  });

  it('two that start on one day do not end each other, and the lower one in the list counts', () => {
    const cal = compile(aldmoor({ eras: [era('Age', '', 5), era('Reign', '', 5), era('Next', '', 20)] }));
    expect(cal.eraRanges.map((r) => cal.yearOf(r.last))).toEqual([19, 19, Infinity].map((y) => (y === Infinity ? cal.yearOf(Infinity) : y)));
    expect(cal.eraAt(cal.yearStart(6))?.name).toBe('Reign');
    expect(checkCalendar(aldmoor({ eras: [era('Age', '', 5), era('Reign', '', 5)] })).errors).toEqual([]);
  });

  it('an end can be a year, a month or a day, and an era that counts down ends its count there', () => {
    const last = (end: { year: number; item?: number; day?: number }) => {
      const cal = compile(aldmoor({ eras: [era('X', 'X', 5, { end, direction: 'down' })] }));
      return [cal.eraRanges[0].last - cal.yearStart(9), cal.eraYearLabel(cal.def.eras[0], cal.yearStart(7))];
    };
    expect(last({ year: 9 })).toEqual([89, '3 X']);
    expect(last({ year: 9, item: 0 })).toEqual([29, '3 X']);
    expect(last({ year: 9, item: 1, day: 4 })).toEqual([33, '3 X']);
  });

  it('time without an era is a mistake only when the calendar says so, and never before the first one', () => {
    const eras = [war(), era('Peace', 'P', 120, { end: { year: 125, item: 0, day: 3 } }), era('Third', 'T', 126, { end: 'never' })];
    expect(checkCalendar(aldmoor({ eras })).warnings).toEqual([]);
    const { warnings, errors } = checkCalendar(aldmoor({ eras, eraGaps: false, yearOne: -2999 }));
    expect(errors).toEqual([]);
    expect(warnings).toEqual(['The years 3111 to 3119 have no era.', 'The time from 4 Thaw 3125 to 30 Frost 3125 has no era.']);
    expect(checkCalendar(aldmoor({ eras: [war()], eraGaps: false })).warnings).toEqual(['The years from 111 on have no era.']);
    expect(checkCalendar(aldmoor({ eras: [men(), war()], eraGaps: false })).warnings).toEqual([]);
  });

  it('the checks name an era that ends before it starts, two with one name, and one that counts down without an end', () => {
    const { warnings, errors } = checkCalendar(aldmoor({ eras: [era('X', '', 50, { end: { year: 40 } }), era('x', '', 60, { direction: 'down' })] }));
    expect(warnings).toEqual(['"X" ends before it starts.', '2 eras are called "x", so choosing that name for a date is ambiguous.']);
    expect(errors).toEqual(['"x" counts down, so it has to end: on a date, or because another era follows it.']);
  });
});

describe('the era beside a date', () => {
  const eras = [era('Age of Men', 'AM', 0, { end: 'never' }), era('Great War', 'GW', 100, { start: { year: 100, item: 1, day: 1 }, end: { year: 110 } })];
  const year = (value: number, chosen?: string): Tag[] => [{ type: 'year', value: String(value), ...(chosen ? { era: chosen } : {}) }];
  const shown = (tags: Tag[], more: Partial<CalendarDef>) => label(projectWith(aldmoor({ eras, ...more }), [tags]));

  it('shows as the calendar says, by date or as chosen', () => {
    expect(shown(year(105), {})).toBe('105');
    expect(shown(year(105), { eraInDates: 'year' })).toBe('105 (6 GW)');
    expect(shown(year(105), { eraInDates: 'name' })).toBe('105, Great War');
    expect(shown(year(105, 'Age of Men'), { eraInDates: 'year' })).toBe('105 (106 AM)');
    expect(shown(year(-5), { eraInDates: 'year' })).toBe('-5');
  });

  it('a chosen era that does not run then shows without a year', () => {
    expect(shown(year(115, 'Great War'), { eraInDates: 'year' })).toBe('115 (Great War)');
    expect(shown(year(115, 'Great War'), { formats: { ...aldmoor().formats, year: '{y} {e}' } })).toBe('115 GW');
    // it began in the middle of this year, and the date is only a year
    expect(shown(year(100, 'Great War'), { eraInDates: 'year' })).toBe('100 (1 GW)');
    expect(shown(year(100), { eraInDates: 'year' })).toBe('100 (101 AM)');
  });

  it('an era that is not there any more gives way to the era of the day', () => {
    expect(shown(year(105, 'Old War'), { eraInDates: 'name' })).toBe('105, Great War');
    const cal = compile(aldmoor({ eras }));
    expect(resolveLocal(cal, year(105, 'Old War'))).toMatchObject({ date: { chosen: { name: 'Old War' } } });
  });

  it('is saved with the year, and a tag of the writer keeps nothing of it', () => {
    const e = entry('a', [...year(105, 'Age of Men'), { type: 'place', value: 'x', era: 'y' }]);
    const text = serializeEntry(e);
    expect(text).toContain('  - type: year\n    value: "105"\n    era: Age of Men\n');
    expect(parseEntry(text, 'a').tags).toEqual([...year(105, 'Age of Men'), { type: 'place', value: 'x' }]);
  });

  it('gets the new name of the era, also when two swap their names', () => {
    const p = projectWith(aldmoor({ eras, eraInDates: 'name' }), [year(105, 'Age of Men'), year(105, 'Great War'), old('AM', 106)]);
    const next = change(p, (c) => ([c.eras[0].name, c.eras[1].name] = ['Great War', 'Age of Men']));
    expect(['e0', 'e1', 'e2'].map((id) => label(next, id))).toEqual(['105, Great War', '105, Age of Men', '105, Great War']);
    expect(next.entries.e0.tags).toEqual(year(105, 'Great War'));
    expect(next.entries.e2.tags).toEqual(p.entries.e2.tags);
    expect(daysOf(next)).toEqual(daysOf(p));
  });

  it('is a difference between two versions of an entry', () => {
    const [a, b] = [entry('a', year(105, 'Age of Men')), entry('a', year(105))];
    expect(sameContent(a, b)).toBe(false);
    expect(detailsThatDiffer([a, b])[0].values[0]).toEqual([{ text: 'year: 105 (Age of Men)', changed: true }]);
  });
});

describe('dates that come from elsewhere', () => {
  it('a copy keeps its own year in a calendar that reads years in another way', () => {
    const rnd = numbers(5);
    let anew = 0;
    for (const { def, dates } of recorded) {
      if (def.structure.mode === 'count') continue;
      const from = projectWith(def, dates.map(tagsOf));
      const to = projectWith({ ...def, yearZero: !def.yearZero, beforeLabel: 'BEF', eras: rnd(2) ? [] : [era(def.eras[0]?.name ?? 'Z', '', rnd(500))] }, []);
      const clip = parseClip(serializeClip(copyEntries(from, Object.keys(from.entries), new Map(), '')!))!;
      const pasted = pasteClip(to, clip);
      if (!pasted.ok) throw new Error(pasted.reason);
      const [here, there] = [compile(def), compile(to.calendars[0])];
      Object.values(from.entries).forEach((e, i) => {
        const own = ownDate(here, e.tags);
        const copy = pasted.project.entries[pasted.ids[i]];
        if (own) expect(ownDate(there, copy.tags)?.year, `${def.name} ${JSON.stringify(e.tags)}`).toBe(own.year);
        if (own && systemOf(from).entryDate(e)!.day !== systemOf(pasted.project).entryDate(copy)?.day) throw new Error(`${def.name}: ${JSON.stringify(e.tags)} moved`);
        if (JSON.stringify(copy.tags) !== JSON.stringify(e.tags)) anew++;
      });
    }
    expect(anew).toBeGreaterThan(1000);
  });

  it('a copy for the same project, and one of version 1.0.1, is pasted as it is', () => {
    const p = projectWith(aldmoor(), [old('Age of Men', 412)]);
    const clip = copyEntries(p, ['e0'], new Map(), '')!;
    const paste = (to: Project, c = clip) => {
      const r = pasteClip(to, c);
      return r.ok ? r.project.entries[r.ids[0]].tags : null;
    };
    expect(paste(p)).toEqual(p.entries.e0.tags);
    const other = { ...p, calendars: [{ ...p.calendars[0], eras: [era('Age of Men', 'AM', 50)] }] };
    expect(paste(other)).toEqual([{ type: 'year', value: '411', era: 'Age of Men' }]);
    expect(paste(other, { ...clip, entries: clip.entries.map(({ own, ...e }) => e) })).toEqual(p.entries.e0.tags);
  });

  it('settings of before the eras changed can be put back without moving a date', () => {
    const then = projectWith(aldmoor({ yearZero: false, beforeLabel: 'BC' }), [old('Age of Men', 412), old('BC', 3000), [{ type: 'year', value: '-7' }]]);
    const now = change(then, (c) => {
      c.eras[1] = { ...c.eras[1], name: 'Age of Mankind', start: { year: 70 } };
      c.beforeLabel = 'before';
    });
    now.entries = { ...now.entries, e3: entry('e3', [{ type: 'year', value: '90', era: 'Age of Mankind' }]) };
    const days = daysOf(now);
    expect(Object.values(days)).not.toContain(null);
    const back = restoreSome(now, then, { entries: [], novels: [], settings: true }).project;
    expect(daysOf(back)).toEqual(days);
    expect(back.entries.e3.tags[0].era).toBe('Age of Men');
    // version 1.0.1 changed eras without keeping those of before, so its history has versions that read the same tags in another way
    const other = { ...then, calendars: [{ ...then.calendars[0], eras: [era('Age of Men', 'AM', 50)] }] };
    const again = restoreSome(then, other, { entries: [], novels: [], settings: true }).project;
    expect(again.calendars[0].eras).toEqual(other.calendars[0].eras);
    expect(daysOf(again)).toEqual(daysOf(then));
    // one entry of then in the settings of now
    const one = restoreSome(now, then, { entries: ['e0'], novels: [] }).project;
    expect(daysOf(one)).toEqual(days);
  });

  it('the history says nothing of the eras by which dates are read, and shows years as the calendar window does', () => {
    const then = projectWith(aldmoor(), []);
    const now = change(then, (c) => ((c.yearOne = -3000), (c.eras[1].end = { year: 99 }), (c.eras[1].start = { year: 50 })));
    expect(now.calendars[0].erasAtFirst).toHaveLength(2);
    const [d] = differencesBetween(then, now);
    const text = textOf(d, now, then)!;
    expect(text).not.toMatch(/at first/);
    expect(text).toMatch(/Age of Men › start › year: 3051/);
    expect(text).toMatch(/Age of Men › end › year: 3100/);
    expect(text).toMatch(/year one: year -3000 of the first count/);
    const same = { ...now, calendars: [{ ...now.calendars[0], erasAtFirst: undefined }] };
    expect(differencesBetween(same, now)).toEqual([]);
  });

  it('a copy of a calendar starts without the eras of before', () => {
    expect(duplicateDef(aldmoor({ erasAtFirst: [] })).erasAtFirst).toBeUndefined();
  });

  it('a calendar matched by an entry keeps its place when its eras change', () => {
    const [a, b] = [aldmoor(), aldmoor({ name: 'Other', id: 'other' })];
    const p = { ...projectWith(a, [[{ type: 'year', value: '5' }, ...old('Age of Men', 40).map((t) => ({ ...t, calendar: 'other' }))]]), calendars: [a, b], matches: [{ id: 'm', a: a.id, b: b.id, kind: 'event' as const, entry: 'e0' }] };
    const at = (q: Project) => new CalSystem(q.calendars, q.matches, q.entries).epoch.get('other');
    const next = applyCalendars(p, [a, { ...b, eras: [era('Age of Men', 'AM', 7)] }], p.matches).project;
    expect(at(next)).toBe(at(p));
  });
});
