// End-to-end check: a jump to a level, or another view, never puts cards out of sight at the top or bottom. Compact stands in then, with a
// message, and the view that was chosen comes back at the next level that fits.
// Run with: xvfb-run -a node scripts/e2e-stay.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base, choose, inView, slideTo, toLevel } from './testFolder.mjs';

const shots = path.join(base, 'shots');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(shots, { recursive: true });
let app, win;
const errors = [];
const dir = path.join(base, 'Stay');
async function launch() {
  app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...process.env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: path.join(base, 'userdata') } });
  win = await app.firstWindow();
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
}
const step = (s) => console.log('•', s);
const settle = (ms = 300) => win.waitForTimeout(ms);
const at = (id) => win.getByTestId(id);
const badge = async () => (await at('scale-badge').innerText()).trim();
/** the names of the cards across the width shown that are out at the top or bottom, also in part */
const cut = () => win.evaluate(() => {
  const t = document.querySelector('[data-testid=timeline]').getBoundingClientRect();
  return [...document.querySelectorAll('.card')].filter((c) => {
    const r = c.getBoundingClientRect();
    return r.right > t.left + 1 && r.left < t.right - 1 && (r.top < t.top - 1 || r.bottom > t.bottom + 1);
  }).map((c) => c.querySelector('.card-title')?.textContent ?? c.textContent);
});
const cards = () => win.evaluate(() => Object.fromEntries([...document.querySelectorAll('.card')].map((c) => {
  const r = c.getBoundingClientRect();
  return [c.dataset.entryId, [Math.round(r.left), Math.round(r.top)]];
})));
const message = () => win.locator('.toast', { hasText: 'stands in' });
/** the last message about it; the others go first, so that it is not one of an earlier step */
const said = async () => ((await message().count()) ? message().last().innerText() : '');
const quiet = () => win.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 12000 });
const chosen = async () => {
  let row;
  await inView(win, async () => (row = await win.locator('.context-menu [data-testid^=scale-][aria-checked=true]').evaluateAll((all) => all.map((r) => r.textContent.replace('✓', '').trim()))));
  assert.equal(row.length, 1);
  return row[0];
};
const LEVELS = ['Days', 'Months', 'Years', '2 years', '5 years', 'Decades', 'Centuries', 'Millennia'];

const resize = async (w, h) => {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [w, h]);
  await settle(500);
};
/** the project that was opened last */
const openLast = async () => {
  await win.locator('.recent-item').first().click();
  await win.waitForSelector('.card');
  await settle(600);
};

await launch();
await at('new-sample').click();
await win.waitForSelector('.card');
await settle(600);
await win.keyboard.press('Control+s');
await settle(700);

