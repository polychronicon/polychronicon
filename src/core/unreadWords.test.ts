// Words of a date that no field holds: a second year, or a year in a calendar that counts days. docs/UPCOMING.md
import { describe, expect, it, vi } from 'vitest';
import { CalSystem, switchedDate, systemOf } from './cal/system';
import { TEMPLATES } from './cal/templates';
import { resolveLocal } from './dates';
import { draftOf, tagsFromDraft } from '../ui/DateEditor';
import { convertedDate, dateGroups } from './cal/system';
import { applyCalendars } from './cal/projectOps';
import { inNewForm, ownDate, shownWord, splitDate, unreadWords, withoutWord } from './dates';
import { parseProject, serializeProject } from './format';
import { mistakesOf, setMeant } from './mistakes';
import { setTags } from './ops';
import type { Project, Tag } from './model';
import { numbers, timeline } from './testTimeline';

// the editor's module reaches the window of the app
vi.hoisted(() => void Object.assign(globalThis, { window: {} }));

const defs = TEMPLATES.map((t) => ({ ...t.build(), id: t.id }));
const solar = defs.find((d) => d.structure.mode !== 'count')!;
const count = defs.find((d) => d.structure.mode === 'count')!;
const sys = new CalSystem([solar, count], [], {});

describe('two years in one date', () => {
  const tags: Tag[] = [{ type: 'year', value: '1204' }, { type: 'year', value: '1205' }];
  it('the field shows the year that is read', () => {
    expect(draftOf(sys.engine(solar.id), tags).year).toBe('1204');
  });
  it('another field leaves the second year', () => {
    const eng = sys.engine(solar.id)!;
    const out = tagsFromDraft(eng, { ...draftOf(eng, tags), day: '2', month: eng.phases[0].engine.items[0].name }, tags);
    expect(out.filter((t) => t.type === 'year').map((t) => t.value)).toEqual(['1204', '1205']);
    expect(resolveLocal(eng, out).date).toEqual(resolveLocal(eng, out.filter((t) => t.value !== '1205')).date);
  });
});

// ---- random dates ----------------------------------------------------------------------------

const other = { ...solar, id: 'other', name: 'Other' }; // not matched
const matched = { ...solar, id: 'matched', name: 'Matched' };
const cals = [solar, count, other, matched];
const day = { year: 2000, item: 0, day: 1 };
const world = new CalSystem(
  cals,
  [
    { id: 'm1', kind: 'dates', a: solar.id, b: count.id, aDate: day, bCount: 500000 },
    { id: 'm2', kind: 'dates', a: solar.id, b: matched.id, aDate: day, bDate: { ...day, year: 1000 } },
  ] as never,
  {},
);
const KINDS = ['era', 'year', 'month', 'day', 'hour', 'minute', 'count'] as const;
const some: Record<string, string[]> = {
  era: ['AD', 'Old Age', 'BC'], year: ['1204', '1205', '0', '-3', 'XII', 'soon'], month: ['March', 'May', 'Smarch'], day: ['1', '2', '31'],
  hour: ['0', '3', '30'], minute: ['0', '5'], count: ['5', '1.2.3', 'x'],
};
const rnd = numbers(11);
const pick = <T>(list: T[]) => list[rnd(list.length)];
/** mostly a date that can be read, with more words beside it */
function randomDate(): Tag[] {
  const out: Tag[] = [];
  for (let i = rnd(9); i > 0; i--) {
    const type = pick([...KINDS]);
    const value = rnd(3) ? some[type][0] : pick(some[type]);
    out.push({ type, value: type === 'year' || rnd(12) ? value : '', ...(type === 'year' && !rnd(6) && out.every((x) => x.type !== 'year' || x.value) ? { era: 'AD' } : {}), ...(type === 'year' && !rnd(10) ? { typed: true as const } : {}) });
  }
  return out;
}
const words = (tags: Tag[]) => tags.flatMap((t) => [...(t.value.trim() ? [`${t.type} ${t.value}`] : []), ...(t.type === 'year' && t.era ? [`era ${t.era}`] : [])]);
/** every word of `few` is in `many`, as often */
function holds(many: string[], few: string[]) {
  const left = [...many];
  return few.every((w) => left.includes(w) && !!left.splice(left.indexOf(w), 1));
}
/** the unread words of a date as they go to another calendar: a year in the writer's words */
const carried = (id: string, tags: Tag[]) => unreadWords(world.engine(id), tags).map((w) => (w.atYear ? `era ${w.value}` : `${w.type} ${shownWord(world.engine(id), tags, tags[w.at])}`));
const reading = (id: string, tags: Tag[]) => resolveLocal(world.engine(id)!, tags).date;

