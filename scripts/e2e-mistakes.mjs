// End-to-end check: mistakes are shown, not refused. The sign on cards and lines, the reason in the details panel, the count, the list in
// all three views, "This is meant" and back, and the files.
// Run with: xvfb-run -a node scripts/e2e-mistakes.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base, inView } from './testFolder.mjs';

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
const settle = (ms = 250) => win.waitForTimeout(ms);
const at = (id) => win.getByTestId(id);
const card = (id) => win.locator(`.card[data-entry-id="${id}"]`);
const signOn = async (id) => ((await card(id).getByTestId('sign').count()) ? card(id).getByTestId('sign').getAttribute('aria-label') : null);
const count = async () => ((await at('mistakes-count').count()) ? Number(await at('mistakes-count').innerText()) : 0);
const reasons = () => at('entry-inspector').getByTestId('reason').allInnerTexts();
const listed = async (part) => ((await at(`mistakes-${part}`).count()) ? at(`mistakes-${part}`).getByTestId('mistake').count() : 0);
const save = async () => {
  await win.keyboard.press('Control+s');
  await settle(700);
};
const type = async (field, v) => {
  await at(field).fill(v);
  await at(field).press('Tab');
  await at('entry-title').focus(); // the signs wait until the writer has left the date
  await settle();
};
/** beside the point of a connection, which can stand over a card */
const pick = (id) => card(id).click({ position: { x: 20, y: 12 } });
const fit = async () => {
  await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
  await win.keyboard.press('f');
  await settle();
};
const shot = (name) => win.screenshot({ path: path.join(shots, `${name}.png`) });

// ---- a small project, with the calendar of the sample
await launch(path.join(base, 'Sample'));
await at('new-sample').click();
await win.waitForSelector('.card');
await save();
await app.close();
const sample = JSON.parse(await fs.readFile(path.join(base, 'Sample', 'project.json'), 'utf8'));
const calendar = sample.calendars[0];
const [early, late] = calendar.structure.items.map((x) => x.name);
const dir = path.join(base, 'Story');
const entryPath = (id) => path.join(dir, 'entries', `${id}--${id}.md`);
/** `year` as the app shows it: this calendar begins at 3000 before its first year in the files */
const entry = (id, title, year) =>
  `---\nid: ${id}\ntitle: ${title}\ntype: scene\ntags:${year ? `\n  - type: year\n    value: "${year - 3001}"` : ' []'}\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\nText.`;
await fs.mkdir(path.join(dir, 'entries'), { recursive: true });
await fs.mkdir(path.join(dir, 'novels'), { recursive: true });
for (const [id, title, year] of [['siege', 'The siege', 3300], ['wedding', 'The wedding', 3200], ['road', 'The road', null], ['feast', 'The feast', 3250], ['end', 'The end', 3400]]) await fs.writeFile(entryPath(id), entry(id, title, year));
await fs.writeFile(path.join(dir, 'novels', 'book--n1.json'), JSON.stringify({ format: 'polychronicon-novel', version: 1, id: 'n1', name: 'Book', contents: [{ scene: 'siege' }, { scene: 'wedding' }] }, null, 2) + '\n');
await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify({ ...sample, name: 'Story', calendars: [calendar], matches: [], view: { ...sample.view, calendar: calendar.id, prevCalendar: undefined } }, null, 2) + '\n');
await fs.writeFile(path.join(dir, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 3, links: [{ id: 'l1', source: 'siege', target: 'end', note: '' }], manual: {} }, null, 2) + '\n');
const settings = async () => JSON.parse(await fs.readFile(path.join(dir, 'project.json'), 'utf8'));
const open = async () => {
  await launch(dir);
  await at('open-project').click();
  await win.waitForSelector('.card');
  await settle(500);
};

// 1. Without mistakes nothing shows
await open();
assert.deepEqual([await at('sign').count(), await at('mistakes-btn').count()], [0, 0]);
step('a project without mistakes has no sign and no button');

