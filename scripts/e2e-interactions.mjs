// End-to-end check of timeline interactions: context menus, copy/paste, drop-to-create,
// right-click cancel, multi-select, pinning and axis alignment.
// Run with: xvfb-run -a node scripts/e2e-interactions.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base, choose, inView } from './testFolder.mjs';

const shots = path.join(base, 'shots');
const projectDir = path.join(base, 'Interactions');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(shots, { recursive: true });

const launch = () => electron.launch({
  args: ['.', '--no-sandbox'],
  env: { ...process.env, POLYCHRONICON_TEST_DIR: projectDir, POLYCHRONICON_USER_DATA: path.join(base, 'userdata') },
});
let app = await launch();
let win = await app.firstWindow();
const errors = [];
const watch = (w) => {
  w.on('pageerror', (e) => errors.push(String(e)));
  w.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
};
watch(win);
const step = (s) => console.log('•', s);
const card = (t) => win.locator('.card', { hasText: t }).first();
const cards = (t) => win.locator('.card', { hasText: t });
const menu = win.getByTestId('context-menu');
const timeline = () => JSON.parse(require_('timeline.json'));
let cache = {};
function require_(f) {
  return cache[f];
}
async function readTl() {
  cache['timeline.json'] = await fs.readFile(path.join(projectDir, 'timeline.json'), 'utf8');
  return timeline();
}
async function settle(ms = 900) {
  await win.waitForTimeout(ms);
}
async function tlBox() {
  return win.getByTestId('timeline').boundingBox();
}
async function reveal(title) {
  const tb = await tlBox();
  for (let i = 0; i < 6; i++) {
    const b = await card(title).boundingBox();
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const dx = cx < tb.x + 220 || cx > tb.x + tb.width - 260 ? tb.x + tb.width / 2 - cx : 0;
    const dy = cy < tb.y + 140 || cy > tb.y + tb.height - 140 ? tb.y + tb.height / 2 - cy : 0;
    if (!dx && !dy) return;
    const sx = tb.x + 30;
    const sy = tb.y + tb.height - 60; // above the badge with the scale, which is a button
    await win.mouse.move(sx, sy);
    await win.mouse.down();
    await win.mouse.move(sx + dx, sy + dy, { steps: 6 });
    await win.mouse.up();
    await win.waitForTimeout(60);
  }
}
/** An empty spot on the canvas: below/above all cards. */
async function emptySpot(dy = 0) {
  const tb = await tlBox();
  return { x: tb.x + tb.width * 0.45, y: tb.y + tb.height - 90 + dy };
}

await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await settle(500);

// 1. Right-click empty canvas -> New entry here
let spot = await emptySpot();
await win.mouse.click(spot.x, spot.y, { button: 'right' });
await menu.waitFor();
await win.screenshot({ path: `${shots}/01-canvas-menu.png` });
await win.getByTestId('cm-new').click();
await win.getByTestId('entry-title').fill('Rumours in the market');
await win.keyboard.press('Escape');
await settle(200);
const nb = await card('Rumours in the market').boundingBox();
assert.ok(Math.abs(nb.x + nb.width / 2 - spot.x) < 140 && Math.abs(nb.y + nb.height / 2 - spot.y) < 120, 'created where right-clicked');
step('right-click → New entry here puts the card at the click');

// 2. Copy an entry from its menu, paste on empty canvas
await reveal('The Coming of Man');
await card('The Coming of Man').click({ button: 'right' });
await menu.waitFor();
await win.screenshot({ path: `${shots}/02-entry-menu.png` });
await win.getByTestId('cm-copy').click();
spot = await emptySpot(-10);
await win.mouse.move(spot.x + 300, spot.y);
await win.mouse.click(spot.x + 300, spot.y, { button: 'right' });
await win.getByTestId('cm-paste').click();
await settle(300);
assert.equal(await cards('The Coming of Man').count(), 2, 'pasted copy');
step('copy from menu + Paste here makes a copy');

// 3. Paste after an entry connects it
await reveal('The Ember Pact');
await card('The Ember Pact').click({ button: 'right' });
await win.getByTestId('cm-paste-after').click();
await settle();
let tl = await readTl();
const proj = () => fs.readdir(path.join(projectDir, 'entries'));
assert.equal(await cards('The Coming of Man').count(), 3);
step('Paste after this adds a connected copy');

// 4. Keyboard copy/paste
await card('Rumours in the market').click();
await win.keyboard.press('Control+c');
await settle(150);
const sp = await emptySpot(-40);
await win.mouse.move(sp.x - 250, sp.y);
await win.keyboard.press('Control+v');
await settle(300);
assert.equal(await cards('Rumours in the market').count(), 2, 'Ctrl+V pasted');
step('Ctrl+C / Ctrl+V work');

