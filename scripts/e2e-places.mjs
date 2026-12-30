// End-to-end check: where cards stand. Cards placed by hand and off their date, the sign and the way back, lines to the left, turning
// auto-arrange on and off, projects from 1.0.1, the first date of a project, and the strip of the eras.
// Run with: xvfb-run -a node scripts/e2e-places.mjs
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
const card = (t) => win.locator('.card', { hasText: t }).first();
const signOn = (t) => card(t).getByTestId('sign').count();
const json = async (dir, f) => JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'));
const save = async () => {
  await win.keyboard.press('Control+s');
  await settle(700);
};
/** where every card is drawn, in the units of the timeline */
const standing = async () =>
  Object.fromEntries(await win.$$eval('.card', (els) => els.map((e) => [e.dataset.entryId, [Math.round(parseFloat(e.style.left)), Math.round(parseFloat(e.style.top))]])));
const idOf = (t) => card(t).getAttribute('data-entry-id');
const spot = async (t) => (await standing())[await idOf(t)];
async function drag(t, dx, dy, before = async () => {}) {
  const b = await card(t).boundingBox();
  await win.mouse.move(b.x + 60, b.y + 20);
  await win.mouse.down();
  await win.mouse.move(b.x + 60 + dx, b.y + 20 + dy, { steps: 8 });
  await before();
  await win.mouse.up();
  await settle();
}
const fit = async () => {
  await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
  await win.keyboard.press('f');
  await settle();
};
/** Move the view so that a card is in the middle. */
async function bring(t) {
  const tl = await at('timeline').boundingBox();
  for (let i = 0; i < 8; i++) {
    const c = await card(t).boundingBox();
    const far = tl.x + tl.width / 2 - c.x - c.width / 2;
    if (Math.abs(far) < 40) return;
    const way = Math.max(-tl.width + 80, Math.min(tl.width - 80, far));
    const x = way < 0 ? tl.x + tl.width - 30 : tl.x + 30;
    await win.mouse.move(x, tl.y + 30);
    await win.mouse.down();
    await win.mouse.move(x + way, tl.y + 30, { steps: 5 });
    await win.mouse.up();
    await settle(80);
  }
}
const without = (all, ...ids) => Object.fromEntries(Object.entries(all).filter(([k]) => !ids.includes(k)));

// 1. A new project: placed by hand, nothing marked
const dir = path.join(base, 'Places');
await launch(dir);
await at('new-sample').click();
await win.waitForSelector('.card');
await settle(500);
assert.equal(await at('auto-toggle').isChecked(), false);
assert.equal(await win.locator('.card [data-testid=sign]').count(), 0, 'no card is marked');
step('auto-arrange is off in a new project, and no card has a sign');

// 2. A dated card off its date
const MAN = 'The Coming of Man';
await fit();
const man = await idOf(MAN);
const start = await standing();
await drag(MAN, 10, 0);
assert.deepEqual((await spot(MAN)), start[man], 'close to its date it catches on it');
await drag(MAN, 130, 0, async () => assert.equal(await signOn(MAN), 1, 'the sign is there while it is dragged'));
const off = await standing();
assert.ok(off[man][0] > start[man][0] + 60, 'it stands where it was dropped');
assert.deepEqual(without(off, man), without(start, man), 'and no other card moved');
assert.match(await card(MAN).getByTestId('sign').getAttribute('aria-label'), /^This card does not stand at its date, .*2400/);
await card(MAN).click();
assert.match(await at('wrong-place').innerText(), /does not stand at its date/);
await win.screenshot({ path: `${shots}/01-off-its-date.png` });
await save();
assert.equal((await json(dir, 'timeline.json')).manual[man].offDate, true);
step('a dated card can stand off its date: with a sign, a reason in the panel, and no other card moved');

// 3. Another date: it stays where it is, until it is brought back
await at('date-year').fill('2500');
await at('date-year').press('Enter');
await settle();
assert.deepEqual((await spot(MAN))[1], off[man][1]);
assert.equal(await signOn(MAN), 1, 'still marked');
await at('put-back').click();
await settle();
assert.equal(await signOn(MAN), 0);
assert.equal(await at('wrong-place').count(), 0);
await win.keyboard.press('Control+z');
await win.keyboard.press('Control+z');
await settle();
assert.equal(await signOn(MAN), 1, 'undo takes it off its date again');
await card(MAN).click({ button: 'right' });
assert.equal(await at('cm-back').innerText(), 'Back to its date');
await at('cm-back').click();
await settle();
assert.deepEqual(await standing(), start, 'all as in the beginning');
step('“Back to its date” in the panel and in the menu, also after another date; undo works');

