// Files that another program changes beside the app: is there something in them that would be gone, and what is said about it?

import { describe, expect, it } from 'vitest';
import { diffFiles, novelPath, openProject, serializeProject } from './format';
import { defaultWorkspace, type Project } from './model';
import { aboutCopied, aboutSecond, holdsNews, saysTheSame, secondOf } from './synced';
import { timeline } from './testTimeline';

const project: Project = { ...timeline({ a: 100, b: 200, c: 300 }, ['a>b', 'b>c']), novels: [{ id: 'n1', name: 'Book', contents: [{ scene: 'a' }] }] };
const files = serializeProject(project);
const PROJECT = files['project.json'];
const TIMELINE = files['timeline.json'];
const NOVEL = novelPath(project.novels[0]);
const changed = (text: string, fn: (x: any) => void) => {
  const x = JSON.parse(text);
  fn(x);
  return JSON.stringify(x, null, 2) + '\n';
};
const view = (fn: (v: Project['view']) => Partial<Project['view']>) => serializeProject({ ...project, view: { ...project.view, ...fn(project.view) } })['project.json'];

describe('a file says the same', () => {
  it('however it is written', () => {
    const turned = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(TIMELINE)).reverse()));
    for (const other of [TIMELINE.replace(/\n/g, '\r\n'), '\uFEFF' + TIMELINE, turned, JSON.stringify(JSON.parse(TIMELINE)), TIMELINE.replace('polychronicon', 'chronicle')])
      expect(saysTheSame('timeline.json', TIMELINE, other)).toBe(true);
  });
  it('when only the window looks different: another view, other tabs, panels and places, or another zoom', () => {
    const w = { ...defaultWorkspace(), mode: 'write' as const, layout: 'grid' as const, focused: 2, sidebar: false, details: false, timelineList: true, novel: 'n1', places: { n1: { item: 'a', at: 3 } } };
    w.panes = [{ tabs: ['a', 'b'], active: 'b' }, ...w.panes.slice(1)];
    expect(saysTheSame('project.json', PROJECT, view(() => ({ workspace: w, pxPerDay: 7, zoom: 0.4 })))).toBe(true);
  });
  it('when a jump to another scale made Compact stand in for the view that was chosen', () => {
    for (const chosen of ['true', 'room'] as const) expect(saysTheSame('project.json', view(() => ({ scaleMode: chosen })), view(() => ({ scaleMode: 'compact', chosen })))).toBe(true);
    expect(saysTheSame('project.json', PROJECT, view(() => ({ scaleMode: 'compact', chosen: 'true' })))).toBe(false);
  });
  it('when an older version of the app wrote it', () => {
    for (const [path, text] of [['project.json', PROJECT], ['timeline.json', TIMELINE]]) expect(saysTheSame(path, text, changed(text, (x) => (x.version = 2)))).toBe(true);
  });
  it('but not when a setting of the project is different', () => {
    const others = {
      name: changed(PROJECT, (x) => (x.name = 'Another')),
      tagTypes: changed(PROJECT, (x) => x.tagTypes.push('place')),
      tagTypesInAnotherOrder: changed(PROJECT, (x) => x.tagTypes.reverse()),
      categories: changed(PROJECT, (x) => x.categories.push('Book One')),
      calendar: changed(PROJECT, (x) => (x.calendars[0].name = 'Of the moon')),
      arrange: changed(PROJECT, (x) => (x.view.arrange = true)),
      scaleMode: view(() => ({ scaleMode: 'true' })),
      axis: view(() => ({ axisAlign: 'top' })),
      unknownField: changed(PROJECT, (x) => (x.later = 1)),
    };
    for (const [what, text] of Object.entries(others)) expect([what, saysTheSame('project.json', PROJECT, text)]).toEqual([what, false]);
  });
  it('but not when a connection, a note, a place or a scene is different', () => {
    for (const fn of [(x: any) => x.links.pop(), (x: any) => (x.links[0].note = 'why'), (x: any) => x.links.reverse(), (x: any) => (x.manual.a = { tDay: 1, lane: 2 })])
      expect(saysTheSame('timeline.json', TIMELINE, changed(TIMELINE, fn))).toBe(false);
    expect(saysTheSame(NOVEL, files[NOVEL], changed(files[NOVEL], (x) => x.contents.push({ scene: 'b' })))).toBe(false);
  });
  it('is not said of two files that can not be read', () => expect(saysTheSame('timeline.json', '{"links": [', '{"links": [{')).toBe(false));
});

describe('something that is gone when the app writes over it', () => {
  const theirs = changed(TIMELINE, (x) => (x.links[0].note = 'theirs'));
  const ours = changed(TIMELINE, (x) => (x.links[0].note = 'ours'));
  it('is a change that the app does not know', () => {
    expect(holdsNews('timeline.json', theirs, TIMELINE, ours)).toBe(true);
    expect(holdsNews(NOVEL, changed(files[NOVEL], (x) => (x.name = 'Theirs')), files[NOVEL], null)).toBe(true);
    expect(holdsNews(NOVEL, files[NOVEL], undefined, null)).toBe(true);
  });
  it('is a part of a file, when the sync was cut off', () => expect(holdsNews('timeline.json', theirs.slice(0, 200), TIMELINE, ours)).toBe(true));
  it('is nothing that the app has read or wrote, or is about to write', () => {
    expect(holdsNews('timeline.json', TIMELINE.replace(/\n/g, '\r\n'), TIMELINE, ours)).toBe(false);
    expect(holdsNews('timeline.json', ours, TIMELINE, ours)).toBe(false);
    expect(holdsNews('timeline.json', ours, undefined, ours)).toBe(false);
  });
  it('is not in an empty file', () => {
    for (const text of ['', ' \r\n', '\0\0\0', '\uFEFF']) expect(holdsNews('timeline.json', text, TIMELINE, ours)).toBe(false);
  });
  it('a project of before the new name, changed with the old app', () => {
    const old = Object.fromEntries(Object.entries(files).map(([k, t]) => [k, t.replace('"polychronicon', '"chronicle')]));
    const { project: p, known } = openProject(old);
    const next = serializeProject({ ...p, name: 'Changed' });
    expect(Object.keys(diffFiles(known, next).write).sort()).toEqual([NOVEL, 'project.json', 'timeline.json'].sort());
    for (const k of [NOVEL, 'project.json', 'timeline.json']) expect([k, holdsNews(k, old[k], known[k], next[k])]).toEqual([k, false]);
    expect(holdsNews('timeline.json', changed(old['timeline.json'], (x) => x.links.pop()), known['timeline.json'], next['timeline.json'])).toBe(true);
  });
});

