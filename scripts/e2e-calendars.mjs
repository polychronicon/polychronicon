// End-to-end check: several calendars per project, the viewing calendar, matching, the
// calendar editor (templates, wizard, sections, preview, checks) and how calendars relate.
// Run with: xvfb-run -a node scripts/e2e-calendars.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base, choose, toLevel } from './testFolder.mjs';

const shots = path.join(base, 'shots');
const projectDir = path.join(base, 'Calendars');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(shots, { recursive: true });
const app = await electron.launch({
  args: ['.', '--no-sandbox'],
  env: { ...process.env, POLYCHRONICON_TEST_DIR: projectDir, POLYCHRONICON_USER_DATA: path.join(base, 'userdata') },
});
const win = await app.firstWindow();
await win.setViewportSize?.({ width: 1600, height: 1000 });
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const step = (s) => console.log('•', s);
const settle = (ms = 700) => win.waitForTimeout(ms);
const card = (t) => win.locator('.card', { hasText: t }).first();
const cardDate = async (t) => (await card(t).locator('.card-date').innerText()).trim();
const projectJson = async () => JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
const editor = () => win.getByTestId('calendar-editor');
const openEditor = async () => {
  await win.getByTestId('project-menu').click();
  await win.getByTestId('pm-calendars').click();
  await editor().waitFor();
};
const calItem = (name) => editor().getByTestId('cal-item').filter({ hasText: name }).first();

await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await win.getByTestId('view-calendar').waitFor();

// 1. Viewing calendar: switch and swap back
const crownAld = await cardDate('The First Crown');
assert.equal(crownAld, '1 Thaw 3001');
const opts = await win.getByTestId('view-calendar').locator('option').allTextContents();
assert.deepEqual(opts, ['Reckoning of Aldmoor', 'Elven moon-count']);
await win.getByTestId('view-calendar').selectOption({ label: 'Elven moon-count' });
await settle(300);
const crownElf = await cardDate('The First Crown');
assert.match(crownElf, /^\d+ .+ \d+$/, `crown in elven reckoning: ${crownElf}`);
assert.match(await cardDate('The Ember Pact'), /^1 First Leaf 1$/);
assert.match(await cardDate('The Creation of the World'), / -\d+$/);
const axisText = (await win.locator('.axis-label, svg text').allTextContents()).join(' ');
await win.screenshot({ path: `${shots}/01-elven-view.png` });
await win.getByTestId('swap-calendar').click();
await settle(300);
assert.equal(await cardDate('The First Crown'), '1 Thaw 3001');
await win.keyboard.press('Control+Shift+C');
await settle(300);
assert.equal(await cardDate('The First Crown'), crownElf);
await win.keyboard.press('Control+Shift+C');
await settle(300);
assert.equal(await cardDate('The First Crown'), '1 Thaw 3001');
step(`viewing calendar switches every date (First Crown = ${crownElf}); ⇄ and Ctrl+Shift+C swap back`);
void axisText;

// 2. An entry dated in two calendars, and every date shown in the other calendar
await card('The Ember Pact').click();
await win.getByTestId('date-calendar-1').waitFor();
assert.equal(await win.getByTestId('date-calendar').inputValue(), (await projectJson()).calendars[0].id);
const conc = await win.getByTestId('concordance').innerText();
assert.match(conc, /Elven moon-count\s+1 First Leaf 1\b/);
await card('The First Crown').click();
assert.match(await win.getByTestId('concordance').innerText(), /Elven moon-count/);
await win.screenshot({ path: `${shots}/02-inspector-two-calendars.png` });
step('the Ember Pact is dated in both calendars; every entry shows its date in the other calendar');

// 3. Date an undated entry in the elven calendar
await win.getByTestId('add-entry').click();
await win.getByTestId('entry-title').fill('Elven ballad');
await settle(300);
await win.getByTestId('date-calendar').selectOption({ label: 'Elven moon-count' });
await win.getByTestId('date-era').selectOption('Since the Pact');
await win.getByTestId('date-year').fill('52');
await win.getByTestId('date-year').press('Enter');
await win.getByTestId('date-month').selectOption('Bud Moon');
await win.getByTestId('date-day').fill('3');
await win.getByTestId('date-day').press('Enter');
await settle(300);
const err = await win.getByTestId('date-error').count();
if (err) console.log('   date error:', await win.getByTestId('date-error').innerText());
assert.match(await win.getByTestId('date-label').innerText(), /3 Bud Moon 52( ·|$)/);
assert.equal(await cardDate('Elven ballad'), '28 Bloom 3000');
step(`an entry can be dated in another calendar; the card shows it in the viewing calendar (${await cardDate('Elven ballad')})`);
await settle(1200);
const flight = (await fs.readdir(path.join(projectDir, 'entries'))).find((f) => f.startsWith('elven-ballad'));
const ftext = await fs.readFile(path.join(projectDir, 'entries', flight), 'utf8');
assert.match(ftext, /calendar: c/, 'tags remember their calendar');

