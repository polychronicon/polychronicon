// End-to-end check: novels. Steps 1 to 5: a novel file is read when the project opens, stays as it is when something else
// is saved, follows the deletion of an entry, and is never overwritten when it can't be read. From step 6: the novel view.
// From step 23: adding scenes, and the timeline order of the lists and the export.
// E2E_PART=text,screen runs only those parts of the view (always with steps 1 to 5), E2E_SEED=12 other random actions,
// E2E_SHOTS=<folder> keeps pictures, and E2E_MEASURE=1 shows the speed without judging it.
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const projectDir = path.join(base, 'Novels');
await fs.rm(base, { recursive: true, force: true });
const app = await electron.launch({
  args: ['.', '--no-sandbox'],
  env: { ...process.env, POLYCHRONICON_TEST_DIR: projectDir, POLYCHRONICON_USER_DATA: path.join(base, 'ud') },
});
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
// a check that fails often has its cause in one of these
process.on('exit', (code) => code && errors.length && console.log(errors.join('\n')));
const step = (s) => console.log('•', s);
win.setDefaultTimeout(10_000);

const novelsDir = path.join(projectDir, 'novels');
const read = (name) => fs.readFile(path.join(novelsDir, name), 'utf8');
const novelNames = async () => (await fs.readdir(novelsDir)).sort();
const entryNames = () => fs.readdir(path.join(projectDir, 'entries'));
const idOf = async (slug) => (await entryNames()).find((f) => f.startsWith(slug)).match(/--(.+)\.md$/)[1];
/** wait for a result instead of a fixed time: saving takes longer on a busy computer */
async function until(what, check) {
  for (const end = Date.now() + 8000; Date.now() < end; await win.waitForTimeout(100)) if (await check().catch(() => false)) return;
  if (process.env.E2E_SHOTS) await win.screenshot({ path: path.join(process.env.E2E_SHOTS, 'failed.png') });
  assert.fail(`waited too long: ${what}`);
}
const closeProject = async () => {
  await win.getByTestId('project-menu').click();
  await win.getByTestId('close-project').click();
  await win.getByTestId('open-project').waitFor();
};
const open = async () => {
  await win.getByTestId('open-project').click();
  await win.waitForSelector('.card');
};

// 1. A project without novels gets no novels folder
await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await closeProject();
assert.ok(!(await fs.readdir(projectDir)).includes('novels'));
step('a project without novels has no novels folder');

// 2. A novel, also with a scene whose file is missing, stays byte for byte the same when something else is saved
const [crown, mira, gates] = [await idOf('the-first-crown'), await idOf('mira-finds'), await idOf('the-gates-close')];
const novel = (id, name, contents) => JSON.stringify({ format: 'polychronicon-novel', version: 1, id, name, contents }, null, 2) + '\n';
const files = {
  'the-thorned-crown--n1.json': novel('n1', 'The Thorned Crown', [{ scene: crown }, { chapter: 'c1', title: 'The flight' }, { scene: 'not-here' }, { scene: mira }, { scene: gates }]),
  'short-version--n2.json': novel('n2', 'Short version', [{ scene: mira }]),
};
await fs.mkdir(novelsDir);
for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(novelsDir, name), text);
const written = async () => Promise.all(Object.keys(files).map(async (n) => (await fs.stat(path.join(novelsDir, n))).mtimeMs));
const before = await written();
const asBefore = async () => {
  assert.deepEqual(await novelNames(), Object.keys(files).sort());
  for (const [name, text] of Object.entries(files)) assert.equal(await read(name), text, name);
};
await open();
await win.locator('.card', { hasText: 'The First Crown' }).first().click();
await win.getByTestId('entry-title').fill('The Second Crown');
await win.getByTestId('entry-title').press('Tab');
await until('the new title is saved', async () => (await entryNames()).some((f) => f.startsWith('the-second-crown')));
await closeProject();
await asBefore();
assert.deepEqual(await written(), before, 'the novel files were not written again');
step('a novel stays byte for byte the same when the project is opened, changed and saved');

// 3. Deleting an entry on the timeline takes it out of both novels, and undo puts it back
await open();
await win.locator('.card', { hasText: 'Mira finds the letter' }).first().click();
await win.keyboard.press('Delete');
await until('the entry leaves both novels', async () => !(await read('the-thorned-crown--n1.json')).includes(mira) && !(await read('short-version--n2.json')).includes(mira));
assert.deepEqual(JSON.parse(await read('the-thorned-crown--n1.json')).contents, [{ scene: crown }, { chapter: 'c1', title: 'The flight' }, { scene: 'not-here' }, { scene: gates }]);
await win.keyboard.press('Control+z');
await until('undo puts it back', async () => (await read('short-version--n2.json')) === files['short-version--n2.json']);
await closeProject();
await asBefore();
step('deleting an entry takes it out of both novels; one undo restores them exactly');

// 4. A novel file copied by hand becomes a novel of its own
await fs.copyFile(path.join(novelsDir, 'short-version--n2.json'), path.join(novelsDir, 'short-version--n2 - Copy.json'));
await open();
await until('the copy gets its own file', async () => !(await novelNames()).includes('short-version--n2 - Copy.json'));
await closeProject();
const added = (await novelNames()).filter((n) => !(n in files));
assert.equal(added.length, 1);
const copy = JSON.parse(await read(added[0]));
assert.ok(copy.id !== 'n2' && added[0] === `short-version--${copy.id}.json`);
assert.deepEqual(copy.contents, [{ scene: mira }]);
assert.ok((await fs.readdir(path.join(projectDir, '.trash'))).some((f) => f.endsWith('--short-version--n2 - Copy.json')));
await fs.rm(path.join(novelsDir, added[0]));
await asBefore();
step('a novel file copied by hand gets its own id and file');

// 5. A novel file that can't be read: the project opens without it, the message names the file, and the file is left alone, also when it is moved out
const broken = files['the-thorned-crown--n1.json'].slice(0, 90);
await fs.writeFile(path.join(novelsDir, 'the-thorned-crown--n1.json'), broken);
await open();
await win.getByTestId('toasts').getByText('The project opened without a novel: the file novels/the-thorned-crown--n1.json can’t be read. It is cut off').waitFor();
await closeProject();
assert.deepEqual((await novelNames()).sort(), ['short-version--n2.json', 'the-thorned-crown--n1.json']);
assert.equal(await read('the-thorned-crown--n1.json'), broken);
await fs.rename(path.join(novelsDir, 'the-thorned-crown--n1.json'), path.join(base, 'moved out.json'));
await open();
await closeProject();
assert.deepEqual(await novelNames(), ['short-version--n2.json']);
step('a novel that can’t be read does not keep the project closed and is left alone, and it can be moved out');

// ---------------------------------------------------------------- the view

const page = win.getByTestId('novel-page');
const toasts = win.getByTestId('toasts');
const undo = () => win.keyboard.press('Control+z');
const redo = () => win.keyboard.press('Control+Shift+z');
const allTitles = { m: 'The market', l: 'The letter', f: 'The flight', p: 'Years before', r: 'After the rain', t: 'The old tower' };
const day = (year, month, d) => `tags:\n  - type: era\n    value: Age of Men\n  - type: year\n    value: "${year}"\n  - type: month\n    value: ${month}\n  - type: day\n    value: "${d}"\n`;
const texts = {
  p: ['Long ago there was a crown.'],
  l: ['The [letter](entry:f) was old.', 'It named the [old tower](entry:t) twice.'],
  m: ['The market was loud. Nobody saw her go.', 'She ran.'],
  f: ['The flight began at dawn.', 'Rain hid the road.'],
  r: ['After the rain came silence.'],
  t: ['A tower of black stone.'],
};
const dates = { p: day(300, 'Thaw', 1), l: day(312, 'Frost', 1), m: day(312, 'Frost', 5), f: day(312, 'Frost', 9) };
const book = [{ scene: 'p' }, { scene: 'l' }, { chapter: 'c1', title: 'The road' }, { scene: 'm' }, { scene: 'f' }, { chapter: 'c2', title: 'The end' }, { scene: 'r' }];
const short = [{ scene: 'm' }, { scene: 'r' }];
/** `made`: when; null = the file does not say */
const entry = (id, title, type, tags, body, made = '2026-01-01T00:00:00.000Z') => `---\nid: ${id}\ntitle: ${title}\ntype: ${type}\n${tags}${made ? `created: ${made}\n` : ''}updated: 2026-01-01T00:00:00.000Z\n---\n${body}`;
const slug = (s) => s.toLowerCase().replace(/ /g, '-');

/** E2E_PART=borders,text runs only those parts of the checks below, so several can run at the same time */
let ran = false;
const part = (name) => {
  const run = !process.env.E2E_PART || process.env.E2E_PART.split(',').includes(name);
  ran ||= run;
  return run;
};

const footerWords = async () => Number((await win.getByTestId('novel-footer').innerText()).match(/([\d,. ]+) words/)[1].replace(/\D/g, ''));

const story = {
  titles: allTitles,
  lore: ['t'],
  tags: dates,
  links: [
    { id: 'k1', source: 'l', target: 'm', note: 'She goes to sell the letter.' },
    { id: 'k2', source: 'm', target: 'f', note: 'The guards come.' },
  ],
};

/** close what is open, write a small project with these novels by hand, and open it in the novel view */
async function fresh(novels = { 'Book one': book, 'Short version': short }, { titles, lore = [], tags = {}, links = [], made = {} } = story) {
  if (await win.getByTestId('project-menu').isVisible()) await closeProject();
  const settings = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
  for (const dir of ['entries', 'novels', '.trash']) await fs.rm(path.join(projectDir, dir), { recursive: true, force: true });
  for (const dir of ['entries', 'novels']) await fs.mkdir(path.join(projectDir, dir));
  for (const [id, title] of Object.entries(titles))
    await fs.writeFile(path.join(projectDir, 'entries', `${slug(title)}--${id}.md`), entry(id, title, lore.includes(id) ? 'lore' : 'scene', tags[id] ?? '', (texts[id] ?? [`${title}.`]).join('\n\n'), made[id]));
  let n = 0;
  for (const [name, contents] of Object.entries(novels)) await fs.writeFile(path.join(novelsDir, `${slug(name)}--n${++n}.json`), novel(`n${n}`, name, contents));
  await fs.writeFile(path.join(projectDir, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 2, links, positions: {} }, null, 2) + '\n');
  delete settings.view?.workspace;
  await fs.writeFile(path.join(projectDir, 'project.json'), JSON.stringify(settings, null, 2) + '\n');
  await open();
  await win.keyboard.press('Control+3');
  await win.waitForFunction(() => document.querySelector('.novel-prose') || document.querySelector('.novel-none'));
}

/** open the project again, which was left in the novel view */
const reopen = async () => {
  await win.getByTestId('open-project').click();
  await page.waitFor();
};

/** the page as text, one line for each item: "# title" for a chapter, "id: paragraph | paragraph" for a scene */
const lines = () =>
  page.evaluate((el) =>
    [...el.children].map((n) => {
      const text = (x) => [...x.childNodes].map((c) => (c.nodeType === 3 ? c.data : text(c))).join('');
      if (n.tagName === 'H2') return `# ${text(n)}`;
      return `${n.dataset.scene}: ${[...n.children].filter((c) => !c.classList.contains('scene-border')).map(text).join(' | ')}`;
    }),
  );
const asWritten = (contents) => contents.map((x) => (x.scene ? `${x.scene}: ${texts[x.scene].map((t) => t.replace(/\[(.+?)\]\(.*?\)/g, '$1')).join(' | ')}` : `# ${x.title}`));
const start = asWritten(book);
const shows = async (expected, what) => assert.deepEqual(await lines(), expected, what);

const fileOf = async (id) => (await entryNames()).find((f) => f.endsWith(`--${id}.md`));
const raw = async (id) => fs.readFile(path.join(projectDir, 'entries', await fileOf(id)), 'utf8');
const body = async (id) => (await raw(id)).split(/^---\n/m).slice(2).join('---\n').trim();
const listOf = async (id) => JSON.parse(await read((await novelNames()).find((f) => f.endsWith(`--${id}.json`)))).contents;
const timeline = async () => JSON.parse(await fs.readFile(path.join(projectDir, 'timeline.json'), 'utf8'));
const save = async () => {
  await win.keyboard.press('Control+s');
  await until('everything is saved', async () => (await win.getByTestId('save-state').innerText()) === 'Saved');
};
/** the files say the same as the page */
async function saved(expected, novelId = 'n1') {
  await save();
  const contents = await listOf(novelId);
  const now = [];
  for (const x of contents) now.push(x.scene ? `${x.scene}: ${(await body(x.scene)).replace(/\[(.+?)\]\(entry:.*?\)/g, '$1').replace(/&#32;/g, ' ').split('\n\n').join(' | ')}` : `# ${x.title}`);
  assert.deepEqual(now, expected, 'the files');
}

/** Select on the page: from just before `from` to just after `to`. A place is [scene id or chapter title, words in it]. */
async function select(from, to = null) {
  await page.evaluate((el, [from, to]) => {
    const spot = ([item, words], after) => {
      const box = el.querySelector(`[data-scene="${item}"]`) ?? [...el.querySelectorAll(':scope > h2')].find((h) => h.textContent === item);
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const at = walk.currentNode.parentElement.closest('.scene-border') ? -1 : walk.currentNode.data.indexOf(words);
        if (at >= 0) return [walk.currentNode, at + (after ? words.length : 0)];
      }
      if (words) throw new Error(`not on the page: ${words}`);
      return [box.querySelector('p') ?? box, 0]; // an empty scene or title
    };
    el.focus();
    const a = spot(from, false);
    getSelection().setBaseAndExtent(...a, ...(to ? spot(to, true) : a));
  }, [from, to]);
  await win.waitForTimeout(40);
}
const cursorAfter = async (item, words) => {
  await select([item, words], [item, words]);
  await win.keyboard.press('ArrowRight');
  // the editor takes over the cursor a moment after the key, on a busy computer later than the next step
  await until(`the cursor is after ${words}`, () =>
    page.evaluate((el, words) => {
      const { empty, $head } = el.editor.state.selection;
      return empty && $head.parent.textContent.slice(0, $head.parentOffset).endsWith(words);
    }, words));
};
/** send a cut, copy or paste to the page directly, so the clipboard of the computer stays as it is */
const clip = (type, data = {}) =>
  page.evaluate((el, [type, data]) => {
    const clipboardData = new DataTransfer();
    for (const [k, v] of Object.entries(data)) clipboardData.setData(k, v);
    const target = getSelection().focusNode;
    (target.nodeType === 1 ? target : target.parentElement).dispatchEvent(new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true }));
    return Object.fromEntries(['text/plain', 'text/html'].map((k) => [k, clipboardData.getData(k)]));
  }, [type, data]);
/** drag the selected text (or, with `data`, text from elsewhere) to just before `to` */
const drag = (to, data = null) =>
  page.evaluate((el, [[item, words], data]) => {
    const dataTransfer = new DataTransfer();
    const send = (node, type, at) => node.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true, clientX: at.left + 1, clientY: at.top + at.height / 2 }));
    const range = getSelection().getRangeAt(0);
    if (data) for (const [k, v] of Object.entries(data)) dataTransfer.setData(k, v);
    else send(range.startContainer.parentElement, 'dragstart', range.getClientRects()[0]);
    const box = el.querySelector(`[data-scene="${item}"]`) ?? [...el.querySelectorAll(':scope > h2')].find((h) => h.textContent === item);
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const at = walk.currentNode.data.indexOf(words);
      if (at < 0 || walk.currentNode.parentElement.closest('.scene-border')) continue;
      const spot = document.createRange();
      spot.setStart(walk.currentNode, at);
      spot.setEnd(walk.currentNode, at + 1);
      send(walk.currentNode.parentElement, 'drop', spot.getClientRects()[0]);
      if (!data) send(walk.currentNode.parentElement, 'dragend', spot.getClientRects()[0]);
      return;
    }
    throw new Error(`not on the page: ${words}`);
  }, [to, data]);

const sceneRow = (title) => win.getByTestId('novel-scene-row').filter({ hasText: title });
const chapterRow = (title) => win.getByTestId('novel-chapter-row').filter({ hasText: title });
const fromMenu = async (where, item) => {
  await where.click({ button: 'right' });
  await win.getByTestId(item).click();
};
const paragraphOf = (id) => page.locator(`[data-scene="${id}"] > p`).first();
const novelMenu = async (item) => {
  await win.getByTestId('novel-menu').click();
  await win.getByTestId(item).click();
};
const name = async (text) => {
  await win.getByTestId('prompt-input').fill(text);
  await win.getByTestId('prompt-ok').click();
};

/** the cursor or selection of the page, also while the focus is somewhere else */
const place = () => page.evaluate((el) => JSON.stringify(el.editor.state.selection));

