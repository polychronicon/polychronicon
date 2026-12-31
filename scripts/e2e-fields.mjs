// End-to-end check: no word that is typed in a field gets lost. Each way out of the fields of a date, a year 0, dates that go to another
// calendar, the signs that wait, and in the calendar editor "Done" with a fault and texts that can't be used.
// Run with: xvfb-run -a node scripts/e2e-fields.mjs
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
const settle = (ms = 200) => win.waitForTimeout(ms);
const at = (id) => win.getByTestId(id);
const card = (id) => win.locator(`.card[data-entry-id="${id}"]`);
const pick = async (id) => {
  await card(id).click({ position: { x: 20, y: 12 } });
  await settle(80);
};
const signOn = async (id) => ((await card(id).getByTestId('sign').count()) ? card(id).getByTestId('sign').getAttribute('aria-label') : null);
const count = async () => ((await at('mistakes-count').count()) ? Number(await at('mistakes-count').innerText()) : 0);
const reasons = () => at('entry-inspector').getByTestId('reason').allInnerTexts();
const shot = (name) => win.screenshot({ path: path.join(shots, `${name}.png`) });
const empty = () => win.locator('.timeline').click({ position: { x: 30, y: 30 } });

// ---- a small project, with the calendars of the sample
await launch(path.join(base, 'Sample'));
await at('new-sample').click();
await win.waitForSelector('.card');
await win.keyboard.press('Control+s');
await settle(700);
await app.close();
const sample = JSON.parse(await fs.readFile(path.join(base, 'Sample', 'project.json'), 'utf8'));
const [first, second] = sample.calendars;
Object.assign(first, { yearZero: false, beforeLabel: 'BC' });
const months = first.structure.items.filter((x) => x.kind === 'month').map((x) => x.name);
const dir = path.join(base, 'Story');
const ids = ['one', 'two', 'three', 'four'];
await fs.mkdir(path.join(dir, 'entries'), { recursive: true });
for (const [i, id] of ids.entries())
  await fs.writeFile(path.join(dir, 'entries', `${id}--${id}.md`), `---\nid: ${id}\ntitle: ${id}\ntype: scene\ntags:\n  - type: year\n    value: "${300 + i * 10}"\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\nText.`);
const project = (more) => JSON.stringify({ ...sample, name: 'Story', view: { ...sample.view, calendar: first.id, prevCalendar: undefined, workspace: undefined }, ...more }, null, 2) + '\n';
const days0 = { ...second, id: 'days', name: 'Day count', eras: [], cycles: [], reforms: [], moons: [], structure: { mode: 'count', items: [], rules: [], units: [{ name: 'day', size: 1 }, { name: 'score', size: 20 }] } };
await fs.writeFile(path.join(dir, 'project.json'), project({ calendars: [first, second, days0] }));
await fs.writeFile(path.join(dir, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 3, links: [], manual: {} }, null, 2) + '\n');
const open = async () => {
  await launch(dir);
  await at('open-project').click();
  await win.waitForSelector('.card');
  await settle(400);
  await empty();
  await win.keyboard.press('f');
  await settle();
};
const save = async () => {
  await win.keyboard.press('Control+s');
  await settle(500);
};
const file = async (id) => {
  const name = (await fs.readdir(path.join(dir, 'entries'))).find((x) => x.endsWith(`--${id}.md`));
  return name ? fs.readFile(path.join(dir, 'entries', name), 'utf8') : '';
};
const settings = async () => JSON.parse(await fs.readFile(path.join(dir, 'project.json'), 'utf8'));
const closed = () => new Promise((done) => app.once('close', done));
const closeWindow = async () => {
  const end = closed();
  await app.evaluate(({ BrowserWindow }) => void setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 0));
  await end;
};
await open();

