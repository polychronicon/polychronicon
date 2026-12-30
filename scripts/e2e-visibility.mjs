// End-to-end check: hiding cards from the timeline and finding them again in the entry list.
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const projectDir = path.join(base, 'Visibility');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(path.join(base, 'shots'), { recursive: true });
const errors = [];
const launch = async (dir) => {
  const app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...process.env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: path.join(base, 'ud') } });
  const win = await app.firstWindow();
  win.setDefaultTimeout(10_000);
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return { app, win };
};
let { app, win } = await launch(projectDir);
const step = (s) => console.log('•', s);
const settle = (ms = 500) => win.waitForTimeout(ms);
const card = (t) => win.locator('.card', { hasText: t });
const entryFile = async (slug) => {
  const f = (await fs.readdir(path.join(projectDir, 'entries'))).find((x) => x.startsWith(slug));
  return fs.readFile(path.join(projectDir, 'entries', f), 'utf8');
};

await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
const total = await win.locator('.card').count();

// 1. Untick "Show on timeline" for a card in the middle of a chain
await card('The Ember Pact').click();
await win.getByTestId('show-on-timeline').uncheck();
await settle();
assert.equal(await card('The Ember Pact').count(), 0);
assert.equal(await win.locator('.card').count(), total - 1);
assert.ok((await win.getByTestId('bridge').count()) >= 1, 'a dashed bridge keeps the order');
assert.equal(await win.getByTestId('show-on-timeline').isChecked(), false, 'still selected, so it can be undone');
await settle(1200);
assert.match(await entryFile('the-ember-pact'), /^timeline: hidden$/m);
await win.screenshot({ path: `${base}/shots/01-hidden-with-bridge.png` });
step('unticking “Show on timeline” removes the card, bridges its neighbours with a dashed line, and saves “timeline: hidden”');

// 2. The entry list shows it as hidden; the Hidden filter finds it; its tickbox puts it back
assert.match(await win.getByTestId('toggle-entry-list').innerText(), /1 hidden/);
await win.getByTestId('toggle-entry-list').click();
const list = win.getByTestId('timeline-entry-list');
await list.waitFor();
assert.equal(await list.getByTestId('tl-row').count(), total);
await list.getByTestId('tl-filter-hidden').click();
assert.equal(await list.getByTestId('tl-row').count(), 1);
assert.match(await list.getByTestId('tl-row').innerText(), /The Ember Pact/);
await win.screenshot({ path: `${base}/shots/02-entry-list-hidden.png` });
await list.getByTestId('tl-row-toggle').click();
await settle();
assert.equal(await card('The Ember Pact').count(), 1);
assert.equal(await win.getByTestId('bridge').count(), 0);
step('the entry list lists every entry, filters to hidden ones, and its tickbox puts a card back');

// 3. Clicking a row finds the card on the timeline
await list.getByTestId('tl-filter-all').click();
await list.getByTestId('tl-list-search').fill('gates');
assert.equal(await list.getByTestId('tl-row').count(), 1);
await list.getByTestId('tl-row').click();
await settle();
assert.ok((await card('The gates close').getAttribute('class')).includes('selected'));
const box = await card('The gates close').boundingBox();
const canvas = await win.locator('.timeline').boundingBox();
assert.ok(box.x > canvas.x && box.x + box.width < canvas.x + canvas.width, 'scrolled into view');
await list.getByTestId('tl-list-search').fill('');
step('search finds an entry and clicking it centres the card');

// 4. H shortcut and the right-click menu
await card('Mira finds the letter').click();
await win.keyboard.press('h');
await settle();
assert.equal(await card('Mira finds the letter').count(), 0);
await win.keyboard.press('h');
await settle();
assert.equal(await card('Mira finds the letter').count(), 1);
await card('The gates close').click({ button: 'right' });
await win.getByTestId('cm-hide').click();
await settle();
assert.equal(await card('The gates close').count(), 0);
step('H toggles the selected cards; the card menu has “Hide from timeline”');

// 5. Hide a whole group at once, then Ctrl+A selects only what is on the timeline
const groupToggle = list.getByTestId('tl-group-toggle').first();
await groupToggle.click();
await settle();
const left = await win.locator('.card').count();
assert.ok(left < total - 1);
await win.locator('.timeline').click({ position: { x: 300, y: 80 } });
await win.keyboard.press('Control+a');
await settle(200);
assert.equal(await win.locator('.card.selected').count(), left);
await groupToggle.click();
await settle();
step(`“hide all” per group in the list; Ctrl+A selects only the ${left} cards on the timeline`);