if (part('commands')) {
  // 6. Every row of "Commands", each undone and redone on the page, with the files as the page shows them
  await fresh();
  await shows(start, 'the page as it opens');
  assert.equal(await page.evaluate((el) => document.activeElement === el), true, 'the page can be typed in at once');
  /** do something, compare the page and the files, undo it, and check that everything is as it was */
  async function command(what, act, expected, more = async () => {}) {
    const entriesBefore = await entryNames();
    const linksBefore = (await timeline()).links;
    await act();
    const now = await lines();
    const left = await place();
    const ids = now.filter((x) => !x.startsWith('#')).map((x) => x.split(':')[0]);
    const made = ids.find((x) => !(x in allTitles));
    const wanted = expected.map((x) => x.replace(/^new:/, `${made}:`));
    assert.deepEqual(now, wanted, what);
    await saved(wanted);
    await more(made);
    await undo();
    await shows(start, `${what}, undone`);
    const was = await place();
    await saved(start);
    assert.deepEqual((await entryNames()).sort(), entriesBefore.sort(), `${what}, undone: the entries`);
    assert.deepEqual((await timeline()).links, linksBefore, `${what}, undone: the connections`);
    await redo();
    await shows(wanted, `${what}, redone`);
    assert.equal(await place(), left, `${what}, redone: the cursor`);
    await saved(wanted);
    await undo();
    await shows(start, `${what}, undone again`);
    assert.equal(await place(), was, `${what}, undone again: the cursor`);
    await saved(start);
  }
  const at = (i, ...items) => [...start.slice(0, i), ...items, ...start.slice(i)];
  await save();
  await cursorAfter('l', 'old');
  await command('+ Scene', () => win.getByTestId('novel-new-scene').click(), at(2, 'new: '), async (id) => {
    assert.match(await raw(id), /title: New scene\ntype: scene\n/);
    assert.equal(await win.getByTestId('entry-title').inputValue(), 'New scene');
  });
  await cursorAfter('l', 'old');
  await command('Ctrl+Shift+Enter', () => win.keyboard.press('Control+Shift+Enter'), at(2, 'new: '));
  await cursorAfter('The road', 'The road');
  await command('a new scene from a chapter title', () => win.keyboard.press('Control+Shift+Enter'), at(3, 'new: '));
  await command('a new scene from a right-click on the page', () => fromMenu(paragraphOf('m'), 'cm-new-scene'), at(4, 'new: '));
  await command('a new scene from a scene in the panel', () => fromMenu(sceneRow('Years before'), 'cm-new-scene'), at(1, 'new: '));
  await command('a new scene from a chapter in the panel', () => fromMenu(chapterRow('The end'), 'cm-new-scene'), at(6, 'new: '));
  await command('+ Chapter', () => win.getByTestId('novel-new-chapter').click(), at(7, '# New chapter'));
  await command('a chapter from the page', () => fromMenu(paragraphOf('l'), 'cm-start-chapter'), at(1, '# New chapter'));
  await command('a chapter from the panel', () => fromMenu(sceneRow('The flight'), 'cm-start-chapter'), at(4, '# New chapter'));
  await command('a chapter gets another title', async () => {
    await page.locator('h2', { hasText: 'The road' }).click();
    await win.keyboard.press('End');
    await win.keyboard.type(' north');
  }, start.map((x) => (x === '# The road' ? '# The road north' : x)));
  await command('a chapter is removed', () => fromMenu(chapterRow('The road'), 'cm-remove-chapter'), start.filter((x) => x !== '# The road'));
  await command('a scene is taken out on the page', () => fromMenu(paragraphOf('f'), 'cm-take-out'), start.filter((x) => !x.startsWith('f:')));
  await toasts.getByText('“The flight” taken out of the novel').first().waitFor();
  await command('a scene is taken out in the panel', () => fromMenu(sceneRow('Years before'), 'cm-take-out'), start.slice(1), async () => {
    // journey 5: only this novel changes
    assert.equal(await raw('p'), entry('p', 'Years before', 'scene', dates.p, texts.p[0]));
    assert.deepEqual(await listOf('n2'), short);
  });
  step('every command of the novel view changes the page and the files, and one undo takes it back');

  // 7. Journey 3, and moving a chapter with its scenes
  const half = async (row, part) => ({ targetPosition: { x: 40, y: (await row.boundingBox()).height * part } });
  await command('a scene is dragged to fourth place', async () => sceneRow('Years before').dragTo(sceneRow('The market'), await half(sceneRow('The market'), 0.8)), [...start.slice(1, 4), start[0], ...start.slice(4)], async () => {
    assert.equal(await raw('p'), entry('p', 'Years before', 'scene', dates.p, texts.p[0]), 'its entry and date');
    assert.equal((await timeline()).links.length, 2);
  });
  await command('a scene is dragged to the start', async () => sceneRow('After the rain').dragTo(sceneRow('Years before'), await half(sceneRow('Years before'), 0.2)), [start[6], ...start.slice(0, 6)]);
  await command('a chapter is dragged to the end', async () => chapterRow('The road').dragTo(sceneRow('After the rain'), await half(sceneRow('After the rain'), 0.8)), [start[0], start[1], start[5], start[6], ...start.slice(2, 5)]);
  await command('a chapter is dragged into the middle of another', async () => chapterRow('The end').dragTo(sceneRow('The letter'), await half(sceneRow('The letter'), 0.2)), [start[0], start[1], start[5], start[6], ...start.slice(2, 5)]);
  // the empty space below the last row
  const below = async () => ({ targetPosition: { x: 40, y: (await win.getByTestId('novel-panel').boundingBox()).height - 30 } });
  await command('a scene is dropped below the last row', async () => sceneRow('Years before').dragTo(win.getByTestId('novel-panel'), await below()), [...start.slice(1), start[0]]);
  await command('a chapter is dropped below the last row', async () => chapterRow('The road').dragTo(win.getByTestId('novel-panel'), await below()), [start[0], start[1], start[5], start[6], ...start.slice(2, 5)]);
  step('a dragged scene keeps its date and connections; a dragged chapter takes its scenes along; below the last row, both go last');

  // 8. Journey 6: split a scene that is in two novels
  await select(['m', 'Nobody']);
  await command('a scene is split', async () => {
    await page.evaluate(() => {
      const r = getSelection().getRangeAt(0).getBoundingClientRect();
      window.spot = { x: r.left, y: r.top + r.height / 2 };
    });
    const spot = await win.evaluate(() => window.spot);
    await win.mouse.click(spot.x, spot.y, { button: 'right' });
    await win.getByTestId('cm-split-scene').click();
  }, [...start.slice(0, 3), 'm: The market was loud. ', 'new: Nobody saw her go. | She ran.', ...start.slice(4)], async (id) => {
    const text = await raw(id);
    assert.match(text, /title: The market \(2\)\ntype: scene\n/);
    assert.ok(text.includes(dates.m), 'the second half has the same date');
    assert.deepEqual(await listOf('n2'), [{ scene: 'm' }, { scene: id }, { scene: 'r' }]);
    const { links } = await timeline();
    assert.deepEqual(links.map((l) => [l.source, l.target, l.note]).sort(), [['l', 'm', 'She goes to sell the letter.'], ['m', id, ''], [id, 'f', 'The guards come.']].sort());
  });
  assert.deepEqual(await listOf('n2'), short, 'the other novel after the undo');
  step('a split scene is in both novels and on the timeline; one undo rejoins the text and the connections with their notes');

  // 8b. The cursor after many undos and redos, in a low window that shows only a part of the page
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 420));
  const cursorShown = () => page.evaluate((el) => {
    const caret = el.editor.view.coordsAtPos(el.editor.state.selection.head);
    const box = el.closest('.pane-scroll').getBoundingClientRect();
    return caret.top >= box.top && caret.bottom <= box.bottom;
  });
  const details = win.getByTestId('entry-title');
  /** what the change is, where the writer goes for it, the entry that the details panel shows there, and the change itself */
  const changes = [
    ['typing', () => cursorAfter('l', 'was'), 'The letter', () => win.keyboard.type(' very')],
    ['a new scene', async () => {}, 'The letter', () => win.keyboard.press('Control+Shift+Enter')],
    ['typing in it', async () => {}, 'New scene', () => win.keyboard.type('Between the two.')],
    ['deleting over a border', () => select(['m', 'She ran'], ['f', 'began']), 'The flight', () => win.keyboard.press('Delete')],
    ['bold', () => select(['r', 'rain'], ['r', 'silence']), 'After the rain', () => win.keyboard.press('Control+b')],
    ['taking out in the panel', async () => {}, 'After the rain', () => fromMenu(sceneRow('Years before'), 'cm-take-out')],
    ['pasting', () => cursorAfter('f', 'Rain hid'), 'The flight', () => clip('paste', { 'text/plain': ' first\n\nsecond' })],
    ['a chapter', async () => {}, 'The flight', () => win.getByTestId('novel-new-chapter').click()],
  ];
  const track = [];
  for (const [what, go, title, act] of changes) {
    await go();
    const before = { text: await lines(), cursor: await place(), title };
    assert.equal(await details.inputValue(), title, what);
    await act();
    await win.waitForTimeout(600); // longer than the pause that starts another undo step
    track.push({ what, before, after: { text: await lines(), cursor: await place(), title: await details.inputValue() } });
  }
  for (const click of [false, true]) {
    for (const back of [true, false, true, false])
      for (const [i, t] of (back ? [...track].reverse() : track).entries()) {
        const what = `${t.what}, ${back ? 'undone' : 'redone'}${click ? ' after a click elsewhere' : ''}`;
        if (click) await page.locator(i % 2 ? 'h2' : '[data-scene="r"] > p').first().click();
        await page.evaluate((el, end) => void (el.closest('.pane-scroll').scrollTop = end ? 1e6 : 0), i % 2);
        await (back ? undo() : redo());
        assert.deepEqual({ text: await lines(), cursor: await place(), title: await details.inputValue() }, back ? t.before : t.after, what);
        await until(`the page shows the cursor: ${what}`, cursorShown);
      }
  }
  // what is typed next goes there, on the page and in the file
  for (const _ of track) await undo();
  await redo();
  await redo();
  await undo();
  await win.keyboard.type(' and torn');
  const torn = start.map((x) => x.replace('letter was old', 'letter was very and torn old'));
  await shows(torn, 'typed after undo, redo and undo');
  await saved(torn);
  await undo();
  await undo();
  await saved(start);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900));
  step(`the cursor after ${track.length} kinds of changes, undone and redone again and again, also after a click elsewhere: where it was, and in view`);
}

