// End-to-end check: the timeline far from the first date. At the scale Days a thousand years are 12 million pixels, and the browser
// draws no line beyond 4 to 8 million pixels of its start and no card right beyond 17 to 34 million, by the scale of the display.
// Run with: xvfb-run -a node scripts/e2e-far.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base, choose, inView } from './testFolder.mjs';

const shots = path.join(base, 'shots');
const dir = path.join(base, 'Far World');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(shots, { recursive: true });
let app, win;
const errors = [];
async function launch() {
  app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...process.env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: path.join(base, 'userdata') } });
  win = await app.firstWindow();
  await win.setViewportSize({ width: 1440, height: 880 }).catch(() => {});
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
}
const step = (s) => console.log('•', s);
const settle = (ms = 300) => win.waitForTimeout(ms);
const at = (id) => win.getByTestId(id);

// ---------------------------------------------------------------- a card in year 1, and two pairs, 10 days apart, far from it
await launch();
await at('new-project').click();
await at('add-entry').waitFor();
const ids = {};
for (const [name, year, day] of [['a', '1'], ['b1', '1001', '1'], ['b2', '1001', '11'], ['c1', '10001', '1'], ['c2', '10001', '11']]) {
  await at('add-entry').click();
  await at('date-year').fill(year);
  await at('date-year').press('Enter');
  if (day) {
    await at('date-month').selectOption({ label: 'January' });
    await at('date-day').fill(day);
    await at('date-day').press('Enter');
  }
  await settle(150);
  ids[name] = await win.locator('.card.selected').getAttribute('data-entry-id');
}
await win.keyboard.press('Control+s');
await settle(900);
await app.close();
// lines between them, all in the top row
const timeline = JSON.parse(await fs.readFile(path.join(dir, 'timeline.json'), 'utf8'));
for (const id of Object.values(ids)) timeline.manual[id].lane = 0;
timeline.links = [['a', 'b1'], ['b1', 'b2'], ['b2', 'c1'], ['c1', 'c2']].map(([from, to]) => ({ id: `${from}-${to}`, source: ids[from], target: ids[to], note: '' }));
await fs.writeFile(path.join(dir, 'timeline.json'), `${JSON.stringify(timeline, null, 2)}\n`);
await launch();
await at('open-project').click();
await win.waitForSelector('.card');

const area = () => win.locator('[data-testid=timeline]').boundingBox();
/** where something is drawn, in the window */
const box = (selector) => win.locator(selector).first().boundingBox();
const card = (name) => box(`.card[data-entry-id="${ids[name]}"]`);
const middle = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** the middle of the label of the line of years that reads `text`: the line is drawn from the dates, without the large numbers */
const label = async (text) => middle(await win.locator('.axis .tick-label', { hasText: new RegExp(`^${text}$`) }).first().boundingBox()).x;
/** Is something drawn in this upright strip of 13 pixels: a line that crosses it, that is. A dashed line needs a strip wider than its gaps. */
async function painted(x, y, width = 1) {
  const png = (await win.screenshot({ clip: { x: Math.round(x), y: Math.round(y) - 6, width, height: 13 }, scale: 'css' })).toString('base64');
  return win.evaluate(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const g = new OffscreenCanvas(img.width, img.height).getContext('2d');
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.width, img.height).data;
    return px.some((v, i) => i % 4 === 0 && v > 80);
  }, png);
}
const near = (a, b, what, by = 1.5) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
const wheel = async (deltaY, shiftKey = true) => {
  await win.evaluate(([deltaY, shiftKey]) => {
    const el = document.querySelector('[data-testid=timeline]');
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new WheelEvent('wheel', { deltaY, shiftKey, clientX: r.left + r.width / 2, clientY: r.top + 40, bubbles: true, cancelable: true }));
  }, [deltaY, shiftKey]);
  await settle(150);
};
const drag = async (from, to, during = async () => {}) => {
  await win.mouse.move(from.x, from.y);
  await win.mouse.down();
  await win.mouse.move(to.x, to.y, { steps: 4 });
  await settle(150);
  await during();
  await win.mouse.up();
  await settle(150);
};
/** "Fit", the card `name` to the middle, and a jump to Days */
async function days(name) {
  await win.keyboard.press('f');
  await settle();
  const [t, c] = [await area(), middle(await card(name))];
  const by = { x: t.x + t.width / 2 - c.x, y: t.y + t.height / 2 - c.y };
  const from = { x: t.x + (by.x < 0 ? t.width - 30 : 30), y: t.y + (by.y < 0 ? t.height - 90 : 60) };
  await drag(from, { x: from.x + by.x, y: from.y + by.y });
  await at('scale-badge').click();
  await at('jump-Days').click();
  await settle();
}
/** both cards of a pair begin at their dates, with their line and its point between them */
async function pair(year, one, two) {
  const [t, a, b] = [await area(), await card(one), await card(two)];
  assert.ok(a.x > t.x - 1 && b.x + b.width < t.x + t.width + 1, `both cards of ${year} are in view: ${a.x} and ${b.x}`);
  near(a.x, await label(`January ${year}`), `the card of 1 January ${year} stands at its date`);
  near(b.x, await label('11'), `the card of 11 January ${year} stands at its date`);
  assert.ok(await painted(a.x + a.width + (b.x - a.x - a.width) / 4, middle(a).y), `the line between the cards of ${year} is drawn`);
  const dot = await box(`[data-link-dot="${one}-${two}"]`);
  near(dot.x, (a.x + a.width + b.x) / 2, `the point of that line is in its middle`, 3);
}