// 1. Each way out of a field, with a text that is nothing the app knows. `then` gets back to the timeline.
const back = async () => at('mode-timeline').click();
const ways = {
  Tab: () => win.keyboard.press('Tab'),
  Enter: () => win.keyboard.press('Enter'),
  'Escape, and another card': async () => (await win.keyboard.press('Escape'), await pick('two')),
  'another card': () => pick('two'),
  'an empty spot': empty,
  'the writing view, with the keyboard': async () => (await win.keyboard.press('Control+2'), await settle(), await back()),
  'the novel view, with the keyboard': async () => (await win.keyboard.press('Control+3'), await settle(), await back()),
  'focus mode, with the keyboard': async () => (await win.keyboard.press('Control+Shift+F'), await settle(), await win.keyboard.press('Escape'), await settle(), await back()),
  'the writing view, with its button': async () => (await at('mode-write').click(), await settle(), await back()),
  'another calendar for the views': async () => (await win.keyboard.press('Control+Shift+C'), await settle(), await win.keyboard.press('Control+Shift+C')),
  'a save': () => win.keyboard.press('Control+s'),
  undo: async () => (await win.locator('.toolbar button', { hasText: 'Undo' }).click(), await settle(), await win.locator('.toolbar button', { hasText: 'Redo' }).click()),
  'the title of the entry': () => at('entry-title').click(),
  'closing the project': async () => {
    await at('project-menu').click();
    await at('close-project').click();
    await at('open-project').waitFor();
    await at('open-project').click();
    await win.waitForSelector('.card');
    await settle(400);
  },
  'closing the window': async () => (await closeWindow(), await open()),
  'deleting the entry, and undo': async () => {
    await card('one').click({ button: 'right', position: { x: 20, y: 12 } });
    await at('cm-delete').click();
    await settle();
    assert.equal(await card('one').count(), 0);
    await win.locator('.toolbar button', { hasText: 'Undo' }).click();
  },
};
let n = 0;
for (const [way, go] of Object.entries(ways))
  for (const field of ['date-year', 'date-day']) {
    const text = `“${way}” ${field} #${++n}: 'x'`;
    await pick('one');
    await at(field).fill(text);
    await go();
    await settle();
    await pick('two');
    await pick('one');
    assert.equal(await at(field).inputValue(), text, `${field}, ${way}: in the field`);
    await save();
    assert.ok((await file('one')).includes(`#${n}: 'x'`), `${field}, ${way}: in the file`);
  }
assert.equal(await at('toasts').getByText('was not kept').count(), 0);
step(`${n} texts in the year and the day are kept, whatever way the writer leaves the field`);

// 2. A save while typing takes the words, and leaves the field as it is
await pick('two');
const year = at('date-year');
await year.fill('MMMCCCX'); // 3310, as a Roman number
await win.keyboard.press('Control+s');
await settle(500);
assert.equal(await year.inputValue(), 'MMMCCCX', 'the writer can go on typing');
assert.match(await file('two'), /value: "309"/);
await win.keyboard.press('End');
await win.keyboard.type('X');
await win.keyboard.press('Tab');
await settle();
assert.equal(await year.inputValue(), '3320');
const untouched = await file('three');
await pick('three');
await at('date-year').click();
await at('date-day').click();
await win.keyboard.press('Enter');
await pick('two');
await save();
assert.equal(await file('three'), untouched, 'fields in which nothing is typed change nothing');
step('a save in the middle of typing keeps the words and the field, and an untouched field changes no file');

// 3. Random texts in every field come back the same after opening again
await pick('four');
await at('date-editor').getByText('+ time of day').click();
let seed = 5;
const rnd = (k) => (seed = (seed * 48271) % 2147483647) % k;
const bits = ['0', '7', 'BC', '-', 'about', '½', '"', "'", ':', '#', '{', '&', 'ü', '\\', '  ', 'IV', '٣'];
const random = () => `${Array.from({ length: 2 + rnd(5) }, () => bits[rnd(bits.length)]).join('')}~`;
const typed = {};
for (const field of ['date-year', 'date-day', 'date-hour', 'date-minute']) {
  typed[field] = random().trim();
  await at(field).fill(typed[field]);
}
await at('date-month').selectOption(months[2]);
typed['date-month'] = months[2];
await closeWindow();
await open();
await pick('four');
for (const [field, text] of Object.entries(typed)) assert.equal(await at(field).inputValue(), text, field);
step('random texts in every field of a date are the same after opening again');

