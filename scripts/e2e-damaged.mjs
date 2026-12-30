// End-to-end check: files that can't be read. The project opens without them, says which and why, and never writes to them, whatever is
// done in the app. After they are repaired, everything that belongs to them is back.
// Run with: xvfb-run -a node scripts/e2e-damaged.mjs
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
  win.setDefaultTimeout(10_000);
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
}
const step = (s) => console.log('•', s);
const settle = (ms = 250) => win.waitForTimeout(ms);
const at = (id) => win.getByTestId(id);
const card = (id) => win.locator(`.card[data-entry-id="${id}"]`);
const shot = (name) => win.screenshot({ path: path.join(shots, `${name}.png`) });
const save = async () => {
  await win.keyboard.press('Control+s');
  await settle(700);
};
const said = () => win.locator('.toast.stay span').allInnerTexts();
const menu = async (id) => {
  await at('project-menu').click();
  await at(id).click();
};
const mode = (name) => at(`mode-${name}`).click();

// ---- a project
const dir = path.join(base, 'Story');
const file = (rel) => path.join(dir, ...rel.split('/'));
const when = '2026-01-01T00:00:00.000Z';
const slug = (title) => title.toLowerCase().replace(/ /g, '-');
const people = { siege: ['The siege', 300], wedding: ['The wedding', 200], road: ['The road', null], feast: ['The feast', 250], end: ['The end', 400] };
const entryFile = (id) => `entries/${slug(people[id][0])}--${id}.md`;
const novel = (id, name, contents) => JSON.stringify({ format: 'polychronicon-novel', version: 1, id, name, contents }, null, 2) + '\n';
await fs.mkdir(file('entries'), { recursive: true });
await fs.mkdir(file('novels'));
for (const [id, [title, year]] of Object.entries(people))
  await fs.writeFile(file(entryFile(id)), `---\nid: ${id}\ntitle: ${title}\ntype: scene\ntags:${year ? `\n  - type: year\n    value: "${year}"` : ' []'}\ncreated: ${when}\nupdated: ${when}\n---\nThe café of ${title}.`);