if (part('borders')) {
  // 9. Journey 2, and every other way to edit across a border
  await fresh();
  const cut = (left, right) => start.map((x) => (x.startsWith('m:') ? `m: ${left}` : x.startsWith('f:') ? `f: ${right}` : x));
  const crossing = () => select(['m', ' Nobody'], ['f', 'The flight began']);
  /** an edit across the border between "The market" and "The flight", its files, and one undo for both scenes */
  async function across(what, act, left, right) {
    await crossing();
    await act();
    await shows(cut(left, right), what);
    await saved(cut(left, right));
    await undo();
    await shows(start, `${what}, undone`);
    await saved(start);
  }
  await across('typing', () => win.keyboard.type(' She was gone.'), 'The market was loud. She was gone.', ' at dawn. | Rain hid the road.');
  await across('Backspace', () => win.keyboard.press('Backspace'), 'The market was loud.', ' at dawn. | Rain hid the road.');
  await across('Delete', () => win.keyboard.press('Delete'), 'The market was loud.', ' at dawn. | Rain hid the road.');
  await across('cut', async () => assert.equal((await clip('cut'))['text/plain'].replace(/\s+/g, ' ').trim(), 'Nobody saw her go. She ran. The flight began'), 'The market was loud.', ' at dawn. | Rain hid the road.');
  await across('paste', () => clip('paste', { 'text/plain': ' Gone.' }), 'The market was loud. Gone.', ' at dawn. | Rain hid the road.');
  await across('Enter', () => win.keyboard.press('Enter'), 'The market was loud. | ', ' at dawn. | Rain hid the road.').catch(async (e) => {
    // an empty last line is not kept in the file
    if (!/the files/.test(e.message)) throw e;
    await undo();
    await shows(start);
    await saved(start);
  });
  await across('a dragged text', () => drag(['f', 'road']), 'The market was loud.', ' at dawn. | Rain hid the  Nobody saw her go. | She ran. | The flight beganroad.');
  const cdp = await win.context().newCDPSession(win);
  await across('an input method', async () => {
    for (const text of ['n', 'ni', 'nih']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await cdp.send('Input.insertText', { text: '你好' });
    await win.waitForTimeout(100);
  }, 'The market was loud.你好', ' at dawn. | Rain hid the road.');
  step('typing, deleting, cutting, pasting, dragging and an input method across a border: both scenes stay apart, one undo restores both');

  // 10. At a border, and other places where scenes could join
  await select(['f', 'The flight']);
  await win.keyboard.press('Backspace');
  await shows(start, 'Backspace at the start of a scene');
  await cursorAfter('m', 'She ran.');
  await win.keyboard.press('Delete');
  await shows(start, 'Delete at the end of a scene');
  await cursorAfter('The road', 'The road');
  await win.keyboard.press('Delete');
  await shows(start, 'Delete at the end of a chapter title');
  await win.keyboard.press('Enter');
  await win.keyboard.type('Then ');
  await shows(start.map((x) => x.replace('m: ', 'm: Then ')), 'Enter in a title goes to the text below');
  await undo();
  await clip('paste', { 'text/html': '<p>one</p><p>two</p>' });
  await shows(start.map((x) => x.replace('m: The', 'm: one | twoThe')), 'a paste inside a scene works as in Write');
  await undo();
  await select(['l', 'It named'], ['The road', 'The']);
  await clip('paste', { 'text/plain': 'He read it.' });
  await shows(['p: Long ago there was a crown.', 'l: The letter was old. | He read it.', ...start.slice(2)], 'a chapter title in the selection stays as it is');
  await undo();
  await select(['p', 'there']);
  await drag(['p', 'crown'], { 'text/plain': 'golden ' });
  await shows(start.map((x) => x.replace('a crown', 'a golden crown')), 'text dropped from elsewhere');
  await undo();
  await shows(start);
  await select(['m', 'The market'], ['f', 'road.']);
  await win.getByTestId('format-bar').getByTitle('Bulleted list').click();
  assert.deepEqual(await page.evaluate((el) => [...el.querySelectorAll('ul')].map((x) => x.closest('section').dataset.scene)), ['m', 'f'], 'a list in each scene');
  await undo();
  await shows(start);
  assert.equal(await page.locator('ul').count(), 0);
  await saved(start);
  step('nothing joins two scenes: Backspace and Delete at a border, titles in a selection, dropped text, lists over two scenes');

  // 11. The panel has the focus: nothing is deleted, and undo goes to the page
  await sceneRow('The market').click();
  assert.equal(await win.getByTestId('entry-title').inputValue(), 'The market');
  for (const key of ['Delete', 'Backspace', 'Control+x', 'n', 'b', 'p', 'h', 'f', 'Enter', 'Control+d', 'Control+a']) await win.keyboard.press(key);
  await win.waitForTimeout(200);
  await shows(start, 'keys in the panel');
  assert.equal((await entryNames()).length, 6);
  assert.ok(await page.isVisible(), 'still the novel view');
  await cursorAfter('r', 'silence');
  await win.keyboard.type(' again');
  await sceneRow('The market').click();
  await win.keyboard.press('Control+z');
  await shows(start, 'Ctrl+Z in the panel');
  await win.keyboard.press('Control+y');
  assert.match((await lines())[6], /silence again/);
  await win.keyboard.press('Control+z');
  await saved(start);
  assert.deepEqual((await timeline()).links.length, 2);
  step('with the focus in the panel, Delete, Ctrl+X and the timeline’s keys do nothing, and undo and redo go to the page');
}

if (part('text')) {
  // 12. Create, rename, delete and choose a novel
  await fresh();
  await novelMenu('novel-create');
  await name('Another book');
  await win.getByTestId('novel-first-scene').waitFor();
  assert.equal(await win.getByTestId('novel-menu').innerText().then((t) => t.replace(/\s*▾/, '')), 'Another book');
  await save();
  assert.equal((await novelNames()).length, 3);
  await novelMenu('novel-rename');
  await name('A better name');
  await until('the file follows the new name', async () => (await novelNames()).some((f) => f.startsWith('a-better-name--')) && (await novelNames()).length === 3);
  await novelMenu('novel-delete');
  await toasts.getByText('“A better name” deleted').waitFor();
  await until('the file goes to .trash', async () => (await novelNames()).length === 2 && (await fs.readdir(path.join(projectDir, '.trash'))).some((f) => f.includes('a-better-name')));
  await shows(start, 'the first novel by name is shown');
  await win.keyboard.press('Control+1');
  await win.waitForSelector('.card');
  await win.keyboard.press('Control+z');
  await until('undo in the Timeline brings it back', async () => (await novelNames()).some((f) => f.startsWith('a-better-name--')));
  await win.keyboard.press('Control+3');
  await shows(start, 'the novel that was open last');
  await novelMenu('novel-choose-0');
  await win.getByTestId('novel-first-scene').waitFor();
  await novelMenu('novel-choose-2');
  await shows(asWritten(short), 'another novel');
  await novelMenu('novel-choose-1');
  await shows(start);
  step('a novel can be created, renamed, deleted and chosen; undo in the Timeline brings a deleted one back');

  // 13. Journey 7, from a project without novels
  await fresh({});
  await win.keyboard.press('Control+Shift+f');
  assert.equal(await win.locator('.focus-mode').count(), 0, 'no focus mode without a novel');
  await win.getByTestId('create-novel').click();
  await name('First try');
  await win.getByTestId('novel-first-scene').waitFor();
  await win.keyboard.type('x');
  await toasts.getByText('That isn’t possible here').waitFor();
  await shows([], 'letters outside a scene');
  await win.getByTestId('novel-new-chapter').click();
  await win.keyboard.type('Dawn');
  await win.getByTestId('novel-first-scene').click();
  await win.keyboard.type('The sun rose over nothing.');
  const [, written1] = await lines();
  const first = written1.split(':')[0];
  await shows(['# Dawn', `${first}: The sun rose over nothing.`]);
  await fromMenu(chapterRow('Dawn'), 'cm-remove-chapter');
  await shows([`${first}: The sun rose over nothing.`]);
  await save();
  assert.equal(await body(first), 'The sun rose over nothing.');
  assert.deepEqual(JSON.parse(await read((await novelNames())[0])).contents, [{ scene: first }]);
  assert.ok((await timeline()).links.every((l) => l.source !== first && l.target !== first), 'a loose card');
  await win.keyboard.press('Control+1');
  await win.locator('.card', { hasText: 'New scene' }).waitFor();
  step('from nothing: a novel, a chapter and a scene; the scene stays when the chapter goes');

  // 14. Text typed just before the view is left, or the project is closed
  await fresh();
  for (const [key, back] of [['Control+1', 'the Timeline'], ['Control+2', 'Write']]) {
    await cursorAfter('r', 'silence');
    await win.keyboard.type('!');
    await win.keyboard.press(key);
    await win.keyboard.press('Control+3');
    assert.match((await lines())[6], /silence!+\./, `typed before going to ${back}`);
  }
  await cursorAfter('r', 'silence');
  await win.keyboard.type(' and closed');
  await closeProject();
  assert.equal(await body('r'), 'After the rain came silence and closed!!.');
  // from one view into the other, both ways, with the same scene open in both
  await reopen();
  await cursorAfter('r', 'silence');
  await win.getByTestId('open-writing').click();
  const writer = win.getByTestId('editor').first();
  await writer.click();
  await win.waitForTimeout(300); // Write puts the cursor at the end when it opens an entry
  await win.keyboard.press('Control+Home');
  await win.keyboard.type('Late: ');
  await win.keyboard.press('Control+3');
  await page.waitFor();
  assert.match((await lines())[6], /^r: Late: After/, 'typed in Write');
  await cursorAfter('r', 'silence');
  await win.keyboard.type(' (novel)');
  await win.keyboard.press('Control+2');
  assert.match(await writer.innerText(), /^Late: .*silence \(novel\)/, 'typed in the novel');
  await save();
  assert.equal(await body('r'), 'Late: After the rain came silence (novel) and closed!!.');
  // typing, and at once a command: two steps in the project's history
  await win.keyboard.press('Control+3');
  await cursorAfter('r', 'Late');
  await win.keyboard.type('r');
  await win.keyboard.press('Control+Shift+Enter');
  await save();
  assert.equal((await entryNames()).length, 7);
  await win.keyboard.press('Control+1');
  await win.keyboard.press('Control+z');
  await until('one undo in the Timeline takes back the new scene', async () => (await entryNames()).length === 6);
  assert.match(await body('r'), /^Later: /, 'and only that');
  step('text typed just before leaving the view, closing the project or a command is kept, and is a step of its own');

  // 15. A split is redone after the first half got a later date
  await fresh();
  const dateWindow = win.getByTestId('date-window');
  const splitMarket = async () => {
    await select(['m', 'Nobody']);
    const spot = await page.evaluate(() => {
      const r = getSelection().getRangeAt(0).getBoundingClientRect();
      return { x: r.left, y: r.top + r.height / 2 };
    });
    await win.mouse.click(spot.x, spot.y, { button: 'right' });
    await win.getByTestId('cm-split-scene').click();
  };
  const setDay = async (box, value) => {
    await box.getByTestId('date-day').fill(value);
    await box.getByTestId('date-day').press('Enter');
  };
  const dayIn = (text) => text.match(/type: day\n    value: "(\d+)"/)?.[1];
  await splitMarket();
  const secondId = (await lines())[4].split(':')[0];
  await undo();
  await setDay(win.getByTestId('entry-inspector'), '7');
  await until('the first half has a later date', async () => dayIn(await raw('m')) === '7');
  await page.focus();
  await redo();
  await dateWindow.waitFor();
  const asked = await dateWindow.innerText();
  assert.match(asked, /“The market \(2\)”/);
  assert.match(asked, /5 Frost 3312/, 'its own date');
  assert.match(asked, /7 Frost 3312/, 'the date of the first half');
  assert.match(asked, /no longer fits\. That is earlier than “The market”/, 'why');
  if (process.env.E2E_SHOTS) await win.screenshot({ path: path.join(process.env.E2E_SHOTS, 'date-window.png') });
  await win.keyboard.press('Escape');
  await win.mouse.click(8, 8);
  await win.keyboard.press('Control+1');
  await win.keyboard.press('Control+z');
  await win.keyboard.type('typed beside the window');
  assert.ok(await dateWindow.isVisible(), 'the window stays');
  await setDay(dateWindow, '6');
  await win.getByTestId('date-window-ok').click();
  assert.ok(await dateWindow.isVisible(), 'a date that does not fit is not taken');
  await win.keyboard.press('Control+s');
  await until('until then it has the date of the first half', async () => dayIn(await raw(secondId)) === '7');
  await dateWindow.getByTestId('date-day').fill('8');
  await win.getByTestId('date-window-ok').click();
  await dateWindow.waitFor({ state: 'detached' });
  await save();
  assert.equal(dayIn(await raw(secondId)), '8');
  assert.equal((await lines()).join().includes('typed beside'), false);
  await undo();
  await shows(start);
  await redo();
  await win.waitForTimeout(200);
  assert.equal(await dateWindow.count(), 0, 'its date fits now, so nothing is asked');
  await undo();
  assert.equal(await win.getByTestId('entry-title').inputValue(), 'The market', 'the cursor is back in the first half');
  assert.deepEqual(await page.evaluate(() => [getSelection().focusNode.data, getSelection().focusOffset]), ['The market was loud. Nobody saw her go.', 21], 'where the split was');
  await setDay(win.getByTestId('entry-inspector'), '9');
  await until('a later date again', async () => dayIn(await raw('m')) === '9');
  await page.focus();
  await redo();
  await dateWindow.waitFor();
  await win.getByTestId('date-window-none').click();
  await dateWindow.waitFor({ state: 'detached' });
  await save();
  assert.equal(dayIn(await raw(secondId)), undefined);
  await win.keyboard.type('Then ');
  assert.match((await lines())[4], /Then /, 'writing goes on');
  step('a redone split whose date no longer fits asks for another; the window can’t be left without one that fits, or none');

  // 16. Cards: read-only for a scene on the page or just taken out, editable for a lore entry
  await fresh();
  const card = win.getByTestId('entry-card');
  const openCard = async (phrase) => {
    await win.mouse.move(10, 10);
    await page.locator('a.entry-link', { hasText: phrase }).hover();
    await card.waitFor();
    await card.click();
    await win.getByTestId('card-title').waitFor();
  };
  const closeCard = async () => {
    await win.keyboard.press('Escape');
    await card.waitFor({ state: 'detached' });
  };
  await openCard('letter');
  await win.getByTestId('card-locked').waitFor();
  assert.equal(await win.getByTestId('card-editor').getAttribute('contenteditable'), 'false');
  assert.ok(await win.getByTestId('card-open').isVisible());
  if (process.env.E2E_SHOTS) await win.screenshot({ path: path.join(process.env.E2E_SHOTS, 'card-locked.png') });
  await win.getByTestId('card-title').fill('The long flight');
  await until('its title can be changed there', async () => /^title: The long flight$/m.test(await raw('f')));
  await until('the panel follows', async () => (await sceneRow('The long flight').count()) === 1);
  await until('the border follows', async () => (await page.locator('.scene-border', { hasText: 'The long flight' }).count()) === 1);
  await closeCard();
  await fromMenu(sceneRow('The long flight'), 'cm-take-out');
  await openCard('letter');
  await win.getByTestId('card-locked').waitFor();
  await closeCard();
  await openCard('old tower');
  assert.equal(await win.getByTestId('card-locked').count(), 0);
  await win.getByTestId('card-editor').click();
  await win.keyboard.press('Control+End');
  await win.keyboard.type(' It leans.');
  await closeCard();
  await save();
  assert.equal(await body('t'), 'A tower of black stone. It leans.');
  await page.focus();
  await undo();
  await shows(start);
  await saved(start);
  step('the card of a scene on the page, or just taken out, can only be read; its title and other cards can be changed');

  // 17. "Select all" and one key press
  const trash = () => fs.readdir(path.join(projectDir, '.trash')).catch(() => []);
  const copiesBefore = (await trash()).length;
  await page.click();
  await win.keyboard.press('Control+a');
  await win.keyboard.type('x');
  await shows(start.map((x) => (x[0] === '#' ? x : x.startsWith('p') ? 'p: x' : `${x[0]}: `)), 'every scene stays, without its text');
  await save();
  const copies = (await trash()).filter((f) => ['p', 'l', 'm', 'f', 'r'].some((id) => f.endsWith(`--${id}.md`)));
  assert.equal(new Set(copies.map((f) => f.match(/--(\w)\.md$/)[1])).size, 5, copies.join());
  assert.ok(copies.length > copiesBefore || copiesBefore === 0);
  const kept = await Promise.all(copies.map((f) => fs.readFile(path.join(projectDir, '.trash', f), 'utf8')));
  for (const id of ['p', 'l', 'm', 'f', 'r']) assert.ok(kept.some((t) => t.includes(texts[id][0])), `a copy of ${id}`);
  await undo();
  await saved(start);
  step('“Select all” and one key press empties the scenes but keeps them; the text is in .trash, and one undo restores it');
}

if (part('screen')) {
  // 18. Leaving through a link and coming back; the last novel and scene after reopening
  await fresh();
  const here = () => win.locator('.novel-row[aria-current]').innerText().then((t) => t.split('\n')[0]);
  const link = page.locator('a.entry-link', { hasText: 'old tower' });
  const leaving = [() => link.click({ modifiers: ['Control'] }), () => link.hover().then(() => win.getByTestId('entry-card').click()).then(() => win.getByTestId('card-open').click())];
  for (const leave of leaving) {
    await cursorAfter('p', 'crown');
    await leave();
    await win.getByTestId('tab').filter({ hasText: 'The old tower' }).waitFor();
    await win.keyboard.press('Control+3');
    await page.waitFor();
    assert.equal(await here(), 'The letter', 'the scene with the link');
  }
  assert.equal(await win.getByTestId('entry-title').inputValue(), 'The letter');
  await win.keyboard.type('Now ');
  assert.match((await lines())[1], /^l: .*Now /, 'the cursor is in that scene');
  await undo();
  await novelMenu('novel-choose-1');
  await cursorAfter('r', 'silence');
  await until('the scene is remembered', async () => (await here()) === 'After the rain');
  await closeProject();
  await reopen();
  await shows(asWritten(short), 'the last novel');
  assert.equal(await here(), 'After the rain');
  await novelMenu('novel-choose-0');
  step('coming back from a link, and reopening the project, opens the last novel at the last scene');

  // 19. Details panel, borders, word counts, focus mode
  await sceneRow('The market').click();
  const inspector = win.getByTestId('entry-inspector');
  for (const text of ['Delete entry', '+ Next', '+ Branch', '+ Parallel']) assert.equal(await inspector.getByText(text).count(), 0, text);
  assert.equal(await win.getByTestId('open-writing').count(), 1);
  // a connected entry shows until the writer goes on, also in the same scene
  const wrong = []; // every case is tried, so that a failure names all of them
  const panelShows = async (title, what) => {
    await win.waitForTimeout(100);
    const now = await win.getByTestId('entry-title').inputValue();
    if (now !== title) wrong.push(`${what}: ${now}`);
  };
  const addTag = async (value) => {
    await win.getByTestId('tag-value').fill(value);
    await win.getByTestId('tag-value').press('Enter');
  };
  const market = paragraphOf('m');
  const lookAway = async () => {
    await sceneRow('The market').click();
    await market.click(); // the cursor is in the scene, and stays there
    await inspector.getByRole('button', { name: '→ The flight' }).click();
    await panelShows('The flight', 'after the click on the connection');
  };
  await lookAway();
  await win.getByTestId('entry-title').fill('The long flight'); // the page draws its borders again
  await panelShows('The long flight', 'typing in the panel');
  await win.getByTestId('entry-title').fill('The flight');
  await addTag('for the flight');
  await win.getByTestId('date-day').fill('11');
  await market.click(); // where the cursor is already
  await panelShows('The market', 'a click on the page');
  await addTag('for the market');
  await lookAway();
  await page.focus();
  await win.keyboard.type('x');
  await panelShows('The market', 'typing on the page');
  await addTag('while writing');
  await market.click();
  await win.keyboard.press('Control+z'); // the x
  await lookAway();
  await page.focus();
  await win.keyboard.press('ArrowRight');
  await panelShows('The market', 'moving the cursor');
  await lookAway();
  await page.locator('h2').first().click();
  await panelShows('The market', 'a click in a chapter title');
  await market.click();
  await win.keyboard.press('End');
  await win.keyboard.press('Enter');
  await win.keyboard.type('---'); // becomes a scene break
  const star = page.locator('[data-scene="m"] > hr');
  await star.click();
  assert.equal(await star.evaluate((el) => getComputedStyle(el).overflow), 'visible', 'the lower two stars are not cut off');
  await inspector.getByRole('button', { name: '→ The flight' }).click();
  await star.click(); // selected already
  await panelShows('The market', 'a click on a scene break');
  await until('the scene break is gone again', async () => (await undo(), JSON.stringify(await lines()) === JSON.stringify(start)));
  await save();
  const tagsIn = async (id) => [...(await raw(id)).matchAll(/value: "?((?:for|while) .+?|11)"?$/gm)].map((x) => x[1]);
  assert.deepEqual(wrong, [], 'the details panel shows another entry');
  assert.deepEqual((await tagsIn('m')).sort(), ['for the market', 'while writing'], 'tags of the scene being written in');
  assert.deepEqual((await tagsIn('f')).sort(), ['11', 'for the flight'], 'tags and date of the connected entry');
  await shows(start, 'the page is as it was');
  await inspector.locator('.link-list .ghost').first().click();
  await win.getByText('Why are these connected?').waitFor();
  for (const text of ['Insert entry on this connection', 'Remove connection']) assert.equal(await win.getByText(text).count(), 0, text);
  await cursorAfter('p', 'crown');
  assert.equal(await win.getByTestId('entry-title').inputValue(), 'Years before');
  const title = page.locator('[data-scene="f"] .scene-border span');
  const visible = async (el) => Number(await el.evaluate((x) => getComputedStyle(x).opacity));
  assert.equal(await visible(title), 0, 'a line without its title');
  await page.locator('[data-scene="f"] .scene-border').hover();
  await until('the title shows under the mouse', async () => (await visible(title)) === 1);
  await win.mouse.move(10, 10);
  const chooseBorder = async (which) => {
    await win.getByTestId('settings-btn').click();
    await win.getByTestId(which).click();
    await win.getByTestId('settings-btn').click();
  };
  await chooseBorder('border-title');
  await until('every title shows', async () => (await visible(title)) === 1);
  assert.equal(await title.innerText(), 'The flight');
  await chooseBorder('border-line');
  await until('a line again', async () => (await visible(title)) === 0);
  const words = (list) => list.join(' ').replace(/\S+: |#.*|\|/g, '').split(/\s+/).filter(Boolean).length;
  const total = words(start.filter((x) => x[0] !== '#'));
  const footer = win.getByTestId('novel-footer');
  assert.ok((await footer.innerText()).includes(`${total} words`), await footer.innerText());
  assert.equal(await win.getByTestId('novel-words').innerText(), `${total} words`);
  assert.match(await sceneRow('The market').innerText(), new RegExp(`${words([start[3]])} w$`));
  assert.match(await chapterRow('The road').innerText(), new RegExp(`${words(start.slice(3, 5))} w$`));
  await select(['m', 'Nobody'], ['f', 'The flight began']);
  await until('the selected words are counted', async () => (await footer.innerText()).includes('9 selected'));
  await cursorAfter('m', 'She ran');
  await until('and no longer', async () => !(await footer.innerText()).includes('selected'));
  await win.getByTestId('toggle-list').click();
  assert.equal(await win.getByTestId('novel-panel').count(), 0);
  await win.getByTestId('toggle-details').click();
  assert.equal(await inspector.count(), 0);
  await win.getByTestId('toggle-list').click();
  await win.getByTestId('toggle-details').click();
  await cursorAfter('m', 'She ran');
  await win.keyboard.press('Control+Shift+f');
  await win.locator('.focus-pane').waitFor();
  assert.equal(await win.getByTestId('novel-panel').count(), 0);
  assert.equal(await win.locator('.toolbar').isVisible(), false);
  await win.keyboard.type(' far');
  await win.waitForTimeout(400);
  const bright = await page.evaluate((el) => [...el.querySelectorAll(':scope > section > *, :scope > h2')].filter((x) => getComputedStyle(x).opacity === '1').map((x) => x.textContent));
  assert.deepEqual(bright, ['She ran far.'], 'only the paragraph being written is bright');
  await win.keyboard.press('Escape');
  await until('focus mode ends', async () => await win.locator('.toolbar').isVisible());
  await win.keyboard.press('Control+z');
  await saved(start);
  // typewriter scrolling: the line being written stays at 45% of the page, at the start and at the end
  const typewriter = async () => {
    await win.getByTestId('settings-btn').click();
    await win.getByTestId('settings-panel').getByRole('checkbox', { name: /Typewriter scrolling/ }).click();
    await win.getByTestId('settings-btn').click();
  };
  await typewriter();
  await cursorAfter('m', 'She ran');
  await win.keyboard.press('Control+Shift+f');
  await win.locator('.focus-pane').waitFor();
  await win.waitForTimeout(600); // the window has filled the screen
  for (const key of ['Control+End', 'Control+Home', 'Control+End']) {
    await win.keyboard.press(key);
    await until(`the line in the middle after ${key}`, async () => {
      const at = await win.evaluate(() => {
        const box = document.querySelector('.focus-pane .pane-scroll').getBoundingClientRect();
        return (getSelection().getRangeAt(0).getBoundingClientRect().top - box.top) / box.height;
      });
      return Math.abs(at - 0.45) < 0.05;
    });
  }
  await win.keyboard.press('Escape');
  await until('focus mode ends again', async () => await win.locator('.toolbar').isVisible());
  await typewriter();
  step('the details panel goes back to the scene being written in; no buttons that change the timeline, both border styles, word counts, and focus mode');

  // 20. Settings and the Project menu can be reached in all three views, also in the smallest window
  await win.waitForTimeout(500); // the window leaves full screen
  for (const [width, height] of [[1440, 900], [900, 600]]) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [width, height]);
    await until('the window has its size', async () => Math.abs((await win.evaluate(() => innerWidth)) - width) < 20); // the frame is not in the page
    for (const key of ['1', '2', '3']) {
      await win.keyboard.press(`Control+${key}`);
      await win.waitForTimeout(150);
      for (const id of ['settings-btn', 'project-menu', 'save-state'])
        assert.ok(await win.getByTestId(id).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }), `${id} in view ${key} at ${width}`);
    }
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900));
  step('Settings and the Project menu can be reached in all three views, at the default size and in the smallest window');
}