// 6. Writing view: "Find on timeline" for a hidden entry opens the list instead
await win.keyboard.press('Control+2');
await win.waitForSelector('[data-testid="entry-list"], .entry-list');
const row = win.locator('.entry-item', { hasText: 'The gates close' }).first();
await row.click({ button: 'right' });
await win.getByTestId('cm-show-timeline').click();
await settle();
assert.equal(await win.getByTestId('show-on-timeline').isChecked(), false);
assert.ok(await list.isVisible());
step('“Find on timeline” on a hidden entry selects it and opens the entry list');

// 7. Reopen: the hidden flag survives
await win.getByTestId('show-on-timeline').check();
await win.keyboard.press('Control+s');
await settle(800);
assert.doesNotMatch(await entryFile('the-gates-close'), /timeline: hidden/);
assert.deepEqual(errors, [], errors.join('\n'));
await app.close();

// 8. A project of version 0.7, with the old name of the app in its files and with “Bible” entries. Looking at it changes no file. The
// first real change writes the new name, the new type and the place of every card: no entry gets lost, and nothing else changes.
const oldDir = path.join(base, 'Old world');
const N = 48;
const pad = (i) => String(i).padStart(2, '0');
const typeOf = (i) => ['scene', 'bible', 'lore', 'bible', 'map', 'scene'][i % 6];
const isHidden = (i) => i % 4 === 1 || i % 10 === 0;
const id = (i) => `e${pad(i)}`;
const oldEntry = (i, type) =>
  `---\nid: ${id(i)}\ntitle: Entry ${pad(i)}\ntype: ${type}\n${i % 3 ? '' : 'category: People\n'}${isHidden(i) ? 'timeline: hidden\n' : ''}${i % 8 === 3 ? 'image: assets/old.png\n' : ''}` +
  `tags:\n  - type: era\n    value: Age of Men\n  - type: year\n    value: "${300 + i}"\n  - type: character\n    value: Entry ${pad((i + 1) % N)}\n    entry: ${id((i + 1) % N)}\n${i % 6 === 1 ? '  - type: alias\n    value: Name ' + pad(i) + '\n' : ''}` +
  `created: 2025-01-01T00:00:00.000Z\nupdated: 2025-02-02T00:00:00.000Z\n${i % 9 ? '' : 'pov: Mira\n'}---\nText of ${pad(i)}, with [a link](entry:${id((i + 7) % N)}) and *more*.\n\nA second paragraph.`;
