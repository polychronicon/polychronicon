import { describe, expect, it } from 'vitest';
import { diffFiles, parseEntry, parseProject, rescueFiles, serializeEntry, serializeProject } from './format';
import { systemOf } from './cal/system';
import { era, GREGORIAN_MONTHS, moon, TEMPLATES } from './cal/templates';
import { chosenView, newEntry, newProject, type Project } from './model';
import { timelineOrder } from './order';

function sampleProject(): Project {
  const p = newProject('The Four Worlds: “Draft” #1');
  p.calendars[0].eras = [era('Age of Men', 'AM', 0)];
  p.calendars[0].moons.push(moon('Bloodmoon', 91.5, 10, { color: '#a33' }));
  const lunar = TEMPLATES.find((t) => t.id === 'lunisolar')!.build();
  p.calendars.push(lunar);
  p.matches = [{ id: 'm1', a: p.calendars[0].id, b: lunar.id, kind: 'dates', aDate: { year: 1, item: 0, day: 1 }, bDate: { year: 5, item: 2, day: 3 } }];
  const a = newEntry('Creation of the World', 'lore');
  a.tags = [{ type: 'year', value: '-3000' }, { type: 'character', value: 'The Maker: "first" of all' }];
  a.body = 'In the beginning…\n\n---\n\nA line that looks like a delimiter.\n\n# Heading\n\n- list\n- items\n\nTrailing spaces   \n';
  const b = newEntry('The Coming of Man', 'scene');
  b.image = 'assets/coming of man.png';
  b.hidden = true;
  b.tags = [
    { type: 'era', value: 'Age of Men' },
    { type: 'year', value: '1' },
    { type: 'month', value: 'March' },
    { type: 'day', value: '3' },
    { type: 'year', value: '7', calendar: lunar.id },
  ];
  b.body = '';
  const c = newEntry('Decline of the Elves: part 1 — ëlven', 'scene');
  c.body = '\n\nStarts with blank lines and ends without newline';
  c.extra = { pov: 'Mira', mood: ['grim', 'quiet'] };
  c.category = 'Book One: Ashes';
  p.categories = ['Book One: Ashes', 'Appendix'];
  for (const e of [a, b, c]) p.entries[e.id] = e;
  p.links = [
    { id: 'l1', source: a.id, target: b.id, note: 'Men arrive once the world is made.\nSecond line: with colon' },
    { id: 'l2', source: a.id, target: c.id, note: '' },
  ];
  p.manual = { [b.id]: { tDay: 12.5, lane: -2 }, [c.id]: { tDay: -40, lane: 3, pinned: true } };
  p.view = {
    pxPerDay: 0.0125,
    zoom: 0.85,
    autoLayout: false,
    scaleMode: 'true',
    axisAlign: 'bottom',
    calendar: lunar.id,
    prevCalendar: p.calendars[0].id,
    workspace: { mode: 'write', layout: 'grid', panes: [{ tabs: [a.id, b.id], active: b.id }, { tabs: [c.id], active: c.id }, { tabs: [], active: null }, { tabs: [], active: null }], focused: 1, split: { x: 0.3, y: 0.6 }, sidebar: false, details: true, listGroup: 'tag:character', collapsed: ['era:Age of Men'], timelineList: true },
  };
  return p;
}