if (part('random')) {
  // 21. Keys at random: no scene or chapter disappears or moves, and the files say the same as the page
  await fresh();
  let seed = Number(process.env.E2E_SEED ?? 7);
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const keys = ['Backspace', 'Delete', 'Enter', 'Control+Backspace', 'Control+Delete', 'Control+b', 'Control+z', 'Control+Shift+z', 'Tab', 'Control+Shift+8', 'Control+Shift+b', 'Control+Shift+Home', 'Control+Shift+End', 'Control+a', 'Shift+Enter'];
  const moves = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Shift+ArrowRight', 'Shift+ArrowDown', 'Shift+ArrowUp', 'Control+ArrowRight', 'Home', 'End'];
  const order = async () => page.evaluate((el) => [...el.children].map((n) => n.dataset.scene ?? n.dataset.chapter).join());
  const same = await order();
  for (let i = 0; i < 400; i++) {
    const kind = random(10);
    let did;
    if (kind < 5) for (let k = random(6); k >= 0; k--) await win.keyboard.press((did = moves[random(moves.length)]));
    else if (kind < 7) await win.keyboard.type((did = ['a', 'word ', '. ', '- ', '# ', '---', 'é'][random(7)]));
    else if (kind < 9) await win.keyboard.press((did = keys[random(keys.length)]));
    else await clip((did = ['cut', 'paste'][random(2)]), { 'text/html': '<h2>Head</h2><p>pasted</p>' });
    assert.equal(await order(), same, `after ${did}, at ${i}`);
  }
  await save();
  const visibleText = async () => (await lines()).map((x) => x.replace(/( \| ?)+$/, '').trim());
  const shown = await visibleText();
  await closeProject();
  await reopen();
  assert.deepEqual(await visibleText(), shown, 'the same after reopening');
  step('400 actions at random keep every scene and chapter in place, and reopening shows the same text');
}

if (part('speed')) {
  // 22. A novel of 150,000 words in 150 scenes: how long until it can be typed in, and the slowest of 200 key presses
  await fresh({});
  await closeProject();
  const some = 'the road rain letter tower silence she he crossed was under a grey crown and nobody river stone kept old name before dawn'.split(' ');
  const long = [];
  let w = 0;
  const sentence = (n) => {
    const s = Array.from({ length: n }, () => some[(w = (w * 31 + 7) % 104729) % some.length]).join(' ');
    return `${s[0].toUpperCase()}${s.slice(1)}.`;
  };
  for (let i = 0; i < 150; i++) {
    if (i % 10 === 0) long.push({ chapter: `c${i}`, title: `Chapter ${i / 10 + 1}` });
    long.push({ scene: `s${i}` });
    // 20 paragraphs of 50 words, some with italics and a linked phrase
    const paragraphs = Array.from({ length: 20 }, (_, k) => `${sentence(12)} ${k % 5 ? sentence(13) : `*${sentence(13)}*`} ${k % 7 ? sentence(13) : `The [old tower](entry:t) ${sentence(10)}`} ${sentence(12)}`);
    await fs.writeFile(path.join(projectDir, 'entries', `scene-${i}--s${i}.md`), entry(`s${i}`, `Scene ${i}`, 'scene', '', paragraphs.join('\n\n')));
  }
  await fs.mkdir(novelsDir, { recursive: true });
  await fs.writeFile(path.join(novelsDir, 'long--n1.json'), novel('n1', 'Long', long));
  // a chain of connections, so that the timeline has its usual work too
  const links = Array.from({ length: 149 }, (_, i) => ({ id: `k${i}`, source: `s${i}`, target: `s${i + 1}`, note: '' }));
  await fs.writeFile(path.join(projectDir, 'timeline.json'), JSON.stringify({ format: 'polychronicon-project', version: 2, links, positions: {} }, null, 2) + '\n');
  await win.getByTestId('open-project').click();
  await win.getByTestId('mode-timeline').waitFor();
  await win.keyboard.press('Control+1');
  await win.waitForSelector('.card');
  await win.waitForTimeout(1500); // the first save is done
  // from the event until the picture after it
  await win.evaluate(() => {
    window.times = [];
    const painted = (from, done) => requestAnimationFrame(() => {
      const c = new MessageChannel();
      c.port1.onmessage = () => done(performance.now() - from);
      c.port2.postMessage(0);
    });
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key === '3') {
        const ready = () => (document.activeElement?.classList.contains('novel-prose') ? painted(e.timeStamp, (t) => (window.opened = t)) : requestAnimationFrame(ready));
        ready();
      } else if (e.key.length === 1) painted(e.timeStamp, (t) => window.times.push(t));
    }, true);
  });
  const openIt = async () => {
    await win.evaluate(() => (window.opened = 0));
    await win.keyboard.press('Control+3');
    await win.waitForFunction(() => window.opened);
    return Math.round(await win.evaluate(() => window.opened));
  };
  const opening = await openIt();
  assert.ok((await footerWords()) >= 150_000, 'the size of the novel');
  /** press keys and give the times; a pause lets the page pass its text on, and the next key can fall into that work */
  const press = async (n, pause) => {
    await win.evaluate(() => (window.times = []));
    for (let i = 0; i < n; i++) {
      await win.keyboard.press(i % 6 === 5 ? 'Space' : 'e');
      await win.waitForTimeout(typeof pause === 'number' ? pause : pause[i % pause.length]);
    }
    await win.waitForFunction((n) => window.times.length === n, n);
    return (await win.evaluate(() => window.times)).sort((a, b) => a - b);
  };
  const report = (what, t) => `${what}: slowest ${Math.round(t.at(-1))} ms, middle ${Math.round(t[t.length >> 1])} ms`;
  await cursorAfter('s75', (await page.locator('[data-scene="s75"] > p').nth(9).innerText()).slice(0, 30));
  await win.evaluate(() => {
    window.blocked = [];
    new PerformanceObserver((l) => window.blocked.push(...l.getEntries().map((x) => Math.round(x.duration)))).observe({ type: 'longtask' });
  });
  const steady = await press(160, 40);
  const paused = await press(40, [290, 300, 310, 320, 330, 340, 350, 360]);
  step(`150,000 words in 150 scenes: open in ${opening} ms. ${report('Steady typing', steady)}. ${report('Typing with pauses', paused)}`);
  await win.waitForTimeout(1200); // and the save after it
  const blocked = await win.evaluate(() => window.blocked);
  step(`nothing else holds up the page for long while typing, passing text on or saving: ${blocked.length ? `${blocked.join(', ')} ms` : 'never 50 ms or more'}`);
  await win.keyboard.press('Control+1');
  await win.waitForSelector('.card');
  const again = await openIt();
  await win.keyboard.press('Control+Shift+f');
  await win.locator('.focus-pane').waitFor();
  await win.waitForTimeout(500);
  const focused = await press(40, [40, 310]);
  await win.keyboard.press('Escape');
  step(`opened again in ${again} ms. ${report('In focus mode', focused)}`);
  if (!process.env.E2E_MEASURE) {
    assert.ok(opening < 2000, `opening took ${opening} ms`);
    assert.ok(Math.max(0, ...blocked) < 100, `the page was held up for ${blocked.join(', ')} ms`);
    for (const t of [steady, paused]) assert.ok(t.at(-1) < 50, `a key press took ${t.at(-1)} ms`);
  }
}

/** a timeline to add from: ids by title, and connections such as 'a>b c>d' */
const world = (titles, links, more = {}) => ({ titles, links: links.split(' ').filter(Boolean).map((l, i) => ({ id: `k${i}`, source: l.split('>')[0], target: l.split('>')[1], note: '' })), ...more });
const everyFile = async () => {
  const out = { 'timeline.json': await fs.readFile(path.join(projectDir, 'timeline.json'), 'utf8') };
  for (const f of await entryNames()) out[f] = await fs.readFile(path.join(projectDir, 'entries', f), 'utf8');
  return out;
};
const addWindow = win.getByTestId('add-scenes');
const row = (title) => addWindow.getByTestId('add-row').filter({ hasText: title });
const status = () => win.getByTestId('add-status').innerText();
const addButton = win.getByTestId('add-ok');
/** the titles that are ticked and can be unticked */
const ticked = () => addWindow.locator('[data-testid="add-row"]:has(input:checked:not(:disabled)) .tl-row-title').allInnerTexts();
const willBe = async () => ((await win.getByTestId('add-result').count()) ? win.getByTestId('add-result').locator('li').allInnerTexts() : null);
/** the questions, one line for each path: its place (– = left out), first scene, date and number of scenes */
const questions = () => addWindow.getByTestId('path-question').evaluateAll((all) => all.map((q) => [...q.querySelectorAll('[data-testid="path"]')].map((x) => [...x.querySelectorAll('.path-pick > span')].map((y) => y.textContent).join('|'))));
const pathOf = (title) => addWindow.getByTestId('path').filter({ has: win.locator('.path-first', { hasText: title }) });
/** drag a path to just before another one, or below the last */
const dragPath = async (title, before) => {
  const to = before ? pathOf(before) : pathOf(title).locator('..').getByTestId('path').last();
  const { height } = await to.boundingBox();
  await pathOf(title).getByTestId('path-pick').dragTo(to, { targetPosition: { x: 60, y: before ? height * 0.2 : height * 0.8 } });
};
const leaveOut = (title) => pathOf(title).getByTestId('path-leave-out').click();
const add = async () => {
  await addButton.click();
  await addWindow.waitFor({ state: 'detached' });
};
const cardOf = (title) => win.locator('.card').filter({ has: win.getByText(title, { exact: true }) });
const listItem = (title) => win.getByTestId('entry-list').locator('.entry-item').filter({ hasText: title });
/** the entries that look selected in the Write list */
const selected = () => win.getByTestId('entry-list').locator('.entry-item.on .ei-title').allInnerTexts();
const timelineRow = (title) => win.getByTestId('timeline-entry-list').getByTestId('tl-row').filter({ hasText: title });
const goTo = async (key) => {
  await win.keyboard.press(`Control+${key}`);
  await (key === '1' ? win.locator('.card').first() : key === '2' ? win.getByTestId('entry-list') : page).waitFor();
};
const picture = async (what) => process.env.E2E_SHOTS && win.screenshot({ path: path.join(process.env.E2E_SHOTS, `${what}.png`) });
const scenesOf = async (id) => (await listOf(id)).map((x) => x.scene ?? `# ${x.title}`).join(' ');

/** ten scenes and a lore entry: two scenes after the first, three paths of which two meet again, and one scene apart */
const branching = world(
  { s: 'The bridge', m1: 'The inn', m2: 'The crossroads', a1: 'The forest', a2: 'The mill', b1: 'The river', b2: 'The ferry', c1: 'The mountain', c2: 'The cave', j1: 'The gate', j2: 'The throne', law: 'The old law', x: 'Elsewhere' },
  's>m1 m1>law law>m2 m2>a1 m2>b1 m2>c1 a1>a2 b1>b2 c1>c2 a2>j1 b2>j1 j1>j2',
  { lore: ['law'], tags: { s: day(312, 'Frost', 1), b1: day(312, 'Frost', 9), x: day(300, 'Thaw', 1) } },
);

