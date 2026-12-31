// End-to-end check: at the smallest size of the window, and with very long titles, words and names, nothing scrolls
// sideways except the timeline, nothing is cut off without a way to see it, and every window fits.
// E2E_SIZE=1440x900 takes another size, E2E_SHOTS=<folder> keeps a picture of every stop, E2E_LIST=1 only lists what is wrong.
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base, choose, inView, slideTo } from './testFolder.mjs';

const projectDir = path.join(base, 'Layout');
const shots = process.env.E2E_SHOTS;
const [width, height] = (process.env.E2E_SIZE ?? '900x600').split('x').map(Number);
await fs.rm(base, { recursive: true, force: true });
if (shots) await fs.mkdir(shots, { recursive: true });
const app = await electron.launch({
  args: ['.', '--no-sandbox'],
  env: { ...process.env, POLYCHRONICON_TEST_DIR: projectDir, POLYCHRONICON_USER_DATA: path.join(base, 'ud') },
});
const win = await app.firstWindow();
win.setDefaultTimeout(10_000);
const errors = [];
win.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
process.on('exit', (code) => code && errors.length && console.log(errors.join('\n')));
const at = (id) => win.getByTestId(id);
const step = (s) => console.log('•', s);
async function until(what, check) {
  for (const end = Date.now() + 8000; Date.now() < end; await win.waitForTimeout(50)) if (await check().catch(() => false)) return;
  if (shots) await win.screenshot({ path: path.join(shots, 'failed.png') });
  assert.fail(`waited too long: ${what}`);
}

// ---------------------------------------------------------------- a project with long names

const word = (n, s = 'Donaudampfschifffahrtsgesellschaftskapitänswitwenverein') => s.repeat(Math.ceil(n / s.length)).slice(0, n);
const phrase = (n) => 'The long winter in which nobody came back over the pass and the bells of the lower town were silent until the thaw '.repeat(5).slice(0, n).trim();
const long = { title: phrase(150), word: `Rathaus${word(90)}`, url: `https://example.org/${'archive-of-the-lower-town/'.repeat(9)}` };
const code = `for each bell in the lower town: ring(bell); ${'wait(until the thaw) and then again; '.repeat(8)}`;
const body = [
  phrase(400),
  `A word: ${word(170)}`,
  `An address: ${long.url}`,
  `## ${word(120)}`,
  `- ${word(140)}\n- ${long.url}`,
  `> ${word(130)}`,
  `Some \`${word(140)}\` in the text.`,
  '```\n' + code + '\n' + word(200) + '\n```',
  'It named the [old tower](entry:tower), the [short one](entry:more1) and [somebody](entry:nobody).',
  ...Array.from({ length: 12 }, (_, i) => `${i + 1}. paragraph. ${phrase(200)}`),
].join('\n\n');
const tag = (type, value, more = '') => `  - type: ${type}\n    value: "${value}"\n${more}`;
const date = (y, m, d) => tag('era', 'Age of Men') + tag('year', y) + tag('month', m) + tag('day', d);
const entry = (id, title, type, tags, text) =>
  `---\nid: ${id}\ntitle: "${title}"\ntype: ${type}\ntags:\n${tags}created: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\n${text}\n`;
const novel = (id, name, contents) => JSON.stringify({ format: 'polychronicon-novel', version: 1, id, name, contents }, null, 2) + '\n';

const closeProject = async () => {
  await at('project-menu').click();
  await at('close-project').click();
  await at('open-project').waitFor();
};
await at('new-sample').click();
await win.waitForSelector('.card');
await closeProject();
{
  const file = path.join(projectDir, 'project.json');
  const p = JSON.parse(await fs.readFile(file, 'utf8'));
  p.name = long.title;
  const [first, second] = p.calendars;
  second.name = `${phrase(60)} ${word(60)}`;
  second.structure.items[0].name = `Rathaus${word(53)}`;
  second.structure.items[1].name = word(60);
  first.structure.items[1].name = word(40);
  first.structure.items[2].name = phrase(60);
  first.week.names[1] = word(30);
  second.week = first.week; // then its preview names the first day of the next year
  first.moons[0].name = word(50);
  first.structure.rules[0].name = word(60);
  first.festivals.push({ id: 'fest', name: word(60), rule: { kind: 'fixed', item: 1, day: 3 }, every: 1, offset: 0 });
  first.seasons.push({ id: 'season', name: word(60), start: { item: 0, day: 1 } });
  p.tagTypes.push(word(60), phrase(60));
  p.categories = [phrase(80), word(80)];
  await fs.writeFile(file, JSON.stringify(p, null, 2));
  // the two calendars are matched by the date of one entry: it has to name the months as they are called now, or they count as not matched
  const entries = path.join(projectDir, 'entries');
  const pact = path.join(entries, (await fs.readdir(entries)).find((f) => f.startsWith('the-ember-pact')));
  const dated = await fs.readFile(pact, 'utf8');
  // "Highsun" has another name now, and that one is what other steps look for on a card: the date takes a month that keeps its name
  const renamed = dated.replace('value: Highsun', 'value: Harvest').replace('value: First Leaf', `value: ${JSON.stringify(second.structure.items[0].name)}`);
  assert.equal(renamed.split(word(53)).length, 2, 'the date of the match names the month of the other calendar anew');
  await fs.writeFile(pact, renamed);
  const add = (id, ...more) => fs.writeFile(path.join(projectDir, 'entries', `${id}--${id}.md`), entry(id, ...more));
  const chips = tag('character', word(90)) + tag('location', phrase(120)) + tag('place', long.url) + tag(word(60), 'x') + tag('character', long.title, '    entry: tower\n') + tag('character', 'Mira', '    entry: nobody\n') + tag('place', `1 ${phrase(90)}`);
  await add('long', long.title, 'scene', date(312, 'Frost', 1) + chips + tag('category', word(80)), body);
  await add('word', long.word, 'scene', date(312, 'Frost', 3) + tag('category', phrase(80)), body);
  await add('tower', `The old tower ${word(70)}`, 'lore', tag('character', 'x'), body);
  // one date names a month that no calendar has: a mistake on purpose, with long words, for the list of mistakes
  for (let i = 1; i <= 14; i++) await add(`more${i}`, i % 2 ? `${i} ${phrase(90)}` : `${i} ${word(70)}`, 'scene', tag('character', 'x') + (i === 4 ? date(312, word(60), 1) : '') + (i === 1 ? tag(word(60), 'The old tower', '    entry: tower\n') : ''), 'Short.');
  await fs.mkdir(path.join(projectDir, 'novels'), { recursive: true });
  await fs.writeFile(path.join(projectDir, 'novels', 'long--n1.json'), novel('n1', long.title, [{ scene: 'long' }, { chapter: 'c1', title: word(90) }, { scene: 'word' }, { scene: `gone${word(60)}` }, { chapter: 'c2', title: phrase(140) }, { scene: 'more1' }, { scene: 'more2' }]));
  await fs.writeFile(path.join(projectDir, 'novels', 'word--n2.json'), novel('n2', word(80), [{ scene: 'word' }]));
  const t = JSON.parse(await fs.readFile(path.join(projectDir, 'timeline.json'), 'utf8'));
  t.links.push({ id: 'k1', source: 'long', target: 'word', note: `${word(100)}\n${long.url}` }, { id: 'k2', source: 'long', target: 'more1', note: '' }, { id: 'k3', source: 'long', target: 'more2', note: phrase(120) });
  await fs.writeFile(path.join(projectDir, 'timeline.json'), JSON.stringify(t, null, 2));
}