// 2. A date that does not exist (CUJ 1)
await fit();
await card('feast').click();
await at('date-month').selectOption(early);
await type('date-day', '99');
assert.match(await signOn('feast'), new RegExp(`has \\d+ days\\. The card stands at ${early} 3250\\.$`));
assert.equal(await card('feast').locator('.card-date').innerText(), `99 ${early} 3250`);
assert.equal(await count(), 1);
assert.equal((await reasons()).length, 1);
assert.equal(await at('date-error').count(), 0);
await shot('date');
await save();
assert.match(await fs.readFile(entryPath('feast').replace('feast--', 'the-feast--'), 'utf8').catch(() => fs.readFile(entryPath('feast'), 'utf8')), /value: "99"/);
await app.close();
await open();
await fit();
await card('feast').click();
assert.deepEqual([await at('date-day').inputValue(), await at('date-month').inputValue(), await count()], ['99', early, 1], 'the words are there after opening again');
await type('date-year', 'about 3250');
assert.match(await signOn('feast'), /"about 3250" is not a year\.$/);
assert.equal(await card('feast').locator('.card-date').innerText(), `99 ${early} about 3250`);
await type('date-year', '3250');
await type('date-day', '9');
assert.deepEqual([await signOn('feast'), await count(), await at('mistakes-btn').count()], [null, 0, 0], 'a repaired mistake is gone');
step('a date that does not exist keeps its words, the card stands at the part that can be read, and the sign goes when it is repaired');

// 3. A connection against the dates (CUJ 2)
const line = async (from, to) => {
  await card(from).hover({ position: { x: 20, y: 12 } });
  const h = await card(from).locator('.handle.out').boundingBox();
  await win.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await win.mouse.down();
  const b = await card(to).boundingBox();
  await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await settle(100);
};
await win.keyboard.press('Escape');
const before = await win.$$eval('.card', (els) => els.map((e) => [e.dataset.entryId, e.style.left]));
await line('siege', 'wedding');
assert.match(await win.locator('.connect-reason.late').innerText(), /^“The siege” \(3300\) comes before “The wedding” \(3200\), but its date is later\.$/);
await win.mouse.up();
await settle();
assert.equal(await win.locator('.link-dot.wrong').count(), 1);
assert.equal(await count(), 1);
const after = Object.fromEntries(await win.$$eval('.card', (els) => els.map((e) => [e.dataset.entryId, e.style.left])));
for (const [id, x] of before) if (id !== 'road') assert.ok(Math.abs(parseFloat(after[id]) - parseFloat(x)) < 1, `${id} stays at its date`);
await line('wedding', 'siege');
assert.match(await win.locator('.connect-reason:not(.late)').innerText(), /would close a circle/);
await win.mouse.up();
await settle();
assert.equal(await win.locator('.link-dot-wrap').count(), 2, 'a circle is still refused');
await pick('wedding');
assert.equal((await reasons()).length, 1, 'the reason stands with the connections of both');
await pick('siege');
assert.equal((await reasons()).length, 1);
await shot('connection');
step('a connection from a later card to an earlier one is made, with the reason while it is drawn and a sign afterwards; a circle is not');

// 4. Meant, and back (CUJ 3)
await at('is-meant').click();
await settle();
assert.deepEqual([await win.locator('.link-dot.wrong').count(), await count(), await at('mistakes-btn').count()], [0, 0, 1], 'grey, without a number');
assert.equal((await reasons()).length, 1, 'the panel still says it');
await win.keyboard.press('Control+z');
await settle();
assert.equal(await count(), 1, 'undo');
await win.keyboard.press('Control+y');
await settle();
await save();
assert.deepEqual((await settings()).meant.map((m) => [m.kind, m.on]), [['order', ['siege', 'wedding']]]);
await app.close();
await open();
assert.equal(await count(), 0);
await at('mistakes-btn').click();
assert.deepEqual([await listed('open'), await listed('meant')], [0, 1]);
await shot('meant');
await at('mistakes-list').getByTestId('show-again').click();
await settle();
assert.deepEqual([await listed('open'), await listed('meant'), await count()], [1, 0, 1]);
await save();
assert.equal((await settings()).meant, undefined);
step('“This is meant” takes the sign and the number away, is saved, can be undone, and the list brings it back');

