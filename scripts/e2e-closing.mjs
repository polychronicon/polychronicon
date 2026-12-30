// End-to-end check: the Save / Don't Save / Cancel prompt when closing with unsaved changes.
// The native dialog is replaced by a stub that answers with a chosen button and counts calls.
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const projectDir = path.join(base, 'Closing');
await fs.rm(base, { recursive: true, force: true });
const env = { ...process.env, POLYCHRONICON_TEST_DIR: projectDir, POLYCHRONICON_USER_DATA: path.join(base, 'ud') };
const step = (s) => console.log('•', s);
// a test window keeps its own size and place, whatever the app remembers, and the app remembers nothing of it
const remembered = JSON.stringify({ x: 10, y: 10, width: 1000, height: 700, maximized: false });
await fs.mkdir(env.POLYCHRONICON_USER_DATA, { recursive: true });
await fs.writeFile(path.join(env.POLYCHRONICON_USER_DATA, 'window.json'), remembered);
const errors = [];

async function launch() {
  const app = await electron.launch({ args: ['.', '--no-sandbox'], env });
  const win = await app.firstWindow();
  win.on('pageerror', (e) => errors.push(String(e)));
  await app.evaluate(({ dialog }) => {
    globalThis.__answers = [];
    globalThis.__asked = [];
    dialog.showMessageBox = async (...args) => {
      const opts = args.find((a) => a && a.buttons);
      globalThis.__asked.push(opts.message);
      return { response: globalThis.__answers.shift() ?? 2, checkboxChecked: false };
    };
  });
  return { app, win };
}
const answer = (app, ...r) => app.evaluate((_e, r) => globalThis.__answers.push(...r), r);
const asked = (app) => app.evaluate(() => globalThis.__asked.length);
const lastMessage = (app) => app.evaluate(() => globalThis.__asked.at(-1));
const crownFile = async () => {
  const f = (await fs.readdir(path.join(projectDir, 'entries'))).find((x) => x.includes('--') && x.startsWith('the-first-crown'));
  return fs.readFile(path.join(projectDir, 'entries', f), 'utf8');
};
const savedFiles = async (dir = projectDir) => {
  const names = ['project.json', ...(await fs.readdir(path.join(dir, 'entries'))).map((x) => `entries/${x}`)];
  return Object.fromEntries(await Promise.all(names.map(async (x) => [x, await fs.readFile(path.join(dir, x), 'utf8')])));
};
/** what the badge did since `watchBadge`, and what one more save writes: for a change that nobody made */
const whatChanged = async (win) => {
  const seen = await win.evaluate(() => window.__badge.join(' > '));
  const before = await savedFiles();
  await win.keyboard.press('Control+s');
  await win.waitForTimeout(700);
  const after = await savedFiles();
  const late = Object.keys(after).flatMap((k) => after[k].split('\n').filter((l) => !(before[k] ?? '').split('\n').includes(l)).map((l) => `${k}: ${l.slice(0, 200)}`));
  return `The badge: ${seen}. A second save wrote:\n${late.join('\n') || '(nothing new)'}`;
};
const watchBadge = (win) =>
  win.evaluate(() => {
    const badge = () => document.querySelector('[data-testid="save-state"]')?.textContent;
    window.__badge = [badge()];
    new MutationObserver(() => badge() !== window.__badge.at(-1) && window.__badge.push(badge())).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
const rename = async (win, title) => {
  await win.locator('.card', { hasText: /The First Crown|Crown/ }).first().click();
  await win.getByTestId('entry-title').fill(title);
  await win.getByTestId('entry-title').press('Tab');
  await win.waitForTimeout(300);
};
/** another title for the entry that is open in Write, and back */
const rename2 = async (win) => {
  const title = win.locator('[data-testid="doc-title"]:visible').first();
  const was = await title.inputValue();
  await title.fill(`${was} (2)`);
  await win.waitForTimeout(900);
  await title.fill(was);
  await win.waitForTimeout(900);
};
const closeProject = async (win) => {
  await win.getByTestId('project-menu').click();
  await win.getByTestId('close-project').click();
  await win.waitForTimeout(700);
};
const reopen = async (win) => {
  await win.getByTestId('open-project').click();
  await win.waitForSelector('.card');
};

let { app, win } = await launch();
await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');

assert.deepEqual(await app.evaluate(({ BrowserWindow, screen }) => {
  const w = BrowserWindow.getAllWindows()[0];
  const [width, height] = w.getSize(); // a pixel more or less on a screen that enlarges
  return [Math.abs(width - 1440) <= 1 && Math.abs(height - 900) <= 1, w.getPosition()[0] > Math.max(...screen.getAllDisplays().map((d) => d.bounds.x + d.bounds.width))];
}), [true, true], 'the size and place of a test window');

// 1. Autosave on every change: closing never asks
await rename(win, 'The First Crown (autosaved)');
await closeProject(win);
assert.equal(await asked(app), 0);
assert.ok(await win.getByTestId('open-project').isVisible());
await reopen(win);
assert.match(await crownFile(), /title: The First Crown \(autosaved\)/);
step('with autosave on every change, closing just saves; no prompt');

// 2. Autosave off: Cancel keeps the project open, Don't Save drops the change
await win.getByTestId('settings-btn').click();
await win.getByTestId('autosave-off').click();
await win.getByTestId('settings-btn').click();
await rename(win, 'The First Crown (draft)');
assert.match(await win.getByTestId('save-state').innerText(), /Unsaved/);
await answer(app, 2);
await closeProject(win);
assert.equal(await asked(app), 1);
assert.match(await lastMessage(app), /save the changes to “Closing”/);
assert.ok(await win.locator('.card').first().isVisible(), 'Cancel keeps the project open');
await answer(app, 1);
await closeProject(win);
assert.ok(await win.getByTestId('open-project').isVisible());
assert.match(await crownFile(), /title: The First Crown \(autosaved\)/);
await reopen(win);
assert.ok(await win.locator('.card', { hasText: 'The First Crown (autosaved)' }).isVisible());
step('autosave off: Cancel keeps it open; Don’t Save closes and drops the change');

// 3. Save writes it
await rename(win, 'The First Crown (saved on close)');
await answer(app, 0);
await closeProject(win);
assert.match(await crownFile(), /title: The First Crown \(saved on close\)/);
await reopen(win);
step('Save writes the changes, then closes');

// 4. Closing the window: Cancel keeps it, Save saves and quits
await rename(win, 'The First Crown (window close)');
await answer(app, 2);
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await win.waitForTimeout(800);
assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1, 'Cancel keeps the window');
assert.match(await crownFile(), /\(saved on close\)/);
await answer(app, 0);
const closed = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await closed;
assert.match(await crownFile(), /title: The First Crown \(window close\)/);
step('closing the window asks too: Cancel keeps it open, Save writes and quits');

// 5. Don't Save on the window really leaves the file alone
({ app, win } = await launch());
await reopen(win);
await rename(win, 'The First Crown (lost)');
await answer(app, 1);
const closed2 = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await closed2;
assert.match(await crownFile(), /title: The First Crown \(window close\)/);
step('Don’t Save on the window quits without writing');

// 6. Autosave off: text typed a moment ago counts as unsaved too
const closeWindow = async (app) => {
  const done = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await done;
};
({ app, win } = await launch());
await reopen(win);
await win.getByTestId('mode-write').click();
await win.getByTestId('entry-list').getByText('The First Crown (window close)').click();
await win.getByTestId('editor').first().click();
await win.keyboard.press('Control+End');
await watchBadge(win);
await win.waitForTimeout(700);
// opening an entry is no change. Seen once and never explained that this was not "Saved", so show what the badge did, and what changed after the save
if ((await win.getByTestId('save-state').innerText()) !== 'Saved') assert.fail(`not saved after opening an entry. ${await whatChanged(win)}`);
await answer(app, 2);
await win.keyboard.type(' Typed last.');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await win.waitForTimeout(800);
assert.equal(await asked(app), 1, 'asks about text typed just before closing');
await answer(app, 0);
await closeWindow(app);
assert.match(await crownFile(), / Typed last\./);
step('autosave off: typing and closing at once asks, and Save writes the text');

// 6b. Autosave off: going around in a novel is nothing to save. The novel still opens at the last scene.
const entriesDir = path.join(projectDir, 'entries');
const names = await fs.readdir(entriesDir);
const sceneId = (slug) => names.find((x) => x.startsWith(slug)).match(/--(.+)\.md$/)[1];
const novelFile = path.join(projectDir, 'novels', 'the-letter--n1.json');
const novelText = JSON.stringify({ format: 'polychronicon-novel', version: 1, id: 'n1', name: 'The letter', contents: [{ scene: sceneId('the-first-crown') }, { scene: sceneId('mira-finds') }, { scene: sceneId('the-gates') }] }, null, 2) + '\n';
await fs.mkdir(path.dirname(novelFile));
await fs.writeFile(novelFile, novelText);
/** close the window, which must not ask */
const closesAtOnce = async (what) => {
  const done = app.waitForEvent('close').then(() => true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  if (await Promise.race([done, new Promise((r) => setTimeout(r, 5000, false))])) return;
  assert.fail(`${what}: closing asks nothing, but it asked: ${await lastMessage(app)} ${await whatChanged(win)}`);
};
const badge = () => win.getByTestId('save-state').innerText();
const novelScene = () => win.locator('.novel-row[aria-current]').innerText();
const openNovel = async () => {
  await win.getByTestId('open-project').click();
  await win.getByTestId('save-state').waitFor();
  await win.keyboard.press('Control+3');
  await win.getByTestId('novel-page').waitFor();
  await watchBadge(win);
};
({ app, win } = await launch());
await openNovel();
const unread = await savedFiles();
await win.locator(`[data-scene="${sceneId('mira-finds')}"] > p`).first().click();
await win.waitForTimeout(300);
assert.match(await novelScene(), /Mira finds the letter/);
assert.equal(await badge(), 'Saved', 'another scene is no change');
await win.keyboard.press('End');
await win.keyboard.press('ArrowLeft');
await win.waitForTimeout(300);
const cursor = () => win.getByTestId('novel-page').evaluate((el) => [el.editor.state.selection.from, el.editor.state.selection.to]);
const left = await cursor();
assert.equal(await badge(), 'Saved', 'another line is no change');
await closesAtOnce('after going to another scene and line');
const { 'project.json': _place, ...entriesNow } = await savedFiles();
const { 'project.json': _start, ...entriesThen } = unread;
assert.deepEqual(entriesNow, entriesThen, 'no entry was written');
assert.equal(await fs.readFile(novelFile, 'utf8'), novelText);
({ app, win } = await launch());
await openNovel();
assert.match(await novelScene(), /Mira finds the letter/, 'the novel opens at the last scene');
assert.deepEqual(await cursor(), left, 'at the line that was left');
// moving on while a save is still being written
await win.locator(`[data-scene="${sceneId('mira-finds')}"] > p`).first().click();
await win.keyboard.type('Then ');
await win.waitForTimeout(400);
assert.equal(await badge(), 'Unsaved', 'typing is a change');
await win.evaluate(() => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
  [...document.querySelectorAll('[data-testid="novel-scene-row"]')].at(-1).click();
});
await win.waitForTimeout(700);
assert.equal(await badge(), 'Saved', 'the save counts, although the writer moved on');
await closesAtOnce('after a save');
// a real change still asks, also when only the place changed after it
({ app, win } = await launch());
await openNovel();
assert.match(await novelScene(), /The gates close/);
await win.keyboard.type('At last ');
await win.getByTestId('novel-scene-row').first().click();
await answer(app, 2);
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await win.waitForTimeout(800);
assert.equal(await asked(app), 1, 'asks about the text');
await win.keyboard.press('Control+2'); // the next steps are in Write
await win.getByTestId('entry-list').waitFor();
await answer(app, 0);
await closeWindow(app);
assert.match(await fs.readFile(path.join(entriesDir, names.find((x) => x.startsWith('the-gates'))), 'utf8'), /At last/);
await fs.rm(path.dirname(novelFile), { recursive: true });
step('autosave off: another scene of the novel is no unsaved change, and the novel still opens there; text is one');

// 6c. Autosave off: tabs, panes and panels are nothing to save. They still come back as they were left.
({ app, win } = await launch());
await win.getByTestId('open-project').click();
await win.getByTestId('entry-list').waitFor();
await win.keyboard.press('Control+s'); // the folder of the novel was removed by hand
await win.waitForTimeout(700);
await watchBadge(win);
const filesThen = await savedFiles();
const noChange = async (what) => {
  await win.waitForTimeout(150);
  assert.equal(await badge(), 'Saved', `${what} is no change`);
};
const tabs = () => win.getByTestId('tab').allInnerTexts().then((all) => all.map((t) => t.replace(/[×\s]+$/, '').trim()));
for (const title of ['Mira finds the letter', 'The gates close']) await win.getByTestId('entry-list').getByText(title).click();
await noChange('opening tabs');
await win.getByTestId('tab').filter({ hasText: 'Mira finds the letter' }).click();
await noChange('going to another tab');
await win.getByTestId('tab').filter({ hasText: 'The gates close' }).click({ button: 'right' });
await win.getByTestId('cm-close-tab').click();
await noChange('closing a tab');
await win.getByTestId('layout-columns').click();
await noChange('two panes');
await win.getByTestId('toggle-details').click();
await noChange('hiding the details');
await win.getByTestId('group-by').selectOption('type');
await noChange('grouping the list');
await win.keyboard.press('Control+1');
await win.getByTestId('toggle-entry-list').click();
await noChange('showing the list beside the timeline');
await win.keyboard.press('Control+2');
const tabsLeft = await tabs();
await win.getByTestId('toggle-list').click();
await noChange('hiding the list');
await closesAtOnce('after opening and closing tabs and panels');
const { 'project.json': _then, ...restThen } = filesThen;
const { 'project.json': workspaceNow, ...restNow } = await savedFiles();
assert.deepEqual(restNow, restThen, 'no entry was written');
const ws = JSON.parse(workspaceNow).view.workspace;
assert.deepEqual([ws.layout, ws.details, ws.sidebar, ws.timelineList, ws.listGroup], ['columns', false, false, true, 'type']);
({ app, win } = await launch());
await win.getByTestId('open-project').click();
await win.getByTestId('toggle-list').waitFor();
assert.deepEqual(await tabs(), tabsLeft);
assert.equal(await win.getByTestId('entry-list').count(), 0, 'the list is still hidden');
// with autosave on, the badge does not say "Unsaved" for a moment either, and the file has it soon
await win.getByTestId('settings-btn').click();
await win.getByTestId('autosave-0').click();
await win.getByTestId('settings-btn').click();
await watchBadge(win);
await win.getByTestId('toggle-list').click();
await win.getByTestId('toggle-details').click();
await win.getByTestId('layout-single').click();
await win.getByTestId('group-by').selectOption('category');
await win.keyboard.press('Control+1');
await win.getByTestId('toggle-entry-list').click();
await win.keyboard.press('Control+2');
await win.waitForTimeout(1500);
assert.ok(!(await win.evaluate(() => window.__badge)).includes('Unsaved'), `the badge: ${await win.evaluate(() => window.__badge)}`);
const later = JSON.parse((await savedFiles())['project.json']).view.workspace;
assert.deepEqual([later.layout, later.details, later.sidebar, later.timelineList, later.listGroup], ['single', true, true, false, 'category']);
await rename2(win);
assert.ok((await win.evaluate(() => window.__badge)).includes('Unsaved'), 'a title is a change');
await win.getByTestId('settings-btn').click();
await win.getByTestId('autosave-off').click();
await win.getByTestId('settings-btn').click();
await win.waitForTimeout(700);
await closesAtOnce('after everything was saved');
step('tabs, panes and panels are no unsaved change, and come back as they were left; a title is one');

// 7. Typing in a pinned card and closing at once
const crownId = names.find((x) => x.startsWith('the-first-crown')).match(/--(.+)\.md$/)[1];
await fs.appendFile(path.join(entriesDir, names.find((x) => x.startsWith('mira-finds'))), `\n\nShe knew [the old crown](entry:${crownId}) well.\n`);
({ app, win } = await launch());
await win.getByTestId('open-project').click();
await win.getByTestId('entry-list').waitFor();
await win.getByTestId('settings-btn').click();
await win.getByTestId('autosave-0').click();
await win.getByTestId('settings-btn').click();
await win.getByTestId('entry-list').getByText('Mira finds the letter').click();
await win.locator('a.entry-link').first().click();
await win.getByTestId('card-editor').click();
await win.keyboard.press('Control+End');
await win.waitForTimeout(900);
await win.keyboard.type(' From the card.');
await closeWindow(app);
assert.match(await crownFile(), / From the card\./);
step('text typed in a pinned card just before closing is saved');

// 8. A paste that still waits for a picture when its project is closed and another one is opened
const otherDir = path.join(base, 'Other');
({ app, win } = await launch());
await app.evaluate(({ ipcMain }, clip) => {
  for (const name of ['clipboard:read', 'asset:importPath']) ipcMain.removeHandler(name);
  ipcMain.handle('clipboard:read', () => clip);
  ipcMain.handle('asset:importPath', () => new Promise((done) => (globalThis.__pictureIsThere = () => done(null))));
}, JSON.stringify({ format: 'polychronicon-clipboard', version: 1, sourceRoot: '/another/project', links: [], entries: [{ key: 'k0', title: 'Too late', type: 'scene', image: 'assets/x.png', tags: [], body: '', dx: 0, dlane: 0 }] }));
await win.getByTestId('open-project').click();
await win.getByTestId('entry-list').getByText('Mira finds the letter').click({ button: 'right' });
await win.getByTestId('cm-paste-after').click();
await closeProject(win);
await app.evaluate((_e, dir) => void (process.env.POLYCHRONICON_TEST_DIR = dir), otherDir);
await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await win.waitForTimeout(900);
const filesBefore = [await savedFiles(), await savedFiles(otherDir)];
await app.evaluate(() => globalThis.__pictureIsThere());
await win.getByTestId('toasts').getByText('The paste was not finished, because “Closing” was closed').waitFor();
await win.waitForTimeout(1200);
assert.deepEqual(await savedFiles(otherDir), filesBefore[1], 'the project that is open now stays as it was');
assert.deepEqual(await savedFiles(), filesBefore[0], 'and so does the closed one');
await closeWindow(app);
assert.equal(await fs.readFile(path.join(env.POLYCHRONICON_USER_DATA, 'window.json'), 'utf8'), remembered);
step('a paste that ends after its project was closed changes nothing in the next project, and a message says so');

// 9. The file of an entry changes on disk while the project is open: the writer chooses before the app writes over it
const changedDir = path.join(base, 'Changed');
env.POLYCHRONICON_TEST_DIR = changedDir;
const fileOf = async (slug) => path.join(changedDir, 'entries', (await fs.readdir(path.join(changedDir, 'entries'))).find((x) => x.startsWith(`${slug}--`)) ?? `no file of ${slug}`);
const head = (text) => text.slice(0, text.indexOf('\n---\n') + 5);
const bodyOf = async (slug) => fs.readFile(await fileOf(slug), 'utf8').then((t) => t.slice(head(t).length).trim());
/** another program changes a file: its text, and with `header` also what is above it */
const outside = async (slug, text, header = (h) => h) => {
  const f = await fileOf(slug);
  await fs.writeFile(f, header(head(await fs.readFile(f, 'utf8'))) + text + '\n');
};
/** the texts in .trash since the last time, the oldest first */
const seenInTrash = new Set();
const newInTrash = async () => {
  const names = (await fs.readdir(path.join(changedDir, '.trash')).catch(() => [])).filter((x) => !seenInTrash.has(x)).sort();
  names.forEach((x) => seenInTrash.add(x));
  return Promise.all(names.map(async (x) => fs.readFile(path.join(changedDir, '.trash', x), 'utf8').then((t) => `${/ \((in the \w+)\)\.md$/.exec(x)?.[1] ?? 'the file'}: ${t.slice(head(t).length).trim()}`)));
};
/** wait until the file has this text: saving takes longer on a busy computer */
const hasText = async (slug, text) => {
  let now;
  for (const end = Date.now() + 8000; Date.now() < end; await win.waitForTimeout(100)) if ((now = await bodyOf(slug).catch(String)) === text) return;
  assert.equal(now, text, slug);
};
const question = () => win.getByTestId('conflict-window');
const keep = async (which) => {
  await win.getByTestId(`conflict-keep-${which}`).click();
  await question().waitFor({ state: 'detached' });
};
const isSaved = () => win.getByTestId('save-state').getByText('Saved', { exact: true }).waitFor();
const editor = () => win.locator('[data-testid="editor"]:visible .ProseMirror, [data-testid="editor"].ProseMirror:visible').first();
const inWrite = async (title) => {
  await win.getByTestId('entry-list').getByText(title, { exact: true }).click();
  await editor().click();
  await win.keyboard.press('Control+End');
};
const openWrite = async () => {
  ({ app, win } = await launch());
  await win.getByTestId('open-project').click();
  await win.getByTestId('save-state').waitFor();
  await win.keyboard.press('Control+2');
  await win.getByTestId('entry-list').waitFor();
};
const autosave = async (which) => {
  await win.getByTestId('settings-btn').click();
  await win.getByTestId(`autosave-${which}`).click();
  await win.getByTestId('settings-btn').click();
};
({ app, win } = await launch());
await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await autosave(0);
await win.keyboard.press('Control+2');
await inWrite('The gates close');
await win.keyboard.press('Control+a');
await win.keyboard.type('Mine');
await hasText('the-gates-close', 'Mine');
await outside('the-gates-close', 'From the other computer');
await newInTrash();
await win.keyboard.type(' one');
await question().waitFor();
await win.keyboard.type(' not for the window');
await win.keyboard.press('Enter');
await win.keyboard.press('Escape');
await win.keyboard.press('Control+s');
await win.waitForTimeout(900);
assert.equal(await question().count(), 1, 'no key answers it');
assert.equal(await bodyOf('the-gates-close'), 'From the other computer', 'nothing is written over it before the answer');
assert.deepEqual(await newInTrash(), ['in the app: Mine one', 'in the file: From the other computer']);
assert.deepEqual(await win.getByTestId('conflict-version').allInnerTexts().then((x) => x.map((t) => t.split('\n').at(-1))), ['In Polychronicon now', 'In the file on disk']);
await keep(1);
await isSaved();
await win.keyboard.type(' two'); // the cursor is where it was
await win.waitForTimeout(1500);
assert.equal(await question().count(), 0, 'it is asked once');
await isSaved();
await hasText('the-gates-close', 'Mine one two');

// the other version is kept: it is in the editor, and undo has the old one
await outside('the-gates-close', 'From the other computer, again');
await win.keyboard.type(' three');
await question().waitFor();
await keep(2);
await isSaved();
assert.equal(await editor().innerText(), 'From the other computer, again');
await hasText('the-gates-close', 'From the other computer, again');
await win.keyboard.press('Control+End');
await win.keyboard.type('!');
await hasText('the-gates-close', 'From the other computer, again!');
await win.keyboard.press('Control+1'); // where undo goes through the whole project
await win.waitForSelector('.card');
for (let i = 0; i < 2; i++) await win.keyboard.press('Control+z');
await win.waitForTimeout(1500);
assert.equal(await question().count(), 0, 'undo asks nothing');
await hasText('the-gates-close', 'Mine one two three');
await win.keyboard.press('Control+y');
await hasText('the-gates-close', 'From the other computer, again');
await win.keyboard.press('Control+2');
step('an entry file that changed on disk is not written over: with autosave after every change the window comes up once, no key answers it, both texts are in .trash, and undo goes back over the answer');

// autosave off, and both are kept. A second file that changed is asked about in the same window.
await autosave('off');
await inWrite('The gates close');
await win.keyboard.press('Control+a');
await win.keyboard.type('Gates in the app');
await inWrite('Mira finds the letter');
await win.keyboard.press('Control+a');
await win.keyboard.type('Mira in the app');
await outside('the-gates-close', 'Gates in the file');
await outside('mira-finds-the-letter', 'Mira in the file');
await win.waitForTimeout(900);
assert.equal(await question().count(), 0, 'nothing is asked before a save');
await newInTrash();
await win.keyboard.press('Control+s');
await question().waitFor();
assert.equal(await win.getByTestId('conflict-count').innerText(), '1 of 2');
const first9 = (await question().innerText()).includes('“The gates close”') ? 'Gates' : 'Mira';
await win.getByTestId('conflict-keep-all').click();
await win.getByTestId('conflict-count').getByText('2 of 2').waitFor();
await keep(2);
await isSaved();
const [gatesText, miraText] = [await bodyOf('the-gates-close'), await bodyOf('mira-finds-the-letter')];
assert.deepEqual([gatesText, miraText], first9 === 'Gates' ? ['Gates in the app', 'Mira in the file'] : ['Gates in the file', 'Mira in the app']);
assert.equal(await bodyOf(first9 === 'Gates' ? 'the-gates-close-copy' : 'mira-finds-the-letter-copy'), `${first9} in the file`);
assert.deepEqual((await newInTrash()).sort(), ['in the app: Gates in the app', 'in the app: Mira in the app', 'in the file: Gates in the file', 'in the file: Mira in the file']);
step('autosave off: Ctrl+S asks, about two files one after the other. “Keep both” makes the text of the file an entry of its own');

// a new title gives the file another name, and the old file is taken away
await autosave(0);
const title9 = () => win.locator('[data-testid="doc-title"]:visible').first();
await inWrite('Meanwhile, the council');
const council = await fileOf('meanwhile-the-council');
await outside('meanwhile-the-council', 'Council in the file');
await newInTrash();
await title9().fill('The council of dust');
await question().waitFor();
assert.ok((await fs.readFile(council, 'utf8')).endsWith('Council in the file\n'), 'the old file is still there');
assert.deepEqual((await win.getByTestId('conflict-detail').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()), ['Title The council of dust', 'Title Meanwhile, the council']);
await keep(1);
await isSaved();
assert.equal(await fs.access(council).then(() => true, () => false), false);
assert.ok((await newInTrash()).includes('in the file: Council in the file'));
await outside('the-council-of-dust', 'Council in the file');
await title9().fill('The council of sand');
await question().waitFor();
await keep(2);
await isSaved();
assert.equal(await title9().inputValue(), 'The council of dust');
await hasText('the-council-of-dust', 'Council in the file');
assert.deepEqual(await fs.readdir(path.dirname(council)).then((x) => x.filter((f) => f.startsWith('the-council-of')).length), 1);
// deleted here and changed there: there is nothing to choose, but the text stays in .trash and a message says so
await outside('the-council-of-dust', 'Council once more');
await newInTrash();
await win.keyboard.press('Control+1');
await win.locator('.card', { hasText: 'The council of dust' }).first().click();
await win.keyboard.press('Delete');
await win.getByTestId('toasts').getByText('“The council of dust” was changed outside Polychronicon before you deleted it').waitFor();
await isSaved();
assert.equal(await question().count(), 0);
assert.deepEqual(await newInTrash(), ['the file: Council once more']);
await win.keyboard.press('Control+2');
step('a new title: the old file is not taken away before the answer. An entry that was deleted in the app: its changed text is in .trash, and a message says so');

// a file that is empty or cut off is no version: the text of the app goes over it
for (const text of ['', (await fs.readFile(await fileOf('the-gates-close'), 'utf8')).slice(0, 40)]) {
  await fs.writeFile(await fileOf('the-gates-close'), text);
  await inWrite('The gates close');
  await win.keyboard.press('Control+a');
  await win.keyboard.type(`Whole again ${text.length}`);
  await hasText('the-gates-close', `Whole again ${text.length}`);
  assert.equal(await question().count(), 0);
}
// the same content, written by another program with other line ends, is no other version
const same9 = await fs.readFile(await fileOf('the-gates-close'), 'utf8');
await fs.writeFile(await fileOf('the-gates-close'), same9.replaceAll('\n', '\r\n'));
await win.keyboard.type('.');
await question().waitFor(); // the app has a new text by now
await keep(1);
await isSaved();
step('an empty file, or one cut off, is no version of the text: it is written again without a question');

// a save that stops halfway: what it did write is the app's own text, and no version of somebody else
await autosave('off');
for (const slug of ['the-gates-close', 'mira-finds-the-letter']) { // whichever is written first: in one of these two rounds it is written, and the other one is not
  for (const [title, text] of [['The gates close', 'Gates'], ['Mira finds the letter', 'Mira']]) {
    await inWrite(title);
    await win.keyboard.press('Control+a');
    await win.keyboard.type(`${text}, ${slug} can not be written`);
  }
  await fs.chmod(await fileOf(slug), 0o444);
  await win.keyboard.press('Control+s');
  await win.getByTestId('save-state').getByText('Save failed').waitFor();
  await fs.chmod(await fileOf(slug), 0o666);
  for (const title of ['The gates close', 'Mira finds the letter']) {
    await inWrite(title);
    await win.keyboard.type(', and more'); // so what is on disk is neither the text of before nor that of now
  }
  await win.keyboard.press('Control+s');
  await isSaved();
  assert.equal(await question().count(), 0);
  assert.deepEqual([await bodyOf('the-gates-close'), await bodyOf('mira-finds-the-letter')], [`Gates, ${slug} can not be written, and more`, `Mira, ${slug} can not be written, and more`]);
}
await inWrite('The gates close');
await win.keyboard.press('Control+a');
await win.keyboard.type('Whole again 40.');
await autosave(0);
await hasText('the-gates-close', 'Whole again 40.');
await editor().click();
step('a save that stops halfway does not make the app’s own text look like that of another program');

// closing: text typed just before is asked about too, and the app waits for the answer as long as it takes
await win.keyboard.press('Control+End');
await outside('the-gates-close', 'Closing: the file');
await newInTrash();
await win.keyboard.type(' Typed last');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await question().waitFor();
await win.waitForTimeout(9000); // longer than the app waits for a save
assert.equal(await question().count(), 1);
assert.equal(await bodyOf('the-gates-close'), 'Closing: the file');
const gone = app.waitForEvent('close');
await win.getByTestId('conflict-keep-1').click();
await gone;
assert.match(await bodyOf('the-gates-close'), /^Whole again 40\. Typed last$/);
assert.ok((await newInTrash()).includes('in the file: Closing: the file'));

// autosave off: first the question of the system about saving, then the one about the versions; closing the project alone does the same
await openWrite();
await autosave('off');
await inWrite('The gates close');
await win.keyboard.type(', and more');
await outside('the-gates-close', 'Closing: the file, again');
await answer(app, 0);
await win.getByTestId('project-menu').click();
await win.getByTestId('close-project').click();
await question().waitFor();
assert.equal(await asked(app), 1);
await win.getByTestId('conflict-keep-2').click();
await win.getByTestId('open-project').waitFor();
await hasText('the-gates-close', 'Closing: the file, again');
await app.close();

// the app is killed while the window is open: the file is as it was, and the text of the app is in .trash
await openWrite();
await autosave(0);
await newInTrash();
await inWrite('The gates close');
await outside('the-gates-close', 'Killed: the file');
await win.keyboard.type(' Killed: the app');
await question().waitFor();
const killed = app.waitForEvent('close');
process.kill(await app.evaluate(() => process.pid), 'SIGKILL'); // app.process() is only the shell that started it
await killed;
assert.equal(await bodyOf('the-gates-close'), 'Killed: the file');
assert.deepEqual(await newInTrash(), ['in the app: Closing: the file, again Killed: the app', 'in the file: Killed: the file']);
await openWrite();
await win.waitForTimeout(900);
assert.equal(await question().count(), 0);
await inWrite('The gates close');
assert.equal(await editor().innerText(), 'Killed: the file');
await closeWindow(app);
step('closing the app or the project asks too, and waits as long as the writer needs. If the app is killed meanwhile, the file is as it was and the text of the app is in .trash');

// 10. An unexpected error ends only the save in which it happens: the badge says why, and the next save works
/** From now on a function of the browser fails, for the calls that `when` picks, until `mend` */
const broken = (what, when = '() => true') =>
  win.evaluate(([what, when]) => {
    const at = what.split('.');
    const name = at.pop();
    const owner = at.reduce((o, k) => o[k], window);
    const was = owner[name];
    const picks = (0, eval)(when);
    window.__mend = () => (owner[name] = was);
    owner[name] = function (...args) {
      if (picks(...args)) throw new Error('made for the test');
      return was.apply(this, args);
    };
  }, [what, when]);
const mend = () => win.evaluate(() => window.__mend());
const prepare = ['JSON.stringify', "(x) => x?.format === 'polychronicon-project'"];
const failedSave = async (why = 'made for the test') => {
  await win.getByTestId('save-state').getByText('Save failed').waitFor();
  assert.match(await win.getByTestId('save-state').getAttribute('title'), new RegExp(why));
};
const onlyText = async (title, text) => {
  await inWrite(title);
  await win.keyboard.press('Control+a');
  await win.keyboard.type(text);
};
const reopenWrite = async () => {
  await win.getByTestId('open-project').click();
  await win.getByTestId('entry-list').waitFor();
};
const closesSoon = async () => {
  const done = app.waitForEvent('close').then(() => true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  assert.ok(await Promise.race([done, new Promise((r) => setTimeout(r, 12000, false))]), `the app does not close. It asked: ${await lastMessage(app).catch(String)}`);
};
await openWrite();
await onlyText('The gates close', 'Before');
await hasText('the-gates-close', 'Before');
await broken(...prepare);
await win.keyboard.type(' and during');
await failedSave();
await win.keyboard.press('Control+s');
await win.waitForTimeout(300);
await failedSave();
await mend();
await win.keyboard.type(' and after');
await hasText('the-gates-close', 'Before and during and after');
await isSaved();
await broken(...prepare);
await win.keyboard.type(' the error');
await failedSave();
await mend();
await win.keyboard.press('Control+s'); // without another change
await isSaved();
await hasText('the-gates-close', 'Before and during and after the error');
// what waits for that save: closing the project, and closing the app
await broken(...prepare);
await win.keyboard.type('. Closing');
await failedSave();
await answer(app, 0);
await win.getByTestId('project-menu').click();
await win.getByTestId('close-project').click();
await win.getByTestId('toasts').getByText('The project could not be saved, so it was left open.').waitFor();
await failedSave();
const questions = await asked(app);
await answer(app, 0, 1); // Save, and Cancel when that is not possible
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
for (const end = Date.now() + 8000; Date.now() < end && (await asked(app)) < questions + 2; ) await win.waitForTimeout(100);
assert.match(await lastMessage(app), /couldn’t save the project/, 'the app does not close without a word');
assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
await mend();
await answer(app, 0);
await win.getByTestId('project-menu').click();
await win.getByTestId('close-project').click();
await win.getByTestId('open-project').waitFor();
assert.equal(await bodyOf('the-gates-close'), 'Before and during and after the error. Closing');
step('an unexpected error while a save is prepared: the badge says why, nothing closes without a word, and the next change, Ctrl+S or closing saves again');

// the versions can't be shown: before a save, and at opening
const draw = ['Date.prototype.toLocaleString'];
await reopenWrite();
await outside('the-gates-close', 'Not shown: the file');
await broken(...draw);
await onlyText('The gates close', 'Not shown: the app');
await failedSave('The versions of an entry could not be shown: made for the test');
assert.equal(await question().count(), 0);
assert.equal(await editor().innerText(), 'Not shown: the app', 'the app can still be used');
assert.equal(await bodyOf('the-gates-close'), 'Not shown: the file', 'and nothing is written over the file');
await mend();
await win.keyboard.press('Control+s');
await question().waitFor(); // now it can be asked
await keep(1);
await isSaved();
await hasText('the-gates-close', 'Not shown: the app');
await win.getByTestId('project-menu').click();
await win.getByTestId('close-project').click();
await win.getByTestId('open-project').waitFor();
const twin = (await fileOf('the-gates-close')).replace('.md', ' - Copy.md');
await fs.writeFile(twin, (await fs.readFile(await fileOf('the-gates-close'), 'utf8')).replace('Not shown: the app', 'The other one'));
const two = await savedFiles(changedDir);
await broken(...draw);
await win.getByTestId('open-project').click();
await win.getByTestId('toasts').getByText('The versions of an entry could not be shown: made for the test').waitFor();
await win.waitForTimeout(700);
assert.deepEqual(await savedFiles(changedDir), two, 'nothing is changed');
await mend();
await win.getByTestId('open-project').click();
await question().waitFor();
await keep(1);
await win.getByTestId('entry-list').waitFor();
await isSaved();
step('the versions of an entry can not be shown: the save or the opening ends with a message, no file is changed, and it is asked the next time');

// the whole app is gone from the screen while it asks: it can still be closed, and says that something was not saved
await outside('the-gates-close', 'Gone: the file');
await newInTrash();
await win.keyboard.press('Control+1');
await win.locator('.card', { hasText: 'Mira finds the letter' }).first().click();
await win.keyboard.press('Delete'); // its message goes away by itself, and the app is then drawn again
await win.locator('.card', { hasText: 'The gates close' }).first().click();
await win.getByTestId('entry-title').fill('The gates are gone');
await question().waitFor();
await broken('Object.values', '(x) => Object.keys(x).length > 3 && Object.entries(x).every(([id, e]) => e?.id === id && typeof e.body === "string")');
await question().waitFor({ state: 'detached' });
assert.equal(await win.evaluate(() => document.getElementById('root').childElementCount), 0, 'the app is gone');
errors.splice(0); // that error is the one of the test
await mend(); // so the save at closing gets as far as the question again, and nobody can answer it
await answer(app, 0, 0); // Save, and close anyway
await closesSoon();
assert.equal(await bodyOf('the-gates-close'), 'Gone: the file');
const left10 = await newInTrash();
for (const text of ['in the app: Not shown: the app', 'in the file: Gone: the file']) assert.ok(left10.includes(text), text);
step('the app is gone from the screen while it asks: it can still be closed, says that not all is saved, and both texts are kept');

// 11. The calendar editor keeps its changes until "Done". Closing the window, the app or the project asks first.
{
  const dir = path.join(base, 'Draft');
  const env2 = { ...env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: path.join(base, 'ud-draft') };
  let app, win;
  const open = async () => {
    app = await electron.launch({ args: ['.', '--no-sandbox'], env: env2 });
    win = await app.firstWindow();
    win.setDefaultTimeout(10_000);
    win.on('pageerror', (e) => errors.push(String(e)));
    await app.evaluate(({ dialog }) => {
      Object.assign(globalThis, { __answers: [], __asked: [] });
      dialog.showMessageBox = async (...args) => {
        globalThis.__asked.push(args.find((a) => a && a.buttons).message);
        return { response: globalThis.__answers.shift() ?? 2, checkboxChecked: false };
      };
    });
  };
  const at = (id) => win.getByTestId(id);
  const editor = () => at('calendar-editor');
  const question = () => at('draft-question');
  const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  const closeWindow = () => app.evaluate(({ BrowserWindow }) => void setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 0));
  const quitApp = () => app.evaluate(({ app }) => void setTimeout(() => app.quit(), 0));
  const gone = async (how) => {
    const end = app.waitForEvent('close', { timeout: 15_000 });
    await how();
    await end;
  };
  // the editor covers the toolbar, so the project menu is reached by the keyboard only, and here without it
  const closeProjectNow = async () => {
    await at('project-menu').dispatchEvent('click');
    await at('close-project').dispatchEvent('click');
  };
  const calendar = async () => JSON.parse(await fs.readFile(path.join(dir, 'project.json'), 'utf8')).calendars[0];
  const openEditor = async () => {
    await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
    await at('open-calendars').click();
    await editor().waitFor();
    await at('cal-item').first().click();
  };
  /** typed, and the field is not left */
  const rename = (name) => at('cf-name').fill(name);
  const back = async () => {
    await at('draft-back').click();
    await question().waitFor({ state: 'detached' });
    await win.waitForTimeout(400);
  };
  const reopenProject = async () => {
    await at('open-project').click();
    await win.waitForSelector('.card');
  };

  await open();
  await at('new-sample').click();
  await win.waitForSelector('.card');
  const first = (await calendar()).name;

  // nothing changed: nothing is asked
  await openEditor();
  await closeProjectNow();
  await at('open-project').waitFor();
  await reopenProject();
  await openEditor();
  await gone(closeWindow);
  assert.equal((await calendar()).name, first);
  step('the calendar editor without changes: closing the project or the window asks nothing');

  // nothing changed although keys were pressed and buttons clicked: nothing is asked, and Done takes nothing back
  await open();
  await reopenProject();
  const shown = () => at('view-calendar').inputValue();
  const before = await shown();
  await openEditor();
  await win.keyboard.press('Control+Shift+C');
  assert.notEqual(await shown(), before, 'the key swaps the calendar behind the editor');
  assert.equal(await at('cal-cancel').innerText(), 'Close', 'Ctrl+Shift+C is no change in the editor');
  await at('cal-done').click();
  await editor().waitFor({ state: 'detached' });
  assert.notEqual(await shown(), before, 'Done does not swap it back');
  await openEditor();
  await at('cal-main').locator('.segmented button.on').first().click(); // what is on already
  assert.equal(await at('cal-cancel').innerText(), 'Close', 'a choice that is on already is no change');
  await at('cf-yearzero').click();
  assert.equal(await at('cal-cancel').innerText(), 'Cancel');
  await at('cf-yearzero').click();
  await rename('For a moment');
  await rename(first);
  assert.equal(await at('cal-cancel').innerText(), 'Close', 'changed and changed back is no change');
  await closeProjectNow();
  await at('open-project').waitFor();
  await reopenProject();
  // a calendar picked here is a change, and stays one
  await openEditor();
  await at('cal-item').nth(1).click();
  if (await at('cal-view-this').isChecked()) await at('cal-item').first().click();
  await at('cal-view-this').check();
  assert.equal(await at('cal-cancel').innerText(), 'Cancel', 'picking the calendar to show is a change');
  await at('cal-cancel').click();
  await gone(closeWindow);
  step('keys and clicks that change nothing in the calendar editor: nothing is asked, and Done takes nothing back');

  // the window: back, drop, save
  await open();
  await reopenProject();
  await openEditor();
  await rename('Not left yet');
  await closeWindow();
  await question().waitFor();
  await closeWindow(); // twice
  await win.waitForTimeout(16_000); // longer than any time the app waits for the page: 3, 8 and 15 seconds
  assert.deepEqual([await windows(), await question().count(), await app.evaluate(() => globalThis.__asked.length)], [1, 1, 0]);
  assert.equal((await calendar()).name, first, 'nothing is saved before the answer');
  await win.screenshot({ path: path.join(base, 'closing-calendar.png') });
  await win.keyboard.press('Control+s'); // saving goes on while the question is up
  await back();
  assert.equal(await at('cf-name').inputValue(), 'Not left yet');
  await quitApp();
  await question().waitFor();
  await win.keyboard.press('Escape'); // the same as back
  await question().waitFor({ state: 'detached' });
  await win.waitForTimeout(400);
  assert.deepEqual([await windows(), await editor().count()], [1, 1]);
  await closeWindow();
  await question().waitFor();
  await at('cal-done').evaluate((b) => b.focus());
  assert.equal(await at('cal-done').evaluate((b) => document.activeElement === b), false, 'nothing behind the question takes the focus');
  await gone(() => at('draft-drop').click());
  assert.equal((await calendar()).name, first);
  await open();
  await reopenProject();
  await openEditor();
  await rename('Saved at closing');
  await closeWindow();
  await question().waitFor();
  await gone(() => at('draft-save').click());
  assert.equal((await calendar()).name, 'Saved at closing');
  step('closing the window or quitting asks, also with the field not left: back stays, without them drops, save writes; no other box, and closing twice asks once');

  // the project: back, drop, save
  await open();
  await reopenProject();
  await openEditor();
  await rename('For the project');
  await closeProjectNow();
  await question().waitFor();
  await closeProjectNow();
  await back();
  assert.deepEqual([await editor().count(), await at('open-project').count()], [1, 0]);
  await closeProjectNow();
  await at('draft-drop').click();
  await at('open-project').waitFor();
  assert.equal((await calendar()).name, 'Saved at closing');
  await reopenProject();
  await openEditor();
  await rename('For the project');
  await closeProjectNow();
  await at('draft-save').click();
  await at('open-project').waitFor();
  assert.equal((await calendar()).name, 'For the project');
  assert.equal(await app.evaluate(() => globalThis.__asked.length), 0);
  step('closing the project asks too: back, without them, save');

  // the window closes while the project asks
  await reopenProject();
  await openEditor();
  await rename('Both at once');
  await closeProjectNow();
  await question().waitFor();
  await closeWindow();
  await win.waitForTimeout(600);
  assert.equal(await question().count(), 1);
  await gone(() => at('draft-save').click());
  assert.equal((await calendar()).name, 'Both at once');
  step('the window closes while closing the project asks: one question, one answer for both');

  // texts that a calendar can't use: in the same question, or in the editor's own when nothing else was changed
  await open();
  await reopenProject();
  await openEditor();
  await at('cal-section-year').click();
  const days = () => at('cf-items').locator('tbody tr').nth(0).locator('input.cf-num');
  await days().fill('ten');
  await closeWindow();
  await at('kept-question').waitFor();
  assert.equal(await question().count(), 0);
  await at('kept-back').click();
  assert.equal(await days().inputValue(), 'ten');
  await closeProjectNow();
  await at('kept-question').waitFor();
  await at('kept-leave').click();
  await at('open-project').waitFor();
  await reopenProject();
  await openEditor();
  await at('cal-section-year').click();
  await days().fill('ten');
  await days().press('Tab');
  while (await at('cf-items').getByTitle('Remove').count()) await at('cf-items').getByTitle('Remove').first().click(); // a calendar with a fault
  await at('cf-add-month').click();
  await days().fill('many');
  await days().press('Tab');
  await at('cal-cancel').click(); // the editor's own question is up when the window closes
  await at('kept-question').waitFor();
  await closeWindow();
  await question().waitFor();
  assert.equal(await at('kept-question').count(), 0, 'one question');
  assert.match(await question().innerText(), /“many” is not a number\./);
  await back();
  await at('cal-section-year').click();
  while (await at('cf-items').getByTitle('Remove').count()) await at('cf-items').getByTitle('Remove').first().click();
  await closeWindow();
  await question().waitFor();
  assert.match(await question().innerText(), /\d+ faults?\./);
  await gone(() => at('draft-save').click());
  assert.deepEqual((await calendar()).structure.items, []);
  step('texts that can’t be used stand in the same one question, and a calendar with a fault can be saved');

  // the steps of a new calendar: untouched they ask nothing, and what was typed in them does not go without a word
  const steps = async () => {
    await openEditor();
    await at('cal-new').click();
    await at('tpl-wizard').click();
  };
  const unfinished = async (name) => {
    await at('kept-question').waitFor();
    assert.match(await at('kept-question').innerText(), new RegExp(`The new calendar “${name}” is not finished\\.`));
  };
  await open();
  await reopenProject();
  await steps();
  await at('wz-next').click();
  await gone(closeWindow);
  await open();
  await reopenProject();
  await steps();
  await at('wz-name').fill('Harbour'); // not left
  await closeWindow();
  await unfinished('Harbour');
  await at('kept-back').click();
  assert.equal(await at('wz-name').inputValue(), 'Harbour');
  await at('wz-shape').getByText('No years: a running count').click();
  await at('cal-cancel').click();
  await unfinished('Harbour');
  await at('kept-back').click();
  await at('cal-done').click();
  await unfinished('Harbour');
  await at('kept-back').click();
  await closeProjectNow();
  await unfinished('Harbour');
  await at('kept-leave').click();
  await at('open-project').waitFor();
  await reopenProject();
  await steps();
  await at('wz-name').fill('Harbour');
  while (!(await at('wz-create').count())) await at('wz-next').click();
  await at('wz-create').click(); // no question: this is the end of the steps
  await at('cal-item').filter({ hasText: 'Harbour' }).waitFor();
  await at('cal-new').click();
  await at('tpl-wizard').click();
  await at('wz-name').fill('Second');
  await closeWindow();
  await question().waitFor(); // now the editor has changes too: one question
  assert.match(await question().innerText(), /The new calendar “Second” is not finished\./);
  await gone(() => at('draft-drop').click());
  step('what was typed in the steps of a new calendar is asked about, in the same question; untouched steps ask nothing');

  // the calendars can't be applied: nothing closes, the editor keeps the changes
  const saveThatFails = () =>
    at('draft-save').evaluate((b) => {
      const now = Date.now;
      Date.now = () => {
        throw new Error('made for the test');
      };
      b.click();
      setTimeout(() => (Date.now = now), 200);
    });
  const leftOpen = async () => {
    await at('toasts').getByText(/left open.*made for the test/).first().waitFor();
    await win.waitForTimeout(1500);
    assert.deepEqual([await windows(), await editor().count(), await at('open-project').count(), await at('cf-name').inputValue()], [1, 1, 0, 'Does not apply']);
  };
  await open();
  await reopenProject();
  await openEditor();
  await rename('Does not apply');
  await closeWindow();
  await question().waitFor();
  await saveThatFails();
  await leftOpen();
  await closeProjectNow();
  await question().waitFor();
  await saveThatFails();
  await leftOpen();
  await closeProjectNow();
  await at('draft-drop').click();
  await at('open-project').waitFor();
  await reopenProject();
  await openEditor();
  await rename('Does not apply');
  await closeWindow();
  await gone(() => at('draft-drop').click());
  step('calendars that can’t be applied leave the window and the project open, with a message; without them still closes');

  // a save that failed is made up for before the question comes up
  const crown = async () => {
    const names = await fs.readdir(path.join(dir, 'entries'));
    return path.join(dir, 'entries', names.find((x) => x.startsWith('the-first-crown')));
  };
  const retitle = async (text) => {
    await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
    await win.locator('.card', { hasText: 'Crown' }).first().click();
    await at('entry-title').fill(text);
    await at('entry-title').press('Tab');
  };
  await fs.rm(dir, { recursive: true });
  await open();
  await at('new-sample').click();
  await win.waitForSelector('.card');
  await win.waitForTimeout(1200);
  // as in part 10: the project can't be turned into its files for a while
  await win.evaluate(() => {
    const was = JSON.stringify;
    window.__mend = () => (JSON.stringify = was);
    JSON.stringify = (x, ...rest) => {
      if (x?.format === 'polychronicon-project') throw new Error('made for the test');
      return was(x, ...rest);
    };
  });
  await retitle('The First Crown (not yet)');
  await win.waitForFunction(() => document.querySelector('[data-testid="save-state"]').textContent === 'Save failed');
  await win.evaluate(() => window.__mend());
  await openEditor();
  await rename('Asked after saving');
  await closeWindow();
  await question().waitFor();
  assert.match(await fs.readFile(await crown(), 'utf8'), /title: The First Crown \(not yet\)/, 'everything else is saved when the question comes up');
  await gone(() => at('draft-drop').click());
  step('everything else is saved before the question, also after a save that failed');

  // autosave off: the calendars that are saved count as unsaved like any other change
  await open();
  await reopenProject();
  await at('settings-btn').click();
  await at('autosave-off').click();
  await at('settings-btn').click();
  const was = (await calendar()).name;
  await openEditor();
  await rename('Off, saved');
  await closeProjectNow();
  await answer(app, 2);
  await at('draft-drop').waitFor();
  await at('draft-drop').click();
  await at('open-project').waitFor();
  assert.deepEqual([(await calendar()).name, await app.evaluate(() => globalThis.__asked.length)], [was, 0], 'without them: nothing is unsaved, no box');
  await reopenProject();
  await retitle('The Second Crown');
  await openEditor();
  await rename('Off, not saved');
  await closeWindow();
  await at('draft-drop').click();
  await win.waitForTimeout(800); // the system's box answers Cancel
  assert.deepEqual([await windows(), await app.evaluate(() => globalThis.__asked.length), await at('cf-name').inputValue()], [1, 1, 'Off, not saved'], 'the draft is still there');
  await closeProjectNow();
  await at('draft-save').click();
  await win.waitForTimeout(800);
  assert.deepEqual([await app.evaluate(() => globalThis.__asked.length), await editor().count(), (await calendar()).name], [2, 0, was], 'the usual box, and Cancel writes nothing');
  await answer(app, 0);
  await gone(closeWindow);
  assert.equal((await calendar()).name, 'Off, not saved');
  step('autosave off: saved calendars are unsaved like any change, so the usual box follows; Cancel there loses nothing');

  // a page that does not answer: closing goes on as before
  await open();
  await reopenProject();
  await openEditor();
  await rename('Never asked');
  await answer(app, 1); // the box about a save that takes long: close without saving
  await win.evaluate(() => void setTimeout(() => { for (;;); }, 100));
  await win.waitForTimeout(500);
  await gone(closeWindow);
  step('a page that does not answer: the window closes as before');
}

assert.deepEqual(errors, [], errors.join('\n'));
console.log('E2E CLOSING PASSED');
