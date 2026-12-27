// End-to-end check: exporting one entry, the selected entries, a novel and everything, in each format. The files are checked by
// their content; no other program opens them. They stay in the folder of the test, under "files", with pictures of the window.
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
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
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if ((last = await Promise.resolve(check()).catch((e) => String(e).slice(0, 200))) === true) return;
  assert.fail(`waited too long: ${what} (${last})`);
}

// ---- a project with every kind of layout
const dir = path.join(base, 'The Ember Coast');
const files = path.join(base, 'files');
await fs.mkdir(path.join(dir, 'entries'), { recursive: true });
await fs.mkdir(path.join(dir, 'novels'));
await fs.mkdir(files);
const LONG = 'The very long title of a scene that nobody would ever give to a scene, but that has to fit in the window all the same';
const bodies = {
  gate: ['The gate at dawn', 100, `Edith waited at the gate. **Nobody** came, *nobody* at all, and the ~~second~~ third bell rang.\n\nShe had read about it in [The Ember Pact](entry:pact), and on [a page about bells](https://example.com/bells?a=1&b=2).\n\n---\n\nIn the evening the <u>watch</u> changed, and <mark data-color="green">the lamp</mark> went out.`],
  market: ['The market', 200, `## What she bought\n\n- bread\n- three candles\n  - one of them red\n- rope\n\n1. First she paid.\n2. Then she ran.\n\n> “You will be back,” said the woman.\n\nThen [the gate](entry:gate) again.`],
  long: [LONG, 300, 'The end of “it”: é, ü, 漢字 and 😀.\n\n```\nkey   =  7\n```'],
  pact: ['The Ember Pact', null, 'A treaty of six cities. See also [a lost page](entry:gone).'],
};
const now = '2026-01-01T00:00:00.000Z';
for (const [id, [title, year, body]] of Object.entries(bodies))
  await fs.writeFile(path.join(dir, 'entries', `${id}--${id}.md`), `---\nid: ${id}\ntitle: ${JSON.stringify(title)}\ntype: ${id === 'pact' ? 'lore' : 'scene'}\ntags:${year ? `\n  - type: year\n    value: "${year}"` : ' []'}\ncreated: ${now}\nupdated: ${now}\n---\n${body}`);
await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify({ format: 'polychronicon-project', version: 2, name: 'The Ember Coast' }));
await fs.writeFile(
  path.join(dir, 'novels', 'bells--n1.json'),
  JSON.stringify({ format: 'polychronicon-novel', version: 1, id: 'n1', name: 'Bells: a novel', contents: [{ chapter: 'c1', title: 'Morning' }, { scene: 'gate' }, { scene: 'market' }, { scene: 'nofile' }, { chapter: 'c2', title: 'Night' }, { scene: 'long' }] }),
);

const app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...process.env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: `${dir}-ud` } });
pid = await app.evaluate(() => process.pid);
const win = await app.firstWindow();
win.setDefaultTimeout(10_000);
win.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
/** the window that asks where the file goes: `saveTo` null = cancelled. What it was asked is kept. */
const saveTo = (folder) =>
  app.evaluate(({ dialog }, folder) => {
    dialog.showSaveDialog = async (_w, options) => {
      globalThis.__asked = options;
      return folder ? { canceled: false, filePath: `${folder}/${options.defaultPath.split(/[\\/]/).pop()}` } : { canceled: true, filePath: '' };
    };
  }, folder);
const at = (id) => win.getByTestId(id);
const shot = (name) => win.screenshot({ path: path.join(base, `${name}.png`) });
const toast = () => win.locator('.toast').allInnerTexts();
/** press Export and read the file */
async function save(name) {
  const file = path.join(files, name);
  await fs.rm(file, { force: true });
  await at('export-ok').click();
  await until(`${name} is written`, async () => (await fs.stat(file)).size > 0);
  await at('export-window').waitFor({ state: 'detached' });
  return fs.readFile(file);
}
/** the parts of a Word file */
function unzip(file) {
  const parts = {};
  let place = file.readUInt32LE(file.length - 6);
  for (let i = file.readUInt16LE(file.length - 12); i > 0; i--) {
    const [packed, name, start] = [file.readUInt32LE(place + 20), file.readUInt16LE(place + 28), file.readUInt32LE(place + 42)];
    parts[file.toString('utf8', place + 46, place + 46 + name)] = inflateRawSync(file.subarray(start + 30 + name, start + 30 + name + packed)).toString('utf8');
    place += 46 + name;
  }
  return parts;
}
const lines = (parts) => [...parts['word/document.xml'].matchAll(/<w:p>(.*?)<\/w:p>/g)].map(([, x]) => `${/pStyle w:val="(\w+)"/.exec(x)?.[1] ?? 'Normal'}: ${x.replace(/<w:br\/>/g, '|').replace(/<[^>]+>/g, '')}`);

await at('open-project').click();
await win.locator('.card').first().waitFor();
await saveTo(files);