// 5. The list: far away, in all three views, hidden cards and their dashed lines
await fit();
await card('feast').click();
await at('date-month').selectOption(late);
await type('date-day', '77');
await card('road').click();
await type('date-year', '3350');
await fit(); // with its date the road left the row before the first date, and its edge lies outside the view
await line('road', 'feast'); // 3350 → 3250
await win.mouse.up();
await settle();
assert.equal(await count(), 3);
assert.equal(await listed('open'), 3);
await win.mouse.move(700, 500);
for (let i = 0; i < 20; i++) await win.mouse.wheel(0, -120); // so that the others are out of sight
await settle();
await at('mistake').filter({ hasText: 'The feast' }).filter({ hasText: 'days' }).getByTestId('mistake-go').click();
await settle(400);
const b = await card('feast').boundingBox();
const tl = await at('timeline').boundingBox();
assert.ok(b.x > tl.x && b.x + b.width < tl.x + tl.width, 'the card comes into view');
assert.equal(await at('entry-title').inputValue(), 'The feast');
await at('mistake').filter({ hasText: 'The siege' }).getByTestId('mistake-go').click();
await settle(400);
assert.equal(await win.locator('.edge.selected').count(), 1, 'a connection is selected');
await shot('list');
await fit();
await pick('siege');
await win.keyboard.press('n');
await settle(300);
await win.keyboard.press('Escape');
assert.equal(await listed('open'), 3, 'a new entry after the siege is no mistake');
await win.getByRole('button', { name: 'Entries' }).click();
await settle();
assert.match(await at('tl-row').filter({ hasText: 'The feast' }).getByTestId('sign').getAttribute('aria-label'), /has \d+ days/, 'the list of entries has the sign too');
await at('tl-list-close').click();
await at('mode-write').click();
await settle(400);
assert.equal(await at('mistakes-list').count(), 1, 'the list stays open');
await at('mistake').filter({ hasText: 'The feast' }).filter({ hasText: 'days' }).getByTestId('mistake-go').click();
await settle(400);
assert.match(await win.locator('.pane-tabs').first().innerText(), /The feast/);
assert.equal(await win.locator('[data-entry-item="feast"]').getByTestId('sign').count(), 1);
await shot('writing');
await at('mode-novel').click();
await settle(700);
assert.deepEqual([await at('mistakes-list').count(), await count()], [1, 3]);
await shot('novel');
await at('mistakes-close').click();
assert.equal(await at('mistakes-list').count(), 0);
await at('mode-timeline').click();
await settle(400);
step('the list goes to the card or the connection, opens the entry in the writing view, and is there in all three views');

// 6. A hidden card between two that clash: the dashed line has the sign
await win.keyboard.press('Escape');
await save();
await app.close();
{
  const f = path.join(dir, 'timeline.json');
  const t = JSON.parse(await fs.readFile(f, 'utf8'));
  await fs.writeFile(path.join(dir, 'entries', 'between--mid.md'), entry('mid', 'Between', null).replace('type: scene', 'type: scene\ntimeline: hidden'));
  t.links = [{ id: 'k1', source: 'siege', target: 'mid', note: '' }, { id: 'k2', source: 'mid', target: 'wedding', note: '' }];
  await fs.writeFile(f, JSON.stringify(t, null, 2) + '\n');
}
await open();
await fit();
assert.equal(await card('mid').count(), 0, 'it is hidden');
assert.match(await at('bridge-sign').getByTestId('sign').getAttribute('aria-label'), /^“The siege” \(3300\) comes before “The wedding”/);
// the dashed line has no connection of its own: its sign can't be dragged, and dragging it moves nothing
{
  const from = await at('bridge-sign').boundingBox();
  const to = await card('feast').boundingBox();
  const view = await win.locator('.world').getAttribute('style');
  await win.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await win.mouse.down();
  await win.mouse.move(to.x + 24, to.y + 14, { steps: 8 });
  assert.equal(await at('between-label').count(), 0);
  await win.mouse.up();
  await settle();
  assert.deepEqual([await win.locator('.world').getAttribute('style'), await at('toasts').innerText()], [view, '']);
}
await at('bridge-sign').click();
await settle();
assert.equal(await win.locator('.inspector').getByTestId('reason').count(), 1, 'a click on it gives the reason');
step('a dashed line over a hidden card has the sign too');

