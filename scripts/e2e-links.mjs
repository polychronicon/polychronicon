// End-to-end check: linked phrases, entry cards, tags that point at entries, tag types,
// per-type timeline defaults and the axis stopping where undated cards begin.
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const projectDir = path.join(base, 'Links');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(path.join(base, 'shots'), { recursive: true });
// a one-pixel picture for the background image of an entry
const image = path.join(base, 'dawn.png');
await fs.writeFile(image, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqkL4KAcT9GO0U4BxoAAAAAElFTkSuQmCC', 'base64'));
const app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...process.env, POLYCHRONICON_TEST_DIR: projectDir, POLYCHRONICON_USER_DATA: path.join(base, 'ud'), POLYCHRONICON_TEST_IMAGE: image } });
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const step = (s) => console.log('•', s);
const settle = (ms = 500) => win.waitForTimeout(ms);
const shot = (n) => win.screenshot({ path: `${base}/shots/${n}.png` });
const card = (t) => win.locator('.card', { hasText: t });
const entryFile = async (slug) => {
  const f = (await fs.readdir(path.join(projectDir, 'entries'))).find((x) => x.startsWith(slug));
  assert.ok(f, `no file for ${slug}`);
  return fs.readFile(path.join(projectDir, 'entries', f), 'utf8');
};
async function until(what, check) {
  for (let i = 0; i < 50; i++) {
    if (await check()) return;
    await settle(100);
  }
  assert.fail(what);
}
const save = async () => {
  await win.keyboard.press('Control+s');
  await settle(900);
};

await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
const cardsAtStart = await win.locator('.card').count();

// 1. Project defaults: every type starts on the timeline, and a tickbox changes that
await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
await win.getByTestId('type-defaults').waitFor();
const ticked = () => win.getByTestId('type-defaults').getByRole('checkbox').evaluateAll((all) => all.map((x) => `${x.dataset.testid.replace('type-default-', '')} ${x.checked}`));
assert.deepEqual(await ticked(), ['scene true', 'lore true', 'map true']);
await win.getByTestId('type-default-lore').uncheck();
assert.deepEqual(await ticked(), ['scene true', 'lore false', 'map true']);
step('new projects start every entry on the timeline; the project panel has a tickbox per type');

// 2. Select a phrase → right-click → link to the suggested entry
await card('Mira finds the letter').click();
await win.getByTestId('open-writing').click();
const editor = win.getByTestId('editor').first();
await editor.waitFor();
await editor.click();
await win.keyboard.press('Control+End');
await win.keyboard.press('Enter');
await win.keyboard.type('She swore on The First Crown');
for (let i = 0; i < 'The First Crown'.length; i++) await win.keyboard.press('Shift+ArrowLeft');
const selBox = await editor.locator('p').last().boundingBox();
await win.mouse.click(selBox.x + selBox.width - 30, selBox.y + selBox.height / 2, { button: 'right' });
const suggested = win.getByTestId('cm-link-suggested');
assert.match(await suggested.first().innerText(), /Link to “The First Crown”/);
await shot('01-link-menu');
await suggested.first().click();
await settle();
const link = editor.locator('a.entry-link', { hasText: 'The First Crown' });
assert.equal(await link.count(), 1);
await save();
assert.match(await entryFile('mira-finds-the-letter'), /\[The First Crown\]\(entry:[A-Za-z0-9_-]+\)/);
step('selecting a phrase and right-clicking offers the matching entry; the link saves as [text](entry:ID)');

// 3. Hover shows the card; clicking pins it and its text is editable live
await win.mouse.move(10, 10);
await link.hover();
const cardEl = win.getByTestId('entry-card');
await cardEl.waitFor({ timeout: 3000 });
assert.match(await cardEl.innerText(), /The First Crown[\s\S]*Lore[\s\S]*Year one of the Age of Men/);
await shot('02-hover-card');
await cardEl.click();
await win.getByTestId('card-title').waitFor();
const cardEditor = cardEl.getByTestId('card-editor');
await cardEditor.click();
await win.keyboard.press('Control+End');
await win.keyboard.type(' Crowned in the Thaw.');
await settle(600);
await shot('03-pinned-card');
await win.keyboard.press('Escape');
await settle();
assert.equal(await win.getByTestId('entry-card').count(), 0);
await save();
assert.match(await entryFile('the-first-crown'), /Year one of the Age of Men\. Crowned in the Thaw\./);
step('hovering the phrase shows the entry’s card; clicking pins it and its text is edited live');

