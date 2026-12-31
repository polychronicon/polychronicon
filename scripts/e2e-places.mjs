// End-to-end check: where cards stand. Cards placed by hand and off their date, the sign and the way back, lines to the left, turning
// auto-arrange on and off, projects from 1.0.1, the first date of a project, the strip of the eras, the wheel, and free placement.
// Run with: xvfb-run -a node scripts/e2e-places.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base, choose, inView, toLevel } from './testFolder.mjs';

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
await inView(win, async () => assert.equal(await at('auto-toggle').isChecked(), false));
assert.equal(await win.locator('.card [data-testid=sign]').count(), 0, 'no card is marked');
step('auto-arrange is off in a new project, and no card has a sign');

// 2. A dated card off its date
const MAN = 'The Coming of Man';
await fit();
// "Fit" left the cards as close together as they go: zoom back in, at the first date, for room to drag one
const first0 = await card('The Creation of the World').boundingBox();
await win.mouse.move(first0.x + 1, first0.y - 40);
await win.mouse.wheel(0, -1436);
await settle();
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
await inView(win, () => at('auto-toggle').check());
await settle();
assert.equal(await win.locator('.card [data-testid=sign]').count(), 0, 'auto-arrange takes the card to its date');
await save();
assert.equal((await json(dir, 'project.json')).view.arrange, true);
await inView(win, () => at('auto-toggle').uncheck());
await settle();
assert.deepEqual(await standing(), own, 'and off again, all stand where the writer had them');
const signs = await win.locator('.card [data-testid=sign]').count();
for (const scale of ['true', 'compact']) {
  await choose(win, `scale-${scale}`);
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
  await choose(win, `align-${where}`);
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
  await inView(win, async () => assert.equal(await at('auto-toggle').isChecked(), false, 'auto-arrange is off'));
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
for (const scale of ['compact', 'true', 'free placement'])
  for (const wheel of ['time', 'view']) {
    if (scale === 'free placement') await inView(win, () => at('free-toggle').check());
    const same = (what, a, b, within = 1.5) => Math.abs(a - b) <= within || amiss.push(`${what} (${scale}, ${wheel}): ${Math.round(a)} instead of ${Math.round(b)}`);
    const turn = async () => {
      if (wheel === 'view') await win.keyboard.down('Control');
      for (let i = 0; i < 3; i++) await win.mouse.wheel(0, wheel === 'view' ? -20 : -100);
      if (wheel === 'view') await win.keyboard.up('Control');
      await settle(120);
    };
    const start = async () => {
      await win.keyboard.press('Escape');
      await choose(win, `scale-${scale === 'true' ? 'true' : 'compact'}`);
      await fit();
      if (scale === 'compact') await toLevel(win, 'Decades'); // with room beside the card, or it stands beside others when it is dropped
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

// 10. Free placement
{
  assert.ok(!('free' in (await json(dir, 'timeline.json'))), 'a project that never used it has no free places');
  const freeDir = path.join(base, 'Free');
  await launch(freeDir);
  await at('new-sample').click();
  await win.waitForSelector('.card');
  await settle(500);
  await fit();
  const screen = () => win.$$eval('.card', (els) => Object.fromEntries(els.map((e) => [e.dataset.entryId, ['x', 'y', 'width'].map((k) => Math.round(e.getBoundingClientRect()[k]))])));
  const near = (a, b, what, within = 1) => {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), what);
    for (const k in a) a[k].forEach((v, i) => assert.ok(Math.abs(v - b[k][i]) <= within, `${what}: ${k} ${a[k]} instead of ${b[k]}`));
  };
  const signs = () => win.locator('.card [data-testid=sign]').count();
  await drag(MAN, 130, 0); // off its date, so that it is marked while free placement is off
  const hand = await standing();
  const handOnScreen = await screen();
  assert.equal(await signs(), 1);
  await save();
  const placed = (await json(freeDir, 'timeline.json')).manual;
  await inView(win, async () => assert.equal(await at('line-toggle').count(), 0, 'the button is only there in free placement'));
  await inView(win, () => at('free-toggle').check());
  await settle();
  near(await screen(), handOnScreen, 'every card starts where it stands');
  assert.equal(await signs(), 0, 'nothing is marked');
  await inView(win, async () => assert.equal(await at('auto-toggle').isDisabled(), true));
  await card(MAN).click();
  assert.equal(await at('follow-auto').isDisabled(), true);
  assert.equal(await at('wrong-place').count(), 0);
  await card(MAN).click({ button: 'right' });
  await at('cm-delete').waitFor();
  assert.equal(await at('cm-exclude').count() + (await at('cm-back').count()), 0, 'the menu has nothing that is without effect');
  await win.keyboard.press('Escape');
  step('free placement: every card starts where it stands, nothing is marked, and auto-arrange is grey');

  const elves = await idOf(ELVES);
  const drop = async (t, x, y) => {
    const before = await standing();
    const id = await idOf(t);
    const c = await boxAt(t);
    await drag(t, x - c.x, y - c.y);
    const now = await boxAt(t);
    assert.ok(Math.abs(now.x - x) <= 1.5 && Math.abs(now.y - y) <= 1.5, `${t} is where it was dropped`);
    assert.deepEqual(without(await standing(), id), without(before, id), 'no other card moved');
    assert.equal(await signs(), 0);
  };
  let e = await boxAt(ELVES);
  await drop(MAN, e.x + 20, e.y + 15); // over another card
  const lineY = (await win.locator('.axis-line').first().boundingBox()).y;
  await drop(MAN, e.x + 20, lineY - 30); // on the line
  const world = await boxAt('The Creation of the World');
  await drop(ELVES, world.x + 5, world.y + 190);
  await win.keyboard.press('Control+z');
  await settle();
  assert.deepEqual((await standing())[elves], hand[elves], 'undo');
  await win.keyboard.press('Control+y');
  await settle();
  step('a card can be dropped over another, on the line of years, and anywhere else; undo and redo');

  // The wheel: the line is stretched around the pointer, and the cards stand still. Ctrl: the whole view.
  const years = () => win.$$eval('.axis text', (els) => els.map((t) => ({ text: t.textContent, x: t.getBoundingClientRect().x + t.getBoundingClientRect().width / 2 })));
  const cards0 = await screen();
  const area = await at('timeline').boundingBox();
  const onScreen = (await years()).filter((y) => /\d/.test(y.text) && y.x > area.x + 250 && y.x < area.x + area.width - 250);
  const mark = onScreen[Math.floor(onScreen.length / 2)];
  assert.ok(mark, 'a year is written on the line');
  const others = async () => (await years()).filter((y) => y.text !== mark.text && /\d/.test(y.text)).map((y) => `${y.text} ${Math.round(y.x)}`).join();
  const first0 = await others();
  await win.mouse.move(mark.x, area.y + 30);
  await win.mouse.wheel(0, -60);
  await settle();
  assert.deepEqual(await screen(), cards0, 'the wheel moves no card');
  assert.notEqual(await others(), first0, 'but the line is stretched');
  const markNow = (await years()).filter((y) => y.text === mark.text).sort((p, q) => Math.abs(p.x - mark.x) - Math.abs(q.x - mark.x))[0];
  assert.ok(markNow && Math.abs(markNow.x - mark.x) <= 2, `the year under the pointer stays there: ${mark.x} ${markNow?.x}`);
  await win.keyboard.down('Control');
  await win.mouse.wheel(0, -20);
  await win.keyboard.up('Control');
  await settle();
  const larger = await screen();
  assert.ok(larger[elves][2] > cards0[elves][2] + 5, 'Ctrl and the wheel zoom the whole view');
  await win.keyboard.down('Control');
  await win.mouse.wheel(0, 20);
  await win.keyboard.up('Control');
  await settle();
  near(await screen(), cards0, 'and back', 2);
  // the scale, and where the line is, move no card either
  for (const id of ['scale-true', 'scale-room', 'scale-compact', 'align-top', 'align-bottom']) {
    const then = await screen();
    await choose(win, id);
    await settle();
    assert.deepEqual(await screen(), then, `${id} moves no card`);
  }
  const axisAt = async () => (await win.locator('.axis-line').first().boundingBox()).y - area.y;
  assert.ok((await axisAt()) > area.height - 120, 'the line is at the bottom');
  await choose(win, 'align-middle');
  await win.mouse.move(area.x + 30, area.y + 30);
  await win.mouse.down();
  await win.mouse.move(area.x + 30, area.y + area.height + 900, { steps: 5 });
  await win.mouse.up();
  await settle();
  assert.ok((await axisAt()) > 0 && (await axisAt()) < area.height, 'the line stays in view, however far the cards are moved');
  await fit();
  step('the wheel stretches only the line, around the pointer; Ctrl zooms all; the scale and the place of the line move no card; the line stays in view');

  // Without the line
  assert.equal(await win.locator('.axis').count(), 1);
  await choose(win, 'line-toggle');
  assert.equal(await win.locator('.axis').count() + (await win.locator('.zoom-badge').count()), 0, 'the line is gone, with all that belongs to it');
  await inView(win, async () => assert.equal(await at('scale-true').isDisabled(), true));
  const small = await screen();
  await win.mouse.move(area.x + 300, area.y + 200);
  await win.mouse.wheel(0, -100);
  await settle();
  assert.ok((await screen())[elves][2] > small[elves][2], 'the wheel zooms the view, because there is no line to stretch');
  await fit();
  await win.screenshot({ path: `${shots}/03-free-without-line.png` });

  // New cards, a card dropped from a connection, and copies
  const count = () => win.locator('.card').count();
  const n = await count();
  await card(ELVES).click();
  await win.keyboard.press('n');
  await settle();
  assert.equal(await count(), n + 1);
  await win.keyboard.press('Escape');
  await fit();
  // made at a place: by a double click, and by a connection that is dropped there
  const madeAt = async (what, x, y, across = 0.5) => {
    const made = await win.locator('.card.selected').boundingBox();
    assert.ok(Math.abs(made.x + made.width * across - x) < 3 && Math.abs(made.y + made.height / 2 - y) < 3, `${what}: ${Math.round(made.x + made.width * across - x)}, ${Math.round(made.y + made.height / 2 - y)} from the pointer`);
    await win.getByRole('button', { name: 'Undo' }).click();
    await settle();
  };
  await win.mouse.dblclick(area.x + 333, area.y + 77);
  await settle();
  await madeAt('a double click', area.x + 333, area.y + 77);
  const dot = await card(ELVES).locator('.handle.out').boundingBox();
  await win.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await win.mouse.down();
  await win.mouse.move(area.x + 777, area.y + 66, { steps: 6 });
  await win.mouse.up();
  await at('drop-prompt-title').fill('Dropped');
  await win.keyboard.press('Enter');
  await settle();
  await madeAt('a dropped connection', area.x + 777, area.y + 66, 0); // it ends at the left side of the card
  assert.equal(await count(), n + 1);
  await card(ELVES).click();
  await win.keyboard.press('Control+c');
  await settle();
  await win.mouse.move(area.x + 420, area.y + 90);
  await win.keyboard.press('Control+v');
  await settle();
  assert.equal(await count(), n + 2);
  const pasted = await win.locator('.card.selected').boundingBox();
  assert.ok(Math.abs(pasted.x + pasted.width / 2 - area.x - 420) < 3 && Math.abs(pasted.y + pasted.height / 2 - area.y - 90) < 3, 'a copy lands at the pointer');
  await win.keyboard.press('Control+d');
  await settle();
  assert.equal(await count(), n + 3);
  await choose(win, 'line-toggle');
  await save();
  const kept = await json(freeDir, 'timeline.json');
  const all = await standing();
  assert.deepEqual(Object.fromEntries(Object.entries(kept.free).map(([k, q]) => [k, [q.x, q.y]])), all, 'the file has the free places');
  assert.deepEqual(Object.keys(kept.manual).sort(), Object.keys(all).sort(), 'and each card has a place by hand as well');
  assert.equal((await json(freeDir, 'project.json')).view.free, true);
  await app.close();
  await launch(freeDir);
  await at('open-project').click();
  await win.waitForSelector('.card');
  await settle(900);
  await inView(win, async () => assert.equal(await at('free-toggle').isChecked(), true));
  assert.deepEqual(await standing(), all, 'the same after opening again');
  assert.doesNotMatch(await at('save-state').innerText(), /unsaved/i, 'opening changes nothing');
  await win.screenshot({ path: `${shots}/02-free.png` });
  // the card whose middle is nearest to the middle of the timeline
  const nearest = () => win.evaluate(() => {
    const t = document.querySelector('[data-testid=timeline]').getBoundingClientRect();
    const off = (c) => { const r = c.getBoundingClientRect(); return Math.hypot(r.x + r.width / 2 - t.x - t.width / 2, r.y + r.height / 2 - t.y - t.height / 2); };
    return [...document.querySelectorAll('.card')].sort((a, b) => off(a) - off(b))[0].dataset.entryId;
  });
  const midCard = win.locator(`.card[data-entry-id="${await nearest()}"]`);
  const middle = await midCard.boundingBox();
  await inView(win, () => at('free-toggle').uncheck());
  await settle();
  const stays = await midCard.boundingBox();
  assert.ok(Math.abs(stays.x - middle.x) <= 1, `the card in the middle of the view stays there: ${stays.x} instead of ${middle.x}`);
  // up and down it moves only as far as it takes to bring every row into view
  const { edge, out } = await win.evaluate(() => {
    const t = document.querySelector('[data-testid=timeline]').getBoundingClientRect();
    const all = [...document.querySelectorAll('.card')].map((c) => c.getBoundingClientRect());
    const [above, below] = [Math.min(...all.map((r) => r.top)) - t.top, t.bottom - Math.max(...all.map((r) => r.bottom))];
    return { edge: Math.min(above, below), out: above < 0 || below < 0 };
  });
  assert.ok(!out && (Math.abs(stays.y - middle.y) <= 1 || edge < 18), `every row is in view, and the view moved no further: ${stays.y} instead of ${middle.y}, ${edge} from the edge`);
  // not in pixels: the wheel and the views changed the zoom, and a card between two dates stands at a moment
  const asPlaced = async (what) => {
    await fit(); // the zoom that "hand" was taken at: closer in, a card that had to step down has room in its own row
    await save();
    const { manual } = await json(freeDir, 'timeline.json');
    for (const k in placed) assert.deepEqual(manual[k], placed[k], what);
    const rows = await standing();
    for (const k in hand) assert.equal(rows[k][1], hand[k][1], what);
    assert.equal(await signs(), 1, what);
  };
  await asPlaced('by hand all is as it was');
  await inView(win, () => at('free-toggle').check());
  await settle();
  assert.deepEqual(await standing(), all, 'and in free placement too');
  await win.getByRole('button', { name: 'Re-arrange' }).click();
  await settle();
  assert.notDeepEqual(await standing(), all);
  await inView(win, () => at('free-toggle').uncheck());
  await settle();
  await asPlaced('“Re-arrange” in free placement leaves the places by hand alone');
  step('hiding the line, new cards and copies; both sets of places are kept apart, also after opening again');
  await app.close();
}

// 10. A small step that covers a card placed by hand: neither changes its row, and the card at its own place lies on top
const over = path.join(base, 'Over');
await fs.mkdir(path.join(over, 'entries'), { recursive: true });
for (const [k, y] of Object.entries({ a: 1000, b: null, c: 1000 })) await fs.writeFile(path.join(over, 'entries', `card-${k}--${k}.md`), entry(k, y));
const sampleSettings = await json(bare, 'project.json');
// in Room for the lines: side by side, in Compact, no card lies on another and the line makes no room
await fs.writeFile(path.join(over, 'project.json'), JSON.stringify({ ...sampleSettings, view: { ...sampleSettings.view, scaleMode: 'room' } }, null, 2) + '\n');
const connections = (links, manual, more = {}) =>
  fs.writeFile(path.join(over, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 3, links: links.map((l) => ({ id: l, source: l[0], target: l[1], note: '' })), manual, ...more }, null, 2) + '\n');