// 7. A place: the sign, the reason, meant, and at another place it counts again
await pick('wedding');
const pull = async (dx) => {
  const c = await card('wedding').boundingBox();
  await win.mouse.move(c.x + 60, c.y + 20);
  await win.mouse.down();
  await win.mouse.move(c.x + 60 + dx, c.y + 20, { steps: 6 });
  await win.mouse.up();
  await settle();
};
await pull(90);
assert.match(await signOn('wedding'), /^This card does not stand at its date, 3200\.$/);
await at('wrong-place').getByTestId('is-meant').click();
await settle();
assert.equal(await signOn('wedding'), null);
await pull(60);
assert.match(await signOn('wedding'), /does not stand at its date/, 'moved again, it is another mistake');
await at('put-back').click();
await settle();
assert.equal(await signOn('wedding'), null);
step('a card off its date can be meant, until it is moved again');

// 8. A tag that is there already says so
await at('tag-value').fill('North gate');
await win.getByRole('button', { name: 'Add', exact: true }).click();
await at('tag-value').fill('North gate');
await win.getByRole('button', { name: 'Add', exact: true }).click();
assert.equal(await at('tag-twice').count(), 1);
await at('tag-value').fill('North');
assert.equal(await at('tag-twice').count(), 0);
step('a tag that an entry has already is not added in silence');

// 9. A calendar that does not add up: its cards lose their place and keep their words, and the way from the list is the calendar window
await save();
await app.close();
const all = await settings();
all.calendars[0].structure.items = []; // no months
await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify(all, null, 2) + '\n');
await open();
assert.ok((await count()) >= 1);
assert.match(await signOn('end'), new RegExp(`^${calendar.name}: `));
assert.equal(await card('end').locator('.card-date').innerText(), '3400', 'the year as it was typed, not as it is in the file');
await pick('end');
assert.equal(await at('date-year').inputValue(), '3400');
await type('date-year', '3500');
assert.equal(await card('end').locator('.card-date').innerText(), '3500');
await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
assert.match((await win.locator('.inspector [data-kind="calendar"]').allInnerTexts()).join(' '), /needs at least one month/, 'the panel of the project says it at the name of the calendar');
await at('mistakes-btn').click();
await shot('calendar');
await win.locator('[data-testid="mistake"][data-kind="calendar"]').getByTestId('mistake-go').first().click();
await at('calendar-editor').waitFor();
await at('cal-cancel').click();
step('a calendar with a fault has a sign, and so have the cards that have no place because of it');