// ---------------------------------------------------------------- what is looked at

/** everything in sight that can scroll sideways, is cut off without "…", sticks out of its box, lies outside the window, or gives
 *  way in a row although it is small: a tick box, a dot, an arrow, a cross */
const problems = () =>
  win.evaluate(() => {
    const out = [];
    const name = (el) => {
      const one = (e) => (e.dataset.testid ? `[${e.dataset.testid}]` : `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : ''}`);
      const box = el.parentElement?.closest('[data-testid], .modal, .entry-card, .link-card');
      return `${box ? `${one(box)} ` : ''}${one(el)}${el.children.length ? '' : ` “${el.textContent.slice(0, 20)}”`}`;
    };
    const windows = '.modal, .cal-editor, .settings-panel, .context-menu, .entry-card, .entry-picker, .fmt-pop, .toast, .welcome-card, .toolbar, .main';
    for (const el of document.querySelectorAll('body, body *')) {
      if (el.closest('svg, select') || !el.getClientRects().length) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (el.matches(windows) && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)) out.push(`${name(el)} lies outside the window (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
      // the timeline goes sideways through time, and a field for one line scrolls with its cursor
      if (el.matches('input, .timeline, .timeline > .world, .timeline .axis, .card') || (el.matches('.rel-seg, .rel-marks') && el.closest('.rel-strip'))) continue;
      const over = el.scrollWidth - el.clientWidth;
      if (el.clientWidth && over > 1) {
        const boxed = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderLeftWidth) > 0;
        if (/auto|scroll/.test(s.overflowX)) out.push(`${name(el)} scrolls ${over} px sideways`);
        else if (s.overflowX !== 'visible' && s.textOverflow !== 'ellipsis') out.push(`${name(el)} cuts off ${over} px at the side`);
        else if (s.overflowX === 'visible' && boxed) out.push(`${over} px stick out of ${name(el)}`);
      }
      const below = el.scrollHeight - el.clientHeight;
      if (el.clientHeight && below > 2 && /hidden|clip/.test(s.overflowY) && s.webkitLineClamp === 'none' && s.whiteSpace !== 'nowrap') out.push(`${name(el)} cuts off ${below} px at the bottom`);
    }
    const sample = document.body.appendChild(Object.assign(document.createElement('input'), { type: 'checkbox' }));
    sample.style.position = 'fixed';
    const normal = sample.getBoundingClientRect().width;
    sample.remove();
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('svg, select, .prose, .timeline') || !el.getClientRects().length) continue;
      const { width, height } = el.getBoundingClientRect();
      if (el.matches('[type="checkbox"], [type="radio"]')) {
        if (Math.min(width, height) < normal - 0.5) out.push(`${name(el)} is ${width.toFixed(1)} by ${height.toFixed(1)}, a ${el.type} is ${normal}`);
        continue;
      }
      // what has no text, or no more than a sign or a short word, has the size that it has without giving way
      if (el.matches('input, textarea') || el.textContent.trim().length > 4 || !/flex/.test(getComputedStyle(el.parentElement).display) || getComputedStyle(el).flexShrink === '0') continue;
      const was = el.style.flexShrink;
      el.style.flexShrink = 0;
      const full = el.getBoundingClientRect();
      el.style.flexShrink = was;
      if (full.width - width > 0.5 || full.height - height > 0.5) out.push(`${name(el)} gives way: ${width.toFixed(1)} by ${height.toFixed(1)}, not ${full.width.toFixed(1)} by ${full.height.toFixed(1)}`);
    }
    // a short text fits in its field, and in a closed list
    const pen = document.createElement('canvas').getContext('2d');
    for (const el of document.querySelectorAll('input:not([type="checkbox"], [type="radio"], [type="color"]), select')) {
      const text = el.matches('select') ? el.selectedOptions[0]?.text ?? '' : el.value;
      if (!text || text.length > 14 || !el.getClientRects().length) continue;
      const s = getComputedStyle(el);
      pen.font = s.font;
      const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (el.matches('select') ? 20 : 0);
      if (pen.measureText(text).width > room + 1) out.push(`${name(el)} cuts off “${text}”: ${Math.round(pen.measureText(text).width)} px in ${Math.round(room)}`);
    }
    // a word of the app itself, or any other short one, is never broken in the middle
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walk.nextNode()) {
      const node = walk.currentNode;
      const el = node.parentElement;
      if (el.closest('svg, select, textarea, .prose, script, style') || !el.getClientRects().length) continue;
      for (const m of node.data.matchAll(/[\p{L}\d]{2,}/gu)) {
        if (m[0].length > 18) continue; // it may break
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (tops.size > 1 && !/^(Donau|Rathaus)/.test(m[0]) && !/Donau|[/\\]/.test(node.data.slice(0, m.index).split(/\s/).at(-1))) out.push(`${name(el)} breaks the word ${m[0]}`);
      }
    }
    return [...new Set(out)];
  });

const wrong = [];
const places = new Set();
let stops = 0;
/** look at what is on the screen now; `scroller`: also at its end */
async function look(where, scroller = null) {
  await win.waitForTimeout(120);
  stops++;
  const found = await problems();
  if (shots) await win.screenshot({ path: path.join(shots, `${String(stops).padStart(2, '0')}-${where.replace(/\W+/g, '-')}.png`) });
  if (scroller) {
    await win.locator(scroller).first().evaluate((el) => (el.scrollTop = 1e6));
    await win.waitForTimeout(80);
    if (shots) await win.screenshot({ path: path.join(shots, `${String(stops).padStart(2, '0')}-${where.replace(/\W+/g, '-')}-end.png`) });
  }
  // the bar of the app is 12 px wide, and the light one of the system is not
  for (const [place, bar] of await win.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1 && !el.matches('input'))
      .map((el) => [(el.className || el.tagName.toLowerCase()).split(' ').slice(0, 2).join('.'), el.offsetWidth - el.clientWidth - parseFloat(getComputedStyle(el).borderLeftWidth) - parseFloat(getComputedStyle(el).borderRightWidth)]),
  )) {
    places.add(place);
    if (Math.abs(bar - 12) > 1) found.push(`${place} has a bar of ${Math.round(bar)} px, which is not that of the app`);
  }
  wrong.push(...found.map((f) => `${where}: ${f}`));
}
const escape = () => win.keyboard.press('Escape');
/** look at the menu that a right-click opens, and close it */
async function lookAtMenu(where, click) {
  await click();
  await at('context-menu').waitFor();
  await look(where, '.context-menu');
  await escape();
}
const menuOn = (where, target, options) => lookAtMenu(where, () => target.click({ button: 'right', ...options }));
/** a right-click on the selected text */
const onSelection = async () => {
  const p = await win.evaluate(() => (({ x, y, width, height }) => [x + width / 2, y + height / 2])(getSelection().getRangeAt(0).getClientRects()[0]));
  await win.mouse.click(...p, { button: 'right' });
};
/** select the first letters of a paragraph */
async function selectIn(paragraph, letters) {
  await paragraph.click({ position: { x: 3, y: 8 } });
  await win.keyboard.press('Home');
  for (let i = 0; i < letters; i++) await win.keyboard.press('Shift+ArrowRight');
  await win.waitForTimeout(100);
}
/** what the spelling check says of the word under the next right-click; without this it depends on the computer */
const spelling = (word, suggestions) => app.evaluate((_e, x) => void (globalThis.spelling = x), { misspelledWord: word, dictionarySuggestions: suggestions });
await app.evaluate(({ BrowserWindow }) => {
  const wc = BrowserWindow.getAllWindows()[0].webContents;
  const emit = wc.emit;
  wc.emit = function (name, ev, params, ...rest) {
    return emit.call(this, name, ev, name === 'context-menu' ? { ...params, misspelledWord: '', ...globalThis.spelling } : params, ...rest);
  };
});

/** the toolbar of Write and of the novel stays in two rows, at every size */
async function twoRows(where) {
  const rows = await win.locator('.toolbar > *').evaluateAll((all) => {
    let [n, end] = [0, 0];
    for (const { top, bottom } of all.map((x) => x.getBoundingClientRect()).filter((r) => r.height)) if (top >= end) [n, end] = [n + 1, bottom];
    return n;
  });
  assert.ok(rows <= 2, `${where}: the toolbar has ${rows} rows`);
}

async function resize(w, h) {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [w, h]);
  await until('the window has its size', async () => Math.abs((await win.evaluate(() => innerWidth)) - w) < 30);
}
await resize(width, height);

// 1. The start screen, the question about versions of an entry, and the timeline with everything that opens there
await look('start screen');
{
  const [first, second, third] = ['long--long.md', 'long--long (Someone’s conflicted copy 2026-12-26).md', `long--long.sync-conflict-20261226-101500-${word(40, 'ABCDEFG')}.md`].map((x) => path.join(projectDir, 'entries', x));
  const whole = await fs.readFile(first, 'utf8');
  const other = whole.replace('type: scene', `type: lore\ncategory: ${word(80)}`).replace(`title: "${long.title}"`, `title: "${long.word}"`).replace(tag('character', word(90)), tag('character', word(88, 'Rathaus'))).replace(phrase(400), `Another beginning ${word(120, 'Rathaus')} ${phrase(300)}`).replace('## ', '# ').replace(code, `${code} ${word(90)}`).replace('2. paragraph', '2. passage');
  const start = async (...files) => {
    for (const [file, text] of files) await fs.writeFile(file, text);
    await at('open-project').click();
    await at('conflict-window').waitFor();
  };
  const cancel = async (...files) => {
    await at('conflict-cancel').click();
    await at('conflict-window').waitFor({ state: 'detached' });
    for (const file of files) await fs.rm(file);
  };
  await start([second, other]);
  await look('two versions of an entry', '.conflict-body');
  await at('conflict-fold').first().click();
  await look('two versions, all paragraphs', '.conflict-body');
  // the buttons are in sight without scrolling, and none of them has the focus or looks like the one to take
  for (const id of ['conflict-cancel', 'conflict-keep-1', 'conflict-keep-2', 'conflict-keep-all']) {
    const [box, style] = await at(id).evaluate((el) => [el.getBoundingClientRect().bottom <= innerHeight, [document.activeElement === el, el.className, getComputedStyle(el).backgroundColor].join()]);
    assert.ok(box, `${id} is in sight`);
    assert.equal(style, await at('conflict-cancel').evaluate((el) => [false, '', getComputedStyle(el).backgroundColor].join()), id);
  }
  await cancel(second);
  await start([second, whole.replace('type: scene', `type: lore\ncategory: ${word(80)}`)]);
  await at('conflict-same-text').waitFor();
  await look('two versions, only details', '.conflict-body');
  await cancel(second);
  await start([second, other], [third, whole.slice(0, whole.indexOf('\n---\n') + 5)]);
  assert.equal(await at('conflict-version').count(), 3);
  await look('three versions of an entry, one without text', '.conflict-body');
  await cancel(second, third);
  step('the question about versions of an entry: long names and words wrap, the buttons are in sight, and none of them is the one that a key takes');
}
{
  const logo = await win.evaluate(async () => {
    const load = async (src) => (await Object.assign(new Image(), { src }).decode(), true);
    const img = document.querySelector('.welcome h1 img');
    const [i, card, p] = [img, img.closest('.welcome-card'), document.querySelector('.welcome p')].map((x) => x.getBoundingClientRect());
    return { loaded: await load(img.src), page: await load(document.querySelector('link[rel="icon"]').href), width: i.width, ratio: i.width / i.height, room: Math.min(i.left - card.left, card.right - i.right, i.top - card.top, p.top - i.bottom) };
  });
  assert.equal(logo.loaded && logo.page, true);
  assert.equal(await win.getByRole('heading', { level: 1, name: 'Polychronicon', exact: true }).count(), 1, 'the name, for a screen reader');
  assert.ok(logo.width >= 65 && Math.abs(logo.ratio - 410.75 / 255.12) < 0.01, JSON.stringify(logo));
  assert.ok(logo.room >= (logo.width / 410.75) * 155 / 4, `a quarter of the height of the symbol is empty around the logo: ${JSON.stringify(logo)}`);
  assert.equal(await win.title(), 'Polychronicon');
  await fs.access('dist-electron/icon.ico'); // the window takes its icon from here, also in a packed app
  step('the logo on the start screen, the icon of the page and of the window');
}
// the messages about second files of the project, with names as long as Windows takes them in most folders
const seconds = [...[1, 2, 3, 4].map((n) => `timeline.sync-conflict-20261226-10150${n}-${n % 2 ? word(110) : phrase(110)}.json`), `project (${phrase(120)}’s conflicted copy 2026-12-26).json`];
for (const x of seconds) await fs.writeFile(path.join(projectDir, x), (await fs.readFile(path.join(projectDir, `${x.slice(0, x.search(/[^a-z]/))}.json`), 'utf8')).replace(/"(name|note)": "/, '"$1": "Not here: '));
await at('open-project').click();
await win.waitForSelector('.card');
await until('the messages about second files', async () => (await win.locator('.toast.stay').count()) === 2);
await look('messages about second files of the project');
assert.ok(await win.locator('.toast.stay').evaluateAll((all) => all.every((x) => x.querySelector('button').getBoundingClientRect().width > 30 && x.scrollWidth <= x.clientWidth)));
for (const x of seconds) assert.ok((await win.getByTestId('toasts').innerText()).includes(x), x);
while (await at('toast-ok').count()) await at('toast-ok').first().click();
for (const x of seconds) await fs.rm(path.join(projectDir, x));
step('the messages about second files wrap, however long the names are, and stay until OK');
await look('timeline');
const card = (id) => win.locator('.card', { hasText: id }).first();
const reveal = async (text) => {
  await at('toggle-entry-list').click();
  await at('tl-list-search').fill(text);
  await at('tl-row').filter({ hasText: text }).first().click();
  await win.waitForTimeout(500);
};
await reveal('The old tower');
await look('details of an entry with links to it', '.inspector');
await at('toggle-entry-list').click();
await reveal(long.word.slice(0, 20));
await at('tl-list-search').fill('');
await look('list beside the timeline, details panel', '.tl-list-body');
await menuOn('menu of a row in the list', at('tl-row').first());
await at('toggle-entry-list').click();
await look('details panel, at its end', '.inspector');
await at('project-menu').click();
await at('context-menu').waitFor();
await look('project menu');
await escape();
await at('settings-btn').click();
await look('settings', '.settings-panel');
await at('settings-btn').click();
await win.getByRole('button', { name: 'Fit', exact: true }).click(); // all cards are in view
await win.waitForTimeout(400);
await win.locator('.link-dot.filled').last().hover();
await win.locator('.link-card').waitFor();
await look('note of a connection');
await win.locator('[data-link-dot="k2"] .link-dot').hover();
await look('a connection without a note');
await win.mouse.move(5, 300);
await menuOn('menu of a connection', win.locator('.link-dot.filled').last());
await win.locator('.link-dot.filled').last().click();
await look('writing a note, details of a connection', '.inspector');
await escape();
await win.keyboard.press('f');
await win.waitForTimeout(400);
const nowhere = () =>
  win.evaluate(() => {
    const r = document.querySelector('.timeline').getBoundingClientRect();
    for (let y = r.top + 40; y < r.bottom - 60; y += 20)
      for (let x = r.right - 60; x > r.left + 20; x -= 20) if (document.elementFromPoint(x, y)?.closest('.timeline') && !document.elementFromPoint(x, y).closest('.card, .link-dot-wrap, .edge')) return [x, y];
  });
await card('winter').click();
await look('details of a long title', '.inspector');
await at('tag-type-select').selectOption('__new');
await look('the name of a new tag type');
await escape();
await win.getByText('+ time of day').click();
await at('date-add-calendar').click();
assert.notEqual(await at('date-year-1').inputValue(), '', 'the second calendar is matched, so its date is written');
await look('a date in two calendars');
await win.getByRole('button', { name: 'Undo' }).click();
await at('date-day').fill('99');
await at('date-day').press('Enter');
await look('a date that does not exist');
await win.getByRole('button', { name: 'Undo' }).click();
await win.mouse.click(...(await nowhere()));
await card('winter').click();
await at('follow-auto').uncheck();
await lookAtMenu('menu of an empty place', async () => win.mouse.click(...(await nowhere()), { button: 'right' }));
await win.getByRole('button', { name: 'Undo' }).click();
await inView(win, () => at('auto-toggle').uncheck());
await look('without auto-arrange');
await inView(win, () => at('free-toggle').check());
await look('free placement');
await choose(win, 'line-toggle');
await look('free placement, with the line hidden');
await choose(win, 'line-toggle');
await inView(win, () => at('free-toggle').uncheck());
await inView(win, () => at('auto-toggle').check());
await at('swap-calendar').click();
await look('dates in the other calendar');
await at('swap-calendar').click();
await card('winter').click();
await at('show-on-timeline').uncheck();
await look('a hidden card, and a message about it');
await at('show-on-timeline').check();
{
  const line = async (from) => {
    await from.hover();
    const b = await from.locator('.handle.out').boundingBox();
    await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await win.mouse.down();
  };
  await reveal(long.word.slice(0, 20));
  await at('toggle-entry-list').click();
  await win.waitForTimeout(400);
  const { x: edge } = await at('timeline').boundingBox();
  await slideTo(win, card('winter'), edge - 60); // most of it is in view
  await line(card('Rathaus'));
  const b = await card('winter').boundingBox();
  await win.mouse.move(b.x + b.width - 12, b.y + b.height / 2, { steps: 8 }); // the rest of it lies outside
  await until('the reason is shown', () => win.locator('.connect-reason').isVisible());
  await look('a connection against the dates');
  await win.mouse.up();
  await at('mistakes-count').waitFor();
  await at('mistakes-btn').click();
  await look('the list of mistakes');
  await at('is-meant').last().click();
  await look('the list of mistakes, one meant');
  await at('mistakes-close').click();
  await line(card('Rathaus'));
  await win.mouse.move(...(await nowhere()), { steps: 8 });
  await win.mouse.up();
  await at('drop-prompt').waitFor();
  await look('a new entry at the end of a line');
  await escape();
}
await card('winter').click({ button: 'right' });
await look('menu of a card', '.context-menu');
await at('cm-new-category').click();
await at('prompt-input').fill(long.title);
await look('a question');
await escape();
await win.keyboard.press('Control+a');
await win.waitForTimeout(100);
await look('several selected');
await menuOn('menu of several cards', card('winter'));
await escape();

// 2. Exporting. Tag types, and suggestions for a tag
await card('winter').click();
await at('project-menu').click();
await at('pm-export').click();
await look('exporting an entry', '.export-body');
await at('export-novel').check();
await look('exporting a novel', '.export-body');
await escape();
// the version history: a version with a very long name, and then a card, a tag type and a title are different
await at('project-menu').click();
await at('pm-history').click();
await at('history-window').waitFor();
await look('version history without a version', '.history-list');
await at('history-keep').click();
await at('history-name').fill(`${long.title} ${word(80)}`);
await look('naming a version', '.history-list');
await win.keyboard.press('Enter');
await at('history-version').first().waitFor();
await escape();
await card('winter').click();
await win.keyboard.press('Delete');
await card(long.word).click();
await win.keyboard.press('n');
await at('project-menu').click();
await at('pm-history').click();
await at('history-difference').first().waitFor();
for (const x of await at('history-show').all()) await x.click();
await look('version history with everything open', '.history-list, .history-shown');
await at('history-tick').first().check();
await at('history-all').click();
await look('the question before the whole project goes back', '.history-list, .history-shown');
await escape();
await win.keyboard.press('Control+z');
await win.keyboard.press('Control+z');
await card('winter').click();
await at('entry-title').fill(`Another title ${word(80)} ${phrase(80)}`);
await win.keyboard.press('Tab');
await card('Another title').click({ button: 'right' });
await at('cm-versions').click();
await at('history-version').first().waitFor();
await look('earlier versions of one entry', '.history-list, .history-shown');
await escape();
await win.keyboard.press('Control+z');
await card('winter').click();
await at('project-menu').click();
await at('pm-tag-types').click();
await at('tag-types').waitFor();
await look('tag types', '.modal.tag-types');
{
  const type = (name) => at('tag-types').locator('li', { has: win.getByRole('button', { name, exact: true }) });
  await type(word(60)).locator('.type-name').click();
  await at('tag-type-rename-input').fill('character');
  await win.keyboard.press('Enter');
  await look('a tag type with a name that exists');
  await at('tag-type-rename-input').fill('year');
  await win.keyboard.press('Enter');
  await look('a tag type with a name that is not possible');
  await escape();
  await type('character').getByTestId('tag-type-delete').click();
  await look('deleting a tag type with tags');
  await type('character').getByText('Cancel').click();
  await type(phrase(60)).getByTestId('tag-type-delete').click();
  await look('deleting a tag type without tags');
  await type(phrase(60)).getByText('Cancel').click();
}
await at('tag-types').locator('button.primary').last().click();
await at('tag-types').waitFor({ state: 'detached' });
if (!(await at('tag-value').count())) await card('winter').click();
await at('tag-value').fill('t');
await look('suggestions for a tag');
await escape();

// 3. The calendar window: every section, a new calendar, and how two of them relate
await at('project-menu').click();
await at('pm-calendars').click();
await at('calendar-editor').waitFor();
for (const i of [0, 1]) {
  await at('cal-item').nth(i).click();
  for (const s of await win.locator('.cal-sections > button').all()) {
    const label = (await s.innerText()).trim();
    await s.click();
    await look(`calendar ${i + 1}, ${label}`, '.cal-main');
  }
}
await resize(1436, 800); // about the narrowest window in which the four columns stand beside each other
assert.equal(await win.locator('.cal-body').evaluate((el) => getComputedStyle(el).display), 'grid');
for (const [i, section] of [[0, 'Year'], [0, 'Seasons'], [1, 'Year']]) {
  await at('cal-item').nth(i).click();
  await win.locator('.cal-sections > button', { hasText: section }).first().click();
  await look(`calendar ${i + 1} in four columns, ${section}`, section === 'Year' ? '.cal-preview' : '.cal-main');
}
await resize(width, height);
await at('cal-new').click();
await look('a new calendar', '.cal-main');
for (const shape of ['Months with set lengths', 'Months follow a moon', 'Moon months + leap months', 'No years: a running count']) {
  await at('cal-new').click();
  await at('tpl-wizard').click();
  await at('cf-wizard').getByText(shape).click();
  for (let i = 1; ; i++) {
    await look(`a new calendar, ${shape}, step ${i}`);
    if (!(await at('wz-next').isVisible())) break;
    await at('wz-next').click();
  }
  await at('cal-item').first().click();
  // the steps count as begun with another shape than they start with, and leaving them asks
  if (await at('kept-question').count()) {
    await look(`leaving the steps, ${shape}`, '.modal');
    await at('kept-leave').click();
  }
}
await at('cal-tab-relations').click();
await at('rel-table').waitFor();
await look('how calendars relate', '.cal-body.single');
await at('cal-tab-edit').click();
for (const i of [0, 1]) {
  await at('cal-item').nth(i).click();
  for (const s of await win.locator('.cal-sections > button').all()) {
    const label = (await s.innerText()).trim();
    await s.click();
    const plus = win.locator('.cal-main button:enabled', { hasText: /^\s*\+ / });
    const names = new Set(await plus.allInnerTexts());
    for (const name of names) await win.locator('.cal-main button:enabled').getByText(name, { exact: true }).last().click();
    if (names.size) await look(`calendar ${i + 1}, ${label}, one more of each`, '.cal-main');
  }
}
await at('cal-item').first().click();
await at('cal-section-year').click();
for (const way of ['Months follow a moon', 'A running count, no years']) {
  await win.locator('.cal-main').getByText(way).click();
  await look(`calendar 1, ${way}`, '.cal-main');
}
await at('cal-cancel').click();
await at('project-menu').click();
await at('pm-calendars').click();
await at('cal-item').nth(1).click();
await at('cal-make-main').click();
await look('another main calendar');
await at('cal-delete').click();
await look('deleting a calendar');
await at('cal-cancel').click();
// a third calendar, which counts days and has no years
await at('project-menu').click();
await at('pm-calendars').click();
await at('cal-item').first().click();
await at('cal-delete').click();
await at('cal-delete-confirm').click();
await look('dates that change with the calendars');
await at('cal-cancel').click();
await at('project-menu').click();
await at('pm-calendars').click();
await at('cal-new').click();
await at('tpl-count').click();
await at('cal-section-year').click();
await win.locator('.cal-main td input').first().fill(word(40));
await look('a calendar that counts days', '.cal-main');
await at('project-menu').dispatchEvent('click'); // the editor covers the toolbar
await at('close-project').dispatchEvent('click');
await at('draft-question').waitFor();
await look('closing with changes in the calendar window', '.modal');
await at('draft-back').click();
await at('cal-done').click();
await at('calendar-editor').waitFor({ state: 'detached' });
await card('winter').click();
await at('date-calendar').selectOption({ index: 2 });
await at('date-count').scrollIntoViewIfNeeded();
await look('a date in days', '.inspector');
await win.getByRole('button', { name: 'Undo' }).click();

// 4. Write: many tabs, two and four panes, a card, a link, colours, focus
await win.keyboard.press('Control+2');
await at('entry-list').waitFor();
const inList = (text) => at('entry-list').locator('.entry-item', { hasText: text }).first();
for (const text of ['The long winter', long.word.slice(0, 20), 'The old tower', '1 The long', '2 Donau', '3 The long', '4 Donau', '5 The long', '6 Donau']) {
  await inList(text).click();
  await win.waitForTimeout(40);
}
await look('write, many tabs');
await twoRows('write');
await menuOn('menu of an entry in the list', inList('The long winter'));
await inList('1 The long').click({ modifiers: ['Control'] });
await inList('2 Donau').click({ modifiers: ['Control'] });
await menuOn('menu of several entries in the list', inList('2 Donau'));
await menuOn('menu of a category', win.locator('.group-head.is-category').first());
await menuOn('menu of an era', win.locator('.group-head:not(.is-category)').first());
{
  const mode = await at('group-by').inputValue();
  await at('group-by').selectOption('tag:character');
  await look('the list by tag');
  await at('group-by').selectOption('category');
  await at('new-category').click();
  await at('prompt-input').fill(phrase(80));
  await win.keyboard.press('Enter');
  await look('a name that exists');
  await escape();
  await at('group-by').selectOption(mode);
  await win.locator('.entry-search').fill('zzz');
  await look('nothing found');
  await win.locator('.entry-search').fill('');
}
await at('tab').first().click();
await look('write, long words', '.entry-items');
await win.locator('.pane-scroll').first().evaluate((el) => (el.scrollTop = el.querySelector('.tab-body:not([style*="none"]) .prose pre').offsetTop - 200));
await look('write, a code block');
await menuOn('menu of a tab', at('tab').first());
const prose = win.locator('.tab-body:not([style*="none"]) .prose');
await selectIn(prose.locator('p').first(), 15);
await lookAtMenu('menu of selected text', onSelection);
await onSelection();
await at('context-menu').getByText('Yellow').click();
await lookAtMenu('menu of marked text', onSelection);
await win.keyboard.press('Control+z');
await onSelection();
await at('cm-link-entry').click();
await at('entry-picker').waitFor();
await look('choosing or making an entry', '.entry-picker-list');
await at('entry-picker-input').fill(word(60, 'Zz'));
await look('making an entry');
await escape();
await win.keyboard.press('ArrowLeft');
await menuOn('menu of text', prose.locator('p').first(), { position: { x: 30, y: 8 } });
await spelling('lettr', ['letter', 'later', 'letters', 'lettered']);
await menuOn('menu of a misspelled word', prose.locator('p').first(), { position: { x: 30, y: 8 } });
await spelling(word(60), []);
await menuOn('menu of a misspelled word without suggestions', prose.locator('p').first(), { position: { x: 30, y: 8 } });
await spelling('', []);
await win.locator('.format-bar').getByTitle('Link', { exact: true }).click();
await look('the address of a link');
await escape();
const gone = prose.locator('a.entry-link[data-entry="nobody"]');
await gone.scrollIntoViewIfNeeded();
await menuOn('menu of a link to a deleted entry', gone);
await gone.click();
await win.locator('.entry-card').waitFor();
await look('card of a deleted entry');
await escape();
const link = prose.locator('a.entry-link').first();
await link.hover();
await win.locator('.entry-card').waitFor();
await look('card of a link under the mouse');
await win.mouse.move(5, 300);
await win.locator('.entry-card').waitFor({ state: 'detached' });
await link.click();
await win.locator('.entry-card').waitFor();
await look('card of a link', '.entry-card-body');
{
  const row = await win.locator('.entry-card-actions button').evaluateAll((all) => all.map((b) => [b.textContent.trim(), Math.round(b.getBoundingClientRect().bottom)]));
  assert.equal(row.length, 5);
  if (Math.max(...row.map((b) => b[1])) - Math.min(...row.map((b) => b[1])) > 9) wrong.push(`card of a link: its buttons take more than one row: ${JSON.stringify(row)}`);
}
await escape();
await menuOn('menu of a link', link);
await link.click({ button: 'right' });
await win.locator('.context-menu').getByText('Change link…').click();
await at('entry-picker').waitFor();
await at('entry-picker-input').fill('Donau');
await look('choosing an entry', '.entry-picker-list');
await escape();
await at('highlight-btn').click();
await look('colours');
await escape();
for (const l of ['columns', 'grid']) {
  if (!(await at(`layout-${l}`).count())) continue;
  await at(`layout-${l}`).click();
  await look(`write, ${l}`);
  await menuOn(`menu of a tab, ${l}`, at('tab').first());
  const share = await win.locator('.pane .prose:visible').first().evaluate((el) => el.clientWidth / el.closest('.pane').clientWidth);
  assert.ok(share > 0.65, `the margins shrink with a narrow pane: the text has ${share.toFixed(2)} of it`);
}
await win.locator('[data-testid^="layout-"]').first().click();
await at('focus-btn').click();
await look('focus');
await escape();

// What wraps still works: tabs in every row, a title of several lines, the text of a code block
{
  const pane = (i) => at(`pane-${i}`);
  const tabs = (i) => pane(i).getByTestId('tab');
  const names = (i) => tabs(i).evaluateAll((all) => all.map((t) => t.title));
  const rows = () => tabs(0).evaluateAll((all) => all.map((t) => Math.round(t.getBoundingClientRect().top)));
  const all = await names(0);
  assert.equal(all.length, 9);
  const tops = await rows();
  const second = tops.indexOf([...new Set(tops)][1]); // the first tab of the second row
  assert.ok(second > 0, `the tabs take more than one row: ${tops}`);

  await tabs(0).nth(second).locator('.tab-close').click();
  assert.deepEqual(await names(0), all.filter((_, i) => i !== second), 'the cross of a tab in the second row closes that tab');
  await tabs(0).nth(second).click({ button: 'right' });
  await at('cm-close-tab').click();
  assert.deepEqual(await names(0), all.filter((_, i) => i !== second && i !== second + 1), 'so does its menu');

  await at('layout-columns').click();
  const here = await names(0);
  const there = await names(1);
  for (const i of [here.length - 1, 0]) {
    await tabs(0).nth(i).dragTo(pane(1).locator('.pane-scroll'));
    there.push(here.splice(i, 1)[0]);
    assert.deepEqual([await names(0), await names(1)], [here, there], 'a tab of the last row, and of the first, goes to the other pane');
  }
  await tabs(1).last().dragTo(tabs(0).last());
  here.push(there.pop());
  assert.deepEqual([await names(0), await names(1)], [here, there], 'a tab can be dropped on a tab in the last row');
  await at('layout-single').click();
  step('tabs in the second row: closed with the cross and the menu, dragged to another pane and back');
}
{
  await inList('The old tower').click();
  const shown = win.locator('.tab-body:not([style*="none"])');
  const title = shown.getByTestId('doc-title');
  const inText = () => win.evaluate(() => !!document.activeElement?.closest('.ProseMirror'));
  const lines = () => title.evaluate((el) => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)));
  assert.ok((await lines()) > 2, 'a long title takes several lines');
  await title.focus();
  await win.keyboard.press('Control+Home');
  const cursor = () => title.evaluate((el) => el.selectionEnd);
  await win.keyboard.press('ArrowDown');
  await win.waitForTimeout(150); // the text would take the focus a moment later
  assert.equal(await inText(), false, 'ArrowDown goes down in a title of several lines');
  assert.ok((await cursor()) > 0);
  await win.keyboard.press('Control+End');
  for (let i = 0; i < 3; i++) await win.keyboard.press('ArrowLeft');
  await win.keyboard.press('ArrowDown');
  await win.keyboard.press('ArrowDown');
  await until('ArrowDown goes from the last line of the title to its end, and then into the text', inText);
  await win.keyboard.type('Bells. ');
  await title.focus();
  await win.keyboard.press('Control+a');
  await win.keyboard.insertText('Old\ntower'); // as a paste does; Ctrl+V would take the clipboard of the computer
  await win.keyboard.press('Enter');
  await until('Enter goes to the text', inText);
  assert.equal(await title.inputValue(), 'Old tower', 'a title is one line, also when two lines come in');
  assert.equal(await lines(), 1);
  await title.focus();
  await win.keyboard.press('Home');
  await win.keyboard.press('ArrowDown');
  await until('ArrowDown goes from a title of one line into the text at once', inText);
  await win.keyboard.press('Control+s');
  const saved = async () => {
    const dir = path.join(projectDir, 'entries');
    const file = (await fs.readdir(dir)).find((n) => n.includes('tower'));
    return fs.readFile(path.join(dir, file), 'utf8');
  };
  await until('the entry is saved', async () => (await saved()).includes('title: Old tower\n'));
  const text = await saved();
  assert.ok(text.includes('Bells. '), text.slice(0, 400));
  assert.ok(text.includes(`\`\`\`\n${code}\n${word(200)}\n\`\`\`\n`), 'a code block is saved with the lines that it had');
  step('a title of several lines, and the lines of a code block in the file');
}