const open = async () => {
  await launch(over);
  await at('open-project').click();
  await win.waitForSelector('.card');
  await settle(900);
};
// the app says where the date is: its places are read back after a change
await connections([], {});
await open();
await card('Card b').click();
await at('entry-title').fill('Card b, by hand');
await save();
const day = (await json(over, 'timeline.json')).manual.a.tDay;
await app.close();
await connections(['ac'], { a: { tDay: day, lane: 0 }, c: { tDay: day, lane: 1 }, b: { tDay: day, dx: 214, lane: 1 } });
await open();
const [under, top] = [await card('Card c').boundingBox(), await card('Card b').boundingBox()];
assert.equal((await spot('Card c'))[1], (await spot('Card b'))[1], 'both keep their row');
assert.ok(under.x + under.width > top.x + 8, 'and they overlap');
const shared = [top.x + (under.x + under.width - top.x) / 2, top.y + top.height / 2];
const seenAt = () => win.evaluate(([x, y]) => document.elementFromPoint(x, y).closest('.card')?.dataset.entryId, shared);
const chosen = () => win.$$eval('.card.selected', (els) => els.map((e) => e.dataset.entryId));
assert.equal(await seenAt(), 'b', 'the card at its own place lies on top');
await win.screenshot({ path: `${shots}/03-one-under-another.png` });
await win.mouse.click(...shared);
await settle();
assert.deepEqual(await chosen(), ['b'], 'a click there chooses the card that is seen');
await win.keyboard.press('Escape');
await card('Card c').click({ position: { x: 20, y: 20 } });
await settle();
assert.equal(await seenAt(), 'c', 'a selected card lies over all');
await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
await settle();
assert.equal(await seenAt(), 'b');
await win.mouse.click(...shared, { button: 'right' });
await settle();
assert.deepEqual(await chosen(), ['b'], 'and so does a right click');
await win.keyboard.press('Escape');
await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
await settle();
const handle = await card('Card a').locator('.handle.out').boundingBox();
await win.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
await win.mouse.down();
await win.mouse.move(...shared, { steps: 8 });
await win.mouse.up();
await settle();
await save();
assert.ok((await json(over, 'timeline.json')).links.some((l) => l.source === 'a' && l.target === 'b'), 'a connection that is dropped there goes to it');
await win.keyboard.press('Control+z');
await settle();
const before = await standing();
await win.mouse.move(...shared);
await win.mouse.down();
await win.mouse.move(shared[0], shared[1] + 100, { steps: 8 });
assert.equal(await win.locator('.card.dragging').getAttribute('data-entry-id'), 'b', 'and a drag takes it');
await win.mouse.up();
await settle();
assert.deepEqual(without(await standing(), 'b'), without(before, 'b'));
await app.close();
step('a small step over a card placed by hand changes no row; the card at its place lies on top, and takes the click, the menu, a connection and the drag');