// 10. The point of a connection, dragged onto a card, puts that card in its middle
await app.close();
const mid = path.join(base, 'Middle');
await fs.cp(dir, mid, { recursive: true });
await fs.rm(path.join(mid, 'entries'), { recursive: true });
await fs.rm(path.join(mid, 'novels'), { recursive: true });
await fs.mkdir(path.join(mid, 'entries'));
for (const [id, title, year] of [['one', 'One', 3200], ['two', 'Two', 3208], ['three', 'Three', 3216], ['late', 'Late', 3224], ['before', 'Before', null]]) await fs.writeFile(path.join(mid, 'entries', `${id}--${id}.md`), entry(id, title, year));
all.calendars = [calendar]; // the one without the fault
await fs.writeFile(path.join(mid, 'project.json'), JSON.stringify({ ...all, meant: undefined }, null, 2) + '\n');
const first = [{ id: 'm1', source: 'one', target: 'three', note: 'because of the letter' }, { id: 'm2', source: 'before', target: 'one', note: '' }];
await fs.writeFile(path.join(mid, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 3, links: first, manual: {} }, null, 2) + '\n');
const linksNow = async () => {
  await save();
  return JSON.parse(await fs.readFile(path.join(mid, 'timeline.json'), 'utf8')).links;
};
const pairs = async () => (await linksNow()).map((l) => `${l.source}>${l.target}`).sort();
const places = () => win.$$eval('.card', (els) => els.map((e) => `${e.dataset.entryId} ${e.style.left} ${e.style.top}`).sort());
await launch(mid);
await at('open-project').click();
await win.waitForSelector('.card');
await settle(500);
await fit();
const dot = win.locator('[data-link-dot="m1"] button');
const label = at('between-label');
/** takes the point of the connection from One to Three and holds it over a card, or over an empty spot */
const drag = async (to) => {
  const d = await dot.boundingBox();
  await win.mouse.move(d.x + d.width / 2, d.y + d.height / 2);
  await win.mouse.down();
  const b = to && (await card(to).boundingBox());
  const tl = await at('timeline').boundingBox();
  await win.mouse.move(b ? b.x + 24 : tl.x + 40, b ? b.y + 14 : tl.y + 40, { steps: 8 });
  await settle(100);
};
const drop = async () => {
  await win.mouse.up();
  await settle();
};
// a card that is moved by hand, down only: from then on every card has its place in the file
const l = await card('late').boundingBox();
await win.mouse.move(l.x + 60, l.y + 20);
await win.mouse.down();
await win.mouse.move(l.x + 60, l.y + 140, { steps: 6 });
await win.mouse.up();
await settle();
assert.ok((await card('late').boundingBox()).y - l.y > 80, 'the card was moved: every card can be seen');
const stood = await places();

await drag(null);
assert.equal(await label.innerText(), 'Drop on a card to put it between “One” and “Three”.');
await drop();
assert.equal(await at('drop-prompt').count(), 0);
await drag('two');
assert.equal(await label.innerText(), '“One” → “Two” → “Three”');
assert.deepEqual([await at('between-line').count(), await win.locator('.card.drop-ok').count(), await win.locator('.card.drop-src').count()], [2, 1, 2]);
await shot('middle');
await win.keyboard.press('Escape');
assert.equal(await label.count(), 0);
await drop();
await drag('two');
await win.mouse.down({ button: 'right' });
await win.mouse.up({ button: 'right' });
await drop();
assert.equal(await at('context-menu').count(), 0);
for (const end of ['one', 'three']) {
  await drag(end);
  assert.match(await label.innerText(), /^Drop on a card/);
  await drop();
}
await drag('before');
assert.match(await label.innerText(), /would close a circle/);
assert.equal(await win.locator('.card.drop-bad').count(), 1);
await drop();
assert.match(await at('toasts').innerText(), /would close a circle/);
assert.deepEqual(await linksNow(), first, 'nothing changed');
step('the point of a connection shows over which card it is; Escape, the right button, an empty spot, an end of the line and a circle change nothing');

await drag('two');
await drop();
assert.deepEqual(await linksNow(), [{ ...first[0], target: 'two' }, first[1], { id: (await linksNow())[2].id, source: 'two', target: 'three', note: '' }]);
assert.equal(await count(), 0);
// Side by side, a card can stand a little further right than the one it follows in another row. All keep their rows and their order.
const byPlace = (list) => list.map((x) => x.split(' ')).sort((a, b) => parseFloat(a[1]) - parseFloat(b[1]));
const [nowAt, stoodAt] = [byPlace(await places()), byPlace(stood)];
assert.deepEqual(nowAt.map(([id, , top]) => [id, top]), stoodAt.map(([id, , top]) => [id, top]), 'no card changes its row or its order');
for (const [i, x] of nowAt.entries()) assert.ok(Math.abs(parseFloat(x[1]) - parseFloat(stoodAt[i][1])) <= 36, `no card moves far: ${nowAt} and ${stoodAt}`);
await win.keyboard.press('Control+z');
await settle();
assert.deepEqual(await linksNow(), first, 'one undo puts it all back');
await drag('late');
assert.match(await win.locator('.connect-reason.late').innerText(), /^“One” → “Late” → “Three”\s+“Late” \(3224\) comes before “Three” \(3216\), but its date is later\.$/);
await shot('middle-late');
await drop();
assert.deepEqual(await pairs(), ['before>one', 'late>three', 'one>late']);
assert.deepEqual([await win.locator('.link-dot.wrong').count(), await count()], [1, 1]);
await win.keyboard.press('Control+z');
await settle();
assert.deepEqual([await linksNow(), await count()], [first, 0]);
step('dropped on a card it connects both halves, also against the dates, with the sign; one undo puts it back');