// 1. No level puts a card out at the top or bottom, in none of the views and with the line at any place: thirty scenes in a hundred years,
// and nine scenes of one date, which no scale can put apart.
const sample = path.join(base, 'Sample');
await app.close();
await fs.cp(dir, sample, { recursive: true });
const fill = async (years) => {
  await fs.rm(path.join(dir, 'entries'), { recursive: true });
  await fs.mkdir(path.join(dir, 'entries'));
  for (const [i, year] of years.entries())
    await fs.writeFile(path.join(dir, 'entries', `s${i}--s${i}.md`), `---\nid: s${i}\ntitle: Scene ${i}\ntype: scene\ntags:\n  - type: year\n    value: "${year}"\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\nText.`);
  const json = async (f, change) => fs.writeFile(path.join(dir, f), JSON.stringify(change(JSON.parse(await fs.readFile(path.join(sample, f), 'utf8'))), null, 2) + '\n');
  await json('timeline.json', ({ format, version }) => ({ format, version, links: [], manual: {} }));
  await json('project.json', ({ view, ...rest }) => ({ ...rest, view: { ...view, arrange: true, scaleMode: 'compact' } }));
};
/** Wherever the view is, a level where Compact stands in and back again ends at the same place. */
async function thereAndBack() {
  await choose(win, 'align-middle', 'scale-true');
  for (const [high, by] of [[760, 90], [760, -90], [640, 200], [640, -200]]) {
    await resize(1300, high);
    await toLevel(win, 'Days');
    const spot = await win.evaluate(() => {
      const t = document.querySelector('[data-testid=timeline]').getBoundingClientRect();
      for (let x = t.left + 40; x < t.right - 40; x += 20) if (!document.elementFromPoint(x, t.top + 120).closest('.card, button')) return { x, y: t.top + 120 };
    });
    await win.mouse.move(spot.x, spot.y);
    await win.mouse.down();
    await win.mouse.move(spot.x, spot.y + by, { steps: 6 });
    await win.mouse.up();
    // a jump can bring another card nearest to the middle, which the next one then holds on to: go on until that moves nothing
    let was;
    for (let i = 0, before = ''; i < 6 && JSON.stringify(was) !== before; i++) {
      before = JSON.stringify(was);
      await toLevel(win, 'Decades');
      was = await cards();
    }
    assert.equal(await badge(), 'Decades');
    await toLevel(win, 'Centuries');
    assert.equal(await badge(), 'Centuries · compact');
    await toLevel(win, 'Decades');
    assert.deepEqual(await cards(), was, `${high} high, moved by ${by}, there and back: every card is where it was`);
  }
}
const where = { crowded: Array.from({ length: 30 }, (_, i) => 1000 + Math.round(i * 3.4)), same: Array(9).fill(1000) };
for (const [what, years] of Object.entries(where)) {
  await fill(years);
  await launch();
  await openLast();
  await resize(1300, 760);
  const stoodIn = new Set();
  for (const align of ['top', 'bottom', 'middle'])
    for (const [view, name] of [['true', ''], ['room', ' · room for lines']]) {
      await choose(win, `align-${align}`, 'scale-compact');
      await toLevel(win, 'Years');
      await choose(win, `scale-${view}`);
      for (const level of [...LEVELS, ...LEVELS.slice(0, -1).reverse()]) {
        await toLevel(win, level);
        assert.deepEqual(await cut(), [], `${what}, ${view}, axis ${align}, ${level}: cards out of sight`);
        const now = await badge();
        assert.ok([`${level}${name}`, `${level} · compact`].includes(now), `${level} is shown, not ${now}`);
        if (now.endsWith('compact')) stoodIn.add(`${view} ${align} ${level}`);
      }
    }
  console.log(`${what}: Compact stood in at ${[...stoodIn].join(', ')}`);
  if (what === 'crowded') {
    assert.ok(stoodIn.has('true middle Centuries') && !stoodIn.has('true middle Days'), 'the true scale has too many rows at centuries, and not at days');
    assert.ok(![...stoodIn].some((x) => x.startsWith('room')), 'with room for the lines each date has its own place');
    await thereAndBack();
  } else {
    assert.equal(stoodIn.size, 6 * LEVELS.length, 'nine cards of one date fit at no level, in neither view');
    await quiet();
    await toLevel(win, 'Years');
    assert.match(await said(), /^Compact stands in for Room for the lines, .* does not fit at a closer scale either\.$/);
  }
  await app.close();
}
step('no level puts a card out of sight at the top or bottom');