// 3b. Record the same moment in a second calendar, and add a time of day
await win.getByTestId('date-add-calendar').click();
await win.getByTestId('date-calendar-1').waitFor();
assert.equal(await win.getByTestId('date-editor').getByTestId('reason').count(), 0, 'converted date agrees');
assert.equal(await win.getByTestId('date-year-1').inputValue(), '3000');
await win.locator('[data-testid="date-editor"] button', { hasText: '+ time of day' }).click();
await win.getByTestId('date-hour').fill('21');
await win.getByTestId('date-hour').press('Enter');
await settle(300);
assert.match(await win.getByTestId('date-label').innerText(), /3 Bud Moon 52, 21:00/);
step('“+ date in another calendar” records the converted date; a time of day can be added');
await win.getByTestId('date-day-1').fill('29');
await win.getByTestId('date-day-1').press('Enter');
await settle(300);
assert.match(await win.getByTestId('date-editor').getByTestId('reason').innerText(), /1 day later/);
await win.getByTestId('date-day-1').fill('28');
await win.getByTestId('date-day-1').press('Enter');
await settle(300);
step('dates in two calendars that disagree are flagged');

// 4. Open the editor: list, matching, preview, checks
await openEditor();
assert.equal(await editor().getByTestId('cal-item').count(), 2);
assert.match(await calItem('Elven moon-count').innerText(), /matched/);
await calItem('Elven moon-count').click();
await editor().getByTestId('cal-section-matching').click();
assert.match(await editor().getByTestId('cf-matching').innerText(), /Sets where Elven moon-count sits/);
await editor().getByTestId('cal-section-year').click();
await editor().getByTestId('year-grid').waitFor();
assert.ok((await editor().locator('.yg-month').count()) >= 8);
await win.screenshot({ path: `${shots}/03-editor-elven-year.png` });
step('the editor lists both calendars; Elven is matched through the Ember Pact; the year preview draws its moon months');

// 5. Relationships
await editor().getByTestId('cal-tab-relations').click();
const drift = await editor().getByTestId('rel-drift').innerText();
assert.match(drift, /Elven moon-count’s New Year falls about [\d.]+ days earlier/);
assert.ok((await editor().getByTestId('rel-table').locator('tbody tr').count()) === 20);
await win.screenshot({ path: `${shots}/04-relationships.png` });
step(`how they relate: ${drift.split('. ')[1]}`);
await editor().getByTestId('cal-tab-edit').click();

// 6. A new calendar from a template, matched by a date pair
await editor().getByTestId('cal-new').click();
await editor().getByTestId('tpl-tabular-lunar').click();
await editor().getByTestId('cf-name').fill('Temple reckoning');
assert.match(await calItem('Temple reckoning').innerText(), /not matched/);
await editor().getByTestId('cal-section-matching').click();
await editor().getByTestId('cf-add-match-dates').click();
await settle(200);
// Temple 1/Month 1/1 = Aldmoor year 3001 (1 Thaw 3001)
const mine = editor().getByTestId('cf-match-mine');
await mine.locator('input').first().fill('1');
await mine.locator('input').first().press('Enter');
const theirs = editor().getByTestId('cf-match-other-date');
await theirs.locator('input').first().fill('3001');
await theirs.locator('input').first().press('Enter');
await settle(200);
assert.match(await editor().getByTestId('cf-match').innerText(), /Sets where Temple reckoning sits/);
assert.match(await calItem('Temple reckoning').innerText(), /matched/);
assert.doesNotMatch(await calItem('Temple reckoning').innerText(), /not matched/);
step('a new calendar from the “Lunar · by rule” template, matched by a date pair');

// 7. A wrong check match shows the disagreement
await editor().getByTestId('cf-add-match-dates').click();
await settle(200);
const second = editor().getByTestId('cf-match').nth(1);
await second.getByTestId('cf-match-mine').locator('input').first().fill('1');
await second.getByTestId('cf-match-mine').locator('input').first().press('Enter');
await second.getByTestId('cf-match-mine').locator('input').nth(1).fill('3');
await second.getByTestId('cf-match-mine').locator('input').nth(1).press('Enter');
await second.getByTestId('cf-match-other-date').locator('input').first().fill('3001');
await second.getByTestId('cf-match-other-date').locator('input').first().press('Enter');
await settle(200);
assert.match(await second.innerText(), /Disagrees with the other matches by 2 days/);
await second.locator('button[title="Remove this match"]').click();
step('a second match acts as a check and reports a 2-day disagreement');