if (part('adding')) {
  // 23. Journey 1: several scenes from the Write list to a new novel
  await fresh({}, branching);
  await goTo('2');
  await win.getByTestId('group-by').selectOption('none');
  await save();
  const untouched = await everyFile();
  await listItem('The throne').click();
  assert.equal(await win.getByTestId('tab').filter({ hasText: 'The throne' }).count(), 1, 'a plain click opens the entry');
  await listItem('The river').click();
  await listItem('The river').click({ modifiers: ['Control'] });
  assert.deepEqual(await selected(), [], 'Ctrl+click takes it out again');
  for (const t of ['The ferry', 'The gate', 'The bridge', 'The crossroads', 'The inn', 'The river']) await listItem(t).click({ modifiers: ['Control'] });
  assert.equal(await win.getByTestId('tab').count(), 2, 'selecting opens nothing');
  assert.equal((await selected()).length, 6);
  await win.getByTestId('multi-inspector').getByText('6 entries selected').waitFor();
  await picture('write-list-selected');
  await listItem('The inn').click({ button: 'right' });
  await win.getByTestId('context-menu').getByText('6 entries selected').waitFor();
  assert.equal(await win.getByTestId('cm-add-following').count(), 0);
  await picture('write-list-menu');
  await win.getByTestId('cm-add-to-novel').click();
  await addWindow.waitFor();
  assert.equal((await ticked()).length, 6);
  assert.equal(await win.getByTestId('add-novel').inputValue(), 'new', 'there is no novel yet');
  assert.equal(await win.getByTestId('add-place').count(), 0);
  assert.equal(await addWindow.getByTestId('path-question').count(), 0);
  assert.deepEqual(await willBe(), ['The bridge', 'The inn', 'The crossroads', 'The river', 'The ferry', 'The gate']);
  await win.getByTestId('add-novel-name').fill('  ');
  assert.ok(await addButton.isDisabled());
  assert.equal(await status(), 'The novel needs a name.');
  await win.getByTestId('add-novel-name').fill('Down the river');
  await picture('no-questions');
  await add();
  await toasts.getByText('6 scenes added to “Down the river”. Ctrl+Z in the Timeline undoes it.').waitFor();
  await save();
  const [file] = await novelNames();
  const novelId = file.match(/^down-the-river--(.+)\.json$/)[1];
  assert.equal(await scenesOf(novelId), 's m1 m2 b1 b2 j1');
  assert.deepEqual(await everyFile(), untouched, 'the timeline and the scenes are as they were');
  await goTo('3');
  await shows(['s: The bridge.', 'm1: The inn.', 'm2: The crossroads.', 'b1: The river.', 'b2: The ferry.', 'j1: The gate.'], 'one page');
  await goTo('1');
  await win.keyboard.press('Control+z');
  await until('undo in the Timeline takes the novel away', async () => (await novelNames()).length === 0);
  await win.keyboard.press('Control+Shift+z');
  await until('redo brings it back', async () => (await novelNames()).length === 1 && (await scenesOf(novelId)) === 's m1 m2 b1 b2 j1');
  step('journey 1: six scenes selected in the Write list go into a new novel in timeline order, and nothing else changes');

  // 24. What a right-click keeps selected, in both lists and on a tab
  await goTo('2');
  await listItem('The river').click();
  await listItem('The bridge').click({ modifiers: ['Control'] });
  await win.getByTestId('tab').filter({ hasText: 'The river' }).click({ button: 'right' });
  await win.getByTestId('cm-close-tab').waitFor();
  assert.equal(await win.getByTestId('context-menu').getByText('entries selected').count(), 0, 'on a tab: only that entry');
  await win.keyboard.press('Escape');
  // in the smallest window the menu is taller than the window, so it scrolls
  const [width, height] = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getSize());
  const resize = (w, h) => app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setSize(x, y), [w, h]);
  await resize(900, 600);
  await until('the window is small', async () => (await win.evaluate(() => innerHeight)) < 600);
  const deleteInView = () => win.getByTestId('cm-delete').evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight);
  /** the rows that look chosen, and the row under the mouse */
  const lit = () => win.locator('.cm-item').evaluateAll((all) => all.filter((b) => getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)').map((b) => b.innerText.split('\n')[0]));
  const underMouse = (x, y) => win.evaluate(([x, y]) => document.elementFromPoint(x, y).closest('.cm-item').innerText.split('\n')[0], [x, y]);
  const keysToDelete = async () => {
    for (let i = 0; i < 30 && !(await win.locator('[data-testid="cm-delete"].active').count()); i++) await win.keyboard.press('ArrowUp');
  };
  const openMenu = async () => {
    await win.getByTestId('tab').filter({ hasText: 'The river' }).click({ button: 'right' });
    await win.getByTestId('cm-rename').hover();
  };
  for (const how of ['wheel', 'keys']) {
    await openMenu();
    const mouse = await win.getByTestId('cm-rename').evaluate((b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    assert.equal(await deleteInView(), false);
    if (how === 'wheel') {
      await win.keyboard.press('ArrowDown'); // the wheel gives the choice back to the mouse
      await win.mouse.wheel(0, 600);
    } else await keysToDelete();
    await until(`“Delete” can be reached with the ${how}`, deleteInView);
    await win.waitForTimeout(300); // the menu has scrolled, and the colours of its rows have faded in and out
    if (how === 'keys') {
      // the menu has scrolled under a mouse that rests: the keys go on from where they were, until the mouse moves
      assert.deepEqual(await lit(), ['Delete'], 'only the row that the keys chose');
      await win.keyboard.press('ArrowUp');
      await win.keyboard.press('ArrowDown');
      await win.waitForTimeout(300);
      assert.deepEqual(await lit(), ['Delete'], 'one up and one down');
      await win.mouse.move(mouse.x + 3, mouse.y);
      await win.waitForTimeout(300);
    }
    assert.notEqual(await underMouse(mouse.x, mouse.y), 'Rename…');
    assert.deepEqual(await lit(), [await underMouse(mouse.x, mouse.y)], `the row under the mouse, after the ${how}`);
    await win.keyboard.press('Escape');
  }
  // with the keys on “Delete” and the mouse resting on “Copy”, a click copies, and Enter deletes
  await save();
  const inList = async () => (await win.getByTestId('entry-list').locator('.entry-item').allInnerTexts()).map((x) => x.split('\n')[0]).sort();
  const [titles, files] = [await inList(), await everyFile()];
  assert.ok(titles.includes('The river'));
  await openMenu();
  assert.ok(await win.getByTestId('cm-paste-after').isDisabled(), 'nothing is copied yet');
  // where “Copy” comes to lie when the keys have scrolled down: the mouse waits there
  await keysToDelete();
  await win.waitForTimeout(300);
  const copyAt = await win.getByTestId('cm-copy').evaluate((b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await win.keyboard.press('Escape');
  await openMenu();
  await win.mouse.move(copyAt.x, copyAt.y);
  await keysToDelete();
  await win.waitForTimeout(300);
  assert.deepEqual([await lit(), await underMouse(copyAt.x, copyAt.y)], [['Delete'], 'Copy']);
  await win.mouse.down();
  await win.mouse.up();
  await openMenu();
  assert.ok(await win.getByTestId('cm-paste-after').isEnabled(), 'the click copied');
  assert.deepEqual(await inList(), titles, 'and deleted nothing');
  await keysToDelete();
  await win.waitForTimeout(300);
  await win.keyboard.press('Enter');
  await until('Enter runs “Delete”', async () => !(await inList()).includes('The river'));
  assert.deepEqual(await inList(), titles.filter((x) => x !== 'The river'), 'and nothing else');
  await goTo('1');
  await win.keyboard.press('Control+z');
  await save();
  assert.deepEqual(await everyFile(), files, 'one undo brings it back');
  await goTo('2');
  await resize(width, height);
  await listItem('The inn').click();
  await listItem('The bridge').click({ modifiers: ['Control'] });
  await listItem('The mill').click({ button: 'right' });
  await win.getByTestId('cm-add-to-novel').waitFor();
  assert.equal(await win.getByTestId('context-menu').getByText('entries selected').count(), 0, 'on another entry: only that one');
  assert.deepEqual(await selected(), ['The mill']);
  await win.getByTestId('cm-add-to-novel').click();
  assert.deepEqual(await ticked(), ['The mill']);
  await win.getByTestId('add-cancel').click();
  await goTo('1');
  await win.getByTestId('toggle-entry-list').click();
  await timelineRow('The cave').click();
  await timelineRow('Elsewhere').click({ modifiers: ['Control'] });
  await timelineRow('The cave').click({ button: 'right' });
  await win.getByTestId('context-menu').getByText('2 entries selected').waitFor();
  await win.getByTestId('cm-add-to-novel').click();
  assert.deepEqual((await ticked()).sort(), ['Elsewhere', 'The cave']);
  await win.keyboard.press('Escape');
  await addWindow.waitFor({ state: 'detached' });
  await timelineRow('Elsewhere').click({ button: 'right' });
  await win.getByTestId('context-menu').getByText('2 entries selected').waitFor();
  await win.keyboard.press('Escape');
  await timelineRow('Elsewhere').click();
  await timelineRow('Elsewhere').click({ button: 'right' });
  await win.getByTestId('cm-add-following').waitFor();
  assert.ok(await win.getByTestId('cm-add-following').isDisabled(), 'nothing follows it');
  await win.keyboard.press('Escape');
  await save();
  assert.equal(await scenesOf(novelId), 's m1 m2 b1 b2 j1', 'cancelling adds nothing');
  await timelineRow('The cave').click({ modifiers: ['Control'] });
  await timelineRow('The cave').click({ button: 'right' });
  await win.getByTestId('cm-add-to-novel').click();
  await add();
  await save();
  assert.equal(await scenesOf(novelId), 's m1 m2 b1 b2 j1 x c2', 'two entries selected in the list beside the timeline');
  await win.getByTestId('toggle-entry-list').click();
  step('a right-click on a selected entry keeps the selection in both lists; on another entry or a tab it means that one');

  // 25. Journey 4: everything that follows, from the timeline, with a question about three paths
  const chaptered = { 'Book one': [{ scene: 'x' }, { chapter: 'road', title: 'The road' }, { chapter: 'end', title: 'The end' }] };
  await fresh(chaptered, branching);
  await goTo('1');
  await save();
  const beforeAll = await everyFile();
  const follows = async () => {
    await cardOf('The bridge').click({ button: 'right' });
    await win.getByTestId('cm-add-following').click();
    await addWindow.waitFor();
  };
  await follows();
  assert.equal((await ticked()).length, 11, 'every scene on all paths');
  assert.equal((await ticked()).includes('The old law'), false, 'lore is passed through, not ticked');
  // by date, as in the lists: the undated ones count with the date of the scene before them
  const byDate = [['1|The forest|undated · 2 scenes', '2|The mountain|undated · 2 scenes', '3|The river|9 Frost 3312 · 2 scenes']];
  assert.deepEqual(await questions(), byDate);
  assert.match(await addWindow.getByTestId('path-question').innerText(), /After “The crossroads”, the timeline branches\./);
  assert.deepEqual(await willBe(), ['The bridge', 'The inn', 'The crossroads', 'The forest', 'The mill', 'The mountain', 'The cave', 'The river', 'The ferry', 'The gate', 'The throne']);
  assert.equal(await addButton.innerText(), 'Add 11 scenes');
  assert.ok(await addButton.isEnabled(), 'nothing has to be confirmed');
  assert.equal(await status(), '');
  await picture('one-question');
  const placed = async () => (await questions())[0].map((x) => x.split('|').slice(0, 2).join(' '));
  await dragPath('The river', 'The forest');
  assert.deepEqual(await placed(), ['1 The river', '2 The forest', '3 The mountain']);
  await dragPath('The river');
  assert.deepEqual(await placed(), ['1 The forest', '2 The mountain', '3 The river'], 'below the last one');
  await dragPath('The forest', 'The river');
  assert.deepEqual(await placed(), ['1 The mountain', '2 The forest', '3 The river'], 'between two');
  // the same with the keys, one place at a time
  await pathOf('The river').getByTestId('path-pick').focus();
  for (const [key, expected] of [['Up', 'mountain river forest'], ['Up', 'river mountain forest'], ['Up', 'river mountain forest'], ['Down', 'mountain river forest'], ['Down', 'mountain forest river'], ['Down', 'mountain forest river'], ['Up', 'mountain river forest'], ['Up', 'river mountain forest']]) {
    await win.keyboard.press(`Arrow${key}`);
    assert.equal((await placed()).map((x) => x.replace(/^. The /, '')).join(' '), expected, `Arrow${key}`);
  }
  await leaveOut('The mountain');
  assert.deepEqual(await questions(), [['1|The river|9 Frost 3312 · 2 scenes', '–|The mountain|undated · 2 scenes', '2|The forest|undated · 2 scenes']]);
  const expected = ['The bridge', 'The inn', 'The crossroads', 'The river', 'The ferry', 'The forest', 'The mill', 'The gate', 'The throne'];
  assert.deepEqual(await willBe(), expected);
  await picture('answered');
  // the keys go past a path that is left out
  await pathOf('The forest').getByTestId('path-pick').focus();
  await win.keyboard.press('ArrowUp');
  assert.deepEqual(await placed(), ['1 The forest', '2 The river', '– The mountain']);
  await win.keyboard.press('ArrowDown');
  assert.deepEqual(await placed(), ['1 The river', '2 The forest', '– The mountain']);
  // all paths left out: straight from the scene before the branch to the one where the paths meet
  await leaveOut('The river');
  assert.deepEqual(await questions(), [['–|The river|9 Frost 3312 · 2 scenes', '1|The forest|undated · 2 scenes', '–|The mountain|undated · 2 scenes']]);
  await leaveOut('The forest');
  assert.deepEqual(await questions(), [['–|The river|9 Frost 3312 · 2 scenes', '–|The forest|undated · 2 scenes', '–|The mountain|undated · 2 scenes']]);
  assert.deepEqual(await willBe(), ['The bridge', 'The inn', 'The crossroads', 'The gate', 'The throne']);
  await picture('all-left-out');
  // with the third path back, the scene where the other two meet is a path beside it
  await leaveOut('The mountain');
  assert.deepEqual(await questions(), [['–|The river|9 Frost 3312 · 2 scenes', '–|The forest|undated · 2 scenes', '1|The mountain|undated · 2 scenes', '2|The gate|undated · 2 scenes']]);
  assert.deepEqual(await willBe(), ['The bridge', 'The inn', 'The crossroads', 'The mountain', 'The cave', 'The gate', 'The throne']);
  await dragPath('The gate', 'The mountain');
  assert.deepEqual((await willBe()).slice(3), ['The gate', 'The throne', 'The mountain', 'The cave']);
  for (const t of ['The river', 'The forest']) await leaveOut(t);
  assert.deepEqual(await placed(), ['1 The river', '2 The forest', '3 The mountain'], 'put back, each has its place again');
  assert.ok(await addButton.isEnabled());
  // cancelling, with keys that must not reach the timeline behind the window
  await win.mouse.click(5, 300);
  await addWindow.locator('.modal-title').click();
  for (const focus of ['in the window', 'nowhere']) {
    if (focus === 'nowhere') await win.evaluate(() => document.activeElement.blur());
    for (const key of ['Delete', 'n', 'Control+x', 'Control+1', 'Control+3', 'Control+z']) await win.keyboard.press(key);
  }
  assert.ok(await addWindow.isVisible(), 'a click beside the window does not close it');
  await win.keyboard.press('Escape');
  await addWindow.waitFor({ state: 'detached' });
  assert.ok(await cardOf('The bridge').isVisible(), 'still the Timeline');
  await save();
  assert.deepEqual(await everyFile(), beforeAll, 'cancelling changes nothing');
  assert.equal(await scenesOf('n1'), 'x # The road # The end');
  await follows();
  assert.deepEqual(await questions(), byDate, 'the next time, the paths start by date again');
  await dragPath('The river', 'The forest');
  await leaveOut('The mountain');
  assert.deepEqual(await win.getByTestId('add-place').locator('option').allInnerTexts(), ['The end of the novel', 'The end of “The road”', 'The end of “The end”']);
  await win.getByTestId('add-place').selectOption({ label: 'The end of “The road”' });
  await add();
  await toasts.getByText('9 scenes added to “Book one”. Ctrl+Z undoes it.').waitFor();
  await save();
  assert.equal(await scenesOf('n1'), 'x # The road s m1 m2 b1 b2 a1 a2 j1 j2 # The end');
  assert.deepEqual(await everyFile(), beforeAll, 'the timeline and the scenes are as they were');
  step('journey 4: everything that follows, the second path first, the first after it, the third left out; cancelling adds nothing');

  // 26. Scenes that are in the novel already
  await follows();
  assert.deepEqual(await ticked(), ['The mountain', 'The cave']);
  assert.ok(await row('The bridge').locator('input').isDisabled());
  assert.match(await row('The bridge').innerText(), /in this novel already/);
  assert.equal(await status(), '9 of the ticked are in this novel already.');
  assert.equal(await addWindow.getByTestId('path-question').count(), 0, 'no question about scenes that stay where they are');
  await picture('some-there-already');
  await row('The mountain').click();
  await row('The cave').click();
  assert.ok(await addButton.isDisabled());
  assert.equal(await status(), 'Everything that is ticked is in this novel already.');
  await win.getByTestId('add-search').fill('mount');
  assert.equal(await addWindow.getByTestId('add-row').count(), 1);
  await row('The mountain').click();
  await win.getByTestId('add-search').fill('');
  assert.deepEqual(await ticked(), ['The mountain'], 'a search keeps what is ticked');
  await add();
  await toasts.getByText('1 scene added to “Book one”. 9 were in it already.').waitFor();
  await save();
  assert.equal(await scenesOf('n1'), 'x # The road s m1 m2 b1 b2 a1 a2 j1 j2 # The end c1', 'at the end of the novel');
  // selected cards, to a chapter
  await win.keyboard.press('Control+z');
  await until('undo', async () => !(await scenesOf('n1')).includes('c1'));
  await win.keyboard.press('Control+z');
  await until('undo of the adding before', async () => (await scenesOf('n1')) === 'x # The road # The end');
  await win.keyboard.press('f');
  await cardOf('The inn').click();
  await cardOf('The bridge').click({ modifiers: ['Control'] });
  await cardOf('The bridge').click({ button: 'right' });
  await win.getByTestId('cm-add-to-novel').click();
  await win.getByTestId('add-place').selectOption({ label: 'The end of “The end”' });
  await add();
  await save();
  assert.equal(await scenesOf('n1'), 'x # The road # The end s m1');
  step('scenes in the novel already are skipped and counted; selected cards go into a chapter; the Timeline undoes each adding');

  // 27. A branch inside a path, lines that start separately and meet later, and a changed answer
  const nested = world(
    { s: 'The start', a: 'Path A', a1: 'Inner one', a2: 'Inner two', b: 'Path B', r1: 'Line one', r2: 'Line two', j: 'The meeting' },
    's>a s>b a>a1 a>a2 r1>j r2>j',
    { tags: { s: day(312, 'Frost', 1) } },
  );
  await fresh({ 'Book one': [] }, nested);
  await goTo('2');
  await win.getByTestId('group-by').selectOption('none');
  await listItem('The start').click({ button: 'right' });
  await win.getByTestId('cm-add-following').click();
  assert.deepEqual(await questions(), [['1|Path A|undated · 3 scenes', '2|Path B|undated · 1 scene'], ['1|Inner one|undated · 1 scene', '2|Inner two|undated · 1 scene']], 'the outer branch first, then the one inside');
  await dragPath('Path B', 'Path A');
  await dragPath('Inner two', 'Inner one');
  assert.deepEqual(await willBe(), ['The start', 'Path B', 'Path A', 'Inner two', 'Inner one']);
  // the lines are ticked by hand in the same window
  for (const t of ['Line one', 'Line two', 'The meeting']) await row(t).click();
  assert.equal(await addWindow.getByTestId('path-question').count(), 3, 'the questions with an answer stay');
  assert.match(await addWindow.getByTestId('path-question').last().innerText(), /Several lines start separately and meet later/);
  await dragPath('Line two', 'Line one');
  await picture('three-questions');
  assert.deepEqual(await willBe(), ['The start', 'Path B', 'Path A', 'Inner two', 'Inner one', 'Line two', 'Line one', 'The meeting']);
  // leaving the path out takes its inner question away
  await leaveOut('Path A');
  assert.equal(await addWindow.getByTestId('path-question').count(), 2);
  assert.deepEqual((await questions())[0], ['1|Path B|undated · 1 scene', '–|Path A|undated · 3 scenes'], 'one path is left, so there is nothing to put in order');
  assert.deepEqual(await willBe(), ['The start', 'Path B', 'Line two', 'Line one', 'The meeting']);
  await leaveOut('Path A');
  assert.deepEqual(await willBe(), ['The start', 'Path B', 'Path A', 'Inner two', 'Inner one', 'Line two', 'Line one', 'The meeting'], 'every answer is kept, also about the branch inside');
  await add();
  await save();
  assert.equal(await scenesOf('n1'), 's b a a2 a1 r2 r1 j');
  step('a branch inside a path and lines that meet later can be put in order in one window, and an answer can be changed');

}

if (part('lists')) {
  // 28. A tick box for a whole group
  const inCategory = (name) => `category: ${name}\n`;
  await fresh({ 'Book one': [{ scene: 'b' }] }, world({ a: 'Alpha', b: 'Beta', c: 'Gamma', d: 'Delta', e: 'Epsilon' }, '', { lore: ['c'], tags: { a: inCategory('One'), b: inCategory('One'), c: inCategory('One'), d: inCategory('Two'), e: inCategory('Three') } }));
  await goTo('3');
  await win.getByTestId('novel-add-scenes').click();
  await addWindow.waitFor();
  const groupBox = (label) => addWindow.locator('.add-group').filter({ hasText: new RegExp(`^${label}`, 'i') }).getByTestId('add-group-tick');
  const boxOf = async (label) => groupBox(label).evaluate((b) => (b.disabled ? 'off' : b.indeterminate ? 'some' : b.checked ? 'all' : 'none'));
  assert.equal(await boxOf('One'), 'none');
  await groupBox('One').click();
  assert.deepEqual(await ticked(), ['Alpha', 'Gamma'], 'also lore; not the scene that is in the novel already');
  assert.equal(await boxOf('One'), 'all');
  assert.equal(await boxOf('Two'), 'none');
  await picture('group-ticked');
  await row('Gamma').click();
  assert.equal(await boxOf('One'), 'some');
  await addWindow.locator('.add-group-head').filter({ hasText: /^One/i }).locator('span').click(); // the name works too
  assert.deepEqual(await ticked(), ['Alpha', 'Gamma'], 'the rest is ticked first');
  await groupBox('One').click();
  assert.deepEqual(await ticked(), []);
  // Shift+click takes everything in between, on the title and on the box, and gives it the state that this one gets
  await row('Alpha').click();
  await row('Epsilon').click({ modifiers: ['Shift'] });
  assert.deepEqual(await ticked(), ['Alpha', 'Gamma', 'Delta', 'Epsilon']);
  assert.equal(await status(), '', 'what is in the novel already is passed over');
  await row('Gamma').locator('input').click({ modifiers: ['Shift'] });
  assert.deepEqual(await ticked(), ['Alpha']);
  await row('Alpha').click();
  await win.getByTestId('add-search').fill('ta');
  await row('Beta').waitFor();
  await row('Delta').click();
  await win.getByTestId('add-search').fill('a');
  await row('Alpha').click({ modifiers: ['Shift'] });
  await win.getByTestId('add-search').fill('');
  assert.deepEqual(await ticked(), ['Alpha', 'Gamma', 'Delta'], 'also after another search');
  for (const t of ['Alpha', 'Gamma', 'Delta']) await row(t).click();
  await win.getByTestId('add-search').fill('alp');
  await groupBox('One').click();
  await win.getByTestId('add-search').fill('');
  assert.deepEqual(await ticked(), ['Alpha'], 'with a search: only what it shows');
  await groupBox('Two').click();
  await add();
  await saved(['b: Beta.', 'a: Alpha.', 'd: Delta.'], 'n1');
  await win.getByTestId('novel-add-scenes').click();
  assert.equal(await boxOf('Two'), 'off', 'everything in it is in the novel');
  await win.getByTestId('add-cancel').click();
  step('a tick box ticks a whole group, or what the search shows of it, without what is in the novel already; Shift+click ticks everything in between');

  // 29. Shift+click in both lists, and dragging several entries to a category
  await fresh({}, world({ a: 'Alpha', b: 'Beta', c: 'Gamma', d: 'Delta', e: 'Epsilon', z: 'Zeta' }, '', { tags: { a: inCategory('One'), b: inCategory('One'), c: inCategory('One'), d: inCategory('Two'), e: inCategory('Two'), z: inCategory('Three') } }));
  await goTo('2');
  const [ctrl, shift] = [{ modifiers: ['Control'] }, { modifiers: ['Shift'] }];
  const takes = async (expected, what) => assert.equal((await selected()).join(' '), expected, what);
  await listItem('Beta').click();
  await listItem('Epsilon').click(shift);
  await takes('Beta Gamma Delta Epsilon', 'everything in between, across groups');
  assert.equal(await win.getByTestId('tab').count(), 1, 'nothing is opened');
  await win.getByTestId('multi-inspector').getByText('4 entries selected').waitFor();
  await listItem('Alpha').click(shift);
  await takes('Alpha Beta', 'again from the one that was clicked last');
  await listItem('Zeta').click(ctrl);
  await takes('Alpha Beta Zeta', 'Ctrl+click still adds one');
  await listItem('Epsilon').click({ modifiers: ['Control', 'Shift'] });
  await takes('Alpha Beta Epsilon Zeta', 'both keys add everything in between');
  await listItem('Beta').click(ctrl);
  await takes('Alpha Epsilon Zeta', 'and Ctrl+click takes one out');
  // only what the list shows: not what is in a closed group, or left out by a search
  await win.getByTestId('group-Two').locator('.group-head').click();
  await listItem('Gamma').click();
  await listItem('Zeta').click(shift);
  await win.getByTestId('group-Two').locator('.group-head').click();
  await takes('Gamma Zeta', 'a closed group');
  await listItem('Beta').click();
  const find = win.getByTestId('entry-list').locator('.entry-search');
  await find.fill('eta');
  await listItem('Zeta').click(shift);
  await find.fill('gam');
  await listItem('Gamma').click(shift);
  await find.fill('');
  await takes('Beta Gamma Zeta', 'with a search; when the last one is not shown, one is added');
  // dragging one of them takes all of them along
  await save();
  const filesThen = await everyFile();
  const categoryOf = async (label) => (await win.getByTestId(`group-${label}`).locator('.ei-title').allInnerTexts()).join(' ');
  const head = (label) => win.getByTestId(`group-${label}`).locator('.group-head');
  await listItem('Beta').dragTo(head('Two'));
  assert.equal(await categoryOf('Two'), 'Beta Delta Epsilon Gamma Zeta');
  assert.equal(await categoryOf('One'), 'Alpha');
  await takes('Beta Gamma Zeta', 'and they stay selected');
  await save();
  for (const id of ['b', 'c', 'z']) assert.match(await raw(id), /^category: Two$/m);
  assert.match(await raw('a'), /^category: One$/m);
  await listItem('Alpha').dragTo(head('Three'));
  assert.equal(await categoryOf('Three'), 'Alpha', 'one that is not selected goes by itself');
  assert.equal(await categoryOf('Two'), 'Beta Delta Epsilon Gamma Zeta');
  const tabsThen = await win.getByTestId('tab').count();
  await listItem('Zeta').dragTo(win.getByTestId('pane-0').locator('.pane-scroll'));
  await until('a pane opens only the one that is dragged', async () => (await win.getByTestId('tab').count()) === tabsThen + 1);
  await goTo('1');
  await win.keyboard.press('Control+z');
  await win.keyboard.press('Control+z');
  await save();
  assert.deepEqual(await everyFile(), filesThen, 'one undo for each drag');
  // the list beside the timeline, and the cards, where Shift+click still adds one
  if (!(await win.getByTestId('timeline-entry-list').count())) await win.getByTestId('toggle-entry-list').click();
  const marked = async () => (await win.getByTestId('timeline-entry-list').locator('.tl-row.on .tl-row-title').allInnerTexts()).join(' ');
  await timelineRow('Epsilon').click();
  await timelineRow('Beta').click(shift);
  assert.equal(await marked(), 'Beta Gamma Delta Epsilon');
  assert.equal(await win.evaluate(() => getSelection().toString()), '', 'no text is selected');
  await timelineRow('Zeta').click(shift);
  assert.equal(await marked(), 'Epsilon Zeta');
  await timelineRow('Alpha').click(ctrl);
  assert.equal(await marked(), 'Alpha Epsilon Zeta');
  await win.keyboard.press('Escape');
  await win.keyboard.press('f');
  const cards = win.locator('.card');
  await cards.nth(0).click();
  await cards.nth(3).click(shift);
  assert.equal(await win.locator('.card.selected').count(), 2, 'cards: one more, not everything in between');
  await win.getByTestId('toggle-entry-list').click();
  step('Shift+click takes everything in between in both lists, and Ctrl+click one; dragging moves all selected entries to a category, with one undo');
}

if (part('place')) {
  // 30. The novel opens at the line that was left: with a window that shows only a part of a scene
  const lineOf = (id, n) => `${allTitles[id]}, line ${n}.`;
  const long = (id) => Array.from({ length: 40 }, (_, i) => (id === 'l' && i === 29 ? `${lineOf(id, 30)} It named the [old tower](entry:t).` : lineOf(id, i + 1)));
  const kept = { ...texts };
  for (const id of ['p', 'l', 'm', 'r']) texts[id] = long(id);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 500));
  /** the words before and after the cursor in its line, and whether that line can be seen */
  const cursor = () =>
    page.evaluate((el) => {
      const { view, state } = el.editor;
      const { $head } = state.selection;
      const text = $head.parent.textContent;
      const line = view.coordsAtPos($head.pos);
      const box = document.querySelector('.novel-pane .pane-scroll').getBoundingClientRect();
      return { at: `${text.slice(0, $head.parentOffset)}^${text.slice($head.parentOffset)}`, seen: line.top >= box.top && line.bottom <= box.bottom };
    });
  const opensAt = async (at, what) => {
    await page.waitFor();
    assert.deepEqual(await cursor(), { at, seen: true }, what);
    assert.equal(await page.evaluate((el) => document.activeElement === el), true, `${what}: it can be typed in at once`);
  };
  /** the page knows of a key press a moment later */
  const arrives = async (at) => {
    let now;
    await until(`the cursor is at ${at}`, async () => (now = (await cursor()).at) === at).catch((e) => {
      throw new Error(`${e.message}, but it is at ${now}`);
    });
  };
  /** close the project with the novel open, and open it again */
  const again = async () => {
    await closeProject();
    await reopen();
  };
  await fresh();
  await save(); // files made by hand are written in the app's own form first
  const entryFiles = async () => Promise.all((await entryNames()).map((f) => fs.readFile(path.join(projectDir, 'entries', f), 'utf8')));
  const filesBefore = await entryFiles();
  const middle = 'The market, li^ne 25.';
  await cursorAfter('m', 'market, li');
  for (let i = 1; i < 25; i++) await win.keyboard.press('ArrowDown');
  await arrives(middle);
  for (const [what, leave] of [
    ['from the Timeline', () => goTo('1')],
    ['from Write', () => goTo('2')],
    ['from Write, where a scene of the novel was opened', async () => (await goTo('2'), await listItem('The letter').click())],
  ]) {
    await leave();
    await goTo('3');
    await opensAt(middle, what);
  }
  await again();
  await opensAt(middle, 'after opening the project again');
  // a link: the line with the link, although the cursor was in another scene
  await page.locator('a.entry-link').click({ modifiers: ['Control'] });
  await win.getByTestId('tab').filter({ hasText: 'The old tower' }).waitFor();
  await goTo('3');
  await opensAt('The letter, line 30. It named the ^old tower.', 'after a link');
  // a chapter title is a line too
  await cursorAfter('The end', 'The en');
  await arrives('The en^d');
  await goTo('1');
  await goTo('3');
  await opensAt('The en^d', 'in a chapter title');
  await again();
  await opensAt('The en^d', 'in a chapter title, after opening the project again');
  assert.deepEqual(await entryFiles(), filesBefore, 'no entry was written');
  await win.keyboard.type('XX');
  await arrives('The enXX^d');
  await undo();
  step('the novel opens at the line that was left: from the Timeline, from Write, after a link and after opening the project again');

  // 31. Each novel has its own place
  await cursorAfter('p', 'before, li');
  await novelMenu('novel-choose-1');
  await sceneRow('After the rain').click();
  await page.evaluate((el) => el.editor.view.focus()); // as the app does it; with page.focus() a key within 20 ms starts from the old place
  for (let i = 1; i < 20; i++) await win.keyboard.press('ArrowDown');
  const second = '^After the rain, line 20.';
  await arrives(second);
  await novelMenu('novel-choose-0');
  await opensAt('Years before, li^ne 1.', 'back in the first novel');
  await novelMenu('novel-choose-1');
  await opensAt(second, 'back in the second novel');
  await again();
  await opensAt(second, 'the second novel after opening the project again');
  await novelMenu('novel-choose-0');
  await opensAt('Years before, li^ne 1.', 'the first novel after opening the project again');
  step('each novel opens at its own place, also after opening the project again');

  // 32. The text changed elsewhere, so that the place is past its end; and a project that was saved before novels had a place of their own
  await novelMenu('novel-choose-1');
  await closeProject();
  const rain = path.join(projectDir, 'entries', await fileOf('r'));
  await fs.writeFile(rain, (await fs.readFile(rain, 'utf8')).replace(/line 1\.[^]*/, 'line 1.\n'));
  await reopen();
  await opensAt('After the rain, line 1.^', 'past the end');
  await closeProject();
  const settingsFile = path.join(projectDir, 'project.json');
  const settings = JSON.parse(await fs.readFile(settingsFile, 'utf8'));
  const { places, ...rest } = settings.view.workspace;
  assert.deepEqual(Object.keys(places), ['n1', 'n2']);
  assert.deepEqual(Object.keys(rest).slice(-2), ['timelineList', 'novel'], 'the rest is as it was');
  settings.view.workspace = { ...rest, mode: 'timeline', novel: 'n1', novelScene: 'm' };
  const old = JSON.stringify(settings, null, 2) + '\n';
  await fs.writeFile(settingsFile, old);
  await open();
  await win.waitForTimeout(900);
  assert.equal(await win.getByTestId('save-state').innerText(), 'Saved');
  assert.equal(await fs.readFile(settingsFile, 'utf8'), old, 'opening an older project changes nothing');
  await goTo('3');
  await opensAt('^The market, line 1.', 'the scene that was remembered');
  await novelMenu('novel-choose-1');
  await opensAt('^The market, line 1.', 'a novel without a place opens at its first scene');
  Object.assign(texts, kept);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900));
  step('a place past the end is the end of that scene; a project from before opens as it did');
}

