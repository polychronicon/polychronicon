import { fillNoScreen, hiddenWindow, outOfSight, showOutOfSight } from './outOfSight'; // first: in a test, an error from here on ends the app
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, type MenuItemConstructorOptions, screen, session, shell } from 'electron';
import { promises as fs, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { holdsNews, secondOf } from '../src/core/synced';
import type { About, Files } from '../src/core/versionFiles';
import { type Box, openingPlace, toRemember } from '../src/core/windowPlace';
import type { Flushed, Written } from '../src/platform/api';
import { atomicWrite, inside } from './files';
import { addVersion, listVersions, openVersion, readStored, versionsOfEntry } from './history';
import { copyOldSettings } from './oldSettings';
import { zip } from './zip';

const isDev = !!process.env.VITE_DEV_SERVER_URL;
if (process.env.POLYCHRONICON_USER_DATA) app.setPath('userData', process.env.POLYCHRONICON_USER_DATA);
copyOldSettings(app.getPath('userData'));

let win: BrowserWindow | null = null;
let allowClose = false;
let closing = false;
/** the user asked to quit the app (⌘Q / Quit), not just to close the window */
let quitting = false;
const isMac = process.platform === 'darwin';

let asked = 0;

/**
 * Ask the renderer something. `reply`: what it says, or undefined when its process is gone. `late(ms)`: true when there is still no reply
 * after that time. While the renderer waits for the writer, no time passes.
 */
function ask<T>(w: BrowserWindow, channel: string, answer: string, ...about: unknown[]) {
  const id = ++asked; // an answer that comes too late is not taken for that to a later question
  let waits = false;
  let since = 0;
  const reply = new Promise<T | undefined>((resolve) => {
    const end = (value?: T) => {
      ipcMain.removeListener(answer, handler);
      ipcMain.removeListener('app:wait', wait);
      w.webContents.removeListener('render-process-gone', gone);
      resolve(value);
    };
    const gone = () => end();
    const handler = (e: Electron.IpcMainEvent, value: T, to: number) => e.sender === w.webContents && to === id && end(value);
    const wait = (e: Electron.IpcMainEvent, on: boolean) => {
      if (e.sender !== w.webContents) return;
      waits = on;
      since = Date.now();
    };
    ipcMain.on(answer, handler);
    ipcMain.on('app:wait', wait);
    w.webContents.on('render-process-gone', gone);
    w.webContents.send(channel, id, ...about);
  });
  const late = (ms: number) =>
    new Promise<true>((resolve) => {
      since = Date.now();
      const clock = setInterval(() => {
        if (waits || Date.now() - since < ms) return;
        clearInterval(clock);
        resolve(true);
      }, 50);
      void reply.then(() => clearInterval(clock));
    });
  return { reply, late };
}

/**
 * Save before the window closes, or without `all` only wait for the saves that were asked for: closing would cut them off.
 * When that takes long, the writer decides. False: the window stays open.
 */
async function saveFirst(w: BrowserWindow, all: boolean): Promise<boolean> {
  const { reply, late } = ask<Flushed>(w, 'app:flush', 'app:flushed', all);
  for (let ms = 8000; await Promise.race([reply.then(() => false), late(ms)]); ms = 15_000) {
    const box = new AbortController();
    void reply.then(() => box.abort()); // the save has ended after all: the question goes away
    const { response } = await dialog.showMessageBox(w, {
      type: 'warning',
      buttons: ['Keep Waiting', 'Close Without Saving', 'Cancel'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
      message: 'Polychronicon is still saving the project.',
      detail: 'This takes longer than usual. Maybe the drive or the network folder with the project does not answer. With “Keep Waiting”, Polychronicon closes as soon as everything is saved. If you close without saving, the last changes are lost.',
      signal: box.signal,
    });
    if (box.signal.aborted) break;
    if (response !== 0) return response === 1;
  }
  const end = await reply;
  if (!end) return true; // the page is gone, and what was not saved with it
  if (!end.ok) {
    const r = await dialog.showMessageBox(w, {
      type: 'error',
      buttons: ['Close Without Saving', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      message: 'Polychronicon couldn’t save the project.',
      detail: 'Close anyway and lose the unsaved changes, or cancel and try saving again?',
    });
    return r.response === 0;
  }
  if (end.said.length) await dialog.showMessageBox(w, { type: 'info', buttons: ['OK'], noLink: true, message: all ? 'The project is saved.' : 'The last save is done.', detail: end.said.join('\n\n') });
  return true;
}

/** Save / Don't Save / Cancel, as a native dialog. */
async function askUnsaved(w: BrowserWindow | null, name: string, closingWhat: 'window' | 'project'): Promise<'save' | 'discard' | 'cancel'> {
  const opts: Electron.MessageBoxOptions = {
    type: 'warning',
    buttons: ['Save', 'Don’t Save', 'Cancel'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
    title: 'Unsaved changes',
    message: `Do you want to save the changes to “${name}”?`,
    detail: closingWhat === 'window' ? 'If you don’t save, the changes since the last save are lost when Polychronicon closes.' : 'If you don’t save, the changes since the last save are lost when the project closes.',
  };
  const r = w ? await dialog.showMessageBox(w, opts) : await dialog.showMessageBox(opts);
  return (['save', 'discard', 'cancel'] as const)[r.response] ?? 'cancel';
}

/** where the window was when it was closed. A test window has its own place, and leaves this alone. */
const windowFile = () => path.join(app.getPath('userData'), 'window.json');

function windowPlace() {
  let saved: unknown = null;
  try {
    if (!outOfSight) saved = JSON.parse(readFileSync(windowFile(), 'utf8'));
  } catch {
    // the first time, or a file that can't be read: the usual size
  }
  const main = screen.getPrimaryDisplay();
  return openingPlace(saved, [main, ...screen.getAllDisplays().filter((d) => d.id !== main.id)].map((d) => d.workArea));
}

/** what the window was given when it opened, and what it measured then */
let opened: { given: Box; measured: Box } | null = null;

async function rememberWindow(w: BrowserWindow) {
  if (!opened) return;
  try {
    await atomicWrite(windowFile(), JSON.stringify({ ...toRemember(w.getNormalBounds(), opened), maximized: w.isMaximized() }, null, 2));
  } catch (err) {
    console.error(err); // no reason to keep the window open
  }
}

function createWindow() {
  const { box, maximized, least } = windowPlace();
  win = new BrowserWindow({
    ...box,
    minWidth: least.width,
    minHeight: least.height,
    backgroundColor: '#16171b',
    title: 'Polychronicon',
    ...(process.platform === 'win32' ? { icon: path.join(__dirname, 'icon.ico') } : {}), // on a Mac it comes from the program
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...(outOfSight ? { backgroundThrottling: false } : {}),
    },
    ...(outOfSight ? hiddenWindow() : {}),
  });
  win.setMenuBarVisibility(false);
  if (outOfSight) showOutOfSight(win);
  else {
    win.setBounds(box); // on a screen that enlarges, a new window comes out a few pixels larger
    opened = { given: box, measured: win.getNormalBounds() };
    if (maximized) win.maximize();
  }
  if (isDev) win.loadURL(process.env.VITE_DEV_SERVER_URL!);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // Before the window goes away: save, or ask Save / Don't Save / Cancel when there are
  // unsaved changes that autosave wouldn't write anyway (interval or no autosave).
  allowClose = false;
  win.on('close', (e) => {
    const w = win;
    if (allowClose || !w) return;
    e.preventDefault();
    if (closing) return;
    closing = true;
    void (async () => {
      const about = ask<{ unsaved: boolean; name: string }>(w, 'app:close-request', 'app:close-state');
      const state = await Promise.race([about.reply, about.late(3000).then(() => undefined)]);
      const action = state?.unsaved ? await askUnsaved(w, state.name, 'window') : 'save';
      if (action === 'cancel' || !(await saveFirst(w, action === 'save'))) {
        closing = false;
        quitting = false;
        w.webContents.send('app:stays-open');
        return;
      }
      await rememberWindow(w);
      allowClose = true;
      closing = false;
      w.close();
    })();
  });
  // Spelling: forward the spellchecker's view of a right-click to the renderer's own menu.
  win.webContents.on('context-menu', (_e, params) => {
    win?.webContents.send('spell:params', { word: params.misspelledWord, suggestions: params.dictionarySuggestions });
  });
  win.on('enter-full-screen', () => win?.webContents.send('window:fullscreen', true));
  win.on('leave-full-screen', () => win?.webContents.send('window:fullscreen', false));
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  if (!isDev) {
    session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
      cb({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': ["default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'"],
        },
      });
    });
  }
  buildMenu();
  createWindow();
});
app.on('before-quit', () => {
  quitting = true;
});
// macOS apps stay open without windows, unless the user quit
app.on('window-all-closed', () => {
  if (!isMac || quitting) app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

/** macOS needs a real application menu: without one ⌘C / ⌘V / ⌘Z / ⌘Q don't work.
 *  On Windows and Linux the menu bar stays hidden. */
function buildMenu() {
  if (!isMac) return;
  const send = (cmd: string) => () => win?.webContents.send('menu:command', cmd);
  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'Cmd+,', click: send('settings') },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'File',
      submenu: [
        { label: 'Save', accelerator: 'Cmd+S', click: send('save') },
        { type: 'separator' },
        { role: 'close' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'selectAll' },
      ],
    },
    { label: 'View', submenu: [{ role: 'togglefullscreen' }, ...(isDev ? [{ role: 'toggleDevTools' } as MenuItemConstructorOptions] : [])] },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle('dialog:unsaved', (e, name: string) => askUnsaved(BrowserWindow.fromWebContents(e.sender), String(name), 'project'));

// ---------------------------------------------------------------- helpers

async function exists(p: string) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

// ---------------------------------------------------------------- recent projects

const recentFile = () => path.join(app.getPath('userData'), 'recent.json');

async function getRecent(): Promise<{ path: string; name: string }[]> {
  try {
    const list = JSON.parse(await fs.readFile(recentFile(), 'utf8'));
    const out = [];
    for (const r of list) if (await exists(path.join(r.path, 'project.json'))) out.push(r);
    return out;
  } catch {
    return [];
  }
}

ipcMain.handle('recent:get', () => getRecent());
ipcMain.handle('recent:add', async (_e, root: string, name: string) => {
  const list = (await getRecent()).filter((r) => r.path !== root);
  list.unshift({ path: root, name });
  await atomicWrite(recentFile(), JSON.stringify(list.slice(0, 12), null, 2));
});

// ---------------------------------------------------------------- dialogs

ipcMain.handle('dialog:newProject', async () => {
  if (process.env.POLYCHRONICON_TEST_DIR) return process.env.POLYCHRONICON_TEST_DIR; // automated tests only
  const r = await dialog.showSaveDialog(win!, {
    title: 'Create a new project folder',
    buttonLabel: 'Create project',
    defaultPath: path.join(app.getPath('documents'), 'My World'),
    properties: ['createDirectory', 'showOverwriteConfirmation'],
  });
  return r.canceled ? null : r.filePath ?? null;
});

ipcMain.handle('dialog:openProject', async () => {
  if (process.env.POLYCHRONICON_TEST_DIR) return process.env.POLYCHRONICON_TEST_DIR;
  const r = await dialog.showOpenDialog(win!, { title: 'Open a project folder', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0] ?? null;
});

// ---------------------------------------------------------------- project files

ipcMain.handle('project:create', async (_e, root: string) => {
  if (await exists(path.join(root, 'project.json'))) throw new Error('There is already a project in that folder.');
  await fs.mkdir(path.join(root, 'entries'), { recursive: true });
  await fs.mkdir(path.join(root, 'assets'), { recursive: true });
});

ipcMain.handle('project:readAll', async (_e, root: string) => {
  const files: Record<string, string> = {};
  for (const f of ['project.json', 'timeline.json']) {
    const p = path.join(root, f);
    if (await exists(p)) files[f] = await fs.readFile(p, 'utf8');
  }
  for (const [folder, ext] of [['entries', '.md'], ['novels', '.json']]) {
    const dir = path.join(root, folder);
    if (!(await exists(dir))) continue;
    for (const name of await fs.readdir(dir)) {
      if (name.endsWith(ext)) files[`${folder}/${name}`] = await fs.readFile(path.join(dir, name), 'utf8');
    }
  }
  return files;
});

ipcMain.handle('project:secondFiles', async (_e, root: string) => {
  const names = (await fs.readdir(root, { withFileTypes: true })).filter((x) => x.isFile() && secondOf(x.name)).map((x) => x.name);
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await fs.readFile(path.join(root, name), 'utf8')] as const)));
});

