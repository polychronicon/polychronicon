// End-to-end check: drives the real Electron app. Run with: xvfb-run -a node scripts/e2e.mjs
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import electronPath from 'electron';
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base, choose, inView, toLevel } from './testFolder.mjs';

const shots = process.env.E2E_SHOTS ?? path.join(base, 'shots');
const projectDir = path.join(base, 'Sample World');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(shots, { recursive: true });

// a one-pixel picture for the background image check
const image = path.join(base, 'dawn.png');
await fs.writeFile(image, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqkL4KAcT9GO0U4BxoAAAAAElFTkSuQmCC', 'base64'));

const env = {
  ...process.env,
  POLYCHRONICON_TEST_DIR: projectDir,
  POLYCHRONICON_USER_DATA: path.join(base, 'userdata'),
  POLYCHRONICON_TEST_IMAGE: process.env.E2E_IMAGE ?? image,
};

async function launch() {
  const app = await electron.launch({ args: ['.', '--no-sandbox'], env });
  const win = await app.firstWindow();
  await win.setViewportSize({ width: 1440, height: 880 }).catch(() => {});
  const errors = [];
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return { app, win, errors };
}

const card = (win, title) => win.locator('.card', { hasText: title }).first();
const step = (s) => console.log('•', s);
// The words on the time axis: those that stand over each other, and the shortened stretches that are in view without their words.
const axisWords = () => win.evaluate(() => {
  const t = document.querySelector('[data-testid=timeline]').getBoundingClientRect();
  const boxes = [...document.querySelectorAll('.axis text')].map((e) => ({ text: e.textContent, r: e.getBoundingClientRect() }));
  const over = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 3 && b.r.top < a.r.bottom - 3).map((b) => `“${a.text}” and “${b.text}”`));
  const words = [...document.querySelectorAll('.break-label')].map((e) => e.getBoundingClientRect());
  const bare = [...document.querySelectorAll('.break-band')].map((e) => e.getBoundingClientRect())
    .filter((b) => Math.min(b.right, t.right) - Math.max(b.left, t.left) > 120)
    .filter((b) => !words.some((w) => w.left >= Math.max(b.left, t.left) - 1 && w.right <= Math.min(b.right, t.right) + 1));
  return { over, bare: bare.length, stretches: words.length };
});

// ---------------------------------------------------------------- an app that can't start
// Electron would show a box on the main screen. `-r` runs this before the app, so that no box comes up if the check fails.
const noBox = path.join(base, 'no-box.cjs');
await fs.writeFile(noBox, `const { app, BrowserWindow, dialog } = require('electron');
dialog.showErrorBox = (title, text) => { console.log('BOX', title, text); process.exit(9); };
if (process.env.E2E_NO_PAGE) BrowserWindow.prototype.loadFile = () => { throw new Error('no page'); };
if (process.env.E2E_OLD) { // an app that goes on after all opens no window, and has settings of its own
  app.setPath('userData', process.env.E2E_OLD);
  app.whenReady = () => { console.log('WENT ON'); process.exit(9); };
}`);
const args = ['-r', noBox, '--remote-debugging-port=0', '.', '--no-sandbox']; // the port tells watch-windows.ps1 that this is a test
const start = (env) => new Promise((resolve) => {
  execFile(electronPath, args, { env, timeout: 8000 }, (err, out, errOut) => resolve([err?.code, out + errOut]));
});
for (const [wrong, error] of [[{ POLYCHRONICON_USER_DATA: 'no-drive' }, 'Path must be absolute'], [{ E2E_NO_PAGE: '1' }, 'no page']]) {
  const [code, text] = await start({ ...env, ...wrong });
  assert.deepEqual([code, text.includes(`Error: ${error}`), text.includes('BOX')], [1, true, false], `ends by itself, with the error in the console:\n${text}`);
}
step('an app that can’t start says why in the console and ends, without a box on the screen');

// The variables had another name up to version 0.8. A script that still sets those would open the app on the screen, with the settings of the person there.
const oldStart = path.join(base, 'old start', 'userdata');
await fs.mkdir(path.join(oldStart, '..', 'chronicle'), { recursive: true });
await fs.writeFile(path.join(oldStart, '..', 'chronicle', 'settings.json'), '{}'); // the app would copy this if it went on
const { POLYCHRONICON_TEST_DIR: _dir, POLYCHRONICON_USER_DATA: _data, POLYCHRONICON_TEST_IMAGE: _image, ...none } = env;
for (const [set, says] of [
  [{ CHRONICLE_TEST_DIR: projectDir }, 'POLYCHRONICON_TEST_DIR instead of CHRONICLE_TEST_DIR'],
  [{ POLYCHRONICON_TEST_DIR: projectDir, CHRONICLE_USER_DATA: oldStart }, 'POLYCHRONICON_USER_DATA instead of CHRONICLE_USER_DATA'],
]) {
  const [code, text] = await start({ ...none, ...set, E2E_OLD: oldStart });
  assert.deepEqual([code, text.includes(says), /BOX|WENT ON/.test(text)], [1, true, false], `stops at once, with the new names in the console:\n${text}`);
}
await assert.rejects(fs.access(path.join(oldStart, 'settings.json')), 'and nothing of the app has run');
step('a script with the variables of before the new name is stopped, without a window');

// ---------------------------------------------------------------- the settings from before the new name
// The old folder is the one beside the folder that the test uses, never the one of the person at the computer.
{
  const [folder, old] = ['userdata', 'chronicle'].map((x) => path.join(base, 'settings', x));
  const known = path.join(base, 'settings', 'Known world');
  await fs.mkdir(known, { recursive: true });
  await fs.writeFile(path.join(known, 'project.json'), '{}'); // the start screen names only projects that are there
  const words = 'Kessel\nQuenlith\n';
  const had = {
    'settings.json': JSON.stringify({ editorSize: 23, autosaveMinutes: -1 }),
    'recent.json': JSON.stringify([{ path: known, name: 'The world from before' }]),
    'window.json': JSON.stringify({ x: 40, y: 50, width: 1100, height: 720, maximized: false }),
    'Custom Dictionary.txt': `${words}checksum_v1 = ${createHash('md5').update(words).digest('hex')}`,
    'Something else.txt': 'stays behind',
  };
  const { 'Something else.txt': _, ...own } = had;
  const read = async (dir) => Object.fromEntries(await Promise.all(Object.keys(had).map(async (f) => [f, await fs.readFile(path.join(dir, f), 'utf8').catch(() => undefined)])));
  const put = (dir, files) => Promise.all(Object.entries(files).map(([f, text]) => fs.writeFile(path.join(dir, f), text)));
  /** start with this folder; what the app then has */
  const startWith = async () => {
    const app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...env, POLYCHRONICON_USER_DATA: folder } });
    assert.equal(await app.evaluate(({ app }) => app.getName()), 'polychronicon', 'without the variable of the tests, the folder has this name');
    const win = await app.firstWindow();
    await win.getByTestId('open-project').waitFor();
    await win.waitForTimeout(300); // the list of projects comes a moment later
    const has = {
      recent: await win.locator('.recent-item span:first-child').allInnerTexts(),
      words: await app.evaluate(({ session }) => session.defaultSession.listWordsInSpellCheckerDictionary()),
    };
    await win.getByTestId('new-sample').click();
    await win.getByTestId('settings-btn').click();
    has.autosaveOff = await win.getByTestId('autosave-off').evaluate((el) => el.classList.contains('on'));
    await fs.rm(projectDir, { recursive: true });
    await app.close();
    return has;
  };

  await fs.mkdir(old, { recursive: true });
  await put(old, had);
  assert.deepEqual(await startWith(), { recent: ['The world from before'], words: ['Kessel', 'Quenlith'], autosaveOff: true });
  const { 'recent.json': recent, ...copied } = await read(folder);
  const { 'recent.json': _list, ...same } = own;
  assert.deepEqual(copied, { ...same, 'Something else.txt': undefined }, 'the same files, and only those');
  assert.deepEqual(JSON.parse(recent).map((r) => r.name), ['Sample World', 'The world from before'], 'the list goes on');
  assert.deepEqual([await read(old), (await fs.readdir(old)).length], [had, 5], 'the old folder stays as it was');
  step('the first start takes over the settings, recent projects, window place and own words from the old folder beside it');

  await put(folder, { 'settings.json': '{"autosaveMinutes":0}' });
  for (const f of ['recent.json', 'Custom Dictionary.txt']) await fs.rm(path.join(folder, f));
  assert.deepEqual(await startWith(), { recent: [], words: [], autosaveOff: false }, 'a later start takes nothing over again');
  assert.equal((await read(folder))['settings.json'], '{"autosaveMinutes":0}');
  assert.deepEqual(await read(old), had);
  step('a later start leaves the app’s own files alone, also when one of them is gone');

  await fs.rm(folder, { recursive: true });
  await fs.rm(path.join(old, 'settings.json'));
  await fs.mkdir(path.join(old, 'settings.json')); // a file that can't be copied
  assert.deepEqual(await startWith(), { recent: ['The world from before'], words: ['Kessel', 'Quenlith'], autosaveOff: false });
  step('a file that can’t be copied stops neither the app nor the others');
}