// 4. A line to the left: a card before the one that it follows
const COUNCIL = 'Meanwhile, the council';
await bring('Mira finds the letter');
const council = await idOf(COUNCIL);
const b = await card(COUNCIL).boundingBox();
const first = await card('Mira finds the letter').boundingBox();
await drag(COUNCIL, first.x - b.x - 260, 90);
assert.equal(await signOn(COUNCIL), 1);
assert.match(await card(COUNCIL).getByTestId('sign').getAttribute('aria-label'), /^This card stands before “.+”, which it follows\.$/);
const stand = await standing();
const width = await card(COUNCIL).evaluate((e) => e.offsetWidth);
const curves = await win.$$eval('.edge-line', (els) => els.map((e) => e.getAttribute('d').match(/-?[\d.]+/g).map(Number)));
const toCouncil = curves.filter((c) => Math.abs(c[6] - (stand[council][0] + width)) < 2 && c[7] > stand[council][1] && c[7] < stand[council][1] + 200);
assert.ok(toCouncil.length && toCouncil.every((c) => c[0] > c[6]), 'the line arrives at its right side, from the right');
await card(COUNCIL).click();
await win.screenshot({ path: `${shots}/02-line-to-the-left.png` });
assert.deepEqual(without(stand, council), without(start, council));
await card(COUNCIL).click({ button: 'right' });
assert.equal(await at('cm-back').innerText(), 'Back to its place');
await at('cm-back').click();
await settle();
assert.equal(await signOn(COUNCIL), 0);
step('a card can stand before the one that it follows: marked, with a line to the left, and “Back to its place”');

// 5. Auto-arrange on and off, zoom, and opening again
await bring(MAN);
await drag(MAN, 130, 60);
const own = await standing();
await at('auto-toggle').check();
await settle();
assert.equal(await win.locator('.card [data-testid=sign]').count(), 0, 'auto-arrange takes the card to its date');
await save();
assert.equal((await json(dir, 'project.json')).view.arrange, true);
await at('auto-toggle').uncheck();
await settle();
assert.deepEqual(await standing(), own, 'and off again, all stand where the writer had them');
const signs = await win.locator('.card [data-testid=sign]').count();
for (const scale of ['true', 'compact']) {
  await at(`scale-${scale}`).click();
  await fit();
  assert.equal(await win.locator('.card [data-testid=sign]').count(), signs, `the same signs in the scale ${scale}`);
}
const fitted = await standing(); // at another zoom
for (const k in own) assert.equal(fitted[k][1], own[k][1], 'the same rows');
await save();
assert.equal('arrange' in (await json(dir, 'project.json')).view, false);
await app.close();
await launch(dir);
await at('open-project').click();
await win.waitForSelector('.card');
await settle(500);
assert.deepEqual(await standing(), fitted, 'the same after opening it again');
step('auto-arrange brings cards to their date, and off again each is back; the places are the same after opening again');

// 6. No card under the strip of the eras, wherever it is dropped
assert.ok(await at('era-strip').count());
for (const where of ['top', 'bottom', 'middle']) {
  await at(`align-${where}`).click();
  await fit();
  await bring(MAN);
  const strip = await at('era-strip').boundingBox();
  const c = await card(MAN).boundingBox();
  await drag(MAN, 90, strip.y + strip.height / 2 - (c.y + c.height / 2));
  const [s, m] = [await at('era-strip').boundingBox(), await card(MAN).boundingBox()];
  assert.ok(m.y >= s.y + s.height - 1 || m.y + m.height <= s.y + 1, `the card is not under the strip, with the line at the ${where}`);
}
step('a card that is dropped on the strip of the eras does not stay under it');
await app.close();