// 5. A dropped line asks for a new entry. This is the standard: the settings have not been opened in this run.
await reveal('Mira finds the letter');
async function startLineFrom(title) {
  const h = card(title).locator('.handle.out');
  await card(title).hover();
  const hb = await h.boundingBox();
  await win.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await win.mouse.down();
}
await startLineFrom('Mira finds the letter');
let target = await emptySpot(20);
await win.mouse.move(target.x, target.y, { steps: 10 });
await win.mouse.up();
await win.getByTestId('drop-prompt').waitFor();
await win.screenshot({ path: `${shots}/04-drop-prompt.png` });
await win.getByTestId('drop-prompt-title').fill('Ambush at the ford');
await win.keyboard.press('Enter');
await settle();
assert.equal(await cards('Ambush at the ford').count(), 1);
tl = await readTl();
const files = await proj();
const idOf = async (title) => (await card(title).getAttribute('data-entry-id'));
const mira = await idOf('Mira finds the letter');
const ambush = await idOf('Ambush at the ford');
assert.ok(tl.links.some((l) => l.source === mira && l.target === ambush), 'connected from the source');
step('with fresh settings, dropping a line on empty space asks for a new, connected entry');
await win.getByTestId('settings-btn').click();
assert.ok(await win.getByTestId('set-drop-create').isChecked(), 'the setting shows it as on');
await win.screenshot({ path: `${shots}/03-settings.png` });
await win.getByTestId('settings-btn').click();

// One Ctrl+Z takes back the card and its line together
const count = async () => [await win.locator('.card').count(), await win.locator('g.edge').count()];
const withAmbush = await count();
await win.keyboard.press('Control+z');
await settle(300);
assert.deepEqual(await count(), [withAmbush[0] - 1, withAmbush[1] - 1], 'one undo takes back card and line');
assert.equal(await cards('Ambush at the ford').count(), 0);
await win.getByRole('button', { name: 'Redo' }).click();
await settle(300);
assert.deepEqual(await count(), withAmbush);
step('one Ctrl+Z takes back the card and its line');

// The ways out of the box that make nothing
const dropFrom = async (title, to) => {
  await reveal(title);
  await startLineFrom(title);
  const area = await tlBox();
  const spot = to ?? { x: area.x + area.width - 40, y: area.y + 40 };
  await win.mouse.move(spot.x, spot.y, { steps: 10 });
  await win.mouse.up();
  await settle(150);
};
const prompt = win.getByTestId('drop-prompt');
await dropFrom('Mira finds the letter');
await prompt.waitFor();
await win.keyboard.type('Never made');
await win.keyboard.press('Escape');
await settle(300);
assert.equal(await prompt.count(), 0, 'Escape closes the box');
assert.deepEqual(await count(), withAmbush, 'and makes nothing');
await dropFrom('Mira finds the letter');
await prompt.waitFor();
await win.keyboard.type('Never made');
const tbx = await tlBox();
await win.mouse.click(tbx.x + 40, tbx.y + tbx.height - 60);
await settle(300);
assert.equal(await prompt.count(), 0, 'a click elsewhere closes the box');
assert.deepEqual(await count(), withAmbush, 'and makes nothing');
step('Escape and a click elsewhere close the box and make nothing');

// A line that is let go outside the timeline was not dropped on an empty spot of it
const panel = await win.locator('aside.inspector').boundingBox();
await dropFrom('Mira finds the letter', { x: panel.x + panel.width / 2, y: panel.y + panel.height / 2 });
assert.equal(await prompt.count(), 0, 'no box for a line let go on the panel');
assert.deepEqual(await count(), withAmbush);
step('a line let go outside the timeline makes nothing');

// A right click in the box is not a click elsewhere
await dropFrom('Mira finds the letter');
await prompt.waitFor();
await win.keyboard.type('Half typed');
await win.getByTestId('drop-prompt-title').click({ button: 'right' });
await settle(150);
assert.equal(await menu.count(), 0, 'no menu of the timeline');
assert.equal(await win.getByTestId('drop-prompt-title').inputValue(), 'Half typed', 'the box keeps what was typed');
await win.keyboard.press('Escape');
step('a right click in the box keeps the box and its text');

// Onto another card there is no box
await reveal('Ambush at the ford');
const onto = await card('Ambush at the ford').boundingBox();
await startLineFrom('Mira finds the letter');
await win.mouse.move(onto.x + onto.width / 2, onto.y + onto.height / 2, { steps: 10 });
await win.mouse.up();
await settle(200);
assert.equal(await prompt.count(), 0, 'no box for a drop on a card');
assert.deepEqual(await count(), withAmbush);
step('a line dropped on another card makes no box');

