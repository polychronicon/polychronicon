import { contextBridge, ipcRenderer } from 'electron';
import type { About, Files, OfEntry, Version } from '../src/core/versionFiles';
import type { CloseState, Flushed, Written } from '../src/platform/api';

const api = {
  isElectron: true,
  newProjectDialog: (): Promise<string | null> => ipcRenderer.invoke('dialog:newProject'),
  openProjectDialog: (): Promise<string | null> => ipcRenderer.invoke('dialog:openProject'),
  createProject: (root: string): Promise<void> => ipcRenderer.invoke('project:create', root),
  readAll: (root: string): Promise<{ files: Record<string, string>; unreadable: Record<string, string> }> => ipcRenderer.invoke('project:readAll', root),
  secondFiles: (root: string): Promise<Record<string, string>> => ipcRenderer.invoke('project:secondFiles', root),
  modified: (root: string, paths: string[]): Promise<Record<string, number>> => ipcRenderer.invoke('project:modified', root, paths),
  write: (root: string, write: Record<string, string>, remove: string[], known: Record<string, string>): Promise<Written> =>
    ipcRenderer.invoke('project:write', root, write, remove, known),
  pickImage: (root: string): Promise<string | null> => ipcRenderer.invoke('asset:pickImage', root),
  importImagePath: (root: string, src: string): Promise<string> => ipcRenderer.invoke('asset:importPath', root, src),
  readAsset: (root: string, rel: string): Promise<string> => ipcRenderer.invoke('asset:read', root, rel),
  addVersion: (root: string, files: Files, about: About, check: boolean): Promise<string> => ipcRenderer.invoke('history:add', root, files, about, check),
  listVersions: (root: string, count: number, before: string | null): Promise<{ versions: Version[]; more: boolean }> => ipcRenderer.invoke('history:list', root, count, before),
  openVersion: (root: string, id: string): Promise<{ names: Record<string, string>; missing: string[] } | null> => ipcRenderer.invoke('history:open', root, id),
  readStored: (root: string, names: string[]): Promise<Record<string, string | null>> => ipcRenderer.invoke('history:read', root, names),
  versionsOfEntry: (root: string, id: string): Promise<OfEntry[]> => ipcRenderer.invoke('history:ofEntry', root, id),
  exportFile: (name: string, format: { label: string; ext: string }, content: string | Record<string, string>): Promise<string | null> => ipcRenderer.invoke('export:file', name, format, content),
  showFolder: (root: string): Promise<string> => ipcRenderer.invoke('shell:showFolder', root),
  showFile: (root: string, file: string): Promise<void> => ipcRenderer.invoke('shell:showFile', root, file),
  getRecent: (): Promise<{ path: string; name: string }[]> => ipcRenderer.invoke('recent:get'),
  addRecent: (root: string, name: string): Promise<void> => ipcRenderer.invoke('recent:add', root, name),
  readClipboard: (): Promise<string> => ipcRenderer.invoke('clipboard:read'),
  writeClipboard: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text),
  getSettings: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('settings:get'),
  setSettings: (s: Record<string, unknown>): Promise<void> => ipcRenderer.invoke('settings:set', s),
  editCommand: (cmd: 'cut' | 'copy' | 'paste' | 'selectAll'): Promise<void> => ipcRenderer.invoke('edit:run', cmd),
  replaceMisspelling: (word: string): Promise<void> => ipcRenderer.invoke('spell:replace', word),
  addToDictionary: (word: string): Promise<void> => ipcRenderer.invoke('spell:add', word),
  onSpellParams: (fn: (p: { word: string; suggestions: string[] }) => void) => {
    const h = (_e: unknown, p: { word: string; suggestions: string[] }) => fn(p);
    ipcRenderer.on('spell:params', h);
    return () => {
      ipcRenderer.removeListener('spell:params', h);
    };
  },
  setFullScreen: (on: boolean): Promise<void> => ipcRenderer.invoke('window:setFullScreen', on),
  onFullScreen: (fn: (on: boolean) => void) => {
    const h = (_e: unknown, on: boolean) => fn(on);
    ipcRenderer.on('window:fullscreen', h);
    return () => {
      ipcRenderer.removeListener('window:fullscreen', h);
    };
  },
  onFlush: (fn: (all: boolean) => Promise<Flushed>) => {
    ipcRenderer.removeAllListeners('app:flush');
    ipcRenderer.on('app:flush', async (_e, id: number, all: boolean) => {
      let end: Flushed = { ok: false, said: [] };
      try {
        end = await fn(all);
      } finally {
        ipcRenderer.send('app:flushed', end, id);
      }
    });
  },
  waitForMe: (on: boolean) => ipcRenderer.send('app:wait', on),
  onCloseRequest: (fn: () => CloseState | Promise<CloseState>) => {
    ipcRenderer.removeAllListeners('app:close-request');
    ipcRenderer.on('app:close-request', async (_e, id: number) => {
      let state: CloseState = { unsaved: false, name: '' };
      try {
        state = await fn();
      } finally {
        ipcRenderer.send('app:close-state', state, id);
      }
    });
  },
  askUnsaved: (name: string) => ipcRenderer.invoke('dialog:unsaved', name),
  onStaysOpen: (fn: () => void) => {
    ipcRenderer.removeAllListeners('app:stays-open');
    ipcRenderer.on('app:stays-open', () => fn());
  },
  onMenuCommand: (fn: (cmd: string) => void) => {
    const h = (_e: unknown, cmd: string) => fn(cmd);
    ipcRenderer.on('menu:command', h);
    return () => {
      ipcRenderer.removeListener('menu:command', h);
    };
  },
  platform: process.platform,
};

contextBridge.exposeInMainWorld('polychronicon', api);
export type PolychroniconApi = typeof api;
