// The window "Version history": the versions that were kept, what is different now, and putting something of one back. For one entry it
// shows every different text that was kept of it. Nothing changes before the writer clicks "Restore", and then the present is kept first.

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sameContent } from '../core/conflicts';
import { withDamaged } from '../core/damaged';
import { type ExtraEntry, parseProject, readEntry, serializeProject } from '../core/format';
import { wordsInMarkdown } from '../core/markdown';
import type { Project } from '../core/model';
import { nameOfFn } from '../core/ops';
import { asReadIn, canGoBack, datesReadAs, type Difference, differencesBetween, idOfPath, projectThen, restoreAll, type Restored, restoreSome, textOf } from '../core/restore';
import { forHistory, pathOf, type Version, type Why } from '../core/versionFiles';
import { api } from '../platform/api';
import { SideBySide } from './Conflicts';
import { isSave, useModal } from './useModal';
import type { useProject } from './useProject';

/** how many versions are read at once */
const PAGE = 40;

const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { dateStyle: 'long' });
const time = (at: string) => new Date(at).toLocaleTimeString('en-GB', { timeStyle: 'short' });
const moment = (at: string) => `${day(at)}, ${time(at)}`;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);
const reason = (err: unknown) => (err as Error).message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');

const WHY: Partial<Record<Why, string>> = {
  start: 'When the project was opened',
  before: 'Before a larger deletion',
  restore: 'Before an earlier version was put back',
};
const HOW: Record<Difference['kind'], Record<Difference['how'], string>> = {
  entry: { changed: 'changed since', gone: 'deleted since', new: 'made since' },
  novel: { changed: 'chapters or scenes changed since', gone: 'deleted since', new: 'made since' },
  timeline: { changed: 'changed since', gone: '', new: '' },
  settings: { changed: 'changed since', gone: '', new: '' },
};
const keyOf = (d: Difference) => `${d.kind} ${d.id}`;

