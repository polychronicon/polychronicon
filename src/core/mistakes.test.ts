import { describe, expect, it } from 'vitest';
import { applyCalendars } from './cal/projectOps';
import { systemOf } from './cal/system';
import { blankDef, era, month, TEMPLATES } from './cal/templates';
import { parseProject, serializeProject } from './format';
import { CARD_H, CARD_W } from './layout';
import { deleteEntry, setTags } from './ops';
import { type Mistake, mistakesOf, orderReason, setMeant, signsOf } from './mistakes';
import type { Project, Tag } from './model';
import { arrangeByHand, layoutOf } from './places';
import { restoreAll } from './restore';
import { forHistory } from './versionFiles';
import { numbers, randomTimeline, timeline } from './testTimeline';
import { linksBehind, timelineView } from './visibility';

const T = (o: Record<string, string>, calendar?: string): Tag[] => Object.entries(o).map(([type, value]) => ({ type, value, ...(calendar ? { calendar } : {}) }));
const tagged = (p: Project, id: string, tags: Tag[]): Project => {
  const r = setTags(p, id, tags);
  if (!r.ok) throw new Error(r.reason);
  return r.project;
};
const one = (tags: Tag[], p = timeline({ a: null })) => tagged(p, 'a', tags);
const all = (p: Project) => mistakesOf(p, layoutOf(p).pos);
const said = (p: Project) => all(p).map((m) => `${m.kind}: ${m.reason}`);
const reopened = (p: Project) => parseProject(serializeProject(p));
const template = (id: string) => TEMPLATES.find((t) => t.id === id)!.build();