// 11. “Re-arrange” works out the room on the line anew, and the cards stand by the line that there is then
await fs.writeFile(path.join(over, 'entries', 'card-d--d.md'), entry('d', 1010));
await fs.writeFile(path.join(over, 'entries', 'card-e--e.md'), entry('e', null)); // without a date, between the two
await connections(['ae', 'ed'], {}, { room: [['a', 'd', 8]] });
await open();
const wide = await standing();
await win.getByRole('button', { name: 'Re-arrange' }).click();
await settle();
const anew = await standing();
assert.ok(anew.d[0] < wide.d[0] - 100, 'the line has the room that the connections ask for');
await save();
assert.equal('room' in (await json(over, 'timeline.json')), false);
await inView(win, () => at('auto-toggle').check());
await settle();
assert.deepEqual(await standing(), anew, 'as auto-arrange has them');
await app.close();
step('“Re-arrange” works out the room on the line anew');

// 12. The first and the last year stay written while cards without a date stand before and after them, and no “undated” lies on a year
for (const k of ['b', 'c', 'e']) await fs.rm(path.join(over, 'entries', `card-${k}--${k}.md`), { force: true });
for (const [k, y] of Object.entries({ a: 1000, d: 1010, f: null, u: null })) await fs.writeFile(path.join(over, 'entries', `card-${k}--${k}.md`), entry(k, y));
await connections(['ad', 'df'], {});
await open();
const written = () =>
  win.evaluate(() => {
    const box = (e) => e.getBoundingClientRect();
    const labels = [...document.querySelectorAll('.axis .tick-label:not(.undated-label)')];
    const on = (m) => labels.filter((l) => box(l).left < box(m).right && box(l).right > box(m).left).map((l) => l.textContent);
    return { years: labels.map((l) => l.textContent.trim()), covered: [...document.querySelectorAll('.undated-label')].flatMap(on) };
  });