const json = (x) => JSON.stringify(x, null, 2) + '\n';
/** all files of a project, except the version history */
const filesIn = async (dir) => {
  const out = {};
  for (const f of await fs.readdir(dir, { recursive: true, withFileTypes: true }))
    if (f.isFile() && !f.parentPath.includes('.history')) out[path.relative(dir, path.join(f.parentPath, f.name)).replaceAll('\\', '/')] = await fs.readFile(path.join(f.parentPath, f.name), f.name.endsWith('.png') ? 'latin1' : 'utf8');
  return out;
};
const count = (files, type) => Object.entries(files).filter(([k, v]) => k.startsWith('entries/') && v.split('\n---\n')[0].split('\n').includes(`type: ${type}`)).length;
const fromSample = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
for (const d of ['entries', 'novels', 'assets']) await fs.mkdir(path.join(oldDir, d), { recursive: true });
const put = (f, text) => fs.writeFile(path.join(oldDir, f), text);
await put('assets/old.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
for (let i = 0; i < N; i++) await put(`entries/entry-${pad(i)}--${id(i)}.md`, oldEntry(i, typeOf(i)));
await put('novels/the-book--n1.json', json({ format: 'chronicle-novel', version: 1, id: 'n1', name: 'The book', contents: [{ scene: id(0) }, { scene: id(1) }, { chapter: 'c1', title: 'Two' }, { scene: id(3) }, { scene: id(5) }] }));
await put('timeline.json', json({ format: 'polychronicon-project', // as if a save was cut short after this file
   version: 2, links: Array.from({ length: N - 1 }, (_, i) => ({ id: `k${i}`, source: id(i >> 1), target: id(i + 1), note: i % 5 ? '' : `Because ${i}` })), manual: { [id(1)]: { tDay: 12.5, lane: 2, pinned: true }, [id(3)]: { tDay: 40, lane: -1 } } }));
const oldProject = { ...fromSample, format: 'chronicle-project', version: 2, name: 'Old world', typeDefaults: { bible: { timeline: false }, map: { timeline: false } }, categories: ['People'] };
oldProject.view = { ...fromSample.view, autoLayout: true, scaleMode: 'true', workspace: { ...fromSample.view.workspace, mode: 'write', panes: [{ tabs: [id(1), id(3)], active: id(3) }, ...fromSample.view.workspace.panes.slice(1).map(() => ({ tabs: [], active: null }))], listGroup: 'type', collapsed: ['type:bible', 'type:map'] } };
await put('project.json', json(oldProject));
const then = await filesIn(oldDir);
const had = { all: N, lore: count(then, 'lore'), bible: count(then, 'bible'), hidden: Object.keys(then).filter((k) => count({ [k]: then[k] }, 'bible') && then[k].includes('\ntimeline: hidden\n')).length };
assert.ok(had.lore && had.hidden && had.bible > had.hidden, 'the old project has Lore, and Bible entries that are hidden and shown');

({ app, win } = await launch(oldDir));
await win.getByTestId('open-project').click();
await win.getByTestId('entry-list').waitFor();
await win.evaluate(() => {
  const badge = () => document.querySelector('[data-testid="save-state"]').textContent;
  window.__badge = [badge()];
  new MutationObserver(() => badge() !== window.__badge.at(-1) && window.__badge.push(badge())).observe(document.body, { subtree: true, childList: true, characterData: true });
});
await win.keyboard.press('Control+s');
await settle(900);
const seen = Object.fromEntries((await win.locator('.group-head').allInnerTexts()).map((x) => x.split('\n').map((y) => y.trim()).filter((y) => !/^[▸▾]$/.test(y))).map(([label, n]) => [label.toLowerCase(), parseInt(n, 10)]));
assert.deepEqual(seen, { scenes: count(then, 'scene'), lore: had.lore + had.bible, maps: count(then, 'map') }, 'the list, by type');
assert.deepEqual(await win.getByTestId('tab').evaluateAll((all) => all.map((x) => x.textContent.match(/Entry \d+/)[0])), ['Entry 01', 'Entry 03'], 'the same tabs');
await win.locator('.entry-item', { hasText: 'Entry 02' }).click();
assert.equal(await win.getByTestId('entry-inspector').locator('.segmented .on').first().innerText(), 'Lore');
assert.doesNotMatch(await win.locator('body').innerText(), /bible/i, 'no Bible in Write');
await win.keyboard.press('Control+1');
await win.waitForSelector('.card');
assert.equal(await win.locator('.card').count(), Array.from({ length: N }, (_, i) => i).filter((i) => !isHidden(i)).length, 'the same cards on the timeline');
assert.doesNotMatch(await win.locator('body').innerText(), /bible/i, 'no Bible on the timeline');
await win.keyboard.press('Control+2');
await win.getByTestId('tab').filter({ hasText: 'Entry 02' }).getByRole('button').click();
await win.getByTestId('tab').filter({ hasText: 'Entry 03' }).click();
await win.keyboard.press('Control+3');
await win.locator(`[data-scene="${id(5)}"] > p`).first().click();
await settle(900);
await win.keyboard.press('Control+s');
await settle(900);
assert.deepEqual(await win.evaluate(() => window.__badge), ['Saved'], 'looking around is no unsaved change');
assert.deepEqual(await filesIn(oldDir), then, 'every file is the same after a look at the timeline, the entries and the novel');
await app.close();
assert.deepEqual(await filesIn(oldDir), then, 'and after closing');

({ app, win } = await launch(oldDir));
await win.getByTestId('open-project').click();
await win.getByTestId('entry-list').waitFor(); // in Write, as it was saved
await win.keyboard.press('Control+1');
await win.waitForSelector('.card');
await settle(900);
assert.deepEqual(await filesIn(oldDir), then, 'and after opening it once more');
assert.ok(!(await fs.readdir(oldDir)).includes('.history'), 'nor is there a version yet');
const standing = () => win.$$eval('.card', (els) => els.map((e) => [e.dataset.entryId, e.style.left, e.style.top]).sort());
const stood = await standing();
await win.getByTestId('add-entry').click();
await settle(1500);
const stand = await standing();
assert.deepEqual(stand.filter(([k]) => stood.some(([s]) => s === k)), stood, 'every card stands where it stood');
assert.equal(stand.length, stood.length + 1);
await app.close();
assert.ok((await fs.readdir(oldDir)).includes('.history'), 'there is one after the first change');
const now = await filesIn(oldDir);
const more = Object.keys(now).filter((k) => !(k in then));
assert.ok(more.length === 1 && /^entries\/new-entry--/.test(more[0]), `one file more, and nothing in .trash: ${more}`);
delete now[more[0]];
assert.deepEqual(Object.keys(now), Object.keys(then), 'the same files');
assert.equal(count(now, 'lore'), had.lore + had.bible, 'Lore is the old Lore and the old Bible');
assert.equal(count(now, 'scene') + count(now, 'lore') + count(now, 'map'), had.all, 'every entry has a type');
let changed = 0;
for (const k of Object.keys(then)) {
  if (k === 'project.json') continue;
  if (now[k] !== then[k]) changed++;
  if (k === 'timeline.json') {
    const [a, b] = [JSON.parse(then[k]), JSON.parse(now[k])];
    assert.deepEqual({ ...b, manual: 0 }, { ...a, version: 3, manual: 0 }, 'the same connections');
    assert.deepEqual(b.manual[id(1)], a.manual[id(1)], 'the place by hand of a card that is hidden');
    const placed = Object.keys(b.manual).filter((x) => then[`entries/entry-${x.slice(1)}--${x}.md`]);
    assert.deepEqual(placed.sort(), [...stood.map(([x]) => x), id(1)].sort(), 'and a place for every card that shows');
    continue;
  }
  const [from, to] = k.startsWith('entries/') ? ['\ntype: bible\n', '\ntype: lore\n'] : ['{\n  "format": "chronicle-', '{\n  "format": "polychronicon-'];
  assert.equal(now[k], then[k].replace(from, to), k);
}
assert.equal(changed, had.bible + 2, 'the Bible entries, the novel, and timeline.json');
const { typeDefaults, view, ...rest } = JSON.parse(now['project.json']);
const { typeDefaults: _, view: { autoLayout: __, ...oldView }, ...oldRest } = JSON.parse(then['project.json']);
assert.deepEqual(rest, { ...oldRest, format: 'polychronicon-project', version: 3 });
assert.deepEqual(typeDefaults, { map: { timeline: false } }, 'the old setting for Bible is gone, the others stay');
assert.notEqual(view.pxPerDay, oldView.pxPerDay, 'the scale was fitted to the window at opening');
assert.deepEqual(view, { ...oldView, pxPerDay: view.pxPerDay, workspace: { ...oldView.workspace, mode: 'timeline', collapsed: ['type:map'] } });
assert.doesNotMatch(JSON.stringify(now), /bible/i);

// entries that were copied in an older version
({ app, win } = await launch(oldDir));
await win.getByTestId('open-project').click();
await win.waitForSelector('.card');
await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), JSON.stringify({ format: 'chronicle-clipboard', version: 1, sourceRoot: '/x', links: [], entries: [{ key: 'k0', title: 'From the clipboard', type: 'bible', category: 'People', tags: [{ type: 'character', value: 'Someone' }], body: 'Copied text.', dx: 0, dlane: 0 }] }));
await win.locator('.timeline').click({ position: { x: 30, y: 30 } });
await win.keyboard.press('Control+v');
await card('From the clipboard').first().waitFor();
await win.keyboard.press('Control+s');
await settle(900);
const pasted = Object.entries(await filesIn(oldDir)).find(([k]) => k.includes('from-the-clipboard'))[1];
assert.match(pasted, /\ntype: lore\ncategory: People\n[^]*Someone[^]*Copied text\.$/);
assert.deepEqual(errors, [], errors.join('\n'));
await app.close();
step(`a project of version 0.7 stays the same until the first real change. Then it has the new name: ${had.bible} Bible entries (${had.hidden} hidden) and ${had.lore} Lore entries are now ${count(now, 'lore')} Lore entries, of ${N} in all; nothing else changed in any file, and pasting reads the old type too`);

