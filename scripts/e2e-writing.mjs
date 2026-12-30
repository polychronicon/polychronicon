// End-to-end check of the writing view. Run with: xvfb-run -a node scripts/e2e-writing.mjs
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const shots = path.join(base, 'shots');
const projectDir = path.join(base, 'Writing');
await fs.rm(base, { recursive: true, force: true });
await fs.mkdir(shots, { recursive: true });
const env = { ...process.env, POLYCHRONICON_TEST_DIR: projectDir, POLYCHRONICON_USER_DATA: path.join(base, 'userdata') };

async function launch() {
  const app = await electron.launch({ args: ['.', '--no-sandbox'], env });
  const win = await app.firstWindow();
  const errors = [];
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return { app, win, errors };
}
const step = (s) => console.log('•', s);
const settle = (win, ms = 900) => win.waitForTimeout(ms);
async function entryFile(title) {
  const files = await fs.readdir(path.join(projectDir, 'entries'));
  for (const f of files) {
    const t = await fs.readFile(path.join(projectDir, 'entries', f), 'utf8');
    if (t.includes(`title: ${title}`) || t.includes(`title: "${title}"`)) return { name: f, text: t };
  }
  return null;
}

let { app, win, errors } = await launch();
await win.getByTestId('new-sample').click();
await win.waitForSelector('.card');
await settle(win, 400);

// 1. Double-click a card opens it in the writing view
const card = win.locator('.card', { hasText: 'Mira finds the letter' }).first();
const tb = await win.getByTestId('timeline').boundingBox();
for (let i = 0; i < 6; i++) {
  const b = await card.boundingBox();
  if (b.x > tb.x + 100 && b.x + b.width < tb.x + tb.width - 100) break;
  await win.mouse.move(tb.x + tb.width - 60, tb.y + 40);
  await win.mouse.down();
  await win.mouse.move(tb.x + 60, tb.y + 40, { steps: 6 });
  await win.mouse.up();
}
await card.dblclick();
await win.getByTestId('pane-0').waitFor();
await win.waitForSelector('[data-testid=editor] mark[data-color="pink"]');
assert.equal(await win.getByTestId('doc-title').inputValue(), 'Mira finds the letter');
step('double-clicking a card opens it in the writing view, with its highlights');

// 2. Type, bold and highlight
const editor = win.getByTestId('editor').first();
await editor.click();
await win.keyboard.press('Control+End');
await win.keyboard.press('Enter');
await win.keyboard.type('She ran for the river. ');
await win.keyboard.press('Control+b');
await win.keyboard.type('Nobody followed');
await win.keyboard.press('Control+b');
await win.keyboard.type('. The bells kept ringing');
await editor.locator('p', { hasText: 'She ran for the river.' }).click({ clickCount: 3 }); // the whole paragraph, however it wraps
await win.getByTestId('highlight-btn').click();
await win.getByTestId('hl-green').click();
await win.keyboard.press('End');
await win.screenshot({ path: `${shots}/01-editing.png` });
await settle(win, 1400);
if (errors.length) console.log('RENDERER ERRORS:', errors.slice(0, 3).join('\n'));
let f = await entryFile('Mira finds the letter');
assert.ok(f.text.includes('<mark data-color="green">She ran for the river. </mark><strong>') || f.text.includes('<mark data-color="green">She ran for the river. **'), 'highlight saved:\n' + f.text);
assert.ok(/Nobody followed/.test(f.text) && /\*\*|<strong>/.test(f.text), 'bold saved');
assert.ok(f.text.includes('<mark data-color="pink">thorned crown</mark>'), 'old highlight kept');
step('typing, bold and a green highlight are saved to the Markdown file');