// 8. A fault is counted beside Done, and does not stop it
await editor().getByTestId('cal-section-year').click();
const daysCell = editor().getByTestId('cf-items').locator('tbody tr').first().locator('input.cf-num');
await daysCell.fill('0');
await daysCell.press('Enter');
await settle(200);
assert.match(await editor().getByTestId('cal-checks').innerText(), /has no days/);
assert.deepEqual([await editor().getByTestId('cal-faults').count(), await editor().getByTestId('cal-done').isDisabled()], [1, false]);
await daysCell.fill('30');
await daysCell.press('Enter');
await settle(200);
assert.equal(await editor().getByTestId('cal-faults').count(), 0);
step('a month with no days is reported until it is repaired');

// 9. Leap rule facts and festival days in the main calendar
await calItem('Reckoning of Aldmoor').click();
await editor().getByTestId('cal-section-year').click();
await editor().getByTestId('cf-add-festival-days').click();
const lastRow = editor().getByTestId('cf-items').locator('tbody tr').last();
await lastRow.locator('input').first().fill('Ember Night');
await settle(300);
assert.ok((await editor().locator('.yg-month.intercalary', { hasText: 'Ember Night' }).count()) === 1, 'festival day drawn in the preview');
await editor().getByTestId('cal-section-rules').click();
assert.match(await editor().getByTestId('cf-rule').first().innerText(), /Next years:/);
await editor().getByTestId('cal-section-seasons').click();
await editor().getByTestId('cf-add-holiday').click();
await editor().getByTestId('cal-section-moons').click();
assert.equal(await editor().getByTestId('cf-moon').count(), 2);
await win.screenshot({ path: `${shots}/05-editor-aldmoor.png` });
step('festival days outside months, holidays, leap rule previews and moons in the main calendar');

// 10. Step-by-step wizard
await editor().getByTestId('cal-new').click();
await editor().getByTestId('tpl-wizard').click();
await editor().getByTestId('wz-name').fill('Dwarf Reckoning');
await editor().getByTestId('wz-next').click();
await editor().getByTestId('wz-months').fill('10');
await editor().getByTestId('wz-months').press('Enter');
await editor().getByTestId('wz-days').fill('36');
await editor().getByTestId('wz-days').press('Enter');
await editor().getByTestId('wz-extra').fill('5');
await editor().getByTestId('wz-extra').press('Enter');
await editor().getByTestId('wz-next').click();
await editor().getByTestId('wz-next').click();
await editor().getByTestId('wz-next').click();
await editor().getByTestId('wz-next').click();
await editor().getByTestId('wz-create').click();
await settle(300);
assert.match(await calItem('Dwarf Reckoning').innerText(), /not matched/);
assert.match(await editor().getByTestId('year-grid').innerText(), /365 days|366 days/);
step('the step-by-step wizard builds a 10 × 36 + 5 calendar');

// 11. Delete it again, then Done
await editor().getByTestId('cal-delete').click();
await editor().getByTestId('cal-delete-confirm').click();
assert.equal(await editor().getByTestId('cal-item').count(), 3);
await editor().getByTestId('cal-done').click();
await editor().waitFor({ state: 'detached' });
await settle(1500);
let pj = await projectJson();
assert.deepEqual(pj.calendars.map((c) => c.name), ['Reckoning of Aldmoor', 'Elven moon-count', 'Temple reckoning']);
assert.equal(pj.matches.length, 2);
assert.ok(pj.calendars[0].structure.items.some((i) => i.name === 'Ember Night' && i.kind === 'intercalary'));
assert.equal(pj.version, 3);
assert.equal(await cardDate('The First Crown'), '1 Thaw 3001');
step('Done applies everything at once and saves it; dates are unchanged');

// 12. Make the elven calendar the main one: nothing moves
const before = await Promise.all(['The First Crown', 'Mira finds the letter', 'The gates close'].map(cardDate));
await openEditor();
await calItem('Elven moon-count').click();
await editor().getByTestId('cal-make-main').click();
await editor().getByTestId('cal-done').click();
await editor().waitFor({ state: 'detached' });
await settle(1500);
pj = await projectJson();
assert.equal(pj.calendars[0].name, 'Elven moon-count');
const after = await Promise.all(['The First Crown', 'Mira finds the letter', 'The gates close'].map(cardDate));
assert.deepEqual(after, before);
const crownFile = (await fs.readdir(path.join(projectDir, 'entries'))).find((f) => f.startsWith('the-first-crown'));
assert.match(await fs.readFile(path.join(projectDir, 'entries', crownFile), 'utf8'), /calendar: /, 'old main-calendar dates now name their calendar');
step('making another calendar the main one keeps every date where it was');

