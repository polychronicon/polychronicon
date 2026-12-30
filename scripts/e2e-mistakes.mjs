// End-to-end check: mistakes are shown, not refused. The sign on cards and lines, the reason in the details panel, the count, the list in
// all three views, "This is meant" and back, and the files.
// Run with: xvfb-run -a node scripts/e2e-mistakes.mjs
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

await app.close();
assert.deepEqual(errors, [], 'no renderer errors');
console.log('E2E MISTAKES PASSED');