// 7. The first date in a project without dates: cards placed by hand stay where they are among each other
const bare = path.join(base, 'Bare');
await launch(bare);
await at('new-project').click();
await at('timeline').waitFor();
const tb = await at('timeline').boundingBox();
for (const [i, x] of [0.25, 0.5, 0.75].entries()) {
  await win.mouse.dblclick(tb.x + tb.width * x, tb.y + tb.height * (i % 2 ? 0.75 : 0.25));
  await at('entry-title').fill(`Card ${i}`);
  await win.keyboard.press('Escape');
}
await settle();
const loose = await standing();
assert.equal(Object.keys(loose).length, 3);
await card('Card 1').click();
await at('date-year').fill('1000');
await at('date-year').press('Enter');
await settle();
const dated = await standing();
const middle = await idOf('Card 1');
for (const k of Object.keys(loose)) assert.ok(Math.abs(dated[k][0] - dated[middle][0] - (loose[k][0] - loose[middle][0])) <= 2, 'the same distances');
step('the first date of a project leaves the cards where they are among each other');
await app.close();

// 8. Projects as 1.0.1 left them. That version showed out-of-date places in `manual` only with auto-arrange off.
const entry = (id, year) => `---\nid: ${id}\ntitle: Card ${id}\ntype: scene\ntags:${year ? `\n  - type: year\n    value: "${year}"` : ' []'}\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\nText.`;
const years = { a: 1000, b: null, c: 1010, d: null, e: 1020 };
for (const auto of [true, false]) {
  const old = path.join(base, `Old ${auto}`);
  await fs.mkdir(path.join(old, 'entries'), { recursive: true });
  for (const [k, y] of Object.entries(years)) await fs.writeFile(path.join(old, 'entries', `card-${k}--${k}.md`), entry(k, y));
  const sample = await json(bare, 'project.json');
  await fs.writeFile(path.join(old, 'project.json'), JSON.stringify({ ...sample, version: 2, view: { ...sample.view, autoLayout: auto } }, null, 2) + '\n');
  const manual = { a: { tDay: 99999, lane: 2 }, c: { tDay: 5, lane: 1 }, d: { tDay: -4000, lane: -3 } };
  await fs.writeFile(path.join(old, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 2, links: ['ab', 'bc', 'cd', 'de'].map((l) => ({ id: l, source: l[0], target: l[1], note: '' })), manual }, null, 2) + '\n');
  const files = async () => Object.fromEntries(await Promise.all(['project.json', 'timeline.json'].map(async (f) => [f, await fs.readFile(path.join(old, f), 'utf8')])));
  const then = await files();
  await launch(old);
  await at('open-project').click();
  await win.waitForSelector('.card');
  await settle(900);
  const seen = await standing();
  assert.deepEqual(Object.keys(seen).sort(), Object.keys(years), 'every card is there');
  assert.equal(await at('auto-toggle').isChecked(), false, 'auto-arrange is off');
  assert.equal(await win.locator('.card [data-testid=sign]').count(), 0, 'no card is off its date, whatever an old place says');
  const xs = Object.keys(years).map((k) => seen[k][0]);
  assert.deepEqual(xs, [...xs].sort((p, q) => p - q), 'in their order');
  if (auto) assert.equal(new Set(Object.values(seen).map(([, y]) => y)).size, 1, 'in one row, as auto-arrange put them, and not in the rows of old places');
  assert.deepEqual(await files(), then, 'opening writes nothing');
  await card('Card e').click();
  await at('entry-title').fill('Card e, the last');
  await save();
  await app.close();
  const tl = await json(old, 'timeline.json');
  assert.deepEqual(Object.keys(tl.manual).sort(), Object.keys(years), 'a place for every card');
  assert.equal(tl.links.length, 4);
  await launch(old);
  await at('open-project').click();
  await win.waitForSelector('.card');
  await settle(500);
  assert.deepEqual(await standing(), seen, 'and each stands where it stood');
  await app.close();
}
step('projects from 1.0.1, with auto-arrange on and off and with out-of-date places: every card is there, unmarked, and stays where it stood');

