// Automated tests run out of sight: their window lies outside every screen, never takes the focus and is not in the
// taskbar, and nothing opens next to it. Every test sets POLYCHRONICON_TEST_DIR, so no test can forget it.
// POLYCHRONICON_TEST_SHOW=1 shows the window after all, to look into a problem: only when the person at the computer agrees.

import { app, type BrowserWindow, type BrowserWindowConstructorOptions, clipboard, dialog, screen, shell } from 'electron';
import { oldVariables } from '../src/core/oldName';

// before anything else: this ends the app at once, so nothing after it runs
const old = oldVariables(process.env);
if (old.length) {
  console.error(`The app was not started. It is called Polychronicon now, and reads other variables: ${old.map((x) => `${x.now} instead of ${x.old}`).join(', ')}.`);
  app.exit(1);
}

export const outOfSight = !!process.env.POLYCHRONICON_TEST_DIR && !process.env.POLYCHRONICON_TEST_SHOW;

// main.ts loads this file before anything else, so nothing can go wrong before this
if (outOfSight) stayOutOfSight();

function stayOutOfSight() {
  // first of all, because Electron answers an error with a box in the middle of the main screen
  const end = (err: unknown) => {
    console.error(err);
    app.exit(1);
  };
  process.on('uncaughtException', end);
  process.on('unhandledRejection', end); // while the window is made, for example: the app would stay open without one
  // Windows tells the app which windows can't be seen, and a window that can't be seen is no longer drawn
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  let clip = '';
  clipboard.readText = async () => clip;
  clipboard.writeText = async (text) => void (clip = text);
  // a window that no test answers would come up on the screen. A test that expects one puts its own answer here.
  dialog.showMessageBox = async (...args: unknown[]) => {
    const { message, cancelId } = args[args.length - 1] as Electron.MessageBoxOptions;
    console.error(`nobody answered: ${message}`);
    return { response: cancelId ?? 0, checkboxChecked: false };
  };
  dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' });
  dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  shell.openPath = async () => '';
  shell.openExternal = async () => {};
}

/** To the right of every screen, with room for a window that a test makes larger. */
const place = () => ({ x: Math.max(...screen.getAllDisplays().map((d) => d.bounds.x + d.bounds.width)) + 2000, y: screen.getPrimaryDisplay().bounds.y });

export const hiddenWindow = (): BrowserWindowConstructorOptions => ({ show: false, minWidth: 0, minHeight: 0, ...place() });

/**
 * Windows gives a window outside the screens no frame, which would make the page larger than it is on a screen. So the
 * size that a test asks for, and gets back, includes a frame, and the page has the same size as in a window that is seen.
 */
const FRAME = { width: 14, height: 36 };

/** Show it where it is. It can't have the focus, and on Windows that also keeps it out of the taskbar. */
export function showOutOfSight(win: BrowserWindow) {
  const [setSize, getSize] = [win.setSize.bind(win), win.getSize.bind(win)];
  win.setSize = (width, height) => setSize(width - FRAME.width, height - FRAME.height);
  win.getSize = () => [getSize()[0] + FRAME.width, getSize()[1] + FRAME.height];
  win.setSize(1440, 900);
  win.setFocusable(false);
  win.showInactive();
}

/** Full screen would bring the window onto a screen. This makes it as large as one, where it is. */
export function fillNoScreen(win: BrowserWindow, on: boolean) {
  if (on === fullSize.has(win)) return;
  const { width, height } = on ? screen.getPrimaryDisplay().bounds : fullSize.get(win)!;
  if (on) fullSize.set(win, win.getBounds());
  else fullSize.delete(win);
  win.setBounds({ ...place(), width, height });
  win.webContents.send('window:fullscreen', on);
}
const fullSize = new Map<BrowserWindow, Electron.Rectangle>();
