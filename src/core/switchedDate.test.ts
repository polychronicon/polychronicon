import { describe, expect, it } from 'vitest';
import { compile } from './cal/engine';
import { CalSystem, convertedDate, switchedDate } from './cal/system';
import { blankDef, era, month, TEMPLATES } from './cal/templates';
import type { CalendarDef, CalendarMatch } from './cal/types';
import { resolveLocal, tagsForLocal, wordsFor, yearTag, yearToField } from './dates';
import type { Tag } from './model';
import { numbers } from './testTimeline';

const MONTHS = ['First', 'Second', 'Third', 'Bud Moon'];
const count = TEMPLATES.map((t) => t.build()).find((d) => d.structure.mode === 'count')!;

function randomDef(rnd: (n: number) => number, id: string): CalendarDef {
  if (!rnd(6)) return { ...structuredClone(count), id };
  const items = MONTHS.slice(rnd(3), 2 + rnd(3)).map((n) => month(n, 20 + rnd(15)));
  const def = blankDef(id, 'solar', { mode: 'year', items: items.length ? items : [month('First', 30)], rules: [] });
  return {
    ...def,
    id,
    yearOne: [1, 500, -90][rnd(3)],
    yearZero: !rnd(3),
    beforeLabel: rnd(2) ? 'BC' : '',
    yearStyle: (['number', 'number', 'roman', 'name'] as const)[rnd(4)],
    yearNames: rnd(2) ? [{ year: 1 + rnd(8), name: ['Ash', 'Elm'][rnd(2)] }] : [],
    eras: rnd(3) ? [] : [era('Age', 'A', 1 + rnd(5))],
    ...(rnd(8) ? {} : { structure: { mode: 'year' as const, items: [], rules: [] } }),
  };
}

/** a date as the app writes one: typed in the fields, some words with no place in this calendar */
function randomDate(rnd: (n: number) => number, def: CalendarDef): Tag[] {
  const cal = compile(def);
  if (cal.isCount && rnd(4)) return [{ type: 'count', value: [rnd(3), rnd(20), rnd(18)].join('.') }];
  const year = ['1', '7', '-5', '0', '0 BC', '3 BC', 'XII', 'Ash', 'Elm', '1204', 'about 9'][rnd(11)];
  const tags: Tag[] = [cal.isCount ? { type: 'year', value: year } : yearTag(cal, year, rnd(3) ? '' : ['Age', 'Gone'][rnd(2)])];
  if (rnd(3)) tags.push({ type: 'month', value: [...MONTHS, 'Lost'][rnd(5)] });
  if (rnd(2)) tags.push({ type: 'day', value: String(1 + rnd(40)) });
  if (!rnd(4)) tags.push({ type: 'hour', value: String(rnd(30)) });
  return tags;
}

/** random matches: chains, pairs that never reach the main calendar, and calendars with none */
function randomSystem(rnd: (n: number) => number) {
  const defs = ['a', 'b', 'c', 'd'].map((id) => randomDef(rnd, id));
  const matches: CalendarMatch[] = [];
  for (let i = rnd(4); i > 0; i--) {
    const [x, y] = [defs[rnd(4)], defs[rnd(4)]];
    const date = () => ({ year: 1 + rnd(9), item: 0, day: 1 + rnd(20) });
    matches.push({ id: `m${i}`, kind: 'dates', a: x.id, b: y.id, aDate: date(), aCount: rnd(5000), bDate: date(), bCount: rnd(5000) });
  }
  return { defs, sys: new CalSystem(defs, matches, {}) };
}

/** what the app did before: the date converted, and else the words */
function before(sys: CalSystem, from: string, to: string, tags: Tag[]): Tag[] {
  const r = resolveLocal(sys.engine(from)!, tags);
  if (r.date && !r.problems.length) return tagsForLocal(sys.engine(to)!, sys.local(to, sys.abs(from, r.date.local)), r.date.precision);
  return wordsFor(sys.engine(from)!, sys.engine(to)!, tags);
}

const seenYear = (sys: CalSystem, cal: string, tags: Tag[]) => {
  const eng = sys.engine(cal)!;
  return eng.isCount ? (tags.find((t) => t.type === 'year')?.value ?? '') : yearToField(eng, tags);
};
const rest = (tags: Tag[]) => tags.filter((t) => t.type !== 'year');

describe('a date for which another calendar is chosen', () => {
  it('is converted as before where the calendars share days, and else keeps every word, also there and back', () => {
    const rnd = numbers(5);
    let shared = 0;
    let apart = 0;
    for (let i = 0; i < 4000; i++) {
      const { defs, sys } = randomSystem(rnd);
      const [x, y] = [rnd(4), rnd(4)];
      if (x === y) continue;
      const [from, to] = [defs[x].id, defs[y].id];
      const tags = randomDate(rnd, defs[x]);
      const there = switchedDate(sys, from, to, tags);
      const what = JSON.stringify([defs[x], defs[y], tags, there]);
      if ([from, to].every((id) => sys.engine(id)!.ok && sys.status.get(id) !== 'unmatched')) {
        shared++;
        expect(there, what).toEqual(before(sys, from, to, tags));
        continue;
      }
      apart++;
      expect(convertedDate(sys, from, to, tags), what).toBeNull();
      expect(rest(there), what).toEqual(rest(tags));
      expect(seenYear(sys, to, there), what).toBe(seenYear(sys, from, tags));
      expect(switchedDate(sys, to, from, there), what).toEqual(tags);
    }
    expect(Math.min(shared, apart)).toBeGreaterThan(300);
  });

  const def = (id: string): CalendarDef => ({ ...blankDef(id, 'solar', { mode: 'year', items: [month('First', 30)], rules: [] }), id });
  const same = (a: string, b: string): CalendarMatch => ({ id: a + b, kind: 'dates', a, b, aDate: { year: 1, item: 0, day: 1 }, bDate: { year: 5, item: 0, day: 1 } });
  const tags: Tag[] = [{ type: 'year', value: '9' }];
  const defs = [def('main'), def('b'), def('c')];

  it('is converted between calendars that are matched through a third, and not where that one is not the main one’s', () => {
    expect(convertedDate(new CalSystem(defs, [same('main', 'b'), same('b', 'c')], {}), 'main', 'c', tags)).toEqual([{ type: 'year', value: '17' }]);
    expect(convertedDate(new CalSystem(defs, [same('b', 'c')], {}), 'b', 'c', tags)).toBeNull();
  });

  it('is converted by a match through an entry only while that entry has both dates', () => {
    const match: CalendarMatch = { id: 'm', kind: 'event', a: 'main', b: 'b', entry: 'e' };
    const entry = (t: Tag[]) => ({ e: { id: 'e', title: 'E', tags: t } as never });
    expect(convertedDate(new CalSystem(defs, [match], entry([{ type: 'year', value: '1' }, { type: 'year', value: '5', calendar: 'b' }])), 'main', 'b', tags)).toEqual([{ type: 'year', value: '13' }]);
    expect(convertedDate(new CalSystem(defs, [match], entry([{ type: 'year', value: '1' }])), 'main', 'b', tags)).toBeNull();
  });
});