// In free placement the cards stand still, so nothing stands in there, however high the pile is
await fill(where.same);
const change = async (f, more) => fs.writeFile(path.join(dir, f), JSON.stringify(more(JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'))), null, 2) + '\n');
await change('timeline.json', (x) => ({ ...x, free: Object.fromEntries(where.same.map((_, i) => [`s${i}`, { x: 0, y: i * 110 }])) }));
await change('project.json', (x) => ({ ...x, view: { ...x.view, free: true, scaleMode: 'true' } }));
await launch();
await openLast();
await resize(1300, 760);
for (const level of ['Decades', 'Millennia']) {
  const before = await cards();
  await toLevel(win, level);
  assert.deepEqual(await cards(), before, 'the cards stand still');
  assert.ok((await cut()).length, 'the pile is higher than the window');
  assert.equal(await badge(), level);
}
assert.equal(await said(), '');
await app.close();
step('free placement keeps the chosen view, also with cards out of sight');

// From here on the sample world, in a window that is too low for its rows at millennia
await fs.rm(dir, { recursive: true });
await fs.cp(sample, dir, { recursive: true });
await launch();
await openLast();
await resize(1000, 640);
/** the card to the middle, so that a jump holds on to it */
const middle = async (title) => {
  const t = await at('timeline').boundingBox();
  const c = win.locator('.card', { hasText: title }).first();
  await slideTo(win, c, t.x + t.width / 2 - (await c.boundingBox()).width / 2);
};

// 2. The message, the menus, and back at a level that fits, to where the true scale would have been
await choose(win, 'scale-true');
await toLevel(win, 'Decades');
await middle('The gates close');
await toLevel(win, 'Decades');
assert.equal(await badge(), 'Decades', 'the true scale fits at decades');
const decades = await cards();
await quiet();
await toLevel(win, 'Millennia');
assert.equal(await badge(), 'Millennia · compact');
const text = await said();
assert.match(text, /^Compact stands in for True scale, .* at the top or bottom here\. True scale fits at (.+) and closer\.$/);
const fits = text.match(/fits at (.+) and closer/)[1];
assert.equal(fits, 'Centuries', 'the widest level that fits');
await win.screenshot({ path: `${shots}/stands-in.png` });
assert.match(await chosen(), /^True scale.*Compact stands in$/, 'the chosen view is ticked, with a note');
await at('scale-badge').click();
assert.deepEqual(await win.locator('.context-menu [data-testid^=scale-]').evaluateAll((all) => all.map((r) => [r.dataset.testid, r.getAttribute('aria-checked'), /Compact stands in/.test(r.textContent)])),
  [['scale-compact', 'false', false], ['scale-true', 'true', true], ['scale-room', 'false', false]], 'and in the menu of the badge too');
await win.screenshot({ path: `${shots}/stands-in-menu.png` });
await win.keyboard.press('Escape');
await toLevel(win, 'Decades');
assert.equal(await badge(), 'Decades', 'the true scale comes back');
assert.deepEqual(await cards(), decades, 'and every card is where it was');
assert.equal(await chosen(), 'True scale');
await toLevel(win, 'Millennia');
await toLevel(win, fits);
assert.equal(await badge(), fits, 'at the level of the message the true scale fits');
step(`the message names a level that fits (${fits}), and the chosen view comes back there`);

// 3. Choosing the true scale where it does not fit, and Compact while it stands in
await choose(win, 'scale-compact');
await toLevel(win, 'Millennia');
await quiet();
await choose(win, 'scale-true');
await settle();
assert.equal(await badge(), 'Millennia · compact', 'Compact stays');
assert.match(await said(), /stands in for True scale/);
assert.match(await chosen(), /^True scale/);
const before = await cards();
await choose(win, 'scale-compact');
await settle();
assert.equal(await chosen(), 'Compact');
assert.deepEqual(await cards(), before, 'nothing moves when Compact is chosen while it stands in');
await toLevel(win, 'Decades');
assert.equal(await badge(), 'Decades · compact', 'and the true scale does not come back');
step('choosing a view while Compact stands in');

// 4. The wheel and “Fit” switch no view
const wheel = async (by, n) => {
  const t = await at('timeline').boundingBox();
  await win.mouse.move(t.x + t.width / 2, t.y + 30);
  for (let i = 0; i < n; i++) await win.mouse.wheel(0, by);
  await settle();
};
await choose(win, 'scale-true');
await toLevel(win, 'Millennia');
await wheel(-300, 12);
assert.match(await badge(), / · compact$/, 'the wheel stays in Compact');
assert.match(await chosen(), /^True scale/);
await win.keyboard.press('f');
await settle();
assert.match(await badge(), / · compact$/, 'and so does “Fit”');
await toLevel(win, 'Decades');
assert.equal(await badge(), 'Decades');
await wheel(300, 25);
assert.ok(!(await badge()).includes('compact'), 'the wheel in the true scale stays there');
await win.keyboard.press('f');
await settle();
assert.ok(!(await badge()).includes('compact'), 'and so does “Fit”');
step('the wheel and “Fit” switch no view');

// 5. Free placement, on and off again
await toLevel(win, 'Decades');
await choose(win, 'free-toggle');
await quiet();
await toLevel(win, 'Millennia');
assert.equal(await badge(), 'Millennia');
assert.equal(await said(), '');
await toLevel(win, 'Decades');
await choose(win, 'free-toggle');
step('free placement keeps the chosen view at every level');

// 6. Closing and opening: what was shown, and the choice is remembered
await toLevel(win, 'Millennia');
await win.keyboard.press('Control+s');
await settle(700);
await app.close();
const { view } = JSON.parse(await fs.readFile(path.join(dir, 'project.json'), 'utf8'));
assert.deepEqual([view.scaleMode, view.chosen], ['compact', 'true']);
await launch();
await openLast();
await resize(1000, 640);
assert.equal(await badge(), 'Millennia · compact', 'the project opens as it was closed');
assert.deepEqual(await cut(), []);
assert.match(await chosen(), /^True scale.*Compact stands in$/);
await toLevel(win, 'Decades');
assert.equal(await badge(), 'Decades', 'and the true scale comes back at a level that fits');
step('a project opens with what was shown, and remembers the chosen view');

await app.close();
assert.deepEqual(errors, [], 'no renderer errors');
console.log('E2E STAY PASSED');