/** zoom the view or the time, with the card of an end in the middle */
const zoom = async (t, clicks, view) => {
  await bring(t);
  const c = await card(t).boundingBox();
  const tl = await at('timeline').boundingBox();
  await win.mouse.move(c.x, tl.y + 30);
  if (view) await win.keyboard.down('Control');
  for (let i = 0; i < Math.abs(clicks); i++) {
    await win.mouse.wheel(0, Math.sign(clicks) * -100);
    await settle(60);
  }
  if (view) await win.keyboard.up('Control');
  await settle();
  await bring(t);
};
for (const axis of ['Middle', 'Axis top', 'Bottom']) {
  await inView(win, () => win.getByRole('menuitemradio', { name: axis, exact: true }).click());
  for (const scale of ['Compact', 'True scale']) {
    await inView(win, () => win.getByRole('menuitemradio', { name: scale, exact: true }).click());
    await fit();
    for (const [t, year] of [['Card a', '1000'], ['Card d', '1010']]) {
      // as it opens, far out and far in as the view goes, and with more time on the screen and less
      for (const [clicks, view] of [[0, true], [-20, true], [8, true], [20, true], [-8, true], [3, false], [-3, false]]) {
        await zoom(t, clicks, view);
        const now = await written();
        const where = `${axis}, ${scale}, ${t}, ${view ? 'view' : 'time'} ${clicks}`;
        assert.ok(now.years.includes(year), `${where}: ${year} is written, not only ${now.years}`);
        assert.deepEqual(now.covered, [], `${where}: “undated” lies on no year`);
      }
    }
  }
}
await app.close();
step('the first and the last year stay written beside cards without a date');