// 8. The file of an entry is away while the project is opened, changed and saved: a sync that was late
const gapDir = path.join(base, 'Gap');
const open = async (dir = gapDir) => {
  ({ app, win } = await launch(dir));
  await win.getByTestId('open-project').click();
  await win.waitForSelector('.card');
  await settle(1200); // longer than autosave waits
};
const saveAndClose = async (dir = gapDir) => {
  await win.keyboard.press('Control+s');
  await settle(900);
  await app.close();
  return filesIn(dir);
};
const lost = 'Flight from Kessel';
const connections = () => win.getByTestId('entry-inspector').locator('.link-list .linklike').allInnerTexts();
const timelineOf = (files) => JSON.parse(files['timeline.json']);
({ app, win } = await launch(gapDir));
await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await card(lost).dblclick(); // open in a tab
await win.getByTestId('editor').first().waitFor();
await win.getByTitle('Show this entry on the timeline').click(); // which puts the card in the middle
await win.waitForSelector('.card');
await settle();
const at = await card(lost).boundingBox();
await win.mouse.move(at.x + 60, at.y + 20);
await win.mouse.down();
await win.mouse.move(at.x + 90, at.y + 230, { steps: 8 });
await win.mouse.up();
await settle();
await win.getByTestId('entry-inspector').locator('.link-list .ghost').first().click();
await win.getByPlaceholder('Optional').fill('Because of the letter');
const whole = await saveAndClose();
const file = Object.keys(whole).find((k) => k.includes('flight-from-kessel'));
const lostId = file.match(/--(.+)\.md$/)[1];
const spot = timelineOf(whole).manual[lostId];
const own = timelineOf(whole).links.filter((l) => l.source === lostId || l.target === lostId);
assert.ok(spot?.lane > 0, 'it is placed by hand, below the line of years');
assert.deepEqual(own.map((l) => l.note), ['Because of the letter', '']);
assert.ok(whole['project.json'].includes(lostId), 'and open in a tab');

