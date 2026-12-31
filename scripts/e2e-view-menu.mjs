// End-to-end check: the View menu of the toolbar, with the mouse and with the keyboard alone, and the rows that the toolbar needs.
// Run with: xvfb-run -a node scripts/e2e-view-menu.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const shots = path.join(base, 'shots');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(shots, { recursive: true });
let app, win;
const errors = [];
async function launch(dir) {
  app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...process.env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: path.join(base, 'userdata') } });
  win = await app.firstWindow();
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
}
const step = (s) => console.log('•', s);
const settle = (ms = 300) => win.waitForTimeout(ms);
const at = (id) => win.getByTestId(id);
const menu = () => win.locator('.context-menu[aria-label=View]');
const button = () => at('view-menu');
const ticked = (id) => at(id).getAttribute('aria-checked');
/** the focus follows the lit row a moment later */
const focused = async (want) => {
  await win.waitForFunction((w) => new RegExp(w).test(document.activeElement?.getAttribute('data-testid') ?? ''), want, { timeout: 3000 }).catch(() => {});
  return win.evaluate(() => document.activeElement?.getAttribute('data-testid'));
};
const open = async () => {
  await button().click();
  await menu().waitFor();
};
const closed = async (how) => {
  await menu().waitFor({ state: 'detached', timeout: 3000 }).catch(() => assert.fail(`${how} leaves the menu open`));
};
const stillOpen = async (after) => {
  await settle(150);
  assert.equal(await menu().count(), 1, `the menu stays open after ${after}`);
};

const dir = path.join(base, 'View');
await launch(dir);
await at('new-sample').click();
await win.waitForSelector('.card');
await settle(600);

// 1. The choices are in the menu, and it shows what is on
assert.equal(await at('auto-toggle').count(), 0, 'no choice stands in the toolbar');
assert.equal(await button().getAttribute('aria-expanded'), 'false');
await open();
assert.equal(await button().getAttribute('aria-expanded'), 'true');
assert.equal(await at('auto-toggle').getAttribute('role'), 'menuitemcheckbox');
assert.equal(await at('scale-compact').getAttribute('role'), 'menuitemradio');
const states = async () => Object.fromEntries(await Promise.all(['auto-toggle', 'free-toggle', 'scale-compact', 'scale-true', 'scale-room', 'align-top', 'align-middle', 'align-bottom'].map(async (id) => [id, await ticked(id)])));
assert.deepEqual(await states(), { 'auto-toggle': 'false', 'free-toggle': 'false', 'scale-compact': 'true', 'scale-true': 'false', 'scale-room': 'false', 'align-top': 'false', 'align-middle': 'true', 'align-bottom': 'false' });
const badge = () => at('scale-badge').innerText();
const scaleName = (await badge()).replace(' · compact', '');
assert.equal(await at(`jump-${scaleName}`).getAttribute('aria-checked'), 'true', `the scale that is shown, ${scaleName}, is ticked`);
assert.equal(await at('line-toggle').count(), 0, 'the line can only be hidden in free placement');
step('the menu shows what is on');

// 2. Several things can be set at once
for (const id of ['auto-toggle', 'scale-true', 'align-top']) {
  await at(id).click();
  await stillOpen(id);
  assert.equal(await ticked(id), 'true', `${id} is on`);
}
assert.equal(await at('auto-toggle').isChecked(), true);
await at('scale-room').click();
await stillOpen('“Room for the lines”');
assert.deepEqual([await ticked('scale-room'), await ticked('scale-true')], ['true', 'false'], 'one of the three views is on');
for (const id of ['auto-toggle', 'scale-compact', 'align-middle']) await at(id).click();
assert.deepEqual(await states(), { 'auto-toggle': 'false', 'free-toggle': 'false', 'scale-compact': 'true', 'scale-true': 'false', 'scale-room': 'false', 'align-top': 'false', 'align-middle': 'true', 'align-bottom': 'false' });
step('choosing keeps the menu open');