// 1. one entry, from the menu of its card, with a word that was typed just before
await win.locator('.card', { hasText: 'The gate at dawn' }).dblclick();
await win.locator('.prose').click();
await win.keyboard.press('Control+End');
await win.keyboard.type(' Then it snowed.');
await win.locator('.ei-title', { hasText: 'The gate at dawn' }).click({ button: 'right' });
await at('cm-export').click();
assert.equal(await at('export-entries').isChecked(), true);
assert.equal(await at('export-as-docx').isChecked(), true, 'Word comes first');
assert.match(await at('export-window').innerText(), /“The gate at dawn”/);
await shot('one-entry');
let parts = unzip(await save('The gate at dawn.docx'));
assert.deepEqual(lines(parts), [
  'Heading1: The gate at dawn',
  'Normal: Edith waited at the gate. Nobody came, nobody at all, and the second third bell rang.',
  'Normal: She had read about it in The Ember Pact, and on a page about bells.',
  'SceneBreak: ⁂',
  'Normal: In the evening the watch changed, and the lamp went out. Then it snowed.',
]);
assert.doesNotMatch(Object.values(parts).join(''), /entry:/);
assert.match(parts['word/_rels/document.xml.rels'], /Target="https:\/\/example\.com\/bells\?a=1&amp;b=2"/);
assert.match((await toast()).at(-1), /^Exported to .*The gate at dawn\.docx/);
step('one entry goes into a Word file, with the last words that were typed');

// 2. the selected entries, as a web page: links between them work, others are ordinary text
await win.locator('.ei-title', { hasText: 'The market' }).click({ modifiers: ['Control'] });
await win.locator('.ei-title', { hasText: 'The market' }).click({ button: 'right' });
await at('cm-export').click();
assert.match(await at('export-window').innerText(), /The 2 selected entries/);
await at('export-as-html').check();
const page = (await save('The Ember Coast (2 entries).html')).toString('utf8');
assert.deepEqual([...page.matchAll(/<h1[^>]*>(.*?)<\/h1>/g)].map((x) => x[1]), ['The gate at dawn', 'The market']);
assert.match(page, /Then <a href="#entry-1">the gate<\/a> again/);
assert.match(page, /read about it in The Ember Pact, and/);
assert.doesNotMatch(page, /entry:/);
step('the selected entries go into one web page; a link leads to an entry in it, or is ordinary text');

// 3. a novel, from its own menu
await at('mode-novel').click();
await at('novel-menu').click();
await at('novel-export').click();
assert.equal(await at('export-novel').isChecked(), true);
assert.equal(await at('export-as-html').isChecked(), true, 'the format of the last time');
await at('export-as-docx').check();
await shot('novel');
parts = unzip(await save('Bells a novel.docx'));
assert.deepEqual(lines(parts).filter((x) => /^(Title|Heading|SceneBreak)/.test(x)), ['Title: Bells: a novel', 'Heading1: Morning', 'SceneBreak: ⁂', 'SceneBreak: ⁂', 'Heading3: What she bought', 'Heading1: Night']);
assert.match((await toast()).at(-1), /One scene is not in it, because the file is missing/);
await at('novel-menu').click();
await at('novel-export').click();
await at('export-scene-titles').check();
parts = unzip(await save('Bells a novel.docx'));
assert.deepEqual(lines(parts).filter((x) => x.startsWith('Heading')), ['Heading1: Morning', 'Heading2: The gate at dawn', 'Heading2: The market', 'Heading4: What she bought', 'Heading1: Night', `Heading2: ${LONG}`]);
step('a novel goes into a Word file with its chapters, with stars or with titles between the scenes, and a scene without a file is named');

// 4. everything, as Markdown and as plain text
await at('mode-timeline').click();
await win.keyboard.press('Escape');
await at('project-menu').click();
await at('pm-export').click();
await at('export-all').check();
await at('export-as-md').check();
const md = (await save('The Ember Coast.md')).toString('utf8');
assert.deepEqual([...md.matchAll(/^# (.+)$/gm)].map((x) => x[1]), ['The gate at dawn', 'The market', LONG, 'The Ember Pact']);
assert.match(md, /in \[The Ember Pact\]\(#the-ember-pact\), and on \[a page about bells\]\(https:\/\/example\.com\/bells\?a=1&b=2\)/);
assert.match(md, /See also a lost page\./);
await at('project-menu').click();
await at('pm-export').click();
await at('export-all').check();
await at('export-as-txt').check();
const text = (await save('The Ember Coast.txt')).toString('utf8');
assert.ok(text.startsWith('\uFEFFThe gate at dawn\r\n\r\nEdith waited'));
assert.match(text, /• bread\r\n• three candles\r\n {4}• one of them red\r\n• rope/);
assert.match(text, /漢字 and 😀/);
step('everything in timeline order goes into Markdown and into plain text');

// 5. cancelled, refused, and Escape
await saveTo(null);
await at('project-menu').click();
await at('pm-export').click();
await at('export-ok').click();
await until('the window is still there, ready', async () => at('export-ok').isEnabled());
assert.equal(await win.evaluate(() => globalThis.document.activeElement?.tagName !== 'INPUT'), true);
await saveTo(path.join(base, 'no such folder'));
await at('export-ok').click();
await until('an error is told', async () => (await toast()).some((x) => /no such file/i.test(x)));
assert.equal((await toast()).some((x) => /remote method/.test(x)), false, 'in plain words');
await win.keyboard.press('Escape');
await at('export-window').waitFor({ state: 'detached' });
step('cancelling keeps the window, an error is told, and Escape closes it');

// 6. nothing about the computer is in the files, also not in the hidden parts of a Word file
const made = await fs.readdir(files);
assert.ok(made.length >= 5, made.join());
for (const name of made) {
  const data = await fs.readFile(path.join(files, name));
  const all = name.endsWith('.docx') ? Object.values(unzip(data)).join('\n') : data.toString('utf8');
  for (const x of [base, path.resolve(base), os.homedir(), os.hostname()]) assert.ok(!all.toLowerCase().includes(x.toLowerCase()), `${name} holds a path or the name of the computer`);
}
step('no file holds a path or the name of the computer');

assert.deepEqual(errors, [], errors.join('\n'));
await app.close();
console.log('E2E EXPORT PASSED');