// ---------------------------------------------------------------- session 1
let { app, win, errors } = await launch();
await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await win.waitForTimeout(400);
step(`sample world created with ${await win.locator('.card').count()} cards`);
await win.screenshot({ path: `${shots}/01-sample.png` });

const files = await fs.readdir(path.join(projectDir, 'entries'));
assert.equal(files.length, 9, 'nine entry files on disk');
step('9 entry files written');

// Parallel entry next to "The Coming of Man"
await reveal('The Coming of Man');
await card(win, 'The Coming of Man').click();
await win.getByRole('button', { name: '+ Parallel' }).click();
await win.getByTestId('entry-title').fill('The Dwarves Go Under');
await win.waitForTimeout(200);
assert.equal(await win.locator('.card').count(), 10);
step('parallel entry added');

// Background image on it
await win.getByRole('button', { name: 'Choose image…' }).click();
await win.waitForSelector('.card.has-image');
step('background image set');

// Blocked connection: later scene -> creation
// Pan the canvas so a card is comfortably on screen.
async function reveal(title) {
  const tlb = await win.getByTestId('timeline').boundingBox();
  for (let i = 0; i < 6; i++) {
    const b = await card(win, title).boundingBox();
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const dx = cx < tlb.x + 150 || cx > tlb.x + tlb.width - 150 ? tlb.x + tlb.width / 2 - cx : 0;
    const dy = cy < tlb.y + 100 || cy > tlb.y + tlb.height - 100 ? tlb.y + tlb.height / 2 - cy : 0;
    if (!dx && !dy) return;
    const sx = tlb.x + tlb.width / 2;
    const sy = tlb.y + 30;
    await win.mouse.move(sx, sy);
    await win.mouse.down();
    await win.mouse.move(sx + dx, sy + dy, { steps: 6 });
    await win.mouse.up();
    await win.waitForTimeout(80);
  }
}

// Pan until both cards are on screen: a drag cannot end on a card outside the window.
async function revealBoth(a, b) {
  const tlb = await win.getByTestId('timeline').boundingBox();
  const inside = (r) => r.x > tlb.x && r.x + r.width < tlb.x + tlb.width && r.y > tlb.y && r.y + r.height < tlb.y + tlb.height;
  for (let i = 0; i < 12; i++) {
    const ra = await card(win, a).boundingBox();
    const rb = await card(win, b).boundingBox();
    if (inside(ra) && inside(rb)) return;
    const limit = (d, max) => Math.max(-max, Math.min(max, d));
    const dx = limit(tlb.x + tlb.width / 2 - (Math.min(ra.x, rb.x) + Math.max(ra.x + ra.width, rb.x + rb.width)) / 2, tlb.width / 2 - 20);
    const dy = limit(tlb.y + tlb.height / 2 - (Math.min(ra.y, rb.y) + Math.max(ra.y + ra.height, rb.y + rb.height)) / 2, tlb.height / 2 - 40);
    const sx = tlb.x + tlb.width / 2;
    const sy = tlb.y + (dy < 0 ? tlb.height - 30 : 30);
    await win.mouse.move(sx, sy);
    await win.mouse.down();
    await win.mouse.move(sx + dx, sy + dy, { steps: 6 });
    await win.mouse.up();
    await win.waitForTimeout(80);
  }
  assert.fail(`“${a}” and “${b}” do not fit on screen together`);
}

async function dragConnect(fromTitle, toTitle) {
  await revealBoth(fromTitle, toTitle);
  const from = card(win, fromTitle).locator('.handle.out');
  const fb = await from.boundingBox();
  const tb = await card(win, toTitle).boundingBox();
  await win.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
  await win.mouse.down();
  await win.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 8 });
  await win.waitForTimeout(100);
  const shot = `${shots}/connect-${fromTitle.slice(0, 8)}-${toTitle.slice(0, 8)}.png`.replace(/ /g, '_');
  await win.screenshot({ path: shot });
  await win.mouse.up();
  await win.waitForTimeout(200);
}
const linksBefore = await win.locator('g.edge').count();
await dragConnect('The gates close', 'Mira finds the letter');
const toastText = await win.getByTestId('toasts').innerText();
assert.match(toastText, /backwards|before/i, 'blocked with a reason');
step(`backwards connection blocked: “${toastText.trim().split('\n')[0]}”`);

// Valid connection: dwarves -> ember pact
await win.keyboard.press('Escape');
await dragConnect('The Dwarves Go Under', 'The First Crown');
await win.waitForTimeout(900);
assert.equal(await win.locator('g.edge').count(), linksBefore + 1, 'one new connection');
const tl = JSON.parse(await fs.readFile(path.join(projectDir, 'timeline.json'), 'utf8'));
assert.equal(tl.links.length, linksBefore + 1, 'and it is saved');
step('forward connection made and saved');

// Hover a connection note
await win.keyboard.press('f');
await win.waitForTimeout(300);
const dot = win.locator('.link-dot.filled').first();
await dot.hover();
await win.waitForSelector('.link-card');
await win.screenshot({ path: `${shots}/02-link-note.png` });
step('connection info card shows on hover');

// Edit an empty connection's note
await win.mouse.move(5, 300);
await win.locator('.link-dot.empty').first().click();
await win.locator('.link-card.editing textarea').fill('They flee the same fire.');
await win.getByRole('button', { name: 'Save', exact: true }).click();
step('connection note edited');

// A date against a connection is taken, and shown as a mistake
await reveal('Flight from Kessel');
await card(win, 'Flight from Kessel').click();
await win.getByTestId('date-era').selectOption('Age of Men');
await win.getByTestId('date-year').fill('3201');
await win.getByTestId('date-year').press('Enter');
await win.getByTestId('mistakes-count').waitFor();
await win.locator('.inspector').getByTestId('reason').first().waitFor();
step(`a date against a connection is a mistake: “${(await win.locator('.inspector').getByTestId('reason').first().innerText()).split('\n')[0]}”`);
await win.getByTestId('date-year').fill('3312');
await win.getByTestId('date-year').press('Enter');
await win.getByTestId('date-month').selectOption('Longnight');
await win.getByTestId('date-day').fill('2');
await win.getByTestId('date-day').press('Enter');
await win.waitForTimeout(200);
assert.equal(await win.getByTestId('mistakes-btn').count(), 0);
step('with a date that fits, the mistake is gone');

// Time zoom
const badge = win.locator('.zoom-badge');
const before = await badge.innerText();
const tlBox = await win.getByTestId('timeline').boundingBox();
await win.mouse.move(tlBox.x + tlBox.width * 0.6, tlBox.y + tlBox.height / 2);
for (let i = 0; i < 25; i++) await win.mouse.wheel(0, -120);
await win.waitForTimeout(250);
const after = await badge.innerText();
step(`time zoom: ${before} → ${after}`);
await win.screenshot({ path: `${shots}/03-zoomed.png` });
await choose(win, 'scale-true');
await win.keyboard.press('f');
await win.waitForTimeout(300);
await win.screenshot({ path: `${shots}/03b-true-scale.png` });
await choose(win, 'scale-compact');
await win.keyboard.press('f');
await win.waitForTimeout(300);

// Cards are placed by hand: drag one down two lanes
await inView(win, async () => assert.equal(await win.getByTestId('auto-toggle').isChecked(), false, 'auto-arrange is off in a new project'));
await reveal('Meanwhile, the council');
const mc = card(win, 'Meanwhile, the council');
const mb = await mc.boundingBox();
await win.mouse.move(mb.x + 60, mb.y + 30);
await win.mouse.down();
await win.mouse.move(mb.x + 60, mb.y + 30 + 160, { steps: 10 });
await win.mouse.up();
await win.waitForTimeout(900);
const mb2 = await mc.boundingBox();
assert.ok(mb2.y > mb.y + 60, 'card moved down');
step('manual drag moved the card');
await win.screenshot({ path: `${shots}/04-manual.png` });

// Undo / redo
await win.keyboard.press('Control+z');
await win.waitForTimeout(100);
const mb3 = await mc.boundingBox();
assert.ok(Math.abs(mb3.y - mb.y) < 4, 'undo restored position');
await win.keyboard.press('Control+Shift+z');
await win.waitForTimeout(800);
step('undo/redo work');