// 13. A long row of cards without a date: opening and “Fit” begin at the story, and “Fit” zooms the time as without them
const row = path.join(base, 'Row');
const rowOf = async (loose, scaleMode, autoLayout = true) => {
  await fs.rm(row, { recursive: true, force: true });
  await fs.mkdir(path.join(row, 'entries'), { recursive: true });
  const cards = { a: 1000, b: 1100, c: 1200, ...Object.fromEntries(Array.from({ length: loose }, (_, i) => [`u${String(i).padStart(3, '0')}`, null])) };
  for (const [k, y] of Object.entries(cards)) await fs.writeFile(path.join(row, 'entries', `card-${k}--${k}.md`), entry(k, y));
  await fs.writeFile(path.join(row, 'project.json'), JSON.stringify({ ...sampleSettings, view: { ...sampleSettings.view, autoLayout, scaleMode, pxPerDay: 1 } }, null, 2) + '\n');
  await launch(row);
  await at('open-project').click();
  await win.waitForSelector('.card');
  await settle(900);
};
/** the first date is in sight, and with cards before it, one of them too */
const storyInSight = async (loose, where) => {
  const tl = await at('timeline').boundingBox();
  const c = await card('Card a').boundingBox();
  assert.ok(c.x >= tl.x && c.x + c.width <= tl.x + tl.width, `${where}: the first date is in sight, at ${Math.round(c.x - tl.x)} of ${Math.round(tl.width)}`);
  if (!loose) return;
  const n = await card(`Card u${String(loose - 1).padStart(3, '0')}`).boundingBox();
  assert.ok(n.x + n.width > tl.x && n.x < c.x, `${where}: the newest card without a date is beside it`);
};
for (const scaleMode of ['compact', 'true']) {
  const zooms = [];
  for (const loose of [0, 3, 10, 200]) {
    await rowOf(loose, scaleMode);
    await storyInSight(loose, `${scaleMode}, ${loose} loose, opened`);
    await win.getByRole('button', { name: 'Fit', exact: true }).click();
    await settle(500);
    await storyInSight(loose, `${scaleMode}, ${loose} loose, after “Fit”`);
    await save();
    zooms.push((await json(row, 'project.json')).view.pxPerDay);
    await app.close();
  }
  assert.deepEqual(zooms, zooms.map(() => zooms[0]), `${scaleMode}: “Fit” zooms the time the same with and without them`);
  if (scaleMode === 'compact') assert.ok(zooms[0] < 1, 'and it did zoom out for the dates');
}
step('a long row of cards without a date does not push the story out of sight');