// 3. Word counts
const footer = win.getByTestId('pane-footer').first();
const words = Number((await footer.innerText()).match(/([\d,]+) words/)[1].replace(/,/g, ''));
assert.ok(words > 60, `word count ${words}`);
await win.keyboard.press('Shift+Home');
await settle(win, 150);
assert.match(await footer.innerText(), /selected/);
await win.keyboard.press('End');
await win.keyboard.press('Control+a');
await win.keyboard.press('Delete');
await settle(win, 150);
assert.match(await footer.innerText(), /^0 words\s+0 min read/, 'an empty text');
await win.keyboard.press('Control+z');
await settle(win, 150);
assert.match(await footer.innerText(), /[1-9] min read/);
step(`footer counts words (${words}) and the selection`);

// 4. Rename from the page title
await win.getByTestId('doc-title').fill('Mira and the letter');
await settle(win, 1200);
f = await entryFile('Mira and the letter');
assert.ok(f && f.name.startsWith('mira-and-the-letter--'), 'file renamed');
step('renaming in the page title renames the entry and its file');

// 5. Layouts, opening from the list, dragging onto a pane
await win.getByTestId('layout-columns').click();
await win.getByTestId('pane-1').click();
await win.getByTestId('entry-list').getByText('The gates close').click();
await win.getByTestId('pane-1').getByTestId('tab').first().waitFor();
assert.match(await win.getByTestId('pane-1').getByTestId('tab').first().innerText(), /The gates close/);
await win.getByTestId('entry-list').getByText('Flight from Kessel').dragTo(win.getByTestId('pane-0'));
await settle(win, 300);
assert.equal(await win.getByTestId('pane-0').getByTestId('tab').count(), 2);
step('side-by-side panes; open from the list into the focused pane; drag an entry onto a pane');

// 6. Same entry in two panes stays in sync
await win.getByTestId('entry-list').getByText('Mira and the letter').dragTo(win.getByTestId('pane-1'));
await settle(win, 300);
const left = win.getByTestId('pane-0').locator('.tab', { hasText: 'Mira and the letter' });
await left.click();
const leftEditor = win.getByTestId('pane-0').locator('.tab-body:visible [data-testid=editor]');
await leftEditor.click();
await win.keyboard.press('Control+End');
await win.keyboard.type(' Twice.');
await settle(win, 900);
const rightText = await win.getByTestId('pane-1').locator('.tab-body:visible [data-testid=editor]').innerText();
assert.ok(rightText.includes('Twice.'), 'other pane updated');
step('the same entry open in two panes stays in sync');

// 7. Four panes
await win.getByTestId('layout-grid').click();
await settle(win, 300);
for (const i of [0, 1, 2, 3]) await win.getByTestId(`pane-${i}`).waitFor();
await win.screenshot({ path: `${shots}/02-grid.png` });
step('four-pane layout');

// 8. Undo in the editor
await leftEditor.click();
await win.keyboard.press('Control+End');
await win.keyboard.type(' UNDO-ME');
await win.keyboard.press('Control+z');
await settle(win, 200);
assert.ok(!(await leftEditor.innerText()).includes('UNDO-ME'), 'undone');
step('Ctrl+Z undoes typing inside the editor');

// 9. Right-click menu in the editor
await leftEditor.click({ button: 'right' });
await win.getByTestId('context-menu').waitFor();
assert.ok(await win.getByTestId('context-menu').getByText('Remove highlight').isVisible());
await win.keyboard.press('Escape');
step('the editor has its own right-click menu (cut/copy/paste, highlight colours)');

// 9b. Spelling suggestions. The dictionary's answer is replaced, so the check does not depend on a downloaded word list;
// the menu still only shows it when the right-click really reaches the spellchecker.
await app.evaluate(({ BrowserWindow }) => {
  const wc = BrowserWindow.getAllWindows()[0].webContents;
  const emit = wc.emit;
  wc.emit = function (name, ev, params, ...rest) {
    const p = name === 'context-menu' ? { ...params, misspelledWord: 'lettr', dictionarySuggestions: ['letter', 'later'] } : params;
    return emit.call(this, name, ev, p, ...rest);
  };
  wc.replaceMisspelling = (word) => (globalThis.__replaced = word);
});
await leftEditor.click({ button: 'right' });
const spellMenu = win.getByTestId('context-menu');
await spellMenu.getByText('Add “lettr” to dictionary').waitFor({ timeout: 3000 });
await spellMenu.getByText('letter', { exact: true }).click();
await settle(win, 200);
assert.equal(await app.evaluate(() => globalThis.__replaced), 'letter');
step('right-clicking a misspelled word offers suggestions, and picking one replaces it');

