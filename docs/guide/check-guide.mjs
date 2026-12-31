// Walks through the steps of the user guide (index.html) in the real app, and takes the guide's pictures.
//
//   npm run build
//   node docs/guide/check-guide.mjs                 all parts, two app windows at a time
//   node docs/guide/check-guide.mjs writing links   only these parts (the names are in `parts` below)
//
// It uses the sample world and an invented project in a temporary folder. The app keeps the windows out of sight, because
// POLYCHRONICON_TEST_DIR is set. The clipboard, the file dialogs, Explorer and the web browser are replaced by stand-ins,
// so nothing of the person at this computer is read or changed. To see from outside that no window comes on a screen, run
// docs/handover/watch-windows.ps1 beside it.
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { base as temp, choose, inView, toLevel } from '../../scripts/testFolder.mjs';

const self = fileURLToPath(import.meta.url);
const repo = path.resolve(path.dirname(self), '../..');
const images = path.join(path.dirname(self), 'images');

// ---- helpers -------------------------------------------------------------------------------------------------------

async function open(part, folder, sample, prepare) {
  await fs.mkdir(temp, { recursive: true });
  const base = await fs.mkdtemp(path.join(temp, `${part}-`));
  const dir = path.join(base, folder);
  await prepare?.(base, dir);
  const env = { ...process.env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: path.join(base, 'settings'), POLYCHRONICON_TEST_IMAGE: path.join(base, 'harbour.png') };
  const app = await electron.launch({ cwd: repo, args: ['.', '--no-sandbox', '--force-device-scale-factor=1.25'], env });
  const win = await app.firstWindow();
  win.setDefaultTimeout(4000);
  let failed = 0;
  win.on('pageerror', (e) => { failed++; console.log(`  FAIL error in the app: ${e}`); });
  await app.evaluate(({ BrowserWindow, clipboard, dialog, shell }, out) => {
    const g = globalThis;
    Object.assign(g, { clip: '', asked: [], opened: [], answer: 2 });
    clipboard.readText = async () => g.clip;
    clipboard.writeText = async (t) => { g.clip = t; };
    dialog.showMessageBox = async (...a) => { g.asked.push(a.at(-1).buttons.join(' / ')); return { response: g.answer }; };
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: out });
    shell.openPath = async (p) => { g.opened.push(p); return ''; };
    shell.openExternal = async (p) => { g.opened.push(p); };
    BrowserWindow.getAllWindows()[0].setContentSize(1680, 960);
  }, path.join(base, 'export.md'));

  const id = (x) => win.getByTestId(x);
  const settle = (ms = 250) => win.waitForTimeout(ms);
  const t = {
    app, win, id, settle, base, dir,
    key: (k) => win.keyboard.press(k),
    type: (x) => win.keyboard.type(x),
    card: (x) => win.locator('.card', { hasText: x }).first(),
    empty: async () => { await win.locator('.timeline').click({ position: { x: 20, y: 20 } }); await settle(100); },
    toast: async () => (await id('toasts').innerText()).replace(/\s+/g, ' '),
    main: (name) => app.evaluate((_e, n) => globalThis[n], name),
    /** A check: the value must equal `want`, or contain it when both are texts or `want` is a pattern. */
    is: (what, got, want = true) => {
      const ok = want instanceof RegExp ? want.test(got) : typeof want === 'string' ? String(got).includes(want) : JSON.stringify(got) === JSON.stringify(want);
      if (!ok) failed++;
      console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${want}`}`);
    },
    /** A step could not be done: say why, and what was on screen. */
    stopped: async (e) => {
      failed++;
      const seen = await win.evaluate(() => [document.querySelector('.mode-switch .on')?.textContent ?? 'start screen', document.activeElement?.outerHTML.slice(0, 160), document.body.innerText.replace(/\s+/g, ' ').slice(0, 300)]).catch(() => []);
      console.log(`  FAIL stopped here: ${(e.stack ?? String(e)).replace(/\x1b\[[0-9;]*m/g, '').slice(0, 1200)}\n       on screen: ${seen.join(' | ')}`);
    },
    menu: async () => { await id('context-menu').waitFor(); return (await id('context-menu').innerText()).replace(/\n+/g, ' | '); },
    file: async (sub, start) => {
      const d = path.join(dir, sub);
      const f = (await fs.readdir(d).catch(() => [])).filter((x) => x.includes(start));
      return f.length ? { name: f[0], text: await fs.readFile(path.join(d, f[0]), 'utf8') } : null;
    },
    /** Select a phrase in the text by typing it, and open the right-click menu on it. */
    phrase: async (before, words) => {
      await win.keyboard.type(before + words);
      for (let i = 0; i < words.length; i++) await win.keyboard.press('Shift+ArrowLeft');
      await settle(150);
      await t.rightClickSelection();
    },
    rightClickSelection: async () => {
      const p = await win.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await win.mouse.click(...p, { button: 'right' });
      await id('context-menu').waitFor();
    },
    drag: async (from, to) => {
      await win.mouse.move(...from);
      await win.mouse.down();
      await win.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
      await win.mouse.move(...to, { steps: 4 });
      await settle(120);
    },
    /** Close the project and open it again, as someone does on another day. `between` can change its files meanwhile. */
    reopen: async (between) => {
      await id('project-menu').click(); await id('close-project').click(); await id('new-project').waitFor(); await settle(300);
      await between?.();
      await win.locator('.recent-item').first().click(); await id('project-menu').waitFor(); await settle(600);
    },
    /** the words right after the cursor */
    cursor: () => win.evaluate(() => { const { anchorNode: n, anchorOffset: i } = getSelection(); const p = n?.parentElement.closest('p'); if (!p) return ''; const r = document.createRange(); r.setStart(n, i); r.setEnd(p, p.childNodes.length); return r.toString().slice(0, 16); }),
    middle: async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; },
    /** The window for a picture: lower than usual where there would be much empty space. */
    height: async (h) => { await app.evaluate(({ BrowserWindow }, y) => BrowserWindow.getAllWindows()[0].setContentSize(1680, y), h); await settle(400); },
    /** A picture. `around` is a list of locators to crop to; `marks` puts a number next to an element. */
    picture: async (name, { around, pad = 24, marks = [], keepMouse = false, maxHeight = Infinity } = {}) => {
      if (!keepMouse) { await win.mouse.move(700, 4); await win.evaluate(() => document.activeElement?.blur?.()); await settle(150); }
      const tidy = await win.addStyleTag({ content: '[data-testid=toasts] { visibility: hidden }' }); await settle(100);
      const at = [];
      for (const [l, n, place = 'below'] of marks) {
        const b = await l.boundingBox();
        const mid = b.y + b.height / 2 - 13;
        at.push([...{ below: [b.x + b.width / 2 - 13, b.y + b.height + 6], left: [b.x - 28, mid], right: [b.x + b.width + 6, mid], inside: [b.x + b.width - 32, mid], above: [b.x + 180, b.y - 32], corner: [b.x - 13, b.y - 13] }[place], n]);
      }
      await win.evaluate((list) => {
        for (const [x, y, n] of list) {
          const d = document.createElement('div');
          d.className = 'guide-mark';
          d.textContent = n;
          d.style.cssText = `position:fixed;z-index:99999;left:${x}px;top:${y}px;width:26px;height:26px;border-radius:50%;background:#fff;color:#111;font:700 15px/26px 'Segoe UI',system-ui,sans-serif;text-align:center;box-shadow:0 0 0 3px #d9480f,0 2px 8px #000`;
          document.body.append(d);
        }
      }, at);
      let clip;
      if (around) {
        const bs = (await Promise.all(around.map((l) => l.boundingBox()))).filter(Boolean);
        const x = Math.max(0, Math.min(...bs.map((b) => b.x)) - pad), y = Math.max(0, Math.min(...bs.map((b) => b.y)) - pad);
        const { w, h } = await win.evaluate(() => ({ w: innerWidth, h: innerHeight }));
        clip = { x, y, width: Math.min(w, Math.max(...bs.map((b) => b.x + b.width)) + pad) - x, height: Math.min(maxHeight, Math.min(h, Math.max(...bs.map((b) => b.y + b.height)) + pad) - y) };
      }
      await win.screenshot({ path: path.join(images, `${name}.png`), clip });
      await win.evaluate(() => { document.querySelectorAll('.guide-mark').forEach((x) => x.remove()); });
      await tidy.evaluate((x) => x.remove());
    },
    close: async () => {
      const gone = app.waitForEvent('close');
      await app.evaluate(({ BrowserWindow }) => { globalThis.answer = 1; BrowserWindow.getAllWindows()[0].close(); });
      await gone;
      await fs.rm(base, { recursive: true, force: true });
      return failed;
    },
  };
  await app.evaluate(() => { globalThis.clip = 'stand-in'; });
  if ((await win.evaluate(() => window.polychronicon.readClipboard())) !== 'stand-in') throw new Error('The stand-in clipboard is not in use; stopping before anything is copied.');
  await settle(400);
  if (sample) { await id('new-sample').click(); await win.waitForSelector('.card'); await settle(500); await t.key('f'); await settle(500); }
  return t;
}

/** "Fit" zooms the sample world out until no stretch is shortened: zoom back in at the first card, so that the cards can be read. */
const zoomBack = async ({ win, card, settle }) => {
  const one = await card('The Creation of the World').boundingBox(); await win.mouse.move(one.x + 1, one.y - 60); await win.mouse.wheel(0, -1436); await settle(300);
};

const inList = async (t, title) => {
  await t.id('toggle-entry-list').click();
  await t.id('timeline-entry-list').locator('.tl-row', { hasText: title }).first().click();
  await t.id('tl-list-close').click();
  await t.settle(300);
};

/** What the parts about novels share. */
const novelTools = (t) => {
  const { win, id, key, type, settle } = t;
  const row = (title) => id('novel-panel').locator('[data-item]').filter({ has: win.getByText(title, { exact: true }) }).first();
  return {
    page: id('novel-page'), row,
    /** the titles in the panel, chapters with a # */
    rows: () => id('novel-panel').locator('[data-item]').evaluateAll((l) => l.map((x) => (x.dataset.testid === 'novel-chapter-row' ? '# ' : '') + x.querySelector('.nr-title').textContent)),
    /** where these words are on the page */
    spot: (words) => id('novel-page').evaluate((el, words) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const i = walk.currentNode.data.indexOf(words);
        if (i < 0 || walk.currentNode.parentElement.closest('.scene-border')) continue;
        const r = document.createRange(); r.setStart(walk.currentNode, i); r.setEnd(walk.currentNode, i + 1);
        const b = r.getBoundingClientRect(); return [b.left + 1, b.top + b.height / 2];
      }
      return null;
    }, words),
    /** go to a scene and write there; the editor needs a moment to put the cursor in its place */
    goTo: async (title) => { await row(title).click(); await settle(60); await id('novel-page').focus(); await settle(80); },
    dropBelow: async (title, last) => { await row(title).dragTo(row(last), { targetPosition: { x: 40, y: (await row(last).boundingBox()).height * 0.8 } }); await settle(300); },
    create: async (name) => { await key('Control+3'); await settle(300); await id('create-novel').click(); await settle(200); await type(name); await key('Enter'); await settle(300); },
    /** in the empty space under the last row */
    dropUnder: async (title) => { const last = await id('novel-panel').locator('[data-item]').last().boundingBox(); await t.drag(await t.middle(row(title)), [last.x + 60, last.y + last.height + 60]); await win.mouse.up(); await settle(300); },
    current: () => id('novel-panel').locator('[aria-current] .nr-title').innerText(),
    tick: async (...titles) => { for (const x of titles) await id('add-row').filter({ hasText: x }).locator('input').check(); await settle(150); },
    add: async () => { await id('add-ok').click(); await settle(400); },
  };
};

// ---- the parts of the guide ----------------------------------------------------------------------------------------