// the point does what it did: a click writes the note, the right button has its menu, and the triangle can be dragged too
await dot.click();
await at('timeline').locator('.link-card.editing textarea').waitFor();
await win.keyboard.press('Escape');
await dot.click({ button: 'right' });
await at('context-menu').getByText('Insert entry here').waitFor();
await win.keyboard.press('Escape');
await drag('late');
await drop();
const wrongDot = win.locator('.link-dot-wrap:has(.link-dot.wrong)');
const wrongId = await wrongDot.getAttribute('data-link-dot');
const w = await wrongDot.locator('button').boundingBox();
const t = await card('two').boundingBox();
await win.mouse.move(w.x + w.width / 2, w.y + w.height / 2);
await win.mouse.down();
await win.mouse.move(t.x + 24, t.y + 14, { steps: 8 });
await drop();
assert.ok((await linksNow()).some((l) => l.id === wrongId && l.target === 'two'));
step('a click and the menu of the point work as before, and a triangle can be dragged like a dot');

// the wheel turns while the point is held, and it works in free placement and with auto-arrange
const reset = async () => {
  await win.keyboard.press('Control+z');
  await settle();
  await win.keyboard.press('Control+z');
  await settle();
  assert.deepEqual(await linksNow(), first);
};
await reset();
{
  const d = await dot.boundingBox();
  const b = await card('two').boundingBox();
  await win.mouse.move(d.x + d.width / 2, d.y + d.height / 2);
  await win.mouse.down();
  await win.mouse.move(b.x + 24 - 300, b.y + 14, { steps: 8 });
  assert.match(await label.innerText(), /^Drop on a card/);
  await win.mouse.wheel(300, 0); // sideways
  await settle();
  assert.equal(await label.innerText(), '“One” → “Two” → “Three”', 'the card that came under the pointer');
  await win.keyboard.press('Escape');
  await win.mouse.up();
  await fit();
}
for (const name of ['Free placement', 'Auto-arrange']) {
  await inView(win, () => win.getByRole('menuitemcheckbox', { name, exact: true }).check());
  await settle(500);
  await fit();
  const was = await places();
  await drag('two');
  await drop();
  assert.deepEqual(await pairs(), ['before>one', 'one>two', 'two>three'], name);
  if (name === 'Free placement') assert.deepEqual(await places(), was, 'no card moves in free placement');
  await win.keyboard.press('Control+z');
  await settle();
  assert.deepEqual(await linksNow(), first, name);
  await inView(win, () => win.getByRole('menuitemcheckbox', { name, exact: true }).uncheck());
  await settle(500);
}
step('the wheel can turn while the point is held, and it works in free placement and with auto-arrange');

await save();
await app.close();