// 13. The view menu: dates shown in the temple reckoning
await win.getByTestId('view-calendar').selectOption({ label: 'Temple reckoning' });
await settle(300);
assert.match(await cardDate('The First Crown'), /^1 Month 1 1$/);
await win.screenshot({ path: `${shots}/06-temple-view.png` });
step(`viewing in the third calendar: First Crown = ${await cardDate('The First Crown')}`);

// 14. Eras: beside a date, and chosen for one
await win.getByTestId('view-calendar').selectOption({ label: 'Reckoning of Aldmoor' });
await settle(300);
const miraFile = async () => {
  const dir = path.join(projectDir, 'entries');
  return fs.readFile(path.join(dir, (await fs.readdir(dir)).find((f) => f.startsWith('mira-finds'))), 'utf8');
};
await card('Mira finds the letter').click();
assert.equal(await win.getByTestId('date-year').inputValue(), '3312');
assert.equal(await win.getByTestId('date-era-year').innerText(), '= 312 AM');
assert.equal(await win.getByTestId('date-era').locator('option').first().innerText(), 'By date (Age of Men)');
const asSaved = await miraFile();
await win.getByTestId('date-year').press('Enter');
await win.getByTestId('date-year').fill('3312 ');
await win.getByTestId('date-year').press('Tab');
await settle(1300);
assert.equal(await miraFile(), asSaved, 'a date that was not changed is not written anew');
const miraDate = await cardDate('Mira finds the letter');
await win.getByTestId('date-era').selectOption('Age of Embers');
await settle(1300);
assert.match(await win.getByTestId('date-editor').getByTestId('reason').innerText(), /^Age of Embers ended in 3000\./);
assert.equal(await cardDate('Mira finds the letter'), miraDate);
assert.match(await miraFile(), /- type: year\n +value: "311"\n( +calendar: .+\n)? +era: Age of Embers\n/);
assert.doesNotMatch(await miraFile(), /type: era/);
await win.getByTestId('date-era').selectOption('');
await settle(1300);
assert.equal(await win.getByTestId('date-editor').getByTestId('reason').count(), 0);
assert.doesNotMatch(await miraFile(), /Age of/);
step('the year counts on through the eras, with the year of the era beside it; an era can be chosen');

// 15. Year 1, eras in dates, and another count of an era: no entry is written and nothing moves
const files = async () => Object.fromEntries(await Promise.all((await fs.readdir(path.join(projectDir, 'entries'))).map(async (f) => [f, await fs.readFile(path.join(projectDir, 'entries', f), 'utf8')])));
const aldmoor = async () => (await projectJson()).calendars.find((c) => c.name === 'Reckoning of Aldmoor');
const eraSettings = async () => {
  await openEditor();
  await calItem('Reckoning of Aldmoor').click();
  await editor().getByTestId('cal-section-eras').click();
};
const done = async () => {
  await editor().getByTestId('cal-done').click();
  await editor().waitFor({ state: 'detached' });
  await settle(1500);
};
const entriesBefore = await files();
await eraSettings();
assert.equal(await editor().getByTestId('cf-era-end-now').first().innerText(), 'Ends in 3000, when Age of Men begins.');
await editor().getByTestId('cf-year-one').selectOption('');
await editor().getByTestId('cf-year-one-typed').fill('3');
// Enter, and out of the field at once: before the browser has time for anything else
await editor().getByTestId('cf-year-one-typed').evaluate(async (el) => {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await Promise.resolve();
  el.blur();
});
await settle(200);
assert.equal(await editor().getByTestId('cf-era-end-now').first().innerText(), 'Ends in 2998, when Age of Men begins.', 'applied once');
await editor().getByTestId('cf-year-one').selectOption({ label: 'the first year of Age of Men' });
await editor().getByTestId('cf-era-in-dates').getByText('Era year').click();
await settle(200);
assert.equal(await editor().getByTestId('cf-era-end-now').first().innerText(), 'Ends in 0, when Age of Men begins.');
assert.equal(await editor().getByTestId('cf-era-overall').nth(1).inputValue(), '1');
await done();
assert.equal(await cardDate('The First Crown'), '1 Thaw 1 (1 AM)');
assert.equal((await aldmoor()).yearOne, 0);
await eraSettings();
await editor().getByTestId('cf-year-one').selectOption({ label: 'the first year of Age of Embers' });
await settle(200);
assert.equal(await editor().getByTestId('cf-era-overall').nth(1).inputValue(), '3001');
await win.screenshot({ path: `${shots}/07-eras.png` });
await done();
assert.equal(await cardDate('The First Crown'), '1 Thaw 3001 (1 AM)');
let ald = await aldmoor();
assert.deepEqual([ald.yearOne, ald.eraInDates, ald.erasAtFirst], [-3000, 'year', undefined]);
await eraSettings();
await editor().getByTestId('cf-era-overall').nth(1).fill('2992');
await editor().getByTestId('cf-era-overall').nth(1).press('Enter');
await settle(200);
assert.equal(await editor().getByTestId('cf-era-year').nth(1).inputValue(), '1', 'the pair stays as it was typed');
await done();
assert.equal(await cardDate('The First Crown'), '1 Thaw 3001 (10 AM)');
ald = await aldmoor();
assert.deepEqual(ald.erasAtFirst.map((e) => [e.name, e.firstYear]), [['Age of Embers', 1], ['Age of Men', 1]]);
assert.deepEqual(await files(), entriesBefore);
step('year 1 is chosen, dates show the era, an era counts from another year: no entry changes');