interface Props {
  root: string;
  /** the latest one, because it was asked for after the editors passed their text on; nothing changes it while the window is open */
  project: Project;
  store: Pick<ReturnType<typeof useProject>, 'keepVersion' | 'restore'>;
  /** only this entry */
  entry?: string;
  onDone: (message: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

export function HistoryWindow(props: Props) {
  const { project, entry, onClose } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [was] = useState(() => document.activeElement as HTMLElement | null);
  // The window itself gets the focus, never a button: a key that was meant for the text must not restore anything.
  useModal(ref, { onEscape: onClose, onClosed: () => was?.isConnected && was.focus() });
  const title = entry ? `Earlier versions of “${nameOfFn(project)(entry)}”` : 'Version history';
  return createPortal(
    <div className="modal-backdrop">
      <div
        className="modal history"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
        onKeyDown={(e) => {
          if (isSave(e)) return;
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
        data-testid="history-window"
      >
        {entry ? <EntryVersions {...props} entry={entry} title={title} /> : <ProjectVersions {...props} title={title} />}
      </div>
    </div>,
    document.body,
  );
}

/** Restoring: once at a time, and the window closes when it worked. */
function useRestore({ store, onDone, onError, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const run = async (what: string, at: string, make: (p: Project) => Restored) => {
    setBusy(true);
    try {
      let refused = 0;
      let came: string[] = [];
      await store.restore((p) => {
        const made = make(p);
        ({ refused, came } = made);
        return made.project;
      });
      onClose();
      onDone(
        `${what} is back as it was on ${moment(at)}. The project as it was before that is in the version history.` +
          (came.length ? ` The ${came.length === 1 ? 'calendar' : 'calendars'} ${list(came.map((x) => `“${x}”`))} came back with it, because a date is written in ${came.length === 1 ? 'it' : 'them'}.` : '') +
          (refused ? ` ${plural(refused, 'connection is', 'connections are')} not there, because ${refused === 1 ? 'it' : 'they'} would close a circle now.` : ''),
      );
    } catch (err) {
      setBusy(false);
      onError(reason(err));
    }
  };
  return { busy, run };
}

/** the versions on the left, the chosen one on the right */
function Columns({ items, children }: { items: ReactNode; children: ReactNode }) {
  return (
    <div className="history-columns">
      <div className="history-list" data-testid="history-list">{items}</div>
      <div className="history-shown" data-testid="history-shown">{children}</div>
    </div>
  );
}

// ---- the whole project -------------------------------------------------------------

/** what a version holds, next to the project now */
interface Opened {
  then: Project;
  differences: Difference[];
  missing: string[];
}

function ProjectVersions(props: Props & { title: string }) {
  const { root, project, store, title, onDone, onError, onClose } = props;
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [more, setMore] = useState(false);
  const [chosen, setChosen] = useState<Version | null>(null);
  /** what was read last, and of which version: it counts only for that one */
  const [read, setRead] = useState<{ id: string; result: Opened | 'broken' } | null>(null);
  const opened = read && read.id === chosen?.id ? read.result : null;
  const [ticked, setTicked] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const { busy, run } = useRestore(props);

  const choose = (v: Version | null) => {
    setChosen(v);
    setTicked([]);
    setAsking(false);
  };
  const readList = async (before: string | null) => {
    try {
      const page = await api.listVersions(root, PAGE, before);
      setVersions((all) => [...(before ? (all ?? []) : []), ...page.versions]);
      setMore(page.more);
      return page.versions;
    } catch (err) {
      onError(reason(err));
      setVersions((all) => all ?? []);
      return [];
    }
  };
  useEffect(() => void readList(null).then((all) => choose(all[0] ?? null)), []);

  useEffect(() => {
    let here = true;
    const setOpened = (result: Opened | 'broken') => here && setRead({ id: chosen!.id, result });
    if (chosen)
      (async () => {
        const v = await api.openVersion(root, chosen.id);
        if (!v) return setOpened('broken');
        const now = forHistory(withDamaged(project, serializeProject(project)));
        const { then, missing } = await projectThen(v.names, now, (names) => api.readStored(root, names));
        setOpened({ then, missing, differences: differencesBetween(then, project, missing) });
      })().catch((err) => {
        if (!here) return;
        setOpened('broken');
        onError(reason(err));
      });
    return () => void (here = false);
  }, [chosen, project]);

  const titleOf = (path: string) => project.entries[idOfPath(path)]?.title || (typeof opened === 'object' && opened?.then.entries[idOfPath(path)]?.title) || path.replace(/^.*\/|--[^/]*$/g, '').replace(/-/g, ' ');
  const about = ({ id, changed, broken }: Version) => {
    if (broken) return 'Not all of it is there';
    if (!changed) return !more && id === versions!.at(-1)!.id ? 'The first version' : 'What was changed is not known';
    if (!changed.length) return 'The same as the version before it';
    // an entry that got another title has another file, so it is in there twice
    const paths = new Map(changed.filter((x) => x.path.startsWith('entries/')).map((x) => [idOfPath(x.path), x.path]));
    const titles = [...paths.values()].map(titleOf);
    const parts = [
      ...(titles.length > 3 ? [...titles.slice(0, 2), `${titles.length - 2} more`] : titles),
      ...(changed.some((x) => x.path.startsWith('novels/')) ? ['a novel'] : []),
      ...(changed.some((x) => x.path === 'timeline.json') ? ['the timeline'] : []),
      ...(changed.some((x) => x.path === 'project.json') ? ['settings'] : []),
    ];
    return `Changed: ${list(parts)}`;
  };

  const keep = async () => {
    const name = naming!.trim();
    if (!name) return;
    try {
      await store.keepVersion(name);
      setNaming(null);
      choose((await readList(null))[0] ?? null);
      onDone(`The project as it is now is kept as “${name}”.`);
    } catch (err) {
      onError(`The version could not be kept: ${reason(err)}`);
    }
  };

  const found = typeof opened === 'object' ? opened : null;
  const damaged = found?.then.damaged?.map((d) => d.path).filter((path) => found.missing.includes(path)) ?? [];
  const missing = found?.missing.filter((path) => !damaged.includes(path)) ?? [];
  const some = (paths: string[]) => list(paths.length > 4 ? [...paths.slice(0, 3).map(titleOf), `${paths.length - 3} more`] : paths.map(titleOf));
  const back = (what: string, make: (p: Project, then: Project) => Restored) => void run(what, chosen!.at, (p) => make(p, found!.then));
  const restoreTicked = () => {
    const of = (kind: Difference['kind']) => found!.differences.filter((d) => d.kind === kind && ticked.includes(keyOf(d)));
    const all = found!.differences.filter((d) => ticked.includes(keyOf(d)));
    back(all.length === 1 ? `“${all[0].title}”` : `What you ticked (${all.length})`, (p, then) =>
      restoreSome(p, then, { entries: of('entry').map((d) => d.id), novels: of('novel').map((d) => d.id), timeline: !!of('timeline').length, settings: !!of('settings').length }),
    );
  };

  let lastDay = '';
  return (
    <>
      <div className="history-head">
        <div className="modal-title">{title}</div>
        {naming === null ? (
          <button onClick={() => setNaming('')} data-testid="history-keep">Keep the present version…</button>
        ) : (
          <form
            className="history-naming"
            onSubmit={(e) => {
              e.preventDefault();
              void keep();
            }}
          >
            <input autoFocus value={naming} placeholder="A name, such as First draft" aria-label="Name of the version" onChange={(e) => setNaming(e.target.value)} data-testid="history-name" />
            <button type="submit" className="primary" disabled={!naming.trim()} data-testid="history-name-ok">Keep</button>
            <button type="button" onClick={() => setNaming(null)}>Cancel</button>
          </form>
        )}
      </div>
      <Columns
        items={
          <>
            {versions?.map((v) => {
              const heading = day(v.at) !== lastDay && (lastDay = day(v.at));
              return (
                <div key={v.id}>
                  {heading && <div className="field-label">{heading}</div>}
                  <button className={`history-item ${v.id === chosen?.id ? 'on' : ''}`} aria-pressed={v.id === chosen?.id} onClick={() => choose(v)} data-testid="history-version">
                    <span>{time(v.at)}{(v.name ?? WHY[v.why]) && <b>{v.name ?? WHY[v.why]}</b>}</span>
                    <small>{about(v)}</small>
                  </button>
                </div>
              );
            })}
            {more && <button className="history-more" onClick={() => void readList(versions!.at(-1)!.id)} data-testid="history-more">Show older versions</button>}
            {versions?.length === 0 && <p className="muted small">There is no version yet. The app keeps the first one when something changes, and then one every 10 minutes while you write.</p>}
          </>
        }
      >
        {chosen && !opened && <p className="muted">Reading…</p>}
        {opened === 'broken' && <p>This version is not all there. If the project folder is synced, wait until the sync is finished, and open this window again.</p>}
        {found && (
          <>
            <p className="history-about">
              {found.differences.length
                ? `What is different now from ${moment(chosen!.at)}. Tick what you want back.`
                : found.missing.length ? 'Nothing else is different now.' : 'Nothing is different now from this version.'}
            </p>
            {damaged.length > 0 && (
              <p className="history-warning small" data-testid="history-damaged">
                {damaged.length === 1 ? 'The file of' : 'The files of'} {some(damaged)} could not be read when this version was made, so {damaged.length === 1 ? 'that is' : 'those are'} not in it. The whole project can’t go back to this version, because {damaged.length === 1 ? 'it' : 'they'} would go away. What you tick can go back.
              </p>
            )}
            {missing.length > 0 && (
              <p className="history-warning small" data-testid="history-missing">
                {plural(missing.length, 'file of this version is', 'files of this version are')} not there: {some(missing)}. If the project folder is synced, the sync may not be finished. The whole project can’t go back to this version until then.
              </p>
            )}
            <Differences key={chosen!.id} opened={found} now={project} at={chosen!.at} ticked={ticked} onTick={(k, on) => setTicked((t) => (on ? [...t, k] : t.filter((x) => x !== k)))} />
          </>
        )}
      </Columns>
      {asking && found ? (
        <div className="modal-actions history-asking">
          <span>
            The whole project goes back to {moment(chosen!.at)}.
            {found.differences.some((d) => d.how === 'new') && ` ${plural(found.differences.filter((d) => d.how === 'new').length, 'entry or novel that was made since goes', 'entries and novels that were made since go')} away.`} The project as it is now is kept as a version first.
          </span>
          <button onClick={() => setAsking(false)} data-testid="history-all-cancel">Cancel</button>
          <button disabled={busy} onClick={() => back('The project', (p, then) => ({ project: restoreAll(p, then), refused: 0, came: [] }))} data-testid="history-all-ok">Restore the whole project</button>
        </div>
      ) : (
        <div className="modal-actions">
          <button onClick={onClose} data-testid="history-close">Close</button>
          <span className="spacer" />
          <button disabled={busy || !found?.differences.length || !canGoBack(found.missing)} onClick={() => setAsking(true)} data-testid="history-all">Restore the whole project…</button>
          <button disabled={busy || !ticked.length} onClick={restoreTicked} data-testid="history-restore">{ticked.length ? `Restore what is ticked (${ticked.length})` : 'Restore what is ticked'}</button>
        </div>
      )}
    </>
  );
}

/** more than this many entries that were made since are folded up */
const FOLD = 4;

function Differences({ opened: { then, differences }, now, at, ticked, onTick }: { opened: Opened; now: Project; at: string; ticked: string[]; onTick: (key: string, on: boolean) => void }) {
  const [shown, setShown] = useState<string[]>([]);
  const [unfolded, setUnfolded] = useState(false);
  const later = differences.filter((d) => d.how === 'new');
  const row = (d: Difference) => {
    const key = keyOf(d);
    const open = shown.includes(key);
    return (
      <div key={key} className="history-row" data-testid="history-difference">
        <div className="history-line">
          {d.how !== 'new' && <input type="checkbox" checked={ticked.includes(key)} onChange={(e) => onTick(key, e.target.checked)} aria-label={`Restore ${d.title}`} data-testid="history-tick" />}
          <button className="history-open" aria-expanded={open} title={open ? 'Hide the texts' : 'Show both texts beside each other'} onClick={() => setShown((s) => (open ? s.filter((x) => x !== key) : [...s, key]))} data-testid="history-show">
            <span aria-hidden="true">{open ? '▾' : '▸'}</span> {d.title} <span className="muted small">{d.how === 'gone' && now.damaged?.some((x) => x.id === d.id) ? 'its file can’t be read now' : HOW[d.kind][d.how]}</span>
          </button>
        </div>
        {open && <Both d={d} then={then} now={now} at={at} />}
      </div>
    );
  };
  return (
    <>
      {differences.filter((d) => d.how !== 'new').map(row)}
      {later.length > 0 && (
        <>
          <p className="muted small history-later">Not in this version yet. Restoring what is ticked leaves these as they are.</p>
          {(unfolded || later.length <= FOLD ? later : later.slice(0, FOLD - 1)).map(row)}
          {!unfolded && later.length > FOLD && <button className="history-more" onClick={() => setUnfolded(true)}>Show {later.length - FOLD + 1} more</button>}
        </>
      )}
    </>
  );
}

function Both({ d, then, now, at }: { d: Difference; then: Project; now: Project; at: string }) {
  const [before, after] = [textOf(d, then, now), textOf(d, now, then)];
  const entries = d.kind === 'entry' && d.how === 'changed' ? [then.entries[d.id], now.entries[d.id]] : undefined;
  return (
    <div className="history-both">
      <SideBySide
        entries={entries}
        texts={[before ?? '', after ?? '']}
        heads={[<Head title={moment(at)} there={before !== null} />, <Head title="Now" there={after !== null} />]}
      />
    </div>
  );
}
const Head = ({ title, there }: { title: string; there: boolean }) => (
  <>
    <b>{title}</b>
    {!there && <div className="muted small">Not in the project</div>}
  </>
);

// ---- one entry -----------------------------------------------------------------------

function EntryVersions(props: Props & { title: string; entry: string }) {
  const { root, project, entry: id, title, onError, onClose } = props;
  const now: ExtraEntry = project.entries[id];
  /** `e`: as it reads now. `read`: as it is in its file. `then`: the calendars of that time. `dates`: what the row says about those in which its dates are read. */
  const [versions, setVersions] = useState<{ e: ExtraEntry; read: ExtraEntry; then: Project | null; dates?: string }[] | null>(null);
  const [at, setAt] = useState(0);
  const { busy, run } = useRestore(props);
  useEffect(() => {
    api.versionsOfEntry(root, id).then(
      (texts) => {
        const all = texts.flatMap(({ name, text, main, project: json }) => {
          try {
            const read = { ...readEntry(pathOf(name), text, 0), id };
            const then = json ? parseProject({ 'project.json': json }) : null;
            return [{ e: asReadIn(project, read, main), read, then, dates: datesReadAs(project, read, main, then?.calendars) }];
          } catch {
            return []; // its file was damaged then
          }
        });
        all.sort((a, b) => b.e.updated.localeCompare(a.e.updated));
        // one that says the same as the version after it is no other version
        setVersions(all.filter(({ e }, i) => !sameContent(e, i ? all[i - 1].e : now) && !sameContent(e, now)));
      },
      (err) => {
        onError(reason(err));
        setVersions([]);
      },
    );
  }, []);
  const shown = versions?.[at]?.e;
  /** the project with this text as the entry, and the calendars of its time */
  const putBack = (p: Project) => {
    const { read, then } = versions![at];
    const from = { ...p, ...(then ? { calendars: then.calendars, matches: then.matches } : {}), entries: { ...p.entries, [id]: read }, manual: {} };
    return restoreSome(p, from, { entries: [id], novels: [] });
  };
  return (
    <>
      <div className="history-head">
        <div className="modal-title">{title}</div>
      </div>
      <Columns
        items={
          <>
            {versions?.map(({ e, dates }, i) => (
              <button key={i} className={`history-item ${i === at ? 'on' : ''}`} aria-pressed={i === at} onClick={() => setAt(i)} data-testid="history-version">
                <span>{moment(e.updated)}</span>
                <small>{plural(wordsInMarkdown(e.body), 'word', 'words')}{e.title !== now.title && ` · ${e.title || 'Untitled'}`}{dates && ` · ${dates}`}</small>
              </button>
            ))}
            {versions?.length === 0 && <p className="muted small">There is no earlier version that is different. The app keeps one every 10 minutes while you write, and before many words are deleted.</p>}
          </>
        }
      >
        {!versions && <p className="muted">Reading…</p>}
        {shown && (
          <div className="history-both">
            <SideBySide entries={[shown, now]} texts={[shown.body, now.body]} heads={[<b>{moment(shown.updated)}</b>, <b>Now</b>]} />
          </div>
        )}
      </Columns>
      <div className="modal-actions">
        <button onClick={onClose} data-testid="history-close">Close</button>
        <span className="spacer" />
        <button
          disabled={busy || !shown}
          onClick={() => void run(`“${shown!.title || 'Untitled'}”`, shown!.updated, (p) => putBack(p))}
          data-testid="history-restore"
        >
          Restore this version
        </button>
      </div>
    </>
  );
}
