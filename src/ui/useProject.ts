import { useCallback, useEffect, useRef, useState } from 'react';
import { type Conflict, type Settled, settleOpen } from '../core/conflicts';
import { aboutCircles, aboutDamaged, withDamaged } from '../core/damaged';
import { diffFiles, entryPath, findChanged, findConflicts, type Found, openProject, parseProject, rescueFiles, savedByOlderVersion, savedUnderOldName, serializeEntry, serializeProject, slugify } from '../core/format';
import type { Project } from '../core/model';
import { Recorder } from '../core/recorder';
import { aboutCopied, aboutSecond } from '../core/synced';
import { api } from '../platform/api';

export type SaveState = 'saved' | 'pending' | 'saving' | 'error';

interface History {
  past: Project[];
  future: Project[];
  lastKey: string | null;
  lastAt: number;
}

const HISTORY_LIMIT = 200;
const SAVE_DELAY = 600;
/** at most this long a question about closing waits for the save before it: a drive that does not answer must not hold it back */
const SAVE_BEFORE_QUESTION = 3000;
/** at most this long the closing app waits for the version history. A version that is cut off is not in the list, and does no harm. */
const HISTORY_WAIT = 3000;

/** A project from opening to closing. A save holds on to the one it began with: when it ends, another one can be open. */
interface Open {
  root: string | null;
  project: Project | null;
  /** The project as it was when saving was last asked for, and `changes` then. While it is `held`, a save writes this and nothing that came later: the writer may not want that. */
  asked: { project: Project | null; at: number };
  /** where the writer is asked now whether to save: before the project closes, or the window */
  boxes: Set<'project' | 'window'>;
  /** the time for autosave came while the project was `held` */
  due: boolean;
  /** The writer does not want what nobody asked to save. Saves that were asked for still end, but nothing is asked any more, and an error in one of them comes here. */
  left: ((err: unknown) => void) | null;
}

const opened = (root: string | null, project: Project | null, at: number): Open => ({ root, project, asked: { project, at }, boxes: new Set(), due: false, left: null });
/** The writer is asked whether to save, or does not want to: nobody may save what is typed by then, and autosave has to wait. */
const held = (mine: Open) => !!mine.left || mine.boxes.size > 0;

export interface CommitOptions {
  /** consecutive commits with the same key within a second merge into one undo step */
  coalesce?: string;
  /** view-only change: saved, but not an undo step */
  noUndo?: boolean;
  /** only where the writer is and what is open, so not an unsaved change: when autosave does not write it at once, it goes along with the next save or with closing */
  quiet?: boolean;
}

/**
 * A window that keeps changes to itself until it is done, asked before the app or the project closes. It answers with what has to happen for
 * closing to go on, or with null: stay open.
 */
export type Leaving = () => Promise<(() => void) | null>;

/** Entries of which the writer has to choose a version. */
export interface Question {
  conflicts: Conflict[];
  /** the project is not open yet, so this can be cancelled */
  opening: boolean;
  /** with an answer for every conflict; null: cancelled */
  onDone: (settled: Settled[] | null) => void;
  /** the versions can't be shown */
  onError: (err: Error) => void;
}

/** the name for a copy in `.trash` */
const inTrash = (name: string) => `.trash/${new Date().toISOString().replace(/[:.]/g, '-')}--${name}`;
const nameIn = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const NOT_SHOWN = 'The app could not ask which version of an entry to keep.';
/** closing stops when what a window inside the app holds can't be taken over */
const notApplied = (err: unknown) => `The project was left open, because the changes to the calendars could not be applied: ${reasonOf(messageOf(err))}.`;
const messageOf = (err: unknown) => (err instanceof Error && err.message ? err.message : String(err));
/** without what Electron puts before an error of the main process */
const reasonOf = (message: string) => message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '').replace(/\.$/, '');

/** `fn` passes the text of an editor on; `what` that text is. Null when it worked. */
function tryToPass(fn: () => void, what: string): Error | null {
  try {
    fn();
    return null;
  } catch (err) {
    console.error(err);
    return new Error(`${what} could not be saved: ${messageOf(err)}`);
  }
}

/**
 * @param saveEveryMinutes 0 = save shortly after every change; > 0 = save on this interval; < 0 = only when asked
 * @param onMessage tells the writer something that needs no answer. `null`: a project opens, so what was said about the one before can go
 */