// Remember the state, then quit (close handler flushes pending saves)
const snapshot = {};
for (const f of ['project.json', 'timeline.json']) snapshot[f] = await fs.readFile(path.join(projectDir, f), 'utf8');
const positions = await win.$$eval('.card', (els) => els.map((e) => [e.dataset.entryId, e.style.left, e.style.top]).sort());
assert.deepEqual(errors, [], 'no renderer errors');
await app.close();

// ---------------------------------------------------------------- session 2: reopen
({ app, win, errors } = await launch());
await win.getByTestId('open-project').click();
await win.waitForSelector('.card');
await win.waitForTimeout(500);
const positions2 = await win.$$eval('.card', (els) => els.map((e) => [e.dataset.entryId, e.style.left, e.style.top]).sort());
assert.deepEqual(positions2.map((p) => p[0]), positions.map((p) => p[0]), 'same entries after reopen');
const tl2 = JSON.parse(await fs.readFile(path.join(projectDir, 'timeline.json'), 'utf8'));
assert.ok(tl2.links.some((l) => l.note === 'They flee the same fire.'), 'note persisted');
const proj2 = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
assert.deepEqual([proj2.view.arrange, proj2.view.autoLayout], [undefined, undefined], 'auto-arrange is off, which is not written');
await win.waitForTimeout(900);
assert.equal(await win.getByTestId('save-state').innerText(), 'Saved', 'reopening does not rewrite anything');
for (const f of ['timeline.json']) assert.equal(await fs.readFile(path.join(projectDir, f), 'utf8'), snapshot[f], `${f} unchanged by reopen`);
await win.screenshot({ path: `${shots}/05-reopened.png` });
step('reopened: entries, notes, manual layout and files all intact');

// Two commands before the screen is redrawn: the second one used to drop the first. No hand is this fast, but a computer that stalls passes keys and clicks on like this.
await win.getByTestId('toggle-entry-list').click();
const entryCount = async () => parseInt(await win.locator('.tl-list-head .muted').innerText(), 10);
const council = '[data-testid=tl-row]:has-text("Meanwhile, the council")';
const addAnd = async (second) => {
  await win.locator(council).click();
  await win.waitForTimeout(150);
  const n = await entryCount();
  if (second.inMenu) await win.getByTestId('view-menu').click();
  await win.evaluate(({ key, click }) => {
    document.querySelector('[data-testid=add-entry]').click();
    if (key) window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    else document.querySelector(click).click();
  }, second);
  await win.waitForTimeout(250);
  return (await entryCount()) - n;
};
const dropped = []; // every command is tried, so that a failure names all of them
for (const [what, second, added, sees] of [
  ['H', { key: 'h' }, 1, council.replace(']', '].hidden')],
  ['H again', { key: 'h' }, 1, council.replace(']', ']:not(.hidden)')],
  ['N', { key: 'n' }, 2, '[data-testid=tl-row]:has-text("Next")'],
  ['a type', { click: '[data-testid=entry-inspector] .segmented button:nth-child(2)' }, 1, `${council}:has-text("Lore")`],
  ['Re-arrange', { click: '[title^="Put every card back"]' }, 1, council],
  ['Auto-arrange', { click: '[data-testid=auto-toggle]', inMenu: true }, 1, '[data-testid=auto-toggle][aria-checked=true]'],
  ['Follow auto-arrange', { click: '[data-testid=follow-auto]' }, 1, '.card:has-text("Meanwhile, the council") .pin'],
  ['Axis top', { click: '[data-testid=align-top]', inMenu: true }, 1, '[data-testid=align-top][aria-checked=true]'],
  ['True scale', { click: '[data-testid=scale-true]', inMenu: true }, 1, '[data-testid=scale-true][aria-checked=true]'],
  ['Delete', { key: 'Delete' }, 0, null],
]) {
  const n = await addAnd(second);
  if (n !== added) dropped.push(`${what}: ${n} instead of ${added} more entries`);
  if (sees ? !(await win.locator(sees).count()) : await win.locator(council).count()) dropped.push(`${what}: did not do its own work`);
  if (second.inMenu) await win.keyboard.press('Escape');
}
assert.deepEqual(dropped, [], 'a command dropped the change just before it');
const all = await entryCount();
const undoButton = win.getByRole('button', { name: 'Undo', exact: true });
await undoButton.click();
assert.equal(await win.locator(council).count(), 1, 'the first undo brings the deleted entry back');
assert.equal(await entryCount(), all + 1, 'and keeps the entry added just before');
await undoButton.click();
assert.equal(await entryCount(), all, 'the second undo takes that one back');
step('two commands before the screen is redrawn both count, and each is an undo step of its own');

// A change before the first frame after opening: fitting the view used to put the project back as it was opened
await win.waitForTimeout(900);
const pxPerDay = async () => JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8')).view.pxPerDay;
const pxBefore = await pxPerDay();
await win.getByTestId('project-menu').click();
await win.getByTestId('close-project').click();
await win.getByTestId('open-project').waitFor();
{
  // as a project from before the zoom of the view was saved: only that one is fitted
  const file = path.join(projectDir, 'project.json');
  const { view: { zoom: _, ...view }, ...rest } = JSON.parse(await fs.readFile(file, 'utf8'));
  await fs.writeFile(file, `${JSON.stringify({ ...rest, view }, null, 2)}\n`);
}
await win.evaluate(() => {
  const own = window.requestAnimationFrame;
  const held = [];
  window.requestAnimationFrame = (fn) => held.push(fn);
  window.__drawFirstFrame = () => {
    window.requestAnimationFrame = own;
    held.forEach((fn) => fn(performance.now()));
  };
});
await win.getByTestId('open-project').click();
await win.waitForSelector('.card');
const opened = await entryCount();
await win.evaluate(() => document.querySelector('[data-testid=add-entry]').click());
await win.waitForTimeout(200);
await win.evaluate(() => window.__drawFirstFrame());
await win.waitForTimeout(900);
assert.notEqual(await pxPerDay(), pxBefore, 'the view was fitted to the true scale');
assert.equal(await entryCount(), opened + 1, 'the entry added before the first frame is still there');
step('a change made before the first frame after opening stays');
assert.deepEqual(errors, [], 'no renderer errors');
await app.close();

// ---------------------------------------------------------------- quick zooming, in a sample world as it is made
env.POLYCHRONICON_TEST_DIR = path.join(base, 'Zoom World');
env.POLYCHRONICON_USER_DATA = path.join(base, 'zoom userdata');
({ app, win, errors } = await launch());
await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await win.waitForTimeout(400);

// Quick zooming: the date under the cursor stays there, also when several wheel steps arrive before the next drawing.
{
  // where the cards stand (in the timeline's own units) and how the view shows them
  const view = () => win.evaluate(() => {
    const [, x, scale] = document.querySelector('.world').style.transform.match(/translate\((.+?)px, .+?\) scale\((.+?)\)/);
    const left = (title) => parseFloat([...document.querySelectorAll('.card')].find((c) => c.textContent.includes(title)).style.left);
    return { x: +x, scale: +scale, left: Object.fromEntries(['The Creation of the World', 'The Coming of Man', 'The First Crown', 'Mira finds the letter', 'The gates close'].map((t) => [t, left(t)])) };
  });
  // wheel steps one after another without a pause, or each one after the drawing of the one before
  const wheel = async (cx, deltas, { waited = false, ctrl = false } = {}) => {
    await win.evaluate(async ([cx, deltas, waited, ctrl]) => {
      const el = document.querySelector('[data-testid=timeline]');
      const r = el.getBoundingClientRect();
      for (const deltaY of deltas) {
        el.dispatchEvent(new WheelEvent('wheel', { deltaY, ctrlKey: ctrl, clientX: r.left + cx, clientY: r.top + 40, bubbles: true, cancelable: true }));
        if (waited) await new Promise((done) => setTimeout(done, 60));
      }
    }, [cx, deltas, waited, ctrl]);
    await win.waitForTimeout(150);
  };
  const near = (got, want, what) => assert.ok(Math.abs(got - want) < 0.01, `${what}: ${got} instead of ${want}`);
  const six = (d) => Array(6).fill(d);

  // Any two cards that stand at their dates give the measure. In Compact those are the first two; for a card beside its date see below.
  const stretches = {
    true: [['The Creation of the World', 'The Coming of Man', 0.4]],
    compact: [['The Creation of the World', 'The Coming of Man', 0.4]],
  };
  for (const selected of [false, true]) {
    for (const mode of ['compact', 'true']) {
      await choose(win, `scale-${mode}`);
      await win.keyboard.press('f');
      await win.waitForTimeout(300);
      if (mode === 'compact') {
        await toLevel(win, 'Decades'); // the cards stand at their dates
        await reveal('The Coming of Man');
      }
      if (selected) {
        await reveal('Mira finds the letter');
        await card(win, 'Mira finds the letter').click();
      } else {
        const t = await win.getByTestId('timeline').boundingBox();
        await win.mouse.click(t.x + 20, t.y + t.height - 60);
      }
      await win.waitForTimeout(200);
      assert.equal(await win.locator('.card.selected').count(), selected ? 1 : 0);
      for (const [a, b, part] of stretches[mode]) {
        const start = await view();
        const cx = start.x + (start.left[a] + part * (start.left[b] - start.left[a])) * start.scale;
        const under = (v) => ((cx - v.x) / v.scale - v.left[a]) / (v.left[b] - v.left[a]);
        const where = `${mode} scale, ${selected ? 'a card' : 'nothing'} selected, between “${a}” and “${b}”`;
        const same = (v, w, what) => {
          near(under(v), under(w), `${where}, ${what}: the date under the cursor`);
          near(v.x, w.x, `${where}, ${what}: the view`);
        };

        for (let i = 0; i < 6; i++) {
          await wheel(cx, [-120], { waited: true });
          near(under(await view()), part, `${where}, ${i + 1} slow steps in: the date under the cursor`);
        }
        const slowly = await view();
        await wheel(cx, six(120), { waited: true });
        same(await view(), start, 'slowly in and out');

        await wheel(cx, six(-120));
        same(await view(), slowly, 'six quick steps in, like six slow ones');
        await wheel(cx, six(120));
        same(await view(), start, 'six quick steps back out');
        await wheel(cx, [...six(-120), ...six(120)]);
        same(await view(), start, 'quickly in and out in one go');

        await wheel(cx, [...six(-10), ...six(10)], { ctrl: true });
        const after = await view();
        near(after.scale, start.scale, `${where}, Ctrl+wheel quickly in and out: the size of the view`);
        same(after, start, 'Ctrl+wheel quickly in and out');
      }
    }
  }
  await choose(win, 'scale-compact');
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
}
step('quick zooming keeps the date under the cursor, in both scales, with and without a selected card');

