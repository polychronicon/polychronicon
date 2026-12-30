// Bridge to the Electron main process. In a plain browser (for quick UI work) an
// in-memory stand-in is used instead so the app still runs.

import type { Found } from '../core/format';
import type { About, Files, OfEntry, Version } from '../core/versionFiles';

/** what became of a save */
export interface Written {
  /** the files that were written or removed */
  done: string[];
  /** Entry files that are not as the app knows them, so they were left as they are. Everything else was written. */
  changed: Record<string, Found>;
  /** Other files that were not as the app knew them: their texts, of which there is a copy in `.trash` now. */
  copied: Record<string, string>;
  /** why it stopped halfway */
  error?: string;
}

/** What the page says when the window wants to close. */
export interface CloseState {
  unsaved: boolean;
  /** of the project */
  name: string;
  /** the writer went back to something: the window stays open */
  stay?: boolean;
}

/** what became of the save before the window closes */
export interface Flushed {
  ok: boolean;
  /** Messages that came up during it. The window goes away with them, so they are shown once more, by the system. */
  said: string[];
}

export interface Api {
  isElectron: boolean;
  newProjectDialog(): Promise<string | null>;
  openProjectDialog(): Promise<string | null>;
  createProject(root: string): Promise<void>;
  /** `unreadable`: why the system could not read a file, by its path */
  readAll(root: string): Promise<{ files: Record<string, string>; unreadable: Record<string, string> }>;
  /** Files in the folder that by their name are a second project.json or timeline.json. They are no part of `readAll`: what is in there is saved, and taken away. */
  secondFiles(root: string): Promise<Record<string, string>>;
  /** when files were last changed, as the system keeps it */
  modified(root: string, paths: string[]): Promise<Record<string, number>>;
  /**
   * `known`: these files as the app last read or wrote them. An entry file that is different now is not touched, but reported.
   * Of any other file that says something else now (see `holdsNews`), a copy goes to `.trash` before it is written over. Without that copy it is left alone.
   */
  write(root: string, write: Record<string, string>, remove: string[], known: Record<string, string>): Promise<Written>;
  /** Keep a version of the project in `.history`. `check`: also look whether the texts that are there are whole. Gives the version that holds these files. */
  addVersion(root: string, files: Files, about: About, check: boolean): Promise<string>;
  /** the last ones first; `before`: only those that are older than this one */
  listVersions(root: string, count: number, before: string | null): Promise<{ versions: Version[]; more: boolean }>;
  /** By the path of each file: the name under which its text is kept, for `readStored`. `missing`: the paths of the texts that are not there. Null: the version is not all there. */
  openVersion(root: string, id: string): Promise<{ names: Record<string, string>; missing: string[] } | null>;
  /** null: that text is not there, or not whole */
  readStored(root: string, names: string[]): Promise<Record<string, string | null>>;
  /** every different text that was kept of an entry, by the name under which it is kept */
  versionsOfEntry(root: string, id: string): Promise<OfEntry[]>;
  pickImage(root: string): Promise<string | null>;
  importImagePath(root: string, src: string): Promise<string>;
  readAsset(root: string, rel: string): Promise<string>;
  /** Asks where, and writes one file there. `content`: a text, or the parts of a file that is a zip. Gives the place, or null when the writer cancelled. */
  exportFile(name: string, format: { label: string; ext: string }, content: string | Record<string, string>): Promise<string | null>;
  showFolder(root: string): Promise<string>;
  /** show one file of the project in its folder */
  showFile(root: string, path: string): Promise<void>;
  getRecent(): Promise<{ path: string; name: string }[]>;
  addRecent(root: string, name: string): Promise<void>;
  readClipboard(): Promise<string>;
  writeClipboard(text: string): Promise<void>;
  getSettings(): Promise<Record<string, unknown>>;
  setSettings(s: Record<string, unknown>): Promise<void>;
  editCommand(cmd: 'cut' | 'copy' | 'paste' | 'selectAll'): Promise<void>;
  replaceMisspelling(word: string): Promise<void>;
  addToDictionary(word: string): Promise<void>;
  onSpellParams(fn: (p: { word: string; suggestions: string[] }) => void): () => void;
  setFullScreen(on: boolean): Promise<void>;
  onFullScreen(fn: (on: boolean) => void): () => void;
  /** Save before the window closes. `all`: false when the writer does not want to save, so only the saves that were asked for have to end. */
  onFlush(fn: (all: boolean) => Promise<Flushed>): void;
  /** The window that wants to close has to wait for an answer of the writer, however long that takes. False: the answer is there, and the save goes on. */
  waitForMe(on: boolean): void;
  /** the window wants to close: report whether there are changes autosave won't write. A promise: the writer is asked something first (`waitForMe`). */
  onCloseRequest(fn: () => CloseState | Promise<CloseState>): void;
  /** the window that was to close stays open after all */
  onStaysOpen(fn: () => void): void;
  /** Save / Don't Save / Cancel */
  askUnsaved(name: string): Promise<'save' | 'discard' | 'cancel'>;
  onMenuCommand(fn: (cmd: string) => void): () => void;
  platform: string;
}