export function useProject(saveEveryMinutes = 0, onMessage: (text: string | null) => void = () => {}) {
  const [root, setRoot] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [, force] = useState(0);
  const hist = useRef<History>({ past: [], future: [], lastKey: null, lastAt: 0 });
  const saved = useRef<Record<string, string>>({});
  const timer = useRef<number | null>(null);
  // The latest project, ahead of the screen. Set it with every setProject, never while drawing: a redraw can still show an older one.
  const current = useRef<Open>(opened(null, null, 0));
  const saving = useRef<Promise<boolean> | null>(null);
  /** texts that the next save copies to `.trash`, by the name they get there */
  const dropped = useRef<Record<string, string>>({});
  /** the messages since the app was asked to save before it closes */
  const said = useRef<string[]>([]);
  const tell = useRef(onMessage);
  tell.current = (text) => {
    if (text !== null) said.current.push(text);
    onMessage(text);
  };
  /** A project from before the app got its new name, or from an older version of the app, in which nothing was changed yet. Until then nothing is written, not even what is open; the first save then gives every file the new name and version. */
  const asFound = useRef(false);
  /** Counts what was put back from the history. The page of a novel holds its own text and order, so it is made anew then. */
  const [restored, setRestored] = useState(0);
  /** keeps the versions of the open project */
  const recorder = useRef<Recorder | null>(null);

  /** something is not saved: the badge says why, closing asks, and the next save tries again */
  const fail = useCallback((err: unknown) => {
    failed.current = true;
    setSaveError(messageOf(err));
    setSaveState('error');
  }, []);

  // editors that may hold typed text they have not passed on yet, each with what that text is
  const editors = useRef(new Map<() => void, () => string>());
  const onHandOver = useCallback((fn: () => void, what: () => string) => {
    editors.current.set(fn, what);
    return () => void editors.current.delete(fn);
  }, []);
  /** an editor holds a text that it could not pass on, and this is why */
  const stuck = useRef<Error | null>(null);
  const scheduleRef = useRef<() => void>(() => {});
  /** Get the typed text of every editor. One editor's trouble does not keep the rest from being saved, so an error is returned, and what is in that editor counts as not saved. */
  const handOver = useCallback((): Error | null => {
    let error: Error | null = null;
    for (const [fn, what] of editors.current) error = tryToPass(fn, what()) ?? error;
    if (error) {
      stuck.current = error;
      dirty.current = true; // so that autosave on an interval tries it again
      fail(error);
    } else if (stuck.current) {
      stuck.current = null;
      scheduleRef.current(); // it works again, and perhaps nothing is different any more: a save takes the error off the badge
    }
    return error;
  }, [fail]);
  /** An editor passes its text on by itself (`fn`). `words`: the editor goes away after this, so when it fails, its words are kept in `.trash`. */
  const pass = useCallback(
    (fn: () => void, what: string, words?: () => string) => {
      const error = tryToPass(fn, what);
      if (!error && !stuck.current) return;
      const { root: r } = current.current;
      if (!r) return; // the project was closed: everything is saved, or the writer did not want it
      handOver(); // tells the rest of the app, as long as the editor is there
      if (!error || !words) return;
      void (async () => {
        const written = await api.write(r, { [inTrash(`${slugify(what)} (words only).md`)]: words() }, [], {});
        if (written.error) throw new Error(written.error);
        tell.current(`${error.message}. The words of the whole text, without headings and layout, are in the project’s .trash folder.`);
      })().catch((err) => tell.current(`${error.message}. The last changes to it are lost: ${messageOf(err)}`));
    },
    [handOver],
  );

  // editors that hold a text by themselves, and have to take over one that was chosen here
  const holders = useRef(new Set<(p: Project, ids: string[]) => void>());
  const onReplaced = useCallback((fn: (p: Project, ids: string[]) => void) => {
    holders.current.add(fn);
    return () => void holders.current.delete(fn);
  }, []);

  /** the window that keeps changes to itself (`Leaving`) */
  const draft = useRef<Leaving | null>(null);
  const onLeaving = useCallback((ask: Leaving) => {
    draft.current = ask;
    return () => {
      if (draft.current === ask) draft.current = null;
    };
  }, []);
  /** the project is closing, and `draft` is asked */
  const closingDraft = useRef(false);
  /** the window is closing, or asks whether it can: the project must not close beside it */
  const windowCloses = useRef(false);
  /** how many questions wait for the writer. While one does, a window that wants to close waits too. */
  const questions = useRef(0);
  const waitForWriter = useCallback((on: boolean) => {
    questions.current += on ? 1 : -1;
    api.waitForMe(questions.current > 0);
  }, []);

  const [question, setQuestion] = useState<Question | null>(null);
  /** While the writer is asked: ends that without an answer. A save waits for it, and so does closing the app, so it may never stay behind. */
  const stopAsking = useRef<((err: Error) => void) | null>(null);
  /** the app is on the screen; it is not after an error while drawing it */
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      stopAsking.current?.(new Error(NOT_SHOWN));
    };
  }, []);
  /** Let the writer choose between versions. Nothing else in the app can be used until then. */
  const ask = useCallback(
    (conflicts: Conflict[], opening: boolean) =>
      new Promise<Settled[] | null>((resolve, reject) => {
        if (!shown.current) throw new Error(NOT_SHOWN);
        waitForWriter(true); // this can be the save before closing
        const end = () => {
          waitForWriter(false);
          stopAsking.current = null;
          setQuestion(null);
        };
        const onError = (err: Error) => {
          end();
          reject(err);
        };
        stopAsking.current = onError;
        setQuestion({
          conflicts,
          opening,
          onDone: (settled) => {
            end();
            resolve(settled);
          },
          onError,
        });
      }),
    [waitForWriter],
  );

  /** What is there now has to be saved. */
  const askToSave = useCallback((mine: Open) => {
    if (mine.left) return;
    handOver();
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    mine.asked = { project: mine.project, at: changes.current };
  }, [handOver]);

  const commitRef = useRef<(next: Project) => void>(() => {});
  /**
   * Entry files changed on disk while the project was open. Let the writer choose, and bring the project up to date with the answers.
   * Only after that the app counts those files as known, and the next round of the save may write over them.
   */
  const settleChanged = useCallback(
    async (mine: Open, changed: Record<string, Found>): Promise<void> => {
      handOver();
      const p = (held(mine) ? mine.asked.project : mine.project)!;
      const { conflicts, deleted } = findChanged(p, saved.current, changed);
      for (const title of deleted) tell.current(`“${title || 'Untitled'}” was changed outside Polychronicon before you deleted it. The changed text is in the project’s .trash folder.`);
      const texts = Object.fromEntries(Object.entries(changed).map(([k, x]) => [k, x.text]));
      if (conflicts.length) {
        // Both texts go to .trash before the question: the app can stop while that is open, and an answer can be undone later.
        const ours = new Map(conflicts.map(({ id }) => [id, serializeEntry(p.entries[id])]));
        const nameOf = (id: string) => nameIn(entryPath(p.entries[id])).slice(0, -3);
        const copies: Record<string, string> = {};
        for (const [id, text] of ours) copies[inTrash(`${nameOf(id)} (in the app).md`)] = text;
        for (const [k, text] of Object.entries(texts)) copies[inTrash(`${nameIn(k).slice(0, -3)} (in the file).md`)] = text;
        const { error } = await api.write(mine.root!, copies, [], {});
        if (current.current !== mine) return;
        if (error) throw new Error(error);
        const leftAlone = () => new Error(`another program changed ${conflicts.map(({ id }) => `“${p.entries[id].title || 'Untitled'}”`).join(', ')}, and that was left as it is. Both versions are in the project’s .trash folder`);
        if (mine.left) throw leftAlone();
        const settled = await ask(conflicts, false).catch((err) => {
          throw mine.left ? leftAlone() : err;
        });
        if (current.current !== mine) return;
        handOver(); // what was typed while the window came up
        let next = mine.project!;
        const replaced: string[] = [];
        for (const answer of settled!) {
          const { id } = answer.conflict;
          if (typeof answer.choice === 'number' && answer.choice > 0) {
            const now = serializeEntry(next.entries[id]);
            if (now !== ours.get(id)) dropped.current[`${nameOf(id)} (in the app).md`] = now;
            replaced.push(id);
          }
          next = settleOpen(next, answer);
        }
        commitRef.current(next);
        for (const fn of holders.current) fn(next, replaced);
        askToSave(mine); // the answers go into the file, whatever else is open
      }
      saved.current = { ...saved.current, ...texts };
    },
    [handOver, ask, askToSave],
  );

  /** Saves in rounds: after files that changed on disk are settled, it saves again. Whatever goes wrong ends it with an error. */
  const saveAll = useCallback(async (mine: Open): Promise<void> => {
    for (;;) {
      if (current.current !== mine) return;
      if (!held(mine)) askToSave(mine); // the newest text: this save may have waited for another one
      const { root: r, asked: { project: p, at } } = mine;
      if (!r || !p) return;
      const files = asFound.current ? saved.current : serializeProject(p);
      const { write, remove } = diffFiles(saved.current, files);
      const end = () => {
        if (stuck.current && !mine.left) throw stuck.current; // only now: everything else is saved
        failed.current = false;
        setSaveError(null);
        const clean = changes.current === at;
        if (clean) dirty.current = false;
        setSaveState(clean ? 'saved' : 'pending');
      };
      if (!Object.keys(write).length && !remove.length) return end();
      setSaveState('saving');
      const copies = [...Object.entries(rescueFiles(saved.current, write)).map(([k, v]) => [nameIn(k), v]), ...Object.entries(dropped.current)];
      const known = Object.fromEntries([...Object.keys(write), ...remove].filter((k) => k in saved.current).map((k) => [k, saved.current[k]]));
      const { done, changed, copied, error } = await api.write(r, { ...Object.fromEntries(copies.map(([name, v]) => [inTrash(name), v])), ...write }, remove, known);
      if (current.current !== mine) return; // it was closed, and what this save found out must not be taken for something of the next one
      // file by file: a save that stops halfway must not make the app's own text look like a change from outside
      const before = saved.current;
      saved.current = { ...before, ...copied }; // what is in .trash now is known, so that a save that failed after it makes no second copy
      for (const k of done)
        if (k in files) saved.current[k] = files[k];
        else delete saved.current[k];
      // a folder that had files in it before the project was made is no change by another program
      if (Object.keys(before).length) for (const text of aboutCopied(Object.keys(copied), before, files)) tell.current(text);
      if (error) throw new Error(error);
      dropped.current = {};
      if (Object.keys(changed).length) {
        await settleChanged(mine, changed);
        continue;
      }
      end();
      recorder.current?.saved(withDamaged(p, files)); // no save waits for the history, and nothing that goes wrong there comes back here
      return;
    }
  }, [settleChanged]);

  /** Write what is there now; true when that is on disk. Never ends with an error: the badge says what went wrong, and the next save tries again. */
  const writeNow = useCallback(async (): Promise<boolean> => {
    const mine = current.current;
    askToSave(mine);
    while (saving.current) await saving.current; // one at a time, also when several wait for an answer of the writer
    // Others wait for this too, so an error in it must end here. If not, every later save fails with it.
    const job = saveAll(mine).then(
      () => true,
      (err: unknown) => {
        console.error(err);
        if (current.current === mine) (mine.left ?? fail)(err);
        return false;
      },
    );
    saving.current = job;
    const ok = await job;
    saving.current = null;
    return ok;
  }, [askToSave, saveAll, fail]);

  const interval = useRef(saveEveryMinutes);
  interval.current = saveEveryMinutes;
  const dirty = useRef(false);
  const failed = useRef(false);
  /** counts the changes, so that a save knows whether another one came while it was writing */
  const changes = useRef(0);

  /** While the project is `held`, autosave waits, and `goOn` makes up for it when the project stays open. */
  const autosave = useCallback(() => {
    if (held(current.current)) current.current.due = true;
    else void writeNow();
  }, [writeNow]);
  /** The project stays open after all, and everything is as it was before the question. */
  const goOn = useCallback((mine: Open) => {
    if (held(mine) || !mine.due) return;
    mine.due = false;
    void writeNow();
  }, [writeNow]);

  const scheduleSave = useCallback((quiet = false) => {
    if (!quiet) {
      changes.current++;
      setSaveState('pending');
      dirty.current = true;
    }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    // On an interval, the timer below does the saving (and Ctrl+S / closing save at once).
    if (interval.current === 0) timer.current = window.setTimeout(autosave, SAVE_DELAY);
  }, [autosave]);
  scheduleRef.current = scheduleSave;

  useEffect(() => {
    if (saveEveryMinutes === 0) {
      if (dirty.current) scheduleSave();
      return;
    }
    if (timer.current) void writeNow(); // a save still due under the old setting; later typing follows the new one
    if (saveEveryMinutes < 0) return; // autosave off: only Ctrl+S / the save prompt
    const t = window.setInterval(() => {
      if (dirty.current) autosave();
    }, saveEveryMinutes * 60_000);
    return () => window.clearInterval(t);
  }, [saveEveryMinutes, writeNow, autosave, scheduleSave]);

  /** changes that autosave won't write on its own (interval / off), or a failed save */
  const hasUnsaved = useCallback(() => {
    handOver();
    const { project: p, left } = current.current;
    return !!p && !left && ((dirty.current && interval.current !== 0) || failed.current);
  }, [handOver]);

  /** Save until nothing is left, also what was typed while it was saving, which can take long. False: something could not be saved. `mine`: only this project, not the next one. */
  const saveEverything = useCallback(async (mine?: Open): Promise<boolean> => {
    for (;;) {
      const at = changes.current;
      const ok = await writeNow();
      if (mine && current.current !== mine) return true;
      if (!ok || handOver()) return false;
      if (!dirty.current || changes.current === at) return true; // `dirty` alone could go on for ever
    }
  }, [writeNow, handOver]);

  /** The writer does not want what nobody asked to save. Wait for the saves that were asked for; false: the last one went wrong. */
  const leave = useCallback(async (mine: Open, onError: (err: unknown) => void): Promise<boolean> => {
    mine.left = onError;
    stopAsking.current?.(new Error(NOT_SHOWN));
    let ok = true;
    while (saving.current) ok = await saving.current;
    return ok;
  }, []);

  /**
   * Ask the window that keeps changes to itself. Everything else is saved first, as far as autosave would do that anyway: the question can stay
   * for a long time, and the computer can shut down meanwhile.
   */
  const askDraft = useCallback(async (ask: Leaving) => {
    if (interval.current === 0) await Promise.race([writeNow(), new Promise((done) => window.setTimeout(done, SAVE_BEFORE_QUESTION))]);
    return ask();
  }, [writeNow]);

  useEffect(() => {
    api.onFlush(async (all) => {
      if (all && stopAsking.current) api.waitForMe(true);
      said.current = [];
      const mine = current.current;
      mine.boxes.delete('window');
      const ok = await (all && !mine.left ? saveEverything() : leave(mine, mine.left ?? fail)); // `left` already: "Don't Save" was for the project
      const history = recorder.current?.finish();
      if (history) await Promise.race([history, new Promise((done) => window.setTimeout(done, HISTORY_WAIT))]);
      return { ok, said: said.current };
    });
    api.onStaysOpen(() => {
      const mine = current.current;
      windowCloses.current = false;
      mine.boxes.delete('window');
      if (mine.left === fail) mine.left = null; // another one: the project itself is closing with "Don't Save"
      goOn(mine);
    });
    api.onCloseRequest(() => {
      windowCloses.current = true;
      /** `go`: what the draft needs. What it saves counts as unsaved like any other change. */
      const state = (go?: () => void) => {
        go?.();
        const unsaved = hasUnsaved();
        if (unsaved) current.current.boxes.add('window');
        return { unsaved, name: current.current.project?.name ?? 'this project' };
      };
      const ask = draft.current;
      if (!ask) return state();
      waitForWriter(true);
      const stay = { unsaved: false, name: '', stay: true };
      return askDraft(ask)
        .then((go) => (go ? state(go) : stay))
        .catch((err: unknown) => {
          // without an answer of its own the window would close, as for a page that does not answer
          console.error(err);
          tell.current(notApplied(err));
          return stay;
        })
        .finally(() => waitForWriter(false));
    });
  }, [saveEverything, leave, hasUnsaved, fail, goOn, waitForWriter, askDraft]);

  const commit = useCallback(
    (next: Project, opts: CommitOptions = {}) => {
      const prev = current.current.project;
      if (!prev || next === prev) return;
      if (!opts.quiet) asFound.current = false;
      if (!opts.noUndo) {
        const h = hist.current;
        const now = Date.now();
        const merge = opts.coalesce && h.lastKey === opts.coalesce && now - h.lastAt < 1000;
        if (!merge) {
          h.past.push(prev);
          if (h.past.length > HISTORY_LIMIT) h.past.shift();
        }
        h.future = [];
        h.lastKey = opts.coalesce ?? null;
        h.lastAt = now;
      }
      current.current.project = next;
      setProject(next);
      scheduleSave(opts.quiet);
    },
    [scheduleSave],
  );
  commitRef.current = commit;

  /**
   * The latest project. `project` below is the one last drawn, which can be older, and a menu, a window or a command that waits keeps it for long.
   * Null when the project it was asked for is no longer open: a command that had to wait then changes nothing.
   */
  const latest = useCallback(() => (current.current.root === root ? current.current.project : null), [root]);

  /**
   * Change the latest project. There is no other way to change it, so that no command can put an older one back.
   * Make the result from `p`. The type checker does not see `update(() => …)` with something made from `project`, and text is then lost without a message.
   */
  const update = useCallback(
    (fn: (p: Project) => Project, opts: CommitOptions = {}) => {
      const cur = latest();
      if (cur) commit(fn(cur), opts);
    },
    [latest, commit],
  );

  /** undo and redo change the project, not which view and tabs are open */
  const travel = useCallback(
    (from: Project[], to: Project[]) => {
      const target = from.pop();
      const cur = current.current.project;
      if (!target || !cur) return;
      to.push(cur);
      hist.current.lastKey = null;
      const next = { ...target, view: { ...target.view, workspace: cur.view.workspace } };
      current.current.project = next;
      setProject(next);
      scheduleSave();
    },
    [scheduleSave],
  );
  const undo = useCallback(() => travel(hist.current.past, hist.current.future), [travel]);
  const redo = useCallback(() => travel(hist.current.future, hist.current.past), [travel]);

  /** Another project takes the place of the one that was open, or none does. What says how saving went belongs to a project, and ends with it. */
  const swap = useCallback((dir: string | null, p: Project | null) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    stuck.current = null;
    dirty.current = false;
    failed.current = false;
    setSaveError(null);
    setSaveState('saved');
    hist.current = { past: [], future: [], lastKey: null, lastAt: 0 };
    current.current = opened(dir, p, changes.current);
    recorder.current = null;
    if (dir && p) {
      const mine = new Recorder(() => withDamaged(p, serializeProject(p)), {
        add: (files, about, check) => api.addVersion(dir, files, about, check),
        tell: (why) => recorder.current === mine && tell.current(`The version history of this project could not be written: ${reasonOf(why)}. The project itself is saved. The app tries it again.`),
        now: () => Date.now(),
      });
      recorder.current = mine;
    }
    setRoot(dir);
    setProject(p);
  }, []);

  /** Keep the project as it is now in the history. Ends with an error when that did not work. */
  const keepVersion = useCallback(async (name: string) => {
    const notPassed = handOver();
    if (notPassed) throw notPassed;
    const p = current.current.project!;
    await recorder.current!.keep(withDamaged(p, serializeProject(p)), 'named', name);
  }, [handOver]);

  /**
   * Put something of an earlier version in the place of what is there now, as one step that can be undone. The project as it is now is kept in the
   * history first, and when that fails, nothing is changed.
   */
  const restore = useCallback(async (make: (p: Project) => Project) => {
    const mine = recorder.current!;
    try {
      for (let kept: Project | null = null; ; ) {
        const notPassed = handOver();
        if (notPassed) throw notPassed;
        if (recorder.current !== mine) throw new Error('The project was closed.');
        if (kept === current.current.project) break; // nothing was changed while it was written
        kept = current.current.project!;
        await mine.keep(withDamaged(kept, serializeProject(kept)), 'restore');
      }
    } catch (err) {
      throw new Error(`Nothing was changed, because the present state could not be kept first: ${reasonOf(messageOf(err))}`);
    }
    commitRef.current(make(current.current.project!));
    setRestored((n) => n + 1);
  }, [handOver]);

  /** Counts the projects that were chosen. One can take long to read, and only the last one opens: an earlier one must not come in the place of a project that is written in. */
  const chosen = useRef(0);

  /** Open a project. First the writer chooses between the versions of an entry, if there are any; null: cancelled, or another one was chosen meanwhile, and nothing was changed. */
  const load = useCallback(async (dir: string) => {
    const turn = ++chosen.current;
    const { files: all, unreadable } = await api.readAll(dir);
    if (chosen.current !== turn) return null;
    const conflicts = findConflicts(all);
    let settled: Settled[] | null = [];
    if (conflicts.length) {
      parseProject(all, unreadable); // no questions about a project that can't be opened
      const times = await api.modified(dir, conflicts.flatMap((c) => c.versions.map((v) => v.path!)));
      if (chosen.current !== turn) return null;
      settled = await ask(findConflicts(all, times), true);
      if (!settled) return null;
    }
    const { project: p, known, differs, dropped: left } = openProject(all, settled, unreadable);
    tell.current(null);
    for (const text of [...aboutDamaged(p), ...aboutCircles(p)]) tell.current(text);
    saved.current = known;
    dropped.current = Object.fromEntries(Object.entries(left).map(([k, text]) => [nameIn(k), text]));
    asFound.current = (savedUnderOldName(known) || savedByOlderVersion(known)) && !settled.length; // an answer is a change by the writer
    const writes = differs && !asFound.current;
    swap(dir, p);
    if (writes) setSaveState('pending');
    if (settled.length) await writeNow(); // at once, whatever autosave does
    else if (writes) scheduleSave();
    // Nothing waits for this: the project is open, whatever is in those files.
    api.secondFiles(dir).then((others) => {
      if (current.current.root === dir) for (const text of aboutSecond(others, all)) tell.current(text);
    }, console.error);
    await api.addRecent(dir, p.name);
    return p;
  }, [scheduleSave, writeNow, ask, swap]);

  const create = useCallback(async (dir: string, p: Project) => {
    const turn = ++chosen.current;
    await api.createProject(dir);
    if (chosen.current !== turn) return;
    tell.current(null);
    saved.current = {};
    dropped.current = {};
    asFound.current = false;
    swap(dir, p);
    await writeNow();
    await api.addRecent(dir, p.name);
  }, [writeNow, swap]);

  /** Close the project. When something is not saved, the writer is asked. Ends with an error when it had to stay open. */
  const close = useCallback(async () => {
    const mine = current.current;
    if (mine.left || closingDraft.current) return; // it is closing already
    let go: (() => void) | null = null;
    if (draft.current) {
      closingDraft.current = true;
      go = await askDraft(draft.current).finally(() => (closingDraft.current = false));
      if (!go || current.current !== mine || windowCloses.current) return; // stay, or the window closes now and goes on from here
    }
    const knew = failed.current; // the badge said that saving does not work
    let choice: 'save' | 'discard' | 'cancel' = 'save';
    try {
      go?.();
    } catch (err) {
      console.error(err);
      throw new Error(notApplied(err));
    }
    if (hasUnsaved()) {
      mine.boxes.add('project');
      choice = await api.askUnsaved(mine.project!.name).finally(() => mine.boxes.delete('project'));
      if (current.current !== mine) return; // it was closed twice, and the next one can be open
    }
    if (choice === 'cancel') return goOn(mine);
    if (choice === 'save') {
      if (!(await saveEverything(mine))) throw new Error('The project could not be saved, so it was left open.');
    } else {
      let why: unknown;
      const ok = await leave(mine, (err) => (why = err));
      if (!ok && current.current === mine) {
        const reason = reasonOf(messageOf(why));
        if (!knew) {
          mine.left = null;
          fail(why);
          goOn(mine);
          throw new Error(`The last save did not work, so the project was left open: ${reason}. Choose “Don’t Save” again to close it without that.`);
        }
        // The writer knew, and wants to leave. Staying open again could go on for ever.
        tell.current(`The last save of “${mine.project!.name}” before it was closed was not complete: ${reason}.`);
      }
    }
    if (current.current !== mine) return;
    swap(null, null);
    force((n) => n + 1);
  }, [hasUnsaved, saveEverything, leave, fail, goOn, swap, askDraft]);

  return {
    root,
    project,
    latest,
    update,
    undo,
    redo,
    canUndo: hist.current.past.length > 0,
    canRedo: hist.current.future.length > 0,
    load,
    create,
    close,
    onHandOver,
    onLeaving,
    handOver,
    pass,
    onReplaced,
    keepVersion,
    restore,
    restored,
    question,
    save: writeNow,
    saveState,
    saveError,
  };
}
