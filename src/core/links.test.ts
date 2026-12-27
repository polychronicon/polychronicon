import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from './format';
import { backlinks, headingAnchor, linkedIds, linkMatchingTags, matchEntries, remapLinks, renameWithTags } from './links';
import { newEntry, newProject, type Project } from './model';

function proj(): Project {
  const p = newProject('T');
  const a = { ...newEntry('Edith Barlow', 'lore'), id: 'a', tags: [{ type: 'alias', value: 'the Envoy' }] };
  const b = { ...newEntry('Port Meridian', 'lore'), id: 'b' };
  const c = { ...newEntry('Arrival', 'scene'), id: 'c', body: 'At [the port](entry:b), [Edith](entry:a) waits.', tags: [{ type: 'character', value: 'Edith Barlow' }, { type: 'location', value: 'Nowhere' }] };
  const d = { ...newEntry('Edith', 'scene'), id: 'd' };
  return { ...p, entries: { a, b, c, d } };
}

describe('entry links', () => {
  it('finds links in text and backlinks', () => {
    const p = proj();
    expect(linkedIds(p.entries.c.body).sort()).toEqual(['a', 'b']);
    expect(backlinks(p, 'a').mentions).toEqual(['c']);
    expect(backlinks(p, 'c').mentions).toEqual([]);
  });
  it('suggests entries by title, alias, then partial match; Lore first', () => {
    const p = proj();
    expect(matchEntries(p, 'the envoy')[0]).toMatchObject({ id: 'a', score: 2 });
    expect(matchEntries(p, 'Port Meridian')[0]).toMatchObject({ id: 'b', score: 3 });
    const found = matchEntries(p, 'Edith');
    expect(found[0].id).toBe('d'); // exact title wins
    expect(found.map((x) => x.id)).toContain('a');
    expect(matchEntries(p, 'Ed')).toEqual([]);
    // equally good matches: Lore, then Map, then Scene
    const more = { ...p.entries, m: { ...newEntry('Harbour map', 'map'), id: 'm' }, s: { ...newEntry('Harbour at dawn', 'scene'), id: 's' }, l: { ...newEntry('Harbour town', 'lore'), id: 'l' } };
    expect(matchEntries({ ...p, entries: more }, 'harbour').map((x) => x.id)).toEqual(['l', 'm', 's']);
  });
  it('links tags that name exactly one entry, and renames follow', () => {
    let p = linkMatchingTags(proj()).project;
    expect(p.entries.c.tags[0]).toEqual({ type: 'character', value: 'Edith Barlow', entry: 'a' });
    expect(p.entries.c.tags[1].entry).toBeUndefined();
    expect(backlinks(p, 'a').tagged).toEqual([{ id: 'c', type: 'character' }]);
    p = renameWithTags(p, 'a', 'Edith Norris');
    expect(p.entries.c.tags[0].value).toBe('Edith Norris');
  });
  it('remaps ids and makes heading anchors', () => {
    expect(remapLinks('[x](entry:a) [y](entry:q)', new Map([['a', 'n1']]))).toBe('[x](entry:n1) [y](entry:q)');
    expect(headingAnchor('The Fall of Meridian!')).toBe('#the-fall-of-meridian');
  });
  it('tag entry links, tag colours and type defaults survive saving', () => {
    let p = linkMatchingTags(proj()).project;
    p = { ...p, tagColors: { character: 'pink' }, typeDefaults: { map: { timeline: false }, lore: { timeline: false } } };
    const back = parseProject(serializeProject(p));
    expect(back.entries.c.tags[0].entry).toBe('a');
    expect(back.tagColors).toEqual({ character: 'pink' });
    expect(back.typeDefaults).toEqual({ map: { timeline: false }, lore: { timeline: false } });
  });
});
