// End-to-end check: the version history. What is kept and when, that saving never waits for it, comparing, and restoring entries, a
// novel and the whole project. Pictures of the windows stay in the folder of the test.
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const step = (s) => console.log('•', s);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
let pid;
process.on('exit', () => {
  try {
    if (pid) process.kill(pid);
  } catch {
    // it has ended
  }
});
await fs.rm(base, { recursive: true, force: true });
async function until(what, check, ms = 8000) {
  let last;
  for (const end = Date.now() + ms; Date.now() < end; await wait(40)) if ((last = await Promise.resolve(check()).catch((e) => String(e).slice(0, 200))) === true) return;
  assert.fail(`waited too long: ${what} (${last})`);
}

// ---- a project: four scenes in a row, a lore entry, and a novel
const dir = path.join(base, 'The Ember Coast');
await fs.mkdir(path.join(dir, 'entries'), { recursive: true });
await fs.mkdir(path.join(dir, 'novels'));
const many = (word) => Array.from({ length: 60 }, (_, i) => `${word}${'abcdefghij'[i % 10]}${'klmnop'[Math.floor(i / 10)]}`).join(' ');
const GATE = `Edith waited at the gate.\n\n${many('gate')} end.`;
const MARKET = `Bread and candles.\n\n${many('market')} end.`;
const entries = {
  gate: ['The gate', 100, 'scene', GATE],
  market: ['The market', null, 'scene', MARKET],
  bells: ['The bells', null, 'scene', 'The bells rang.'],
  storm: ['The storm', 300, 'scene', 'It rained.'],
  pact: ['The Ember Pact', null, 'lore', 'A treaty of six cities.'],
};
const now = '2026-01-01T00:00:00.000Z';
for (const [id, [title, year, type, body]] of Object.entries(entries))
  await fs.writeFile(path.join(dir, 'entries', `${title.toLowerCase().replace(/ /g, '-')}--${id}.md`), `---\nid: ${id}\ntitle: ${JSON.stringify(title)}\ntype: ${type}\ntags:${year ? `\n  - type: year\n    value: "${year}"` : ' []'}\ncreated: ${now}\nupdated: ${now}\n---\n${body}`);
await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify({ format: 'polychronicon-project', version: 2, name: 'The Ember Coast' }));
await fs.writeFile(path.join(dir, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 2, links: [['gate', 'market', 'she runs'], ['market', 'bells', ''], ['bells', 'storm', 'at night']].map(([source, target, note], i) => ({ id: `l${i}`, source, target, note })), manual: {} }));
await fs.writeFile(path.join(dir, 'novels', 'bells--n1.json'), JSON.stringify({ format: 'polychronicon-novel', version: 1, id: 'n1', name: 'Bells', contents: [{ chapter: 'c1', title: 'Morning' }, { scene: 'gate' }, { scene: 'market' }, { chapter: 'c2', title: 'Night' }, { scene: 'bells' }, { scene: 'storm' }] }));