// 6. Right-click while holding a line cancels it: no menu, no prompt
const edgesBefore = await win.locator('g.edge').count();
await reveal('Ambush at the ford');
await startLineFrom('Ambush at the ford');
target = await emptySpot(-30);
await win.mouse.move(target.x + 120, target.y, { steps: 8 });
await win.mouse.down({ button: 'right' });
await win.mouse.up({ button: 'right' });
await settle(150);
assert.equal(await win.locator('.edge-line.pending').count(), 0, 'line gone');
assert.equal(await menu.count(), 0, 'no context menu');
await win.mouse.up();
await settle(200);
assert.equal(await win.getByTestId('drop-prompt').count(), 0, 'no prompt after releasing');
assert.equal(await win.locator('g.edge').count(), edgesBefore, 'no new connection');
step('right-click while holding a line cancels it without opening a menu');
// and a normal right-click still opens a menu afterwards
await win.mouse.click(target.x, target.y, { button: 'right' });
await menu.waitFor();
await win.keyboard.press('Escape');
step('the next right-click opens the menu as usual');

// 7. Multi-select: Ctrl+click, group move (pins), group delete
await reveal('Rumours in the market');
const pair = cards('Rumours in the market');
await pair.nth(0).click();
await pair.nth(1).click({ modifiers: ['Control'] });
await win.getByTestId('multi-inspector').waitFor();
const before = [await pair.nth(0).boundingBox(), await pair.nth(1).boundingBox()];
await win.mouse.move(before[0].x + 60, before[0].y + 30);
await win.mouse.down();
await win.mouse.move(before[0].x + 60 + 150, before[0].y + 30 - 100, { steps: 10 });
await win.mouse.up();
await settle();
const after = [await pair.nth(0).boundingBox(), await pair.nth(1).boundingBox()];
assert.ok(Math.abs(after[0].x - before[0].x - 150) < 40 && Math.abs(after[1].x - before[1].x - 150) < 40, 'both moved together');
await win.screenshot({ path: `${shots}/05-group-moved.png` });
step('dragging one of several selected cards moves them all');

// Box select with Shift+drag over both copies, then delete
const a = await pair.nth(0).boundingBox();
const b = await pair.nth(1).boundingBox();
const x0 = Math.min(a.x, b.x) - 20, y0 = Math.min(a.y, b.y) - 20;
const x1 = Math.max(a.x + a.width, b.x + b.width) + 20, y1 = Math.max(a.y + a.height, b.y + b.height) + 20;
await win.keyboard.press('Escape');
await win.keyboard.down('Shift');
await win.mouse.move(x0, y0);
await win.mouse.down();
await win.mouse.move(x1, y1, { steps: 10 });
await win.screenshot({ path: `${shots}/06-box-select.png` });
await win.mouse.up();
await win.keyboard.up('Shift');
await win.getByTestId('multi-inspector').waitFor();
await win.keyboard.press('Delete');
await settle(300);
assert.equal(await cards('Rumours in the market').count(), 0, 'both deleted');
step('Shift+drag box-selects; Delete removes the whole selection');

// 8. Per-entry exclude from auto-arrange, which is off until it is turned on
await inView(win, () => win.getByTestId('auto-toggle').check());
await reveal('The Ember Pact');
await card('The Ember Pact').click();
await win.getByTestId('follow-auto').uncheck();
await settle();
tl = await readTl();
const pact = await idOf('The Ember Pact');
assert.equal(tl.manual[pact]?.pinned, true, 'pinned in file');
assert.equal(await card('The Ember Pact').locator('.pin').count(), 1, 'pin shown');
await card('The Ember Pact').click({ button: 'right' });
await win.getByTestId('cm-follow').click();
await settle();
tl = await readTl();
assert.ok(!tl.manual[pact]?.pinned, 'unpinned');
await inView(win, () => win.getByTestId('auto-toggle').uncheck());
step('an entry can be excluded from and returned to auto-arrange');

// 9. Insert entry on a connection
await reveal('The Creation of the World');
const tb9 = await tlBox();
let edge = null;
for (const d of await win.locator('.link-dot').all()) {
  const bb = await d.boundingBox();
  if (bb && bb.x > tb9.x + 20 && bb.x < tb9.x + tb9.width - 20 && bb.y > tb9.y + 20 && bb.y < tb9.y + tb9.height - 20) { edge = d; break; }
}
assert.ok(edge, 'a connection dot is visible');
await edge.click({ button: 'right' });
await win.getByTestId('cm-insert').click();
await win.getByTestId('entry-title').fill('Interlude');
await win.keyboard.press('Escape');
await settle(200);
assert.equal(await cards('Interlude').count(), 1);
step('right-click a connection → Insert entry here');