// Compact: a card that stands beside its date stays under the pointer. Faint lines go to the dates, and are gone where cards stand at them.
{
  const faint = () => win.locator('[data-testid=faint-lines] .faint-line').evaluateAll((l) => l.map((g) => {
    const line = g.querySelector('line');
    return { id: g.dataset.faint, shown: +g.getAttribute('opacity'), strong: g.classList.contains('strong'), x: +line.getAttribute('x1'), to: +line.getAttribute('x2'), clicks: getComputedStyle(g).pointerEvents };
  }));
  const level = async (name) => {
    await win.getByTestId('scale-badge').click();
    await win.getByTestId(`jump-${name}`).click();
    await win.waitForTimeout(250);
    assert.equal((await win.getByTestId('scale-badge').innerText()).trim(), `${name} · compact`, 'Compact stays on at every level');
  };
  const MIRA = 'Mira finds the letter';
  const mira = card(win, MIRA);
  const id = await mira.getAttribute('data-entry-id');
  await reveal(MIRA);
  await level('Centuries');
  await reveal(MIRA);
  const lines = await faint();
  assert.ok(lines.length > 1 && lines.some((l) => l.id === id && l.shown === 1), `lines to the dates: ${JSON.stringify(lines)}`);
  assert.ok(lines.every((l) => l.clicks === 'none'), 'they cannot be clicked');
  // Mira finds the letter in 3312: the line ends there on the line of years
  const years = await win.locator('.axis > g').evaluateAll((l) => l.flatMap((g) => {
    const [text, mark] = [g.querySelector('.tick-label')?.textContent, g.querySelector('.tick')];
    return mark && /^\d+$/.test(text ?? '') ? [[+text, new DOMMatrix(getComputedStyle(g).transform).e + (+mark.getAttribute('x1') || 0)]] : [];
  }));
  const [[y0, x0], [y1, x1]] = [years.filter(([y]) => y <= 3312).at(-1), years.find(([y]) => y > 3312)];
  const [to, want] = [lines.find((l) => l.id === id).to, x0 + ((3312 - y0) / (y1 - y0)) * (x1 - x0)];
  assert.ok(Math.abs(to - want) < 3, `the line of 3312 ends at ${to}, and the year is at ${want}`);
  const cards = await win.evaluate(() => [...document.querySelectorAll('.card')].map((c) => c.getBoundingClientRect().toJSON()));
  for (const [i, a] of cards.entries()) for (const b of cards.slice(i + 1)) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'no card covers another');
  const marks = await win.locator('.axis .tick-label').allTextContents();
  assert.ok(marks.filter((w) => /^\d+$/.test(w)).every((w) => Number(w) % 100 === 0), `only marks of centuries: ${marks}`);

  const box = await mira.boundingBox();
  await win.mouse.move(box.x + 50, box.y + 30);
  await win.waitForTimeout(150);
  assert.deepEqual((await faint()).filter((l) => l.strong).map((l) => l.id), [id], 'the line of the card under the pointer is stronger');
  await win.screenshot({ path: `${shots}/faint-lines.png` });
  for (const [turns, by] of [[6, -120], [6, 120]]) {
    for (let i = 0; i < turns; i++) await win.mouse.wheel(0, by);
    await win.waitForTimeout(200);
    const now = await mira.boundingBox();
    assert.ok(Math.abs(now.x - box.x) < 1.5, `the card stays under the pointer: ${now.x} instead of ${box.x}`);
  }
  // while a card is dragged, its line goes along, and still ends at the date
  const before = (await faint()).find((l) => l.id === id);
  await win.mouse.down();
  await win.mouse.move(box.x + 110, box.y + 30, { steps: 5 });
  await win.waitForTimeout(100);
  const moved = (await faint()).find((l) => l.id === id);
  assert.ok(Math.abs(moved.to - before.to) < 0.5, 'the date stays');
  await win.keyboard.press('Escape');
  await win.mouse.up();
  await win.waitForTimeout(150);
  await win.mouse.move(5, 5);
  await level('Days');
  await reveal(MIRA);
  assert.equal((await faint()).filter((l) => l.id === id).length, 0, 'at its date the card has no line');
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
}
step('Compact shows every level; faint lines go to the dates, and the card under the pointer stays there');