// 3. What has no effect is grey, with the reason
await at('free-toggle').click();
await stillOpen('free placement');
assert.equal(await at('auto-toggle').isDisabled(), true);
assert.match(await at('auto-toggle').innerText(), /not in free placement/);
assert.equal(await at('scale-room').isDisabled(), false, 'the line of years has the three views also here');
await at('line-toggle').click();
await stillOpen('hiding the line');
assert.equal(await at('scale-badge').count(), 0);
for (const id of ['scale-compact', 'scale-true', 'scale-room', 'align-top', 'align-middle', 'align-bottom', 'jump-off']) {
  assert.equal(await at(id).isDisabled(), true, `${id} is grey without the line`);
  assert.match(await at(id).innerText(), /line is hidden/, `${id} says why`);
}
await win.screenshot({ path: `${shots}/menu-grey.png` });
await at('line-toggle').click();
await at('free-toggle').click();
assert.equal(await at('scale-compact').isDisabled(), false);
step('what has no effect is grey, with the reason');

// 4. Escape, a click elsewhere and the button close it; a jump does too
await win.keyboard.press('Escape');
await closed('Escape');
assert.equal(await focused('^view-menu$'), 'view-menu', 'the focus is back on the button');
await open();
await win.locator('.brand').click();
await closed('a click elsewhere');
await open();
await button().click();
await closed('its own button');
await open();
const stop = menu().locator('[data-testid^=jump-][aria-checked=false]').last();
const name = (await stop.getAttribute('data-testid')).slice(5);
await stop.click();
await closed('a jump');
await settle(400);
assert.equal((await badge()).replace(' · compact', ''), name, 'the view is at that scale');
await open();
assert.equal(await at(`jump-${name}`).getAttribute('aria-checked'), 'true');
await win.keyboard.press('Escape');
step('Escape, a click elsewhere, the button and a jump close it');

// 5. With the keyboard alone
await button().focus();
await win.keyboard.press('Enter');
await menu().waitFor();
assert.equal(await focused('^auto-toggle$'), 'auto-toggle', 'the first row has the focus');
await win.keyboard.press('ArrowDown');
assert.equal(await focused('^free-toggle$'), 'free-toggle');
await win.keyboard.press('Enter');
await stillOpen('Enter');
assert.equal(await ticked('free-toggle'), 'true');
assert.equal(await focused('^free-toggle$'), 'free-toggle', 'and keeps the focus');
await win.keyboard.press('Space');
await stillOpen('Space');
assert.equal(await ticked('free-toggle'), 'false');
await win.keyboard.press('ArrowUp');
assert.equal(await focused('^auto-toggle$'), 'auto-toggle');
await win.keyboard.press('End');
assert.match(await focused('^jump-'), /^jump-/);
await win.keyboard.press('Home');
assert.equal(await focused('^auto-toggle$'), 'auto-toggle');
await win.keyboard.press('Tab');
await closed('Tab');
await button().focus();
await win.keyboard.press('Space');
await menu().waitFor();
await win.keyboard.press('End');
await win.keyboard.press('Enter');
await closed('a jump with the keyboard');
assert.equal(await focused('^view-menu$'), 'view-menu');
step('it can be used with the keyboard alone');

// 6. The toolbar in one row, with all signs shown: a mistake, a second calendar, a hidden card, “Re-arrange” and a long name
await win.keyboard.press('Control+s');
await settle(700);
await app.close();
const json = async (f) => JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'));
const write = (f, v) => fs.writeFile(path.join(dir, f), JSON.stringify(v, null, 2) + '\n');
await write('project.json', { ...(await json('project.json')), name: 'The Long Chronicle of the Kingdoms of Aldmoor and Its Neighbours' });
const timeline = await json('timeline.json');
// a connection against the dates, between two new entries, so that no circle comes of it
for (const [id, title, year] of [['later', 'The later one', 400], ['earlier', 'The earlier one', 100]])
  await fs.writeFile(path.join(dir, 'entries', `${id}--${id}.md`), `---\nid: ${id}\ntitle: ${title}\ntype: scene\ntags:\n  - type: year\n    value: "${year}"\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\nText.`);