// 5. Novel: the page, menus, adding scenes
await win.keyboard.press('Control+3');
await at('novel-page').waitFor();
await at('novel-menu').click();
await at('context-menu').waitFor();
await look('menu of novels', '.context-menu');
await win.locator('[data-testid^="novel-choose-"]', { hasText: 'The long winter' }).click();
await at('novel-page').locator('[data-scene="long"]').waitFor();
await look('novel', '.novel-panel .entry-items');
await twoRows('novel');
await menuOn('menu of a scene in the list of the novel', at('novel-scene-row').first());
await menuOn('menu of a chapter in the list of the novel', at('novel-chapter-row').first());
await menuOn('menu of a scene with a missing file', at('novel-missing-row').first());
await at('novel-page').locator('h2').first().click();
await look('novel, a long chapter title');
await menuOn('menu of a chapter title', at('novel-page').locator('h2').first());
{
  const p = at('novel-page').locator('[data-scene="long"] > p');
  await menuOn('menu of text in the novel', p.first(), { position: { x: 60, y: 8 } });
  await selectIn(p.first(), 15);
  await lookAtMenu('menu of selected text in the novel', onSelection);
  await win.keyboard.press('ArrowLeft');
  await p.locator('a.entry-link[data-entry="more1"]').click();
  await at('card-locked').waitFor();
  await look('card of a scene in the novel');
  await escape();
  await at('novel-page').locator('.scene-border').nth(1).hover();
  await look('between two scenes');
  await at('novel-scene-row').last().click({ button: 'right' });
  await at('cm-take-out').click();
  await look('a scene that was taken out, and a message about it');
  await win.keyboard.press('Control+z');
}
await at('novel-add-scenes').click();
await at('add-scenes').waitFor();
for (const box of (await at('add-group-tick').all()).slice(0, 3)) await box.click();
await look('adding scenes', '.add-list');
await look('adding scenes, the order', '.add-order');
await at('add-novel').selectOption({ label: 'New novel' });
await at('add-search').fill('zzz');
await look('adding scenes to a new novel, nothing found');
await escape();