// The compact scale: what stands on the axis can be read, and the view stays where the writer is looking.
{
  const timeline = win.getByTestId('timeline');
  // send wheel steps one after another without a pause
  const wheel = async (steps) => {
    await win.evaluate((steps) => {
      const el = document.querySelector('[data-testid=timeline]');
      const r = el.getBoundingClientRect();
      for (const step of steps) el.dispatchEvent(new WheelEvent('wheel', { clientX: r.left + r.width / 2, clientY: r.top + 40, bubbles: true, cancelable: true, ...step }));
    }, steps);
    await win.waitForTimeout(150);
  };
  const viewX = () => win.evaluate(() => +document.querySelector('.world').style.transform.match(/translate\((.+?)px/)[1]);
  const near = (got, want, what) => assert.ok(Math.abs(got - want) < 0.5, `${what}: ${got} instead of ${want}`);
  const width = (await timeline.boundingBox()).width;

  // sideways steps count one by one, also right after a step that zooms
  const x = await viewX();
  await wheel(Array(5).fill({ deltaY: 40, shiftKey: true }));
  near(await viewX(), x - 200, 'five quick sideways steps');
  await wheel(Array(5).fill({ deltaX: -40 }));
  near(await viewX(), x, 'five quick steps back with a trackpad');
  await wheel([{ deltaY: -120 }]);
  const zoomed = await viewX();
  await wheel([{ deltaY: 120 }]);
  near(await viewX(), x, 'a zoom step and back');
  await wheel([{ deltaY: -120 }, { deltaY: 40, shiftKey: true }]);
  near(await viewX(), zoomed - 40, 'a sideways step right after a zoom step');
  await wheel([{ deltaY: 40, shiftKey: true }, { deltaY: 120 }]);
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
  step('quick sideways steps all count, also beside zooming');

  // where a card stands on the screen, from the left edge of the timeline
  const at = async (title) => (await card(win, title).boundingBox()).x - (await timeline.boundingBox()).x;
  const toMiddle = async (from, to, part) => {
    const point = (await at(from)) + part * ((await at(to)) - (await at(from)));
    await wheel([{ deltaY: point - width / 2, shiftKey: true }]);
  };
  const under = async (from, to) => (width / 2 - (await at(from))) / ((await at(to)) - (await at(from)));

  // Compact and True scale go where a jump goes: the card nearest to the middle comes to the middle
  const boxes = () => win.evaluate(() => [...document.querySelectorAll('.card')].map((c) => {
    const r = c.getBoundingClientRect();
    return { id: c.dataset.entryId, x: r.left, y: r.top, w: r.width, h: r.height };
  }));
  const nearest = async () => {
    const t = await timeline.boundingBox();
    const off = (c) => Math.hypot(c.x + c.w / 2 - t.x - t.width / 2, c.y + c.h / 2 - t.y - t.height / 2);
    return (await boxes()).sort((a, b) => off(a) - off(b))[0];
  };
  const press = async (mode) => {
    await choose(win, `scale-${mode}`);
    await win.waitForTimeout(200);
  };
  const centred = async (was, what) => {
    const t = await timeline.boundingBox();
    const is = (await boxes()).find((c) => c.id === was.id);
    near(is.x + is.w / 2, t.x + t.width / 2, `${what}: the card that was nearest is in the middle`);
    near(is.y, was.y, `${what}: and keeps its height`);
  };
  const switches = async (what) => {
    const was = await nearest();
    await press('true');
    await centred(was, `${what}, True scale`);
    const there = await boxes();
    await press('true');
    assert.deepEqual(await boxes(), there, `${what}: the scale that is on does nothing`);
    await press('compact');
    await centred(was, `${what}, and back to Compact`);
  };
  // in the middle of a long stretch, where the true scale has no card for a long way. "Fit" left every stretch short: zoom in first
  await wheel(Array(6).fill({ deltaY: -300 }));
  await toMiddle('The Creation of the World', 'The Coming of Man', 0.45);
  const mid = (await timeline.boundingBox()).x + width / 2;
  assert.ok(!(await boxes()).some((c) => c.x <= mid && c.x + c.w >= mid), 'no card is across the middle');
  await switches('from an empty stretch');
  await toMiddle('Flight from Kessel', 'Flight from Kessel', 0);
  await switches('beside a card without a date');
  const here = await boxes();
  await press('compact');
  assert.deepEqual(await boxes(), here, 'Compact when it is on does nothing');
  step('Compact and True scale bring the nearest card to the middle');

  // the drawing starts at the earliest date: when that card goes or comes back, the cards in view stay where they are
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
  await reveal('The Creation of the World');
  await card(win, 'The Creation of the World').click();
  await toMiddle('The First Crown', 'Mira finds the letter', 0.5);
  const where = await at('The First Crown');
  const left = () => card(win, 'The First Crown').evaluate((c) => parseFloat(c.style.left));
  const drawn = await left();
  await win.keyboard.press('Delete');
  await win.waitForTimeout(300);
  assert.ok(Math.abs((await left()) - drawn) > 200, 'in the drawing the card moved');
  near(await at('The First Crown'), where, 'the earliest card deleted: the card in the middle');
  await win.keyboard.press('Control+z');
  await win.waitForTimeout(300);
  near(await at('The First Crown'), where, 'and brought back');
  step('a date that goes or comes does not move the card in the middle of the view');

  // the words on the axis, from far out to far in
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
  await wheel(Array(12).fill({ deltaY: 300 }));
  const wrong = [];
  let stretches = 0;
  for (let i = 0; i <= 40; i++) {
    for (const [sideways, back] of [[0, 0], [width, -width]]) {
      if (sideways) await wheel([{ deltaY: sideways, shiftKey: true }]);
      const found = await axisWords();
      stretches += found.stretches;
      if (found.over.length || found.bare) wrong.push(`step ${i}, ${sideways}: ${found.over.join(', ')}${found.bare ? ` ${found.bare} shortened stretches without their words` : ''}`);
      if (back) await wheel([{ deltaY: back, shiftKey: true }]);
    }
    await wheel([{ deltaY: -200 }]);
  }
  assert.ok(stretches > 20, `shortened stretches were looked at: ${stretches}`);
  assert.deepEqual(wrong, [], 'what stands on the axis');
  step('no word on the axis stands over another, and a shortened stretch in view says how long it is');
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
}
// The middle button moves the timeline sideways only while all cards fit in its height. When they do not, it also moves
// up and down, no further than the highest and the lowest card. Cards that are out of sight can be brought back.
{
  const EDGE = 16; // the room left above the highest and below the lowest card
  const AXIS = 46; // where an axis at the top or bottom stands
  // the view, and the highest top and lowest bottom of all cards, in pixels of the timeline
  const view = () => win.evaluate(() => {
    const t = document.querySelector('[data-testid=timeline]').getBoundingClientRect();
    const [, x, y] = document.querySelector('.world').style.transform.match(/translate\((.+?)px, (.+?)px\)/);
    const cards = [...document.querySelectorAll('.card')].map((c) => c.getBoundingClientRect());
    return { x: +x, y: +y, h: t.height, top: Math.min(...cards.map((r) => r.top)) - t.top, bottom: Math.max(...cards.map((r) => r.bottom)) - t.top };
  });
  // several drags of the same kind in a row, to get further than the window is high
  const drag = async (dx, dy, { button = 'middle', times = 1 } = {}) => {
    const t = await win.getByTestId('timeline').boundingBox();
    for (let i = 0; i < times; i++) {
      const from = { x: t.x + 20, y: dy < 0 ? t.y + t.height - 80 : t.y + 80 };
      await win.mouse.move(from.x, from.y);
      await win.mouse.down({ button });
      await win.mouse.move(from.x + dx / 2, from.y + dy / 2);
      await win.mouse.move(from.x + dx, from.y + dy);
      await win.mouse.up({ button });
      await win.waitForTimeout(100);
    }
  };
  const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1.5, `${what}: ${got} instead of ${want}`);
  const down = Math.round((await win.getByTestId('timeline').boundingBox()).height) - 160;
  const zoom = async (deltaY) => {
    await win.evaluate((deltaY) => {
      const el = document.querySelector('[data-testid=timeline]');
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new WheelEvent('wheel', { deltaY, ctrlKey: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
    }, deltaY);
    await win.waitForTimeout(150);
  };

  for (const align of ['top', 'middle', 'bottom']) {
    const where = `axis at the ${align}`;
    await choose(win, `align-${align}`);
    await win.keyboard.press('f');
    await win.waitForTimeout(300);

    // all cards fit
    const home = await view();
    assert.ok(home.top >= 0 && home.bottom <= home.h, `${where}: all cards are in sight to begin with`);
    for (const dy of [down, -down]) {
      const before = await view();
      await drag(60, dy);
      const after = await view();
      near(after.y, before.y, `${where}, all cards fit, dragged ${dy} down: up and down`);
      near(after.x, before.x + 60, `${where}, all cards fit: sideways`);
    }

    // they fit, but the left button has moved them out of sight (a pinned axis lets the view go one way only)
    const away = align === 'top' ? -down : down;
    await drag(0, away, { button: 'left', times: 3 });
    const lost = await view();
    assert.ok(lost.bottom < 0 || lost.top > lost.h, `${where}: the left button moves the cards out of sight as before`);
    await drag(0, away);
    near((await view()).y, lost.y, `${where}, out of sight: no further away`);
    await drag(0, -away, { times: 6 });
    const back = await view();
    assert.ok(back.top >= EDGE - 1.5 && back.bottom <= back.h - EDGE + 1.5, `${where}, out of sight: all cards come back, at ${back.top} to ${back.bottom} of ${back.h}`);
    await drag(0, -away);
    near((await view()).y, back.y, `${where}, back in sight: up and down`);

  }

  // more entries, each in a row of its own, and zoomed in with Ctrl: now they do not fit. All get the same year: without a date and a
  // connection they would stand side by side. In Compact they would do so with one year as well.
  await choose(win, 'scale-true');
  for (let i = 0; i < 8; i++) {
    await win.getByTestId('add-entry').click();
    await win.getByTestId('date-year').fill('3313');
    await win.getByTestId('date-year').press('Enter');
    await win.waitForTimeout(150);
  }
  for (const align of ['top', 'middle', 'bottom']) {
    const where = `axis at the ${align}`;
    await choose(win, `align-${align}`);
    await win.keyboard.press('f');
    await win.waitForTimeout(300);
    await zoom(-300);
    const big = await view();
    assert.ok(big.bottom - big.top > big.h, `${where}: zoomed in, the cards do not fit: ${big.top} to ${big.bottom} of ${big.h}`);
    await drag(0, down, { times: 8 });
    const highest = await view();
    if (align === 'top') near(highest.y, AXIS, `${where}, dragged down to the end: the axis in its place`);
    else near(highest.top, EDGE, `${where}, dragged down to the end: the highest card`);
    await drag(0, -down);
    assert.ok((await view()).y < highest.y - 50, `${where}, cards do not fit: the view moves up`);
    await drag(0, -down, { times: 8 });
    const lowest = await view();
    if (align === 'bottom') near(lowest.y, lowest.h - AXIS, `${where}, dragged up to the end: the axis in its place`);
    else near(lowest.bottom, lowest.h - EDGE, `${where}, dragged up to the end: the lowest card`);
  }
  await choose(win, 'align-middle');
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
}
step('the middle button moves the timeline up and down only when the cards do not fit, and never past them');
assert.deepEqual(errors, [], 'no renderer errors');
await app.close();

// ---------------------------------------------------------------- the months of a shortened stretch
env.POLYCHRONICON_TEST_DIR = path.join(base, 'Month World');
env.POLYCHRONICON_USER_DATA = path.join(base, 'month userdata');
({ app, win, errors } = await launch());
await win.getByTestId('new-project').click();
for (const [month, day] of [['September', '28'], ['November', '2']]) {
  await win.getByTestId('add-entry').click();
  await win.getByTestId('date-year').fill('1200');
  await win.getByTestId('date-year').press('Enter');
  await win.getByTestId('date-month').selectOption(month);
  await win.getByTestId('date-day').fill(day);
  await win.getByTestId('date-day').press('Enter');
  await win.waitForTimeout(200);
}
await win.getByTestId('timeline').click({ position: { x: 20, y: 60 } });
await win.keyboard.press('f');
await win.waitForTimeout(300);
await toLevel(win, 'Months');
// the months that are written: the first of them says which year it is, and January the next one
const months = await win.evaluate(() => [...document.querySelectorAll('.axis .tick-label')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((e) => e.textContent).filter((t) => /^[A-Z][a-z]+/.test(t)));
assert.match(months[0], /^[A-Z][a-z]+ 1[12]\d\d$/, `the first month in view says the year: ${months.join(', ')}`);
assert.ok(months.includes('November') && months.filter((m) => / \d+$/.test(m)).length > 1, `and so does each January: ${months.join(', ')}`);
await win.screenshot({ path: path.join(base, 'months.png') });
step('the first month in view says its year');

// zoom in on the first card until the days of the stretch are written, each beside its neighbours
const over = [];
let days = 0;
for (let i = 0; i < 40; i++) {
  await win.evaluate(() => {
    const el = document.querySelector('[data-testid=timeline]');
    const { left } = document.querySelector('.card').getBoundingClientRect();
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -150, clientX: left, clientY: el.getBoundingClientRect().top + 40, bubbles: true, cancelable: true }));
  });
  await win.waitForTimeout(80);
  over.push(...(await axisWords()).over.map((o) => `step ${i}: ${o}`));
  days = Math.max(days, await win.locator('.axis .tick-label', { hasText: /^\d{1,2}$/ }).count());
}
assert.ok(days > 5, `days were written: ${days}`);
assert.deepEqual(over, [], 'words on the axis over each other');
step('days and the date before them are written beside each other, not over each other');
assert.deepEqual(errors, []);
await app.close();
// ---------------------------------------------------------------- jumping straight to a scale
env.POLYCHRONICON_TEST_DIR = path.join(base, 'Jump World');
env.POLYCHRONICON_USER_DATA = path.join(base, 'jump userdata');
({ app, win, errors } = await launch());
await win.getByTestId('new-sample').click();
await win.waitForTimeout(500);
const scaleBadge = win.getByTestId('scale-badge');
const menu = win.getByTestId('context-menu');
const openScales = async () => {
  await scaleBadge.click();
  await menu.waitFor();
  return menu.locator('[data-testid^=jump-]').evaluateAll((rows) => rows.map((r) => ({
    name: r.dataset.testid.slice(5), present: r.getAttribute('aria-current') === 'true',
  })));
};
const jump = async (name) => {
  await win.getByTestId(`jump-${name}`).click();
  await win.waitForTimeout(250);
  return (await scaleBadge.innerText()).trim();
};
const cardBoxes = () => win.evaluate(() => [...document.querySelectorAll('.card')].map((c) => {
  const r = c.getBoundingClientRect();
  return { id: c.dataset.entryId, x: r.left, y: r.top, w: r.width, h: r.height };
}));
// A card is put `beside` pixels right of the middle of the view, by dragging the empty timeline sideways
const toMiddle = async (id, beside) => {
  const t = await win.getByTestId('timeline').boundingBox();
  const at = (await cardBoxes()).find((c) => c.id === id);
  const by = t.x + t.width / 2 + beside - at.x;
  const [x, y] = [t.x + t.width / 2, t.y + t.height - 60];
  await win.mouse.move(x, y);
  await win.mouse.down();
  await win.mouse.move(x + by, y, { steps: 5 });
  await win.mouse.up();
  await win.waitForTimeout(150);
};
// a card with a date, about in the middle of the story
const held = await win.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => !c.querySelector('.card-date.undated'))
  .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[2].dataset.entryId);