function memoryApi(): Api {
  const disk = new Map<string, Record<string, string>>();
  const recent: { path: string; name: string }[] = [];
  let n = 0;
  let clip = '';
  let settings: Record<string, unknown> = {};
  return {
    isElectron: false,
    async newProjectDialog() {
      n += 1;
      return `/memory/Project ${n}`;
    },
    async openProjectDialog() {
      return recent[0]?.path ?? null;
    },
    async createProject(root) {
      if (disk.has(root)) throw new Error('There is already a project in that folder.');
      disk.set(root, {});
    },
    async readAll(root) {
      return { files: { ...(disk.get(root) ?? {}) }, unreadable: {} };
    },
    async secondFiles() {
      return {};
    },
    async modified() {
      return {};
    },
    async write(root, write, remove) {
      const files = disk.get(root) ?? {};
      Object.assign(files, write);
      for (const r of remove) delete files[r];
      disk.set(root, files);
      return { done: [...Object.keys(write), ...remove], changed: {}, copied: {} };
    },
    async addVersion() {
      return '';
    },
    async listVersions() {
      return { versions: [], more: false };
    },
    async openVersion() {
      return null;
    },
    async readStored() {
      return {};
    },
    async versionsOfEntry() {
      return [];
    },
    async pickImage() {
      return null;
    },
    async importImagePath() {
      throw new Error('Images need the desktop app.');
    },
    async readAsset() {
      return '';
    },
    async exportFile(name, { ext }, content) {
      if (typeof content !== 'string') throw new Error('Word files need the desktop app.');
      const blob = new Blob([content], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${name}.${ext}`;
      a.click();
      return a.download;
    },
    async showFile() {},
    async showFolder(root) {
      return root;
    },
    async getRecent() {
      return [...recent];
    },
    async addRecent(root, name) {
      const i = recent.findIndex((r) => r.path === root);
      if (i >= 0) recent.splice(i, 1);
      recent.unshift({ path: root, name });
    },
    async readClipboard() {
      return clip;
    },
    async writeClipboard(text) {
      clip = text;
    },
    async getSettings() {
      return { ...settings };
    },
    async setSettings(s) {
      settings = { ...s };
    },
    async editCommand(cmd) {
      document.execCommand(cmd);
    },
    async replaceMisspelling() {},
    async addToDictionary() {},
    onSpellParams() {
      return () => {};
    },
    async setFullScreen(on) {
      if (on) await document.documentElement.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    },
    onFullScreen() {
      return () => {};
    },
    onFlush() {},
    onStaysOpen() {},
    waitForMe() {},
    onCloseRequest() {},
    async askUnsaved(name: string) {
      const save = window.confirm(`Save the changes to “${name}”? (Cancel = don’t save)`);
      return save ? 'save' : 'discard';
    },
    onMenuCommand: () => () => {},
    platform: navigator.platform.toLowerCase().includes('mac') ? 'darwin' : 'other',
  };
}

export const api: Api = (window as unknown as { polychronicon?: Api }).polychronicon ?? memoryApi();