describe('dates that can’t be read', () => {
  it.each<[Record<string, string>, string, string]>([
    [{ year: '1204', month: 'February', day: '31' }, '31 February 1204', 'The card stands at February 1204.'],
    [{ year: '1204', month: 'Febuary' }, 'Febuary 1204', 'The card stands at 1204.'],
    [{ year: '1204', month: 'May', day: '3', hour: '30' }, '3 May 1204, hour 30', 'The card stands at 3 May 1204.'],
    [{ year: '1204', hour: '3' }, '1204, hour 3', 'The card stands at 1204.'],
    [{ year: '1204', month: 'May', hour: '3' }, 'May 1204, hour 3', 'The card stands at May 1204.'],
    [{ year: '1204', day: '12' }, 'day 12, 1204', 'The card stands at 1204.'],
    [{ year: 'about 1204' }, 'about 1204', ''],
    [{ month: 'May' }, 'May', ''],
    [{ year: '9999999999999' }, '9999999999999', ''],
  ])('%j keeps its words, says why, and stands at what can be read', (parts, words, at) => {
    const p = reopened(one(T(parts)));
    expect(p.entries.a.tags).toEqual(T(parts));
    const [m, ...more] = all(p);
    expect(more).toEqual([]);
    expect([m.kind, m.on, m.cards]).toEqual(['date', ['a'], ['a']]);
    expect(m.reason).toMatch(/^[A-Z"“]/);
    if (at) expect(m.reason.endsWith(` ${at}`), m.reason).toBe(true);
    else expect(m.reason).not.toContain('The card stands');
    const { date, dates } = systemOf(p).resolve(p.entries.a.tags);
    expect(dates[0].written).toBe(words);
    expect(!!date).toBe(!!at);
    if (date) expect([date.label, date.asWritten]).toEqual([words, true]);
  });

  it('any words in any part are kept, and never stop the app', () => {
    const rnd = numbers(7);
    const odd = ['', '0', '-0', '-3', '31', 'May', 'Smarch', 'BC', '1e9', '٣', '½', '1.5', '  7 ', '0x10', '123456789012', '1234567890123', 'NaN', '#', '"', 'a: b', '— ', 'XII'];
    for (let i = 0; i < 1500; i++) {
      const parts = Object.fromEntries(['era', 'year', 'month', 'day', 'hour', 'minute', 'count'].filter(() => rnd(2)).map((k) => [k, odd[rnd(odd.length)]]).filter(([, v]) => v.trim()));
      const p = one(T(parts));
      expect(reopened(p).entries.a.tags, JSON.stringify(parts)).toEqual(p.entries.a.tags);
      for (const { x } of layoutOf(p).pos.values()) expect(Number.isFinite(x) && Math.abs(x) < 1e6, JSON.stringify(parts)).toBe(true);
      all(p);
    }
  });

  it('one that can be read has no mistake', () => {
    expect(said(one(T({ year: '1204', month: 'February', day: '28', hour: '23', minute: '59' })))).toEqual([]);
    expect(said(one([]))).toEqual([]);
  });

  it('the era: one that is not there, one that has ended, and none', () => {
    const c = blankDef('Aldmoor', 'solar', { mode: 'year', items: [month('Thaw', 30)], rules: [] });
    c.eraGaps = false;
    c.eras = [era('Embers', 'E', 1, { end: { year: 100 } }), era('Men', 'M', 200)];
    const p = { ...timeline({ a: null }), calendars: [c] };
    p.view = { ...p.view, calendar: c.id };
    const at = (year: string, chosen?: string) => said(one([{ type: 'year', value: year, ...(chosen ? { era: chosen } : {}) }], p)).filter((x) => x.startsWith('date'));
    expect(at('50')).toEqual([]);
    expect(at('50', 'Embers')).toEqual([]);
    expect(at('250', 'Embers')).toEqual([expect.stringContaining('Embers ended in')]);
    expect(at('50', 'Kings')).toEqual(['date: There is no era called Kings.']);
    expect(at('150')).toEqual([expect.stringContaining('There is no era in')]);
  });
});

describe('several calendars', () => {
  const second = { ...template('julian'), id: 'cal2' };
  const base = timeline({ a: null, b: 10 });
  const two: Project = { ...base, calendars: [...base.calendars, second], matches: [{ id: 'm', a: base.calendars[0].id, b: 'cal2', kind: 'dates', aDate: { year: 1, item: 0, day: 1 }, bDate: { year: 1, item: 0, day: 1 } }] };

  it('two dates that disagree: once, about the second, and gone when they agree', () => {
    const p = one([...T({ year: '1204' }), ...T({ year: '1205' }, 'cal2')], two);
    expect(all(p).map((m) => [m.kind, m.part])).toEqual([['disagree', 'cal2']]);
    expect(said(p)[0]).toMatch(/\d+ days later than the .* The first date places the entry\./);
    expect(said(one([...T({ year: '1' }), ...T({ year: '1' }, 'cal2')], two))).toEqual([]);
    // without a match both calendars begin on one day, and a difference says nothing
    expect(said({ ...p, matches: [] })).toEqual([]);
  });

  it('a date in a calendar that is deleted is converted, but one of which only a part can be read keeps its words', () => {
    const p = one(T({ year: '1204', month: 'February', day: '31' }, 'cal2'), two);
    const tags = applyCalendars(p, [p.calendars[0]], []).project.entries.a.tags;
    expect(tags.map((t) => t.value)).toEqual(['1204', 'February', '31']);
    expect(applyCalendars(one(T({ year: '1204' }, 'cal2'), two), [two.calendars[0]], []).project.entries.a.tags.every((t) => !t.calendar)).toBe(true);
  });

  it('the one that can be read whole places the card, whatever the order', () => {
    const p = one([...T({ year: '1204', month: 'Smarch' }), ...T({ year: '900' }, 'cal2')], two);
    expect(systemOf(p).entryDate(p.entries.a)!.calendar).toBe('cal2');
    expect(all(p)).toHaveLength(1);
    expect(said(p)[0]).not.toContain('The card stands');
  });

  it('an entry that matches two calendars and has a date in one', () => {
    const p = one(T({ year: '3' }), { ...two, matches: [{ id: 'm', a: base.calendars[0].id, b: 'cal2', kind: 'event', entry: 'a' }] });
    expect(all(p).map((m) => [m.kind, m.on, m.part])).toEqual([['match', ['a'], 'm']]);
  });

  it('a calendar with faults: one mistake for each, two are meant apart, and the cards that have no place because of it get its sign', () => {
    const broken = structuredClone(second);
    if (broken.structure.mode !== 'year') throw new Error('mode');
    broken.structure.items[0].name = '';
    broken.structure.items[1].days = -4;
    const p = one(T({ year: '900' }, 'cal2'), { ...two, calendars: [two.calendars[0], broken] });
    const faults = all(p);
    expect(faults.length).toBeGreaterThan(0);
    expect(new Set(faults.map((m) => m.key)).size).toBe(faults.length);
    expect(faults.map((m) => [m.kind, m.on])).toEqual(faults.map(() => ['calendar', ['cal2']]));
    expect(faults.flatMap((m) => m.cards)).toEqual([]); // the date can still be read
    const none = structuredClone(broken);
    if (none.structure.mode === 'year') none.structure.items = [];
    expect(all({ ...p, calendars: [two.calendars[0], none] })[0].cards).toEqual(['a']);
    // the year stays as the writer knows it, also when the calendar counts another one in the files
    none.yearOne = -3000;
    expect(systemOf({ ...p, calendars: [two.calendars[0], none] }).resolve(p.entries.a.tags).dates[0].written).toBe('3901');
    const q = setMeant(p, faults[0], true);
    expect(all(q).filter((m) => m.meant)).toHaveLength(1);
    // and with the calendar, what was meant about it goes
    expect(applyCalendars(q, [q.calendars[0]], []).project.meant).toBeUndefined();
    expect(applyCalendars(q, q.calendars, q.matches).project.meant).toEqual(q.meant);
  });
});

describe('connections against the dates', () => {
  it('say both dates, also past entries without one, and hang on all lines between those two', () => {
    const p = timeline({ a: 1210, u: null, v: null, b: 1200 }, ['a>u', 'u>v', 'v>b']);
    const [m, ...more] = all(p);
    expect(more).toEqual([]);
    expect([m.on, m.links, m.cards]).toEqual([['a', 'b'], p.links.map((l) => l.id), []]);
    expect(m.reason).toBe('“a” (1210) comes before “b” (1200), but its date is later.');
    expect(all(timeline({ a: 1200, b: 1200, c: 1201 }, ['a>b', 'b>c']))).toEqual([]);
  });

  it('a month before its own year: the reason says how the year counts', () => {
    const p = tagged(timeline({ a: null, b: 1204 }, ['a>b']), 'a', T({ year: '1204', month: 'March' }));
    expect(said(p)).toEqual(['order: “a” (March 1204) comes before “b” (1204), but its date is later. 1204 counts from its first day.']);
  });

  it('a change to a calendar only counts the connections that run back because of it', () => {
    const p = timeline({ a: 1210, b: 1200 }, ['a>b']);
    const renamed = structuredClone(p.calendars);
    renamed[0].name = 'Other';
    expect(applyCalendars(p, renamed, []).report.backwards).toBe(0);
  });

  it('while a connection is drawn, the same is said beforehand', () => {
    const p = timeline({ a: 1210, b: 1200 });
    expect(orderReason(p, 'a', 'b')).toBe(all(timeline({ a: 1210, b: 1200 }, ['a>b']))[0].reason);
    expect(orderReason(p, 'b', 'a')).toBeNull();
  });

  it('on random timelines, exactly those that a slow and simple search finds; and the lines of hidden cards', () => {
    let found = 0;
    let bridged = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const p = randomTimeline(numbers(seed));
      const year = (id: string) => Number(p.entries[id].tags[0]?.value ?? NaN);
      const days = (id: string, from: 'source' | 'target', to: 'source' | 'target'): number[] =>
        year(id) ? [year(id)] : p.links.filter((l) => l[from] === id).flatMap((l) => days(l[to], from, to));
      const want = p.links.filter((l) => Math.max(...days(l.source, 'target', 'source')) > Math.min(...days(l.target, 'source', 'target'))).map((l) => l.id);
      const got = all(p).filter((m) => m.kind === 'order').flatMap((m) => m.links);
      expect(got.sort(), String(seed)).toEqual(want.sort());
      found += got.length;
      for (const b of timelineView(p).bridges) {
        // the connections on any way from the one to the other through hidden cards
        const ways = (id: string): string[][] => p.links.filter((l) => l.source === id).flatMap((l) => (l.target === b.target ? [[l.id]] : p.entries[l.target].hidden ? ways(l.target).map((w) => [l.id, ...w]) : []));
        const through = ways(b.source).filter((w) => w.length > 1).flat();
        expect(new Set(linksBehind(p, b)), String(seed)).toEqual(new Set(through));
        bridged++;
      }
    }
    expect(Math.min(found, bridged)).toBeGreaterThan(300);
  });

  it('the cards stand at their dates, cover no other, and a card between two dates that clash is not marked', () => {
    let clashes = 0;
    let pairs = 0;
    let inOneRow = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const random = randomTimeline(numbers(seed));
      const p = arrangeByHand({ ...random, view: { ...random.view, scaleMode: 'room' } });
      const { pos } = layoutOf(p);
      const cards = [...pos.entries()];
      for (const [id, a] of cards) {
        if (a.dated) expect(a.x, `${seed} ${id}`).toBe(a.dateX);
        for (const [other, b] of cards) if (id < other) expect(a.lane === b.lane && Math.abs(a.x - b.x) < CARD_W && Math.abs(a.y - b.y) < CARD_H, `${seed} ${id} ${other}`).toBe(false);
      }
      expect(cards.filter(([, a]) => a.wrong), String(seed)).toEqual([]);
      if (all(p).length) clashes++;
      for (const l of p.links) {
        const [a, b] = [pos.get(l.source), pos.get(l.target)];
        if (!a?.dated || !b?.dated || a.x <= b.x) continue;
        pairs++;
        if (a.lane === b.lane) inOneRow++;
      }
    }
    expect(clashes).toBeGreaterThan(100);
    // the line back would run under other cards of that row; only without room elsewhere it does
    expect(pairs).toBeGreaterThan(500);
    expect(inOneRow / pairs).toBeLessThan(0.01);
  });

  it('one that runs back takes no room away between two dates that are in order', () => {
    const gap = (links: string[]) => {
      const p = timeline({ a: 1200, u: null, b: 1100, c: 1201 }, ['a>u', 'u>c', ...links]);
      const { pos } = layoutOf(p, { scaleMode: 'room' });
      return pos.get('c')!.x - pos.get('a')!.x;
    };
    expect(gap(['u>b'])).toBe(gap([]));
    expect(gap([])).toBeGreaterThanOrEqual(2 * CARD_W);
  });
});

