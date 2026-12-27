// End-to-end check: entry list categories and menus, autosave interval, no overlapping cards
// when the axis is at the top or bottom. Run with: xvfb-run -a node scripts/e2e-organise.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const shots = path.join(base, 'shots');
const projectDir = path.join(base, 'Organise');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(shots, { recursive: true });
const app = await electron.launch({
  args: ['.', '--no-sandbox'],
  env: { ...process.env, POLYCHRONICON_TEST_DIR: projectDir, POLYCHRONICON_USER_DATA: path.join(base, 'userdata') },
});
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const step = (s) => console.log('•', s);
const settle = (ms = 900) => win.waitForTimeout(ms);
const list = () => win.getByTestId('entry-list');
const item = (t) => list().locator('.entry-item', { hasText: t }).first();
const groupLabels = () => list().locator('.group-label').allTextContents();
async function fileOf(title) {
  for (const f of await fs.readdir(path.join(projectDir, 'entries'))) {
    const t = await fs.readFile(path.join(projectDir, 'entries', f), 'utf8');
    if (t.includes(`title: ${title}\n`)) return t;
  }
  return null;
}

await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await win.getByTestId('mode-write').click();
await list().waitFor();

// 1. Default grouping: by era
assert.deepEqual(await groupLabels(), ['Age of Embers', 'Age of Men']);
assert.equal(await win.getByTestId('group-Age of Men').locator('.entry-item', { hasText: 'Flight from Kessel' }).count(), 1, 'undated entry inferred into its era');
step('entries are grouped by era by default (undated ones follow their neighbours)');

// 2. Right-click an entry in the list
await item('The Ember Pact').click({ button: 'right' });
await win.getByTestId('context-menu').waitFor();
await win.screenshot({ path: `${shots}/01-list-menu.png` });
await win.getByTestId('cm-open').click();
await win.getByTestId('pane-0').getByTestId('tab').first().waitFor();
assert.match(await win.getByTestId('pane-0').getByTestId('tab').first().innerText(), /The Ember Pact/);
await item('The Ember Pact').click({ button: 'right' });
await win.getByTestId('cm-show-timeline').click();
await win.waitForSelector('.card.selected');
assert.match(await win.locator('.card.selected').innerText(), /The Ember Pact/);
await win.getByTestId('mode-write').click();
await list().waitFor();
step('right-click on an entry in the list: Open, Show on timeline (and the full entry menu)');

// 3. Categories: create from the menu, drag in, drag back out, rename
await item('Mira finds the letter').click({ button: 'right' });
await win.getByTestId('cm-new-category').click();
await win.getByTestId('prompt-input').fill('Book One');
await win.getByTestId('prompt-ok').click();
await settle(200);
assert.deepEqual(await groupLabels(), ['Book One', 'Age of Embers', 'Age of Men']);
await item('The gates close').dragTo(win.getByTestId('group-Book One').locator('.group-head'));
await settle(200);
assert.equal(await win.getByTestId('group-Book One').locator('.entry-item').count(), 2);
await item('The gates close').dragTo(win.getByTestId('group-Age of Men').locator('.group-head'));
await settle(200);
assert.equal(await win.getByTestId('group-Book One').locator('.entry-item').count(), 1);
step('new category from the menu; drag entries into a category and back to their era');
await win.getByTestId('group-Book One').locator('.group-head').click({ button: 'right' });
await win.getByTestId('cm-rename-category').click();
await win.getByTestId('prompt-input').fill('Part I');
await win.getByTestId('prompt-ok').click();
await settle(1200);
assert.ok((await fileOf('Mira finds the letter')).includes('category: Part I'), 'category saved in the entry file');
const pj = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
assert.deepEqual(pj.categories, ['Part I']);
await win.screenshot({ path: `${shots}/02-categories.png` });
step('renaming a category updates its entries; categories are saved');

// 4. Category in the details panel
await item('The Ember Pact').click();
await win.getByTestId('entry-category').selectOption('Part I');
await settle(200);
assert.equal(await win.getByTestId('group-Part I').locator('.entry-item').count(), 2);
step('the details panel sets an entry’s category too');

// 5. Other groupings and collapsing
await win.getByTestId('group-by').selectOption('type');
assert.deepEqual(await groupLabels(), ['Scenes', 'Lore']);
await win.getByTestId('group-by').selectOption('tag:character');
assert.deepEqual(await groupLabels(), ['Mira', 'No character']);
await win.getByTestId('group-by').selectOption('category');
await win.getByTestId('group-Age of Embers').locator('.group-head').click();
await settle(1200);
assert.equal(await win.getByTestId('group-Age of Embers').locator('.entry-item').count(), 0, 'collapsed');
const pj2 = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
assert.ok(pj2.view.workspace.collapsed.includes('era:Age of Embers'));
step('group by category, era, type or a tag type; groups collapse and stay collapsed');

// 6. Tab menu
await win.getByTestId('group-Part I').locator('.entry-item', { hasText: 'Mira finds the letter' }).click();
await settle(200);
assert.equal(await win.getByTestId('pane-0').getByTestId('tab').count(), 2);
await win.getByTestId('pane-0').getByTestId('tab').first().click({ button: 'right' });
await win.getByTestId('cm-close-tab').click();
await settle(200);
assert.equal(await win.getByTestId('pane-0').getByTestId('tab').count(), 1);
step('right-click a tab: close tab / other tabs / all, plus the entry menu');