const atHeld = async () => (await cardBoxes()).find((c) => c.id === held);
const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1.5, `${what}: ${got} instead of ${want}`);
const middleX = async () => { const t = await win.getByTestId('timeline').boundingBox(); return t.x + t.width / 2; };

const timelineBox = () => win.getByTestId('timeline').boundingBox();
/** the card whose middle is nearest to the middle of the timeline */
const nearestCard = async () => {
  const t = await timelineBox();
  const off = (c) => Math.hypot(c.x + c.w / 2 - t.x - t.width / 2, c.y + c.h / 2 - t.y - t.height / 2);
  return (await cardBoxes()).sort((a, b) => off(a) - off(b))[0];
};
/** Jump, or choose the present scale again: the card that was nearest is in the middle then, and the badge names the scale. */
const jumpCentres = async (name, what) => {
  const was = await nearestCard();
  const says = await jump(name);
  const t = await timelineBox();
  const is = (await cardBoxes()).find((c) => c.id === was.id);
  near(is.x + is.w / 2, t.x + t.width / 2, `${what}, ${name}: the nearest card comes to the middle`);
  if (was.y >= t.y && was.y + was.h <= t.y + t.height) near(is.y, was.y, `${what}, ${name}: it keeps its height`);
  else assert.ok(is.y >= t.y - 1 && is.y + is.h <= t.y + t.height + 1, `${what}, ${name}: it is brought into view`);
  assert.equal(says.split(' · ')[0], name, `${what}: the badge names the picked scale`);
  return says;
};
/** drag the empty timeline, starting low at the left */
const dragView = async (dx, dy) => {
  const t = await timelineBox();
  const [x, y] = [t.x + t.width / 2, t.y + t.height - 60];
  await win.mouse.move(x, y);
  await win.mouse.down();
  await win.mouse.move(x + dx, y + dy, { steps: 5 });
  await win.mouse.up();
  await win.waitForTimeout(150);
};
/** no card stands across the middle of the view, sideways */
const emptyMiddle = async () => { const mid = await middleX(); return !(await cardBoxes()).some((c) => c.x <= mid && c.x + c.w >= mid); };
const creation = await win.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => !c.querySelector('.card-date.undated'))
  .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0].dataset.entryId);
const last = await win.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => !c.querySelector('.card-date.undated'))
  .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).at(-1).dataset.entryId);
const fitted = async (mode) => {
  await choose(win, `scale-${mode}`);
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
};

/** what the badge says after the name of a scale */
const after_ = { compact: ' · compact', true: '', room: ' · room for lines' };
for (const mode of ['compact', 'true', 'room']) {
  await fitted(mode);
  await toMiddle(held, -60);
  const scales = await openScales();
  assert.deepEqual(scales.map((s) => s.name), ['Days', 'Months', 'Years', '2 years', '5 years', 'Decades', 'Centuries', 'Millennia']);
  assert.equal(scales.filter((s) => s.present).map((s) => s.name).join(), (await scaleBadge.innerText()).split(' · ')[0], 'the present scale is ticked');
  if (mode === 'compact') await win.screenshot({ path: `${shots}/scale-menu-compact.png` });
  await win.keyboard.press('Escape');
  for (const { name } of scales) {
    await toMiddle(held, -60);
    await openScales();
    const says = await jumpCentres(name, mode);
    // the true scale has too many rows for this window at millennia, so Compact stands in (`e2e-stay`)
    const shown = mode === 'true' && name === 'Millennia' ? 'compact' : mode;
    assert.equal(says, `${name}${after_[shown]}`, `${mode}: the badge after a jump to ${name}`);
    assert.equal((await openScales()).find((s) => s.present).name, name);
    await win.keyboard.press('Escape');
  }
  step(`${mode}: a jump to each of ${scales.length} scales, and the nearest card comes to the middle`);

  // a selected card that is further away does not win. The last one stands after its date alone, so it has other scales than the middle
  for (const [far, beside] of [[held, 300], [last, 450]]) {
    await fitted(mode);
    await win.locator(`.card[data-entry-id="${far}"]`).click();
    for (const name of ['Years', 'Decades', 'Centuries']) {
      await toMiddle(far, beside);
      assert.notEqual((await nearestCard()).id, far, `${mode}: another card is nearer than the selected one`);
      await openScales();
      await jumpCentres(name, `${mode}, with ${far === last ? 'the last' : 'another'} card selected`);
    }
    await win.locator('[data-testid=timeline]').click({ position: { x: 20, y: 60 } });
  }
  step(`${mode}: a selected card that is further away does not win`);
}