if (part('missing')) {
  // 33. A scene whose file is missing is a grey row at its place, which can be moved and taken out
  const withGap = [{ scene: 'lost1' }, book[0], book[1], { scene: 'lost2' }, ...book.slice(2)];
  await fresh({ 'Book one': withGap, 'Only lost': [{ scene: 'lost2' }] });
  const panelRows = () => win.locator('.novel-panel [data-item]').evaluateAll((all) => all.map((r) => r.querySelector('.nr-title').textContent));
  const titlesOf = (list) => list.map((x) => (x.scene ? allTitles[x.scene] ?? 'file missing' : x.title));
  const missingRow = (i) => win.getByTestId('novel-missing-row').nth(i);
  const half = async (row, part) => ({ targetPosition: { x: 40, y: (await row.boundingBox()).height * part } });
  /** the rows are these, the file says the same, and the page shows the scenes that are there */
  const listIs = async (expected, what) => {
    await until(`${what}: ${titlesOf(expected)}`, async () => (await panelRows()).join() === titlesOf(expected).join());
    assert.deepEqual(await lines(), asWritten(expected.filter((x) => !x.scene || texts[x.scene])), `${what}: the page`);
    await save();
    assert.deepEqual(await listOf('n1'), expected, `${what}: the file`);
  };
  await listIs(withGap, 'as it opens');
  assert.match(await win.getByTestId('novel-footer').innerText(), /^40 words\s+1 min read/);
  await picture('missing');
  assert.equal(await footerWords(), 40, 'a missing scene has no words');
  assert.match(await missingRow(0).getAttribute('title'), /--lost1\.md/);
  const colour = (row) => row.locator('.nr-title').evaluate((el) => getComputedStyle(el).color);
  assert.notEqual(await colour(missingRow(0)), await colour(sceneRow('The market')), 'it is grey');
  await sceneRow('The letter').click();
  await missingRow(1).click(); // there is nothing to go to
  assert.equal(await win.locator('.novel-row[aria-current]').innerText().then((t) => t.split('\n')[0]), 'The letter');
  await sceneRow('After the rain').dragTo(missingRow(1), await half(missingRow(1), 0.8));
  const [l1, p, l, l2, c1, m, f, c2, r] = withGap;
  await listIs([l1, p, l, l2, r, c1, m, f, c2], 'a scene is dragged to just below the grey row');
  await page.focus();
  await undo();
  await listIs(withGap, 'undone');
  await sceneRow('The letter').dragTo(sceneRow('The flight'), await half(sceneRow('The flight'), 0.8));
  await listIs([l1, p, l2, c1, m, f, l, c2, r], 'the scene above it is dragged away, and the grey row stays');
  await undo();
  await listIs(withGap, 'undone again');
  await missingRow(1).dragTo(sceneRow('Years before'), await half(sceneRow('Years before'), 0.2));
  await listIs([l1, l2, p, l, c1, m, f, c2, r], 'the grey row is dragged');
  await undo();
  await listIs(withGap, 'after undoing all of it');
  await missingRow(1).click({ button: 'right' });
  assert.deepEqual(await win.locator('.context-menu button').allInnerTexts(), ['Take out of novel']);
  await win.getByTestId('cm-take-out').click();
  await toasts.getByText('The scene with the missing file was taken out of the novel').waitFor();
  await listIs([l1, p, l, c1, m, f, c2, r], 'taken out');
  assert.deepEqual(await listOf('n2'), [l2], 'the other novel still has it');
  await undo();
  await listIs(withGap, 'one undo puts it back');
  await redo();
  await undo();
  // a novel with nothing else in it
  await novelMenu('novel-choose-1');
  await until('the other novel', async () => (await panelRows()).join() === 'file missing');
  assert.match(await win.getByTestId('novel-footer').innerText(), /^0 words\s+0 min read/);
  await win.getByTestId('novel-first-scene').click();
  await until('a new scene below it', async () => (await panelRows()).join() === 'file missing,New scene');
  await undo();
  await win.getByTestId('novel-first-scene').waitFor();
  await novelMenu('novel-choose-0');
  await listIs(withGap, 'the first novel again');
  // the file is back
  await closeProject();
  await fs.writeFile(path.join(projectDir, 'entries', 'found--lost2.md'), entry('lost2', 'Found again', 'scene', '', 'It was here.'));
  await reopen();
  assert.deepEqual(await panelRows(), titlesOf(withGap).map((t, i) => (i === 3 ? 'Found again' : t)));
  assert.equal((await lines())[2], 'lost2: It was here.');
  step('a scene with a missing file is a grey row at its place, which can be moved and taken out; when the file is back, so is the scene');

  // 34. The right-click menu of a chapter title on the page
  await fresh();
  const title = page.locator('h2', { hasText: 'The road' });
  await cursorAfter('p', 'crown');
  await title.click({ button: 'right' });
  const inMenu = await win.locator('.context-menu button').allInnerTexts();
  for (const item of ['New scene', 'Add scenes here', 'Remove chapter']) assert.ok(inMenu.some((t) => t.startsWith(item)), `${item} in ${inMenu}`);
  for (const item of ['Split scene here', 'Start chapter here', 'Take out of novel']) assert.ok(!inMenu.some((t) => t.startsWith(item)), `no ${item}`);
  await picture('chapter-menu');
  await win.getByTestId('cm-add-scenes').click();
  assert.equal(await win.getByTestId('add-place').locator('option:checked').innerText(), 'The end of “The road”');
  await row('The old tower').click();
  await add();
  await until('it is on the page', async () => (await lines()).length === start.length + 1);
  const t = asWritten([{ scene: 't' }]);
  await shows([...start.slice(0, 5), ...t, ...start.slice(5)]);
  await saved([...start.slice(0, 5), ...t, ...start.slice(5)]);
  await page.focus();
  await undo();
  await fromMenu(title, 'cm-remove-chapter');
  await shows(start.filter((x) => x !== '# The road'));
  await saved(start.filter((x) => x !== '# The road'));
  await page.focus();
  await undo();
  await saved(start);
  await paragraphOf('m').click({ button: 'right' });
  for (const item of ['cm-add-scenes', 'cm-remove-chapter']) assert.equal(await win.getByTestId(item).count(), 0, `${item} in a scene`);
  await win.keyboard.press('Escape');
  step('the right-click menu of a chapter title on the page adds scenes to that chapter, and removes its title');
}