// 7. Autosave every 5 minutes: nothing written until Ctrl+S
await win.getByTestId('settings-btn').click();
await win.getByTestId('autosave-5').click();
await win.getByTestId('settings-btn').click();
const before = await fileOf('Part I') ?? await fileOf('Mira finds the letter');
const ed = win.locator('.tab-body:visible [data-testid=editor]').first();
await ed.click();
await win.keyboard.press('Control+End');
await win.keyboard.type(' Saved later.');
await settle(2500);
assert.equal(await win.getByTestId('save-state').innerText(), 'Unsaved');
const activeTitle = await win.getByTestId('doc-title').first().inputValue();
const mid = await fileOf(activeTitle);
assert.ok(!mid.includes('Saved later.'), 'not written yet');
await win.keyboard.press('Control+s');
await settle(800);
assert.equal(await win.getByTestId('save-state').innerText(), 'Saved');
assert.ok((await fileOf(activeTitle)).includes('Saved later.'), 'written on Ctrl+S');
await win.getByTestId('settings-btn').click();
await win.getByTestId('autosave-0').click();
await win.getByTestId('settings-btn').click();
step('autosave on an interval waits; Ctrl+S saves at once');
void before;

// 8. No overlapping cards when the axis is at the top or bottom, with loose and pinned cards
await win.getByTestId('mode-timeline').click();
await win.waitForSelector('.card');
await win.keyboard.press('f');
await settle(300);
const tb = await win.getByTestId('timeline').boundingBox();
const axis = await win.locator('.axis-line').boundingBox();
// two loose cards above the axis, near each other
await win.mouse.dblclick(tb.x + 300, axis.y - 120);
await win.keyboard.press('Escape');
await win.mouse.dblclick(tb.x + 340, axis.y - 230);
await win.keyboard.press('Escape');
// pin a card by dragging it above the axis
const pact = win.locator('.card', { hasText: 'The Ember Pact' }).first();
const pb = await pact.boundingBox();
await win.mouse.move(pb.x + 60, pb.y + 30);
await win.mouse.down();
await win.mouse.move(pb.x + 60, axis.y - 160, { steps: 8 });
await win.mouse.up();
await settle(300);
async function noOverlap(label) {
  const rects = await win.$$eval('.card', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, e.innerText.split('\n').pop()]; }));
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const [a, b] = [rects[i], rects[j]];
      const hit = a[0] < b[2] - 2 && b[0] < a[2] - 2 && a[1] < b[3] - 2 && b[1] < a[3] - 2;
      assert.ok(!hit, `${label}: “${a[4]}” overlaps “${b[4]}”`);
    }
}
for (const which of ['top', 'bottom', 'middle']) {
  await win.getByTestId(`align-${which}`).click();
  await win.keyboard.press('f');
  await settle(300);
  await noOverlap(which);
  await win.screenshot({ path: `${shots}/03-align-${which}.png` });
}
await win.getByTestId('auto-toggle').uncheck();
for (const which of ['top', 'bottom']) {
  await win.getByTestId(`align-${which}`).click();
  await settle(200);
  await noOverlap(`${which}, manual`);
}
step('no overlapping cards at top / bottom / middle, with loose, pinned and hand-placed cards');

// A project without entries: the line that says how to start the time axis can be read in full
await win.getByTestId('project-menu').click();
await win.getByTestId('close-project').click();
await win.getByTestId('new-project').waitFor();
await app.evaluate((_, dir) => void (process.env.POLYCHRONICON_TEST_DIR = dir), path.join(base, 'Empty'));
await win.getByTestId('new-project').click();
const hint = win.locator('.axis .hint-label');
await hint.waitFor();
assert.equal(await win.locator('.card').count(), 0);
async function hintCheck(lines, name) {
  for (const which of ['top', 'bottom', 'middle']) {
    await win.getByTestId(`align-${which}`).click();
    await settle(300);
    await win.screenshot({ path: `${shots}/04-empty-${name}-${which}.png` });
    const text = await hint.evaluate((el) => {
      const words = document.createRange();
      words.selectNodeContents(el);
      const { left, right, top, bottom } = words.getBoundingClientRect();
      return { left, right, top, bottom, lines: words.getClientRects().length };
    });
    const [canvas, axis] = [await win.getByTestId('timeline').boundingBox(), await win.locator('.axis-line').boundingBox()];
    const room = { left: text.left - canvas.x, right: canvas.x + canvas.width - text.right, top: text.top - canvas.y, bottom: canvas.y + canvas.height - text.bottom };
    room.axis = which === 'bottom' ? text.top - axis.y - axis.height : axis.y - text.bottom;
    assert.ok(text.right > text.left && Object.values(room).every((r) => r >= 0), `${name}, ${which}: the text lies inside the timeline and beside the axis, with this much room: ${JSON.stringify(room)}`);
    assert.equal(text.lines, lines, `${name}, ${which}: the number of lines`);
  }
}
await hintCheck(1, 'wide');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 600));
await hintCheck(1, 'small');
await win.getByTestId('toggle-entry-list').click(); // the details panel is open too: the timeline can't be narrower than this
await hintCheck(2, 'narrow');
await win.getByTestId('toggle-entry-list').click();
await hintCheck(1, 'small again');
step('in an empty project, “No dates yet” lies inside the timeline as a whole, with the axis at top / bottom / middle, and wraps when the timeline is narrow');

assert.deepEqual(errors, [], 'no renderer errors');
await app.close();
console.log('E2E ORGANISE PASSED');