await choose(win, 'scale-true');
for (const [year, one, two, name] of [['1001', 'b1', 'b2', 'a thousand'], ['10001', 'c1', 'c2', 'ten thousand']]) {
  await days(one);
  await pair(year, one, two);
  const [a, b] = [await card(one), await card(two)];
  assert.ok(await painted(a.x - 60, middle(a).y), 'the line from a card far to the left arrives');
  if (one === 'b1') assert.ok(await painted(b.x + b.width + 60, middle(b).y), 'the line to a card far to the right leaves');
  await win.screenshot({ path: `${shots}/days-${year}.png` });
  step(`${name} years after the first card, cards, lines and points stand at their dates at Days`);
}

// ---------------------------------------------------------------- what the writer does out there
{
  const [a, b] = [await card('c1'), await card('c2')];
  const corner = { x: a.x - 30, y: a.y - 60 };
  const other = { x: b.x + b.width + 30, y: b.y + b.height + 60 };
  await win.keyboard.down('Shift');
  await drag(corner, other, async () => {
    const drawn = await box('.select-box');
    near(drawn.x, corner.x, 'the selection box begins at the pointer’s first place');
    near(drawn.x + drawn.width, other.x, 'and ends at the pointer');
  });
  await win.keyboard.up('Shift');
  assert.equal(await win.locator('.card.selected').count(), 2, 'the box takes the two cards that it was drawn round');
  step('a selection box is drawn where it is pulled, and takes the cards in it');

  const handle = middle(await box(`.card[data-entry-id="${ids.c2}"] .handle.out`));
  // back to the left and down: the box of a new entry comes up to the right of the spot, and leaves the end of the line in view
  const to = { x: handle.x - 200, y: handle.y + 160 };
  await drag(handle, to, async () => {
    assert.ok(await painted(handle.x + 8, handle.y, 12), 'a connection that is drawn is painted from its card on');
    assert.ok(await painted(to.x - 14, to.y, 10), 'and ends at the pointer');
  });
  await at('drop-prompt').waitFor();
  // where it ends, not only where it leaves its card: a line with a wrong end begins the same way
  assert.ok(await painted(to.x - 14, to.y, 10), 'the line to the box of a new entry ends where it was dropped');
  await at('drop-prompt-title').press('Escape');

  const dot = middle(await box('[data-link-dot="c1-c2"] .link-dot'));
  const under = { x: dot.x, y: dot.y + 150 };
  await drag(dot, under, async () => {
    assert.equal(await win.getByTestId('between-line').count(), 2);
    assert.ok(await painted(under.x - 14, under.y, 10), 'the line from the first card ends at the dragged point');
    // the second goes straight to the middle of the left side of the second card
    const onWay = (part) => [under.x + (b.x - under.x) * part, under.y + (middle(b).y - under.y) * part];
    assert.ok(await painted(...onWay(0.25), 8), 'and the line to the second card begins at it');
  });
  step('a new connection, the box of a new entry and a dragged point of a line are drawn there');

  const t = await area();
  const spot = { x: t.x + 250, y: t.y + t.height - 160 };
  const before = await win.locator('.card').count();
  await win.mouse.dblclick(spot.x, spot.y);
  await settle();
  assert.equal(await win.locator('.card').count(), before + 1);
  const made = middle(await win.locator('.card.selected').boundingBox());
  near(made.x, spot.x, 'a double click makes a card under the pointer', 2);
  await win.getByRole('button', { name: 'Undo' }).click();
  await settle();
  assert.equal(await win.locator('.card').count(), before);
  step('a double click makes a card where it was clicked');
}