// 4. New entry from a selection (Lore, which now starts off the timeline): linked, card pinned, kept off the timeline
await editor.click();
await win.keyboard.press('Control+End');
await win.keyboard.type(', and fled to Old Harrow');
for (let i = 0; i < 'Old Harrow'.length; i++) await win.keyboard.press('Shift+ArrowLeft');
const p2 = await editor.locator('p').last().boundingBox();
await win.mouse.click(p2.x + p2.width - 20, p2.y + p2.height / 2, { button: 'right' });
await win.locator('.cm-row', { hasText: 'New entry from selection' }).getByRole('button', { name: 'Lore' }).click();
await win.getByTestId('card-title').waitFor();
assert.equal(await win.getByTestId('card-title').inputValue(), 'Old Harrow');
await win.getByTestId('card-editor').click();
await win.keyboard.type('A walled town on the moor.');
await settle(500);
await win.keyboard.press('Escape');
await save();
const harrow = await entryFile('old-harrow');
assert.match(harrow, /^type: lore$/m);
assert.match(harrow, /^timeline: hidden$/m);
assert.match(harrow, /A walled town on the moor\./);
step('“New entry from selection” makes a Lore entry, links the phrase and opens its card to write in; it starts off the timeline');

// 5. Ctrl+click opens the linked entry beside
await editor.locator('a.entry-link', { hasText: 'Old Harrow' }).click({ modifiers: ['Control'] });
await win.getByTestId('pane-1').waitFor({ timeout: 5000 });
await settle();
assert.equal(await win.getByTestId('pane-1').getByTestId('doc-title').inputValue(), 'Old Harrow');
await shot('04-open-beside');
step('Ctrl+click on a linked phrase opens the entry in a second pane');

// 5a. Undo and redo put the cursor or the selection back, however often: in Write, in a card, and around a change from elsewhere
const place = (el) => el.evaluate((e) => [e.editor.state.selection.from, e.editor.state.selection.to]);
const select = (el, from, to = from) => el.evaluate((e, [from, to]) => void e.editor.commands.setTextSelection({ from, to }), [from, to]);
const now = async (el) => ({ text: await el.innerText(), cursor: await place(el) });
const undo = () => win.keyboard.press('Control+z');
const redo = () => win.keyboard.press('Control+Shift+z');
/** in the text of an entry, which is left as it was; `saved`: the text that the file must hold while the last word is in it */
async function thereAndBack(where, el, file) {
  await el.click();
  const start = await el.innerText();
  const track = [];
  for (const [what, from, to, act] of [
    ['typing', 3, 3, () => win.keyboard.type('abc')],
    ['typing over a selection', 6, 13, () => win.keyboard.type('z')],
    ['deleting a selection', 4, 9, () => win.keyboard.press('Delete')],
    ['bold', 2, 8, () => win.keyboard.press('Control+b')],
    ['Enter', 5, 5, () => win.keyboard.press('Enter')],
  ]) {
    await select(el, from, to);
    const before = await now(el);
    await act();
    await settle(600); // longer than the pause that starts another undo step
    track.push({ what, before, after: await now(el) });
  }
  for (const click of [false, true])
    for (const back of [true, false, true, false])
      for (const [i, t] of (back ? [...track].reverse() : track).entries()) {
        if (click) await select(el, 1 + (i % 3));
        await (back ? undo() : redo());
        assert.deepEqual(await now(el), back ? t.before : t.after, `${where}: ${t.what}, ${back ? 'undone' : 'redone'}${click ? ' after a click elsewhere' : ''}`);
      }
  // what is typed next takes the place of the selection that came back
  for (const _ of track) await undo();
  for (const key of [redo, redo, undo]) await key();
  const selected = await win.evaluate(() => getSelection().toString());
  assert.equal(selected.length, 7);
  await win.keyboard.type('here');
  const expected = track[1].before.text.replace(selected, 'here');
  assert.equal(await el.innerText(), expected, `${where}: typed after undo, redo and undo`);
  await save();
  assert.ok((await entryFile(file)).includes(expected.split('\n')[0]), `${where}: the file`);
  await undo();
  await undo();
  assert.equal(await el.innerText(), start, `${where}: everything undone`);
}
const beside = win.getByTestId('pane-1').getByTestId('editor');
await thereAndBack('Write', beside, 'old-harrow');
await editor.locator('a.entry-link', { hasText: 'Old Harrow' }).click();
await win.getByTestId('card-title').waitFor();
await thereAndBack('a card', cardEditor, 'old-harrow');
// the same entry is in the pane beside the card: what is written in the card arrives there as one change
await select(beside, 3, 11);
const untouched = await now(beside);
await cardEditor.click();
await win.keyboard.press('Control+End');
await win.keyboard.type(' It rains.');
await until('the pane shows it too', async () => (await beside.innerText()).endsWith('It rains.'));
const arrived = await now(beside);
assert.deepEqual(arrived.cursor, untouched.cursor, 'a change from elsewhere leaves the selection alone');
await win.keyboard.press('Escape');
await beside.evaluate((e) => e.focus());
for (const key of [undo, redo, undo, redo]) {
  await key();
  assert.deepEqual(await now(beside), key === undo ? untouched : arrived, `a change from elsewhere, ${key === undo ? 'undone' : 'redone'}`);
}
await undo();
await save();
step('undo and redo put the cursor or the selection back, however often: in Write, in a card, and around a change from elsewhere');