describe('random dates', () => {
  it('no word is hidden: it is in a field or in the list below them', () => {
    for (let n = 0; n < 20000; n++) {
      const tags = randomDate();
      const eng = world.engine(pick(cals).id)!;
      const fields = eng.isCount ? ['count', 'hour', 'minute'] : ['era', 'year', 'month', 'day', 'hour', 'minute'];
      const listed = unreadWords(eng, tags);
      tags.forEach((t, i) => {
        if (!t.value.trim()) return;
        const inField = fields.includes(t.type) && tags.findIndex((x) => x.type === t.type) === i;
        expect(inField || listed.some((w) => w.at === i && !w.atYear), JSON.stringify([eng.def.name, tags])).toBe(true);
      });
      // an era at a year shows in the list of eras, or in the line of its word
      const at = tags.findIndex((t) => t.type === 'year' && t.era);
      if (at < 0) continue;
      const year = tags[at];
      const era = tags.find((t) => t.type === 'era')?.value.trim();
      const seen = listed.some((w) => (w.at === at && (w.atYear || w.era === year.era))) || (!eng.isCount && (!era || era === year.era) && tags.findIndex((t) => t.type === 'year') === at);
      expect(seen, JSON.stringify([eng.def.name, tags])).toBe(true);
    }
  });

  it('typing in a field loses no word beside it, and takes the date where it did before', () => {
    let tried = 0;
    for (let n = 0; n < 20000; n++) {
      const tags = randomDate();
      const eng = world.engine(pick(cals).id)!;
      const k = pick([...KINDS].filter((x) => (eng.isCount ? ['count', 'hour', 'minute'].includes(x) : x !== 'count')));
      const draft = { ...draftOf(eng, tags), [k]: rnd(4) ? pick(some[k]) : '' };
      const out = tagsFromDraft(eng, draft, tags);
      const { read, extra } = splitDate(tags);
      const unread = unreadWords(eng, tags).map((w) => (w.atYear ? `era ${w.value}` : `${w.type} ${w.value}`));
      expect(holds(words(out), unread), JSON.stringify([eng.def.name, tags, k, draft[k], out])).toBe(true);
      if (!extra.length) continue;
      tried++;
      // as if the second words were not there
      const without = tagsFromDraft(eng, draft, read);
      expect(resolveLocal(eng, out).date, JSON.stringify([eng.def.name, tags, k, draft[k], out])).toEqual(resolveLocal(eng, without).date);
    }
    expect(tried).toBeGreaterThan(5000);
  });

  it('another calendar loses no word, and the date goes where it did before', () => {
    let converted = 0;
    for (let n = 0; n < 40000; n++) {
      const tags = randomDate();
      const [from, to] = [pick(cals).id, pick(cals).id];
      if (from === to) continue;
      const out = switchedDate(world, from, to, tags);
      const plain = convertedDate(world, from, to, tags);
      // only a conversion writes a second year anew, as the writer sees it
      const unread = plain ? carried(from, tags) : unreadWords(world.engine(from), tags).map((w) => (w.atYear ? `era ${w.value}` : `${w.type} ${w.value}`));
      // without a conversion the words go over, and the year can be written in the words of the other calendar
      const year = tags.find((t) => t.type === 'year');
      const kept = plain || !year ? unread : unread.filter((w) => w !== `year ${year.value}`);
      expect(holds(words(out), kept), JSON.stringify([from, to, tags, out])).toBe(true);
      if (!plain) continue;
      converted++;
      expect(reading(to, out), JSON.stringify([from, to, tags, out])).toEqual(reading(to, plain));
    }
    expect(converted).toBeGreaterThan(1000);
  });

  it('a date written in the new form keeps its second words', () => {
    const eng = world.engine(solar.id)!;
    let tried = 0;
    for (let n = 0; n < 20000; n++) {
      const tags = randomDate();
      const own = ownDate(eng, tags);
      if (!own) continue;
      tried++;
      const out = inNewForm(eng, tags, own);
      expect(holds(words(out), unreadWords(eng, tags).filter((w) => !w.atYear).map((w) => `${w.type} ${w.value}`)), JSON.stringify([tags, out])).toBe(true);
      expect(ownDate(eng, out)?.year, JSON.stringify([tags, out])).toBe(own.year);
    }
    expect(tried).toBeGreaterThan(500);
  });

  it('a word that is taken away is gone, and no other', () => {
    for (let n = 0; n < 5000; n++) {
      const tags = randomDate();
      const eng = world.engine(pick(cals).id)!;
      for (const w of unreadWords(eng, tags)) {
        const left = words(withoutWord(tags, w));
        const gone = [w.atYear ? `era ${w.value}` : `${w.type} ${w.value}`, ...(w.era && !w.atYear ? [`era ${w.era}`] : [])];
        expect([...left, ...gone].sort(), JSON.stringify([tags, w])).toEqual(words(tags).sort());
      }
    }
  });
});