describe('project format', () => {
  it('the zoom of the view is saved once there is one, and is always one that the view can have', () => {
    const p = newProject('T');
    const view = (q: Project) => JSON.parse(serializeProject(q)['project.json']).view;
    expect(view(p)).not.toHaveProperty('zoom');
    expect(parseProject(serializeProject(p)).view).not.toHaveProperty('zoom');
    const read = (zoom: unknown) => {
      const files = serializeProject(p);
      return parseProject({ ...files, 'project.json': JSON.stringify({ ...JSON.parse(files['project.json']), view: { ...view(p), zoom } }) }).view.zoom;
    };
    expect([0.7, 99, 0.001, 0, -1, 'x', null].map(read)).toEqual([0.7, 2.5, 0.2, undefined, undefined, undefined, undefined]);
  });

  it('entries made by hand, without a time, keep the order of their files, also when one gets another title later', () => {
    const files = serializeProject(newProject('T'));
    const titles = Array.from({ length: 30 }, (_, i) => `Part ${String(i).padStart(2, '0')}`);
    for (const t of titles) files[`entries/${t}.md`] = `---\ntitle: ${t}\n---\nText.`;
    const p = parseProject(files);
    expect(new Set(Object.values(p.entries).map((e) => e.created)).size).toBe(titles.length);
    const [last] = Object.values(p.entries).filter((e) => e.title === 'Part 29');
    p.entries[last.id] = { ...last, title: 'A new title' };
    const again = parseProject(Object.fromEntries(Object.entries(serializeProject(p)).sort()));
    const order = timelineOrder(again, Object.keys(again.entries)).map((id) => again.entries[id].title);
    expect(order).toEqual([...titles.slice(0, 29), 'A new title']);
  });

  it('round-trips a whole project without losing anything', () => {
    const p = sampleProject();
    const files = serializeProject(p);
    const back = parseProject(files);
    expect(back).toEqual(p);
    // and serializes identically again (stable output, no churn on save)
    expect(serializeProject(back)).toEqual(files);
  });

  it('keeps each of the three views, and reads any other value as before', () => {
    const p = sampleProject();
    for (const scaleMode of ['compact', 'true', 'room'] as const) expect(parseProject(serializeProject({ ...p, view: { ...p.view, scaleMode } })).view.scaleMode).toBe(scaleMode);
    const files = serializeProject(p);
    const header = JSON.parse(files['project.json']);
    for (const [saved, read] of [['wide', 'compact'], [undefined, 'compact']]) {
      header.view.scaleMode = saved;
      expect(parseProject({ ...files, 'project.json': JSON.stringify(header) }).view.scaleMode).toBe(read);
    }
  });

  it('keeps the view that Compact stands in for, and only then', () => {
    const p = sampleProject();
    const read = (scaleMode: unknown, chosen: unknown) => {
      const files = serializeProject(p);
      const header = JSON.parse(files['project.json']);
      Object.assign(header.view, { scaleMode, chosen });
      const { view } = parseProject({ ...files, 'project.json': JSON.stringify(header) });
      return [view.scaleMode, view.chosen, chosenView(view)];
    };
    expect(serializeProject(p)['project.json']).not.toContain('"chosen"');
    for (const chosen of ['true', 'room'] as const) {
      const q: Project = { ...p, view: { ...p.view, scaleMode: 'compact', chosen } };
      expect(parseProject(serializeProject(q))).toEqual(q);
      expect(read('compact', chosen)).toEqual(['compact', chosen, chosen]);
    }
    expect(read('compact', 'wide')).toEqual(['compact', undefined, 'compact']);
    expect(read('room', 'true')).toEqual(['room', undefined, 'room']);
  });

  it('keeps entry bodies byte-for-byte', () => {
    const e = newEntry('x');
    for (const body of ['', 'a', '\n', '---', '---\nnot: yaml\n---\n', 'tab\there', 'emoji 🐉 and ünïcödé']) {
      e.body = body;
      expect(parseEntry(serializeEntry(e), 'f').body).toBe(body);
    }
  });

  it('accepts files edited on Windows (CRLF) and files without a header', () => {
    const crlf = '---\r\nid: abc\r\ntitle: Edited\r\ntype: lore\r\ntags: []\r\n---\r\nBody\r\n';
    const e = parseEntry(crlf, 'zzz');
    expect(e.id).toBe('abc');
    expect(e.title).toBe('Edited');
    expect(e.body).toBe('Body\r\n');
    const bare = parseEntry('Just text', 'from-file');
    expect(bare.id).toBe('from-file');
    expect(bare.body).toBe('Just text');
  });

  it('shows no links to missing entries instead of failing', () => {
    const p = sampleProject();
    const files = serializeProject(p);
    const tl = JSON.parse(files['timeline.json']);
    tl.links.push({ id: 'ghost', source: 'nope', target: 'nada', note: '' });
    files['timeline.json'] = JSON.stringify(tl);
    expect(parseProject(files).links.length).toBe(2);
  });

  it('rejects folders that are not projects', () => {
    expect(() => parseProject({})).toThrow();
    expect(() => parseProject({ 'project.json': '{"format":"other"}' })).toThrow();
  });

  it('diffs changed and removed files', () => {
    const d = diffFiles({ a: '1', b: '2', c: '3' }, { a: '1', b: '9', d: '4' });
    expect(d.write).toEqual({ b: '9', d: '4' });
    expect(d.remove).toEqual(['c']);
  });

  it('writes new files before changed ones', () => {
    const d = diffFiles({ a: '1', b: '2' }, { a: '8', b: '9', c: '3', d: '4' });
    expect(Object.keys(d.write)).toEqual(['c', 'd', 'a', 'b']);
  });

  describe('copies kept when a save empties an entry', () => {
    const file = (id: string, body: string, title = id) => {
      const e = { ...newEntry(title), id, body, created: 'x', updated: body };
      return [`entries/${title}--${id}.md`, serializeEntry(e)] as const;
    };
    const files = (...list: (readonly [string, string])[]) => Object.fromEntries([['project.json', String(list.length)], ...list]);
    const rescued = (prev: Record<string, string>, next: Record<string, string>) => rescueFiles(prev, diffFiles(prev, next).write);

    it('keeps the old files of every entry the save changes', () => {
      const prev = files(file('a', 'Dawn.'), file('b', 'Noon.'), file('c', 'Dusk.'));
      const next = files(file('a', 'x'), file('b', ''), file('c', 'Dusk.'));
      expect(rescued(prev, next)).toEqual(Object.fromEntries([file('a', 'Dawn.'), file('b', 'Noon.')]));
    });

    it('keeps nothing for ordinary edits, new entries and entries that were empty already', () => {
      const prev = files(file('a', 'Dawn.'), file('b', '\n'), file('gone', 'Text.'));
      expect(rescued(prev, files(file('a', 'Dusk.'), file('b', ''), file('new', '')))).toEqual({});
    });

    it('notices an entry that is renamed and emptied in one save', () => {
      const prev = files(file('a', 'Dawn.'), file('b', 'Noon.', 'old'));
      expect(rescued(prev, files(file('a', 'x'), file('b', '', 'new')))).toEqual(Object.fromEntries([file('a', 'Dawn.')]));
    });

    it('is not misled by a line that looks like the end of the header', () => {
      const prev = files(file('a', '---\n\nDawn.\n\n---\n'));
      expect(Object.keys(rescued(prev, files(file('a', ''))))).toEqual(['entries/a--a.md']);
      expect(rescued(prev, files(file('a', '---\n\nDawn.')))).toEqual({});
    });

    it('counts blank paragraphs, empty list items and scene breaks as empty', () => {
      const prev = files(file('a', '**Dawn.**'));
      for (const body of ['&nbsp;\n\n&nbsp;', '- &nbsp;', '> 1. &nbsp;', '***']) expect(Object.keys(rescued(prev, files(file('a', body))))).toHaveLength(1);
      for (const body of ['- a', '1984 began', '> …', '![map](assets/map.png)']) expect(rescued(prev, files(file('a', body)))).toEqual({});
    });
  });

  it('opens version 1 projects (one calendar) and keeps every date where it was', () => {
    const v1Cal = {
      name: 'Standard',
      months: GREGORIAN_MONTHS.map(([name, days]) => ({ name, days })),
      weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      weekdayOffset: 5,
      leapRules: [
        { name: 'Leap year', month: 1, every: 4, offset: 0, extraDays: 1 },
        { name: 'Century exception', month: 1, every: 100, offset: 0, extraDays: -1 },
        { name: 'Quadricentennial', month: 1, every: 400, offset: 0, extraDays: 1 },
      ],
      eras: [{ name: 'Age of Men', abbr: 'AM', startYear: 0 }],
      moons: [{ name: 'Moon', cycle: 29.530588, offset: 5, color: '#d9d4c7' }],
    };
    const files = {
      'project.json': JSON.stringify({ format: 'chronicle-project', version: 1, name: 'Old', calendar: v1Cal, tagTypes: [], view: { pxPerDay: 1 } }),
      'entries/a--a1.md': '---\nid: a1\ntitle: A\ntype: scene\ntags:\n  - type: era\n    value: Age of Men\n  - type: year\n    value: "2000"\n  - type: month\n    value: February\n  - type: day\n    value: "29"\n---\n',
    };
    const p = parseProject(files);
    expect(p.calendars).toHaveLength(1);
    expect(p.view.calendar).toBe(p.calendars[0].id);
    const sys = systemOf(p);
    const d = sys.entryDate(p.entries.a1)!;
    // era year 2000 of an era starting in year 0 = absolute year 1999, which is not a leap year…
    expect([d.label, d.asWritten, d.precision]).toEqual(['29 February 1999', true, 'month']);
    const fixed = { ...p, entries: { a1: { ...p.entries.a1, tags: p.entries.a1.tags.map((t) => (t.type === 'day' ? { ...t, value: '28' } : t)) } } };
    const n = systemOf(fixed).entryDate(fixed.entries.a1)!.day;
    const js = new Date(0);
    js.setUTCFullYear(1999, 1, 28);
    const o = new Date(0);
    o.setUTCFullYear(0, 0, 1);
    expect(n).toBe(Math.round((js.getTime() - o.getTime()) / 86400000));
    expect(sys.format(p.calendars[0].id, n)).toBe('28 February 1999');
    // saving writes the present version and drops the old key
    const saved = JSON.parse(serializeProject(p)['project.json']);
    expect(saved.version).toBe(3);
    expect(saved.calendar).toBeUndefined();
    expect(saved.calendars[0].structure.rules).toHaveLength(3);
  });
});