// 4. The signs wait while a date is typed; the panel says at once what is wrong
await pick('two');
const was = await count();
await at('date-day').fill('12');
await at('date-month').focus();
await settle();
assert.match((await reasons()).join(), /A day needs a month/);
assert.deepEqual([await signOn('two'), await count()], [null, was], 'the card and the toolbar wait');
await shot('typing');
await at('date-month').selectOption(months[0]);
await settle();
assert.deepEqual(await reasons(), []);
await at('entry-title').click();
await settle();
assert.deepEqual([await signOn('two'), await count()], [null, was]);
await at('date-day').fill('99');
await at('date-day').press('Enter');
await settle();
assert.match(await signOn('two'), /has \d+ days/, 'Enter ends the typing too');
assert.equal(await count(), was + 1);
step('while a date is typed its reason stands in the panel, and the sign on the card comes when the writer is done');

// 5. A year that the calendar does not have
await pick('three');
await at('date-year').fill('0 BC');
await pick('two');
assert.equal(await card('three').locator('.card-date').innerText(), '0 BC');
assert.match(await signOn('three'), /^Years BC start at 1\.$/);
await pick('three');
await at('date-year').fill('0');
await at('entry-title').click();
await settle();
assert.equal(await card('three').locator('.card-date').innerText(), '0');
assert.match(await signOn('three'), /has no year 0\.$/);
await shot('year-0');
await closeWindow();
assert.match(await file('three'), /value: "0"\n\s+typed: true/);
await open();
await pick('three');
assert.equal(await at('date-year').inputValue(), '0');
step('a year 0 stays as it was typed, also in the file, and is a mistake');

// a count of days has no fields for these words: they stay in the file, also when a count is typed
await pick('four');
await at('date-calendar').selectOption('days');
await at('date-count').fill('some');
await pick('two');
await save();
for (const text of [typed['date-month'], 'value: some']) assert.ok((await file('four')).includes(text), text);
await pick('four');
await at('date-calendar').selectOption(first.id);
await settle();
for (const [field, text] of Object.entries(typed)) assert.equal(await at(field).inputValue(), text, `${field}, after the count`);
await pick('three');
step('a date goes to a count of days and back with all its words');

// 6. To another calendar and back; empty fields for a second date; a month that the calendar does not have
await at('date-year').fill('about 3300');
await at('date-year').press('Tab');
await at('date-calendar').selectOption(second.id);
await settle();
assert.equal(await at('date-year').inputValue(), 'about 3300');
await at('date-calendar').selectOption(first.id);
await at('date-year').fill('3300');
await at('date-month').selectOption(months[1]);
await at('date-day').fill('99');
await at('date-day').press('Tab');
await at('date-calendar').selectOption(second.id);
await settle();
assert.deepEqual([await at('date-year').inputValue(), await at('date-month').inputValue(), await at('date-day').inputValue()], ['3300', months[1], '99'], 'the year as the writer saw it, and a month that is not in this calendar');
await shot('other-calendar');
await at('date-calendar').selectOption(first.id);
await settle();
assert.deepEqual([await at('date-year').inputValue(), await at('date-month').inputValue(), await at('date-day').inputValue()], ['3300', months[1], '99']);
await at('date-add-calendar').click();
await settle();
assert.deepEqual([await at('date-calendar-1').inputValue(), await at('date-year-1').inputValue()], [second.id, ''], 'empty fields for the other calendar');
await at('date-year-1').fill('soon');
await pick('two');
await win.getByRole('button', { name: 'Fit', exact: true }).click(); // without a date the card stands before all others
await settle(400);
await pick('three');
assert.deepEqual([await at('date-year').inputValue(), await at('date-year-1').inputValue()], ['3300', 'soon']);
step('words go to another calendar and back, and a date that can’t be read gets empty fields for a second one');