timeline.links.push({ id: 'l-back', source: 'later', target: 'earlier', note: '' });
await write('timeline.json', timeline);
await launch(dir);
await win.locator('.recent-item').first().click();
await win.waitForSelector('.card');
await settle(600);
await win.locator('.card', { hasText: 'Mira' }).first().click();
await win.keyboard.press('h');
await settle();

const width = async (w, h = 1000) => {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [w, h]);
  for (let i = 0; i < 50 && Math.abs((await win.evaluate(() => innerWidth)) - w) >= 30; i++) await settle(100);
  await settle(200);
  return win.evaluate(() => innerWidth);
};
const rows = () =>
  win.locator('.toolbar > *, .tb-end > *').evaluateAll((all) => {
    let [n, end] = [0, 0];
    for (const { top, bottom } of all.filter((x) => !x.classList.contains('tb-end')).map((x) => x.getBoundingClientRect()).filter((r) => r.height).sort((a, b) => a.top - b.top)) if (top >= end) [n, end] = [n + 1, bottom];
    return n;
  });
assert.ok((await width(1920)) >= 1890, 'the window is 1920 wide');
for (const [what, there] of [['the count of mistakes', 'mistakes-count'], ['the calendar', 'view-calendar'], ['the hidden card', 'toggle-entry-list']]) assert.equal(await at(there).count(), 1, `${what} is shown`);
assert.match(await at('toggle-entry-list').innerText(), /1 hidden/);
assert.equal(await win.getByRole('button', { name: 'Re-arrange' }).count(), 1);
assert.equal(await rows(), 1, 'one row at 1920 pixels');
await win.screenshot({ path: `${shots}/wide-closed.png` });
await open();
await win.screenshot({ path: `${shots}/wide-open.png` });
await win.keyboard.press('Escape');
step('one row at 1920 pixels with all signs shown');

let narrowest = 1920;
for (let w = 1900; w >= 900; w -= 20) {
  const real = await width(w);
  if ((await rows()) > 1 || real > narrowest) break;
  narrowest = real;
}
console.log(`the toolbar is one row down to about ${narrowest} pixels`);
// a second row of the toolbar, which a new sign can bring at any time, moves nothing on the screen
await width(narrowest + 20);
const cardAt = async () => (await win.locator('.card').first().boundingBox()).y;
const stood = await cardAt();
await width(narrowest - 40);
assert.equal(await rows(), 2);
assert.ok(Math.abs((await cardAt()) - stood) <= 1, `a card moved from ${stood} to ${await cardAt()} when the toolbar got a second row`);
await width(narrowest + 20);
assert.ok(Math.abs((await cardAt()) - stood) <= 1, 'and back');
step('a second row of the toolbar moves no card on the screen');
const least = await width(900, 600); // the smallest size the window can be given on an ordinary screen
const height = await win.evaluate(() => innerHeight);
console.log(`smallest window: ${least} × ${height}, ${await rows()} rows`);
assert.ok((await rows()) <= 2, 'two rows at most');
await win.screenshot({ path: `${shots}/small-closed.png` });
await open();
const box = await menu().boundingBox();
const own = await button().boundingBox();
assert.ok(box.y >= own.y + own.height, 'the menu leaves its button free, which closes it');
assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= least && box.y + box.height <= height, 'the menu is inside the smallest window');
await win.screenshot({ path: `${shots}/small-open.png` });
await win.keyboard.press('End');
const last = await win.locator('.context-menu .active').boundingBox();
assert.ok(last.y + last.height <= height, 'its last row can be reached');
await win.keyboard.press('Escape');
step('the smallest window: two rows at most, and the whole menu can be reached');

await app.close();
assert.deepEqual(errors, [], 'no renderer errors');
console.log('E2E VIEW MENU PASSED');