// 10. Focus mode
await win.getByTestId('layout-columns').click();
await leftEditor.click();
await win.keyboard.press('Control+Shift+f');
await settle(win, 600);
assert.equal(await win.locator('.toolbar').isVisible(), false, 'toolbar hidden');
assert.equal(await win.locator('.focus-pane').count(), 1);
await win.keyboard.type(' In focus.');
const readBlocks = () => leftEditor.locator('> *').evaluateAll((els) => els.map((e) => ({ text: e.textContent, opacity: Number(getComputedStyle(e).opacity) })));
let blocks = await readBlocks();
// the others fade out; on a busy computer that takes longer
for (let i = 0; i < 25 && blocks.filter((b) => b.opacity < 0.5).length !== blocks.length - 1; i++) {
  await settle(win, 200);
  blocks = await readBlocks();
}
assert.ok(blocks.length > 2, 'several paragraphs');
assert.deepEqual(blocks.filter((b) => b.opacity === 1).map((b) => b.text.includes('In focus.')), [true], 'only the paragraph being written is bright');
assert.ok(blocks.filter((b) => b.opacity < 0.5).length === blocks.length - 1, 'the others are dimmed');
await win.screenshot({ path: `${shots}/03-focus.png` });
await win.keyboard.press('Escape');
await settle(win, 600);
assert.equal(await win.locator('.toolbar').isVisible(), true, 'back');
step('focus mode hides everything but the page and dims the other paragraphs; Esc leaves it');

// 10b. Typewriter scrolling keeps the line being written at the same height
const typewriter = win.getByTestId('settings-panel').getByRole('checkbox', { name: /Typewriter scrolling/ });
await win.getByTestId('settings-btn').click();
await typewriter.check();
await win.getByTestId('settings-btn').click();
await leftEditor.click();
await win.keyboard.press('Control+Shift+f');
await settle(win, 600);
const caretHeight = () =>
  win.evaluate(() => {
    const box = document.querySelector('.focus-pane .pane-scroll').getBoundingClientRect();
    return (window.getSelection().getRangeAt(0).getBoundingClientRect().top - box.top) / box.height;
  });
await win.keyboard.press('Control+End');
await win.keyboard.type(' Typed low.');
await settle(win, 150);
const low = await caretHeight();
await win.keyboard.press('Control+Home');
await settle(win, 150);
const high = await caretHeight();
assert.ok(Math.abs(low - 0.45) < 0.05 && Math.abs(high - 0.45) < 0.05, `the line stays at 45% of the page: ${low.toFixed(2)} at the end, ${high.toFixed(2)} at the start`);
await win.keyboard.press('Escape');
await settle(win, 600);
await win.getByTestId('settings-btn').click();
await typewriter.uncheck();
await win.getByTestId('settings-btn').click();
step('typewriter scrolling keeps the line being written at the same height');

// 11. Settings: font
await win.getByTestId('settings-btn').click();
await win.getByTestId('settings-panel').getByText('Sans', { exact: true }).click();
await win.getByTestId('settings-btn').click();
assert.ok((await win.locator('.pane-scroll.font-sans').count()) > 0);
step('editor font setting applies');