ipcMain.handle('project:modified', async (_e, root: string, paths: string[]) =>
  Object.fromEntries(await Promise.all(paths.map(async (rel) => [rel, (await fs.stat(inside(root, rel))).mtimeMs] as const))),
);

ipcMain.handle('project:write', async (_e, root: string, write: Record<string, string>, remove: string[], known: Record<string, string>): Promise<Written> => {
  const inTrash = async (rel: string, note = '') => {
    const { name, ext } = path.parse(rel);
    const dest = inside(root, path.join('.trash', `${stamp()}--${name}${note}${ext}`));
    await fs.mkdir(path.dirname(dest), { recursive: true });
    return dest;
  };
  const done: string[] = [];
  const changed: Written['changed'] = {};
  const copied: Written['copied'] = {};
  /** What is in the file, if the app does not know it: it came while the project was open, from a sync for example. Read right before the file is changed. */
  const unknown = async (rel: string): Promise<string | null> => {
    try {
      const text = await fs.readFile(inside(root, rel), 'utf8');
      return text === known[rel] ? null : text;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  };
  const isEntry = (rel: string) => rel.startsWith('entries/');
  const report = async (rel: string, text: string) => void (changed[rel] = { text, modified: (await fs.stat(inside(root, rel))).mtimeMs });
  try {
    for (const [rel, content] of Object.entries(write)) {
      const text = await unknown(rel);
      if (text !== null && text !== content && isEntry(rel)) {
        await report(rel, text);
        continue;
      }
      if (text !== null && !isEntry(rel) && holdsNews(rel, text, known[rel], content)) {
        await fs.copyFile(inside(root, rel), await inTrash(rel, ' (in the file)')); // an error here ends the save, and the file stays as it is
        copied[rel] = text;
      }
      await atomicWrite(inside(root, rel), content);
      done.push(rel);
    }
    for (const rel of remove) {
      const text = await unknown(rel);
      if (text !== null && isEntry(rel)) {
        await report(rel, text);
        continue;
      }
      const news = text !== null && holdsNews(rel, text, known[rel], null);
      const abs = inside(root, rel);
      if (await exists(abs)) await fs.rename(abs, await inTrash(rel, news ? ' (in the file)' : ''));
      if (news) copied[rel] = text;
      done.push(rel);
    }
  } catch (err) {
    return { done, changed, copied, error: (err as Error).message };
  }
  return { done, changed, copied };
});

// ---------------------------------------------------------------- version history

ipcMain.handle('history:add', (_e, root: string, files: Files, about: About, check: boolean) => addVersion(root, files, about, check));
ipcMain.handle('history:list', (_e, root: string, count: number, before: string | null) => listVersions(root, count, before));
ipcMain.handle('history:open', (_e, root: string, id: string) => openVersion(root, id));
ipcMain.handle('history:read', (_e, root: string, names: string[]) => readStored(root, names));
ipcMain.handle('history:ofEntry', (_e, root: string, id: string) => versionsOfEntry(root, id));

// ---------------------------------------------------------------- assets

const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'];
const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml',
};