// from the middle of a long empty stretch, also when the scale that is shown is picked again
for (const mode of ['compact', 'true']) {
  await fitted(mode);
  await openScales();
  await jump('Decades');
  await choose(win, `scale-${mode}`);
  for (let again = 0; again < 2; again++) {
    await toMiddle(creation, -520);
    assert.ok(await emptyMiddle(), `${mode}: no card is across the middle`);
    await openScales();
    await jumpCentres('Years', `${mode}, from an empty stretch`);
  }
  step(`${mode}: a jump from an empty stretch ends on the nearest card`);
}

// with no card in view, the nearest one outside comes into view with those above and below it, by the smallest move up or down
await fitted('true');
for (let i = 0; i < 3; i++) await dragView(0, 500);
const below = await timelineBox();
assert.ok((await cardBoxes()).every((c) => c.y > below.y + below.height), 'all cards are below the view');
const outside = await nearestCard();
await openScales();
await jumpCentres('Centuries', 'with no card in view');
const across = (await cardBoxes()).filter((c) => c.x + c.w > below.x && c.x < below.x + below.width);
assert.ok(across.some((c) => c.id === outside.id));
near(Math.max(...across.map((c) => c.y + c.h)), below.y + below.height, 'the lowest card across the width comes just into view');
assert.ok(across.every((c) => c.y >= below.y - 1), 'and none is out at the top');
step('with no card in view, the nearest one comes into view, with all cards above and below it');

// Room for the lines: a view that stays on. True lengths, but two dates are never closer than a card needs.
await win.keyboard.press('Control+s');
await win.waitForTimeout(500);
const linked = JSON.parse(await fs.readFile(path.join(env.POLYCHRONICON_TEST_DIR, 'timeline.json'), 'utf8')).links.map((l) => [l.source, l.target]);
/** the connections whose cards are too close for a line with no extra bends, as needsMoreBends has it */
const bentLines = () => win.evaluate((pairs) => pairs.filter(([a, b]) => {
  const [s, t] = [a, b].map((id) => document.querySelector(`.card[data-entry-id="${id}"]`).getBoundingClientRect());
  const zoom = s.width / 200;
  const gap = Math.max(t.left - s.right, s.left - t.right);
  return gap < (Math.abs(t.top - s.top) < 88 * zoom ? 32 * zoom : 0) - 0.5;
}).length, linked);
const named = (title) => win.evaluate((t) => [...document.querySelectorAll('.card')].find((c) => c.innerText.includes(t)).dataset.entryId, title);
const [man, pact, crown, mira] = [await named('The Coming of Man'), await named('The Ember Pact'), await named('The First Crown'), await named('Mira finds the letter')];
const between = async (a, b) => { const all = await cardBoxes(); return all.find((c) => c.id === b).x - all.find((c) => c.id === a).x; };
const says = async () => (await scaleBadge.innerText()).trim();
/** choose a view, and look that the card that was nearest is in the middle */
const view = async (mode, what) => {
  const was = await nearestCard();
  await choose(win, `scale-${mode}`);
  await win.waitForTimeout(250);
  const [t, is] = [await timelineBox(), (await cardBoxes()).find((c) => c.id === was.id)];
  near(is.x + is.w / 2, t.x + t.width / 2, `${what}: the nearest card comes to the middle`);
  return says();
};
const marks = () => win.locator('.axis .tick-label').allTextContents();
const roundHundreds = async (what) => {
  const words = await marks();
  assert.ok(words.length > 2 && words.every((w) => Number(w.replace(/,/g, '')) % 100 === 0), `${what}: marks of centuries only, not ${words.join(', ')}`);
};

await fitted('true');
await openScales();
await jump('Centuries');
await toMiddle(pact, -60);
const trueBent = await bentLines();
const [longTrue, shortTrue] = [await between(creation, man), await between(pact, crown)];
assert.ok(trueBent > 0, 'the true scale crowds cards at centuries');
assert.equal(await view('room', 'from the true scale'), 'Centuries · room for lines', 'choosing the view keeps the level');
assert.equal(await bentLines(), 0, 'no line needs extra bends');
near(await between(creation, man), longTrue, 'a long stretch keeps its length');
assert.ok((await between(pact, crown)) > shortTrue + 50 && (await between(pact, crown)) >= 255, 'two close dates get room for a card');
assert.equal(await win.locator('.break-label').count(), 0, 'nothing is shortened');
await roundHundreds('in a widened stretch');
await win.screenshot({ path: `${shots}/room-for-lines.png` });
assert.equal(await view('true', 'back'), 'Centuries', 'and back keeps the level');
near(await between(pact, crown), shortTrue, 'as it was');
await view('room', 'again');
for (const name of ['Years', 'Decades', 'Centuries']) {
  await openScales();
  assert.equal(await jump(name), `${name} · room for lines`, 'picking a level keeps the view');
  assert.equal(await bentLines(), 0, name);
}
await openScales();
assert.deepEqual(await menu.locator('[data-testid^=scale-]').evaluateAll((rows) => rows.map((r) => [r.dataset.testid, r.getAttribute('aria-checked')])),
  [['scale-compact', 'false'], ['scale-true', 'false'], ['scale-room', 'true']], 'the menu of the badge has the three views too');
await win.keyboard.press('Escape');
step(`Room for the lines keeps the level, no line needs extra bends (${trueBent} did in the true scale), and no mark is finer than the level`);

// All three views have the same levels, and choosing another view keeps the level
for (const name of ['Months', 'Decades', 'Centuries']) {
  await choose(win, 'scale-compact');
  await openScales();
  assert.equal(await jump(name), `${name} · compact`);
  await toMiddle(mira, 0);
  assert.equal(await view('true', 'from Compact'), name);
  assert.equal(await view('room', 'from True scale'), `${name} · room for lines`);
  assert.equal(await view('compact', 'from Room for the lines'), `${name} · compact`);
}
step('Compact, True scale and Room for the lines keep the level of each other');

// Whatever the order of the views, no switch changes the zoom: there and back ends at the same one
{
  const zooms = async () => {
    await win.waitForTimeout(150);
    await win.keyboard.press('Control+s');
    await win.waitForTimeout(500);
    const { pxPerDay, zoom } = JSON.parse(await fs.readFile(path.join(env.POLYCHRONICON_TEST_DIR, 'project.json'), 'utf8')).view;
    return { pxPerDay, zoom };
  };
  const t = await timelineBox();
  await win.mouse.move(t.x + t.width / 2, t.y + t.height - 60);
  await win.mouse.wheel(0, -137); // a zoom that no jump gives
  await win.keyboard.down('Control');
  await win.mouse.wheel(0, -13);
  await win.keyboard.up('Control');
  const [start, level] = [await zooms(), (await says()).split(' · ')[0]];
  for (const mode of ['true', 'compact', 'room', 'compact', 'true', 'room', 'true', 'compact']) {
    await choose(win, `scale-${mode}`);
    assert.deepEqual(await zooms(), start, `to ${mode}: the same zoom`);
    assert.equal((await says()).split(' · ')[0], level, `to ${mode}: the same level`);
  }
}
step('switching between the three views, in any order, ends at the same zoom');

// Further out than the cards can come closer, the marks go on. "Fit" fills the width, and the view and its level come back after closing
await choose(win, 'scale-room');
await openScales();
await jump('Centuries');
const t0 = await timelineBox();
await win.mouse.move(t0.x + t0.width / 2, t0.y + t0.height - 60);
for (let i = 0; i < 8; i++) await win.mouse.wheel(0, 200);
await win.waitForTimeout(300);
assert.equal(await says(), 'Millennia · room for lines', 'the wheel goes on out');
await win.keyboard.press('f');
await win.waitForTimeout(300);
const fit = await says();
assert.match(fit, / · room for lines$/, '"Fit" keeps the view');
await openScales();
await jump('Decades');
await win.keyboard.press('Control+s');
await win.waitForTimeout(500);
await win.getByTestId('project-menu').click();
await win.getByTestId('close-project').click();
await win.getByTestId('open-project').click();
await win.waitForSelector('.card');
await win.waitForTimeout(600);
assert.equal(await says(), 'Decades · room for lines', 'the view and the level come back');
step('the wheel goes on through the levels, "Fit" keeps the view, and view and level come back after closing');