// 12. Back to the timeline: card title updated, word count in panel
await win.getByTestId('mode-timeline').click();
await win.waitForSelector('.card');
assert.equal(await win.locator('.card', { hasText: 'Mira and the letter' }).count(), 1);
for (const keys of ['Control+z', 'Control+Shift+z']) {
  await win.keyboard.press(keys);
  await settle(win, 200);
  assert.match(await win.getByTestId('mode-timeline').getAttribute('class'), /on/, `${keys} stays in the timeline`);
}
step('undo and redo in the timeline change the project but not the view');
await win.getByTestId('mode-write').click();
await settle(win, 1200);

const before = await entryFile('Mira and the letter');
const projBefore = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
assert.deepEqual(errors, [], 'no renderer errors');
await app.close();

// 13. Reopen: workspace and text intact, nothing rewritten
({ app, win, errors } = await launch());
await win.getByTestId('open-project').click();
await win.getByTestId('pane-0').waitFor();
await win.waitForSelector('[data-testid=editor]');
await settle(win, 1200);
assert.equal(await win.getByTestId('save-state').innerText(), 'Saved');
const after = await entryFile('Mira and the letter');
assert.equal(after.text, before.text, 'file unchanged by reopening');
assert.equal(await win.getByTestId('pane-1').count(), 1, 'two panes restored');
const projAfter = JSON.parse(await fs.readFile(path.join(projectDir, 'project.json'), 'utf8'));
assert.deepEqual(projAfter.view.workspace, projBefore.view.workspace, 'workspace restored');
const txt = await win.locator('.tab-body:visible [data-testid=editor]').first().innerText();
assert.ok(txt.includes('In focus.') || (await win.locator('[data-testid=editor]').allInnerTexts()).join(' ').includes('In focus.'), 'text kept');
await win.screenshot({ path: `${shots}/04-reopened.png` });
step('reopening restores the writing workspace and every word, without rewriting files');

// 13b. Emptying an entry keeps a copy of its old file in .trash
await win.getByTestId('entry-list').getByText('The First Crown').click();
await win.locator('.tab-body:visible [data-testid=editor]', { hasText: 'Year one of the Age of Men.' }).first().click();
const crown = await entryFile('The First Crown');
assert.ok(crown.text.includes('Year one of the Age of Men.'));
await win.keyboard.press('Control+a');
await win.keyboard.press('Delete');
await settle(win, 1400);
assert.ok(!(await entryFile('The First Crown')).text.includes('Year one'), 'the entry is empty on disk');
const copies = (await fs.readdir(path.join(projectDir, '.trash'))).filter((x) => x.endsWith(`--${crown.name}`));
assert.equal(copies.length, 1, 'one copy');
assert.equal(await fs.readFile(path.join(projectDir, '.trash', copies[0]), 'utf8'), crown.text, 'the copy is the old file');
await win.keyboard.press('Control+z');
await settle(win, 1400);
assert.ok((await entryFile('The First Crown')).text.includes('Year one of the Age of Men.'), 'undo brings the text back');
await win.getByTestId('entry-list').getByText('Mira and the letter').click();
step('emptying an entry keeps a copy of its old file in .trash');