// 14. “+ Entry” brings the new card into view: sideways, no further than needed, and not at all when it is in sight
const newCard = async (where) => {
  const tl = await at('timeline').boundingBox();
  const c = await card('New entry').boundingBox();
  assert.ok(c.x >= tl.x && c.x + c.width <= tl.x + tl.width, `${where}: the new card is in sight, at ${Math.round(c.x - tl.x)} of ${Math.round(tl.width)}`);
  return { left: c.x - tl.x, right: tl.x + tl.width - c.x - c.width };
};
const view = () => win.locator('.world').evaluate((e) => e.style.transform);
for (const autoLayout of [false, true]) {
  const where = `auto-arrange ${autoLayout ? 'on' : 'off'}`;
  await rowOf(10, 'compact', autoLayout);
  if (!autoLayout) {
    // a change gives every card its place, so the new one goes to the far end of the row
    await card('Card a').click();
    await at('entry-title').fill('Card a, first');
    await settle(500);
  }
  // away from the row: the new card would be out of sight at the left
  const tl = await at('timeline').boundingBox();
  for (let i = 0; i < 2; i++) {
    await win.mouse.move(tl.x + tl.width - 30, tl.y + 30);
    await win.mouse.down();
    await win.mouse.move(tl.x + 30, tl.y + 30, { steps: 5 });
    await win.mouse.up();
    await settle(100);
  }
  const zoomWas = (await view()).match(/scale\(.+\)/)[0];
  await at('add-entry').click();
  await settle(500);
  const room = await newCard(where);
  assert.ok(room.left > 10 && room.left < 120, `${where}: the view moved no further than needed, ${Math.round(room.left)} beside it`);
  assert.equal((await view()).match(/scale\(.+\)/)[0], zoomWas, `${where}: the zoom stays`);
  if (autoLayout) {
    // the next one takes the same place: it is in sight, and the view stays
    const before = await view();
    await at('add-entry').click();
    await settle(500);
    assert.equal(await view(), before, `${where}: a card that is in sight moves nothing`);
  }
  await app.close();
}
step('“+ Entry” shows the new card');