await fs.rename(path.join(gapDir, file), path.join(base, 'away.md'));
const gap = await filesIn(gapDir);
await open();
assert.equal(await card(lost).count(), 0);
assert.equal(await win.locator('[data-link-dot]').count(), timelineOf(whole).links.length - 2, 'and no lines to nothing');
await card('Mira finds the letter').click();
assert.deepEqual(await connections(), ['← The First Crown', '→ Meanwhile, the council']);
assert.deepEqual(await saveAndClose(), gap, 'opening, looking and saving changes no file');

await open();
await card('Meanwhile, the council').click();
await win.keyboard.press('Delete');
await card('The gates close').click();
await win.getByTestId('entry-title').fill('The gates close for good');
const changed8 = await saveAndClose();
assert.ok(Object.keys(changed8).some((k) => k.startsWith('entries/the-gates-close-for-good--')));
await fs.rename(path.join(base, 'away.md'), path.join(gapDir, file));
await open();
await card(lost).click();
assert.deepEqual(await connections(), ['← Mira finds the letter', '→ The gates close for good'], 'its connections are back');
await win.getByTestId('entry-inspector').locator('.link-list .ghost').first().click();
assert.equal(await win.getByPlaceholder('Optional').inputValue(), 'Because of the letter');
const after = await saveAndClose();
assert.deepEqual(timelineOf(after).manual[lostId], spot, 'and its place by hand');
assert.deepEqual(timelineOf(after).links.filter((l) => own.some((o) => o.id === l.id)), own);
assert.ok(!Object.keys(after).some((k) => /^entries\/meanwhile/.test(k)), 'what was deleted stays deleted');

// the file with all connections itself: opening and writing leave its place empty, so that it can still come
await fs.rename(path.join(gapDir, 'timeline.json'), path.join(base, 'away.json'));
const bare = await filesIn(gapDir);
await open();
assert.equal(await win.locator('[data-link-dot]').count(), 0);
assert.deepEqual(await saveAndClose(), bare, 'opening and saving does not write an empty one');
await open();
await win.getByTestId('add-entry').click();
assert.ok(!('timeline.json' in (await saveAndClose())), 'and neither does another change');
await fs.rename(path.join(base, 'away.json'), path.join(gapDir, 'timeline.json'));
await open();
await card(lost).click();
assert.deepEqual(await connections(), ['← Mira finds the letter', '→ The gates close for good']);
await win.getByTestId('entry-inspector').getByRole('button', { name: '+ Next' }).click();
assert.equal(timelineOf(await saveAndClose()).links.length, timelineOf(after).links.length + 1);

// connections that run in a circle, as they can after that: the newest are shown, and the app opens
const tl = timelineOf(after);
tl.links.push({ id: 'back', source: lostId, target: own[0].source, note: '' });
await fs.writeFile(path.join(gapDir, 'timeline.json'), JSON.stringify(tl, null, 2) + '\n');
const circle = await filesIn(gapDir);
await open();
await card(lost).click();
assert.deepEqual(await connections(), ['→ The gates close for good', '→ Mira finds the letter']);
assert.deepEqual(await saveAndClose(), circle, 'the older one stays in the file');
assert.deepEqual(errors, [], errors.join('\n'));
step('with the file of an entry away, nothing shows of it and nothing is lost: once the file is back, so are its connections, its note and its place by hand. The same for the file with all connections');