// Calendars without a match share no days: a date keeps its words there, although all of it can be read
await pick('one');
await at('date-year').fill('305');
await at('date-month').selectOption(months[0]);
await at('date-day').fill('3');
await at('date-day').press('Tab');
await save();
const written = (await file('one')).split('tags:')[1].split('created:')[0];
const fields = async () => [await at('date-year').inputValue(), await at('date-month').inputValue(), await at('date-day').inputValue()];
const unchanged = ['305', months[0], '3'];
await at('date-calendar').selectOption(second.id);
await settle();
assert.deepEqual(await fields(), unchanged, 'the words stay in a calendar that is not matched');
assert.match((await reasons()).join(), /no month called/, 'and what that calendar does not have is a mistake');
await shot('not-matched');
await win.locator('.toolbar button', { hasText: 'Undo' }).click();
await settle();
assert.equal(await at('date-calendar').inputValue(), first.id, 'one step of undo');
assert.deepEqual(await fields(), unchanged);
await at('date-calendar').selectOption(second.id);
await at('date-calendar').selectOption(first.id);
await settle();
await save();
assert.equal((await file('one')).split('tags:')[1].split('created:')[0], written, 'there and back');
await at('date-add-calendar').click();
await settle();
assert.equal(await at('date-year-1').inputValue(), '', 'nothing to convert with: empty fields');
step('a date keeps its words in a calendar that is not matched, and a second date is not made up');

// 7. The calendar editor: a fault does not stop "Done"
const editor = at('calendar-editor');
const openEditor = async () => {
  await empty();
  await at('open-calendars').click();
  await editor.waitFor();
};
const section = (id) => at(`cal-section-${id}`).click();
const days = (i) => at('cf-items').locator('tbody tr').nth(i).locator('input.cf-num');
await openEditor();
await at('cal-item').first().click();
await section('year');
await days(0).fill('ten');
await days(0).press('Tab');
await settle();
assert.equal(await days(0).inputValue(), 'ten');
assert.match(await at('cf-kept').innerText(), /^“ten” is not a number\. \d+ counts\.$/);
await days(1).fill('1.5');
await days(1).press('Enter');
await days(2).fill('-3');
await section('weeks'); // the fields go away, and what is in them stays
await section('year');
assert.deepEqual([await days(0).inputValue(), await days(1).inputValue(), await days(2).inputValue()], ['ten', '1.5', '-3']);
assert.deepEqual((await at('cf-kept').allInnerTexts()).map((x) => x.replace(/ \d+ counts\.$/, '')), ['“ten” is not a number.', '“1.5” is not a whole number.', '“-3” is too low: the lowest is 0.']);
await shot('kept');
step('a number field keeps what is no number, says why and what counts, also when another section was open');

// closing asks, in each way
for (const way of [() => at('cal-cancel').click(), () => at('cal-done').click(), () => win.keyboard.press('Escape')]) {
  await section('rules');
  await way();
  await at('kept-question').waitFor();
  assert.equal(await at('kept-question').locator('li').count(), 3);
  await at('kept-back').click();
  assert.equal(await days(0).inputValue(), 'ten', 'back at the first field');
}
await days(1).fill('30');
await days(2).fill('many words '.repeat(9)); // the reason comes up under it: a button must not move away under the mouse
const before = await at('cf-items').locator('tbody tr').count();
const plus = await editor.getByRole('button', { name: '+ Month', exact: true }).boundingBox();
await win.mouse.move(plus.x + plus.width / 2, plus.y + 4);
await win.mouse.down();
await settle();
await win.mouse.up();
await settle();
assert.equal(await at('cf-items').locator('tbody tr').count(), before + 1, 'a click right after typing');
await days(2).focus();
await win.keyboard.press('Control+A');
await win.keyboard.type('nine');
await win.keyboard.press('Escape'); // from inside the field, where nothing is passed on yet
await settle();
assert.equal(await at('kept-question').count(), 0, 'with other changes, Escape does nothing, as before');
assert.equal(await days(2).inputValue(), 'nine');
await shot('question');
// the row with the text goes, and so does the text
await at('cf-items').locator('tbody tr').nth(0).getByTitle('Remove').click();
await settle();
assert.equal(await at('cf-kept').count(), 1);
await days(1).fill('30');
await days(1).press('Enter');
await settle();
assert.equal(await at('cf-kept').count(), 0);
await at('cal-cancel').click();
await editor.waitFor({ state: 'detached' });
step('closing asks before such texts are gone, and a text goes with its row');