// 15. A line never runs behind a card between its two in one row: a new card dropped between two others, in each view
await launch(path.join(base, 'Round'));
await at('new-sample').click();
await win.waitForSelector('.card');
await settle(500);
await choose(win, 'scale-compact');
await toLevel(win, 'Centuries');
const [PACT, CROWN, MIRA] = ['The Ember Pact', 'The First Crown', 'Mira finds the letter'];
await bring(PACT);
const out = await card(PACT).locator('.handle.out').boundingBox();
await win.mouse.move(out.x + out.width / 2, out.y + out.height / 2);
await win.mouse.down();
await win.mouse.move(out.x + 60, out.y + 300, { steps: 8 });
await win.mouse.up();
await at('drop-prompt-title').fill('Set between');
await win.keyboard.press('Enter');
await settle(500);
await bring(CROWN);
const [set, crown, mira] = [await card('Set between').boundingBox(), await card(CROWN).boundingBox(), await card(MIRA).boundingBox()];
await drag('Set between', (crown.x + mira.x) / 2 - set.x, crown.y - set.y);
await save();
const roundLinks = (await json(path.join(base, 'Round'), 'timeline.json')).links;
const ids = Object.fromEntries(await Promise.all([PACT, CROWN, MIRA, 'Set between'].map(async (t) => [t, await idOf(t)])));
const linkOf = (a, b) => roundLinks.find((l) => l.source === ids[a] && l.target === ids[b]).id;
/** the cards that a line runs behind, on the way as it is drawn, and how far its point is from its line */
const hides = (id) =>
  win.evaluate((id) => {
    const line = document.querySelector(`[data-link-id="${id}"].edge-hit`);
    const [to, long] = [line.getScreenCTM(), line.getTotalLength()];
    const cards = [...document.querySelectorAll('.card')].map((c) => [c.querySelector('.card-title').textContent, c.getBoundingClientRect()]);
    const spots = Array.from({ length: 801 }, (_, i) => line.getPointAtLength((long * i) / 800).matrixTransform(to));
    return cards.filter(([, r]) => spots.some((p) => p.x > r.left + 3 && p.x < r.right - 3 && p.y > r.top + 3 && p.y < r.bottom - 3)).map(([t]) => t);
  }, id);
