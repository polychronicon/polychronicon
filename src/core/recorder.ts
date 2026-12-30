// Decides when a version of the open project is kept. It is told of every save that worked, and nothing ever waits for it: a history that
// fails gives one message and is tried again, and the save has nothing to do with it.

import { type About, type Files, forHistory, sameFiles, type Why, wordsGone } from './versionFiles';

/** while something changes, a version is kept this often */
export const EVERY = 10 * 60_000;
/** when this many words are gone, the project as it was before is kept */
export const MANY = 50;
/** after something went wrong, it is tried again after this time */
export const AGAIN = 60_000;

export interface Outside {
  /** ends with an error when the version could not be kept. `check`: also look whether the texts that are there are whole */
  add: (files: Files, about: About, check: boolean) => Promise<unknown>;
  /** the version could not be kept */
  tell: (why: string) => void;
  now: () => number;
}

interface State {
  files: Files;
  /** when the project was like this */
  at: number;
}

/** For one project, from opening to closing. */
export class Recorder {
  /** The project before words went away: it moves along as long as there is not less than in it. */
  private high: State | null = null;
  /** the project at the last save */
  private prev: State | null = null;
  private last: number;
  private readonly opened: number;
  private changed = false;
  private checked = false;
  private told = false;
  private again = 0;
  private todo: (State & { why: Why })[] = [];
  private readonly kept = new WeakSet<Files>();
  private running: Promise<void> | null = null;

  /** `start`: the files of the project as it was opened. It is asked for only when something was saved. */
  constructor(private readonly start: () => Files, private readonly outside: Outside) {
    this.opened = this.last = outside.now();
  }

  /** The project was saved, and these are its files now. */
  saved(files: Files): void {
    try {
      const now = this.outside.now();
      const state = { files: forHistory(files), at: now };
      this.high ??= { files: forHistory(this.start()), at: this.opened };
      if (!this.changed) {
        if (sameFiles(this.high.files, state.files)) return; // only looked at
        this.changed = true;
        this.last = now;
        this.put(this.high, 'start');
      }
      // words can go away at once, or a few at each save
      const from = this.prev && wordsGone(this.prev.files, state.files).gone >= MANY ? this.prev : this.high;
      const { gone, more } = wordsGone(from.files, state.files);
      if (gone >= MANY) this.put(from, 'before');
      if (gone >= MANY || more >= 0) this.high = state;
      this.prev = state;
      if (now - this.last >= EVERY) {
        this.last = now;
        this.put(state, 'time');
      }
      if (this.todo.length && now >= this.again) this.run();
    } catch (err) {
      this.failed(err);
    }
  }

  /** Keep these files now. Ends with an error when that did not work. */
  async keep(files: Files, why: Why, name?: string): Promise<void> {
    await this.running;
    const state = { files: forHistory(files), at: this.outside.now() };
    const before = this.prev;
    await this.add({ ...state, why, name });
    // a save that came while it was written is newer than this state: what it brought must still count when it is deleted
    if (this.prev === before) this.high = this.prev = state;
    [this.last, this.changed] = [state.at, true];
  }

  /** Before the app closes: also try again what failed. Null: there is nothing to wait for. Never ends with an error. */
  finish(): Promise<void> | null {
    if (this.todo.length) this.run();
    return this.running;
  }

  private put(state: State, why: Why): void {
    if (this.kept.has(state.files)) return;
    this.kept.add(state.files);
    this.todo.push({ ...state, why });
    if (this.todo.length > 5) this.todo.splice(1, 1); // it has failed for long: the first one and the last ones matter most
  }

  private async add({ files, at, why, name }: State & { why: Why; name?: string }): Promise<void> {
    await this.outside.add(files, { at: new Date(at).toISOString(), why, ...(name ? { name } : {}) }, !this.checked);
    this.checked = true;
    this.told = false;
  }

  private run(): void {
    this.running ??= (async () => {
      try {
        for (let next = this.todo[0]; next; next = this.todo[0]) {
          await this.add(next);
          this.todo = this.todo.filter((x) => x !== next);
        }
      } catch (err) {
        this.failed(err);
      } finally {
        this.running = null;
      }
    })();
  }

  private failed(err: unknown): void {
    console.error(err);
    this.again = this.outside.now() + AGAIN;
    if (!this.told) this.outside.tell(err instanceof Error && err.message ? err.message : String(err));
    this.told = true;
  }
}