// ---- the sign --------------------------------------------------------------------------------

const project = (tags: Tag[], calendars = [solar, count]) => {
  const r = setTags({ ...timeline({ a: null }), calendars }, 'a', tags);
  if (!r.ok) throw new Error(r.reason);
  return r.project;
};
const twice = (p: ReturnType<typeof project>) => mistakesOf(p).filter((m) => m.kind === 'double');
const T = (...list: [string, string, string?][]): Tag[] => list.map(([type, value, calendar]) => ({ type, value, ...(calendar ? { calendar } : {}) }));

describe('the sign of a date with two years', () => {
  it('names both, and stays meant after saving and opening', () => {
    const p = project(T(['year', '1204'], ['year', '1205']));
    const [m] = twice(p);
    expect([m.reason, m.cards]).toEqual(['This date has two years: “1204” and “1205”. The first one counts.', ['a']]);
    const meant = parseProject(serializeProject(setMeant(p, m, true)));
    expect(meant.entries.a.tags).toEqual(p.entries.a.tags);
    expect(twice(meant).map((x) => x.meant)).toEqual([true]);
    // another second year is another mistake
    expect(twice(project(T(['year', '1204'], ['year', '1206']))).map((x) => x.words)).not.toEqual([m.words]);
  });
  it('is also there for the same year twice, and for other parts', () => {
    expect(twice(project(T(['year', '1204'], ['year', '1204'])))[0].reason).toBe('This date has two years: “1204” and “1204”. The first one counts.');
    expect(twice(project(T(['year', '1'], ['month', 'May'], ['month', 'June'], ['month', 'July'])))[0].reason).toBe('This date has 3 months: “May”, “June” and “July”. The first one counts.');
  });
  it('is not there for two calendars, one year, or an empty second one', () => {
    expect(twice(project(T(['year', '1204'], ['count', '5', count.id])))).toEqual([]);
    expect(twice(project(T(['year', '1204'])))).toEqual([]);
    expect(twice(project(T(['year', '1204'], ['year', ''])))).toEqual([]);
    expect(twice(project(T(['count', '5', count.id], ['year', '1204', count.id])))).toEqual([]);
  });
  it('names each year as the writer sees it, and keeps it so in another calendar', () => {
    // a calendar that begins to count 3001 years before the years of the files
    const shifted = TEMPLATES.map((x) => x.build()).find((d) => d.structure.mode !== 'count')!;
    const late = { ...shifted, id: 'late', name: 'Late', firstYear: undefined, eras: [] };
    const p = project(T(['year', '260', 'late'], ['year', '265', 'late']), [solar, late]);
    const shown = (y: string) => shownWord(systemOf(p).engine('late'), [], { type: 'year', value: y });
    expect(twice(p)[0].reason).toContain(`“${shown('260')}” and “${shown('265')}”`);
  });
  it('reads a file of 1.0.1, with the era in its own tag', () => {
    const p = project(T(['era', 'AD'], ['year', '4'], ['year', '5']));
    expect(twice(p).map((m) => m.reason)).toEqual(['This date has two years: “4” and “5”. The first one counts.']);
  });
  it('comes with the words when a calendar goes and the date is converted', () => {
    const two = { ...solar, id: 'two', name: 'Two' };
    const p = { ...project(T(['year', '1204', 'two'], ['year', '1205', 'two']), [solar, two]), matches: [{ id: 'm', kind: 'dates', a: solar.id, b: 'two', aDate: day, bDate: day }] as never };
    const { project: after, report } = applyCalendars(p, [solar], []);
    expect(after.entries.a.tags.map((t) => t.value).filter((v) => v === '1205')).toEqual(['1205']);
    expect(twice(after)).toHaveLength(1);
    expect(report.other).toBe(0);
  });
});