// 9. The file is there, but with nothing in it, as a sync that is not done or a crash can leave it
const emptyDir = path.join(base, 'Empty');
const realFile = path.join(emptyDir, file);
const inTrash = async () => (await fs.readdir(path.join(emptyDir, '.trash')).catch(() => [])).map((x) => x.replace(/^[\dTZ-]+?Z--/, ''));
const retitle = async (from, to) => {
  await card(from).click();
  await win.getByTestId('entry-title').fill(to);
  await win.keyboard.press('Control+s');
  await settle(900);
};
for (const [k, text] of Object.entries(whole)) {
  await fs.mkdir(path.dirname(path.join(emptyDir, k)), { recursive: true });
  await fs.writeFile(path.join(emptyDir, k), text);
}
for (const text of ['', '\0'.repeat(500), whole[file].slice(0, 40)]) {
  await fs.writeFile(realFile, text);
  await open(emptyDir);
  assert.equal(await card(lost).count(), 0);
  assert.equal(await card('Untitled').count(), 0);
  assert.deepEqual(await saveAndClose(emptyDir), { ...whole, [file]: text }, 'opening and saving changes no file');
}
await fs.writeFile(realFile, '');
await open(emptyDir);
await retitle('The gates close', 'The gates close for good');
assert.equal(await fs.readFile(realFile, 'utf8'), '', 'a save leaves the empty file alone');
await fs.writeFile(realFile, whole[file]); // the real one comes while the project is open
await retitle('The gates close for good', 'The gates close at last');
assert.equal((await saveAndClose(emptyDir))[file], whole[file], 'and does not touch the real one');
assert.deepEqual((await inTrash()).map((x) => x.split('--')[0]), ['the-gates-close', 'the-gates-close-for-good'], 'only the old names of what was renamed');
await open(emptyDir);
await card(lost).click();
assert.deepEqual(await connections(), ['← Mira finds the letter', '→ The gates close at last']);
const back9 = await saveAndClose(emptyDir);
assert.deepEqual(timelineOf(back9), timelineOf(whole));

// a folder in which the app made an "Untitled" of the empty file, before it knew better
const madeName = `untitled--${lostId}.md`;
const madeFile = path.join(emptyDir, 'entries', madeName);
const made = `---\nid: ${lostId}\ntitle: Untitled\ntype: scene\ntags: []\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\n`;
await fs.writeFile(madeFile, made);
await open(emptyDir);
assert.deepEqual([await card(lost).count(), await card('Untitled').count()], [1, 0], 'the file with the text is shown');
const outsideTrash = (files) => Object.fromEntries(Object.entries(files).filter(([k]) => !k.startsWith('.trash/')));
assert.deepEqual(outsideTrash(await saveAndClose(emptyDir)), outsideTrash(back9));
assert.ok((await inTrash()).includes(madeName), 'the empty one is in .trash');
// the same, but the real file comes while the empty one is open, and that gets its name
await fs.rm(realFile);
await fs.writeFile(madeFile, made);
await open(emptyDir);
await fs.writeFile(realFile, whole[file]);
await retitle('Untitled', lost);
await win.getByTestId('conflict-window').waitFor(); // it is a question then
await win.getByTestId('conflict-keep-2').click();
await win.getByTestId('conflict-window').waitFor({ state: 'detached' });
assert.equal((await saveAndClose(emptyDir))[file], whole[file], 'the real one is kept as it is');

// without the text of these files there is nothing to open
for (const [k, message] of [['timeline.json', 'timeline.json could not be read'], ['project.json', 'project.json could not be read']]) {
  const text = await fs.readFile(path.join(emptyDir, k), 'utf8');
  await fs.writeFile(path.join(emptyDir, k), '');
  const had = await filesIn(emptyDir);
  ({ app, win } = await launch(emptyDir));
  await win.getByTestId('open-project').click();
  await win.getByText(message).waitFor();
  await settle(900);
  await app.close();
  assert.deepEqual(await filesIn(emptyDir), had, 'nothing is written');
  await fs.writeFile(path.join(emptyDir, k), text);
}
assert.deepEqual(errors, [], errors.join('\n'));
step('an entry file that is empty, or cut off in its header, counts as missing and is left alone, also when the real one comes while the project is open. An empty "Untitled" never wins from the real file, and an empty project file is not written');

