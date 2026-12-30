// A small sample world, so a new user sees branching, dates and connection notes straight away.

import { compile } from './cal/engine';
import { nextPhaseDay } from './cal/moons';
import { blankDef, era, month, moon, rule, week } from './cal/templates';
import { DEFAULT_FORMATS } from './cal/types';
import { tagsForLocal } from './dates';
import { makeId } from './id';
import { connect, setTags } from './ops';
import { takeOverPlaces } from './places';
import { type EntryType, newEntry, newProject, type Project, type Tag } from './model';

export function sampleProject(name = 'Sample World'): Project {
  let p = newProject(name);
  const aldmoor = blankDef('Reckoning of Aldmoor', 'solar', { mode: 'year', items: [], rules: [] });
  const items = (
    [
      ['Thaw', 40],
      ['Bloom', 40],
      ['Highsun', 45],
      ['Harvest', 40],
      ['Frost', 35],
      ['Longnight', 30],
    ] as const
  ).map(([n, d]) => month(n, d));
  aldmoor.structure = { mode: 'year', items, rules: [rule('Wanderer’s Days', { every: 7, effects: [{ item: items[5].id, days: 2 }] })] };
  aldmoor.week = week(['Moonday', 'Ironday', 'Ashday', 'Restday', 'Hearthday', 'Starday']);
  aldmoor.eras = [era('Age of Embers', 'AE', -3000), era('Age of Men', 'AM', 0)];
  aldmoor.yearOne = -3000;
  const silver = moon('Silvermoon', 28, 3, { color: '#d8dbe6' });
  aldmoor.moons = [silver, moon('Bloodmoon', 91.5, 40, { color: '#c0564a' })];
  aldmoor.formats = { ...DEFAULT_FORMATS };

  // The elves count lunar months of the Silvermoon from the night of the Ember Pact.
  const elven = blankDef('Elven moon-count', 'lunar', { mode: 'moon', items: [], rules: [] });
  const elvenMoon = moon('Silvermoon', 28, 0, { color: '#d8dbe6' });
  elven.moons = [elvenMoon];
  elven.structure = {
    mode: 'moon',
    moon: elvenMoon.id,
    lunationOffset: 0,
    rules: [],
    items: ['First Leaf', 'Second Leaf', 'Bud Moon', 'Blossom Moon', 'Fruit Moon', 'Fall Moon', 'Rime Moon', 'Hush Moon'].map((n) => month(n, 28)),
  };
  elven.week = week([], { length: 0 });
  elven.eras = [era('Before the Pact', 'BP', null, { direction: 'down' }), era('Since the Pact', 'SP', 1)];
  elven.festivals = [{ id: 'moonfeast', name: 'Moonfeast', rule: { kind: 'moon', moon: elvenMoon.id, phase: 'full', item: 0, day: 1 }, every: 1, offset: 0 }];

  p = { ...p, calendars: [aldmoor, elven], view: { ...p.view, calendar: aldmoor.id } };
  p.view = { ...p.view, pxPerDay: 0.004, autoLayout: false, scaleMode: 'compact', axisAlign: 'middle' };

  const ids: Record<string, string> = {};
  const add = (key: string, title: string, type: EntryType, tags: Tag[], body = '') => {
    const e = newEntry(title, type);
    e.body = body;
    p = { ...p, entries: { ...p.entries, [e.id]: e } };
    const r = setTags(p, e.id, tags);
    if (r.ok) p = r.project;
    ids[key] = e.id;
  };
  const date = (era: string, year: number, month?: string, day?: number): Tag[] => [
    { type: 'era', value: era },
    { type: 'year', value: String(year) },
    ...(month ? [{ type: 'month', value: month }] : []),
    ...(day ? [{ type: 'day', value: String(day) }] : []),
  ];
  const link = (a: string, b: string, note = '') => {
    const r = connect(p, ids[a], ids[b], note);
    if (r.ok) p = r.project;
  };

  add(
    'creation',
    'The Creation of the World',
    'lore',
    date('Age of Embers', 1),
    'The Maker sings the first mountains out of the dark, and the <mark data-color="yellow">Ember</mark> is set beneath them to keep them warm.\n\n*No one remembers the song now.*',
  );
  add('man', 'The Coming of Man', 'lore', date('Age of Embers', 2400));
  add('elves', 'The Decline of the Elves', 'lore', date('Age of Embers', 2400));
  // sworn under the first new Silvermoon of Highsun, 2950 AE — the elves' first day
  const ald = compile(aldmoor);
  const highsun = ald.toDay({ year: -3000 + 2949, item: 2, day: 1 }) as number;
  const pactDay = nextPhaseDay(silver, highsun, 'new');
  add('pact', 'The Ember Pact', 'lore', [
    ...tagsForLocal(ald, pactDay, 'day'),
    { type: 'year', value: '1', calendar: elven.id },
    { type: 'era', value: 'Since the Pact', calendar: elven.id },
    { type: 'month', value: 'First Leaf', calendar: elven.id },
    { type: 'day', value: '1', calendar: elven.id },
  ]);
  p = { ...p, matches: [{ id: makeId('m'), a: aldmoor.id, b: elven.id, kind: 'event', entry: ids.pact }] };
  add('crown', 'The First Crown', 'lore', date('Age of Men', 1, 'Thaw', 1), 'Year one of the Age of Men.');
  add(
    's1',
    'Mira finds the letter',
    'scene',
    [...date('Age of Men', 312, 'Frost', 4), { type: 'character', value: 'Mira' }],
    'The letter was folded into the spine of a ledger nobody had opened in nine years. Mira found it because the ledger was **warm**.\n\nShe read it twice, then a third time by the light of the stove, and only then did she notice the seal: a <mark data-color="pink">thorned crown</mark>, pressed so hard the wax had cracked.',
  );
  add('s2', 'Flight from Kessel', 'scene', [{ type: 'character', value: 'Mira' }]);
  add('s3', 'Meanwhile, the council', 'scene', [{ type: 'location', value: 'Aldmoor' }]);
  add('s4', 'The gates close', 'scene', date('Age of Men', 312, 'Longnight', 20));

  link('creation', 'man', 'Men only arrive once the world has been shaped.');
  link('creation', 'elves');
  link('man', 'pact', 'Mankind’s spread forces the elves to bargain.');
  link('elves', 'pact');
  link('pact', 'crown');
  link('crown', 's1');
  link('s1', 's2');
  link('s1', 's3', 'The council learns the letter is missing.');
  link('s2', 's4');
  link('s3', 's4');
  return takeOverPlaces(p, true); // arranged once, and then left alone
}