// ---------------------------------------------------------------- nothing jumps where the drawing gets a new start (every 524,288 pixels)
{
  await days('b1');
  let was = [await card('b1'), await card('b2')];
  for (let i = 0; i < 8; i++) {
    await wheel(150000);
    const now = [await card('b1'), await card('b2')];
    for (let j = 0; j < 2; j++) near(now[j].x, was[j].x - 150000, `step ${i + 1} to the side moves the card by the step`);
    was = now;
  }
  await wheel(-8 * 150000);
  await pair('1001', 'b1', 'b2');
  const grip = { x: (await card('b1')).x + 60, y: (await card('b1')).y + 20 };
  await win.mouse.move(grip.x, grip.y);
  await win.mouse.down();
  await win.mouse.move(grip.x + 80, grip.y + 100, { steps: 4 });
  await settle(150);
  for (let i = 0; i < 4; i++) {
    await wheel(200000);
    const held = await card('b1');
    near(held.x, grip.x + 80 - 60, 'a dragged card stays under the pointer while the wheel moves the view far', 2);
  }
  await win.keyboard.press('Escape');
  await win.mouse.up();
  await wheel(-4 * 200000);
  await pair('1001', 'b1', 'b2');
  step('moving the view far moves each card by just that, also while it is dragged');

  // with the wheel alone from one far pair to the other: nothing but the view changes on the way
  await days('c1');
  await win.keyboard.press('Control+s');
  await settle(900);
  const { pxPerDay } = JSON.parse(await fs.readFile(path.join(dir, 'project.json'), 'utf8')).view;
  // the Standard calendar counts its days as the calendar of the computer does
  await wheel(-((Date.UTC(10001, 0, 1) - Date.UTC(1001, 0, 1)) / 86400000) * pxPerDay);
  await pair('1001', 'b1', 'b2');
  step('nine thousand years by the wheel: lines follow the view as cards do');
}

// ---------------------------------------------------------------- free placement, auto-arrange and room for the lines
{
  await days('c1');
  const stood = [await card('c1'), await card('c2')];
  for (const [id, what] of [['free-toggle', 'free placement'], ['auto-toggle', 'auto-arrange']]) {
    await inView(win, () => win.getByTestId(id).check());
    await settle();
    const [a, b] = [await card('c1'), await card('c2')];
    near(a.x, stood[0].x, `the card stays where it was in ${what}`);
    near(b.x, stood[1].x, `the card stays where it was in ${what}`);
    assert.ok(await painted(a.x + a.width + (b.x - a.x - a.width) / 4, middle(a).y), `the line is drawn in ${what}`);
    await inView(win, () => win.getByTestId(id).uncheck());
    await settle();
    step(`${what}: cards and lines are drawn far out`);
  }
  await choose(win, 'scale-room');
  await settle();
  await days('c1');
  await pair('10001', 'c1', 'c2');
  await win.screenshot({ path: `${shots}/room-for-lines-10001.png` });
  step('room for the lines keeps long stretches, and draws cards and lines at their dates too');
}

assert.deepEqual(errors, [], 'no renderer errors');
await app.close();
console.log('E2E PASSED');