// 9. The wheel turns during a drag: what is dragged stays at the pointer, and the next move of the mouse takes nothing back
await launch(path.join(base, 'Wheel'));
await at('new-sample').click();
await win.waitForSelector('.card');
await settle(500);
const amiss = []; // everything is tried, so that a failure names all of it
const ELVES = 'The Decline of the Elves';
const boxAt = (t) => card(t).boundingBox();
for (const scale of ['compact', 'true'])
  for (const wheel of ['time', 'view']) {
    const same = (what, a, b, within = 1.5) => Math.abs(a - b) <= within || amiss.push(`${what} (${scale}, ${wheel}): ${Math.round(a)} instead of ${Math.round(b)}`);
    const turn = async () => {
      if (wheel === 'view') await win.keyboard.down('Control');
      for (let i = 0; i < 3; i++) await win.mouse.wheel(0, wheel === 'view' ? -20 : -100);
      if (wheel === 'view') await win.keyboard.up('Control');
      await settle(120);
    };
    const start = async () => {
      await win.keyboard.press('Escape');
      await at(`scale-${scale}`).click();
      await fit();
      await bring(MAN);
    };
    const tl = await at('timeline').boundingBox();
    const empty = [tl.x + 200, tl.y + 60];

    for (const button of ['left', 'middle']) {
      await start();
      await win.mouse.move(...empty);
      await win.mouse.down({ button });
      await win.mouse.move(empty[0] + 20, empty[1], { steps: 3 });
      await turn();
      const was = await boxAt(MAN);
      await win.mouse.move(empty[0] + 32, empty[1]);
      await settle(80);
      const now = await boxAt(MAN);
      same(`${button} button, across`, now.x - was.x, 12);
      same(`${button} button, up and down`, now.y, was.y);
      await win.mouse.up({ button });
    }

    await start();
    const m = await boxAt(MAN);
    await win.keyboard.down('Shift');
    await win.mouse.move(m.x - 15, m.y - 12);
    await win.mouse.down();
    await win.mouse.move(m.x + m.width + 40, m.y + m.height + 15, { steps: 4 });
    await win.keyboard.up('Shift');
    await turn();
    const drawn = await win.locator('.select-box').boundingBox();
    same('the box ends at the pointer', drawn.x + drawn.width, m.x + m.width + 40, 3);
    same('the box ends at the pointer, down', drawn.y + drawn.height, m.y + m.height + 15, 3);
    await win.mouse.up();
    await settle(80);
    if (!(await card(MAN).evaluate((e) => e.classList.contains('selected')))) amiss.push(`the card in the box is chosen (${scale}, ${wheel})`);

    for (const several of [false, true]) {
      const what = several ? 'several cards' : 'a card';
      await start();
      if (several) {
        await card(MAN).click();
        await card(ELVES).click({ modifiers: ['Control'] });
      }
      const c = await boxAt(MAN);
      const to = [c.x + 60 + 90, c.y + 20 - 70];
      await win.mouse.move(c.x + 60, c.y + 20);
      await win.mouse.down();
      await win.mouse.move(...to, { steps: 5 });
      await turn();
      const [now, other] = [await boxAt(MAN), await boxAt(ELVES)];
      const k = now.width / c.width; // a larger view has a larger card, held at the same spot
      same(`${what}: at the pointer`, now.x, to[0] - 60 * k);
      same(`${what}: at the pointer, up and down`, now.y, to[1] - 20 * k);
      await win.mouse.move(to[0] + 9, to[1]);
      await settle(80);
      same(`${what}: after the next move`, (await boxAt(MAN)).x, to[0] + 9 - 60 * k);
      if (several) {
        await win.keyboard.press('Escape');
        await settle(80);
        same('several cards: their distance', other.x - now.x, (await boxAt(ELVES)).x - (await boxAt(MAN)).x);
        await win.mouse.up();
      } else {
        await win.mouse.up();
        await settle();
        same('a card: where it is dropped', (await boxAt(MAN)).x, to[0] + 9 - 60 * k, 2.5);
        await win.keyboard.press('Control+z');
        await settle();
      }
    }

    await start();
    const h = await card(MAN).locator('.handle.out').boundingBox();
    const end = [h.x + 160, h.y + 130];
    await win.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await win.mouse.down();
    await win.mouse.move(...end, { steps: 5 });
    await turn();
    const tip = await win.locator('.edge-line.pending').evaluate((p) => {
      const q = p.getPointAtLength(p.getTotalLength()).matrixTransform(p.getScreenCTM());
      return [q.x, q.y];
    });
    same('a new connection ends at the pointer', tip[0], end[0], 3);
    same('a new connection ends at the pointer, down', tip[1], end[1], 3);
    await win.keyboard.press('Escape');
    await win.mouse.up();
    await settle(80);
    if (await at('drop-prompt').count()) await win.keyboard.press('Escape');
  }
assert.deepEqual(amiss, [], 'the wheel during a drag');
step('the wheel during a drag: the view, the box, one or more cards and a new connection stay at the pointer');
await app.close();

assert.deepEqual(errors, [], 'no renderer errors');
console.log('E2E PLACES PASSED');