// Two years in one date, and words that a count of days has no place for
const days = { ...calendar, id: 'days', name: 'Day count', eras: [], erasAtFirst: undefined, cycles: [], reforms: [], moons: [], festivals: [], seasons: [], structure: { mode: 'count', items: [], rules: [], units: [{ name: 'day', size: 1 }, { name: 'score', size: 20 }] } };
const dated = (id, tags) => fs.writeFile(entryPath(id), `---\nid: ${id}\ntitle: ${id}\ntype: scene\ntags:\n${tags.map(([type, value, cal]) => `  - type: ${type}\n    value: "${value}"${cal ? `\n    calendar: ${cal}` : ''}`).join('\n')}\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\nText.`);
await dated('twice', [['year', '260'], ['year', '265']]);
await dated('counted', [['count', '500', 'days'], ['year', '270', 'days'], ['month', early, 'days']]);
const now = await settings();
await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify({ ...now, meant: [], calendars: [calendar, days], matches: [{ id: 'm1', kind: 'dates', a: calendar.id, b: 'days', aDate: { year: 260, item: 0, day: 1 }, bCount: 400 }] }, null, 2) + '\n');
const textOf = async (id) => {
  const name = (await fs.readdir(path.join(dir, 'entries'))).find((x) => x.endsWith(`--${id}.md`));
  return fs.readFile(path.join(dir, 'entries', name), 'utf8');
};
const yearsOf = async (id) => [...(await textOf(id)).matchAll(/type: year\n    value: "([^"]*)"/g)].map((m) => m[1]);
const second = () => at('date-second');
await open();
await fit();
const stoodTwice = await card('twice').evaluate((e) => e.style.left);
assert.match(await signOn('twice'), /^This date has two years: “3261” and “3266”\. The first one counts\.$/);
await card('twice').click();
assert.equal(await at('date-year').inputValue(), '3261', 'the field has the year that is read');
assert.match(await second().innerText(), /year “3266”/);
await at('entry-inspector').getByTestId('is-meant').click();
await settle();
assert.equal(await signOn('twice'), null);
await save();
await app.close();
await open();
await fit();
assert.equal(await signOn('twice'), null, 'meant after opening again');
assert.equal(await card('twice').evaluate((e) => e.style.left), stoodTwice);
await card('twice').click();
await type('date-day', '2');
await at('date-month').selectOption(early);
await settle();
await save();
assert.deepEqual(await yearsOf('twice'), ['260', '265'], 'another field leaves the second year');
await at('date-calendar').selectOption('days');
await settle();
assert.match(await at('date-no-place').innerText(), /year “3266”/, 'the second year goes with the date');
await at('date-calendar').selectOption(calendar.id);
await settle();
await second().getByRole('button', { name: 'Take away year 3266' }).click();
await settle();
assert.deepEqual([await second().count(), await signOn('twice')], [0, null]);
await save();
assert.deepEqual(await yearsOf('twice'), ['260']);
await win.keyboard.press('Control+z');
await settle();
assert.equal(await second().count(), 1, 'undo brings it back');
await at('date-add-calendar').click();
await settle();
assert.equal(await at('date-calendar-1').inputValue(), 'days');
await at('entry-inspector').getByTitle('Remove this date').nth(1).click();
await settle();
await save();
assert.deepEqual([await at('date-calendar-1').count(), await yearsOf('twice')], [0, ['260', '3266']], 'a second calendar that goes again leaves both years');
step('a date with two years is read by the first, has a sign that names both, and keeps both until the writer takes one away');

await card('counted').click();
const noPlace = () => at('date-no-place');
assert.equal(await at('date-count').inputValue(), '500');
assert.match(await noPlace().innerText(), new RegExp(`This calendar has no place for:\\s+year “270”\\s*×\\s*month “${early}”`));
await type('date-count', '501');
await save();
assert.deepEqual(await yearsOf('counted'), ['270'], 'the words stay when the count is typed');
await shot('no-place');
await at('date-calendar').selectOption(calendar.id);
await settle();
assert.match(await second().innerText(), /year “270”/, 'converted, the old year stands beside the new one');
assert.match(await signOn('counted'), /This date has two years: “[^”]+” and “270”\./);
await shot('two-years');
// the focus is on the choice of the calendar, which keeps the keys for itself
await win.locator('.toolbar button', { hasText: 'Undo' }).click();
await settle();
await noPlace().getByRole('button', { name: 'Take away year 270' }).click();
await settle();
assert.doesNotMatch(await noPlace().innerText(), /year/);
await save();
assert.deepEqual(await yearsOf('counted'), []);
step('a count of days shows the words that it has no place for, keeps them, and lets the writer take them away');