describe('what is said about it', () => {
  it('names each kind of thing, in one message', () => {
    const [one, ...more] = aboutCopied(['project.json', 'timeline.json', NOVEL], files, files);
    expect(more).toEqual([]);
    expect(one).toBe(
      'Changed outside Polychronicon while this project was open: the name and settings of the project, with its calendars and tag types (project.json), the connections and places on the timeline (timeline.json) and the novel “Book”. The app kept its own versions. The other ones are in the project’s .trash folder.',
    );
    expect(aboutCopied(['timeline.json'], files, files)[0]).toMatch(/The app kept its own version\. The other one is in the project’s \.trash folder\.$/);
    expect(aboutCopied([], files, files)).toEqual([]);
  });
  it('knows a novel that got another name from one that was deleted', () => {
    const renamed = serializeProject({ ...project, novels: [{ ...project.novels[0], name: 'New name' }] });
    expect(aboutCopied([NOVEL], files, renamed)).toEqual([expect.stringMatching(/the novel “New name”\. The app kept its own version/)]);
    expect(aboutCopied([NOVEL], files, serializeProject({ ...project, novels: [] }))).toEqual([
      'The novel “Book” was changed outside Polychronicon before you deleted it. The changed version is in the project’s .trash folder.',
    ]);
  });
});

describe('a second file in the folder', () => {
  const NAMES = {
    Syncthing: 'timeline.sync-conflict-20261226-101500-ABCDEFG.json',
    Dropbox: 'timeline (Anna’s conflicted copy 2026-12-26).json',
    OneDrive: 'timeline-LAPTOP-7Q2.json',
    Windows: 'timeline - Copy.json',
    'Windows, the second copy': 'timeline - Copy (2).json',
    'Windows in another language': 'Timeline - Kopie.json',
  };
  const theirs = changed(TIMELINE, (x) => x.links.pop());
  it('has a name that starts like the first one', () => {
    for (const [who, name] of Object.entries(NAMES)) expect([who, secondOf(name), secondOf(name.replace(/timeline/i, 'project'))]).toEqual([who, 'timeline.json', 'project.json']);
    for (const name of ['timeline.json', 'project.json', 'Timeline.JSON', 'timelines.json', 'my-timeline.json', 'timeline - Copy.txt', 'timeline.json.tmp', '.syncthing.timeline.json.tmp']) expect([name, secondOf(name)]).toEqual([name, null]);
  });
  it('is named, with what can be missing because of it', () => {
    for (const name of Object.values(NAMES))
      expect(aboutSecond({ [name]: theirs }, files)).toEqual([
        `There is a second timeline.json in the folder of this project: “${name}”. Polychronicon does not read it. Connections, or places of cards on the timeline, that you do not see here can be in that file. This message comes back until you move that file out of the folder.`,
      ]);
    expect(aboutSecond({ 'project - Copy.json': changed(PROJECT, (x) => (x.name = 'Another')) }, files)).toEqual([expect.stringMatching(/a second project\.json .*“project - Copy\.json”.*calendars or tag types/)]);
  });
  it('one message for each kind, also for many files', () => {
    const many = Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`timeline - Copy (${n}).json`, theirs]));
    const said = aboutSecond({ ...many, 'project-PC.json': changed(PROJECT, (x) => x.tagTypes.pop()) }, files);
    expect(said).toHaveLength(2);
    expect(said[0]).toMatch(/^There are 6 more files like timeline\.json in the folder of this project: “timeline - Copy \(1\)\.json”, “timeline - Copy \(2\)\.json”, “timeline - Copy \(3\)\.json” and 3 more\. Polychronicon does not read them\./);
  });
  it('no message when it says the same, holds nothing, or is another kind of file', () => {
    const others = {
      'timeline - Copy.json': TIMELINE.replace(/\n/g, '\r\n'),
      'project - Copy.json': view(() => ({ pxPerDay: 9, workspace: { ...defaultWorkspace(), mode: 'write' } })),
      'timeline-PC.json': '',
      'timeline-PC-2.json': '\0\0\0',
      'timeline-notes.json': '{"what": "notes of the writer"}',
      'project (1).json': '{"format": "another-app"}',
    };
    expect(aboutSecond(others, files)).toEqual([]);
  });
  it('a message when it was cut off, because nobody can say what is missing', () => expect(aboutSecond({ 'timeline-PC.json': TIMELINE.slice(0, 120) }, files)).toHaveLength(1));
  it('counts when the first timeline.json is missing, and there are connections in the second', () => {
    const { 'timeline.json': _, ...rest } = files;
    expect(aboutSecond({ 'timeline-PC.json': TIMELINE }, rest)).toHaveLength(1);
    expect(aboutSecond({ 'timeline-PC.json': serializeProject({ ...project, links: [] })['timeline.json'] }, rest)).toHaveLength(0);
  });
});