// 13c. Commands that arrive before the screen has caught up with the text: they used to throw the text away
const letter = win.locator('.tab-body:visible [data-testid=editor]', { hasText: 'In focus.' }).first();
const toEnd = async () => {
  await letter.click();
  await win.keyboard.press('Control+End');
};
/** until everything passed on so far is in the files */
const saved = async () => {
  await settle(win, 150); // the badge has to turn to "Unsaved" first
  await win.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.textContent === 'Saved');
};
/** Type, and let commands follow at the moment when the editor has passed the text on, but the screen is not redrawn yet: a key, or a click on a selector. */
async function typeInAStall(text, commands) {
  await toEnd();
  // A save passes the typed text on itself, and the editor's timer, which the commands below follow, is then cancelled. The
  // badge says nothing about a save of the view that is still due, like the one after a click in the list, so save it now.
  await win.keyboard.press('Control+s');
  await saved();
  await win.evaluate((commands) => {
    // no hand is this fast, but a computer that stalls passes keys and clicks on like this. 300 ms is EMIT_DELAY in RichEditor
    const later = window.setTimeout;
    window.__sent = false;
    window.__timer = 'not set';
    window.setTimeout = (fn, ms, ...rest) => {
      if (ms !== 300) return later(fn, ms, ...rest);
      window.__timer = 'set';
      return later(async () => {
        window.__timer = 'ran';
        window.setTimeout = later;
        fn(...rest); // the editor passes the typed text on
        for (const { key, click } of commands) {
          if (key) window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, cancelable: true }));
          else document.querySelector(click).click();
          for (let i = 0; i < 20; i++) await null; // React draws the command's own change, not yet the text
        }
        window.__sent = true;
      }, ms);
    };
  }, commands);
  await win.keyboard.type(text);
  await win.waitForFunction(() => window.__sent).catch(async (err) => {
    const at = await win.evaluate(() => ({ timer: window.__timer, focus: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName }));
    const onPage = (await letter.innerText().catch(() => '')).includes(text);
    throw new Error(`the commands after "${text}" did not run: ${JSON.stringify({ ...at, onPage, errors })}. A timer that is 'set' was cancelled, or is not due yet.\n${err.message}`);
  });
  await saved();
}
const lost = []; // every case is tried, so that a failure names all of them
const kept = async (text, what) => {
  const inFile = (await entryFile('Mira and the letter')).text.includes(text);
  const onPage = (await letter.innerText()).includes(text);
  if (!inFile || !onPage) lost.push(`${what}: ${inFile ? '' : 'not in the file '}${onPage ? '' : 'not on the page'}`);
};
await typeInAStall(' Kept in a stall.', [{ key: 's' }, { key: '1' }]);
assert.match(await win.getByTestId('mode-timeline').getAttribute('class'), /on/, 'the view changed');
assert.equal(await win.getByTestId('save-state').innerText(), 'Saved');
assert.ok((await entryFile('Mira and the letter')).text.includes(' Kept in a stall.'), 'the text is in the file');
await win.getByTestId('mode-write').click();
await win.locator('.tab-body:visible [data-testid=editor]', { hasText: 'Kept in a stall.' }).first().waitFor();
step('saving and changing the view while the computer stalls keeps the text typed just before');

// 13d. The same with buttons in the details panel
for (const [n, [what, click]] of Object.entries([
  ['Show on timeline', '[data-testid=show-on-timeline]'],
  ['Follow auto-arrange', '[data-testid=follow-auto]'],
  ['a type', '[data-testid=entry-inspector] .segmented button:not(.on)'],
  ['+ Next', '[data-testid=entry-inspector] [title^="Insert the next entry"]'],
])) {
  if (n === '3') await win.getByTestId('layout-columns').click();
  await typeInAStall(` Panel ${n}.`, [{ click }]);
  if (n === '3') await win.locator('.tab', { hasText: 'Mira and the letter' }).first().click(); // the new entry opened over it
  await kept(` Panel ${n}.`, what);
}
assert.deepEqual(lost, [], 'text lost by a button in the details panel');
step('a button in the details panel keeps the text typed just before');

// 13e. A menu or a question that was open already when the text was passed on
const menu = win.getByTestId('context-menu');
const gates = win.locator('[data-entry-item]', { hasText: 'The gates close' }).first();
/** type, and open another entry's menu while the page keeps the focus, and so its text */
async function typeAndOpenMenu(text) {
  await toEnd();
  await saved();
  await win.keyboard.type(text);
  await gates.dispatchEvent('contextmenu', { clientX: 120, clientY: 300, button: 2 });
  await menu.waitFor();
}
for (const [n, [what, choose]] of Object.entries([
  ['a type', () => menu.getByText('Lore', { exact: true }).click()],
  ['Exclude from auto-arrange', () => win.getByTestId('cm-exclude').click()],
  ['Hide from timeline', () => win.getByTestId('cm-hide').click()],
  ['Duplicate', () => menu.getByText('Duplicate', { exact: true }).click()],
])) {
  await typeAndOpenMenu(` Menu ${n}.`);
  await settle(win, 600);
  await choose();
  await saved();
  await kept(` Menu ${n}.`, what);
}
await typeAndOpenMenu(' Question.');
await win.getByTestId('cm-new-category').evaluate((el) => el.click()); // the question takes the focus, and the page passes its text on then
await win.getByTestId('prompt-input').fill('Letters');
await settle(win, 600);
await win.getByTestId('prompt-ok').click();
await saved();
await kept(' Question.', 'New category…');
assert.match((await entryFile('The gates close')).text, /category: Letters/);
assert.deepEqual(lost, [], 'text lost by a menu or a question that was open');
step('a menu or a question that is open keeps the text passed on since');