for (const [mode, level] of [['compact', 'Centuries'], ['room', 'Centuries'], ['true', 'Decades']]) {
  await choose(win, `scale-${mode}`);
  await toLevel(win, level);
  await bring(CROWN);
  const tops = await Promise.all([PACT, CROWN, 'Set between', MIRA].map(async (t) => (await spot(t))[1]));
  assert.equal(new Set(tops).size, 1, `${mode}: the four cards are in one row`);
  await win.screenshot({ path: `${shots}/15-round-${mode}.png` });
  for (const [a, b] of [[PACT, 'Set between'], [CROWN, MIRA], [PACT, CROWN]]) assert.deepEqual(await hides(linkOf(a, b)), [], `${mode}: ${a} to ${b} runs behind no card`);
  if (mode === 'true') continue; // the cards stand too far apart there for the points to be in view
  // both points can be clicked: nothing lies over them
  for (const [a, b] of [[PACT, 'Set between'], [CROWN, MIRA]]) {
    const id = linkOf(a, b);
    assert.ok(await win.evaluate((id) => {
      const r = document.querySelector(`[data-link-dot="${id}"] button`).getBoundingClientRect();
      return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(`[data-link-dot="${id}"]`);
    }, id), `${mode}: the point from ${a} to ${b} is free`);
  }
}
await app.close();
step('a line goes round a card that stands between its two in the same row, in all three views');

assert.deepEqual(errors, [], 'no renderer errors');
console.log('E2E PLACES PASSED');
