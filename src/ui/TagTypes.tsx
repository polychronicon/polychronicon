// The tag type manager: add, rename (everywhere), colour, reorder and delete tag types.

import { useState } from 'react';
import type { Project } from '../core/model';
import {
  ALIAS_TYPE,
  addTagType,
  deleteTagType,
  moveTagType,
  normalizeTypeName,
  renameTagType,
  setTagColor,
  TAG_COLORS,
  tagTypeCounts,
  typeNameProblem,
  unlistedTagTypes,
} from '../core/tagTypes';

interface Props {
  project: Project;
  /** change the latest project; `project` is the one last drawn */
  onChange: (fn: (p: Project) => Project) => void;
  onClose: () => void;
}

export function TagTypeManager({ project, onChange, onClose }: Props) {
  const counts = tagTypeCounts(project);
  const [adding, setAdding] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ type: string; value: string } | null>(null);
  const [merge, setMerge] = useState<{ from: string; to: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const commitRename = () => {
    if (!editing) return;
    const to = normalizeTypeName(editing.value);
    if (to === editing.type) return setEditing(null);
    if (project.tagTypes.includes(to)) {
      setMerge({ from: editing.type, to });
      return;
    }
    const problem = typeNameProblem(project, to, editing.type);
    if (problem) return setError(problem);
    onChange((p) => renameTagType(p, editing.type, to));
    setEditing(null);
    setError(null);
  };

  const add = () => {
    const problem = typeNameProblem(project, adding);
    if (problem) return setAddError(problem);
    onChange((p) => addTagType(p, adding));
    setAdding('');
    setAddError(null);
  };

  const unlisted = unlistedTagTypes(project);

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal tag-types" role="dialog" data-testid="tag-types">
        <div className="modal-title">Tag types</div>
        <p className="muted small">
          Renaming a type renames it on every entry. A tag can also point at an entry (pick one from the suggestions while typing a tag); it then follows that
          entry’s title. The built-in “{ALIAS_TYPE}” type gives an entry another name for link suggestions.
        </p>
        <ul className="tag-type-list">
          {project.tagTypes.map((t, i) => {
            const n = counts.get(t) ?? 0;
            const color = project.tagColors[t] ?? 'gray';
            return (
              <li key={t} data-testid={`tag-type-${t}`}>
                <span className={`tag-dot tagc-${color}`} />
                {editing?.type === t ? (
                  <input
                    autoFocus
                    value={editing.value}
                    onChange={(e) => {
                      setEditing({ type: t, value: e.target.value });
                      setError(null);
                      setMerge(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') {
                        setEditing(null);
                        setMerge(null);
                        setError(null);
                      }
                    }}
                    data-testid="tag-type-rename-input"
                  />
                ) : (
                  <button className="linklike type-name" onClick={() => setEditing({ type: t, value: t })} title="Rename">
                    {t}
                  </button>
                )}
                <span className="muted small count">{n === 1 ? '1 tag' : `${n} tags`}</span>
                <span className="grow" />
                <select value={color} onChange={({ target }) => onChange((p) => setTagColor(p, t, target.value))} aria-label="Colour" data-testid="tag-type-color">
                  {TAG_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button className="ghost" disabled={i === 0} onClick={() => onChange((p) => moveTagType(p, t, -1))} aria-label="Move up">
                  ↑
                </button>
                <button className="ghost" disabled={i === project.tagTypes.length - 1} onClick={() => onChange((p) => moveTagType(p, t, 1))} aria-label="Move down">
                  ↓
                </button>
                <button className="ghost danger" onClick={() => setDeleting(t)} aria-label="Delete" data-testid="tag-type-delete">
                  ×
                </button>
                {editing?.type === t && error && <div className="error small full">{error}</div>}
                {merge?.from === t && (
                  <div className="full confirm-row">
                    <span className="small">“{merge.to}” already exists. Merge “{t}” into it?</span>
                    <button
                      onClick={() => {
                        onChange((p) => renameTagType(p, merge.from, merge.to, { merge: true }));
                        setMerge(null);
                        setEditing(null);
                      }}
                      data-testid="tag-type-merge"
                    >
                      Merge
                    </button>
                    <button className="ghost" onClick={() => setMerge(null)}>
                      Cancel
                    </button>
                  </div>
                )}
                {deleting === t && (
                  <div className="full confirm-row">
                    {n ? (
                      <>
                        <button className="danger" onClick={() => (onChange((p) => deleteTagType(p, t, true)), setDeleting(null))} data-testid="tag-type-delete-tags">
                          Delete it and its {n === 1 ? 'tag' : `${n} tags`}
                        </button>
                        <button onClick={() => (onChange((p) => deleteTagType(p, t, false)), setDeleting(null))} data-testid="tag-type-delete-keep">
                          Remove from list, keep tags
                        </button>
                      </>
                    ) : (
                      <button className="danger" onClick={() => (onChange((p) => deleteTagType(p, t, true)), setDeleting(null))} data-testid="tag-type-delete-tags">
                        Delete “{t}”
                      </button>
                    )}
                    <button className="ghost" onClick={() => setDeleting(null)}>
                      Cancel
                    </button>
                  </div>
                )}
              </li>
            );
          })}
          {!project.tagTypes.length && <li className="muted small">No tag types yet.</li>}
        </ul>
        {unlisted.length > 0 && (
          <div className="unlisted">
            <div className="field-label">Used by entries but not listed</div>
            {unlisted.map((t) => (
              <div key={t} className="confirm-row">
                <span>
                  {t} <span className="muted small">({counts.get(t)} tags)</span>
                </span>
                <button onClick={() => onChange((p) => ({ ...p, tagTypes: [...p.tagTypes, t] }))}>Add back</button>
              </div>
            ))}
          </div>
        )}
        <div className="tag-add">
          <input
            placeholder="New tag type"
            value={adding}
            onChange={(e) => {
              setAdding(e.target.value);
              setAddError(null);
            }}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            data-testid="tag-type-new"
          />
          <button onClick={add}>Add</button>
        </div>
        {addError && <div className="error small">{addError}</div>}
        <div className="modal-actions">
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