describe('meant', () => {
  const p = one(T({ year: '1204', month: 'February', day: '31' }), timeline({ a: null, b: 1300, c: 1210 }, ['a>b', 'b>c']));
  const [date, order] = all(p);
  const isMeant = (q: Project) => all(q).filter((m) => m.meant).map((m) => m.kind);
  const q = [date, order].reduce((x: Project, m: Mistake) => setMeant(x, m, true), p);

  it('is saved and opened, and nothing is written about mistakes otherwise', () => {
    expect(serializeProject(p)['project.json']).not.toContain('meant');
    expect(isMeant(reopened(q))).toEqual(['date', 'order']);
    expect(Object.keys(serializeProject(p)).filter((f) => serializeProject(p)[f] !== serializeProject(q)[f])).toEqual(['project.json']);
    expect(serializeProject(setMeant(setMeant(q, date, false), order, false))).toEqual(serializeProject(p));
  });

  it('no sign on card and line, but both stay in the list and in the panel', () => {
    const signs = signsOf(all(q));
    expect([signs.open, signs.card('a'), signs.link(p.links[1].id)]).toEqual([[], [], []]);
    expect(signs.meant).toHaveLength(2);
    expect(signs.about('a').map((m) => m.kind)).toEqual(['date']);
    expect(signs.about('c').map((m) => m.kind)).toEqual(['order']);
    expect(signsOf(all(p)).card('a')).toHaveLength(1);
  });

  it('ends when the date changes, comes back with the same date, and does not end for something else', () => {
    const changed = tagged(q, 'a', T({ year: '1204', month: 'February', day: '30' }));
    expect(isMeant(changed)).toEqual(['order']);
    expect(isMeant(tagged(changed, 'a', p.entries.a.tags))).toEqual(['date', 'order']);
    expect(isMeant({ ...q, entries: { ...q.entries, a: { ...q.entries.a, title: 'Other', body: 'x' } } })).toEqual(['date', 'order']);
    const renamed = structuredClone(q.calendars);
    renamed[0].name = 'Other';
    expect(isMeant(applyCalendars(q, renamed, []).project)).toEqual(['date', 'order']);
  });

  it('goes with the entry, is not in the history, and kinds that are not known stay in the file', () => {
    const r = deleteEntry(q, 'c');
    expect(r.ok && r.project.meant?.map((m) => m.kind)).toEqual(['date']);
    const later = { ...q, meant: [...q.meant!, { kind: 'later', on: ['a'], words: ['x'] }] } as Project;
    expect(reopened(later).meant).toEqual(later.meant);
    const damaged = { ...q, meant: [null, 'x', { kind: 'date' }, { kind: 'date', on: ['a'], words: [3] }, ...q.meant!] } as unknown as Project;
    expect(reopened(damaged).meant).toEqual(q.meant);
    // restoring a whole project keeps what is meant now
    expect(restoreAll(q, p).meant).toEqual(q.meant);
    expect(restoreAll(p, q).meant).toBeUndefined();
    expect(forHistory(serializeProject(q))).toEqual(forHistory(serializeProject(p)));
  });
});

it('2,000 entries and 3,000 connections are looked through in no time', () => {
  const rnd = numbers(1);
  const p = timeline(Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`e${i}`, rnd(3) ? 1 + rnd(3000) : null])));
  p.links = Array.from({ length: 3000 }, (_, i) => {
    const a = rnd(1999);
    return { id: `l${i}`, source: `e${a}`, target: `e${a + 1 + rnd(Math.min(40, 1999 - a))}`, note: '' };
  });
  mistakesOf(p);
  const times = Array.from({ length: 9 }, () => {
    const q = { ...p, entries: { ...p.entries } };
    const from = performance.now();
    expect(mistakesOf(q).length).toBeGreaterThan(500);
    return performance.now() - from;
  }).sort((a, b) => a - b);
  console.log(`looking for mistakes: ${times[4].toFixed(1)} ms`);
  expect(times[4]).toBeLessThan(80); // measured 8 to 15 ms; the rest is room for a busy computer
});