// ---- changes of the calendars ----------------------------------------------------------------

describe('changes of the calendars, on random dates', () => {
  const two = { ...solar, id: 'two', name: 'Two' };
  const asCount = (d: typeof solar) => ({ ...d, eras: [], reforms: [], structure: { ...count.structure } });
  const matches = [
    { id: 'm1', kind: 'dates', a: solar.id, b: count.id, aDate: day, bCount: 500000 },
    { id: 'm2', kind: 'dates', a: solar.id, b: two.id, aDate: day, bDate: { ...day, year: 1000 } },
  ] as Project['matches'];
  const all = [solar, count, two];
  /** an entry with a random date in one calendar, sometimes in a second one too */
  const random = () => {
    const [a, b] = [pick(all).id, pick(all).id];
    const date = (id: string) => randomDate().map((t) => (id === solar.id ? t : { ...t, calendar: id }));
    return { ...project([...date(a), ...(a !== b && !rnd(3) ? date(b) : [])], all), matches };
  };
  const groups = (p: ReturnType<typeof random>) => new Map(dateGroups(p.entries.a.tags, p.calendars[0].id).map((g) => [g.calendar, g.tags]));

  /** every word. A year that was typed before the calendar had it becomes the calendar's number when a calendar changes: left out */
  const stable = (tags: Tag[], was = tags) => {
    const year = splitDate(was).read.some((t) => t.typed) ? tags.findIndex((t) => t.type === 'year') : -1;
    return words(tags.filter((_, i) => i !== year)).sort();
  };
  const dates = (after: ReturnType<typeof random>, before: ReturnType<typeof random>) => [...groups(before)].map(([id, tags]) => stable(groups(after).get(id) ?? [], tags));

  it('a new main calendar, and a calendar that counts days and back, lose no word', () => {
    for (let n = 0; n < 4000; n++) {
      const p = random();
      const main = applyCalendars(p, [pick([count, two]), ...all], p.matches).project;
      const reordered = applyCalendars(p, [...new Set(main.calendars)], p.matches).project;
      expect(dates(reordered, p), JSON.stringify(p.entries.a.tags)).toEqual(dates(p, p));
      const id = pick([solar, two]).id;
      const counting = applyCalendars(p, all.map((c) => (c.id === id ? asCount(c) : c)), p.matches).project;
      expect(dates(counting, p), JSON.stringify(p.entries.a.tags)).toEqual(dates(p, p));
      const back = applyCalendars(counting, all, p.matches).project;
      expect(dates(back, p), JSON.stringify(p.entries.a.tags)).toEqual(dates(p, p));
    }
  });

  it('a calendar that goes takes its own dates along, and a date that is converted keeps the words that it did not use', () => {
    let converted = 0;
    for (let n = 0; n < 6000; n++) {
      const p = random();
      const gone = pick(all);
      const { project: after, report } = applyCalendars(p, all.filter((c) => c !== gone), p.matches);
      const [was, is] = [groups(p), groups(after)];
      const staying = [...was].filter(([id]) => id !== gone.id);
      // another date of the entry stays as it is
      for (const [id, tags] of staying) expect(stable(is.get(id) ?? [], tags), JSON.stringify([gone.id, p.entries.a.tags])).toEqual(stable(tags));
      if (staying.length || !was.size) continue;
      if (!report.converted.length) {
        expect(words(after.entries.a.tags).sort()).toEqual(words(p.entries.a.tags).sort());
        continue;
      }
      converted++;
      const unread = carried(gone.id === 'two' ? 'matched' : gone.id, was.get(gone.id)!);
      expect(holds(words(after.entries.a.tags), unread), JSON.stringify([gone.id, p.entries.a.tags, after.entries.a.tags])).toBe(true);
    }
    expect(converted).toBeGreaterThan(150);
  });

  it('a second calendar that is added takes no word along, so taking it away leaves all', () => {
    for (let n = 0; n < 5000; n++) {
      const tags = randomDate();
      const before = JSON.stringify(tags);
      const made = convertedDate(world, pick(cals).id, pick(cals).id, tags);
      expect(JSON.stringify(tags)).toBe(before);
      if (made) expect(splitDate(made).extra).toEqual([]);
    }
  });
});