// 5b. The details panel shows the linked entry until the writer goes on in the own text
const inspector = win.getByTestId('entry-inspector');
const own = 'Mira finds the letter';
const wrong = []; // every case is tried, so that a failure names all of them
const shows = async (title, what) => {
  await settle(150);
  const now = await win.getByTestId('entry-title').inputValue();
  if (now !== title) wrong.push(`${what}: ${now}`);
};
const addTag = async (value) => {
  await win.getByTestId('tag-type-select').selectOption('location');
  await win.getByTestId('tag-value').fill(value);
  await win.getByTestId('tag-value').press('Enter');
};
const ownText = editor.locator('p').first();
const follow = async (from = ownText) => {
  await from.click(); // the cursor is there, and stays there
  await editor.locator('a.entry-link', { hasText: 'Old Harrow' }).click({ modifiers: ['Control'] });
  await shows('Old Harrow', 'after the click on the phrase');
};
await follow();
await win.keyboard.type('x');
await shows(own, 'typing in the text');
if (!/focused/.test(await win.getByTestId('pane-0').getAttribute('class'))) wrong.push('the pane being written in is not the current one');
await addTag('North gate');
await save();
if (!(await entryFile('mira-finds-the-letter')).includes('value: North gate')) wrong.push('the tag is not on the entry being written in');
if ((await entryFile('old-harrow')).includes('North gate')) wrong.push('the tag is on the linked entry');
await inspector.getByTestId('tag-chip').filter({ hasText: 'North gate' }).getByLabel('Remove tag').click();
await ownText.click();
await win.keyboard.press('Control+z'); // the x
await settle(600); // two clicks within half a second are a double click, which selects a word
await follow();
await settle(600);
await ownText.click(); // where the cursor is already
await shows(own, 'a click in the text');
await follow();
await win.keyboard.press('ArrowRight');
await shows(own, 'moving the cursor');
await follow();
const ownTitle = win.getByTestId('pane-0').getByTestId('doc-title');
await ownTitle.click();
await shows(own, 'a click in the title');
await follow(ownTitle);
await ownTitle.click(); // where the cursor is already
await shows(own, 'a second click in the title');
await follow();
await addTag('South gate');
await shows('Old Harrow', 'typing in the panel');
await inspector.getByTestId('tag-chip').filter({ hasText: 'South gate' }).getByLabel('Remove tag').click();
await shows('Old Harrow', 'a button in the panel');
await win.getByTestId('tag-value').fill('Half a ta');
await ownText.click();
await shows(own, 'a click in the text after half a tag');
if (await win.getByTestId('tag-value').inputValue()) wrong.push('half a tag is still in the field');
const connected = inspector.getByRole('button', { name: /^→ / }).first();
const other = (await connected.innerText()).slice(2);
await connected.click();
await shows(other, 'after the click on a connection');
await ownText.click();
await shows(own, 'a click in the text after a connection');
assert.deepEqual(wrong, [], 'the details panel shows another entry');
step('the details panel goes back to the entry being written in, with a click, a key or the cursor, and not before');