// 10. More than one file of an entry, as sync programs leave them: the writer chooses before the project opens
const versionsDir = path.join(base, 'Versions');
const placeOfLost = async () => timelineOf(await filesIn(versionsDir)).manual[lostId];
const body = (f) => f.split('\n---\n').slice(1).join('\n---\n');
const version = (text, day) => whole[file].slice(0, whole[file].lastIndexOf('\n---\n') + 5).replace(/updated: .*/, `updated: 2026-12-${day}T10:00:00.000Z`) + text;
const [newer, older] = [version('The NEWER text.\n', 24), version('The older text.\n', 20)];
const stem = file.slice(0, -3);
const sync = `${stem}.sync-conflict-20261226-101500-ABCDEFG.md`;
const [dropbox, onedrive, windows] = [`${stem} (Someone's conflicted copy 2026-12-26).md`, `${stem}-LAPTOP.md`, `${stem} - Copy.md`];
const folder = async (files) => {
  await fs.rm(versionsDir, { recursive: true, force: true });
  for (const [k, text] of Object.entries({ ...whole, ...files })) {
    await fs.mkdir(path.dirname(path.join(versionsDir, k)), { recursive: true });
    await fs.writeFile(path.join(versionsDir, k), text);
  }
  return filesIn(versionsDir);
};
const asked = win_ => win_.getByTestId('conflict-window');
const openAsked = async () => {
  await win.getByTestId('open-project').click();
  await asked(win).waitFor();
};
const opened = async () => {
  await win.waitForSelector('.card');
  await win.getByTestId('save-state').getByText('Saved', { exact: true }).waitFor();
};
const closeIt = async () => {
  await win.getByTestId('project-menu').click();
  await win.getByTestId('close-project').click();
  await win.getByTestId('open-project').waitFor();
};
/** the texts of the entry in a folder, and those in .trash */
const texts = async () => {
  const files = await filesIn(versionsDir);
  const of = (start) => Object.keys(files).filter((k) => k.startsWith(start) && k.includes(lostId)).map((k) => body(files[k]).trim()).sort();
  return { entries: of('entries/'), trash: of('.trash/') };
};
({ app, win } = await launch(versionsDir));
for (const [k, choose, entries, trash] of [
  [sync, 'keep-1', ['The NEWER text.'], ['The older text.']],
  [dropbox, 'keep-1', ['The NEWER text.'], ['The older text.']],
  [windows, 'keep-2', ['The older text.'], ['The NEWER text.', 'The older text.']], // the second one is there as the file that it was
  [sync, 'keep-2', ['The older text.'], ['The NEWER text.', 'The older text.']],
]) {
  const had = await folder({ [file]: newer, [k]: older });
  await openAsked();
  assert.match(await win.getByTestId('conflict-version').first().innerText(), /^Version 1\s*newer\s*Changed 24 December 2026/);
  assert.match(await win.getByTestId('conflict-version').last().innerText(), /^Version 2\s*Changed 20 December 2026/);
  assert.equal(await win.locator('.conflict-mark').allInnerTexts().then((x) => x.join()), 'NEWER,older');
  assert.equal(await win.evaluate(() => document.activeElement.dataset.testid), 'conflict-window', 'no button has the focus');
  await win.keyboard.press('Enter');
  await win.keyboard.press('Space');
  await settle(700);
  assert.deepEqual(await filesIn(versionsDir), had, 'nothing is changed before the answer');
  await win.keyboard.press('Escape');
  await win.getByTestId('open-project').waitFor();
  await settle(700);
  assert.ok(await win.getByTestId('open-project').isVisible());
  assert.deepEqual(await filesIn(versionsDir), had, 'and nothing after Cancel');
  await openAsked();
  await win.getByTestId(`conflict-${choose}`).click();
  await opened();
  assert.deepEqual(await texts(), { entries, trash }, `${k}, ${choose}`);
  await card(lost).click();
  assert.deepEqual(await connections(), ['← Mira finds the letter', '→ The gates close']);
  assert.deepEqual(await placeOfLost(), timelineOf(whole).manual[lostId], 'its place by hand');
  await closeIt();
}

// both are kept: the first one keeps its connections and its place, the other is an entry of its own
await folder({ [file]: newer, [onedrive]: older });
await openAsked();
await win.getByTestId('conflict-keep-all').click();
await opened();
await card(`${lost} (copy)`).click();
assert.deepEqual(await connections(), []);
await win.locator('.card').filter({ hasText: lost }).filter({ hasNotText: '(copy)' }).click();
assert.deepEqual(await connections(), ['← Mira finds the letter', '→ The gates close']);
await closeIt();
const both = await filesIn(versionsDir);
const copied = Object.keys(both).find((k) => k.startsWith('entries/flight-from-kessel-copy--'));
assert.deepEqual([body(both[copied]), body(both[file])], ['The older text.\n', 'The NEWER text.\n']);
assert.equal(Object.keys(both).filter((k) => k.startsWith('entries/')).length, Object.keys(whole).filter((k) => k.startsWith('entries/')).length + 1);
await win.getByTestId('open-project').click();
await opened(); // and it asks nothing the next time
await closeIt();
assert.deepEqual(await filesIn(versionsDir), both);