// Escape when nothing else was changed
await openEditor();
await section('time');
await editor.locator('.cf-num').first().fill('many');
await win.keyboard.press('Escape');
await at('kept-question').waitFor();
await shot('escape');
await win.keyboard.press('Escape');
await settle();
assert.deepEqual([await at('kept-question').count(), await editor.count()], [0, 1]);
await at('cal-done').click();
await at('kept-leave').click();
await editor.waitFor({ state: 'detached' });

await openEditor();
await at('cal-item').first().click();
await section('year');
await days(0).fill('0');
await days(0).press('Enter');
await settle();
assert.equal(await at('cal-faults').innerText(), '1 fault.', 'every date still has its place');
while (await at('cf-items').getByTitle('Remove').count()) await at('cf-items').getByTitle('Remove').first().click();
await settle();
assert.match(await at('cal-faults').innerText(), /^\d+ faults?\. 4 entries have no place until (it is|they are) repaired\.$/);
await shot('done-with-fault');
await at('cal-done').click();
await editor.waitFor({ state: 'detached' });
await settle(300);
assert.match(await signOn('one'), /needs at least one month/);
assert.ok((await at('toasts').innerText()).includes('4 entries have no place'));
await save();
assert.deepEqual((await settings()).calendars[0].structure.items, []);
await shot('after-done');
step('“Done” works with a fault, and says before it how many entries have no place');

// 8. The question before a calendar is deleted, and the steps of a new one
await openEditor();
await at('cal-item').filter({ hasText: second.name }).click();
await at('cal-delete').click();
assert.match(await win.locator('.confirm').innerText(), /1 entry has a date in it beside another one/);
await win.locator('.confirm button', { hasText: 'Keep' }).click();
await at('cal-new').click();
await at('tpl-wizard').click();
await at('wz-next').click();
await at('wz-months').fill('a dozen');
await at('wz-next').click();
await win.getByRole('button', { name: 'Back', exact: true }).click();
assert.equal(await at('wz-months').inputValue(), 'a dozen');
await at('cal-item').first().click();
await at('kept-question').waitFor();
await at('kept-back').click();
for (let i = 0; i < 4; i++) await at('wz-next').click();
await at('wz-create').click();
await at('kept-question').waitFor();
await at('kept-leave').click();
await settle();
assert.equal(await at('cal-item').count(), 4);
await at('cal-cancel').click();
await editor.waitFor({ state: 'detached' });
step('deleting names second dates, and the steps of a new calendar keep what is typed and ask too');

// 9. Lists of rows without an id: a text stays with its row
await openEditor();
await section('eras');
const named = editor.locator('.cf-sentence', { hasText: 'Year' }).filter({ has: win.locator('input[placeholder="Year of the …"]') });
for (let i = 0; i < 3; i++) await editor.getByRole('button', { name: '+ Named year' }).click();
const rows = await named.count();
await named.nth(rows - 1).locator('input').first().fill('last');
await named.nth(rows - 3).locator('input').first().fill('gone');
await named.nth(rows - 3).locator('button').click();
await settle();
assert.equal(await named.nth(rows - 2).locator('input').first().inputValue(), 'last');
assert.equal(await at('cf-kept').count(), 1);
await at('cal-cancel').click();
await at('kept-leave').click();
step('a text stays with its row when another row goes');

await app.close();
assert.deepEqual(errors, []);
console.log('E2E FIELDS PASSED');