describe('hidden from the timeline', () => {
  it('round-trips the flag in the entry header', () => {
    const p = newProject('h');
    const e = newEntry('Ghost');
    e.hidden = true;
    p.entries[e.id] = e;
    const files = serializeProject(p);
    const file = Object.entries(files).find(([k]) => k.startsWith('entries/'))![1];
    expect(file).toMatch(/^timeline: hidden$/m);
    expect(parseProject(files).entries[e.id].hidden).toBe(true);
  });
});

describe('projects from before “Bible” became part of Lore', () => {
  const setLore = (p: Project) => ({ ...p, typeDefaults: { lore: { timeline: true }, map: { timeline: false } } });

  it('reads every Bible entry as Lore and changes nothing else', () => {
    const p = setLore(sampleProject());
    // 60 entries: half of the Lore ones were Bible, hidden and shown, with links, tags that point at them, and a category
    const ids = Object.keys(p.entries);
    for (let i = 0; i < 57; i++) {
      const e = newEntry(`Entry ${i}`, (['scene', 'lore', 'lore', 'map'] as const)[i % 4]);
      e.body = `About [this one](entry:${ids[i]}).`;
      e.tags = [{ type: 'character', value: 'Someone', entry: ids[i] }, { type: 'year', value: String(i) }];
      if (i % 3 === 0) e.hidden = true;
      if (i % 5 === 0) e.category = 'Appendix';
      if (i % 7 === 0) e.image = 'assets/a.png';
      p.links.push({ id: `k${i}`, source: ids[i], target: e.id, note: `note ${i}` });
      p.manual[e.id] = { tDay: i, lane: i % 5 };
      ids.push(e.id);
      p.entries[e.id] = e;
    }
    p.novels = [{ id: 'n1', name: 'All of it', contents: ids.map((scene) => ({ scene })) }];
    const files = serializeProject(p);
    const lore = Object.keys(files).filter((k) => /^type: lore$/m.test(files[k]));
    const bible = lore.filter((_, i) => i % 2);
    const old = { ...files };
    for (const k of bible) old[k] = files[k].replace(/^type: lore$/m, 'type: bible');
    const project = JSON.parse(files['project.json']);
    project.typeDefaults = { bible: { timeline: false }, ...project.typeDefaults };
    project.view.workspace.collapsed.push('type:bible', 'type:lore');
    old['project.json'] = JSON.stringify(project, null, 2) + '\n';

    const back = parseProject(old);
    const typesOf = (x: Project) => Object.values(x.entries).map((e) => e.type);
    expect([typesOf(back).length, bible.length, bible.filter((k) => /^timeline: hidden$/m.test(old[k])).length]).toEqual([60, 14, 4]);
    expect(typesOf(back).filter((t) => t === 'lore')).toHaveLength(lore.length);
    p.view.workspace.collapsed.push('type:lore');
    expect(back).toEqual(p);
    const again = serializeProject(back);
    for (const k of Object.keys(files)) if (k !== 'project.json') expect(again[k]).toBe(files[k]);
    expect(Object.keys(again)).toEqual(Object.keys(files));
    expect(JSON.stringify(again)).not.toMatch(/bible/i);
  });

  it('drops the old setting for new Bible entries and keeps the one for Lore', () => {
    const read = (typeDefaults: unknown) => {
      const files = serializeProject(newProject('T'));
      return parseProject({ ...files, 'project.json': JSON.stringify({ ...JSON.parse(files['project.json']), typeDefaults }) }).typeDefaults;
    };
    expect(newProject('T').typeDefaults).toEqual({});
    expect(read({ bible: { timeline: false } })).toEqual({});
    expect(read({ bible: { timeline: true }, lore: { timeline: false } })).toEqual({ lore: { timeline: false } });
    expect(read(undefined)).toEqual({});
  });
});