const parts = {
  /** "Your first half hour" and "Projects and files", with an invented project. */
  async start() {
    const t = await open('start', 'Harbour Lights', false);
    const { win, id, key, type, card, is, settle } = t;
    try {
      const welcome = await win.locator('.welcome').innerText(); is('the start screen has the name', await win.getByAltText('Polychronicon').isVisible());
      for (const b of ['New project…', 'Open project…', 'New sample world…']) is(`start screen has ${b}`, welcome, b);
      await id('new-project').click(); await id('timeline').waitFor(); await settle(400);
      is('project is named after its folder', await win.locator('.project-name').innerText(), 'Harbour Lights');
      const tl = await id('timeline').boundingBox();
      await win.mouse.dblclick(tl.x + 320, tl.y + 300); await settle(300); await type('The storm'); await settle(200);
      is('double-click and type makes a named card', await card('The storm').innerText(), 'The storm');
      await id('date-year').fill('1200'); await id('date-year').press('Enter'); await settle(300);
      is('a year dates the card', await card('The storm').innerText(), '1200');
      await card('The storm').click(); await key('n'); await settle(300); await type('Wreck on the shore');
      await card('The storm').click(); await key('b'); await settle(300); await type('The empty harbour');
      await card('Wreck on the shore').click(); await key('p'); await settle(300); await type('A light at sea'); await settle(300);
      is('N, B and P give four cards', await win.locator('.card').count(), 4);
      is('and three connections', await win.locator('g.edge').count(), 3);
      await key('Tab'); await t.empty(); await key('f'); await settle(400);
      const all = await win.locator('.card').all();
      await t.picture('first-cards', { around: [...all, win.locator('.axis')].slice(0, 4), pad: 70 });
      await card('The storm').click(); await settle(200); await id('date-month').selectOption({ label: 'March' }); await id('date-day').fill('9'); await id('date-day').press('Enter'); await settle(200);
      is('month and day', await id('date-label').innerText(), '9 March 1200');
      await card('The storm').click(); await win.getByRole('button', { name: '+ Next' }).click(); await settle(300); await type('The morning after'); await settle(200); await key('Tab');
      is('+ Next in the middle takes over the connections', [await win.locator('.card').count(), await win.locator('g.edge').count()], [5, 4]);
      await t.empty(); await key('Control+z'); await key('Control+z'); await settle(300);
      is('undo takes it back', await win.locator('.card').count(), 4);
      await win.locator('.inspector .title-input').fill('The Long Winter'); await settle(900);
      is('the project can be renamed, the folder keeps its name', [await win.locator('.project-name').innerText(), (await fs.readdir(t.base)).includes('Harbour Lights')], ['The Long Winter', true]);
      await win.locator('.inspector .title-input').fill('Harbour Lights'); await settle(900);
      is('the project folder', (await fs.readdir(t.dir)).filter((x) => x !== '.trash').sort(), ['.history', 'assets', 'entries', 'project.json', 'timeline.json']);
      await id('project-menu').click();
      is('Project menu', await t.menu(), 'Calendars… | Tag types… | Point tags at matching entries | Version history… | Export… | Show project folder | Close project');
      await win.getByText('Show project folder').click(); await settle(200);
      is('Show project folder opens the folder', (await t.main('opened'))[0], 'Harbour Lights');
      await id('project-menu').click(); await id('close-project').click(); await settle(600);
      is('Recent list', await win.locator('.welcome').innerText(), 'Harbour Lights');
      await win.locator('.recent-item').evaluateAll((l) => l.forEach((x) => { const p = x.querySelector('.muted, small, .path'); if (p) p.textContent = 'C:\\Users\\Anna\\Documents\\Harbour Lights'; }));
      await t.picture('start', { around: [win.locator('.welcome-card')], pad: 40 });
      await id('new-project').click(); await settle(400);
      is('a folder that already holds a project is refused', await t.toast(), 'There is already a project in that folder.');
      await win.locator('.recent-item').first().click(); await win.waitForSelector('.card');
      is('a click under Recent opens the project', await win.locator('.card').count(), 4);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "The timeline", "Cards" and "Connections". */
  async timeline() {
    const t = await open('timeline', 'The Ember Road', true);
    const { app, win, id, key, type, card, is, settle, picture } = t;
    try {
      const bar = win.locator('.toolbar'); const badge = () => win.locator('.zoom-badge').innerText();
      is('the sample world opens with nine cards', await win.locator('.card').count(), 9);
      is('the strip shows the eras', await id('era-span').locator('text').allTextContents(), ['Age of Embers', 'Age of Men']);
      await card('Mira finds the letter').click(); await settle(200);
      await t.height(720); await key('f'); await settle(300);
      await zoomBack(t); // the picture shows the zigzag
      await picture('timeline', { marks: [
        [id('mode-write'), 1], [id('add-entry'), 2], [id('view-menu'), 3], [id('toggle-entry-list'), 4, 'right'], [id('view-calendar'), 5], [id('project-menu'), 6],
        [win.getByText('500', { exact: true }), 7, 'right'], [card('The Coming of Man'), 8, 'corner'], [win.locator('.link-dot.filled').first(), 9], [id('entry-title'), 10, 'left'],
      ] });
      await t.height(960);
      await key('Escape');
      // the View menu
      await id('view-menu').click(); await settle(200);
      const rows = await win.locator('.context-menu [role^=menuitem]').allTextContents();
      for (const x of ['Auto-arrange', 'Free placement', 'Compact', 'True scale', 'Room for the lines', 'Axis top', 'Middle', 'Bottom', 'Centuries']) is(`View menu: ${x}`, rows.some((r) => r.replace('✓', '').startsWith(x)), true);
      is('…which ticks what is on', (await win.locator('.context-menu [aria-checked=true]').allTextContents()).map((r) => r.replace('✓', '')).slice(0, 2), ['Compact', 'Middle']);
      await picture('view-menu', { around: [id('view-menu'), win.locator('.context-menu')], pad: 8 });
      await key('Escape'); is('Esc closes it', await win.locator('.context-menu').count(), 0);
      // moving around
      const tl = await id('timeline').boundingBox();
      await inList(t, 'Mira finds the letter'); const m = await card('Mira finds the letter').boundingBox(); await win.mouse.move(m.x + 10, m.y - 60);
      const axis = async () => (await win.locator('.axis').innerText().catch(() => '')) || (await win.locator('.axis text').allTextContents()).join(' ');
      const x0 = await axis(); for (let i = 0; i < 14; i++) await win.mouse.wheel(0, -120); await settle(200); is('scrolling zooms through time (the axis changes)', (await axis()) !== x0); for (let i = 0; i < 14; i++) await win.mouse.wheel(0, 120); await settle(200);
      const box = async (x) => card(x).boundingBox();
      const apart = async () => (await box('The gates close')).x - (await box('The Creation of the World')).x;
      for (let i = 0; i < 30; i++) await win.mouse.wheel(0, 200); await settle(300); const short = await axis(); is('zooming out goes on to the widest scale', await badge(), 'Millennia · compact'); await win.mouse.wheel(0, 200); await settle(200); is('…and stops there', (await axis()) === short);
      for (let i = 0; i < 20; i++) await win.mouse.wheel(0, -200); await settle(300); const long = await apart(); await key('f'); await settle(300); is('in the compact view Fit zooms out through time', (await apart()) < long - 100);
      let a = await box('Mira finds the letter'); await win.keyboard.down('Control'); await win.mouse.wheel(0, -60); await win.keyboard.up('Control'); await settle(200); is('Ctrl+scroll zooms the view', (await box('Mira finds the letter')).width > a.width);
      a = await box('Mira finds the letter'); await win.keyboard.down('Shift'); await win.mouse.wheel(0, 200); await win.keyboard.up('Shift'); await settle(200); is('Shift+scroll moves sideways', (await box('Mira finds the letter')).x !== a.x);
      await key('f'); await settle(300); a = await box('The Coming of Man'); await t.drag([tl.x + 700, tl.y + 80], [tl.x + 500, tl.y + 80]); await win.mouse.up(); await settle(200); is('dragging empty space moves the view', (await box('The Coming of Man')).x < a.x - 100);
      await key('f'); await settle(300); const first = await box('The Creation of the World'); is('F goes back to the start of the story', first.x > tl.x && first.x < tl.x + 200);
      for (const x of ['top', 'bottom', 'middle']) { await choose(win, `align-${x}`); await settle(100); }
      // zoomed out as far as "Fit" left it, no stretch is shortened
      await win.mouse.move(tl.x + tl.width / 2, tl.y + 80); await win.mouse.wheel(0, -1436); await settle(300);
      await choose(win, 'scale-true'); await settle(200); is('True scale', (await badge()).includes('compact'), false); await choose(win, 'scale-compact'); await settle(200);
      is('Compact says how much time a shortened stretch covers', await win.locator('.break-label').allTextContents().then((x) => x.join(' ')), '≈');
      await card('The First Crown').click(); await key('f'); await settle(300); await card('The Creation of the World').click(); const stays = (await box('The First Crown')).x; await key('Delete'); await settle(300); is('a date that goes does not move the cards in view', Math.abs((await box('The First Crown')).x - stays) < 1); await key('Control+z'); await settle(300);
      // connections
      await key('f'); await settle(300); await zoomBack(t); await win.locator('.link-dot.filled').first().hover(); await settle(400);
      is('hovering a filled dot shows the note', await win.locator('.link-card').innerText(), 'Men only arrive once');
      await picture('connection-note', { around: [win.locator('.link-card'), card('The Creation of the World'), card('The Coming of Man'), card('The Decline of the Elves')], pad: 9, keepMouse: true });
      await win.mouse.move(tl.x + 20, tl.y + 20); await key('f'); await settle(300);
      await win.mouse.move(tl.x + 20, tl.y + 20); await win.locator('.link-dot.empty').first().click(); await settle(200); await type('Both fear the fire.'); await key('Control+Enter'); await settle(200);
      is('a click on a dot writes a note', await win.locator('.inspector textarea').inputValue(), 'Both fear the fire.');
      const out = (x) => t.middle(card(x).locator('.handle.out'));
      await t.drag(await out('The Coming of Man'), await t.middle(card('The Creation of the World')));
      is('a connection that closes a circle is refused, with the reason', await win.locator('.connect-reason').innerText(), 'would close a circle'); await win.mouse.up();
      const edges = () => win.locator('g.edge').count(); const e0 = await edges();
      await t.drag(await out('The Creation of the World'), await t.middle(card('The Ember Pact'))); await win.mouse.up(); await settle(200); is('dragging from the dot to a later card connects', await edges(), e0 + 1);
      await t.drag(await out('The Coming of Man'), await t.middle(card('The First Crown'))); await win.mouse.down({ button: 'right' }); await win.mouse.up({ button: 'right' }); await win.mouse.up(); await settle(200); is('right-click while dragging cancels the line', await edges(), e0 + 1); await key('Escape');
      await win.mouse.dblclick(tl.x + 900, tl.y + 780); await settle(300); await win.locator('.timeline').click({ position: { x: 20, y: 20 } }); await settle(200); const e1 = await edges(); await t.drag(await t.middle(win.locator('[data-link-dot] button').last()), await t.middle(card('New entry'))); is('the dot held over a card names the three', await id('between-label').innerText(), '→ “New entry” →'); await win.mouse.up(); await settle(300); is('dropping the dot onto a card puts it in the middle', await edges(), e1 + 1); await key('Control+z'); await settle(300); is('…and Undo puts the one line back', await edges(), e1); const dot = win.locator('[data-link-dot] button').last(); await t.drag(await t.middle(card('New entry')), await t.middle(dot)); await settle(200); const [dx, dy] = await t.middle(dot); const over = await card('New entry').boundingBox(); is('a dot that a card covers moves beside it', dx > over.x && dx < over.x + over.width && dy > over.y && dy < over.y + over.height, false); await win.mouse.up(); await settle(200); await key('Control+z'); await settle(300); await key('Control+z'); await settle(300);
      await win.locator('.link-dot').first().click({ button: 'right' }); is('right-click on a dot', await t.menu(), 'Edit note | Insert entry here | Remove connection'); await id('cm-insert').click(); await settle(300); await type('The first fire'); await settle(200); is('Insert entry here', await card('The first fire').count(), 1);
      await key('f'); await settle(300);
      await t.drag(await out('The Decline of the Elves'), [tl.x + 900, tl.y + 780]); await win.mouse.up(); await id('drop-prompt').waitFor(); await type('The last grove'); await key('Enter'); await settle(300); is('Create from a dropped connection', await card('The last grove').count(), 1);
      // menus, several cards
      await card('Mira finds the letter').click({ button: 'right' }); const menu = await t.menu(); for (const x of ['Open in writing view', 'Add next', 'Add branch', 'Add parallel', 'Duplicate', 'Add to novel…', 'Add everything that follows…', 'Hide from timeline', 'New category…', 'Delete']) is(`card menu: ${x}`, menu, x); await key('Escape');
      await card('The Coming of Man').click(); await card('The Decline of the Elves').click({ modifiers: ['Control'] }); is('Ctrl+click selects several cards', await win.locator('.card.selected').count(), 2); await key('Escape');
      await win.keyboard.down('Shift'); await t.drag([tl.x + 10, tl.y + 50], [tl.x + 1000, tl.y + 860]); await win.mouse.up(); await win.keyboard.up('Shift'); is('Shift+drag draws a box', (await win.locator('.card.selected').count()) > 1); await key('Escape');
      // auto-arrange
      const pact = (await box('The Ember Pact')).y; a = await box('The Coming of Man'); await t.drag([a.x + 50, a.y + 20], [a.x + 50, a.y - 170]); await win.mouse.up(); await settle(300); is('the card was dragged to another row', Math.abs((await box('The Coming of Man')).y - a.y) > 50); is('the rest of its story line keeps its row', (await box('The Ember Pact')).y, pact); await key('Control+z'); await settle(300);
      // placing cards
      const elves = 'The Decline of the Elves'; const signs = () => card(elves).getByTestId('sign').count(); await inView(win, async () => is('auto-arrange is off until it is turned on', await id('auto-toggle').isChecked(), false));
      a = await box(elves); await t.drag([a.x + 50, a.y + 20], [a.x + 130, a.y + 20]); await win.mouse.up(); await settle(300); is('a card that is dragged away from its date gets a sign', await signs(), 1); await card(elves).click(); is('…and the panel says why', await id('wrong-place').innerText(), 'does not stand at its date'); await id('put-back').click(); await settle(300); is('“Back to its date” returns it', await signs(), 0); is('…to where it stood', Math.round((await box(elves)).x), Math.round(a.x));
      await inView(win, () => id('auto-toggle').check()); await settle(300);
      a = await box('The Decline of the Elves'); await t.drag([a.x + 50, a.y + 20], [a.x + 50, a.y + 190]); await win.mouse.up(); await settle(300); is('a dragged card stops following auto-arrange', await card('The Decline of the Elves').innerText(), '📌'); is('…and the box says so', await id('follow-auto').isChecked(), false); await id('follow-auto').check(); await settle(200); is('ticking it again lets go of the pin', (await card('The Decline of the Elves').innerText()).includes('📌'), false); await inView(win, () => id('auto-toggle').uncheck()); await settle(300);
      // free placement
      await key('f'); await settle(200); const stood = (await box(elves)).x; await inView(win, () => id('free-toggle').check()); await settle(300); is('free placement: the cards start where they stand', Math.round((await box(elves)).x), Math.round(stood)); await inView(win, async () => is('…and auto-arrange is grey', await id('auto-toggle').isDisabled(), true));
      a = await box(elves); await t.drag([a.x + 50, a.y + 20], [a.x + 250, a.y + 60]); await win.mouse.up(); await settle(300); is('…a card stays where it is put', Math.abs((await box(elves)).x - a.x - 200) < 1); is('…without a sign', await signs(), 0);
      a = await box(elves); const years = () => win.locator('.axis').first().innerHTML(); const line = await years(); await win.mouse.move(tl.x + 600, tl.y + 60); await win.mouse.wheel(0, -100); await settle(300); is('…scrolling stretches the time axis', (await years()) !== line); is('…and leaves the cards', (await box(elves)).x, a.x);
      await choose(win, 'line-toggle'); is('Hide line', await win.locator('.axis').count(), 0); await inView(win, async () => is('…becomes Show line', await id('line-toggle').innerText(), 'Show line')); await win.mouse.move(tl.x + 600, tl.y + 60); await win.mouse.wheel(0, 40); await settle(200); is('…and scrolling makes everything smaller', (await box(elves)).width < a.width); await choose(win, 'line-toggle');
      await win.getByRole('button', { name: 'Re-arrange' }).click(); await settle(200); await key('Control+z'); await settle(200); await inView(win, () => id('free-toggle').uncheck()); await settle(200); await choose(win, 'scale-compact'); await toLevel(win, 'Decades'); is('without free placement the cards are back at their dates', Math.round((await box(elves)).x), Math.round((await box('The Coming of Man')).x));
      // copies, with the stand-in clipboard
      await card('The Decline of the Elves').click(); const n = await win.locator('.card').count(); await key('Control+c'); await settle(150); await key('Control+v'); await settle(200); await key('Control+d'); await settle(300); is('copy, paste and duplicate cards', await win.locator('.card').count(), n + 2);
      // delete and undo
      await inList(t, 'The First Crown'); await key('Delete'); await settle(150); is('delete says how to get it back', await t.toast(), '.trash'); await settle(1100); is('the file is in .trash', !!(await t.file('.trash', 'crown'))); await key('Control+z'); await settle(300); is('undo brings the card back', await card('The First Crown').count(), 1);
      is('Timeline toolbar', (await bar.innerText()).replace(/\s+/g, ' '), 'View ▾ Re-arrange Fit');
      // last, because a jump changes the zoom
      const jumpTo = async (name) => { await id('scale-badge').click(); await id(`jump-${name}`).click(); await settle(200); };
      await jumpTo('Centuries'); is('the box at the bottom left jumps to a scale', (await badge()).startsWith('Centuries'));
      is('Compact shows it, with faint lines to the dates', await badge(), 'Centuries · compact');
      const crown = await card('The First Crown').boundingBox(); await win.mouse.move(tl.x + 700, tl.y + 80); await win.keyboard.down('Shift'); await win.mouse.wheel(0, crown.x - tl.x - 420); await win.keyboard.up('Shift'); await settle(200);
      const mira = card('Mira finds the letter'), its = win.locator(`[data-testid=faint-lines] [data-faint="${await mira.getAttribute('data-entry-id')}"]`); is('…one for a card beside its date', await its.count(), 1);
      const [mx, my] = await t.middle(mira); await win.mouse.move(mx, my); await settle(150); is('…stronger under the pointer', await its.evaluate((g) => g.classList.contains('strong')), true);
      { const line = await win.locator('.axis-line').first().boundingBox(); await win.screenshot({ path: path.join(images, 'compact.png'), clip: { x: tl.x + 20, y: line.y - 50, width: 1100, height: 260 } }); }
      // a connection past a card in the same row
      const there = await win.locator('.card').count(); await card('The Ember Pact').click(); await key('n'); await settle(300); await type('Set between'); await key('Enter'); await settle(300); await t.empty();
      { const round = () => win.locator('g.edge .edge-line').evaluateAll((all) => all.filter((l) => l.getAttribute('d').split('C').length === 4).length), was = await round();
        const [s, c, m] = [await card('Set between').boundingBox(), await card('The First Crown').boundingBox(), await mira.boundingBox()]; await t.drag([s.x + 40, s.y + 12], [(c.x + m.x) / 2 + 40, c.y + 12]); await win.mouse.up(); await settle(300);
        const [c2, s2, m2] = [await card('The First Crown').boundingBox(), await card('Set between').boundingBox(), await mira.boundingBox()]; is('a card dropped between two others stands between them in their row', c2.y === s2.y && c2.x < s2.x && s2.x < m2.x);
        is('a connection goes round a card between its two', await round(), was + 2); }
      for (let i = 0; i < 8 && (await win.locator('.card').count()) > there; i++) { await key('Control+z'); await settle(200); }
      await jumpTo('Days'); is('Compact shows every scale', await badge(), 'Days · compact'); await inList(t, 'Mira finds the letter'); await settle(200); is('at its date a card has no faint line', await its.count(), 0);
      await key('f'); await settle(200);
      await choose(win, 'scale-true'); await key('f'); await settle(200); 
      const gap = async () => (await box('The First Crown')).x - (await box('The Ember Pact')).x; await jumpTo('Centuries'); const crowded = await gap(), stretch = async () => (await box('The Coming of Man')).x - (await box('The Creation of the World')).x; const full = await stretch();
      await choose(win, 'scale-room'); await settle(300); is('“Room for the lines” keeps the level', await badge(), 'Centuries · room for lines'); is('…gives close cards room', (await gap()) > crowded + 50); is('…and keeps a long stretch at its length', Math.abs((await stretch()) - full) < 1.5);
      await jumpTo('Years'); is('…and a level keeps the view', await badge(), 'Years · room for lines');
      await choose(win, 'scale-true'); await jumpTo('Millennia'); is('Compact stands in where cards would be out of sight', await badge(), 'Millennia · compact'); is('…with a message', await win.locator('.toast', { hasText: 'Compact stands in for True scale' }).count() > 0, true);
      await inView(win, async () => is('…and a note in the menu', /Compact stands in/.test(await id('scale-true').innerText()) && (await id('scale-true').getAttribute('aria-checked')) === 'true', true)); await jumpTo('Decades'); is('…and the chosen view comes back', await badge(), 'Decades');
      await choose(win, 'scale-compact'); await key('f'); await settle(200);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "Entries without a date", "Hiding cards" and "The entry list". */
  async hiding() {
    const t = await open('hiding', 'The Ember Road', true);
    const { win, id, key, type, card, is, settle, picture } = t;
    try {
      const tl = await id('timeline').boundingBox();
      await inList(t, 'The gates close'); await key('n'); await settle(300); await type('The road north'); await key('Tab'); await settle(200);
      await t.drag([tl.x + 900, tl.y + 40], [tl.x + 700, tl.y + 40]); await win.mouse.up(); await settle(300);
      is('an entry without a date', await card('The road north').innerText(), 'undated'); is('the axis ends in "undated →"', await id('axis-undated-right').count(), 1);
      await key('Escape'); await picture('undated', { around: [card('The gates close'), card('The road north'), win.locator('.axis').locator('[data-testid=axis-undated-right]')], pad: 60 });
      await card('The road north').click(); await id('date-era').selectOption('Age of Men'); await id('date-year').fill('3201'); await id('date-year').press('Enter'); await settle(200); is('a date against a connection is taken', await card('The road north').innerText(), '3201'); is('…the line gets a sign', await win.locator('.link-dot.wrong').count(), 1); is('…and the panel says why', await win.locator('.inspector').getByTestId('reason').innerText(), 'but its date is later'); is('the triangle in the toolbar counts it', await id('mistakes-btn').innerText(), '1'); await id('is-meant').click(); await settle(200); is('“This is meant” hides the sign', await win.locator('.link-dot.wrong').count(), 0); await id('mistakes-btn').click(); is('…and the list keeps it', await id('mistakes-meant').innerText(), 'The gates close'); await id('show-again').first().click(); await settle(200); is('“Show again” brings it back', await win.locator('.link-dot.wrong').count(), 1); await id('mistakes-close').click(); await id('date-year').fill('about 3300'); await id('date-year').press('Enter'); await settle(200); is('a date that can’t be read shows as it was written', await card('The road north').innerText(), 'about 3300'); is('…with a sign', await card('The road north').getByTestId('sign').count(), 1); await id('date-era').selectOption('Age of Men'); await id('date-year').fill('3313'); await id('date-year').press('Enter'); await settle(200); is('with a date that fits, the triangle is gone', [await id('date-label').innerText(), await id('mistakes-btn').count()], ['3313', 0]); await key('Escape');
      await t.empty(); await key('f'); await settle(300); await card('The Ember Pact').click(); await id('date-day').fill('99'); await id('date-day').press('Enter'); await settle(300); is('a half readable date of a matched calendar places the card, before the date of one that is not matched', await card('The Ember Pact').innerText(), '99 Highsun 2950'); await key('Control+z'); await settle(200); await key('Escape');
      await id('add-entry').click(); await settle(300); await type('A dream about water'); await settle(200); is('+ Entry makes a loose card', await card('A dream about water').innerText(), 'undated'); is('…before the first date', (await card('A dream about water').boundingBox()).x < (await card('The Creation of the World').boundingBox()).x, true); await key('Tab'); await t.empty(); await key('Control+z'); await key('Control+z'); await settle(200);
      await key('f'); await settle(300); await card('The Ember Pact').click(); await key('h'); await settle(300);
      is('H hides a card', [await card('The Ember Pact').count(), await id('toggle-entry-list').innerText()], [0, 'Entries (1 hidden)']); is('dashed lines bridge the gap', (await id('bridge').count()) > 0);
      await id('toggle-entry-list').click(); await t.height(720); await key('f'); await settle(300); await zoomBack(t); await picture('entry-list', { around: [id('timeline-entry-list'), win.locator('.timeline')], pad: 0 }); await t.height(960); await key('f'); await settle(300);
      await id('tl-list-search').fill('mira'); is('search looks in titles and tags', await id('tl-row').count(), 2); await id('tl-row').nth(1).click(); await settle(200); is('a click finds the card', await win.locator('.card.selected').innerText(), 'Flight from Kessel'); await id('tl-list-search').fill('');
      await id('tl-filter-hidden').click(); await id('tl-row-toggle').click(); await settle(300); is('ticking the box shows the card again', await card('The Ember Pact').count(), 1); await id('tl-filter-all').click();
      await id('tl-group-toggle').first().click(); await settle(200); is('hide all hides a group', await card('The Coming of Man').count(), 0); await id('tl-group-toggle').first().click(); await settle(200); is('show all brings it back', await card('The Coming of Man').count(), 1);
      const listed = id('timeline-entry-list').locator('.tl-row'); await listed.nth(0).click(); await listed.nth(3).click({ modifiers: ['Shift'] }); await settle(200); is('Shift+click in this list selects everything in between', await win.locator('.card.selected').count(), 4); await id('tl-list-close').click(); await key('Escape');
      // entries of one type without a card
      const lore = async (title) => { await key('Control+2'); await id('entry-list').getByText('Mira finds the letter').click(); await id('pane-0').locator('[data-testid=editor]').click(); await key('Control+End'); await t.phrase(' ', title); await win.locator('.cm-row', { hasText: 'New entry from selection' }).getByRole('button', { name: 'Lore' }).click(); await settle(300); await key('Escape'); await key('Control+1'); await settle(300); return card(title).count(); };
      is('a new Lore entry starts with a card', await lore('The old well'), 1); await key('Escape'); await t.empty(); is('every type starts with a card', await id('type-defaults').getByRole('checkbox').evaluateAll((l) => l.map((x) => x.checked)), [true, true, true]);
      await id('type-default-lore').uncheck(); await settle(200); is('…until that is unticked for the type', await lore('The new well'), 0);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "The writing view", "Focus mode" and "Categories". */
  async writing() {
    const t = await open('writing', 'The Ember Road', true);
    const { app, win, id, key, type, is, settle, picture } = t;
    try {
      const list = id('entry-list'); const item = (x) => list.locator('.entry-item', { hasText: x }).first(); const ed = (n = 0) => id(`pane-${n}`).locator('.tab-body:visible [data-testid=editor]');
      await key('Control+2'); await list.waitFor(); is('an empty pane says how to start', await id('pane-0').innerText(), 'Open an entry from the list, drag one here, or double-click a card on the timeline.');
      await item('Mira finds the letter').click(); await id('layout-columns').click(); await id('pane-1').click(); await item('The Creation of the World').click(); await settle(300); await ed(0).click(); await settle(200); await t.height(720);
      await picture('writing', { marks: [[list.locator('input').first(), 1, 'inside'], [win.getByTitle('Scene break'), 2], [win.getByRole('button', { name: 'Details', exact: true }), 3], [id('focus-btn'), 4, 'right'], [id('pane-0').getByTestId('tab').first(), 5, 'right'], [id('pane-0').getByText('⇢ Timeline'), 6, 'left'], [id('pane-0').getByTestId('pane-footer'), 7, 'above'], [id('entry-title'), 8, 'inside']] });
      await t.height(960); await item('The First Crown').dragTo(id('pane-1')); await settle(300);
      is('list and drag open entries in the panes', [await id('pane-0').getByTestId('tab').count(), await id('pane-1').getByTestId('tab').count()], [1, 2]);
      await id('pane-1').getByTestId('tab').first().dragTo(id('pane-0')); await settle(300); is('a tab can be dragged to another pane', await id('pane-0').getByTestId('tab').count(), 2);
      for (const [l, n] of [['rows', 2], ['grid', 4], ['single', 1]]) { await id(`layout-${l}`).click(); await settle(100); is(`layout ${l}`, await win.locator('.pane').count(), n); }
      // categories
      await id('new-category').click(); await type('Book One'); await key('Enter'); await settle(200); const book = id('group-Book One').locator('.entry-item'); await item('The gates close').dragTo(id('group-Book One')); await settle(200); is('an entry dragged into a category', await book.count(), 1); await item('The gates close').dragTo(id('group-Age of Men')); await settle(200); is('…and out again, onto an era', await book.count(), 0); await item('Mira finds the letter').click(); await item('Flight from Kessel').click({ modifiers: ['Control'] }); await item('Flight from Kessel').dragTo(id('group-Book One')); await settle(200); is('selected entries go into a category together', await book.count(), 2);
      await item('Mira finds the letter').click(); await settle(200); await picture('categories', { around: [list], pad: 0, maxHeight: 580 });
      await id('group-Book One').locator('.group-head').click({ button: 'right' }); is('category menu', await t.menu(), 'Rename category… | Move up | Move down | Delete category'); await key('Escape');
      is('ways to group', (await id('group-by').locator('option').allTextContents()).join(' '), 'Category Era Type Timeline order');
      // formatting, checked in the saved file
      await item('Flight from Kessel').click(); await ed().click();
      for (const [k, w] of [['Control+b', 'fell'], ['Control+i', 'hard'], ['Control+Shift+s', 'nite']]) { await key(k); await type(w); await key(k); await type(' '); } await key('Enter');
      await id('format-bar').getByText('H2', { exact: true }).click(); await type('A heading'); await key('Enter');
      for (const [b, w] of [['Bulleted list', 'apple'], ['Numbered list', 'first'], ['Quote', 'said']]) { await win.getByTitle(b).click(); await type(w); await key('Enter'); await key('Enter'); }
      await win.getByTitle('Scene break').click(); await type('Mark me'); await key('Control+Shift+ArrowLeft'); await key('Control+Shift+h'); await settle(1200);
      const text = (await t.file('entries', 'flight')).text; for (const x of ['**fell**', '*hard*', '~~nite~~', '## A heading', 'apple', '1. first', '> said', '---', '<mark']) is(`saved as ${x}`, text.split('---\n').slice(2).join('---\n'), x);
      is('a scene break is three stars', await ed().locator('hr').evaluate((x) => getComputedStyle(x, '::after').content), '⁂');
      await id('highlight-btn').click(); is('six highlight colours', (await win.locator('.palette button').evaluateAll((l) => l.map((x) => x.title))).join(' '), 'Yellow Green Blue Pink Orange Purple'); await key('Escape');
      is('footer', (await id('pane-footer').innerText()).replace(/\s+/g, ' '), /words.*min read.*in project.*this session/);
      // focus mode with typewriter scrolling
      await id('settings-btn').click(); await id('settings-panel').getByText('Typewriter scrolling').click(); await id('settings-btn').click(); await item('Mira finds the letter').click(); await ed().click(); await key('Control+Shift+f'); await settle(1000);
      is('focus mode hides the toolbar', await win.locator('.toolbar').isVisible(), false); await ed().locator('p').nth(1).click(); await settle(200); await picture('focus', { around: [id('doc-title').first(), ed().locator('p').last()], pad: 90 });
      await key('Control+End'); await key('Enter'); const caret = () => win.evaluate(() => { const r = getSelection().getRangeAt(0); const b = r.getBoundingClientRect(); return b.height ? b.y : r.startContainer.getBoundingClientRect().y; });
      for (let i = 0; i < 14; i++) { await type('x'); await key('Enter'); } await type('x'); await settle(150); const y1 = await caret(); for (let i = 0; i < 6; i++) { await key('Enter'); await type('x'); } await settle(150); is('typewriter scrolling keeps the line at one height', Math.abs((await caret()) - y1) < 4);
      await key('Escape'); await settle(900); is('Esc leaves focus mode', await win.locator('.toolbar').isVisible());
      // spelling with the system's dictionary
      await item('The gates close').click(); await ed().click(); await type('They will recieve it. '); await settle(1800);
      const p = await ed().locator('p').last().evaluate((el) => { const r = document.createRange(); const i = el.firstChild.data.indexOf('recieve'); r.setStart(el.firstChild, i + 2); r.setEnd(el.firstChild, i + 3); const b = r.getBoundingClientRect(); return [b.x + 2, b.y + b.height / 2]; });
      await win.mouse.click(...p, { button: 'right' }); await settle(500); is('right-click offers a better spelling', await t.menu(), 'receive'); await id('context-menu').getByText('receive', { exact: true }).click(); await settle(200); is('a click corrects the word', await ed().innerText(), 'receive');
      await win.locator('.inspector').getByRole('button', { name: 'Lore', exact: true }).click(); is('type buttons change the type', await win.locator('.inspector button.on, .inspector .on').first().innerText(), 'Lore'); is('the types', (await win.locator('.inspector .segmented').first().innerText()).replace(/\s+/g, ' '), 'Scene Lore Map'); await win.locator('.inspector').getByRole('button', { name: 'Scene', exact: true }).click();
      // several entries in the list, and the number of words
      const titles = await list.locator('.ei-title').allInnerTexts(); const on = () => list.locator('.entry-item.on .ei-title').allInnerTexts(); await item(titles[1]).click(); await item(titles[5]).click({ modifiers: ['Shift'] }); is('Shift+click takes everything in between', await on(), titles.slice(1, 6)); await item('The First Crown').click(); await item('Mira finds the letter').click({ modifiers: ['Control'] }); await item('The gates close').click({ modifiers: ['Control'] }); is('Ctrl+click selects one more', (await on()).sort(), ['Mira finds the letter', 'The First Crown', 'The gates close']);
      await item('The gates close').click({ button: 'right' }); const several = await t.menu(); for (const x of ['3 entries selected', 'Copy', 'Hide 3 from timeline', 'Add to novel…', 'Type', 'New category…', 'Delete 3 entries']) is(`menu for several entries: ${x}`, several.toLowerCase(), x.toLowerCase()); await key('Escape');
      await item('Flight from Kessel').click(); await settle(300); is('the list and the page give the same number of words', (await item('Flight from Kessel').innerText()).match(/(\d+) w/)?.[1], (await id('pane-footer').innerText()).match(/(\d+) words/)?.[1]);
      // many tabs
      await id('layout-columns').click(); await id('pane-0').click({ position: { x: 5, y: 200 } }); for (const x of titles) await item(x).click(); await settle(200); is('many tabs go on in a second row', new Set(await id('pane-0').getByTestId('tab').evaluateAll((l) => l.map((x) => x.offsetTop))).size > 1);
      // new entry, from the title down
      await id('layout-grid').click(); await id('pane-3').getByText('+ New entry here').click(); await settle(300); await id('pane-3').getByTestId('doc-title').fill('Dawn'); await key('Enter'); await settle(150); await type('Grey light.'); await settle(300); is('Enter in the title moves to the text', await ed(3).innerText(), 'Grey light.');
      await id('layout-single').click(); await item('Mira finds the letter').click(); await settle(200); await id('pane-0').getByText('⇢ Timeline').click(); await settle(300); is('⇢ Timeline finds the card', await win.locator('.card.selected').innerText(), 'Mira finds the letter');
      await win.locator('.card.selected').dblclick(); await settle(300); is('double-click on a card opens it for writing', await id('doc-title').first().inputValue(), 'Mira finds the letter');
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "The details panel", "Tags", "Links" and "Entry cards". */
  async links() {
    const t = await open('links', 'The Ember Road', true);
    const { win, id, key, type, is, settle, picture } = t;
    try {
      const list = id('entry-list'); const ed = (n = 0) => id(`pane-${n}`).locator('.tab-body:visible [data-testid=editor]'); const link = (x) => ed().locator('a.entry-link', { hasText: x });
      await key('Control+2'); await list.getByText('Mira finds the letter').click(); await ed().click(); await key('Control+End'); await key('Enter');
      await t.phrase('It was the seal of ', 'The First Crown'); is('the exact title is suggested', await t.menu(), 'Link to “The First Crown”'); await picture('link-menu', { around: [id('context-menu'), ed().locator('p').last()], pad: 14 }); await id('cm-link-suggested').first().click(); await settle(200);
      await key('Control+End'); await t.phrase(', sworn at ', 'the pact'); await id('cm-link-entry').click(); await id('entry-picker-input').fill('ember'); await settle(150); is('Link to entry… finds entries by name', await id('entry-picker').innerText(), 'The Ember Pact'); await key('Enter'); await settle(200);
      await key('Control+End'); await t.phrase(', long before ', 'Kessel Harbour'); await win.locator('.cm-row', { hasText: 'New entry from selection' }).getByRole('button', { name: 'Lore' }).click(); await id('card-title').waitFor(); await id('card-editor').click(); await type('A fishing port on the grey coast.'); await settle(300); await key('Escape'); await settle(200); is('New entry from selection', await list.getByText('Kessel Harbour').count(), 1);
      await key('Control+End'); await type(' stood there.'); await win.mouse.move(5, 5); await link('Kessel Harbour').hover(); await settle(700); is('hovering shows the entry', await id('entry-card').innerText(), 'A fishing port'); await link('Kessel Harbour').click(); await settle(300); is('a click pins the card with its buttons', (await id('entry-card').innerText()).replace(/\n+/g, ' '), /Open beside.*Open.*Remove link/);
      await picture('entry-card', { around: [id('entry-card'), ed().locator('p').last()], pad: 14 }); await key('Escape'); await settle(200); is('Esc closes the card', await id('entry-card').count(), 0);
      await link('the pact').click({ button: 'right' }); is('right-click on a linked phrase', await t.menu(), 'Change link… | Remove link'); await key('Escape');
      await link('the pact').click({ modifiers: ['Control'] }); await settle(300); is('Ctrl+click opens the entry beside', await id('pane-1').getByTestId('doc-title').inputValue(), 'The Ember Pact'); is('Linked from', await id('backlinks').innerText(), 'Mira finds the letter'); is('the panel shows the opened entry', await id('entry-title').inputValue(), 'The Ember Pact'); await ed(0).locator('p').first().click(); await settle(200); is('a click in the own text brings the own entry back in the panel', await id('entry-title').inputValue(), 'Mira finds the letter'); await win.locator('.inspector').getByText('Flight from Kessel').first().click(); await settle(200); is('a click under Connections goes to that entry', await id('entry-title').inputValue(), 'Flight from Kessel'); await ed(0).click(); await key('ArrowRight'); await type('x'); await key('Backspace'); await settle(200); is('…and typing on brings the own entry back', await id('entry-title').inputValue(), 'Mira finds the letter'); await id('layout-single').click(); await list.getByText('Mira finds the letter').click(); await settle(200);
      // tags
      await id('tag-type-select').selectOption('location'); await id('tag-value').fill('kess'); await settle(150); is('typing a tag suggests entries', await id('tag-suggest').innerText(), 'Kessel Harbour'); await key('ArrowDown'); await key('Enter'); await settle(200); is('the tag points at the entry', await id('tag-chip-link').count(), 1);
      // image, drawn here
      const png = await win.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'); const s = g.createLinearGradient(0, 0, 0, 360); s.addColorStop(0, '#16233f'); s.addColorStop(0.6, '#b5654a'); s.addColorStop(0.61, '#1d2f45'); s.addColorStop(1, '#0c1420'); g.fillStyle = s; g.fillRect(0, 0, 640, 360); g.fillStyle = '#0b0f18'; g.fillRect(430, 90, 26, 130); g.fillStyle = '#ffd27a'; g.fillRect(432, 78, 22, 14); g.fillStyle = '#0b0f18'; g.beginPath(); g.moveTo(330, 220); g.lineTo(560, 220); g.lineTo(530, 200); g.lineTo(380, 196); g.fill(); return c.toDataURL('image/png').split(',')[1]; }); await fs.writeFile(path.join(t.base, 'harbour.png'), Buffer.from(png, 'base64'));
      await win.getByRole('button', { name: 'Choose image…' }).click(); await settle(400); is('the picture is copied into the project', (await fs.readdir(path.join(t.dir, 'assets'))).length, 1);
      await win.locator('.inspector').evaluate((x) => { x.scrollTop = 0; }); await picture('details', { around: [win.locator('.inspector')], pad: 0 });  
      await id('tag-chip-link').first().click(); await settle(300); is('a click on the tag goes to the entry', await id('entry-title').inputValue(), 'Kessel Harbour');
      await id('tag-type-select').selectOption('alias'); await id('tag-value').fill('the port'); await key('Enter'); await settle(200); await list.getByText('Mira finds the letter').click(); await ed().click(); await key('Control+End'); await t.phrase(' She loved ', 'the port'); is('an alias is suggested too', await t.menu(), 'Link to “Kessel Harbour”'); await key('Escape');
      await id('tag-type-select').selectOption('__new'); await type('mood'); await key('Enter'); await settle(200); await id('tag-value').fill('tense'); await win.getByRole('button', { name: 'Add', exact: true }).click(); await settle(200); is('a new kind of tag', (await id('tag-chip').allInnerTexts()).join(' ').replace(/\s+/g, ' '), 'mood tense');
      await id('project-menu').click(); await id('pm-tag-types').click(); await id('tag-types').waitFor(); await id('tag-type-location').getByTestId('tag-type-delete').click(); is('deleting a tag type asks first', (await win.locator('.confirm-row').innerText()).replace(/\n+/g, ' | '), 'Remove from list, keep tags | Cancel'); await win.locator('.confirm-row').getByText('Cancel').click(); await id('tag-types').getByText('Done').click();
      // renaming and deleting a linked entry
      await list.getByText('Kessel Harbour').click(); await settle(200); await id('entry-title').fill('Kessel Port'); await key('Tab'); await settle(200); await list.getByText('Mira finds the letter').click(); await settle(200); is('a tag follows the new name of its entry', (await id('tag-chip').allInnerTexts()).join(' '), 'Kessel Port'); is('the linked words stay as written', await link('Kessel Harbour').count(), 1);
      await list.getByText('Kessel Port').click(); await win.getByRole('button', { name: 'Delete entry' }).click(); await settle(300); await list.getByText('Mira finds the letter').click(); await settle(200); is('a link to a deleted entry is marked as broken', await ed().locator('a .broken', { hasText: 'Kessel Harbour' }).count(), 1);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "Calendars". */
  async calendars() {
    const t = await open('calendars', 'The Ember Road', true);
    const { app, win, id, key, card, is, settle, picture } = t;
    try {
      await id('view-calendar').selectOption({ label: 'Elven moon-count' }); await settle(300); is('another calendar changes the dates on the cards', await card('The Ember Pact').innerText(), 'First Leaf 1'); await key('Control+Shift+C'); await settle(300); is('Ctrl+Shift+C swaps back', await t.toast(), 'Reckoning of Aldmoor');
      await card('The Ember Pact').click(); await settle(200); await picture('when', { around: [id('date-editor')], pad: 0 }); await t.empty();
      // years and eras
      await id('view-calendar').selectOption({ label: 'Reckoning of Aldmoor' }); await settle(200); await card('Mira finds the letter').click(); await settle(200); is('the year of the era stands beside the year', [await id('date-year').inputValue(), await id('date-era-year').innerText()], ['3312', '= 312 AM']); is('the era is that of the date', await id('date-era').locator('option').first().innerText(), 'By date (Age of Men)'); const day = await card('Mira finds the letter').innerText(); await id('date-era').selectOption('Age of Embers'); await settle(200); is('another era leaves the date as it is', await card('Mira finds the letter').innerText(), day); await t.empty(); await key('Control+z'); await settle(200);
      await id('open-calendars').click(); await id('calendar-editor').waitFor(); await id('cal-section-eras').click(); await id('cf-year-one').selectOption({ label: 'the first year of Age of Men' }); await id('cf-era-in-dates').getByText('Era year').click(); await id('cf-era-end').nth(1).selectOption('never'); await id('cf-era-tint').check(); is('the words in Years & eras', /Year 1 is[^]*Eras on the timeline[^]*Eras in dates[^]*years without an era[^]*Ends[^]*of this era is year/.test(await win.locator('.cal-main').innerText())); await id('cal-done').click(); await settle(300); is('year 1 and the era in dates', await card('Mira finds the letter').innerText(), /Frost 312 \(312 AM\)/); is('the tint', await id('era-tint').locator('rect').count() > 0); await t.empty(); await key('Control+z'); await settle(300); is('undo takes it back', await card('Mira finds the letter').innerText(), day); await t.empty();
      await id('open-calendars').click(); await id('calendar-editor').waitFor(); await settle(300); is('sections', (await win.locator('.cal-sections > button').allInnerTexts()).join(' | '), 'Basics | Year | Leap rules | Weeks & cycles | Years & eras | Moons | Seasons & festivals | Time of day | Reforms | Matching');
      await id('cal-section-year').click(); await settle(200); await picture('calendar-editor', { around: [id('calendar-editor')], pad: 0 }); const below = async () => (await win.locator('.cal-main').boundingBox()).y >= (await win.locator('.cal-sections').boundingBox()).y + 20; const wide = await below(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1200, 860)); await settle(300); is('in a narrow window the parts of the calendar editor stand below each other', [wide, await below()], [false, true]); await t.height(960);
      await id('cal-new').click(); is('templates', await id('cf-new').innerText(), 'Step by step'); await id('tpl-wizard').click(); await id('wz-name').fill('Harbour calendar'); await id('wz-next').click(); await id('wz-months').fill('10'); await id('wz-days').fill('36'); await id('wz-days').press('Tab');
      let steps = 2; while (!(await id('wz-create').count())) { await id('wz-next').click(); await settle(60); steps++; } is('six steps', steps, 6); await id('wz-create').click(); await settle(200); is('a new calendar is not matched yet', await id('cal-list').innerText(), 'not matched');
      await id('cal-section-matching').click(); await id('cf-add-match-dates').click(); await settle(200); is('+ Match by a date', (await id('cal-list').innerText()).includes('not matched'), false); await id('cal-done').click(); await settle(300); is('it is in the toolbar', (await id('view-calendar').locator('option').allTextContents()).join(' '), 'Harbour calendar');
      await card('The Ember Pact').click(); is('When shows the date in the other calendars', await id('date-editor').innerText(), 'Harbour calendar');
      await t.empty(); await id('open-calendars').click(); await id('cal-item').filter({ hasText: 'Harbour calendar' }).click(); await id('cal-section-year').click(); const days = id('cf-items').locator('tbody tr').nth(1).locator('input.cf-num'); const number = await days.inputValue(); await days.fill('ten'); await days.press('Tab'); await settle(150); is('a field keeps “ten”, and says which number counts', [await days.inputValue(), await id('cf-kept').innerText()].join(' '), `ten “ten” is not a number. ${number} counts.`); await id('cal-done').click(); await settle(150); is('…and the window asks before it is gone', await id('kept-question').innerText(), 'can’t be saved'); await id('kept-back').click(); await days.fill('0'); await days.press('Enter'); await settle(150); is('faults are counted beside Done, which works', [await id('cal-faults').innerText(), await id('cal-done').isEnabled()], ['1 fault.', true]); await days.fill(number); await days.press('Enter'); await settle(150); await id('cal-make-main').click(); await settle(200); is('Make main', await id('cal-list').innerText(), /Harbour calendar\s+main/);
      await id('cal-section-basics').click(); await id('cf-name').fill('Kept calendar'); await id('project-menu').dispatchEvent('click'); await id('close-project').dispatchEvent('click'); await id('draft-question').waitFor(); is('closing the project asks about changes in the calendar window', await id('draft-question').innerText(), /Close without them\s+Save them and close\s+Back to the editor/); await id('draft-back').click(); await id('cf-name').fill('Harbour calendar'); await id('cf-name').press('Tab');
      await id('cal-item').filter({ hasText: 'Reckoning of Aldmoor' }).click(); await id('cal-delete').click(); await settle(150); is('deleting a calendar asks first', await win.locator('.confirm').innerText(), 'Delete Reckoning of Aldmoor?'); await id('cal-delete-confirm').click(); await settle(200); await id('cal-done').click(); await settle(400);
      is('dates in a deleted calendar that was matched are kept', (await card('The First Crown').innerText()).includes('undated'), false); await key('Escape'); await key('Control+z'); await settle(400); is('undo on the timeline brings the calendar back', (await id('view-calendar').locator('option').allTextContents()).join(' '), 'Reckoning of Aldmoor');
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "Saving, undo and .trash" and "Exporting". */
  async saving() {
    const t = await open('saving', 'The Ember Road', true);
    const { app, win, id, key, type, card, is, settle, picture } = t; const state = () => id('save-state').innerText();
    const timelineOrder = ['The First Song of All', 'The Coming of Man', 'The Decline of the Elves', 'The Ember Pact', 'The First Crown', 'A wedding', 'Mira finds the letter', 'Flight from Kessel', 'Meanwhile, the council', 'The gates close', 'A dream', 'A bell'];
    try {
      await id('settings-btn').click(); await picture('settings', { around: [id('settings-panel')], pad: 0 }); await id('autosave-off').click(); await id('settings-btn').click();
      await key('Control+2'); await id('entry-list').getByText('The gates close').click(); await settle(500); is('looking at an entry is no change', await state(), 'Saved'); await t.reopen(); is('…so closing does not ask', await t.main('asked'), []); is('the project opens as it was left', [await id('mode-write').getAttribute('class'), await id('doc-title').evaluateAll((l) => l.map((x) => x.value))], ['on', ['The gates close']]); await key('Control+1'); await settle(300);
      await card('The Creation of the World').click(); await id('entry-title').fill('The First Song'); await settle(800); is('autosave off leaves the change unsaved', await state(), 'Unsaved'); await id('project-menu').click(); await id('close-project').click(); await settle(300); is('closing asks', (await t.main('asked'))[0], 'Save / Don’t Save / Cancel'); await key('Control+s'); await settle(500); is('Ctrl+S saves', await state(), 'Saved');
      await id('entry-title').fill('The First Song of All'); await settle(300); await id('save-state').click(); await settle(500); is('a click on the badge saves', await state(), 'Saved');
      await id('entry-title').fill('Not wanted'); await settle(300); await app.evaluate(() => void (globalThis.answer = 1)); await id('project-menu').click(); await id('close-project').click(); await id('open-project').click(); await card('The First Song of All').waitFor(); await app.evaluate(() => void (globalThis.answer = 2)); is('“Don’t Save” drops only what was typed after the last save', [await card('Not wanted').count(), await state()], [0, 'Saved']);
      const seen = () => id('project-menu').evaluate((x) => { const r = x.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; }); const high = () => win.locator('.toolbar').evaluate((x) => x.getBoundingClientRect().height);
      const size = async (w) => { await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 864), w); await settle(400); return [await seen(), await high()]; };
      const [wide, normal, small] = [await size(2200), await size(1440), await size(1000)]; is('the Project menu can be seen in a wide, a normal and a small window', [wide[0], normal[0], small[0]], [true, true, true]); is('the buttons fit on one row only in the wide window', wide[1] < normal[1]); await t.height(960);
      await id('settings-btn').click(); await id('autosave-0').click(); await id('settings-btn').click(); is('renaming keeps the old file in .trash', !!(await t.file('.trash', 'creation')));
      // hidden entries are exported too
      await id('add-entry').click(); await settle(300); await type('A wedding'); await id('date-era').selectOption('Age of Men'); await id('date-year').fill('3151'); await id('date-year').press('Enter'); await settle(300); await id('add-entry').click(); await settle(300); await type('A dream'); await settle(200); await id('add-entry').click(); await settle(300); await type('A bell'); await settle(200); await key('Tab'); await t.empty(); await key('f'); await settle(300);
      await card('The Ember Pact').click(); await key('h'); await id('project-menu').click(); await id('pm-export').click(); is('the kinds of file', await id('export-window').locator('b').allInnerTexts(), ['Word document', 'Web page', 'Markdown', 'Plain text']); await id('export-all').check(); await id('export-as-md').check(); await id('export-ok').click(); await settle(500); is('export', await t.toast(), 'Exported to'); const md = await fs.readFile(path.join(t.base, 'export.md'), 'utf8'); is('every entry is in the export, hidden ones too, in timeline order', (md.match(/^# .+$/gm) ?? []).map((x) => x.slice(2)), timelineOrder);
      await key('Control+2'); await id('group-by').selectOption({ label: 'Timeline order' }); await settle(200); is('the entry list has the same order', await id('entry-list').locator('.entry-item .ei-title').allInnerTexts(), timelineOrder); await id('group-by').selectOption({ label: 'Category' }); await key('Control+1'); await settle(200);
      // emptied text
      await key('Control+2'); await id('entry-list').getByText('Mira finds the letter').click(); const ed = win.locator('.tab-body:visible [data-testid=editor]').first(); await ed.click(); await key('Control+a'); await key('Delete'); await settle(1200); is('emptied text leaves a copy in .trash', (await t.file('.trash', 'mira'))?.text ?? '', 'warm'); await key('Control+z'); await settle(1500); is('undo in the text', (await t.file('entries', 'mira')).text, 'warm');
      // a deletion in the writing view is undone on the timeline
      await win.getByRole('button', { name: 'Delete entry' }).click(); await settle(1200); await key('Control+1'); await settle(300); await key('Control+z'); await settle(400); is('a deletion is undone on the timeline', await card('Mira finds the letter').count(), 1);
      // bringing a file back by hand
      await card('The Decline of the Elves').click(); await key('Delete'); await settle(1200); const f = await t.file('.trash', 'decline'); await id('project-menu').click(); await id('close-project').click(); await settle(500); await fs.rename(path.join(t.dir, '.trash', f.name), path.join(t.dir, 'entries', f.name)); await win.locator('.recent-item').first().click(); await win.waitForSelector('.card'); await settle(500); is('a file moved back from .trash is an entry again', await card('The Decline of the Elves').count(), 1); await card('The Decline of the Elves').click(); await settle(200); is('…without its connections', await win.locator('.inspector').innerText(), 'None yet. Drag from the dot');
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "Two versions of one entry". */
  async versions() {
    const t = await open('versions', 'The Ember Road', true);
    const { win, id, key, type, card, is, settle, picture } = t; const ask = id('conflict-window'); const title = 'Mira finds the letter';
    const buttons = async () => (await ask.locator('.modal-actions button').allInnerTexts()).join(' | ');
    const choose = async (which) => { await id(`conflict-keep-${which}`).click(); await id('project-menu').waitFor(); await settle(1200); };
    const parts = ['She found it behind the ledger, folded twice, with a seal she did not know.', 'Nobody had opened it.', 'The paper was dry, and it smelled of smoke.', 'Outside, the market was closing.', 'She counted the bells and waited.', 'Then she broke the seal.'];
    const mine = parts.join('\n\n'), theirs = parts.join('\n\n').replace('folded twice', 'folded once').replace('Then she broke the seal.', 'Then she put the letter in her sleeve and ran.\n\nThe seal could wait.');
    try {
      const real = async () => t.file('entries', 'mira-finds-the-letter--'); const body = (f) => f?.text.split('\n---\n')[1].trim();
      const version = (f, day, text) => f.text.slice(0, f.text.indexOf('\n---\n') + 5).replace(/updated: .*/, `updated: 2026-12-${day}T10:30:00.000`) + text + '\n';
      const start = async () => { await id('project-menu').click(); await id('close-project').click(); await id('new-project').waitFor(); await settle(300); const f = await real(); const put = (name, text) => fs.writeFile(path.join(t.dir, 'entries', name), text);
        await put(f.name, version(f, 26, mine)); await put(f.name.replace('.md', ' (Anna’s conflicted copy 2026-12-24).md'), version(f, 24, theirs)); await win.locator('.recent-item').first().click(); await ask.waitFor(); await settle(300); };
      const names = async () => (await fs.readdir(path.join(t.dir, 'entries'))).filter((x) => x.startsWith('mira')).length;
      await start(); is('two versions: the window comes up when the project opens', await ask.innerText(), `There are 2 versions of “${title}”`); is('its buttons', await buttons(), 'Cancel | Keep version 1 | Keep version 2 | Keep both');
      is('what differs is marked', (await win.locator('.conflict-mark').allInnerTexts()).join(' / '), 'twice / once / broke');
      // an id begins with the time at which the entry was made
      await win.evaluate(() => { const w = document.createTreeWalker(document.querySelector('[data-testid=conflict-window]'), NodeFilter.SHOW_TEXT); while (w.nextNode()) w.currentNode.nodeValue = w.currentNode.nodeValue.replace(/--e[a-z0-9]{16}/g, '--e1ab2c3d4e5f6g7h8'); });
      await picture('versions', { around: [ask], pad: 0 });
      await id('conflict-cancel').click(); await settle(600); is('Cancel leaves the project closed, and the files', [await id('new-project').isVisible(), await names()], [true, 2]);
      await win.locator('.recent-item').first().click(); await ask.waitFor(); await choose(1); is('Keep version 1', [await names(), body(await real()) === mine, !!(await t.file('.trash', 'conflicted copy'))], [1, true, true]);
      await start(); await choose(2); is('Keep version 2', [await names(), body(await real()) === theirs], [1, true]);
      await start(); await choose('all'); is('Keep both makes an entry with “(copy)” behind its title', [await card(`${title} (copy)`).count(), body(await real()) === mine, body(await t.file('entries', 'mira-finds-the-letter-copy')) === theirs], [1, true, true]);
      // while the project is open
      const f = await real(); await fs.writeFile(path.join(t.dir, 'entries', f.name), version(f, 26, theirs)); await settle(900); is('a file that changes while the project is open is no question yet', await ask.count(), 0);
      await key('Control+2'); await id('entry-list').getByText(title, { exact: true }).click(); await win.locator('.tab-body:visible [data-testid=editor]').first().click(); await key('Control+End'); await type(' At last.'); await ask.waitFor();
      is('it is one when you change the entry too, without Cancel', await buttons(), 'Keep version 1 | Keep version 2 | Keep both'); is('both texts are in .trash already', [body(await t.file('.trash', '(in the file)')) === theirs, body(await t.file('.trash', '(in the app)'))?.endsWith('At last.')], [true, true]);
      await choose(1); is('and the version that was kept is saved', body(await real()), 'At last.');
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "Version history". */
  async history() {
    const t = await open('history', 'The Ember Road', true);
    const { win, id, key, type, card, is, settle, picture } = t; const title = 'Mira finds the letter'; const shown = id('history-shown'); const text = async () => (await t.file('entries', 'mira-finds-the-letter--'))?.text ?? '';
    const ed = () => win.locator('.tab-body:visible [data-testid=editor]').first(); const line = (x) => id('history-difference').filter({ hasText: x });
    const show = async () => { await id('project-menu').click(); await id('pm-history').click(); await id('history-window').waitFor(); await settle(400); };
    // A check on a version has to know that the words before it were saved: a time is not enough, and words that are rewritten before the autosave were never there for the history.
    const saved = async (words) => { for (let i = 0; i < 100 && !(await text()).includes(words); i++) await settle(100); is(`saved: …${words.slice(-20)}`, await text(), words); };
    // a version is written after its save, and the window reads the list once
    const written = async (why) => { const dir = path.join(t.dir, '.history', 'versions'); const has = async () => (await Promise.all((await fs.readdir(dir).catch(() => [])).map((x) => fs.readFile(path.join(dir, x), 'utf8')))).some((x) => x.includes(`"why":"${why}"`)); for (let i = 0; i < 100 && !(await has()); i++) await settle(100); };
    const rewrite = async (...parts) => { await key('Control+2'); await id('entry-list').getByText(title).click(); await ed().click(); await key('Control+a'); for (const [i, x] of parts.entries()) { if (i) await key('Enter'); await type(x); } await saved(parts.at(-1)); };
    const parts = ['She found it behind the ledger, folded twice, with a seal she did not know.', 'Nobody had opened it. The paper was dry, and it smelled of smoke, as everything did in that house since the winter of the long fire.', 'Outside, the market was closing. She counted the bells and waited until the last cart had gone over the bridge, and only then did she break the seal. It held one line in a hand that she had last seen on her mother’s grave, and under it the name of a ship.'];
    try {
      await show(); is('no version at first', await id('history-list').innerText(), 'There is no version yet'); await key('Escape'); is('and no folder', (await fs.readdir(t.dir)).includes('.history'), false);
      await rewrite(...parts); await written('start'); await show(); is('the first change keeps the project as it was opened', await id('history-list').innerText(), 'When the project was opened');
      await id('history-keep').click(); await type('First draft'); await key('Enter'); await settle(500); is('a version with a name', await id('history-version').first().innerText(), 'First draft'); is('…and a message', await t.toast(), 'kept as “First draft”'); await id('history-close').click();
      await ed().click(); await key('Control+End'); await type(' The Grey Heron.'); await saved('The Grey Heron.');
      await rewrite(parts[0].replace('folded twice', 'folded once'), 'She put it in her sleeve and ran.'); await key('Control+1'); await settle(200); await card('The Decline of the Elves').click(); await key('Delete'); await written('before');
      await show(); is('a large deletion keeps the version before it', await id('history-list').innerText(), 'Before a larger deletion'); await id('history-version').filter({ hasText: 'First draft' }).click(); await settle(400); is('what is different now', (await shown.innerText()).replace(/\s+/g, ' '), /The Decline of the Elves deleted since.*Mira finds the letter changed since.*Connections and places on the timeline changed since/);
      await line(title).getByTestId('history-show').click(); await settle(200); is('both texts beside each other', (await shown.innerText()).replace(/\s+/g, ' '), /folded twice.*folded once/); await line('The Decline of the Elves').getByTestId('history-tick').check(); await t.height(700);
      // the clock of this computer does not belong in the picture
      await win.evaluate(() => { const w = document.createTreeWalker(document.querySelector('[data-testid=history-window]'), NodeFilter.SHOW_TEXT); while (w.nextNode()) w.currentNode.nodeValue = w.currentNode.nodeValue.replace(/\d\d:\d\d/g, '10:30'); });
      await picture('history', { around: [id('history-window')], pad: 0 }); await t.height(960);
      is('the button counts', await id('history-restore').innerText(), 'Restore what is ticked (1)'); await id('history-restore').click(); await settle(900); is('a deleted entry comes back with its connections', await card('The Decline of the Elves').count(), 1); await card('The Decline of the Elves').click(); await settle(200); is('…', /None yet/.test(await win.locator('.inspector').innerText()), false); is('and everything else stays', await text(), 'folded once');
      await show(); is('the project from before is a version', await id('history-version').first().innerText(), 'Before an earlier version was put back'); await key('Escape'); await t.empty(); await key('Control+z'); await settle(400); is('Ctrl+Z on the timeline takes it back', await card('The Decline of the Elves').count(), 0);
      await key('Control+2'); await id('entry-list').getByText(title).click({ button: 'right' }); await id('cm-versions').click(); await settle(300); is('the versions of one entry', await id('history-window').innerText(), `Earlier versions of “${title}”`); await id('history-version').first().click(); await id('history-restore').click(); await settle(900); is('that entry is back', await text(), 'folded twice');
      await show(); await id('history-version').filter({ hasText: 'First draft' }).click(); await settle(400); await id('history-all').click(); is('the whole project asks first', await id('history-window').innerText(), 'The project as it is now is kept as a version first.'); await id('history-all-ok').click(); await settle(900); await key('Control+1'); is('…and goes back', await card('The Decline of the Elves').count(), 1);
      await t.reopen(async () => { await fs.rm(path.join(t.dir, '.history'), { recursive: true }); }); is('without the folder .history the project is as it was', await text(), 'folded twice'); await show(); is('and the versions are gone', await id('history-list').innerText(), 'There is no version yet'); await key('Escape');
      const types = (await fs.readdir(t.dir)).includes('.history'); is('looking does not make the folder', types, false);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "Connections, calendars and novels from another computer", and the two pieces on saving in "When something seems wrong". */
  async otherfiles() {
    const t = await open('otherfiles', 'The Ember Road', true);
    const { app, win, id, key, type, is, settle } = t;
    /** saving waits (`mode` "wait") or fails ("fail"), until "go" */
    const drive = (mode) => app.evaluate((_e, m) => {
      const files = process.mainModule.require('node:fs').promises; const g = globalThis; g.write ??= files.writeFile; g.held ??= [];
      files.writeFile = m === 'go' ? g.write : m === 'fail' ? async () => { throw new Error('The drive is full'); } : (...a) => new Promise((ok, no) => g.held.push(() => g.write(...a).then(ok, no)));
      if (m === 'go') g.held.splice(0).forEach((f) => f());
    }, mode);
    try {
      const file = path.join(t.dir, 'timeline.json'); const theirs = (await fs.readFile(file, 'utf8')).replace('"links": [', '"links": [ ');
      const other = JSON.stringify({ ...JSON.parse(theirs), links: [] }, null, 2);
      await key('Control+2'); await id('entry-list').getByText('Mira finds the letter').click(); const ed = win.locator('.tab-body:visible [data-testid=editor]').first();
      await fs.writeFile(file, other); await key('Control+1'); await win.locator('.card').first().click(); await key('Delete'); await settle(1300);
      is('a file that another program changed: the message', await t.toast(), 'Changed outside Polychronicon while this project was open'); is('the other version is in .trash', (await t.file('.trash', 'timeline (in the file)'))?.text === other);
      await settle(6500); is('the message stays', await t.toast(), 'Changed outside'); await id('toasts').getByText('OK', { exact: true }).click(); await settle(150); is('until OK', await id('toasts').innerText(), /^\s*$/);
      await t.reopen(() => fs.writeFile(path.join(t.dir, 'timeline - Copy.json'), other)); is('a second timeline.json: the message', await t.toast(), 'There is a second timeline.json');
      await t.reopen(); is('it comes back', await t.toast(), 'There is a second timeline.json'); await t.reopen(() => fs.rename(path.join(t.dir, 'timeline - Copy.json'), path.join(t.base, 'moved.json'))); is('not after the file was moved', await t.toast(), /^$/);
      const badge = win.locator('.save-badge'); await key('Control+2'); await id('entry-list').getByText('Mira finds the letter').click(); await ed.click(); await key('Control+End');
      await drive('fail'); await type(' One.'); await settle(1500); is('a save that fails: the badge', await badge.innerText(), 'Save failed'); is('its reason', await badge.getAttribute('title'), 'The drive is full');
      await drive('go'); await badge.click(); await settle(700); is('a click tries again', await badge.innerText(), 'Saved');
      await ed.click(); await key('Control+End'); await drive('wait'); await type(' Two.'); await app.evaluate(({ BrowserWindow }) => { globalThis.asked = []; globalThis.answer = 2; BrowserWindow.getAllWindows()[0].close(); }); await settle(7000); is('nothing is asked before 8 seconds', await t.main('asked'), []);
      await settle(2000); is('then it asks', await t.main('asked'), ['Keep Waiting / Close Without Saving / Cancel']); is('Cancel leaves it open', await id('project-menu').isVisible()); await drive('go'); await settle(700); is('and it is saved', [await badge.innerText(), (await t.file('entries', 'mira-finds')).text.trim().endsWith('One. Two.')], ['Saved', true]);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "The novel view": making a novel, scenes, chapters, the order, several novels. */
  async novel() {
    const t = await open('novel', 'The Ember Road', true);
    const { win, id, key, type, card, is, settle, picture } = t; const { page, row, rows, spot, goTo, dropBelow, dropUnder, current, create, tick, add } = novelTools(t);
    try {
      await create('The Thorned Crown'); is('a new novel is empty and says how to start', (await win.locator('.pane-empty').innerText()).replace(/\n+/g, ' '), 'There is no scene in this novel yet. New scene Add scenes');
      await id('novel-first-scene').click(); await settle(200); await type('Snow fell all night. No one spoke of the letter. In the morning the bridge was gone.'); await settle(400); is('New scene', await rows(), ['New scene']); is('its title is in the details panel', await id('entry-title').inputValue(), 'New scene'); await id('entry-title').fill('The bridge'); await settle(300); is('and can be changed there', await rows(), ['The bridge']);
      await id('novel-add-scenes').click(); await settle(200); await tick('Mira finds the letter', 'Flight from Kessel', 'The gates close'); await add(); is('Add scenes puts scenes after the current one', await rows(), ['The bridge', 'Mira finds the letter', 'Flight from Kessel', 'The gates close']); is('the cursor goes to the last scene that was added', await current(), 'The gates close');
      await dropBelow('The bridge', 'Flight from Kessel'); is('dragging a scene changes the order', await rows(), ['Mira finds the letter', 'Flight from Kessel', 'The bridge', 'The gates close']);
      await goTo('Flight from Kessel'); await type('They left before the bells. The road was white, and nobody had walked on it yet.'); await goTo('The gates close'); await type('The guards did not look up. Behind them, the chains began to move.'); await settle(300);
      // chapters
      await row('Mira finds the letter').click({ button: 'right' }); await id('cm-start-chapter').click(); await settle(200); await type('The letter'); await row('The bridge').click({ button: 'right' }); await id('cm-start-chapter').click(); await settle(200); await type('Winter'); await settle(400);
      is('Start chapter here', await rows(), ['# The letter', 'Mira finds the letter', 'Flight from Kessel', '# Winter', 'The bridge', 'The gates close']);
      await row('Mira finds the letter').click(); await win.mouse.click(...(await spot('She read'))); await settle(200); await t.height(860); await win.locator('.novel-pane .pane-scroll').evaluate((x) => { x.scrollTop = 0; });
      await id('scene-border').nth(1).hover(); await settle(350); // its title is in the picture
      await picture('novel', { keepMouse: true, marks: [[id('novel-menu'), 1, 'right'], [id('novel-new-chapter'), 2, 'right'], [id('novel-add-scenes'), 3, 'right'], [row('Winter'), 4, 'right'], [page.locator('h2').first(), 5, 'right'], [id('scene-border').nth(1), 6, 'right'], [id('novel-footer'), 7, 'above'], [id('entry-title'), 8, 'inside']] }); await t.height(960);
      await page.locator('h2').first().click(); await key('End'); await type(' in the ledger'); await settle(400); is('the title of a chapter can be changed on the page', (await rows())[0], '# The letter in the ledger');
      await id('novel-new-chapter').click(); await settle(200); await type('After'); await settle(400); is('+ Chapter adds a chapter at the end', (await rows()).at(-1), '# After');
      await dropBelow('Winter', 'After'); is('a chapter moves with its scenes', await rows(), ['# The letter in the ledger', 'Mira finds the letter', 'Flight from Kessel', '# After', '# Winter', 'The bridge', 'The gates close']);
      await row('After').click({ button: 'right' }); is('menu of a chapter', await t.menu(), 'New scene | Add scenes here | Remove chapter'); await id('cm-remove-chapter').click(); await row('Winter').click({ button: 'right' }); await id('cm-remove-chapter').click(); await settle(300); is('Remove chapter keeps the scenes', await rows(), ['# The letter in the ledger', 'Mira finds the letter', 'Flight from Kessel', 'The bridge', 'The gates close']);
      await dropUnder('Mira finds the letter'); is('dropped below the last scene, a scene becomes the last', (await rows()).at(-1), 'Mira finds the letter');
      const heading = page.locator('h2').first(); await heading.click(); await settle(600); await heading.click({ button: 'right' }); is('menu on the title of a chapter in the text', await t.menu(), 'New scene | Ctrl+Shift+Enter | Add scenes here | Remove chapter'); await id('cm-add-scenes').click(); await settle(200); is('Add scenes here: at the end of that chapter', await id('add-place').locator('option:checked').innerText(), 'The end of “The letter in the ledger”'); await id('add-cancel').click();
      // take out, delete
      await row('Flight from Kessel').click({ button: 'right' }); await id('cm-take-out').click(); await settle(300); is('Take out of novel', (await rows()).includes('Flight from Kessel'), false); is('…says that the entry stays', await t.toast(), 'The entry stays in the project');
      // another novel with the same scene
      await id('novel-menu').click(); is('menu of the novel', await t.menu(), '✓ The Thorned Crown | New novel… | Rename… | Export… | Delete'); await id('novel-export').click(); await settle(200); is('the novel is chosen', await id('export-novel').isChecked()); await picture('export', { around: [id('export-window')], pad: 0 }); await id('export-cancel').click(); await settle(200); await id('novel-menu').click(); await id('novel-create').click(); await settle(200); await type('Short version'); await key('Enter'); await settle(400); await id('novel-first-add').click(); await settle(200); await tick('Mira finds the letter'); await add(); await win.mouse.click(...(await spot('ledger nobody'))); await type('blue '); await settle(400);
      await id('novel-menu').click(); await id('context-menu').getByText('The Thorned Crown').click(); await settle(400); await win.mouse.click(...(await spot('nobody had walked') ?? await spot('gone.'))); await settle(150); const here = await t.cursor(); await id('novel-menu').click(); await id('context-menu').getByText('Short version').click(); await settle(400); await page.focus(); await settle(150); const other = await t.cursor(); await id('novel-menu').click(); await id('context-menu').getByText('The Thorned Crown').click(); await settle(400); await page.focus(); await settle(150); is('each novel opens at the line where it was left', [here.length > 3, await t.cursor(), other], [true, here, 'ledger nobody ha']); const before = [await rows(), await page.innerText()]; await page.focus(); await key('Control+z'); await settle(300); is('after opening another novel, undo on the page has nothing left', [await rows(), await page.innerText()], before); is('a scene in two novels has the same text in both', await page.innerText(), 'a blue ledger'); await key('Control+2'); await id('entry-list').getByText('Mira finds the letter').click(); await settle(200); is('…and in Write', await id('pane-0').innerText(), 'a blue ledger');
      await win.getByRole('button', { name: 'Delete entry' }).click(); await settle(200); await key('Control+3'); await settle(400); is('a deleted entry leaves the novel', (await rows()).includes('Mira finds the letter'), false);
      await key('Control+1'); await settle(300); await key('f'); await settle(300); is('a new scene is a loose card without a date', [(await card('The bridge').innerText()).includes('undated'), (await card('The bridge').click(), (await win.locator('.inspector').innerText()).includes('None yet. Drag from the dot'))], [true, true]); is('the order in the novel does not change the timeline', await win.locator('g.edge').count(), 9);
      await key('Control+3'); await settle(300); await id('novel-menu').click(); await id('novel-rename').click(); await settle(200); await type('The Crown'); await key('Enter'); await settle(300); is('Rename…', await id('novel-menu').innerText(), 'The Crown'); await id('novel-menu').click(); await id('novel-rename').click(); await settle(200); await type('The Thorned Crown'); await key('Enter'); await settle(300);
      await id('novel-menu').click(); await id('novel-delete').click(); await settle(1300); is('a deleted novel goes to .trash', !!(await t.file('.trash', 'thorned-crown'))); is('its scenes stay', !!(await t.file('entries', 'the-bridge'))); await key('Control+1'); await settle(200); await key('Control+z'); await settle(300); await key('Control+3'); await settle(400); await id('novel-menu').click(); is('Ctrl+Z on the timeline brings the novel back', await t.menu(), 'The Thorned Crown'); await key('Escape');
      is('the project has a folder for novels', (await fs.readdir(t.dir)).includes('novels'));
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "The novel view": writing across scenes, splitting, undo, borders, focus mode, links, and the window for a date. */
  async scenes() {
    const t = await open('scenes', 'The Ember Road', true);
    const { win, id, key, type, card, is, settle, picture } = t; const { page, row, rows, spot, goTo, current, create, tick, add } = novelTools(t);
    try {
      await create('The Thorned Crown'); await id('novel-first-add').click(); await settle(200); await tick('Mira finds the letter', 'Flight from Kessel', 'The gates close'); await add(); const three = ['Mira finds the letter', 'Flight from Kessel', 'The gates close'];
      await goTo('Flight from Kessel'); await type('They left before the bells. The road was white.'); await settle(300);
      const text = async (n) => (await page.locator('section').nth(n).locator('p').allInnerTexts()).join(' ');
      // across a border
      await goTo('Flight from Kessel'); const [one, two] = [await text(0), await text(1)]; await key('Backspace'); await settle(200); is('Backspace at the start of a scene does not join it to the one before', [await rows(), await text(0), await text(1)], [three, one, two]);
      await win.mouse.click(...(await spot('pressed so hard'))); await win.keyboard.down('Shift'); await win.mouse.click(...(await spot('The road was'))); await win.keyboard.up('Shift'); await settle(150); await key('Delete'); await settle(300); is('deleting across a border leaves both scenes with the rest of their text', [await rows(), (await text(0)).trim().endsWith('thorned crown,'), await text(1)], [three, true, 'The road was white.']); await key('Control+z'); await settle(300); is('one undo brings the text back in both', [await text(0), await text(1)], [one, two]);
      await win.mouse.click(...(await spot('pressed so hard'))); await win.keyboard.down('Shift'); await win.mouse.click(...(await spot('The road was'))); await win.keyboard.up('Shift'); await settle(150); await type('Z'); await settle(300); is('typing over it keeps both scenes too', [await rows(), await text(1)], [three, 'The road was white.']); await key('Control+z'); await settle(300);
      // borders
      const shown = (n) => id('scene-border').nth(n).locator('span').evaluate((x) => getComputedStyle(x).opacity); await win.mouse.move(700, 4); await settle(250); is('a border is a line', await shown(1), '0'); for (let i = 0; i < 2 && (await shown(1)) !== '1'; i++) { await win.mouse.move(700, 4); await id('scene-border').nth(1).hover(); await settle(350); } is('pointing at the line shows the title', await shown(1), '1'); // twice at most: a real mouse over the window can take the pointer away
      await id('settings-btn').click(); await id('border-title').click(); await id('settings-btn').click(); await win.mouse.click(...(await spot('They left'))); await win.mouse.move(700, 4); await settle(350); is('Scene borders: Title shows it always', await shown(1), '1'); await picture('scene-borders', { around: [page.locator('section').nth(0).locator('p').last(), page.locator('section').nth(1).locator('p').first()], pad: 14 }); await id('settings-btn').click(); await id('border-line').click(); await id('settings-btn').click();
      // a new scene from the keys
      await win.mouse.click(...(await spot('They left'))); await key('Control+Shift+Enter'); await settle(300); is('Ctrl+Shift+Enter starts a scene after the current one', (await rows())[2], 'New scene'); await key('Control+z'); await settle(300); is('undo takes the new scene back', await rows(), three);
      await win.mouse.click(...(await spot('They left'))); await id('novel-new-scene').click(); await settle(300); is('+ Scene does the same', (await rows())[2], 'New scene'); await page.focus(); await key('Control+z'); await settle(300); is('and undo takes it back', await rows(), three);
      // split, with a click and a right-click at the same place
      const at = await spot('She read it twice'); await win.mouse.click(...at); await settle(600); await win.mouse.click(...at, { button: 'right' }); await settle(200); is('menu in the text of a novel', await t.menu(), 'New scene | Ctrl+Shift+Enter | Split scene here | Start chapter here | Take out of novel'); await id('cm-split-scene').click(); await settle(400);
      is('Split scene here', [await rows(), (await text(1)).slice(0, 17)], [['Mira finds the letter', 'Mira finds the letter (2)', 'Flight from Kessel', 'The gates close'], 'She read it twice']); is('the second half has the same date', await id('date-label').innerText(), '4 Frost 3312');
      await key('Control+1'); await settle(300); await inList(t, 'Mira finds the letter (2)'); is('on the timeline it comes right after the first half', (await win.locator('.inspector').innerText()).replace(/\n+/g, ' '), /← Mira finds the letter \+ note.*→ Flight from Kessel/); await key('Control+z'); await settle(300); await key('Control+3'); await settle(400); is('after leaving the view, undo on the timeline takes the split back', await rows(), three);
      // the window for a date
      const again = await spot('She read it twice'); await win.mouse.click(...again); await settle(600); await win.mouse.click(...again, { button: 'right' }); await id('cm-split-scene').click(); await settle(400); await page.focus(); await key('Control+z'); await settle(300); is('undo of a split on the page', await rows(), three); await id('date-day').fill('9'); await id('date-day').press('Enter'); await settle(300); await page.focus(); await key('Control+Shift+z'); await id('date-window').waitFor(); is('a split done again whose date no longer fits asks for a date', (await id('date-window').innerText()).replace(/\n+/g, ' '), /no longer fits.*No date Use this date/); await id('date-window').getByTestId('date-day').fill('10'); await id('date-window-ok').click(); await settle(300); is('Use this date', [await id('date-window').count(), await id('date-label').innerText().then((x) => x.startsWith('10 Frost 3312'))], [0, true]);
      // focus mode
      await win.mouse.click(...(await spot('She read it twice'))); await key('Control+Shift+f'); await settle(900); is('focus mode in a novel hides the list and the toolbar', [await win.locator('.toolbar').isVisible(), await id('novel-panel').count()], [false, 0]); await key('Escape'); await settle(900); is('Esc leaves it', await id('novel-panel').count(), 1);
      // links
      await goTo('Flight from Kessel'); await key('End'); await t.phrase(' It was over when ', 'the gates close'); await id('cm-link-suggested').first().click(); await settle(200); await page.locator('a.entry-link').first().click(); await settle(300); is('the card of a scene in this novel can only be read', await id('card-locked').innerText(), 'the text of its scenes is changed on the page'); await key('Escape');
      await win.mouse.click(...(await spot('She read it twice'))); await settle(150); await page.locator('a.entry-link').first().click({ modifiers: ['Control'] }); await settle(400); is('Ctrl+click opens the entry in Write', [await id('mode-write').getAttribute('class'), await id('doc-title').evaluateAll((l) => l.map((x) => x.value))], ['on', ['The gates close']]); await key('Control+3'); await settle(400); await page.focus(); await settle(150); is('Ctrl+3 comes back to the link', [await current(), await t.cursor()], ['Flight from Kessel', 'the gates close']);
      is('beside a novel, the details panel has no Add and no Delete', [await win.getByRole('button', { name: '+ Next' }).count(), await win.getByRole('button', { name: 'Delete entry' }).count()], [0, 0]);
      // an emptied scene
      await win.mouse.click(...(await spot('She read it twice'))); await key('Control+a'); await key('Delete'); await settle(300); is('scenes without text stay in the novel', (await rows()).length, 4); await key('Control+z'); await settle(300); is('and undo brings the text back', await text(0), 'The letter was folded');
      // the place after closing, and a scene whose file is missing
      await win.mouse.click(...(await spot('The road was'))); await settle(150); const place = await t.cursor(); await t.reopen(); await page.focus(); await settle(150); is('a novel opens at the line where it was left, also after closing', [place.length > 3, await t.cursor()], [true, place]);
      const all = await rows(); await key('Control+1'); await settle(300); const joined = await win.locator('g.edge').count(); await key('Control+3'); await settle(300);
      let file; await t.reopen(async () => { file = (await t.file('entries', 'flight')).name; await fs.rename(path.join(t.dir, 'entries', file), path.join(t.base, file)); });
      is('a scene without its file has a grey row', (await rows())[all.indexOf('Flight from Kessel')], 'file missing'); await id('novel-missing-row').click({ button: 'right' }); is('its menu', await t.menu(), 'Take out of novel'); await key('Escape');
      // a file that can't be read
      const spoiled = path.join(t.dir, 'entries', file), whole = await fs.readFile(path.join(t.base, file), 'utf8'), cut = whole.slice(0, 40); await t.reopen(() => fs.writeFile(spoiled, cut)); is('a file that is cut off: the message', await t.toast(), /The project opened without an entry: the file .*flight.* can’t be read\. It is cut off/); is('the triangle keeps it', await id('mistakes-count').innerText(), '1'); await id('mistakes-btn').click(); is('…with the file and the reason', await id('mistakes-open').innerText(), /entries\/flight.*It is cut off/s); is('its place in the novel waits', (await rows())[all.indexOf('Flight from Kessel')], 'file missing'); is('the file is as it was', await fs.readFile(spoiled, 'utf8'), cut); await t.reopen(() => fs.rm(spoiled));
      await t.reopen(() => fs.rename(path.join(t.base, file), path.join(t.dir, 'entries', file))); is('with the file back, the scene is in its place', await rows(), all); await key('Control+1'); await settle(300); is('…and has its connections', await win.locator('g.edge').count(), joined);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "Adding scenes to a novel". */
  async adding() {
    const t = await open('adding', 'The Ember Road', true);
    const { win, id, key, type, card, is, settle, picture } = t; const { page, row, rows, current, tick, add } = novelTools(t); const result = () => id('add-result').locator('li').allInnerTexts(); const route = (x) => id('path').filter({ hasText: x });
    try {
      // everything that follows, with a question
      await inList(t, 'The First Crown'); await card('The First Crown').click({ button: 'right' }); await id('cm-add-following').click(); await id('add-scenes').waitFor(); await settle(300); is('Add everything that follows… ticks the entry and all after it', await id('add-row').locator('input:checked').count(), 5); is('the paths of a branch are shown', (await id('path-question').innerText()).replace(/\n+/g, ' '), 'After “Mira finds the letter”, the timeline branches. Drag the paths into the order in which they are told, or move them with the arrow keys. 1 Flight from Kessel'); is('it can be added without an answer', await id('add-ok').isEnabled()); is('a new novel has no choice of place', await id('add-place').count(), 0);
      const [first, second] = [['The First Crown', 'Mira finds the letter', 'Flight from Kessel', 'Meanwhile, the council', 'The gates close'], ['The First Crown', 'Mira finds the letter', 'Meanwhile, the council', 'Flight from Kessel', 'The gates close']];
      is('the order before anything is moved', await result(), first); await route('Meanwhile').getByTestId('path-pick').dragTo(route('Flight'), { targetPosition: { x: 60, y: 4 } }); await settle(200); is('a dragged path is told first', await result(), second);
      await id('add-novel-name').fill('The Thorned Crown'); await picture('add-scenes', { around: [id('add-scenes')], pad: 0 });
      await route('Meanwhile').getByTestId('path-pick').click(); await key('ArrowDown'); await settle(150); is('↓ moves the path that was clicked', await result(), first); await key('ArrowUp'); await settle(150); is('↑ moves it back', await result(), second);
      await route('Meanwhile').getByTestId('path-leave-out').click(); await route('Flight').getByTestId('path-leave-out').click(); await settle(150); is('Leave out skips a path, up to where the paths meet', await result(), ['The First Crown', 'Mira finds the letter', 'The gates close']); await route('Flight').getByTestId('path-leave-out').click(); await settle(150); is('Put back', await result(), ['The First Crown', 'Mira finds the letter', 'Flight from Kessel', 'The gates close']); await add(); is('a message says what was added', await t.toast(), '4 scenes added to “The Thorned Crown”'); await key('Control+3'); await settle(400); is('the new novel has them', await rows(), ['The First Crown', 'Mira finds the letter', 'Flight from Kessel', 'The gates close']);
      // from the novel view, with a place
      await row('Mira finds the letter').click(); await id('novel-new-chapter').click(); await settle(200); await type('The end'); await settle(300); await row('Mira finds the letter').click(); await id('novel-add-scenes').click(); await settle(200); is('Place', await id('add-place').locator('option').allInnerTexts(), ['After “Mira finds the letter”', 'The end of the novel', 'The end of “The end”']); is('scenes in the novel already are grey', await id('add-row').filter({ hasText: 'Flight from Kessel' }).locator('input').isDisabled()); await tick('Meanwhile, the council'); await add(); is('the scene is after the current one', (await rows()).slice(1, 3), ['Mira finds the letter', 'Meanwhile, the council']); is('the cursor is in the scene that was added', await current(), 'Meanwhile, the council');
      await page.focus(); await key('Control+z'); await settle(300); is('undo takes it out again', (await rows()).includes('Meanwhile, the council'), false);
      // a whole group, and everything in between
      await id('novel-add-scenes').click(); await settle(200); const boxes = id('add-row').locator('input:not(:disabled)'); const ticked = () => id('add-row').locator('input:checked:not(:disabled)').count(); const era = id('add-scenes').locator('.add-group-head', { hasText: 'Age of Embers' }).locator('input'); await era.click(); await settle(100); const inEra = await ticked(); await era.click(); await settle(100); is('the box beside a group ticks the group, and unticks it', [inEra, await ticked()], [4, 0]); await boxes.nth(0).click(); await boxes.nth(2).click({ modifiers: ['Shift'] }); await settle(100); is('Shift+click ticks everything in between', await ticked(), 3); await id('add-cancel').click();
      // one and several, from the timeline and from Write
      await key('Control+1'); await settle(200); await inList(t, 'The Ember Pact'); await card('The Ember Pact').click({ button: 'right' }); await id('cm-add-to-novel').click(); await settle(200); await add(); await key('Control+3'); await settle(300); is('Add to novel… from a card adds at the end', (await rows()).at(-1), 'The Ember Pact');
      await key('Control+1'); await settle(200); await id('toggle-entry-list').click(); await id('timeline-entry-list').locator('.tl-row', { hasText: 'The Decline of the Elves' }).first().click({ button: 'right' }); const list = await t.menu(); is('the list on the timeline has both items too', ['Add to novel…', 'Add everything that follows…'].map((x) => list.includes(x)), [true, true]); await id('cm-add-to-novel').click(); await settle(200); await add(); await id('tl-list-close').click(); await key('Control+3'); await settle(300); is('and adds the entry', (await rows()).at(-1), 'The Decline of the Elves');
      await key('Control+2'); const item = (x) => id('entry-list').locator('.entry-item', { hasText: x }).first(); await item('The Coming of Man').click(); await item('The Creation of the World').click({ modifiers: ['Control'] }); await item('The Creation of the World').click({ button: 'right' }); await id('cm-add-to-novel').click(); await settle(200); is('several entries from Write, in timeline order', await result(), ['The Creation of the World', 'The Coming of Man']); await add(); await key('Control+3'); await settle(300); is('they are in the novel', (await rows()).slice(-2), ['The Creation of the World', 'The Coming of Man']);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** What the guide names in passing: on the timeline, in the panel and in the settings. */
  async details() {
    const t = await open('details', 'The Ember Road', true);
    const { win, id, key, type, card, is, settle } = t; const box = (x) => card(x).boundingBox(); const edges = () => win.locator('g.edge').count(); const panel = () => win.locator('.inspector').innerText();
    try {
      // cards and connections
      await t.empty(); const project = await panel(); for (const x of ['CALENDARS', 'TAG TYPES', 'HOW IT WORKS']) is(`the panel of the project has ${x}`, project.toUpperCase(), x);
      let a = await box('The Decline of the Elves'); await t.drag([a.x + 50, a.y + 20], [a.x + 50, a.y + 150]); await win.mouse.up(); await settle(300); const moved = (await box('The Decline of the Elves')).y; is('with Auto-arrange off, a card stays where it was put', moved > a.y + 60); await win.getByRole('button', { name: 'Re-arrange' }).click(); await settle(400); is('Re-arrange tidies up', (await box('The Decline of the Elves')).y < moved - 60);
      // the line between cards above each other, seen while the second card is held there
      await card('The Decline of the Elves').click(); await key('n'); await settle(300); await type('Under it'); await key('Enter'); await settle(300); await t.empty(); await key('f'); await settle(300); const [up, low] = [await box('The Decline of the Elves'), await box('Under it')]; await t.drag([low.x + low.width / 2, low.y + 8], [up.x + low.width / 2 + 10, up.y + up.height * 2 + 8]);
      is('a line between cards above each other goes from bottom to top', await win.evaluate(([from, to]) => { const at = (title) => [...document.querySelectorAll('.card')].find((c) => c.querySelector('.card-title').textContent === title).style; const [a, b] = [at(from), at(to)]; return [...document.querySelectorAll('g.edge .edge-line')].some((l) => { const n = l.getAttribute('d').match(/-?[\d.]+/g).map(Number); return Math.abs(n[1] - parseFloat(a.top) - parseFloat(a.height)) < 0.01 && Math.abs(n[7] - parseFloat(b.top)) < 0.01; }); }, ['The Decline of the Elves', 'Under it']));
      await key('Escape'); await win.mouse.up(); await settle(300); await key('Control+z'); await key('Control+z'); await settle(300); is('…and the card is taken back', await card('Under it').count(), 0);
      await key('f'); await settle(300); await win.locator('.link-dot.empty').first().click(); await settle(200); const n = await edges(); await win.locator('.timeline').getByRole('button', { name: 'Remove connection' }).click(); await settle(200); is('Remove connection, in the window at the dot', await edges(), n - 1); await key('Control+z'); await settle(300);
      await card('The Coming of Man').click(); await key('Delete'); await settle(300); await card('The Decline of the Elves').click(); await key('Delete'); await settle(300); await card('The Creation of the World').click(); await settle(200); is('the cards before and after a deleted one are joined', await panel(), '→ The Ember Pact'); await key('Control+z'); await key('Control+z'); await settle(300); is('undo brings both back', await win.locator('.card').count(), 9); await key('Control+Shift+z'); await settle(300); is('redo does it again', await win.locator('.card').count(), 8); await key('Control+z'); await settle(300);
      await key('Escape'); await key('Control+a'); is('Ctrl+A selects all cards', await win.locator('.card.selected').count(), 9); await key('Escape'); is('Esc selects nothing', await win.locator('.card.selected').count(), 0); await key('Control+Shift+f'); await settle(400); is('focus mode does not start from the timeline', await win.locator('.toolbar').isVisible());
      await card('The Coming of Man').click(); await key('Control+x'); await settle(300); is('cut', await card('The Coming of Man').count(), 0); await key('Control+v'); await settle(300); is('paste', await card('The Coming of Man').count(), 1); await key('Control+z'); await key('Control+z'); await settle(300);
      await card('The Creation of the World').click(); await key('Enter'); await settle(400); is('Enter opens the selected card for writing', await id('doc-title').first().inputValue(), 'The Creation of the World');
      // the view for writing
      for (const [button, what] of [['List', 'entry-list'], ['Details', 'entry-title']]) { await win.getByRole('button', { name: button, exact: true }).click(); await settle(150); const off = await id(what).count(); await win.getByRole('button', { name: button, exact: true }).click(); await settle(150); is(`${button} hides its panel and shows it again`, [off, await id(what).count()], [0, 1]); }
      await id('layout-columns').click(); await settle(150); const w = async () => (await id('pane-0').boundingBox()).width; const w0 = await w(); const g = await t.middle(win.locator('.gutter-x')); await t.drag(g, [g[0] + 120, g[1]]); await win.mouse.up(); await settle(150); is('the line between panes can be dragged', (await w()) > w0 + 80); await id('pane-0').getByTestId('tab').first().click({ button: 'right' }); is('a tab has a menu', (await t.menu()).length > 10); await key('Escape'); await id('layout-single').click();
      const ed = id('pane-0').locator('.tab-body:visible [data-testid=editor]'); await ed.click(); await key('Control+End'); await key('Enter'); await type('songs'); await key('Control+Shift+ArrowLeft'); await settle(150); await id('format-bar').getByText('🔗').click(); await win.getByPlaceholder('https://…').fill('https://example.com/songs'); await key('Enter'); await settle(200); await ed.locator('a[href*="example.com"]').click({ modifiers: ['Control'] }); await settle(300); is('Ctrl+click opens a web page', (await t.main('opened')).at(-1), 'https://example.com/songs');
      await id('highlight-btn').click(); is('⌀ removes the highlight', await win.locator('.fmt-pop').getByText('⌀').getAttribute('title'), /remove highlight/i); await key('Escape');
      // groups in the list
      const era = id('group-Age of Embers'); await era.locator('.group-head').click(); await settle(100); const folded = await era.locator('.entry-item').count(); await era.locator('.group-head').click(); await settle(100); is('a click on the name of a group folds it', [folded, await era.locator('.entry-item').count()], [0, 4]); await id('group-by').selectOption({ label: 'Tag: character' }); await settle(150); is('the list by a tag', await id('entry-list').innerText(), /mira/i); await id('group-by').selectOption({ label: 'Category' });
      // tags
      await id('entry-list').getByText('The gates close').click(); await id('tag-type-select').selectOption('location'); await id('tag-value').fill('The old mill'); await key('Enter'); await settle(200); await id('layout-columns').click(); await id('pane-1').getByText('+ New entry here').click(); await settle(200); await id('pane-1').getByTestId('doc-title').fill('The old mill'); await settle(200); await id('layout-single').click(); await id('entry-list').getByText('The gates close').click(); await settle(200); const loose = await id('tag-chip-link').count(); await id('project-menu').click(); await win.getByText('Point tags at matching entries').click(); await settle(300); is('Point tags at matching entries', [loose, await id('tag-chip-link').count()], [0, 1]);
      await id('project-menu').click(); await id('pm-tag-types').click(); const kind = id('tag-types').locator('[data-testid^="tag-type-"]').filter({ hasText: 'location' }).first(); const parts = await kind.locator('button, select').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label') ?? x.title ?? x.textContent)); is('tag types can be renamed, coloured, sorted and deleted', parts.join(' | '), /(rename|location).*up.*down.*(colour).*delete|(rename|location).*colour.*(up).*(down).*delete/i); await id('tag-types').getByText('Done').click();
      // dates
      await id('entry-list').getByText('The First Crown').click(); await settle(200); const time = win.getByText('+ time of day'); await time.click(); await id('date-hour').fill('9'); await key('Enter'); await settle(200); is('+ time of day adds an hour', await id('date-label').innerText(), /9/);
      await id('date-add-calendar').click(); await settle(200); await id('date-day-1').fill('9'); await key('Enter'); await settle(200); is('two dates that do not agree are reported', await id('date-editor').innerText(), /date is \d+ days? (later|earlier) than the/);
      await id('entry-list').getByText('The Coming of Man').click(); await settle(200); is('≈ stands before a date that is less exact', await id('concordance').innerText(), '≈'); await id('date-calendar').selectOption({ label: 'Elven moon-count' }); await settle(200); is('the date can be written in the other calendar', await id('concordance').innerText(), 'Reckoning of Aldmoor');
      await id('project-menu').click(); await win.getByText('Calendars…').click(); await id('calendar-editor').getByText('How they relate').click(); await settle(200); is('How they relate compares the calendars', await id('calendar-editor').innerText(), 'Elven moon-count'); await id('calendar-editor').getByRole('button', { name: /Close|Done/ }).first().click(); await settle(200);
      // settings
      await key('Control+1'); await settle(200); await id('settings-btn').click(); is('Autosave has 5, 10, 15 and 30 minutes', (await id('settings-panel').innerText()).replace(/\s+/g, ' '), 'Every change 5 min 10 min 15 min 30 min Off'); await id('set-drag-select').click(); await id('settings-btn').click(); await key('f'); await settle(300); const tl = await id('timeline').boundingBox(); await t.drag([tl.x + 10, tl.y + 50], [tl.x + 1000, tl.y + 860]); await win.mouse.up(); await settle(200); is('Dragging empty space can draw a box', (await win.locator('.card.selected').count()) > 1); await key('Escape');
      const x0 = (await box('The Coming of Man')).x; await win.keyboard.down('Shift'); await t.drag([tl.x + 700, tl.y + 80], [tl.x + 500, tl.y + 80]); await win.mouse.up(); await win.keyboard.up('Shift'); await settle(200); is('…and Shift then moves the view', (await box('The Coming of Man')).x < x0 - 100);
      await id('settings-btn').click(); await id('settings-panel').getByText('Focus mode fills the screen').click(); await id('settings-btn').click(); await key('Control+2'); await ed.click(); const size = () => win.evaluate(() => innerWidth); const s0 = await size(); await key('Control+Shift+f'); await settle(500); is('focus mode can stay in the window', [await size(), await win.locator('.toolbar').isVisible()], [s0, false]); await key('Escape');
    } catch (e) { await t.stopped(e); }
    return t.close();
  },

  /** "Projects made with Chronicle": a project and settings as version 0.8 left them. */
  async older() {
    const t = await open('older', 'Old World', true, async (base, dir) => {
      await fs.mkdir(path.join(base, 'chronicle'));
      await fs.writeFile(path.join(base, 'chronicle', 'recent.json'), JSON.stringify([{ path: path.join(base, 'Old Tales'), name: 'Old Tales' }]));
      await fs.writeFile(path.join(base, 'chronicle', 'settings.json'), JSON.stringify({ sceneBorder: 'title' }));
      await fs.mkdir(path.join(base, 'Old Tales')); await fs.writeFile(path.join(base, 'Old Tales', 'project.json'), '{}');
    });
    const { win, id, key, type, card, is, settle } = t; const { create, rows } = novelTools(t);
    const files = async () => { const out = {}; for (const f of (await fs.readdir(t.dir, { recursive: true, withFileTypes: true })).filter((x) => x.isFile() && !/\.trash|\.history/.test(x.parentPath))) out[f.name] = await fs.readFile(path.join(f.parentPath, f.name), 'utf8'); return out; };
    const named = (all, x) => Object.values(all).filter((f) => f.includes(`"format": "${x}-`)).length;
    try {
      await create('The Thorned Crown'); await id('novel-first-scene').click(); await type('Snow fell.'); await settle(900);
      const history = () => fs.readdir(path.join(t.dir, '.history'), { recursive: true }); let before, versions;
      await t.reopen(async () => {
        is('the list under Recent came along', await win.locator('.welcome').innerText(), 'Old Tales');
        for (const [name, text] of Object.entries(await files())) {
          const sub = name.endsWith('.md') ? 'entries' : ['project.json', 'timeline.json'].includes(name) ? '' : 'novels';
          await fs.writeFile(path.join(t.dir, sub, name), name.includes('ember-pact') ? text.replace('type: lore', 'type: bible') : text.replaceAll('"polychronicon-', '"chronicle-'));
        }
        versions = await history(); before = await files(); is('the project has the old name in three files, and an entry of the type Bible', [named(before, 'chronicle'), Object.values(before).filter((x) => x.includes('type: bible')).length], [3, 1]);
      });
      is('an old project opens', await rows(), ['New scene']); await key('Control+2'); await id('entry-list').getByText('The Ember Pact').click(); await settle(200); is('an entry of the type Bible is Lore', await win.locator('.inspector .segmented .on').first().innerText(), 'Lore');
      await key('Control+1'); await card('The Coming of Man').click(); await key('Control+s'); await settle(1200); is('looking around changes no file', [await files(), await history()], [before, versions]);
      await id('settings-btn').click(); is('the settings came along', await id('border-title').getAttribute('class'), 'on'); await id('settings-btn').click();
      await id('entry-title').fill('The Coming of People'); await settle(1500); const after = await files(); is('the first change gives the files the new name', [named(after, 'chronicle'), named(after, 'polychronicon')], [0, 3]);
    } catch (e) { await t.stopped(e); }
    return t.close();
  },
};

// ---- running -------------------------------------------------------------------------------------------------------

const [flag, only] = process.argv.slice(2);
if (flag === '--part') {
  process.exit((await parts[only]()) ? 1 : 0);
} else {
  await fs.mkdir(images, { recursive: true });
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(parts);
  const unknown = names.filter((n) => !parts[n]);
  if (unknown.length) { console.error(`Unknown part: ${unknown.join(', ')}. Parts: ${Object.keys(parts).join(', ')}`); process.exit(2); }
  const failed = [];
  const queue = [...names];
  const worker = async () => {
    for (let n; (n = queue.shift()); ) {
      const child = spawn(process.execPath, [self, '--part', n], { cwd: repo });
      let out = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { out += d; });
      if (await new Promise((r) => child.on('close', r))) failed.push(n);
      console.log(`${n}\n${out.trimEnd()}`);
    }
  };
  await Promise.all([worker(), worker()]);
  console.log(failed.length ? `\nFAILED: ${failed.join(', ')}` : '\nEvery step in the guide works.');
  process.exit(failed.length ? 1 : 0);
}