async function importAsset(root: string, src: string): Promise<string> {
  const ext = path.extname(src).slice(1).toLowerCase();
  if (!IMAGE_EXT.includes(ext)) throw new Error('That file is not a supported image.');
  const base = path.basename(src, path.extname(src)).replace(/[^\w\- ]+/g, '').trim().slice(0, 40) || 'image';
  let rel = `assets/${base}.${ext}`;
  for (let i = 2; await exists(inside(root, rel)); i++) rel = `assets/${base}-${i}.${ext}`;
  await fs.mkdir(path.join(root, 'assets'), { recursive: true });
  await fs.copyFile(src, inside(root, rel));
  return rel;
}

ipcMain.handle('asset:pickImage', async (_e, root: string) => {
  if (process.env.POLYCHRONICON_TEST_IMAGE) return importAsset(root, process.env.POLYCHRONICON_TEST_IMAGE);
  const r = await dialog.showOpenDialog(win!, {
    title: 'Choose a background image',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: IMAGE_EXT }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return importAsset(root, r.filePaths[0]);
});

ipcMain.handle('asset:importPath', (_e, root: string, src: string) => importAsset(root, src));

ipcMain.handle('asset:read', async (_e, root: string, rel: string) => {
  const abs = inside(root, rel);
  const ext = path.extname(abs).slice(1).toLowerCase();
  const data = await fs.readFile(abs);
  return `data:${MIME[ext] ?? 'application/octet-stream'};base64,${data.toString('base64')}`;
});

ipcMain.handle('export:file', async (_e, name: string, { label, ext }: { label: string; ext: string }, content: string | Record<string, string>) => {
  const r = await dialog.showSaveDialog(win!, {
    title: 'Export',
    defaultPath: path.join(app.getPath('documents'), `${name}.${ext}`),
    filters: [{ name: label, extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return null;
  try {
    await fs.writeFile(r.filePath, typeof content === 'string' ? content : zip(content));
  } catch (err) {
    const { code, message } = err as NodeJS.ErrnoException;
    // Word keeps a file that is open in it for itself
    throw new Error(['EBUSY', 'EPERM', 'EACCES'].includes(code ?? '') ? `${path.basename(r.filePath)} could not be written. If it is open in another program, close it there, and export again.` : message);
  }
  return r.filePath;
});

ipcMain.handle('shell:showFolder', (_e, root: string) => shell.openPath(root));

// ---------------------------------------------------------------- editing, spelling, window

ipcMain.handle('edit:run', (_e, cmd: 'cut' | 'copy' | 'paste' | 'selectAll') => {
  const wc = win?.webContents;
  if (!wc) return;
  if (cmd === 'cut') wc.cut();
  else if (cmd === 'copy') wc.copy();
  else if (cmd === 'paste') wc.paste();
  else if (cmd === 'selectAll') wc.selectAll();
});
ipcMain.handle('spell:replace', (_e, word: string) => win?.webContents.replaceMisspelling(word));
ipcMain.handle('spell:add', (_e, word: string) => win?.webContents.session.addWordToSpellCheckerDictionary(word));
ipcMain.handle('window:setFullScreen', (_e, on: boolean) => win && (outOfSight ? fillNoScreen(win, !!on) : win.setFullScreen(!!on)));

// ---------------------------------------------------------------- clipboard

ipcMain.handle('clipboard:read', () => clipboard.readText());
ipcMain.handle('clipboard:write', (_e, text: string) => clipboard.writeText(text));

// ---------------------------------------------------------------- app settings

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
ipcMain.handle('settings:get', async () => {
  try {
    return JSON.parse(await fs.readFile(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
});
ipcMain.handle('settings:set', (_e, settings: Record<string, unknown>) => atomicWrite(settingsFile(), JSON.stringify(settings, null, 2)));