await fs.writeFile(file('novels/book--n1.json'), novel('n1', 'Book', [{ scene: 'siege' }, { scene: 'wedding' }]));
await fs.writeFile(file('novels/another--n2.json'), novel('n2', 'Another', [{ scene: 'end' }, { scene: 'siege' }]));
await fs.writeFile(file('project.json'), JSON.stringify({ format: 'polychronicon-project', version: 3, name: 'Story', view: { workspace: { novel: 'n1', novelScene: 'siege' } } }));
const links = [['wedding', 'siege', 'why'], ['siege', 'road', ''], ['road', 'end', '']].map(([source, target, note], i) => ({ id: `l${i}`, source, target, note }));
await fs.writeFile(file('timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 3, links, manual: { siege: { tDay: 109573, lane: -2 }, road: { tDay: 130000, lane: 1, pinned: true } } }));

const open = async (ready = '[data-testid="project-menu"]') => {
  await launch(dir);
  await at('open-project').click();
  await win.waitForSelector(ready);
  await settle(700);
};
const close = async () => {
  await app.close();
  await fs.access(file('project.json'));
};
/** every file of the project, with its bytes and its time */
const all = async (dirs = ['', 'entries', 'novels', '.trash']) => {
  const out = {};
  for (const d of dirs)
    for (const x of await fs.readdir(file(d), { withFileTypes: true }).catch(() => []))
      if (x.isFile()) out[d ? `${d}/${x.name}` : x.name] = `${(await fs.stat(file(`${d}/${x.name}`))).mtimeMs} ${(await fs.readFile(file(`${d}/${x.name}`))).toString('base64')}`;
  return out;
};
const only = (files, names) => Object.fromEntries(names.map((k) => [k, files[k]]));

// 1. The project as it was, with a place in a novel, open tabs, and a version that was kept
await open('.card');
await card('siege').click();
await at('entry-title').fill('The siege');
await mode('write');
for (const title of ['The siege', 'The wedding']) await win.locator('.entry-list, .writing').getByText(title, { exact: true }).first().click();
await settle();
await mode('novel');
await settle(500);
await at('mode-timeline').click();
await menu('pm-history');
await at('history-keep').click();
await at('history-name').fill('Before');
await at('history-name-ok').click();
await settle(500);
await at('history-close').click();
await save();
await close();
const before = await all();
const parsed = (files, name) => JSON.parse(Buffer.from(files[name].split(' ')[1], 'base64').toString());
const story = parsed(before, 'project.json');
assert.ok(story.view.workspace.panes[0].tabs.includes('siege'), 'the siege is open in a tab');
assert.equal(story.view.workspace.novel, 'n1', 'the book was shown last');

// 2. Three files are damaged, each in another way
const DAMAGED = [entryFile('siege'), entryFile('feast'), 'novels/book--n1.json'];
const real = Object.fromEntries(await Promise.all(DAMAGED.map(async (k) => [k, await fs.readFile(file(k))])));
const old = new Date('2026-02-03T04:05:06Z');
const damage = async (rel, bytes) => {
  await fs.writeFile(file(rel), bytes);
  await fs.utimes(file(rel), old, old);
};
await damage(DAMAGED[0], real[DAMAGED[0]].toString().replace('title: The', 'title: "The'));
await damage(DAMAGED[1], Buffer.from(real[DAMAGED[1]].toString(), 'latin1'));
await damage(DAMAGED[2], real[DAMAGED[2]].subarray(0, 90));
const damaged = await all();
const untouched = async (what) => assert.deepEqual(only(await all(), DAMAGED), only(damaged, DAMAGED), what);

await open('.card');
assert.deepEqual([await card('siege').count(), await card('feast').count(), await card('end').count()], [0, 0, 1]);
const message = await said();
assert.equal(message.length, 1, 'one message');
assert.match(message[0], /without 2 entries and 1 novel, because their files can’t be read: the-feast--feast\.md \(it is not saved as UTF-8.*the-siege--siege\.md \(.*line 3 on: “title: "The siege”\).*book--n1\.json \(it is cut off/);
assert.equal(await at('mistakes-count').innerText(), '3');
await shot('message');
await at('toast-ok').click();
await at('mistakes-btn').click();
assert.deepEqual(await at('mistakes-open').locator('[data-kind="damaged"] b').allInnerTexts(), DAMAGED.slice().sort());
assert.equal(await at('mistakes-list').getByTestId('is-meant').count(), 0, 'it can’t be meant');
await shot('list');
await at('mistake-go').first().click(); // shows the file in its folder, but not in a test
await settle();
await close();
assert.deepEqual(await all(), damaged, 'opening and closing writes nothing');
step('three damaged files: the project opens without them, one message and the list name them with the reason, and no file is written');

// 3. The novel view: another novel is on the page, and the last one shown waits
await open('.card');
assert.equal((await said()).length, 1, 'the message comes at each opening');
await mode('novel');
await settle(700);
assert.match(await win.locator('.writing').innerText(), /Another/);
await shot('novel');
await mode('timeline');
await save();
await untouched('after a look at the novels');
assert.equal(parsed(await all(), 'project.json').view.workspace.novel, 'n1', 'the damaged novel is still the last one shown');

// 4. Work in all sorts of ways: rename, a new entry with the name of a damaged one, delete, undo and redo, a save each time
await card('wedding').click();
await at('entry-title').fill('The siege');
await save();
await untouched('another entry gets the name of a damaged one');
await at('entry-title').fill('The wedding');
await save();
await card('road').click();
await win.keyboard.press('Delete');
await settle();
await save();
await untouched('a neighbour is deleted');
await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
await win.keyboard.press('Control+z');
await settle();
await save();
assert.equal(await card('road').count(), 1);
await untouched('undo');

// 5. The damaged entry is put back from the version history: it gets a name beside the damaged file
await menu('pm-history');
await win.getByText('Before', { exact: true }).click();
await settle(500);
const row = at('history-difference').filter({ hasText: 'The siege' });
assert.match(await row.innerText(), /its file can’t be read now/);
await shot('history');
await row.getByTestId('history-tick').check();
await at('history-restore').click();
await settle(700);
assert.equal(await card('siege').count(), 1);
await save();
await untouched('put back from the history');
const free = 'entries/the-siege (2)--siege.md';
assert.ok((await all())[free], 'it has a free name');
assert.equal(parsed(await all(), 'timeline.json').links.length, 3, 'with its connections, once each');

// a version that is made now can't be restored as a whole
await menu('pm-history');
await at('history-keep').click();
await at('history-name').fill('Damaged');
await at('history-name-ok').click();
await settle(500);
await at('history-close').click();
await card('wedding').click();
await at('entry-title').fill('The marriage');
await save();
await menu('pm-history');
await win.getByText('Damaged', { exact: true }).click();
await settle(500);
assert.match(await at('history-damaged').innerText(), /^The files of the feast and book could not be read when this version was made, so those are not in it\. The whole project can’t go back/);
assert.equal(await at('history-missing').count(), 0);
assert.equal(await at('history-all').isDisabled(), true);
await shot('version');
await at('history-tick').first().check();
await at('history-restore').click();
await settle(700);
assert.match(await card('wedding').innerText(), /The wedding/, 'its entries can be restored');
await close();
await untouched('after closing');
assert.ok(!Object.keys(await all()).some((k) => k.startsWith('.trash/') && /siege--siege|feast|book--n1/.test(k)), 'no damaged file is in .trash');
step('a rename, deleting, undo, the version history and closing never touch a damaged file, and a version with one says why it can’t be restored as a whole');

// 6. Repaired: the writer chooses between the two files of the siege, and everything is there
for (const k of DAMAGED) await fs.writeFile(file(k), real[k]);
await open('.card, [data-testid="conflict-window"]');
if (await at('conflict-window').count()) {
  await at('conflict-keep-1').click();
  await win.waitForSelector('.card');
}
await settle(500);
for (const id of Object.keys(people)) assert.equal(await card(id).count(), 1, id);
assert.deepEqual([await said(), await at('mistakes-btn').count()], [[], 0]);
await save();
await close();
const after = await all();
const [tl, was] = [parsed(after, 'timeline.json'), parsed(before, 'timeline.json')];
const byId = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
assert.deepEqual(byId(tl.links), byId(was.links));
assert.deepEqual([tl.manual.siege, tl.manual.road], [was.manual.siege, was.manual.road]);
assert.deepEqual(tl.manual.siege, { tDay: 109573, lane: -2 });
assert.deepEqual(parsed(after, 'novels/book--n1.json'), JSON.parse(real['novels/book--n1.json']));
const { view: { workspace } } = parsed(after, 'project.json');
assert.deepEqual([workspace.novel, workspace.panes[0].tabs], [story.view.workspace.novel, story.view.workspace.panes[0].tabs]);
step('after the repair the entries, connections, places, tabs and novels are as they were');

// 7. Ten damaged files give one message
for (let i = 0; i < 10; i++) await fs.writeFile(file(`entries/lost-${i}--lost${i}.md`), i % 2 ? '' : '\0'.repeat(200));
await open('.card');
assert.equal((await said()).length, 1);
assert.match((await said())[0], /without 10 entries.*and 7 more/);
assert.equal(await at('mistakes-count').innerText(), '10');
await shot('ten');
await close();
for (let i = 0; i < 10; i++) await fs.rm(file(`entries/lost-${i}--lost${i}.md`));
step('ten damaged files: one message');

// 8. Without its two main files the project stays closed
for (const name of ['project.json', 'timeline.json']) {
  const text = await fs.readFile(file(name));
  await fs.writeFile(file(name), text.subarray(0, 60));
  const now = await all();
  await launch(dir);
  await at('open-project').click();
  await win.waitForSelector('.toast.error');
  assert.match(await win.locator('.toast.error').innerText(), new RegExp(`^${name.replace('.', '\\.')} could not be read\\. It is cut off`));
  assert.equal(await at('open-project').count(), 1);
  await close();
  assert.deepEqual(await all(), now);
  await fs.writeFile(file(name), text);
}
step('project.json or timeline.json that can’t be read keeps the project closed, with its name and the reason');

assert.deepEqual(errors, [], 'no renderer errors');
console.log('E2E DAMAGED PASSED');
