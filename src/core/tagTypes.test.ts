import { describe, expect, it } from 'vitest';
import { newEntry, newProject, type Project } from './model';
import { addTagType, deleteTagType, moveTagType, renameTagType, setTagColor, tagTypeCounts, typeNameProblem, unlistedTagTypes } from './tagTypes';

function proj(): Project {
  const p = newProject('T');
  const a = { ...newEntry('A'), id: 'a', tags: [{ type: 'character', value: 'Edith' }, { type: 'location', value: 'Port' }, { type: 'year', value: '3' }] };
  const b = { ...newEntry('B'), id: 'b', tags: [{ type: 'location', value: 'Edith' }, { type: 'character', value: 'Edith' }] };
  return { ...p, entries: { a, b }, tagColors: { character: 'pink' }, view: { ...p.view, workspace: { ...p.view.workspace, listGroup: 'tag:character', collapsed: ['tag:character:Edith'] } } };
}

describe('tag types', () => {
  it('refuses date names, alias and duplicates', () => {
    const p = proj();
    expect(typeNameProblem(p, 'Year')).toMatch(/dates/);
    expect(typeNameProblem(p, 'alias')).toMatch(/built in/);
    expect(typeNameProblem(p, 'Character')).toMatch(/already/);
    expect(typeNameProblem(p, 'character', 'character')).toBeNull();
    expect(addTagType(p, ' Faction ').tagTypes).toContain('faction');
  });
  it('rename follows into tags, colour, grouping and collapsed groups', () => {
    const p = renameTagType(proj(), 'character', 'Person');
    expect(p.tagTypes).toContain('person');
    expect(p.entries.a.tags[0]).toEqual({ type: 'person', value: 'Edith' });
    expect(p.tagColors).toEqual({ person: 'pink' });
    expect(p.view.workspace.listGroup).toBe('tag:person');
    expect(p.view.workspace.collapsed).toEqual(['tag:person:Edith']);
  });
  it('renaming onto an existing type is refused unless merging; merging drops duplicate tags', () => {
    const base = proj();
    expect(renameTagType(base, 'location', 'character')).toBe(base);
    const p = renameTagType(base, 'location', 'character', { merge: true });
    expect(p.tagTypes).toEqual(['character', 'thread']);
    expect(p.entries.b.tags).toEqual([{ type: 'character', value: 'Edith' }]);
    expect(p.entries.a.tags.map((t) => t.type)).toEqual(['character', 'character', 'year']);
  });
  it('delete with or without its tags; move; colour', () => {
    const kept = deleteTagType(proj(), 'character', false);
    expect(kept.tagTypes).not.toContain('character');
    expect(tagTypeCounts(kept).get('character')).toBe(2);
    expect(unlistedTagTypes(kept)).toEqual(['character']);
    expect(kept.view.workspace.listGroup).toBe('category');
    const gone = deleteTagType(proj(), 'character', true);
    expect(tagTypeCounts(gone).get('character')).toBeUndefined();
    expect(gone.entries.a.tags.length).toBe(2);
    expect(moveTagType(proj(), 'location', -1).tagTypes.slice(0, 2)).toEqual(['location', 'character']);
    expect(setTagColor(proj(), 'character', 'gray').tagColors).toEqual({});
  });
});