await save();
await app.close();

// the point of a line that passes behind a card moves beside it, and so does the sign of a dashed line
const behind = path.join(base, 'Behind');
await fs.mkdir(path.join(behind, 'entries'), { recursive: true });
for (const [id, title, year, extra] of [['from', 'From', 3600, ''], ['hid', 'Hidden', 3300, 'timeline: hidden\n'], ['to', 'To', 3900, ''], ['over', 'Over', 3200, ''], ['a', 'A', 3300, ''], ['b', 'B', 3400, ''], ['c', 'C', 3700, ''], ['d', 'D', 3800, ''], ['loose', 'Loose', null, '']])
  await fs.writeFile(path.join(behind, 'entries', `${id}--${id}.md`), entry(id, title, year).replace('type: scene\n', `type: scene\n${extra}`));
await fs.writeFile(path.join(behind, 'project.json'), JSON.stringify({ ...sample, name: 'Behind', calendars: [calendar], matches: [], view: { ...sample.view, scaleMode: 'room', calendar: calendar.id, prevCalendar: undefined } }, null, 2) + '\n');
const link = (id, source, target) => ({ id, source, target, note: '' });
await fs.writeFile(path.join(behind, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 3, links: [link('k1', 'over', 'from'), link('k2', 'from', 'hid'), link('k3', 'hid', 'to')], manual: {} }, null, 2) + '\n');
// the cards a to d only hold the others apart, so that the lines are longer than a card
await launch(behind);
await at('open-project').click();
await win.waitForSelector('.card');
await settle(500);
const middle = async (l) => {
  const b = await l.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** how far a place on the screen is from a card, in the pixels of the timeline */
const from = async (p, id) => {
  const b = await card(id).boundingBox();
  return Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.width), Math.max(b.y - p.y, 0, p.y - b.y - b.height)) / (b.width / 200);
};
for (const rows of [1, 2]) {
  if (rows === 2) {
    // the card at which both lines end goes two rows down
    const c = await card('from').boundingBox();
    await win.mouse.move(c.x + 20, c.y + 12);
    await win.mouse.down();
    await win.mouse.move(c.x + 20, c.y + 12 + (c.height / 72) * 200, { steps: 8 });
    await win.mouse.up();
    await settle();
    assert.ok((await card('from').boundingBox()).y > c.y + c.height, 'it is in another row');
  }
  for (const [name, point, line] of [
    ['the point', win.locator('[data-link-dot="k1"] button'), win.locator('[data-link-id="k1"].edge-hit')],
    ['the sign of a dashed line', at('bridge-sign'), at('bridge')],
  ]) {
    await fit();
    const [p, d] = [await middle(point), await line.getAttribute('d')];
    const c = await card('loose').boundingBox();
    await win.mouse.move(c.x + 20, c.y + 12);
    await win.mouse.down();
    await win.mouse.move(p.x - c.width / 2 + 20, p.y - c.height / 2 + 12, { steps: 12 });
    await settle(150);
    await shot(`behind-${name.split(' ')[1]}-${rows}`);
    // in one row the line goes round the card; between two rows it stays, and only the point moves
    if (rows === 1) assert.notEqual(await line.getAttribute('d'), d, `${name}: the line goes round the card`);
    else assert.equal(await line.getAttribute('d'), d, `${name}: the line stays`);
    assert.ok((await from(await middle(point), 'loose')) >= 6, `${name} is not on the card`);
    await win.mouse.up();
    await settle();
    await win.keyboard.press('Control+z');
    await settle();
    assert.deepEqual(await middle(point), p, `${name} goes back`);
    assert.equal(await line.getAttribute('d'), d, `${name}: so does the line`);
  }
}
step('the point of a connection, and the sign of a dashed line, move beside a card that covers them; in one row the line goes round the card');

await app.close();
assert.deepEqual(errors, [], 'no renderer errors');
console.log('E2E MISTAKES PASSED');