// 16. A project of version 1.0.1 stays as it is until the first real change
await win.getByTestId('project-menu').click();
await win.getByTestId('close-project').click();
await win.getByTestId('open-project').waitFor();
for (const f of ['project.json', 'timeline.json']) {
  const file = path.join(projectDir, f);
  await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace('"version": 3', '"version": 2'));
}
const all = async () => [await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'), await fs.readFile(path.join(projectDir, 'timeline.json'), 'utf8'), await files()];
const old = await all();
assert.match(old[0] + old[1], /"version": 2[^]*"version": 2/);
await win.getByTestId('open-project').click();
await card('The First Crown').waitFor();
await card('The First Crown').click();
await settle(1500);
await win.keyboard.press('Control+s');
await settle(500);
assert.deepEqual(await all(), old, 'looking at it writes nothing');
await win.getByTestId('entry-title').fill('The First Crown of all');
await settle(1500);
assert.equal((await projectJson()).version, 3);
step('a project of version 1.0.1 gets the new version with its first change, and not when it is opened');

// 17. A war inside an age: the strip, the names, the lists
/** the strip on the screen: a box for each era, or null for a stretch without one */
const strip = () =>
  win.evaluate(() =>
    [...document.querySelectorAll('[data-testid=era-span], [data-testid=era-gap]')].map((g) => {
      const b = g.querySelector('rect').getBoundingClientRect();
      const t = g.querySelector('text')?.getBoundingClientRect();
      return { era: g.getAttribute('data-era'), hover: g.querySelector('title').textContent, text: g.querySelector('text')?.textContent.trim() ?? '', textX: t?.x, x: b.x, y: b.y, right: b.right, bottom: b.bottom };
    }),
  );
const rowsIn = (s) => new Set(s.map((x) => x.y)).size;
const groupsShown = async () => {
  await win.getByTestId('mode-write').click();
  const list = win.getByTestId('entry-list');
  await list.waitFor();
  const text = (await list.innerText()).split('\n').map((x) => x.trim().toLowerCase()); // the style writes groups in capitals
  await win.getByTestId('mode-timeline').click();
  await card('The First Crown').waitFor();
  return text;
};
/** to the end of the story, where the war is */
const toWar = async () => {
  await win.keyboard.press('f');
  await settle(300);
  if ((await win.getByTestId('scale-badge').innerText()).includes('compact')) await toLevel(win, 'Decades'); // the cards stand at their dates
  const at = await card('The gates close').boundingBox();
  await win.mouse.move(700, 300);
  await win.keyboard.down('Shift');
  await win.mouse.wheel(0, at.x - 700);
  await win.keyboard.up('Shift');
  await settle(300);
};
await eraSettings();
assert.equal(await editor().getByTestId('cf-era-strip').isChecked(), true);
assert.equal(await editor().getByTestId('cf-era-tint').isChecked(), false);
await editor().getByTestId('cf-era-year').nth(1).fill('1');
await editor().getByTestId('cf-era-overall').nth(1).fill('3001');
await editor().getByTestId('cf-era-overall').nth(1).press('Enter');
await editor().getByTestId('cf-era-in-dates').getByText('No', { exact: true }).click();
await editor().getByTestId('cf-era-end').nth(1).selectOption('never');
await editor().getByTestId('cf-add-era').click();
const added = editor().getByTestId('cf-era').nth(2);
await added.getByPlaceholder('Name').fill('Great War');
await added.getByPlaceholder('Abbr.').fill('GW');
await added.getByTestId('cf-era-start').fill('3310');
await added.getByTestId('cf-era-start').press('Enter');
await added.getByTestId('cf-era-end').selectOption('year');
await added.getByTestId('cf-era-end-year').fill('3315');
await added.getByTestId('cf-era-end-year').press('Enter');
await settle(200);
const colors = await editor().getByTestId('cf-era-color').evaluateAll((list) => list.map((x) => x.value));
assert.equal(new Set(colors).size, 3, 'a new era has a colour of its own');
const warDates = await Promise.all(['The First Crown', 'Mira finds the letter'].map(cardDate));
await done();
assert.equal((await aldmoor()).eras[2].color, colors[2]);
assert.deepEqual(await Promise.all(['The First Crown', 'Mira finds the letter'].map(cardDate)), warDates.map((d) => d.replace(/ \(.*/, '')));
await toWar();
let seen = await strip();
assert.deepEqual(seen.map((s) => s.era).filter(Boolean).slice(-2), ['Age of Men', 'Great War']);
assert.equal(rowsIn(seen), 2);
await win.screenshot({ path: `${shots}/08-strip.png` });
let groups = await groupsShown();
assert.ok(groups.includes('great war') && groups.indexOf('mira finds the letter') > groups.indexOf('great war'), `the letter is under the war: ${groups}`);
await card('Mira finds the letter').click();
await win.getByTestId('date-era').selectOption('Age of Men');
await settle(300);
groups = await groupsShown();
const letterAt = groups.indexOf('mira finds the letter');
assert.ok(letterAt > groups.indexOf('age of men') && !(groups.indexOf('great war') > 0 && letterAt > groups.indexOf('great war')), `and under the age when that was chosen: ${groups}`);
step('a war inside an age has a row of its own in the strip, and entries go under it until another era is chosen');

// 18. The marks are round, the name stays in view, and nothing covers the strip: each place of the line, both scales, and zoomed
await win.keyboard.press('Escape');
const years = async () => (await win.locator('.tick-label').allTextContents()).filter((x) => /^\d+$/.test(x)).map(Number);
for (const mode of ['true', 'compact'])
  for (const align of ['top', 'middle', 'bottom']) {
    await choose(win, `scale-${mode}`, `align-${align}`);
    for (const zoom of [0, 240, -240]) {
      await toWar();
      if (zoom) {
        // with the pointer on the line, which then stays where it is; elsewhere the cards go behind a line at the top or bottom
        await win.mouse.move(700, (await win.locator('.axis-line').first().boundingBox()).y);
        await win.keyboard.down('Control');
        await win.mouse.wheel(0, zoom / 4);
        await win.keyboard.up('Control');
        await settle(200);
      }
      const what = `${mode} scale, line at the ${align}, zoom ${zoom}`;
      const s = await strip();
      assert.equal(rowsIn(s), 2, `${what}: two rows in ${JSON.stringify(s)}`);
      const [age, war] = ['Age of Men', 'Great War'].map((era) => s.find((x) => x.era === era));
      assert.ok(war.bottom <= age.y, `${what}: the war stands above the age`);
      const line = await win.locator('.axis-line').first().boundingBox();
      for (const x of s) assert.ok(align === 'bottom' ? x.bottom < line.y - 22 : x.y > line.y + 22, `${what}: beside the numbers`);
      const boxes = await win.locator('.card').evaluateAll((l) => l.map((c) => c.getBoundingClientRect().toJSON()));
      assert.ok(boxes.length >= 9);
      for (const c of boxes) for (const x of s) assert.ok(c.bottom <= x.y || c.top >= x.bottom, `${what}: no card over the strip, ${JSON.stringify([c, x])}`);
      for (const b of await win.locator('.break-label').evaluateAll((l) => l.map((c) => c.getBoundingClientRect().toJSON()))) for (const x of s) assert.ok(b.bottom <= x.y || b.top >= x.bottom || b.right < x.x || b.left > x.right, `${what}: the label of a shortened stretch is free`);
      await win.screenshot({ path: `${shots}/09-${mode}-${align}-${zoom}.png` });
    }
    await win.keyboard.press('f');
    await settle(200);
  }
await choose(win, 'align-middle', 'scale-true');
await win.keyboard.press('f');
await settle(300);
const round = await years();
assert.ok(round.length > 3 && round.every((y) => y % 100 === 0), `round years: ${round}`);
// the age goes on to the left: its name starts where it comes into view
seen = await strip();
const embers = seen.find((s) => s.era === 'Age of Embers');
assert.equal(embers.text, 'Age of Embers');
await win.mouse.move(700, 300);
await win.keyboard.down('Shift');
await win.mouse.wheel(0, embers.x + 200);
await win.keyboard.up('Shift');
await settle(300);
const left = (await win.getByTestId('timeline').boundingBox()).x;
const scrolled = (await strip()).find((s) => s.era === 'Age of Embers');
assert.ok(scrolled.text === 'Age of Embers' && scrolled.textX >= left && scrolled.textX < left + 20, `the name stays in view: ${JSON.stringify(scrolled)}`);
// the war is six years of 3000 here: too narrow for a name, which shows under the pointer
await win.keyboard.press('f');
await settle(300);
const narrow = (await strip()).find((s) => s.era === 'Great War');
assert.deepEqual([narrow.text, narrow.hover], ['', 'Great War']);
assert.ok(narrow.right - narrow.x >= 2, 'and it can be seen');
assert.equal(await win.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-era]')?.getAttribute('data-era'), [(narrow.x + narrow.right) / 2, (narrow.y + narrow.bottom) / 2]), 'Great War');
step('the marks stand at round years; a name stays in view; no card and no label over the strip, wherever the line is');

// 18b. The strip takes the pointer, and is still empty space: a drag that starts on it ends where the button is let go, also when the era has gone from the screen
await choose(win, 'scale-compact');
const placeOf = () => win.locator('.world').evaluate((w) => w.style.transform);
const stuck = []; // every case is tried, so that a failure names all of them
for (const [what, on, button] of [
  ['the left button on an era', 'rect', 'left'],
  ['the left button on its name', 'text', 'left'],
  ['the middle button on an era', 'rect', 'middle'],
  ['a selection box', 'rect', 'box'],
]) {
  await toWar();
  await win.mouse.move(700, 300);
  const war = (await strip()).find((x) => x.era === 'Great War');
  // the name is 6 px from the start of the era
  const from = [war.x + (on === 'text' ? 12 : 3), (war.y + war.bottom) / 2];
  assert.equal(await win.evaluate(([x, y]) => document.elementFromPoint(x, y).tagName, from), on, what);
  const edge = (await win.getByTestId('timeline').boundingBox()).width;
  await win.mouse.move(...from);
  if (button === 'box') await win.keyboard.down('Shift');
  await win.mouse.down({ button: button === 'middle' ? 'middle' : 'left' });
  if (button === 'box') {
    await win.mouse.move(from[0] + 60, from[1] + 60);
    await win.mouse.wheel(0, -edge); // sideways, with Shift
    await win.keyboard.up('Shift');
    await settle(200);
  }
  await win.mouse.move(edge - 12, 300, { steps: 8 });
  if (on === 'text') assert.equal((await strip()).find((x) => x.era === 'Great War').text, '', `${what}: the name has gone`);
  await win.mouse.move(edge + 60, 300, { steps: 4 });
  await settle(100);
  if (!(await strip()).every((x) => x.era !== 'Great War')) stuck.push(`${what}: the era is still there`);
  const far = await placeOf();
  await win.mouse.move(edge + 100, 320, { steps: 2 });
  if (button !== 'box' && (await placeOf()) === far) stuck.push(`${what}: the view does not follow over the panel`);
  await win.mouse.up({ button: button === 'middle' ? 'middle' : 'left' });
  const end = await placeOf();
  await win.mouse.move(600, 300, { steps: 4 });
  await settle(100);
  if ((await placeOf()) !== end) stuck.push(`${what}: the view follows without a button`);
  if (await win.locator('.select-box').count()) stuck.push(`${what}: the box stays`);
  await win.mouse.down();
  await win.mouse.up();
  await settle(100);
}
assert.deepEqual(stuck, []);
// a click, the wheel, the menu and a double-click do what they do on empty space
await toWar();
const onWar = async () => {
  const war = (await strip()).find((x) => x.era === 'Great War');
  return [war.x + 30, (war.y + war.bottom) / 2];
};
await card('The gates close').click();
await win.locator('.card.selected').waitFor();
await win.mouse.click(...(await onWar()));
await settle(200);
assert.equal(await win.locator('.card.selected').count(), 0, 'a click selects nothing');
const wasAt = (await strip()).find((x) => x.era === 'Great War');
await win.mouse.move(...(await onWar()));
await win.mouse.wheel(0, -240);
await settle(300);
assert.notDeepEqual((await strip()).find((x) => x.era === 'Great War'), wasAt, 'the wheel zooms');
await win.mouse.wheel(0, 240);
await settle(300);
await win.mouse.click(...(await onWar()), { button: 'right' });
const menuHere = await win.getByTestId('context-menu').innerText();
await win.keyboard.press('Escape');
await win.mouse.click(600, 200, { button: 'right' });
assert.equal(menuHere, await win.getByTestId('context-menu').innerText(), 'the menu of empty space');
await win.keyboard.press('Escape');
const cards = await win.locator('.card').count();
await win.mouse.dblclick(...(await onWar()));
await settle(300);
assert.equal(await win.locator('.card').count(), cards + 1, 'a double-click adds an entry');
await win.getByRole('button', { name: 'Undo', exact: true }).click();
await settle(300);
assert.equal(await win.locator('.card').count(), cards);
await win.keyboard.press('Escape');
await choose(win, 'scale-true');
await win.keyboard.press('f');
await settle(300);
step('a drag that starts on the strip ends where the button is let go; click, wheel, menu and double-click work there as beside it');

// 19. The tint, and years that must have an era
assert.equal(await win.locator('.era-tint').count(), 0);
await eraSettings();
await editor().getByTestId('cf-era-tint').check();
await editor().getByTestId('cf-era-end').nth(0).selectOption('year');
await editor().getByTestId('cf-era-end-year').first().fill('2500');
await editor().getByTestId('cf-era-end-year').first().press('Enter');
await editor().getByTestId('cf-era-gaps').uncheck();
await settle(200);
assert.match(await editor().getByTestId('cal-checks').innerText(), /The years 2501 to 3000 have no era\./);
await done();
seen = await strip();
assert.equal(seen.filter((s) => s.era === null).length, 1);
const gap = seen.find((s) => s.era === null);
assert.equal(gap.hover, 'No era');
const tints = () => win.locator('[data-testid=era-tint] rect').evaluateAll((l) => l.map((r) => ({ era: r.getAttribute('data-era'), fill: r.getAttribute('fill'), ...r.getBoundingClientRect().toJSON() })));
let tint = await tints();
assert.deepEqual(tint.map((t) => t.era), ['Age of Embers', 'Age of Men', 'Great War', 'Age of Men']);
assert.deepEqual(tint.slice(0, 3).map((t) => t.fill), colors);
const canvasBox = await win.getByTestId('timeline').boundingBox();
assert.ok(tint.every((t) => Math.abs(t.height - canvasBox.height) < 2), 'over the whole height');
assert.ok(Math.abs(tint[0].right - gap.x) < 2 && Math.abs(tint[1].left - gap.right) < 3, 'none where there is no era');
groups = await groupsShown();
assert.ok(groups.includes('without an era') && groups.indexOf('the ember pact') > groups.indexOf('without an era'), `the pact is without an era: ${groups}`);
await win.screenshot({ path: `${shots}/10-tint.png` });
await choose(win, 'align-top');
await settle(300);
const cover = await win.locator('.axis.sticky .axis-cover').boundingBox();
assert.ok(cover.y + cover.height >= Math.max(...(await strip()).map((s) => s.bottom)), 'cards go behind the strip');
assert.equal(await win.locator('.axis.sticky .era-tint rect').count(), 4, 'the tint goes on behind the line');
await choose(win, 'align-middle');
// like the numbers, both stop where cards without a date begin
await card('The gates close').click();
await win.getByRole('button', { name: '+ Next' }).click();
await toWar();
const undated = await win.getByTestId('axis-undated-right').boundingBox();
seen = await strip();
assert.ok(seen.length && seen.every((s) => s.right <= undated.x), `the strip stops at ${undated.x}: ${JSON.stringify(seen)}`);
assert.ok((await tints()).every((t) => t.right <= undated.x));
await win.getByRole('button', { name: 'Undo', exact: true }).click();
await win.keyboard.press('f');
await eraSettings();
await editor().getByTestId('cf-era-strip').uncheck();
await done();
assert.deepEqual(await strip(), []);
assert.equal((await tints()).length, 4);
ald = await aldmoor();
assert.deepEqual([ald.eraStrip, ald.eraTint, ald.eraGaps], [false, true, false]);
step('the tint shows each era in its colour; a stretch without an era is hatched and has a group in the lists; the strip can go');

assert.deepEqual(errors, [], `console errors: ${errors.join('\n')}`);
await app.close();
console.log('E2E CALENDARS PASSED');