// The level comes back in all three views, also when the view itself is zoomed
{
  const zoomNow = () => win.locator('.world').evaluate((w) => +w.style.transform.match(/scale\((.+?)\)/)[1]);
  const spaces = async () => { const xs = (await cardBoxes()).map((c) => c.x).sort((a, b) => a - b); return xs.map((x) => Math.round(x - xs[0])); };
  for (const mode of ['compact', 'true', 'room']) {
    await choose(win, `scale-${mode}`);
    await openScales();
    await jump('Centuries');
    const t = await timelineBox();
    await win.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
    await win.keyboard.down('Control');
    for (let i = 0; i < 3; i++) await win.mouse.wheel(0, mode === 'true' ? 20 : -20);
    await win.keyboard.up('Control');
    await win.waitForTimeout(1500); // it is kept, and saved, by itself
    const [was, zoom, stood] = [await says(), await zoomNow(), await spaces()];
    await win.getByTestId('project-menu').click();
    await win.getByTestId('close-project').click();
    await win.getByTestId('open-project').click();
    await win.waitForSelector('.card');
    await win.waitForTimeout(600);
    assert.equal(await says(), was, `${mode}: the same level after opening`);
    assert.ok(Math.abs((await zoomNow()) - zoom) < 1e-9, `${mode}: the same zoom of the view: ${await zoomNow()} instead of ${zoom}`);
    const now = await spaces();
    assert.ok(now.every((x, i) => Math.abs(x - stood[i]) <= 1), `${mode}: the cards stand as they did: ${now} and ${stood}`);
  }
}
step('the level comes back in all three views, also with the view itself zoomed');
await choose(win, 'scale-true');
await win.keyboard.press('f');
await win.waitForTimeout(300);

// in a small window the menu is all in view
await win.setViewportSize({ width: 900, height: 600 });
await openScales();
const inside = await menu.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
assert.ok(inside, 'the menu is inside the window');
await win.screenshot({ path: `${shots}/scale-menu.png` });
await win.keyboard.press('Escape');
await win.setViewportSize({ width: 1440, height: 880 });

// free placement: the cards stand still, and only the line of years changes
await choose(win, 'scale-true');
await inView(win, () => win.getByTestId('free-toggle').check());
await win.waitForTimeout(300);
const before1 = await cardBoxes();
await choose(win, 'scale-room');
await win.waitForTimeout(250);
assert.deepEqual(await cardBoxes(), before1, 'in free placement no view moves the cards');
await win.screenshot({ path: `${shots}/room-for-lines-free.png` });
const words = () => win.locator('.axis .tick-label').allTextContents().then((t) => t.join());
await openScales();
await jump('Centuries');
const centuries = await words();
await openScales();
assert.equal(await jump('Months'), 'Months · room for lines');
assert.notEqual(await words(), centuries, 'the line changed');
assert.deepEqual(await cardBoxes(), before1, 'the cards stand still');
step('free placement: a jump stretches the line, and the cards stand still');
assert.deepEqual(errors, [], 'no renderer errors');
await app.close();
// ---------------------------------------------------------------- how far the compact scale zooms out
env.POLYCHRONICON_TEST_DIR = path.join(base, 'Limit World');
env.POLYCHRONICON_USER_DATA = path.join(base, 'limit userdata');
({ app, win, errors } = await launch());
{
  await win.getByTestId('new-project').click();
  await win.getByTestId('add-entry').waitFor();
  // 99 years and 2900 years apart: as narrow as the cards allow, the three need far less than the window
  for (const year of ['1', '100', '3000']) {
    await win.getByTestId('add-entry').click();
    await win.getByTestId('date-year').fill(year);
    await win.getByTestId('date-year').press('Enter');
    await win.waitForTimeout(150);
  }
  const file = path.join(env.POLYCHRONICON_TEST_DIR, 'project.json');
  const saved = async () => {
    await win.waitForTimeout(900);
    return fs.readFile(file, 'utf8');
  };
  const pxNow = async () => JSON.parse(await saved()).view.pxPerDay;
  const wheel = async (deltaY, times = 1) => {
    await win.evaluate(([deltaY, times]) => {
      const el = document.querySelector('[data-testid=timeline]');
      const r = el.getBoundingClientRect();
      for (let i = 0; i < times; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: r.left + r.width / 2, clientY: r.top + 40, bubbles: true, cancelable: true }));
    }, [deltaY, times]);
    await win.waitForTimeout(150);
  };
  /** where the cards stand in the drawing */
  const drawn = () => win.evaluate(() => [...document.querySelectorAll('.card')].map((c) => parseFloat(c.style.left)).sort((a, b) => a - b));
  /** the room right and left of all cards, in pixels of the screen */
  const margins = () => win.evaluate(() => {
    const t = document.querySelector('[data-testid=timeline]').getBoundingClientRect();
    const cards = [...document.querySelectorAll('.card')].map((c) => c.getBoundingClientRect());
    return { left: Math.min(...cards.map((r) => r.left)) - t.left, right: t.right - Math.max(...cards.map((r) => r.right)) };
  });
  await win.locator('[data-testid=timeline]').click({ position: { x: 20, y: 60 } });

  await wheel(-400, 8);
  const zoomedIn = await pxNow();
  assert.ok((await margins()).right < 0, 'zoomed in, not all cards are in view');
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
  const m = await margins();
  assert.ok(m.left >= 0 && m.right >= 0, `"Fit" shows all cards: ${m.left} and ${m.right} pixels beside them`);
  assert.ok(m.right < 60, `and zooms out no further than that needs: ${m.right} pixels are left`);
  const fitted = await pxNow();
  assert.ok(fitted < zoomedIn, `"Fit" zoomed time out: ${zoomedIn} to ${fitted}`);
  await win.keyboard.press('f');
  assert.equal(await pxNow(), fitted, 'with all cards in view, "Fit" leaves the zoom');
  step('"Fit" zooms time out as far as all cards need in the compact scale, and no further');

  await wheel(300, 60);
  const narrow = await drawn();
  // two steps of 256 and the last card; the last 2% of the whole width is left out
  assert.ok(narrow[2] - narrow[0] >= 511 && narrow[2] - narrow[0] + 200 <= 712 * 1.02 + 1, `the cards stand side by side: ${narrow}`);
  assert.equal((await win.getByTestId('scale-badge').innerText()).trim(), 'Millennia · compact', 'and the levels went on to the widest one');
  const atLimit = await saved();
  await wheel(300, 5);
  assert.equal(await saved(), atLimit, 'a step further out changes nothing');
  const outermost = await pxNow();
  await wheel(-120);
  assert.ok((await pxNow()) > outermost * 1.05, 'the first step back in counts at once');
  step('zooming out goes on through the levels, and stops at the widest one');
  // saved zoomed in: opening is no "Fit" that the writer asked for
  await wheel(-400, 8);
  const inside = await saved();
  await app.close();
  ({ app, win, errors } = await launch());
  await win.getByTestId('open-project').click();
  await win.waitForSelector('.card');
  await win.waitForTimeout(400);
  assert.equal(await saved(), inside, 'opening a project that was saved zoomed in keeps its zoom');
  await win.keyboard.press('f');
  await win.waitForTimeout(300);
  const scaleNow = () => win.locator('.world').evaluate((w) => w.style.transform.match(/scale\((.+?)\)/)[1]);
  await win.waitForTimeout(1000);
  const fittedAt = await scaleNow();
  await win.keyboard.down('Control');
  await win.mouse.move(400, 300);
  await win.mouse.wheel(0, 20);
  await win.keyboard.up('Control');
  await win.waitForTimeout(100);
  const leftAt = await scaleNow();
  assert.notEqual(leftAt, fittedAt);
  await app.close();

  // saved while zoomed out further than that
  const project = JSON.parse(await fs.readFile(file, 'utf8'));
  project.view.pxPerDay = 1e-6;
  await fs.writeFile(file, `${JSON.stringify(project, null, 2)}\n`); // as the app writes it
  const before = await fs.readFile(file, 'utf8');
  ({ app, win, errors } = await launch());
  await win.getByTestId('open-project').click();
  await win.waitForSelector('.card');
  await win.waitForTimeout(400);
  assert.equal(await saved(), before, 'opening changes nothing');
  assert.equal(await scaleNow(), leftAt, 'the zoom of the view was kept, also when the app closed right after it');
  const farOut = await drawn();
  assert.ok(farOut.every((x, i) => Math.abs(x - farOut[0] - (narrow[i] - narrow[0])) <= 712 * 0.02 + 1), `and the cards stand as at the limit, but for that 2%: ${farOut} and ${narrow}`);
  await wheel(300, 3);
  assert.equal(await saved(), before, 'a step out changes nothing');
  await win.keyboard.press('f');
  assert.equal(await pxNow(), 1e-6, '"Fit" leaves the zoom through time while all cards are in view');
  await wheel(-120);
  // the limit is a level, so its zoom through time goes with the zoom of the view
  assert.ok((await pxNow()) > outermost * 0.9, 'the first step in counts from the limit');
  step('a project that was saved further out stays so, until the writer zooms in');

  await choose(win, 'scale-true');
  await wheel(300, 10);
  const far = await pxNow();
  await wheel(300);
  assert.ok(await pxNow() < far, 'the true scale goes on');
  step('the true scale has no such limit');
}
assert.deepEqual(errors, [], 'no renderer errors');
await app.close();
console.log('E2E PASSED');