if (part('menus')) {
  // 35. A right-click menu with a greyed-out row under the mouse, and the arrow keys before a row is chosen
  const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`e${i}`, `Road ${String(i + 1).padStart(2, '0')}`]));
  await fresh({ Roads: [{ scene: 'e0' }, { scene: 'e1' }] }, { titles: many });
  await save();
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('clipboard:read');
    ipcMain.handle('clipboard:read', () => ''); // nothing was copied
  });
  await goTo('1');
  const menu = win.getByTestId('context-menu');
  const lit = () => menu.locator('.cm-item.active:not(:disabled)').allInnerTexts().then((all) => all.map((t) => t.split('\n')[0]).join());
  const usable = await (async () => {
    await cardOf('Road 01').click({ button: 'right' });
    await menu.waitFor();
    return menu.locator('.cm-item:not(:disabled)').allInnerTexts().then((all) => all.map((t) => t.split('\n')[0]));
  })();
  const [first, last] = [usable[0], usable.at(-1)];
  assert.ok(usable.length > 5 && first !== last, usable.join());
  const greyed = menu.getByTestId('cm-paste-after');
  assert.equal(await greyed.isDisabled(), true);
  const contents = async () => JSON.stringify(await Promise.all([...(await entryNames()).map((f) => `entries/${f}`), 'timeline.json', 'novels/roads--n1.json'].map((f) => fs.readFile(path.join(projectDir, f), 'utf8'))));
  const untouched = await contents();
  const wrong = []; // every case is tried, so that a failure names all of them
  const expects = async (what, now, wanted) => {
    if (now !== wanted) wrong.push(`${what}: ${now || 'no row'} instead of ${wanted || 'no row'}`);
  };
  const again = async () => {
    if (await menu.count()) await win.keyboard.press('Escape');
    await win.mouse.move(700, 20);
    await cardOf('Road 01').click({ button: 'right' });
    await menu.waitFor();
    await win.mouse.move(700, 20);
  };
  await again();
  await win.keyboard.press('ArrowUp');
  await expects('ArrowUp with no row chosen', await lit(), last);
  await win.keyboard.press('ArrowDown');
  await expects('ArrowDown on the last row', await lit(), first);
  await win.keyboard.press('ArrowUp');
  await expects('ArrowUp on the first row', await lit(), last);
  await win.keyboard.press('ArrowUp');
  await expects('ArrowUp on the last row', await lit(), usable.at(-2));
  await again();
  await win.keyboard.press('ArrowDown');
  await expects('ArrowDown with no row chosen', await lit(), first);
  await again();
  await greyed.hover({ force: true });
  await expects('the mouse on a greyed-out row', await lit(), '');
  await win.keyboard.press('Enter');
  await win.waitForTimeout(200);
  await expects('Enter on a greyed-out row', `${await menu.count()} menu, ${await toasts.getByText('nothing to paste').count()} messages`, '1 menu, 0 messages');
  await again();
  await greyed.hover({ force: true });
  await win.keyboard.press('ArrowUp');
  await expects('ArrowUp from a greyed-out row', await lit(), last);
  await again();
  await greyed.hover({ force: true });
  await win.keyboard.press('ArrowDown');
  await expects('ArrowDown from a greyed-out row', await lit(), first);
  await win.keyboard.press('Escape');
  await save();
  assert.equal(await contents(), untouched, 'nothing in the project changed');

  // 36. The list for choosing an entry to link to, longer than its box, with the mouse resting on it
  await goTo('3');
  await select(['e0', 'Road 01'], ['e0', 'Road']);
  await paragraphOf('e0').click({ button: 'right', position: { x: 12, y: 12 } });
  await win.getByTestId('cm-link-entry').click();
  const picker = win.getByTestId('entry-picker');
  await win.addStyleTag({ content: '.entry-picker * { transition: none !important; }' }); // a colour that fades is not a choice
  await win.getByTestId('entry-picker-input').fill('Road');
  const box = picker.locator('.entry-picker-list');
  const rows = await box.locator('button').count();
  assert.equal(rows, 32, 'the other 29 entries, and three rows for a new one');
  const r = await box.boundingBox();
  assert.ok(await box.evaluate((el) => el.scrollHeight > el.clientHeight * 2), 'it is longer than its box');
  /** the number of the chosen row, and whether all of it can be seen */
  const chosen = () =>
    box.evaluate((el) => {
      const all = [...el.querySelectorAll('button')];
      const coloured = all.flatMap((b, i) => (getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)' ? [i] : [])); // what looks chosen
      const i = all.findIndex((b) => b.classList.contains('active'));
      if (coloured.join() !== `${i}`) return `${i} chosen, but ${coloured} lit`;
      const [a, b] = [all[i]?.getBoundingClientRect(), el.getBoundingClientRect()];
      return `${i} ${a && a.top >= b.top - 1 && a.bottom <= b.bottom + 1 ? 'seen' : 'out of sight'}`;
    });
  await win.mouse.move(r.x + 40, r.y + r.height / 2);
  // a key pressed before the app has noticed the mouse would come first, and the mouse would then take the choice back
  const resting = await box.evaluate((el, [x, y]) => [...el.querySelectorAll('button')].indexOf(document.elementFromPoint(x, y).closest('button')), [r.x + 40, r.y + r.height / 2]);
  assert.ok(resting > 1, `the mouse is on the list: row ${resting}`);
  for (let i = 0; i < 200 && (await chosen()) !== `${resting} seen`; i++) await win.waitForTimeout(25);
  assert.equal(await chosen(), `${resting} seen`, 'the row under the mouse is lit');
  await win.keyboard.press('ArrowUp'); // the keys go on from where the mouse is
  const begin = Number((await chosen()).split(' ')[0]);
  const walk = async (key, from, to) => {
    for (let i = from; i !== to; ) {
      await win.keyboard.press(key);
      i += key === 'ArrowDown' ? 1 : -1;
      await win.waitForTimeout(25); // the page tells which row is under the mouse a moment after it scrolled
      if ((await chosen()) !== `${i} seen`) return wrong.push(`${key} to row ${i}: ${await chosen()}`);
    }
  };
  await walk('ArrowDown', begin, rows - 1);
  await picture('picker');
  await walk('ArrowUp', Number((await chosen()).split(' ')[0]), 0);
  // typing goes to the first row, also with the mouse on another one
  await win.keyboard.type(' ');
  await win.waitForTimeout(150);
  await expects('typing with the mouse on the list', await chosen(), '0 seen');
  await win.mouse.move(r.x + 42, r.y + r.height / 2 + 2);
  await win.waitForTimeout(100);
  await expects('the mouse moves again', String(!(await chosen()).startsWith('0 ')), 'true');
  await win.keyboard.press('ArrowDown');
  await win.mouse.wheel(0, 240);
  await win.waitForTimeout(300);
  const there = await box.evaluate((el, [x, y]) => [...el.querySelectorAll('button')].indexOf(document.elementFromPoint(x, y).closest('button')), [r.x + 42, r.y + r.height / 2 + 2]);
  assert.ok(there > 8, `the wheel turned the list: row ${there}`);
  await expects('the wheel gives the choice back to the mouse', await chosen(), `${there} seen`);
  await win.mouse.move(700, 20);
  assert.deepEqual(wrong, []);
  // Enter links the row that is lit
  await win.getByTestId('entry-picker-input').fill('Road');
  for (let i = 0; i < 20; i++) await win.keyboard.press('ArrowDown');
  const title = await box.locator('button.active .title').innerText();
  await win.keyboard.press('Enter');
  await save();
  const target = Object.keys(many).find((id) => many[id] === title);
  assert.ok((await body('e0')).includes(`(entry:${target})`), `linked to ${title}: ${await body('e0')}`);
  step('the arrow keys start at the first and last row of a menu, Enter does nothing on a greyed-out one; the list for a link keeps the chosen row in sight');
}

