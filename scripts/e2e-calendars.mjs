// End-to-end check: several calendars per project, the viewing calendar, matching, the
// calendar editor (templates, wizard, sections, preview, checks) and how calendars relate.
// Run with: xvfb-run -a node scripts/e2e-calendars.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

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
assert.equal(crownAld, '1 Thaw 0');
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
assert.equal(await cardDate('The First Crown'), '1 Thaw 0');
await win.keyboard.press('Control+Shift+C');
await settle(300);
assert.equal(await cardDate('The First Crown'), crownElf);
await win.keyboard.press('Control+Shift+C');
await settle(300);
assert.equal(await cardDate('The First Crown'), '1 Thaw 0');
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
assert.equal(await cardDate('Elven ballad'), '28 Bloom -1');
step(`an entry can be dated in another calendar; the card shows it in the viewing calendar (${await cardDate('Elven ballad')})`);
await settle(1200);
const flight = (await fs.readdir(path.join(projectDir, 'entries'))).find((f) => f.startsWith('elven-ballad'));
const ftext = await fs.readFile(path.join(projectDir, 'entries', flight), 'utf8');
assert.match(ftext, /calendar: c/, 'tags remember their calendar');

// 3b. Record the same moment in a second calendar, and add a time of day
await win.getByTestId('date-add-calendar').click();
await win.getByTestId('date-calendar-1').waitFor();
assert.equal(await win.locator('[data-testid="date-editor"] .warn').count(), 0, 'converted date agrees');
assert.equal(await win.getByTestId('date-year-1').inputValue(), '-1');
await win.locator('[data-testid="date-editor"] button', { hasText: '+ time of day' }).click();
await win.getByTestId('date-hour').fill('21');
await win.getByTestId('date-hour').press('Enter');
await settle(300);
assert.match(await win.getByTestId('date-label').innerText(), /3 Bud Moon 52, 21:00/);
step('“+ date in another calendar” records the converted date; a time of day can be added');
await win.getByTestId('date-day-1').fill('29');
await win.getByTestId('date-day-1').press('Enter');
await settle(300);
assert.match(await win.locator('[data-testid="date-editor"] .warn').innerText(), /1 day later/);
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
// Temple 1/Month 1/1 = Aldmoor year 0 (1 Thaw 0)
const mine = editor().getByTestId('cf-match-mine');
await mine.locator('input').first().fill('1');
await mine.locator('input').first().press('Enter');
const theirs = editor().getByTestId('cf-match-other-date');
await theirs.locator('input').first().fill('0');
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
await second.getByTestId('cf-match-other-date').locator('input').first().fill('0');
await second.getByTestId('cf-match-other-date').locator('input').first().press('Enter');
await settle(200);
assert.match(await second.innerText(), /Disagrees with the other matches by 2 days/);
await second.locator('button[title="Remove this match"]').click();
step('a second match acts as a check and reports a 2-day disagreement');

// 8. Checks block Done; fixing them unblocks it
await editor().getByTestId('cal-section-year').click();
const daysCell = editor().getByTestId('cf-items').locator('tbody tr').first().locator('input.cf-num');
await daysCell.fill('0');
await daysCell.press('Enter');
await settle(200);
assert.match(await editor().getByTestId('cal-checks').innerText(), /has no days/);
assert.equal(await editor().getByTestId('cal-done').isDisabled(), true);
await daysCell.fill('30');
await daysCell.press('Enter');
await settle(200);
assert.equal(await editor().getByTestId('cal-done').isDisabled(), false);
step('a month with no days is reported and blocks Done until fixed');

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
assert.equal(await cardDate('The First Crown'), '1 Thaw 0');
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
assert.equal(await win.getByTestId('date-year').inputValue(), '311');
assert.equal(await win.getByTestId('date-era-year').innerText(), '= 312 AM');
assert.equal(await win.getByTestId('date-era').locator('option').first().innerText(), 'By date (Age of Men)');
const asSaved = await miraFile();
await win.getByTestId('date-year').press('Enter');
await win.getByTestId('date-year').fill('311 ');
await win.getByTestId('date-year').press('Tab');
await settle(1300);
assert.equal(await miraFile(), asSaved, 'a date that was not changed is not written anew');
const miraDate = await cardDate('Mira finds the letter');
await win.getByTestId('date-era').selectOption('Age of Embers');
await settle(1300);
assert.equal(await win.getByTestId('date-era-wrong').innerText(), 'Age of Embers ended in -1.');
assert.equal(await cardDate('Mira finds the letter'), miraDate);
assert.match(await miraFile(), /- type: year\n +value: "311"\n( +calendar: .+\n)? +era: Age of Embers\n/);
assert.doesNotMatch(await miraFile(), /type: era/);
await win.getByTestId('date-era').selectOption('');
await settle(1300);
assert.equal(await win.getByTestId('date-era-wrong').count(), 0);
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
assert.equal(await editor().getByTestId('cf-era-end-now').first().innerText(), 'Ends in -1, when Age of Men begins.');
await editor().getByTestId('cf-year-one').selectOption({ label: 'the first year of Age of Embers' });
await editor().getByTestId('cf-year-one').selectOption('');
await editor().getByTestId('cf-year-one-typed').fill('3');
await editor().getByTestId('cf-year-one-typed').press('Enter');
await editor().getByTestId('cf-year-one-typed').press('Tab');
assert.equal(await editor().getByTestId('cf-era-end-now').first().innerText(), 'Ends in 2998, when Age of Men begins.', 'applied once');
await editor().getByTestId('cf-year-one').selectOption({ label: 'the first year of Age of Embers' });
await editor().getByTestId('cf-era-in-dates').getByText('Era year').click();
await settle(200);
assert.equal(await editor().getByTestId('cf-era-end-now').first().innerText(), 'Ends in 3000, when Age of Men begins.');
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

assert.deepEqual(errors, [], `console errors: ${errors.join('\n')}`);
await app.close();
console.log('E2E CALENDARS PASSED');