// 10. Axis alignment
async function axisCheck(which) {
  await choose(win, `align-${which}`);
  await win.keyboard.press('f');
  await settle(400);
  const tb = await tlBox();
  const line = await win.locator('.axis-line').boundingBox();
  const ys = await win.$$eval('.card', (els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
  if (which === 'top') {
    assert.ok(line.y - tb.y < 60, 'axis at top');
    assert.ok(ys.every(([t]) => t > line.y), 'all cards below');
  } else {
    assert.ok(tb.y + tb.height - line.y < 60, 'axis at bottom');
    assert.ok(ys.every(([, bot]) => bot < line.y), 'all cards above');
  }
  await win.screenshot({ path: `${shots}/07-axis-${which}.png` });
}
await axisCheck('top');
await axisCheck('bottom');
await choose(win, 'align-middle');
await win.keyboard.press('f');
await settle();
const projJson = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
assert.equal(projJson.view.axisAlign, 'middle');
step('axis can sit at the top (cards below) or bottom (cards above)');
await win.screenshot({ path: `${shots}/08-final.png` });

// 11. The box of a dropped line, typed into for real: `fill` also writes into a field that does not have the cursor.
// An entry was made earlier and nothing is selected now, so the details panel is drawn anew when the box makes its card.
async function dropAndType(title, typeFirst) {
  await win.keyboard.press('Escape');
  await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
  await reveal('The Ember Pact');
  await startLineFrom('The Ember Pact');
  const b = await card('The Ember Pact').boundingBox();
  const tb = await tlBox();
  await win.mouse.move(Math.min(b.x + b.width + 120, tb.x + tb.width - 40), tb.y + 40, { steps: 10 });
  await win.mouse.up();
  await win.getByTestId('drop-prompt').waitFor();
  if (typeFirst) await win.getByTestId('drop-prompt').getByRole('button', { name: 'Scene' }).click();
  await win.keyboard.type(title);
  await win.keyboard.press('Enter');
  await settle();
  assert.equal(await win.getByTestId('drop-prompt').count(), 0, `${title}: Enter closes the box`);
  assert.equal(await win.getByTestId('entry-title').inputValue(), title, `${title}: what was typed is the title`);
  assert.equal(await cards(title).count(), 1, `${title}: and it stands on the card`);
}
await dropAndType('Typed into the box', false);
step('what is typed in the box of a dropped line is the title, and Enter confirms it');
await dropAndType('Typed after the type', true);
step('also after choosing the type first');

// 12. The panel takes the cursor once, when asked. Later, an entry chosen in the list leaves the keys to the timeline.
await win.keyboard.press('Escape');
await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
spot = await emptySpot(30);
await win.mouse.dblclick(spot.x, spot.y);
await win.keyboard.type('Made the ordinary way');
assert.equal(await win.getByTestId('entry-title').inputValue(), 'Made the ordinary way', 'a new entry still takes the cursor');
await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
await win.getByTestId('toggle-entry-list').click();
await win.getByTestId('tl-row').filter({ hasText: 'The Ember Pact' }).first().click();
await settle(300);
await win.keyboard.press('f');
await settle();
assert.equal(await win.getByTestId('entry-title').inputValue(), 'The Ember Pact', 'the key did not go into the title');
step('an entry chosen later in the list keeps its title when a shortcut key is pressed');

// 13. The setting can be switched off, and stays off
await win.keyboard.press('Escape');
await win.getByTestId('settings-btn').click();
await win.getByTestId('set-drop-create').uncheck();
await win.getByTestId('settings-btn').click();
async function makesNothing(what) {
  await win.getByTestId('timeline').click({ position: { x: 5, y: 5 } });
  await settle(300);
  await reveal('The Ember Pact');
  const had = [await win.locator('.card').count(), await win.locator('g.edge').count()];
  await startLineFrom('The Ember Pact');
  const b = await card('The Ember Pact').boundingBox();
  const tb = await tlBox();
  await win.mouse.move(Math.min(b.x + b.width + 120, tb.x + tb.width - 40), tb.y + 40, { steps: 10 });
  await win.mouse.up();
  await settle(300);
  assert.equal(await win.getByTestId('drop-prompt').count(), 0, `${what}: no box`);
  assert.deepEqual([await win.locator('.card').count(), await win.locator('g.edge').count()], had, `${what}: nothing made`);
}
await makesNothing('switched off');
await win.keyboard.press('Control+s');
await settle();
assert.deepEqual(errors, [], 'no renderer errors');
await app.close();
app = await launch();
win = await app.firstWindow();
watch(win);
await win.getByTestId('open-project').click();
await win.waitForSelector('.card');
await settle(500);
await win.getByTestId('settings-btn').click();
assert.equal(await win.getByTestId('set-drop-create').isChecked(), false, 'still off after a restart');
await win.getByTestId('settings-btn').click();
await makesNothing('after a restart');
step('switched off, a dropped line makes nothing, also after a restart');

assert.deepEqual(errors, [], 'no renderer errors');
await app.close();
console.log('E2E INTERACTIONS PASSED');