if (part('page')) {
  // 28. From the novel view, right after typing: undo and redo on the page, and the files
  await fresh();
  await save();
  const linksThen = await timeline();
  await cursorAfter('l', 'old');
  await win.keyboard.type(' indeed');
  await win.getByTestId('novel-add-scenes').click();
  await addWindow.waitFor();
  assert.equal(await win.getByTestId('add-novel').locator('option:checked').innerText(), 'Book one');
  assert.equal(await win.getByTestId('add-place').locator('option:checked').innerText(), 'After “The letter”');
  assert.deepEqual(await ticked(), []);
  assert.equal(await status(), 'Nothing to add yet.');
  assert.ok(await addButton.isDisabled());
  await picture('from-the-novel');
  assert.equal(await row('The letter').locator('input').isDisabled(), true);
  await row('The old tower').click(); // lore can be added by hand
  await add();
  const typed = start.map((x) => x.replace('was old.', 'was old indeed.'));
  const withTower = [...typed.slice(0, 2), 't: A tower of black stone.', ...typed.slice(2)];
  await shows(withTower, 'after the current scene, with the typed text');
  await toasts.getByText('1 scene added to “Book one”. Ctrl+Z undoes it.').waitFor();
  await saved(withTower);
  assert.equal(await win.getByTestId('entry-title').inputValue(), 'The old tower', 'the details panel follows the cursor');
  await win.keyboard.type('Now ');
  assert.match((await lines())[2], /^t: Now A tower/, 'the cursor is in the scene that was added');
  await undo();
  await undo();
  await shows(typed, 'undo takes the scene out and keeps the text');
  await saved(typed);
  await undo();
  await shows(start, 'the next undo is about the typing');
  await saved(start);
  await redo();
  await redo();
  await shows(withTower, 'redo');
  await saved(withTower);
  const linksNow = await timeline();
  assert.deepEqual(linksNow.links, linksThen.links, 'no connection changed');
  for (const [id, place] of Object.entries(linksThen.manual ?? {})) assert.deepEqual(linksNow.manual[id], place, 'nor a place on the timeline');
  assert.deepEqual(await listOf('n2'), short, 'nor the other novel');
  await undo();
  await undo();
  await saved(start);
  step('“Add scenes” in the novel view, right after typing: after the current scene, undone and redone on the page, with the files');

  // 29. "Add scenes here" on a chapter, a chapter title as the current place, other places, and cancelling
  await fresh({ 'Book one': [{ scene: 'l' }, { chapter: 'c1', title: 'The road' }, { scene: 'm' }, { chapter: 'c2', title: 'The end' }], 'Short version': short });
  const from = asWritten([{ scene: 'l' }, { title: 'The road' }, { scene: 'm' }, { title: 'The end' }]);
  const [p, f, r, t] = asWritten([{ scene: 'p' }, { scene: 'f' }, { scene: 'r' }, { scene: 't' }]);
  const added = async (what, expected) => {
    await shows(expected, what);
    await saved(expected);
    await undo();
    await shows(from, `${what}, undone`);
    await saved(from);
    await redo();
    await saved(expected);
    await undo();
    await saved(from);
  };
  await cursorAfter('The road', 'The road');
  await win.keyboard.type(' north');
  const label = await win.evaluate(async () => {
    document.querySelector('[data-testid="novel-add-scenes"]').click();
    await new Promise(requestAnimationFrame);
    return document.querySelector('[data-testid="add-place"]').selectedOptions[0].textContent;
  });
  assert.equal(label, 'The start of “The road north”', 'the window opens with what was just typed');
  await win.getByTestId('add-cancel').click();
  await undo();
  await saved(from);
  await fromMenu(chapterRow('The road'), 'cm-add-scenes');
  assert.equal(await win.getByTestId('add-place').locator('option:checked').innerText(), 'The end of “The road”');
  for (const title of ['After the rain', 'The flight', 'Years before']) await row(title).click();
  assert.deepEqual(await willBe(), ['Years before', 'The flight', 'After the rain'], 'by date, the undated one last');
  await add();
  await added('at the end of a chapter', [...from.slice(0, 3), p, f, r, from[3]]);
  await cursorAfter('The road', 'The road');
  await win.getByTestId('novel-add-scenes').click();
  assert.equal(await win.getByTestId('add-place').locator('option:checked').innerText(), 'The start of “The road”');
  await row('The old tower').click();
  await add();
  await added('at the start of a chapter', [...from.slice(0, 2), t, ...from.slice(2)]);
  await win.getByTestId('novel-add-scenes').click();
  await win.getByTestId('add-place').selectOption('end');
  await row('The old tower').click();
  await add();
  await added('at the end of the novel', [...from, t]);
  // several scenes, out of sight: the page goes to the last one, and a second batch follows the first
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 600));
  await cursorAfter('l', 'old');
  await win.getByTestId('novel-add-scenes').click();
  for (const title of ['Years before', 'The flight']) await row(title).click();
  await win.getByTestId('add-place').selectOption('end');
  await add();
  await shows([...from, p, f], 'two scenes at the end');
  assert.ok(await page.evaluate((el) => {
    const box = el.closest('.pane-scroll').getBoundingClientRect();
    const caret = getSelection().getRangeAt(0).getBoundingClientRect();
    return el.querySelector('[data-scene="f"]').contains(getSelection().focusNode) && caret.top >= box.top && caret.bottom <= box.bottom;
  }), 'the page shows the last scene that was added, with the cursor');
  await win.getByTestId('novel-add-scenes').click();
  assert.equal(await win.getByTestId('add-place').locator('option:checked').innerText(), 'After “The flight”');
  await row('After the rain').click();
  await add();
  await shows([...from, p, f, r], 'the second batch follows the first');
  await undo();
  await undo();
  await shows(from, 'both undone');
  await win.keyboard.type(' still');
  assert.match((await lines())[0], /was old still\./, 'undo brings the cursor back to where it was');
  await undo();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900));
  await saved(from);
  await win.getByTestId('novel-add-scenes').click();
  await row('The old tower').click();
  await win.getByTestId('add-cancel').click();
  await shows(from, 'cancelled');
  assert.equal(await page.evaluate((el) => document.activeElement === el), true, 'the page has the focus again');
  // to another novel: that one is not on the page
  await win.getByTestId('novel-add-scenes').click();
  await win.getByTestId('add-novel').selectOption({ label: 'Short version' });
  assert.equal(await win.getByTestId('add-place').count(), 0, 'it has no chapters');
  await row('The old tower').click();
  await add();
  await toasts.getByText('1 scene added to “Short version”. Ctrl+Z in the Timeline undoes it.').waitFor();
  await shows(from, 'the novel on the page stays as it is');
  await saved(from);
  assert.equal(await scenesOf('n2'), 'm r t');
  await cursorAfter('m', 'She ran');
  await win.keyboard.type(' far');
  await saved(from.map((x) => x.replace('She ran.', 'She ran far.')));
  assert.equal(await scenesOf('n2'), 'm r t', 'typing on the page keeps it');
  // a new novel is shown at once
  await win.getByTestId('novel-add-scenes').click();
  await win.getByTestId('add-novel').selectOption({ label: 'New novel' });
  await win.getByTestId('add-novel-name').fill('A third one');
  await row('The letter').click();
  await add();
  await until('the new novel is on the page', async () => /A third one/.test(await win.getByTestId('novel-menu').innerText()));
  await shows([from[0]]);
  step('“Add scenes here” on a chapter, the start of a chapter, the end of the novel, another novel and a new one');

  // 30. An empty novel, and a scene whose text was just changed in a card
  await fresh({ 'Book one': [{ scene: 'l' }], Empty: [] });
  await win.mouse.move(10, 10);
  await page.locator('a.entry-link', { hasText: 'old tower' }).hover();
  await win.getByTestId('entry-card').click();
  await win.getByTestId('card-editor').click();
  await win.keyboard.press('Control+End');
  await win.keyboard.type(' It leans.');
  // at once, before the card passes its text on by itself
  await win.evaluate(async () => {
    for (const what of ['[data-testid="novel-add-scenes"]', '[data-entry-item="t"] input', '[data-testid="add-ok"]']) {
      document.querySelector(what).click();
      await new Promise(requestAnimationFrame);
    }
  });
  assert.deepEqual((await lines()).at(-1), 't: A tower of black stone. It leans.', 'with the text from the card');
  await save();
  assert.equal(await body('t'), 'A tower of black stone. It leans.');
  await novelMenu('novel-choose-1');
  await win.getByTestId('novel-first-add').click();
  assert.equal(await win.getByTestId('add-place').count(), 0);
  await row('The letter').click();
  await row('The market').click();
  await add();
  const both = asWritten([{ scene: 'l' }, { scene: 'm' }]);
  await saved(both, 'n2');
  await win.keyboard.type('Now ');
  assert.match((await lines())[1], /^m: Now The market/, 'the cursor is in the last scene');
  await undo();
  await undo();
  await win.getByTestId('novel-first-add').waitFor();
  assert.deepEqual(await listOf('n2').then(async (x) => (await save(), listOf('n2'))), []);
  await redo();
  await saved(both, 'n2');
  step('scenes go into an empty novel, and a scene goes in with the text that a card just changed');
}

if (part('order')) {
  // 31. The order of both lists and of the export, with the examples from the design
  const target = path.join(base, 'export.md');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, target);
  const year = (n) => `category: All\ntags:\n  - type: era\n    value: Age of Men\n  - type: year\n    value: "${n}"\n`;
  const inOrder = async (expected, what) => {
    await goTo('2');
    assert.equal((await win.getByTestId('entry-list').locator('.ei-title').allInnerTexts()).join(' '), expected, `${what}: the Write list`);
    await win.getByTestId('project-menu').click();
    await fs.rm(target, { force: true });
    await win.getByTestId('pm-export').click();
    await win.getByTestId('export-all').check();
    await win.getByTestId('export-as-md').check();
    await win.getByTestId('export-ok').click();
    await win.getByTestId('export-window').waitFor({ state: 'detached' });
    await until('the export is written', async () => (await fs.stat(target)).size > 0);
    assert.equal([...(await fs.readFile(target, 'utf8')).matchAll(/^# (.+)$/gm)].map((x) => x[1]).join(' '), expected, `${what}: the export`);
    await goTo('1');
    if (!(await win.getByTestId('timeline-entry-list').count())) await win.getByTestId('toggle-entry-list').click();
    assert.equal((await win.getByTestId('timeline-entry-list').locator('.tl-row-title').allInnerTexts()).join(' '), expected, `${what}: the list beside the timeline`);
  };
  /** entries by title with their year; null = undated */
  const small = (years, links) => fresh({}, world(Object.fromEntries(Object.keys(years).map((t) => [t.toLowerCase(), t])), links.toLowerCase(), { lore: ['lore'], tags: Object.fromEntries(Object.entries(years).map(([t, y]) => [t.toLowerCase(), y === null ? 'category: All\n' : year(y)])) }));
  await small({ A900: 900, B100: 100, C450: 450 }, '');
  await inOrder('B100 C450 A900', 'unconnected scenes');
  // the lists follow a new date and a new connection
  await timelineRow('A900').click();
  await win.getByTestId('entry-inspector').getByTestId('date-year').fill('3051');
  await win.getByTestId('entry-inspector').getByTestId('date-year').press('Tab');
  await until('a new date changes the order', async () => (await win.getByTestId('timeline-entry-list').locator('.tl-row-title').allInnerTexts()).join(' ') === 'A900 B100 C450');
  await inOrder('A900 B100 C450', 'after a new date');
  await win.getByRole('button', { name: 'Undo', exact: true }).click();
  await until('and undo', async () => (await win.getByTestId('timeline-entry-list').locator('.tl-row-title').allInnerTexts()).join(' ') === 'B100 C450 A900');
  await small({ Loose: null, D500: 500, U: null, E100: 100 }, 'U>D500');
  await inOrder('E100 U D500 Loose', 'an undated scene before a dated one');
  await small({ B1: null, B2: null, S: null, A1: null, A2: null, J: null }, 'S>A1 S>B1 A1>A2 B1>B2 A2>J B2>J');
  await inOrder('S A1 A2 B1 B2 J', 'two paths without dates');
  // the same six in the window: the writer puts the other path first
  await cardOf('S').click({ button: 'right' });
  await win.getByTestId('cm-add-following').click();
  await dragPath('B1', 'A1');
  assert.deepEqual(await willBe(), ['S', 'B1', 'B2', 'A1', 'A2', 'J']);
  await win.getByTestId('add-cancel').click();
  await small({ S: 100, A1: 200, A2: 400, B1: 150, B2: 300 }, 'S>A1 S>B1 A1>A2 B1>B2');
  await inOrder('S B1 A1 B2 A2', 'two paths with dates');
  await small({ C: null, Lore: null, A: null }, 'A>Lore Lore>C');
  await inOrder('A Lore C', 'through a lore entry');
  await small({ C: null, S: null, A: null }, 'S>A S>C A>C');
  await inOrder('S A C', 'a detour');
  await cardOf('S').click({ button: 'right' });
  await win.getByTestId('cm-add-following').click();
  assert.equal(await addWindow.getByTestId('path-question').count(), 0, 'a detour is not a branch');
  assert.deepEqual(await willBe(), ['S', 'A', 'C']);
  await win.getByTestId('add-cancel').click();
  step('both entry lists and the export have the timeline order of the design, and follow a new date');

  // without a date or connection: in the order in which they were made, and an entry stays where it is when the project is opened again
  const cat = 'category: All\n';
  await fresh({}, world({ apple: 'Apple', hand: 'Handmade', kiwi: 'Kiwi', pear: 'Pear', plum: 'Plum', y: 'Y100', chain1: 'Second', chain2: 'Then' }, 'chain1>chain2', {
    tags: { apple: cat, hand: cat, kiwi: cat, pear: cat, plum: cat, y: year(100), chain1: cat, chain2: cat },
    made: { apple: '2026-03-01T00:00:00.000Z', hand: null, kiwi: null, pear: '2026-01-01T00:00:00.000Z', plum: '2026-02-01T00:00:00.000Z', chain1: '2026-01-15T00:00:00.000Z' },
  }));
  const byMaking = 'Y100 Pear Second Then Plum Apple Handmade Kiwi';
  await inOrder(byMaking, 'without a date');
  await win.getByRole('button', { name: '+ Entry' }).click();
  await win.getByTestId('entry-title').fill('Aardvark');
  await win.getByTestId('entry-title').press('Tab');
  // one that a file made by hand holds gets a title that puts its file first
  await timelineRow('Kiwi').click();
  await win.getByTestId('entry-title').fill('A kiwi');
  await win.getByTestId('entry-title').press('Tab');
  await save();
  const listed = () => win.getByTestId('timeline-entry-list').locator('.tl-row-title').allInnerTexts();
  const [here, files] = [(await listed()).join(' '), await everyFile()];
  assert.equal(here, 'Y100 Pear Second Then Plum Apple Handmade A kiwi Aardvark');
  await closeProject();
  await open();
  if (!(await win.getByTestId('timeline-entry-list').count())) await win.getByTestId('toggle-entry-list').click();
  assert.equal((await listed()).join(' '), here, 'after opening again');
  await save();
  assert.deepEqual(await everyFile(), files);
  step('entries without a date or connection go in the order in which they were made, also after the project is opened again');
}

if (part('versions')) {
  // 37. The file of a scene changes on disk while its novel is open: the page takes over the version that is kept
  const outside = async (id, text) => {
    const f = path.join(projectDir, 'entries', await fileOf(id));
    const t = await fs.readFile(f, 'utf8');
    await fs.writeFile(f, t.slice(0, t.indexOf('\n---\n') + 5) + text);
  };
  const window_ = win.getByTestId('conflict-window');
  const keep = async (which) => {
    await window_.waitFor();
    await win.getByTestId(`conflict-keep-${which}`).click();
    await window_.waitFor({ state: 'detached' });
    await until('everything is saved', async () => (await win.getByTestId('save-state').innerText()) === 'Saved');
  };
  const changed = (texts) => start.map((l) => texts[l[0]] ?? l);
  await fresh();
  await cursorAfter('m', 'She ran.');
  await win.keyboard.type(' Fast.');
  await saved(changed({ m: 'm: The market was loud. Nobody saw her go. | She ran. Fast.' }));

  // the page's own text is kept: nothing moves, and typing goes on
  await outside('m', 'The market, from the other computer.\n\nA second paragraph.');
  await win.keyboard.type(' Far.');
  await window_.waitFor();
  await win.keyboard.type(' not on the page');
  await keep(1);
  await win.keyboard.type(' Away.');
  const kept = changed({ m: 'm: The market was loud. Nobody saw her go. | She ran. Fast. Far. Away.' });
  await shows(kept);
  await saved(kept);

  // the file is kept: it is on the page, the cursor stays in the scene, and the text of the other scenes stays
  await outside('m', 'The market, from the other computer.\n\nA second paragraph.');
  await win.keyboard.type(' Home.');
  await keep(2);
  const taken = changed({ m: 'm: The market, from the other computer. | A second paragraph.' });
  await shows(taken);
  await saved(taken);
  assert.equal(await page.evaluate((el) => el.editor.state.selection.$head.node(1).attrs.id), 'm', 'the cursor is in the scene');
  assert.ok(await page.evaluate((el) => el.contains(document.activeElement)), 'and the page has the focus');
  await cursorAfter('m', 'A second paragraph.');
  await win.keyboard.type(' And more.');
  await saved(changed({ m: 'm: The market, from the other computer. | A second paragraph. And more.' }));
  // undo on the page goes back over it, step by step, and asks nothing
  await undo();
  await until('the typing is undone', async () => (await lines()).join().includes('A second paragraph.,'));
  await shows(taken);
  await undo();
  await until('the choice is undone', async () => (await lines()).join().includes('Away. Home.'));
  await saved(changed({ m: 'm: The market was loud. Nobody saw her go. | She ran. Fast. Far. Away. Home.' }));
  assert.equal(await window_.count(), 0);
  await redo();
  await saved(taken);

  // both are kept: the scene stays as it is on the page, and the other text becomes an entry beside it
  await outside('m', 'A third text.');
  await cursorAfter('m', 'A second paragraph.');
  await win.keyboard.type(' Both.');
  await keep('all');
  const both = changed({ m: 'm: The market, from the other computer. | A second paragraph. Both.' });
  await shows(both);
  await saved(both);
  const copied = (await entryNames()).find((f) => f.startsWith('the-market-copy--'));
  assert.ok((await fs.readFile(path.join(projectDir, 'entries', copied), 'utf8')).endsWith('\n---\nA third text.'));

  // the question comes up over a window that is open, and that one can be used again after it
  await outside('m', 'Under a window.');
  await cursorAfter('m', 'Both.');
  await win.keyboard.type(' Quick.');
  await fromMenu(chapterRow('The road'), 'cm-add-scenes');
  await addWindow.waitFor();
  await window_.waitFor();
  assert.ok(await addWindow.evaluate((el) => !!el.closest('[inert]')), 'the window below it can not be used');
  await win.keyboard.press('Escape');
  await win.waitForTimeout(200);
  assert.deepEqual([await window_.count(), await addWindow.count()], [1, 1], 'Escape closes neither');
  await keep(1);
  assert.ok(await addWindow.evaluate((el) => !el.closest('[inert]') && el.contains(document.activeElement)), 'and it has the focus again');
  assert.ok(await page.evaluate((el) => !!el.closest('[inert]')), 'the page is still behind it');
  await win.keyboard.press('Escape');
  await addWindow.waitFor({ state: 'detached' });
  assert.ok(await page.evaluate((el) => !el.closest('[inert]')));
  await saved(changed({ m: 'm: The market, from the other computer. | A second paragraph. Both. Quick.' }));

  // the scene is changed in the file and only another scene on the page: that one is saved, and nothing is asked before "The market" itself changes
  await outside('m', 'Changed again.');
  await cursorAfter('r', 'silence.');
  await win.keyboard.type(' Then birds.');
  await until('the other scene is saved', async () => (await body('r')).endsWith('Then birds.'));
  assert.equal(await window_.count(), 0);
  // taking the scene out of the novel changes the novel and not the entry
  await fromMenu(sceneRow('The market'), 'cm-take-out');
  await win.waitForTimeout(1200);
  assert.equal(await window_.count(), 0);
  assert.equal(await body('m'), 'Changed again.');
  await closeProject();
  await reopen();
  assert.equal(await body('m'), 'Changed again.', 'the text of the other computer stays');
  // no text is gone: what was not kept is in .trash
  const trash = (await Promise.all((await fs.readdir(path.join(projectDir, '.trash'))).map((f) => fs.readFile(path.join(projectDir, '.trash', f), 'utf8')))).join('\n');
  for (const text of ['Fast. Far. Away. Home.', 'A second paragraph. Both.', 'The market, from the other computer.', 'A third text.']) assert.ok(trash.includes(text), text);
  step('a scene whose file changed on disk: the page takes over the version that is kept, the cursor stays in the scene, undo on the page goes back over it, and “Keep both” leaves the scene as it is');
}

assert.ok(ran, `there is no part called ${process.env.E2E_PART}`);
assert.deepEqual(errors, [], errors.join('\n'));
await app.close();
console.log('E2E NOVEL PASSED');