// three files of one entry, and two of another one, of which only the details differ
const gates = Object.keys(whole).find((k) => k.includes('the-gates-close'));
const third = version('A third text.\n', 22);
const many = await folder({ [file]: newer, [sync]: older, [dropbox]: third, [gates.replace('.md', '-LAPTOP.md')]: whole[gates].replace('type: scene', 'type: lore\ncategory: Drafts') });
await openAsked();
const [one, two] = ['There are 3 versions of “Flight from Kessel”', 'There are 2 versions of “The gates close”'];
await win.getByText(one).waitFor();
assert.equal(await win.getByTestId('conflict-count').innerText(), '1 of 2');
assert.equal(await win.getByTestId('conflict-version').count(), 3);
await win.getByTestId('conflict-keep-all').click();
await win.getByText(two).waitFor();
assert.deepEqual(await win.getByTestId('conflict-detail').allInnerTexts().then((x) => x.map((t) => t.replace(/\s+/g, ' ').trim())), ['Type Scene', 'Type Lore', 'Category none', 'Category Drafts']);
await win.getByTestId('conflict-same-text').waitFor();
await settle(700);
assert.deepEqual(await filesIn(versionsDir), many, 'the first answer alone changes nothing');
await win.getByTestId('conflict-cancel').click();
await win.getByTestId('open-project').waitFor();
await settle(700);
assert.deepEqual(await filesIn(versionsDir), many, 'and is forgotten after Cancel');
await openAsked();
await win.getByTestId('conflict-keep-all').click();
await win.getByText(two).waitFor();
await win.getByTestId('conflict-keep-2').click();
await opened();
const titles = await win.locator('.card').allInnerTexts();
for (const t of [`${lost} (copy)`, `${lost} (copy 2)`]) assert.ok(titles.some((x) => x.includes(t)), t);
await closeIt();
const settled10 = await filesIn(versionsDir);
assert.match(settled10[gates], /\ntype: lore\ncategory: Drafts\n/);
assert.deepEqual(Object.keys(settled10).filter((k) => k.startsWith('entries/flight')).map((k) => body(settled10[k])).sort(), ['A third text.\n', 'The NEWER text.\n', 'The older text.\n']);

// the same file twice is no question, and a file with nothing in it neither
for (const text of [newer, newer.replace(/updated: .*/, 'updated: 2026-12-25T00:00:00.000Z')]) {
  await folder({ [file]: newer, [sync]: text, [onedrive]: '' });
  await win.getByTestId('open-project').click();
  await opened();
  await closeIt();
  const now10 = await filesIn(versionsDir);
  assert.deepEqual([now10[file], now10[sync], now10[onedrive]], [newer, undefined, '']);
}

// a project of version 0.7, which stays as it is until the first real change: an answer is one. Autosave is off here.
await win.getByTestId('open-project').click();
await opened();
await win.getByTestId('settings-btn').click();
await win.getByTestId('autosave-off').click();
await win.getByTestId('settings-btn').click();
await closeIt();
const oldName = (text) => text.replace('"polychronicon-project"', '"chronicle-project"').replace('"polychronicon"', '"chronicle"');
const old10 = await folder({ 'project.json': oldName(whole['project.json']), [file]: newer, [sync]: older });
assert.notEqual(old10['project.json'], whole['project.json']);
await openAsked();
await win.getByTestId('conflict-cancel').click();
await settle(700);
assert.deepEqual(await filesIn(versionsDir), old10);
await openAsked();
await win.getByTestId('conflict-keep-1').click();
await opened();
assert.deepEqual(await texts(), { entries: ['The NEWER text.'], trash: ['The older text.'] });
assert.ok(!(await filesIn(versionsDir))['project.json'].includes('"chronicle'), 'and the project has the new name');
await closeIt();

// 11. A name that differs only in capitals is the same file, and a byte order mark is no text
const capitals = 'entries/' + path.basename(file)[0].toUpperCase() + path.basename(file).slice(1);
const { [file]: _own, ...others } = whole;
for (const [k, text] of [[capitals, newer], [file, '\uFEFF' + newer]]) {
  await folder({});
  await fs.rm(path.join(versionsDir, file));
  await fs.writeFile(path.join(versionsDir, k), text);
  for (let i = 0; i < 2; i++) {
    await win.getByTestId('open-project').click();
    await win.waitForSelector('.card');
    await win.keyboard.press('Control+s');
    await opened();
    await settle(700);
    await card(lost).click();
    assert.deepEqual(await connections(), ['← Mira finds the letter', '→ The gates close']);
    assert.deepEqual(await placeOfLost(), timelineOf(whole).manual[lostId]);
    assert.equal(await card('Untitled').count(), 0);
    await closeIt();
  }
  const files = await filesIn(versionsDir);
  const mine = Object.keys(files).filter((x) => x.toLowerCase() === file.toLowerCase());
  assert.deepEqual(mine.map((x) => files[x]), [newer], k);
  assert.deepEqual(Object.keys(files).filter((x) => x.startsWith('.trash/')), []);
  assert.equal(Object.keys(files).length, Object.keys(others).length + 1);
}

// closing the app while the window is open is the same as Cancel
const unanswered = await folder({ [file]: newer, [sync]: older });
await openAsked();
const ended = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await ended;
assert.deepEqual(await filesIn(versionsDir), unanswered);
assert.deepEqual(errors, [], errors.join('\n'));
step('two or three files of one entry, with the names that Syncthing, Dropbox, OneDrive and Windows give: the writer chooses before anything is written, Cancel changes nothing, and no text is lost. Capitals in a file name and a byte order mark do no harm');
console.log('E2E VISIBILITY PASSED');