// a scene that was split, and whose first half got a later date: a window asks for a date when the split is redone
await at('novel-scene-row').first().click();
const text = at('novel-page').locator('[data-scene="long"] > p').first();
await text.click({ button: 'right', position: { x: 60, y: 40 } });
await at('cm-split-scene').click();
await win.keyboard.press('Control+z');
await at('entry-inspector').getByTestId('date-day').fill('2');
await at('entry-inspector').getByTestId('date-day').press('Enter');
await win.waitForTimeout(300);
await at('novel-page').evaluate((el) => el.editor.view.focus());
await win.keyboard.press('Control+Shift+z');
await at('date-window').waitFor();
await look('a date for the second half', '.date-window');
await at('date-window-none').click();

// a novel without scenes, and a project without novels
await at('novel-menu').click();
await at('novel-create').click();
await at('prompt-input').fill('');
await at('prompt-ok').click();
await look('a novel without a name');
await at('prompt-input').fill(long.title);
await at('prompt-ok').click();
await at('novel-first-scene').waitFor();
await look('a novel without scenes');
while (await at('novel-menu').count()) {
  await at('novel-menu').click();
  await at('novel-delete').click();
  await win.waitForTimeout(100);
}
await look('no novel');

// 6. The start screen, which knows the project now
await closeProject();
await look('start screen, with a recent project');

step(`${stops} stops, and ${places.size} places that scroll up and down: ${[...places].join(', ')}`);
if (process.env.E2E_LIST) console.log([...new Set(wrong)].join('\n'));
else assert.deepEqual(wrong, []);
assert.deepEqual(errors, []);
await app.close();
console.log('E2E LAYOUT PASSED');