// 13f. Commands that have to wait: a paste whose picture is still being copied, and choosing a picture. With a slow drive this needs no stall.
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqkL4KAcT9GO0U4BxoAAAAAElFTkSuQmCC';
await fs.mkdir(path.join(projectDir, 'assets'), { recursive: true });
await fs.writeFile(path.join(projectDir, 'assets', 'slow.png'), Buffer.from(pixel, 'base64'));
const clipText = { format: 'polychronicon-clipboard', version: 1, sourceRoot: '/another/project', links: [] };
clipText.entries = [{ key: 'k0', title: 'Brought along', type: 'scene', image: 'assets/slow.png', tags: [], body: 'From elsewhere.', dx: 0, dlane: 0 }];
await app.evaluate(({ ipcMain }, clip) => {
  // the clipboard of the computer stays as it is, and a picture is there when the check says so
  for (const name of ['clipboard:read', 'asset:importPath', 'asset:pickImage']) ipcMain.removeHandler(name);
  ipcMain.handle('clipboard:read', () => clip);
  for (const name of ['asset:importPath', 'asset:pickImage']) ipcMain.handle(name, () => new Promise((done) => (globalThis.__pictureIsThere = () => done('assets/slow.png'))));
}, JSON.stringify(clipText));
for (const [what, text, start, done] of [
  [
    'a paste that waits',
    ' Written during the paste.',
    async () => {
      await gates.click({ button: 'right' });
      await win.getByTestId('cm-paste-after').click();
    },
    () => win.locator('[data-entry-item]', { hasText: 'Brought along' }).first().waitFor(),
  ],
  [
    'Choose image…',
    ' Written during the copying.',
    async () => {
      // writing during the paste, and the click in the text, brought the details panel back to the letter
      await win.getByRole('button', { name: 'Choose image…' }).click();
    },
    () => win.getByRole('button', { name: 'Remove', exact: true }).waitFor(),
  ],
]) {
  await toEnd();
  await saved();
  await start();
  await toEnd();
  await win.keyboard.type(text);
  await settle(win, 400); // the page passes it on after 300 ms
  await saved();
  assert.ok((await entryFile('Mira and the letter')).text.includes(text), 'saved while the command waits');
  await app.evaluate(() => globalThis.__pictureIsThere());
  await done();
  await saved();
  await kept(text, what);
}
assert.match((await entryFile('Brought along')).text, /image: assets\/slow.png/);
assert.match((await entryFile('Mira and the letter')).text, /image: assets\/slow.png/);
assert.deepEqual(lost, [], 'text lost by a command that had to wait');
step('text written while a paste or a picture is being copied stays');

// 14. Typing and closing at once loses nothing
await win.locator('.tab-body:visible [data-testid=editor]', { hasText: 'In focus.' }).first().click();
await win.keyboard.press('Control+End');
await settle(win, 1200);
await win.keyboard.type(' Last words.');
assert.deepEqual(errors, [], 'no renderer errors');
const closed = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await closed;
assert.ok((await entryFile('Mira and the letter')).text.includes(' Last words.'), 'the last words are in the file');
step('text typed just before closing the window is saved');
console.log('E2E WRITING PASSED');