// 5c. After "Edit details" the panel's title has the focus. It must not take it again while the writer goes on writing.
await win.getByTestId('mode-timeline').click();
await card(own).first().click({ button: 'right' });
await win.getByTestId('context-menu').getByText('Edit details').click();
await win.getByTestId('mode-write').click();
await ownText.click();
await inspector.locator('.link-list .ghost').first().click();
await win.getByText('Why are these connected?').waitFor();
await ownText.click();
await settle();
await win.keyboard.type('y');
await settle();
assert.equal(await win.getByTestId('pane-0').getByTestId('doc-title').inputValue(), own, 'what is typed goes into the text, not into the title');
await shows(own, 'a click in the text after a note');
assert.deepEqual(wrong, []);
await win.keyboard.press('Control+z');
step('writing on after a note on a connection leaves the title alone');

// 5d. Fields that are half filled in when another card is clicked: a date goes to its own entry or nowhere, a tag nowhere
await win.getByTestId('mode-timeline').click();
const other2 = 'The gates close';
const dayIn = async (slug) => (await entryFile(slug)).match(/type: day\n\s+value: "?(\d+)/)?.[1];
const field = (id) => win.getByTestId(id);
const panelOf = async (title, day) => {
  await settle(200);
  assert.deepEqual([await field('entry-title').inputValue(), await field('date-day').inputValue(), await field('date-error').count()], [title, day, 0], 'the panel shows its own entry, title and date');
};
const wasDay = await dayIn('mira-finds-the-letter');
await card(own).first().click();
await field('date-day').fill('5');
await card(other2).first().click();
await panelOf(other2, '20');
await save();
assert.deepEqual([await dayIn('mira-finds-the-letter'), await dayIn('the-gates-close')], ['5', '20'], 'the day that was typed is in its own entry');
await card(own).first().click();
await field('date-day').fill('five');
await card(other2).first().click();
await panelOf(other2, '20');
const dropped = (reason) => win.getByTestId('toasts').getByText(`The new date of “${own}” was not kept. ${reason}`);
await dropped('').first().waitFor();
await card(own).first().click();
await panelOf(own, '5');
await field('date-year').fill('3401');
await card(other2).first().click();
await panelOf(other2, '20');
await dropped(`That is later than “${other2}”, which comes after it.`).waitFor();
await save();
assert.deepEqual([await dayIn('mira-finds-the-letter'), await dayIn('the-gates-close')], ['5', '20'], 'and neither entry changed');
// no message when it was put right first, or when nothing was refused
const count = () => win.getByTestId('toasts').getByText('was not kept').count();
await until('the messages have gone', async () => !(await count()));
await card(own).first().click();
await field('date-year').fill('3401');
await field('date-year').press('Enter');
await field('date-error').waitFor();
assert.equal(await count(), 0, 'the panel gives the reason itself while it is open');
await field('date-year').fill('3312');
await card(other2).first().click();
await panelOf(other2, '20');
assert.equal(await count(), 0);
await card(own).first().click();
await panelOf(own, '5');
await field('tag-value').fill('Half a ta');
await card(other2).first().click();
await settle(200);
assert.equal(await field('tag-value').inputValue(), '', 'half a tag is gone');
await field('tag-type-select').selectOption('__new');
await win.getByPlaceholder('New tag type').fill('half a ty');
await card(own).first().click();
await settle(200);
assert.equal(await win.getByPlaceholder('New tag type').count(), 0, 'half a tag type is gone');
await field('date-day').fill(wasDay);
await field('date-day').press('Enter');
await win.getByTestId('mode-write').click();
await save();
assert.deepEqual([await dayIn('mira-finds-the-letter'), await dayIn('the-gates-close')], [wasDay, '20']);
step('a date that was just typed goes to its own entry when another card is clicked; what is half filled in is cleared');

// 5e. The very first drawing of another entry, and of the same one after undo, in the same instant as the click. It once had what
// stood in the fields before, for some milliseconds, and a key pressed in them saved the date of one entry in another.
await win.getByTestId('mode-timeline').click();
/** At the next `type` event, before any timer runs: notes what the panel shows, presses Enter in the tag field, and leaves the day. */
const atOnce = (type, capture) =>
  win.evaluate(
    ([type, capture]) => {
      const el = (id) => document.querySelector(`[data-testid="${id}"]`);
      const look = () => {
        window.atOnce = [el('entry-title').value, el('date-day').value, el('tag-value').value, document.querySelector('.thumb').textContent, el('date-calendar').selectedOptions[0].text];
        el('tag-value').focus();
        el('tag-value').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        el('date-day').focus();
        el('date-day').blur();
      };
      window.addEventListener(type, look, { capture, once: true });
    },
    [type, capture],
  );
await card(own).first().click();
await panelOf(own, wasDay);
await win.getByRole('button', { name: 'Choose image…' }).click();
await until('the picture is in the panel', () => win.locator('.thumb').evaluate((x) => x.style.backgroundImage !== '' && x.textContent === ''));
await field('tag-value').fill('Half a ta');
await atOnce('mousedown', true); // the event after the one that chooses the card
await card(other2).first().click();
const first = await win.evaluate(() => window.atOnce);
await panelOf(other2, '20');
await save();
assert.deepEqual(first, [other2, '20', '', 'None', 'Reckoning of Aldmoor'], 'the first drawing is all of the new entry');
assert.deepEqual([await dayIn('mira-finds-the-letter'), await dayIn('the-gates-close')], [wasDay, '20'], 'and no date went to the other entry');
assert.doesNotMatch(await entryFile('the-gates-close'), /Half a ta/);
await card(own).first().click();
await panelOf(own, wasDay);
await field('date-day').fill('5');
await atOnce('click', false); // after the button did its work
await win.getByRole('button', { name: 'Undo', exact: true }).click();
const undone = await win.evaluate(() => window.atOnce);
await panelOf(own, wasDay);
await save();
assert.deepEqual(undone.slice(0, 2), [own, wasDay], 'after undo, the first drawing has the date from before');
assert.equal(await dayIn('mira-finds-the-letter'), wasDay, 'and leaving the field does not put the undone date back');
// the calendar that was picked for an entry without a date
await card('Flight from Kessel').first().click();
await field('date-calendar').selectOption({ label: 'Elven moon-count' });
await atOnce('mousedown', true);
await card('Meanwhile, the council').first().click();
assert.deepEqual(await win.evaluate(() => window.atOnce), ['Meanwhile, the council', '', '', 'None', 'Reckoning of Aldmoor']);
await win.getByTestId('mode-write').click();
step('the first drawing of another entry, or after undo, has nothing of what was in the fields before');

// 6. A tag that points at an entry: suggested while typing, renames follow, backlinks listed
const focusMira = async () => {
  await editor.locator('p').first().click();
  await settle();
  assert.equal(await win.getByTestId('entry-title').inputValue(), 'Mira finds the letter');
};
await focusMira();
await win.getByTestId('tag-type-select').selectOption('location');
await win.getByTestId('tag-value').fill('Old Har');
await win.getByTestId('tag-suggest').waitFor();
await win.getByTestId('tag-suggest').getByRole('button', { name: /Old Harrow/ }).click();
await settle();
assert.equal(await win.getByTestId('tag-chip-link').filter({ hasText: 'Old Harrow' }).count(), 1);
await win.getByTestId('pane-1').getByTestId('doc-title').fill('Harrowgate');
await settle(600);
await focusMira();
assert.equal(await win.getByTestId('tag-chip-link').filter({ hasText: 'Harrowgate' }).count(), 1, 'the tag follows the rename');
assert.equal(await editor.locator('a.entry-link', { hasText: 'Old Harrow' }).count(), 1, 'the phrase in the text stays as written');
await save();
assert.match(await entryFile('mira-finds-the-letter'), /type: location\n\s+value: Harrowgate\n\s+entry: [A-Za-z0-9_-]+/);
await win.getByTestId('tag-chip-link').filter({ hasText: 'Harrowgate' }).click();
await win.getByTestId('backlinks').waitFor();
const back = await win.getByTestId('backlinks').innerText();
assert.match(back, /Mira finds the letter[\s\S]*mentions/);
assert.match(back, /Mira finds the letter[\s\S]*location/);
await shot('05-backlinks');
step('typing a tag suggests entries; the tag follows the entry’s rename; the entry lists where it is mentioned and tagged');

// 7. Unlinked tags that name an entry can be pointed at it
await win.getByTestId('project-menu').click();
await win.getByTestId('pm-link-tags').click();
await settle();
step('Project menu → “Point tags at matching entries” runs without errors');

// 8. Tag type manager: rename everywhere, colour, delete keeping tags
await win.getByTestId('project-menu').click();
await win.getByTestId('pm-tag-types').click();
const mgr = win.getByTestId('tag-types');
await mgr.waitFor();
await mgr.getByTestId('tag-type-location').getByRole('button', { name: 'location' }).click();
await mgr.getByTestId('tag-type-rename-input').fill('place');
await win.keyboard.press('Enter');
await mgr.getByTestId('tag-type-place').getByTestId('tag-type-color').selectOption('blue');
await mgr.getByTestId('tag-type-thread').getByTestId('tag-type-delete').click();
await mgr.getByTestId('tag-type-delete-tags').click();
await shot('06-tag-types');
await mgr.getByRole('button', { name: 'Done' }).click();
await save();
const proj = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
assert.deepEqual(proj.tagTypes, ['character', 'place']);
assert.deepEqual(proj.tagColors, { place: 'blue' });
assert.match(await entryFile('meanwhile-the-council'), /type: place\n\s+value: Aldmoor/);
assert.match(await entryFile('mira-finds-the-letter'), /type: place\n\s+value: Harrowgate/);
step('the tag type manager renames a type on every entry, colours it, and deletes another');

// 9. Deleting a linked entry marks the phrase as broken
await win.getByTestId('pane-1').getByTestId('editor').click();
await settle();
assert.equal(await win.getByTestId('entry-title').inputValue(), 'Harrowgate');
await win.getByRole('button', { name: 'Delete entry' }).click();
await settle(600);
await focusMira();
assert.equal(await editor.locator('a.entry-link:has(.broken)', { hasText: 'Old Harrow' }).count(), 1);
await editor.locator('a.entry-link:has(.broken)').click({ button: 'right' });
await settle(600); // longer than a card waits before it opens
assert.equal(await win.getByTestId('entry-card').count(), 0, 'no card over the menu');
await win.getByTestId('cm-unlink').click();
await settle();
assert.equal(await editor.locator('a.entry-link', { hasText: 'Old Harrow' }).count(), 0);
step('deleting a linked entry marks the phrase as a missing link; “Remove link” clears it');

// 10. The axis stops counting where undated cards begin after the last date
await win.getByTestId('mode-timeline').click();
await settle();
assert.equal(await win.locator('.card').count(), cardsAtStart, 'the new Lore entry stayed off the timeline');
await card('The gates close').click();
await win.keyboard.press('n');
await settle(700);
await win.keyboard.press('Escape');
await settle(700);
const tl = await win.getByTestId('timeline').boundingBox();
// pan so the new undated card is in view
const nb = await card('Next').boundingBox();
if (nb.x + nb.width > tl.x + tl.width - 40) {
  await win.mouse.move(tl.x + tl.width - 60, tl.y + 40);
  await win.mouse.down();
  await win.mouse.move(tl.x + tl.width - 60 - (nb.x + nb.width - (tl.x + tl.width) + 200), tl.y + 40, { steps: 6 });
  await win.mouse.up();
  await settle();
}
assert.equal(await win.locator('.timeline').evaluate((el) => el.scrollLeft), 0, 'the canvas box itself never scrolls');
assert.equal(await win.getByTestId('axis-undated-right').count(), 1);
const undatedX = (await win.getByTestId('axis-undated-right').boundingBox()).x;
const nextX = (await card('Next').boundingBox()).x;
const gatesX = (await card('The gates close').boundingBox()).x;
const solidEnd = await win.locator('.axis .axis-line:not(.undated)').evaluate((l) => l.getBoundingClientRect().right);
assert.ok(solidEnd < gatesX + 40, 'counted time ends at the last dated card');
assert.ok(Math.abs(undatedX - nextX) < 10, '“undated →” sits where the undated card begins');
const lastTick = await win.locator('.axis .tick-label').evaluateAll((els) => Math.max(...els.filter((e) => !e.classList.contains('undated-label')).map((e) => e.getBoundingClientRect().x)));
assert.ok(lastTick < gatesX + 40, 'no year labels past the last dated card');
await shot('07-axis-undated');
step('after the last dated card the axis turns dashed and says “undated →” instead of counting years under undated cards');

assert.deepEqual(errors, []);
await app.close();
console.log('E2E LINKS PASSED');