let app, win;
async function start() {
  app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...process.env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: `${dir}-ud` } });
  pid = await app.evaluate(() => process.pid);
  win = await app.firstWindow();
  win.setDefaultTimeout(10_000);
  win.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
  await at('open-project').click();
  await at('project-menu').waitFor();
}
const at = (id) => win.getByTestId(id);
const shot = (name) => win.screenshot({ path: path.join(base, `${name}.png`) });
const toasts = async () => (await win.locator('.toast').allInnerTexts()).join('\n');
const key = (k) => win.keyboard.press(k);
const goTo = async (k) => {
  await key(`Control+${k}`);
  await (k === '1' ? win.locator('.card').first() : k === '2' ? at('entry-list') : at('novel-page')).waitFor();
};
const HISTORY = path.join(dir, '.history');
const inHistory = async (folder) => (await fs.readdir(path.join(HISTORY, folder)).catch(() => [])).filter((x) => !x.endsWith('.tmp')).sort();
/** what the versions say about themselves, the first one first */
const versions = async () => Promise.all((await inHistory('versions')).map(async (x) => JSON.parse((await fs.readFile(path.join(HISTORY, 'versions', x), 'utf8')).split('\n')[0])));
const whys = async () => (await versions()).map((v) => v.name ?? v.why).join(' ');
/** the text of an entry on disk, without its header; null: there is no file */
const text = async (id) => {
  const name = (await fs.readdir(path.join(dir, 'entries'))).find((x) => x.endsWith(`--${id}.md`));
  return name ? (await fs.readFile(path.join(dir, 'entries', name), 'utf8')).replace(/^---[^]*?\n---\n+/, '').replace(/&#32;/g, ' ').trim() : null;
};
const isSaved = () => until('everything is saved', async () => (await win.locator('.save-badge, [data-testid="save-state"]').first().innerText()).trim().startsWith('Saved'));
const card = (title) => win.locator('.card').filter({ has: win.getByText(title, { exact: true }) });
const editor = () => win.locator('[data-testid="editor"]:visible');
const title = () => win.locator('[data-testid="doc-title"]:visible');
const listItem = (title) => at('entry-list').locator('.entry-item').filter({ hasText: title });
/** the app thinks that it is this much later */
const later = (minutes) => win.evaluate((ms) => {
  const real = Date.now.bind(Date);
  Date.now = () => real() + ms;
}, minutes * 60_000);
async function openHistory() {
  await at('project-menu').click();
  await at('pm-history').click();
  await at('history-window').waitFor();
}
const differences = async () => (await at('history-difference').locator('.history-open').allInnerTexts()).map((x) => x.replace(/^[▸▾]\s*/, '').replace(/\s+/g, ' ').trim());
const choose = async (name) => {
  await at('history-version').filter({ hasText: name }).first().click();
  await until('the version is read', async () => (await at('history-shown').innerText()).includes('different now'));
};
/** the line of something that is different */
const row = (title) => at('history-difference').filter({ has: win.locator('.history-open', { hasText: new RegExp(`^[▸▾]\\s*${title}`) }) });
const tick = (title) => row(title).getByTestId('history-tick').check();
const closed = () => at('history-window').waitFor({ state: 'detached' });

// 1. ---- looking around writes nothing
const before = (await fs.readdir(dir)).sort();
await start();
await goTo('2');
await listItem('The gate').click();
await goTo('3');
await goTo('1');
await key('Control+s');
await wait(900);
assert.deepEqual((await fs.readdir(dir)).filter((x) => x === '.history'), [], 'opening and looking around keeps nothing');
assert.deepEqual((await fs.readdir(dir)).sort(), before);
await openHistory();
assert.match(await at('history-list').innerText(), /There is no version yet/);
await key('Escape');
await closed();
step('opening a project and looking around writes nothing, and the window says that there is no version yet');

// 2. ---- a deletion across two scenes that leaves some text in each of them
await goTo('3');
const page = at('novel-page');
/** select on the page from a word to another one */
const select = (from, to) => win.evaluate(([from, to]) => {
  const find = (word) => {
    const walk = document.createTreeWalker(document.querySelector('.novel-prose'), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data.includes(word)) return [n, n.data.indexOf(word)];
    throw new Error(`not on the page: ${word}`);
  };
  const [a, i] = find(from);
  const [b, j] = find(to);
  getSelection().setBaseAndExtent(a, i, b, j + to.length);
}, [from, to]);
/** the cursor behind these words on the page */
const cursorAfter = async (words) => {
  await page.click();
  await win.evaluate((words) => {
    const walk = document.createTreeWalker(document.querySelector('.novel-prose'), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data.includes(words)) return getSelection().collapse(n, n.data.indexOf(words) + words.length);
    throw new Error(`not on the page: ${words}`);
  }, words);
  await wait(150);
};
await page.click();
await select('waited', 'marketck');
await wait(150);
await key('Delete');
await until('the deletion is saved', async () => (await text('gate')) === 'Edith' && !(await text('market')).includes('marketak') || `${await text('gate')} | ${await text('market')}`.slice(0, 300));
assert.ok((await text('market')).startsWith('marketdk'), await text('market'));
await until('the project of before is kept', async () => (await whys()) === 'start');
assert.equal((await fs.readdir(path.join(dir, '.trash')).catch(() => [])).length, 0, 'no entry was emptied, so .trash has no copy');
// something else changes, that has to stay
await cursorAfter('The bells rang.');
await win.keyboard.type(' Then silence.');
await until('it is saved', async () => (await text('bells')) === 'The bells rang. Then silence.');
await openHistory();
await until('the version is read', async () => (await differences()).length === 3);
assert.deepEqual(await differences(), ['The bells changed since', 'The gate changed since', 'The market changed since']);
await row('The gate').getByTestId('history-show').click();
assert.match(await at('history-shown').locator('.conflict-mark').first().innerText(), /waited/);
await tick('The gate');
await tick('The market');
assert.equal(await at('history-restore').innerText(), 'Restore what is ticked (2)');
await shot('restore-two-scenes');
await at('history-restore').click();
await closed();
await until('both texts are back', async () => (await text('gate')) === GATE && (await text('market')) === MARKET);
assert.equal(await text('bells'), 'The bells rang. Then silence.');
await until('the page of the novel shows them', async () => /waited at the gate[^]*marketjp end[^]*Then silence/.test(await page.innerText()));
assert.match(await toasts(), /is back as it was on/);
await until('the present was kept first', async () => (await whys()).split(' ').at(-1) === 'restore');
// the page goes on from there, and does not bring the short texts back
await cursorAfter('marketjp end.');
await win.keyboard.type(' More.');
await until('typing goes on', async () => (await text('market')) === `${MARKET} More.` && (await text('gate')) === GATE);
await isSaved();
step('a deletion across two scenes that left text in both: comparing, restoring both, and nothing else changes');

// 3. ---- every ten minutes, and a name
let kept = (await versions()).length;
await win.keyboard.type(' One.');
await isSaved();
await wait(300);
assert.equal((await versions()).length, kept, 'nothing is kept within the ten minutes');
await later(11);
await win.keyboard.type(' Two.');
await until('a version after ten minutes', async () => (await versions()).length === kept + 1 && (await whys()).endsWith('time'));
await goTo('1');
await openHistory();
await at('history-keep').click();
await win.keyboard.insertText('First draft');
await key('Enter');
await until('the version is there', async () => /First draft/.test(await at('history-version').first().innerText()));
assert.match(await toasts(), /kept as “First draft”/);
await until('nothing is different from now', async () => /Nothing is different now/.test(await at('history-shown').innerText()));
assert.ok(await at('history-all').isDisabled());
await at('history-close').click();
await closed();
step('a version every ten minutes while something changes, and one with a name');

// 4. ---- deleted entries, a novel, a calendar and a tag type
const LONG = 'A title of an entry that is so long that nobody would ever give it to one, but that has to fit in the window all the same';
await card('The market').click();
await key('Delete');
await until('the market is deleted', async () => (await text('market')) === null);
await until('its version', async () => (await whys()).endsWith('before') || (await whys()).endsWith('First draft'));
await card('The storm').click();
await key('n');
await wait(200);
await win.keyboard.insertText(LONG);
await key('Enter');
await until('a new entry', async () => (await fs.readdir(path.join(dir, 'entries'))).length === 5);
await at('project-menu').click();
await at('pm-tag-types').click();
await at('tag-type-new').fill('mood');
await key('Enter');
await at('tag-types').locator('.modal-actions button').last().click();
await goTo('3');
await at('novel-menu').click();
await at('novel-delete').click();
await until('the novel is deleted', async () => (await fs.readdir(path.join(dir, 'novels'))).length === 0);
await openHistory();
await choose('First draft');
const all = await differences();
assert.deepEqual(all.slice(0, 1), ['The market deleted since']);
assert.ok(all.some((x) => x.startsWith('Bells deleted since')) && all.some((x) => x.startsWith('Connections and places')) && all.some((x) => x.startsWith('Name, calendars, tag types')) && all.some((x) => x.startsWith(LONG)), all.join('\n'));
assert.equal(await row(LONG).getByTestId('history-tick').count(), 0, 'what was made since can’t be ticked');
for (const title of ['The market', 'Connections and places', 'Name, calendars', 'Bells']) await row(title).getByTestId('history-show').click();
await wait(100);
await shot('compare');
await tick('The market');
await at('history-restore').click();
await closed();
await until('the entry is back', async () => (await text('market'))?.startsWith(MARKET));
const timeline = async () => JSON.parse(await fs.readFile(path.join(dir, 'timeline.json'), 'utf8')).links.map((l) => `${l.source}>${l.target}${l.note && ` ${l.note}`}`).sort();
await until('with its connections, and without the one that was made in its stead', async () => {
  const links = await timeline();
  return links.includes('gate>market she runs') && links.includes('market>bells') && !links.includes('gate>bells');
});
assert.equal((await fs.readdir(path.join(dir, 'novels'))).length, 0, 'the novel was not ticked');
await openHistory();
await choose('First draft');
await tick('Bells');
await at('history-restore').click();
await until('the novel is back', async () => (await fs.readdir(path.join(dir, 'novels'))).length === 1);
await until('and on the page', async () => /Edith waited[^]*Bread and candles/.test(await page.innerText()));
step('a deleted entry comes back with its connections, and a deleted novel with its scenes');

// 5. ---- one entry, from its menu
await goTo('2');
await listItem('The storm').click();
await editor().click();
await key('Control+End');
await win.keyboard.type(' Then it stopped.');
await title().fill('The big storm');
await key('Tab');
await until('the storm has its new title', async () => (await text('storm')) === 'It rained. Then it stopped.' && (await fs.readdir(path.join(dir, 'entries'))).includes('the-big-storm--storm.md'));
await listItem('The big storm').click({ button: 'right' });
await at('cm-versions').click();
await until('its versions', async () => (await at('history-version').count()) === 1);
assert.match(await at('history-window').innerText(), /Earlier versions of “The big storm”[^]*2 words · The storm/);
assert.match((await at('conflict-detail').allInnerTexts()).join(' '), /The storm.*The big storm/);
await shot('one-entry');
await at('history-restore').click();
await closed();
await until('the text and the title are back', async () => (await text('storm')) === 'It rained.' && (await fs.readdir(path.join(dir, 'entries'))).includes('the-storm--storm.md'));
await until('in the editor too', async () => (await editor().innerText()).trim() === 'It rained.' && (await title().inputValue()) === 'The storm');
await isSaved();
step('one entry goes back to an earlier version, in the open editor too');

// 6. ---- the whole project, and undo
const nowThere = (await fs.readdir(path.join(dir, 'entries'))).length;
await goTo('1');
await openHistory();
await choose('First draft');
await at('history-all').click();
assert.match(await at('history-window').innerText(), /The whole project goes back to[^]*made since goes away[^]*kept as a version first/);
await shot('whole-project');
await at('history-all-cancel').click();
await at('history-all').click();
await at('history-all-ok').click();
await closed();
await until('the new entry is gone', async () => (await fs.readdir(path.join(dir, 'entries'))).length === nowThere - 1);
await openHistory();
await choose('First draft');
assert.match(await at('history-shown').innerText(), /Nothing is different now/);
await key('Escape');
await closed();
await key('Control+z');
await until('undo brings the present back', async () => (await fs.readdir(path.join(dir, 'entries'))).length === nowThere);
await key('Control+y');
await until('and redo the version', async () => (await fs.readdir(path.join(dir, 'entries'))).length === nowThere - 1);
await isSaved();
step('the whole project goes back after a question; undo and redo go along');

// 7. ---- a text that is missing, as after a sync that is not finished
// (the text of “First draft”: the first list has it, and a later text of the same entry is in there too)
const [firstList] = await inHistory('lists');
const stored = path.basename((await fs.readFile(path.join(HISTORY, 'lists', firstList), 'utf8')).split('\n').find((x) => x.includes('the-storm--storm--')));
assert.equal((await inHistory('lists')).length, 1);
await fs.rm(path.join(HISTORY, 'entries', stored));
await goTo('2');
await listItem('The storm').click();
await editor().click();
await key('Control+End');
await win.keyboard.type(' Again.');
await until('the storm is saved', async () => (await text('storm')) === 'It rained. Again.');
await listItem('The bells').click();
await editor().click();
await key('Control+End');
await win.keyboard.type(' And something else is different.');
await until('the bells are saved', async () => (await text('bells')).endsWith('different.'));
await openHistory();
await choose('First draft');
const missing = (await at('history-missing').count()) ? await at('history-missing').innerText() : '';
if (missing) {
  assert.match(missing, /The storm/);
  assert.ok(await at('history-all').isDisabled());
  assert.equal((await differences()).some((x) => x.startsWith('The storm')), false, 'nothing is said about a text that is not known');
}
assert.deepEqual(await differences(), ['The bells changed since']);
await key('Escape');
await closed();
assert.ok(missing, 'the missing text is named');
await listItem('The storm').click();
step('a text that is not there is named, and the whole project can’t go back then');

// 8. ---- a history that can't be written: one message, saving goes on, and nothing is restored
await fs.rename(HISTORY, `${HISTORY}-away`);
await fs.writeFile(HISTORY, 'in the way');
await later(12);
await editor().click();
await key('Control+End');
await win.keyboard.type(' And again.');
await until('the text is saved all the same', async () => (await text('storm')) === 'It rained. Again. And again.');
await until('a message', async () => /The version history of this project could not be written/.test(await toasts()));
await isSaved();
await win.keyboard.type(' Still.');
await until('also the next one', async () => (await text('storm')).endsWith('Still.'));
assert.equal((await toasts()).split('could not be written').length, 2, 'said once');
await at('toast-ok').click();
await openHistory();
await at('history-keep').click();
await win.keyboard.insertText('Not possible');
await key('Enter');
await until('the reason', async () => /The version could not be kept/.test(await toasts()));
await at('history-close').click();
await closed();
await fs.rm(HISTORY);
await fs.rename(`${HISTORY}-away`, HISTORY);
step('when the history can’t be written, there is one message and saving goes on');

// 9. ---- restoring does nothing when the present can't be kept first
await listItem('The bells').click();
await editor().click();
await key('Control+End');
await win.keyboard.type(' Now.');
await until('the bells are saved', async () => (await text('bells')).endsWith('Now.'));
await openHistory();
await choose('First draft');
await tick('The bells');
await fs.rename(path.join(HISTORY, 'versions'), path.join(HISTORY, 'versions-away'));
await fs.writeFile(path.join(HISTORY, 'versions'), 'in the way');
const files = await fs.readdir(path.join(dir, 'entries'));
const was = await Promise.all(files.map((x) => fs.readFile(path.join(dir, 'entries', x), 'utf8')));
await at('history-restore').click();
await until('it is refused', async () => /Nothing was changed, because the present state could not be kept first/.test(await toasts()));
await wait(800);
assert.deepEqual(await Promise.all(files.map((x) => fs.readFile(path.join(dir, 'entries', x), 'utf8'))), was);
await fs.rm(path.join(HISTORY, 'versions'));
await fs.rename(path.join(HISTORY, 'versions-away'), path.join(HISTORY, 'versions'));
await key('Escape');
await closed();
// nor when an editor holds a text that it can't pass on, as in the part `editors` of e2e-sync
await win.evaluate(() => {
  const { replace } = String.prototype;
  window.__mend = () => (String.prototype.replace = replace);
  String.prototype.replace = function (...args) {
    if (args[0]?.source?.startsWith('[`*') && String(this).includes('BREAK')) throw new Error('made for the test');
    return replace.apply(this, args);
  };
});
await editor().click();
await key('Control+End');
await win.keyboard.type(' BREAK');
kept = (await versions()).length;
await openHistory();
await choose('First draft');
await tick('The bells');
await at('history-restore').click();
await until('it is refused', async () => /could not be kept first: “The bells” could not be saved: made for the test/.test(await toasts()));
await key('Escape');
await closed();
assert.equal((await versions()).length, kept);
assert.match(await editor().innerText(), /Now\. BREAK/);
await win.evaluate(() => window.__mend());
await editor().click();
await key('Control+End');
await win.keyboard.type('.');
await until('it is saved after all', async () => (await text('bells')).endsWith('Now. BREAK.'));
step('nothing is restored when the present can’t be kept first, or when an editor holds text that can’t be saved');

// 10. ---- closing right after a deletion: what was there before is in the history, whole
await isSaved();
kept = (await versions()).length;
await listItem('The gate').click();
await editor().click();
await key('Control+a');
await win.keyboard.type('Short.');
await app.close().catch(() => {});
assert.equal(await text('gate'), 'Short.');
assert.ok((await versions()).length > kept); // also the one that could not be written a while ago
assert.equal((await versions()).at(-1).why, 'before');
await start();
await openHistory();
await until('it can be read', async () => (await at('history-difference').count()) > 0);
assert.deepEqual(await differences(), ['The gate changed since']);
await tick('The gate');
await at('history-restore').click();
await until('the text is back', async () => (await text('gate')) === GATE);
step('closing right after a deletion: the project of before is in the history');

// 11. ---- one entry from a time with another main calendar: its date stays in its calendar
await isSaved();
await app.close();
// as after making a second calendar the main one, which names the calendar of the old dates, and then changing the date
const projectFile = path.join(dir, 'project.json');
const project = JSON.parse(await fs.readFile(projectFile, 'utf8'));
const [one] = project.calendars;
await fs.writeFile(projectFile, JSON.stringify({ ...project, calendars: [{ ...one, id: 'two', name: 'Two' }, one] }));
const gateFile = path.join(dir, 'entries', (await fs.readdir(path.join(dir, 'entries'))).find((x) => x.endsWith('--gate.md')));
await fs.writeFile(gateFile, (await fs.readFile(gateFile, 'utf8')).replace('value: "100"', `value: "150"\n    calendar: ${one.id}`));
await start();
await goTo('2');
await listItem('The gate').click({ button: 'right' });
await at('cm-versions').click();
await until('its versions', async () => (await at('history-version').count()) > 0);
const offered = await at('history-version').first().innerText();
await at('history-restore').click();
await closed();
await until('the date of then, in the calendar of then', async () => {
  const file = await fs.readFile(gateFile, 'utf8');
  return (file.includes('value: "100"') && file.includes(`calendar: ${one.id}`)) || file.slice(0, 300);
});
assert.ok(offered.includes(`dates in ${one.name}`), offered);
step('one entry from a time with another main calendar comes back with the date in its calendar');

// 12. ---- the calendar of that date was deleted since: it comes back with the entry, and one undo takes back both
await isSaved();
await app.close();
const calendars = async () => JSON.parse(await fs.readFile(projectFile, 'utf8')).calendars.map((c) => c.id);
const without = JSON.parse(await fs.readFile(projectFile, 'utf8'));
await fs.writeFile(projectFile, JSON.stringify({ ...without, calendars: without.calendars.filter((c) => c.id !== one.id), matches: [] }));
await fs.writeFile(gateFile, (await fs.readFile(gateFile, 'utf8')).replace(`value: "100"\n    calendar: ${one.id}`, 'value: "5"'));
await start();
await goTo('2');
await listItem('The gate').click({ button: 'right' });
await at('cm-versions').click();
await until('its versions', async () => (await at('history-version').count()) > 0);
await at('history-restore').click();
await closed();
await until('the calendar is back, at the end', async () => (await calendars()).join() === `two,${one.id}` || (await calendars()).join());
await until('and the date is written in it', async () => (await fs.readFile(gateFile, 'utf8')).includes(`calendar: ${one.id}`));
assert.ok((await toasts()).includes(`The calendar “${one.name}” came back with it`), await toasts());
await goTo('1');
await key('Control+z');
await until('one undo takes back both', async () => {
  const file = await fs.readFile(gateFile, 'utf8');
  return ((await calendars()).join() === 'two' && file.includes('value: "5"') && !file.includes('calendar:')) || `${await calendars()} ${file.slice(0, 300)}`;
});
step('a calendar that was deleted comes back with an entry that is dated in it, the message says so, and one undo takes back both');

// 13. ---- nothing about the computer is in the versions
const inside = await Promise.all((await fs.readdir(HISTORY, { recursive: true, withFileTypes: true })).filter((x) => x.isFile() && !x.name.endsWith('.tmp')).map((x) => fs.readFile(path.join(x.parentPath, x.name), 'utf8')));
assert.ok(inside.length > 20, `${inside.length} files`);
for (const x of [base, path.resolve(base), JSON.stringify(path.resolve(base)).slice(1, -1), os.homedir(), os.hostname()]) assert.ok(!inside.some((y) => y.toLowerCase().includes(x.toLowerCase())), 'a path or the name of the computer');
step('no version holds a path or the name of the computer');

assert.deepEqual(errors, [], errors.join('\n'));
await app.close();
console.log('E2E HISTORY PASSED');
