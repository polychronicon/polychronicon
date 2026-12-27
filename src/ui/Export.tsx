// The "Export" window: what goes into the file, and in which format.

import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Book, bookOf, fileNameOf, toMarkdown, toPlainText, type What } from '../core/book';
import { toDocx } from '../core/docx';
import type { Project } from '../core/model';
import { nameOfFn } from '../core/ops';
import { toWebPage } from '../core/webPage';
import { api } from '../platform/api';
import { novelsByName, shownNovel } from './NovelView';
import { isSave, useModal } from './useModal';

const FORMATS: { ext: string; label: string; hint: string; make: (b: Book) => string | Record<string, string> }[] = [
  { ext: 'docx', label: 'Word document', hint: 'For Microsoft Word, Google Docs, LibreOffice and Pages. Keeps the whole layout. The best choice for most things.', make: toDocx },
  { ext: 'html', label: 'Web page', hint: 'Opens in every browser. Word and Google Docs read it too.', make: toWebPage },
  { ext: 'md', label: 'Markdown', hint: 'Text with signs for the layout, such as **bold**. For note programs, and to keep.', make: toMarkdown },
  { ext: 'txt', label: 'Plain text', hint: 'Only the words, without layout. Every program opens it.', make: toPlainText },
];

/** How the window opens. */
export interface ExportRequest {
  /** these entries can be chosen, and are */
  entries?: string[];
  /** open with this novel chosen */
  novel?: string;
}

interface Props {
  /** the latest one, because it was asked for after the editors passed their text on */
  project: Project;
  /** all entries in timeline order */
  order: string[];
  request: ExportRequest;
  onDone: (message: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

/** the format of the last time, until the app closes */
let lastExt = 'docx';

export function ExportWindow({ project, order, request, onDone, onError, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [was] = useState(() => document.activeElement as HTMLElement | null);
  useModal(ref, { onEscape: onClose, onClosed: () => was?.isConnected && was.focus() });

  const entries = (request.entries ?? []).filter((id) => project.entries[id]);
  const [kind, setKind] = useState<What['kind']>(request.novel ? 'novel' : entries.length ? 'entries' : 'all');
  const [novel, setNovel] = useState(request.novel ?? shownNovel(project)?.id ?? '');
  const [sceneTitles, setSceneTitles] = useState(false);
  const [ext, setExt] = useState(lastExt);
  const [busy, setBusy] = useState(false);
  const what: What = kind === 'novel' ? { kind, id: novel, sceneTitles } : kind === 'entries' ? { kind, ids: entries } : { kind };
  const total = Object.keys(project.entries).length;

  const run = async () => {
    setBusy(true);
    try {
      const format = FORMATS.find((f) => f.ext === ext)!;
      lastExt = ext;
      const book = bookOf(project, order, what);
      const place = await api.exportFile(fileNameOf(book.name), { label: format.label, ext }, format.make(book));
      setBusy(false);
      if (!place) return; // cancelled there: the window stays
      onClose();
      onDone(`Exported to ${place}${book.missing ? `. ${book.missing === 1 ? 'One scene is' : `${book.missing} scenes are`} not in it, because the file is missing.` : ''}`);
    } catch (err) {
      setBusy(false);
      onError((err as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''));
    }
  };

  const choice = (value: What['kind'], label: string, disabled = false) => (
    <label className={`export-choice ${disabled ? 'muted' : ''}`}>
      <input type="radio" name="export-what" checked={kind === value} disabled={disabled} onChange={() => setKind(value)} data-testid={`export-${value}`} />
      <span>{label}</span>
    </label>
  );

  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal export"
        role="dialog"
        aria-modal="true"
        aria-label="Export"
        tabIndex={-1}
        ref={ref}
        onKeyDown={(e) => {
          if (isSave(e)) return;
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
        data-testid="export-window"
      >
        <div className="modal-title">Export</div>
        <div className="export-body">
          <div className="field-label">What</div>
          {entries.length > 0 && choice('entries', entries.length === 1 ? `“${nameOfFn(project)(entries[0])}”` : `The ${entries.length.toLocaleString()} selected entries`)}
          {choice('novel', project.novels.length ? 'A novel' : 'A novel (there is none in this project)', !project.novels.length)}
          {kind === 'novel' && (
            <div className="export-novel">
              <select value={novel} onChange={(e) => setNovel(e.target.value)} aria-label="Novel" data-testid="export-which">
                {novelsByName(project).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
              <label className="export-choice">
                <input type="checkbox" checked={sceneTitles} onChange={(e) => setSceneTitles(e.target.checked)} data-testid="export-scene-titles" />
                <span>With the title of each scene. Without them, three stars (⁂) stand between two scenes.</span>
              </label>
            </div>
          )}
          {choice('all', `Everything in timeline order (${total.toLocaleString()} ${total === 1 ? 'entry' : 'entries'})`)}
          <div className="field-label">As</div>
          {FORMATS.map((f) => (
            <label key={f.ext} className="export-choice">
              <input type="radio" name="export-as" checked={ext === f.ext} onChange={() => setExt(f.ext)} data-testid={`export-as-${f.ext}`} />
              <span>
                <b>{f.label}</b> <span className="muted">(.{f.ext})</span>
                <small>{f.hint}</small>
              </span>
            </label>
          ))}
          <p className="muted small">Titles and texts go into the file. Dates, tags, images and the timeline do not.</p>
        </div>
        <div className="modal-actions">
          <button onClick={onClose} data-testid="export-cancel">Cancel</button>
          <button className="primary" disabled={busy || (kind === 'all' && !total)} onClick={() => void run()} data-testid="export-ok">Export…</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
