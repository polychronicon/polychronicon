// End-to-end check: another program, a sync for example, changes the other files of a project (project.json, timeline.json and the
// novels), and what happens at closing when something can't be saved. The files of entries are in e2e-closing.
// Names of parts take only those: node scripts/e2e-sync.mjs copies second. Each has an app and a folder of its own.
import { _electron as electron } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { base } from './testFolder.mjs';

const wanted = process.argv.slice(2);
const step = (s) => console.log('•', s, process.env.E2E_TIMES ? `[${Math.round(performance.now() / 100) / 10} s]` : '');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
/** The apps that run now: after a failure none may stay behind, out of sight. One that has ended goes out of the list, because Windows gives its number to another program. */
const pids = new Set();
process.on('exit', () => {
  for (const pid of pids)
    try {
      process.kill(pid);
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
async function launch(dir) {
  const app = await electron.launch({ args: ['.', '--no-sandbox'], env: { ...process.env, POLYCHRONICON_TEST_DIR: dir, POLYCHRONICON_USER_DATA: `${dir}-ud` } });
  const pid = await app.evaluate(() => process.pid);
  pids.add(pid);
  app.on('close', () => pids.delete(pid));
  const win = await app.firstWindow();
  win.setDefaultTimeout(10_000);
  win.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
  // the boxes of the system. Each takes the next answer; without one it stays open until the app takes it away, or `answer` comes later.
  await app.evaluate(({ dialog }) => {
    Object.assign(globalThis, { __boxes: [], __answers: [], __open: null });
    dialog.showMessageBox = (...args) =>
      new Promise((resolve) => {
        const { signal, ...box } = args.find((a) => a?.buttons);
        globalThis.__boxes.push(box);
        const end = (response) => ((globalThis.__open = null), resolve({ response, checkboxChecked: false }));
        if (globalThis.__answers.length) return end(box.buttons.indexOf(globalThis.__answers.shift()));
        globalThis.__open = (name) => end(box.buttons.indexOf(name));
        signal?.addEventListener('abort', () => end(box.cancelId ?? 0));
      });
  });
  return { app, win };
}
const closed = (app) => app.waitForEvent('close').then(() => true);
const within = (promise, ms) => {
  let timer;
  return Promise.race([promise, new Promise((r) => (timer = setTimeout(r, ms, false)))]).finally(() => clearTimeout(timer)); // a timer that goes on would keep this script running
};

// one project for all parts: the sample, with a novel
const model = path.join(base, 'model');
{
  const { app, win } = await launch(model);
  await win.getByTestId('new-sample').click();
  await win.locator('.card').first().waitFor();
  await until('the sample is saved', () => fs.access(path.join(model, 'entries')).then(async () => (await win.getByTestId('save-state').innerText()) === 'Saved'));
  await app.close();
  const names = await fs.readdir(path.join(model, 'entries'));
  const id = (slug) => names.find((x) => x.startsWith(slug)).match(/--(.+)\.md$/)[1];
  await fs.mkdir(path.join(model, 'novels'));
  for (const [n, name] of [['n1', 'The letter'], ['n2', 'Another book']])
    await fs.writeFile(
      path.join(model, 'novels', `${name.toLowerCase().replace(' ', '-')}--${n}.json`),
      JSON.stringify({ format: 'polychronicon-novel', version: 1, id: n, name, contents: [{ scene: id('the-first-crown') }, { scene: id('mira-finds') }] }, null, 2) + '\n',
    );
}

const filesIn = async (dir) =>
  Object.fromEntries(
    await Promise.all(
      (await fs.readdir(dir, { recursive: true, withFileTypes: true }))
        .filter((x) => x.isFile() && !x.name.endsWith('.tmp'))
        .map(async (x) => [path.relative(dir, path.join(x.parentPath, x.name)).replaceAll('\\', '/'), await fs.readFile(path.join(x.parentPath, x.name), 'utf8')]),
    ),
  );

/** A copy of that project, and what a test needs of it. `change`: something is done to the folder before it opens. */
async function open(name, change) {
  const dir = path.join(base, name);
  await fs.cp(model, dir, { recursive: true });
  await change?.(dir);
  const file = (rel) => path.join(dir, rel);
  const read = (rel) => fs.readFile(file(rel), 'utf8');
  const seen = new Set();
  const t = {
    dir,
    file,
    read,
    /** another program changes a file */
    outside: async (rel, fn) => {
      const x = JSON.parse(await read(rel));
      fn(x);
      await fs.writeFile(file(rel), JSON.stringify(x, null, 2) + '\n');
      return read(rel);
    },
    /** what came into .trash since the last time, apart from entries, without the time in the name */
    trashed: async () => {
      const names = (await fs.readdir(file('.trash')).catch(() => [])).filter((x) => x.endsWith('.json') && !seen.has(x)).sort();
      names.forEach((x) => seen.add(x));
      return Promise.all(names.map(async (x) => [x.replace(/^[\dTZ-]+--/, ''), await read(`.trash/${x}`)]));
    },
    /** everything in the folder, by name */
    all: () => filesIn(dir),
    /** another project, for the same app: from now on "New" and "Open project" take this folder */
    turnTo: (dir) => t.app.evaluate((_e, dir) => void (process.env.POLYCHRONICON_TEST_DIR = dir), dir),
    /** is this text in one of the files? */
    has: async (text) => Object.entries(await t.all()).some(([k, x]) => !/^\.history/.test(k) && x.includes(text)),
    /** open the project in an app of its own, or in the one that is there */
    start: async (again = false) => {
      if (!again) Object.assign(t, await launch(dir));
      await t.win.getByTestId('open-project').click();
      await t.win.getByTestId('save-state').waitFor();
    },
    at: (id) => t.win.getByTestId(id),
    /** the messages that stay until OK */
    said: () => t.win.locator('.toast.stay span').allInnerTexts(),
    ok: async () => {
      while (await t.at('toast-ok').count()) await t.at('toast-ok').first().click();
    },
    badge: () => t.at('save-state').innerText(),
    saved: () => until('it is saved', async () => (await t.badge()) === 'Saved' || `the badge says ${await t.badge()}: ${await t.at('save-state').getAttribute('title')}`),
    failed: async (why) => {
      await until('the save fails', async () => (await t.badge()) === 'Save failed' || (await t.badge()));
      assert.match(await t.at('save-state').getAttribute('title'), why);
    },
    autosave: async (which) => {
      await t.at('settings-btn').click();
      await t.at(`autosave-${which}`).click();
      await t.at('settings-btn').click();
    },
    /** a change that goes into timeline.json: a new entry, connected with the first card */
    connect: async () => {
      const cards = await t.win.locator('.card').count();
      await t.win.locator('.card').first().click();
      await t.win.keyboard.press('n');
      await until('there is a new card', async () => (await t.win.locator('.card').count()) > cards);
    },
    /** go to Write and put the cursor at the end of an entry */
    write: async (title) => {
      await t.win.keyboard.press('Control+2');
      await t.at('entry-list').getByText(title, { exact: true }).click();
      await t.editor().click();
      await t.win.keyboard.press('Control+End');
    },
    editor: () => t.win.locator('[data-testid="editor"]:visible .ProseMirror, [data-testid="editor"].ProseMirror:visible').first(),
    boxes: () => t.app.evaluate(() => globalThis.__boxes),
    /** answers for the boxes that come */
    answers: (...names) => t.app.evaluate((_e, names) => void globalThis.__answers.push(...names), names),
    /** the box that is open now gets this answer */
    answer: (name) => t.app.evaluate((_e, name) => globalThis.__open(name), name),
    boxOpen: () => t.app.evaluate(() => !!globalThis.__open),
    closeWindow: () => t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()),
    closeProject: async () => {
      await t.at('project-menu').click();
      await t.at('close-project').click();
    },
    /** open or close the list beside the timeline, which only changes what project.json says about the window */
    look: () => t.at('toggle-entry-list').click(),
    end: async () => {
      const done = closed(t.app);
      await t.closeWindow();
      assert.ok(await within(done, 20_000), `the app does not close: ${JSON.stringify(await t.boxes().catch(String))}`);
    },
  };
  await t.start();
  return t;
}

const parts = {};
const PROJECT = 'project.json';
const TIMELINE = 'timeline.json';
const note = (text) => (x) => (x.links[0].note = text);

// ---------------------------------------------------------------- a copy before one of these files is written over

parts.copies = async () => {
  const t = await open('copies');
  const { win } = t;

  // nobody touched the files: no copy and no message, whatever is saved
  await t.connect();
  await t.look();
  await t.saved();
  await wait(800);
  assert.deepEqual([await t.trashed(), await t.said()], [[], []]);

  // every kind of file in one save
  const theirs = [
    await t.outside(PROJECT, (x) => x.tagTypes.push('from-the-other-computer')),
    await t.outside(TIMELINE, note('from the other computer')),
  ];
  await t.connect();
  await t.look();
  await until('the messages', async () => /project\.json[^]*timeline\.json|timeline\.json[^]*project\.json/.test((await t.said()).join()));
  await t.saved();
  const copies = await t.trashed();
  assert.deepEqual(copies.map(([name]) => name).sort(), ['project (in the file).json', 'timeline (in the file).json']);
  for (const text of theirs) assert.ok(copies.some(([, x]) => x === text), 'the copy is the file as it was');
  assert.ok(!(await t.read(TIMELINE)).includes('from the other computer') && !(await t.read(PROJECT)).includes('from-the-other-computer'), 'the app keeps its own version');
  const messages = (await t.said()).join(' ');
  assert.match(messages, /Changed outside Polychronicon while this project was open: .*project\.json/);
  assert.match(messages, /the connections and places on the timeline \(timeline\.json\)/);
  assert.match(messages, /The other one is in the project’s \.trash folder\.|The other ones are in the project’s \.trash folder\./);
  // it stays, goes away with OK, and does not come back at the next save
  await wait(4000);
  assert.equal((await t.said()).join(' '), messages);
  await t.ok();
  await t.connect();
  await t.look();
  await t.saved();
  await wait(800);
  assert.deepEqual([await t.trashed(), await t.said()], [[], []], 'once for each change from outside');
  step('project.json and timeline.json, changed by another program: a copy goes to .trash before the app writes over them. One message, which stays until OK, and not at each autosave');

  // what only says how the window looks
  await t.outside(PROJECT, (x) => Object.assign(x.view, { pxPerDay: x.view.pxPerDay * 2, workspace: { ...x.view.workspace, mode: 'novel', layout: 'grid', sidebar: false, focused: 3, novel: 'n1' } }));
  await t.look();
  await until('project.json is written', async () => JSON.parse(await t.read(PROJECT)).view.workspace.layout === 'single');
  await t.saved();
  assert.deepEqual([await t.trashed(), await t.said()], [[], []], 'other tabs');
  // the same, written by another program
  for (const rel of [TIMELINE, PROJECT]) await fs.writeFile(t.file(rel), JSON.stringify(JSON.parse(await t.read(rel))).replace(/$/, '\r\n'));
  await t.connect();
  await t.look();
  await t.saved();
  await until('timeline.json is written', async () => (await t.read(TIMELINE)).includes('\n  "links"'));
  assert.deepEqual([await t.trashed(), await t.said()], [[], []], 'the same in another form');
  // a file that is empty, or gone
  await fs.writeFile(t.file(TIMELINE), '');
  await t.connect();
  await until('timeline.json is whole', async () => (await t.read(TIMELINE)).endsWith('}\n'));
  await fs.rm(t.file(TIMELINE));
  await t.connect();
  await until('timeline.json is back', async () => (await t.read(TIMELINE)).endsWith('}\n'));
  await t.saved();
  assert.deepEqual([await t.trashed(), await t.said()], [[], []], 'an empty file, or none');
  // cut off: there is something in it, and nobody can say what is missing
  const part = (await t.read(TIMELINE)).slice(0, 300);
  await fs.writeFile(t.file(TIMELINE), part);
  await t.connect();
  await until('the message', async () => (await t.said()).length === 1);
  assert.deepEqual(await t.trashed(), [['timeline (in the file).json', part]]);
  await t.ok();
  await t.saved();
  step('no copy and no message for other tabs or another zoom, the same in another form, an empty file or none. A file that is cut off is copied');

  // autosave off: undo, and Ctrl+S
  await t.autosave('off');
  const undone = await t.outside(TIMELINE, note('while autosave is off'));
  await win.keyboard.press('Control+z');
  await wait(900);
  assert.equal(await t.read(TIMELINE), undone);
  await win.keyboard.press('Control+s');
  await t.saved();
  assert.deepEqual(await t.trashed(), [['timeline (in the file).json', undone]]);
  step('the same after undo, and with Ctrl+S when autosave is off');

  // closing the app: nobody would see the message of the app, so the system shows it, and the app closes after OK
  const last = await t.outside(TIMELINE, note('just before closing'));
  await win.keyboard.press('Control+y');
  await t.answers('Save');
  const done = closed(t.app);
  await t.closeWindow();
  await until('the box about the file', () => t.boxOpen());
  const [, box] = await t.boxes();
  assert.equal(box.message, 'The project is saved.');
  assert.match(box.detail, /^Changed outside .*timeline\.json.*\.trash folder\.$/);
  assert.deepEqual(await t.trashed(), [['timeline (in the file).json', last]]);
  assert.ok(!(await t.read(TIMELINE)).includes('just before closing'));
  await t.answer('OK');
  assert.ok(await within(done, 8000), 'it closes');
  step('closing the app with such a file: the copy is made, and the system shows the message before the app goes away');
};

parts.novels = async () => {
  const t = await open('novels');
  const { win } = t;
  const LETTER = 'novels/the-letter--n1.json';
  const novelMenu = async (row) => {
    await t.at('novel-menu').click();
    await t.at(row).click();
  };
  const book = 'novels/another-book--n2.json';
  const longer = await t.outside(LETTER, (x) => x.contents.push({ chapter: 'c9', title: 'From the other computer' }));
  await win.keyboard.press('Control+3');
  await t.at('novel-page').waitFor();
  await novelMenu('novel-choose-1'); // by name: Another book, The letter
  await novelMenu('novel-rename');
  await t.at('prompt-input').fill('The long letter');
  await t.at('prompt-ok').click();
  await until('the message', async () => /the novel “The long letter”\. The app kept its own version/.test((await t.said()).join()));
  await t.saved();
  assert.deepEqual(await t.trashed(), [['the-letter--n1 (in the file).json', longer]]);
  assert.deepEqual((await fs.readdir(t.file('novels'))).sort(), ['another-book--n2.json', 'the-long-letter--n1.json']);
  await t.ok();
  const gone = await t.outside(book, (x) => x.contents.pop());
  await novelMenu('novel-choose-0');
  await novelMenu('novel-delete');
  await until('the message', async () => /^The novel “Another book” was changed outside Polychronicon before you deleted it/.test((await t.said()).join()));
  await t.saved();
  assert.deepEqual(await t.trashed(), [['another-book--n2 (in the file).json', gone]]);
  await t.end();
  step('a novel that got another name here, or was deleted here, while its file was changed by another program: the other version is in .trash');

};

parts.refused = async () => {
  const t = await open('refused');
  const { win } = t;
  // the copy can't be made: the file is left alone, the save fails, and it works again later
  await fs.writeFile(t.file('.trash'), 'a file in the way');
  const kept = await t.outside(TIMELINE, note('no copy possible'));
  await t.connect();
  await t.failed(/\.trash/);
  await win.keyboard.press('Control+s');
  await wait(500);
  await t.failed(/\.trash/);
  assert.equal(await t.read(TIMELINE), kept, 'not written over without a copy');
  assert.deepEqual(await t.said(), []);
  await fs.rm(t.file('.trash'));
  await win.keyboard.press('Control+s');
  await t.saved();
  assert.deepEqual(await t.trashed(), [['timeline (in the file).json', kept]]);
  await t.ok();
  // the copy is made, and then the file can't be written: no second copy at each try
  const locked = await t.outside(TIMELINE, note('locked'));
  await fs.chmod(t.file(TIMELINE), 0o444);
  await t.connect();
  await t.failed(/timeline\.json/);
  for (let i = 0; i < 2; i++) {
    await win.keyboard.press('Control+s');
    await wait(400);
  }
  await t.failed(/timeline\.json/);
  await fs.chmod(t.file(TIMELINE), 0o666);
  await win.keyboard.press('Control+s');
  await t.saved();
  assert.deepEqual(await t.trashed(), [['timeline (in the file).json', locked]]);
  assert.equal((await t.said()).length, 1);
  await t.end();
  step('when the copy can not be made, the file is left alone and the badge says why. When the file can not be written after it, there is one copy and one message, not one for each try');
};

// a project of before the app got its new name stays as it is until the first change, and that change writes every file
parts.oldname = async () => {
  const t = await open('oldname', async (dir) => {
    for (const rel of [PROJECT, TIMELINE, 'novels/the-letter--n1.json', 'novels/another-book--n2.json']) {
      const text = (await fs.readFile(path.join(dir, rel), 'utf8')).replace('"polychronicon-', '"chronicle-');
      await fs.writeFile(path.join(dir, rel), text);
      if (rel === TIMELINE) await fs.writeFile(path.join(dir, 'timeline - Copy.json'), text.replace('"chronicle-', '"polychronicon-'));
    }
  });
  const theirs = await t.outside(TIMELINE, note('from the old app'));
  const before = await t.all();
  await t.look();
  await t.win.keyboard.press('Control+s');
  await wait(900);
  assert.deepEqual(await t.all(), before, 'looking around writes nothing');
  assert.deepEqual(await t.said(), [], 'the second file differs only in the name of the app');
  await t.connect();
  await until('the message', async () => (await t.said()).length === 1);
  await t.saved();
  assert.deepEqual(await t.trashed(), [['timeline (in the file).json', theirs]], 'only the file that another program changed');
  for (const rel of [PROJECT, TIMELINE, 'novels/the-letter--n1.json']) assert.match(await t.read(rel), /"format": "polychronicon-/);
  await t.end();
  step('a project of before the new name: nothing is written before the first change, and then only what another program changed is copied');
};

// ---------------------------------------------------------------- a second project.json or timeline.json

parts.second = async () => {
  const theirs = (rel, fn) => async (dir) => {
    const x = JSON.parse(await fs.readFile(path.join(dir, rel), 'utf8'));
    fn(x);
    return JSON.stringify(x, null, 2) + '\n';
  };
  const lostLink = theirs(TIMELINE, (x) => x.links.pop());
  const sync = 'timeline.sync-conflict-20261226-101500-ABCDEFG.json';
  const t = await open('second', async (dir) => fs.writeFile(path.join(dir, sync), await lostLink(dir)));
  const { win } = t;
  const before = await t.all();
  const said = `There is a second timeline.json in the folder of this project: “${sync}”. Polychronicon does not read it.`;
  const isSaid = (n, what) => until(what, async () => (await t.said()).length === n);
  await isSaid(1, 'the message');
  assert.ok((await t.said())[0].startsWith(said));
  assert.match((await t.said())[0], /Connections, or places of cards on the timeline, that you do not see here/);
  await win.locator('.card').first().waitFor();
  await wait(900);
  assert.deepEqual(await t.all(), before, 'opening changes nothing');
  // it comes at each opening, once, and the file is left alone when the app saves
  await t.closeProject();
  await t.start(true);
  await wait(500);
  assert.equal((await t.said()).length, 1);
  await t.ok();
  await t.connect();
  await t.look();
  await t.saved();
  await t.closeProject();
  await t.at('open-project').waitFor();
  assert.equal(await t.read(sync), before[sync]);
  assert.ok(!Object.keys(await t.all()).some((x) => x.startsWith('.trash/')), 'nothing is moved');
  await t.start(true);
  await isSaid(1, 'the message, again');
  await t.ok();
  await t.closeProject();
  await t.at('open-project').waitFor();

  // the same in it, only other tabs, nothing in it, or another kind of file: no message
  await fs.writeFile(t.file(sync), (await t.read(TIMELINE)).replaceAll('\n', '\r\n'));
  await fs.writeFile(t.file('project - Copy.json'), await theirs(PROJECT, (x) => Object.assign(x.view, { pxPerDay: 77, workspace: { ...x.view.workspace, layout: 'grid' } }))(t.dir));
  await fs.writeFile(t.file('timeline-LAPTOP.json'), '');
  await fs.writeFile(t.file('timeline-notes.json'), '{"mine": true}');
  await fs.mkdir(t.file('timeline - Copy.json'));
  await t.start(true);
  await wait(1200);
  assert.deepEqual(await t.said(), []);
  await t.closeProject();
  await t.at('open-project').waitFor();

  // both kinds, with the names of the other programs
  await fs.writeFile(t.file('timeline-LAPTOP.json'), await lostLink(t.dir));
  await fs.writeFile(t.file('project (Anna’s conflicted copy 2026-12-26).json'), await theirs(PROJECT, (x) => x.tagTypes.push('from-anna'))(t.dir));
  await t.start(true);
  await isSaid(2, 'two messages');
  assert.match((await t.said()).join('\n'), /“timeline-LAPTOP\.json”[^]*“project \(Anna’s conflicted copy 2026-12-26\)\.json”.*calendars or tag types/);

  // what was said about the project before is gone when one opens, also without OK. On the start screen it can still be read
  await t.closeProject();
  await t.at('open-project').waitFor();
  assert.equal((await t.said()).length, 2);
  for (const x of ['timeline-LAPTOP.json', 'project (Anna’s conflicted copy 2026-12-26).json']) await fs.rm(t.file(x));
  await t.start(true);
  await wait(1200);
  assert.deepEqual(await t.said(), []);
  await t.end();
  step('a second project.json or timeline.json that says something else is named at each opening, with what can be missing. It is not read, moved or changed. No message when it says the same');
};

// ---------------------------------------------------------------- closing while something is not saved

const STILL = 'Polychronicon is still saving the project.';
const NOT_SAVED = 'Polychronicon couldn’t save the project.';
/** from now on no file can be written: the drive does not answer, until `goOn` */
const hang = (t) =>
  t.app.evaluate(() => {
    const files = process.mainModule.require('node:fs').promises;
    const write = files.writeFile;
    const held = [];
    files.writeFile = (...args) => new Promise((ok, no) => held.push((error) => (error ? no(new Error(error)) : write(...args).then(ok, no))));
    globalThis.__goOn = (error) => ((files.writeFile = write), held.forEach((end) => end(error)));
  });
const goOn = (t, error) => t.app.evaluate((_e, error) => globalThis.__goOn(error), error);
/** type something at the end of an entry, and close the window while the drive does not answer: how long until the box */
const closeHanging = async (t, text) => {
  await t.write('The gates close');
  await hang(t);
  await t.win.keyboard.type(text);
  const start = Date.now();
  await t.closeWindow();
  await until('the box', () => t.boxOpen(), 14_000);
  return (Date.now() - start) / 1000;
};
const messages = async (t) => (await t.boxes()).map((x) => x.message);
const isOpen = (t) => t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 1);

parts.waiting = async () => {
  // they wait nearly all the time, so they do that together
  await Promise.all([
    (async () => {
      const t = await open('ends');
      const seconds = await closeHanging(t, 'Typed last');
      assert.ok(seconds > 7.5 && seconds < 11, `after 8 seconds, not ${seconds}`);
      const [box] = await t.boxes();
      assert.deepEqual([box.message, box.buttons, box.defaultId, box.cancelId], [STILL, ['Keep Waiting', 'Close Without Saving', 'Cancel'], 0, 2]);
      await wait(1500);
      assert.ok(await isOpen(t), 'it does not close by itself');
      const done = closed(t.app);
      await goOn(t);
      assert.ok(await within(done, 5000), 'the save has ended, so the question goes away and the app closes');
      assert.ok(await t.has('Typed last'), `${t.dir}: Typed last`);
    })(),
    (async () => {
      const t = await open('keeps-waiting');
      await closeHanging(t, 'Typed last');
      await t.answer('Keep Waiting');
      await t.editor().click();
      await t.win.keyboard.press('Control+End');
      await t.win.keyboard.type(', and while it waits');
      await wait(1000);
      const done = closed(t.app);
      await goOn(t);
      assert.ok(await within(done, 5000), 'it closes when everything is saved');
      assert.ok(await t.has('Typed last, and while it waits'), `${t.dir}: Typed last, and while it waits`);
    })(),
    (async () => {
      const t = await open('cancels');
      await closeHanging(t, 'Typed last');
      await t.answer('Cancel');
      await wait(700);
      assert.ok(await isOpen(t));
      await goOn(t);
      await t.saved();
      assert.ok(await t.has('Typed last'), `${t.dir}: Typed last`);
      const start = Date.now();
      await t.end();
      assert.ok(Date.now() - start < 2000, `a normal close is quick, not ${Date.now() - start} ms`);
    })(),
    (async () => {
      const t = await open('gives-up');
      await closeHanging(t, 'Typed last');
      const done = closed(t.app);
      await t.answer('Close Without Saving');
      assert.ok(await within(done, 8000), 'it closes although the drive does not answer');
      assert.ok(!(await t.has('Typed last')), `${t.dir}: Typed last`);
    })(),
  ]);
  step('a save that does not come back: after 8 seconds the app asks, and does not close by itself. When the save ends after all, it closes, with what was typed meanwhile');
  await Promise.all([
    (async () => {
      const t = await open('typed-broken');
      await closeHanging(t, 'Typed last');
      await t.answer('Keep Waiting');
      await breakText(t);
      await t.editor().click();
      await t.win.keyboard.press('Control+End');
      await t.win.keyboard.type(' BREAK');
      await wait(1000);
      await goOn(t);
      await until('the other box', async () => (await messages(t)).join() === [STILL, NOT_SAVED].join() && (await t.boxOpen()));
      await t.answer('Cancel');
      await t.failed(/made for the test$/);
      await t.answers('Save', 'Close Without Saving');
      await t.end();
    })(),
    (async () => {
      const t = await open('fails');
      await closeHanging(t, 'Typed last');
      await goOn(t, 'the drive is gone');
      await until('the other box', async () => (await messages(t)).join() === [STILL, NOT_SAVED].join() && (await t.boxOpen()));
      await t.answer('Cancel');
      await t.failed(/the drive is gone/);
      await t.answers('Save');
      await t.end();
      assert.ok(await t.has('Typed last'), `${t.dir}: Typed last`);
    })(),
    (async () => {
      const t = await open('frozen');
      await t.write('The gates close');
      void t.win.evaluate(() => void setTimeout(() => { for (;;); }, 50)).catch(() => {});
      await wait(400);
      const done = closed(t.app);
      await t.closeWindow();
      await until('the box', () => t.boxOpen(), 16_000);
      assert.deepEqual(await messages(t), [STILL]);
      await t.answer('Close Without Saving');
      assert.ok(await within(done, 8000), 'an app that hangs altogether can be closed');
    })(),
    (async () => {
      // the save waits for the writer, who chooses between two versions, and only then the drive does not answer
      const t = await open('after-an-answer');
      await t.write('The gates close');
      const [name] = (await fs.readdir(t.file('entries'))).filter((x) => x.startsWith('the-gates-close'));
      await fs.appendFile(t.file(`entries/${name}`), 'From the other computer.\n');
      await t.win.keyboard.type('Typed last');
      await t.closeWindow();
      await t.at('conflict-window').waitFor();
      await wait(9000);
      assert.deepEqual(await t.boxes(), [], 'as long as the writer needs');
      await hang(t);
      await t.at('conflict-keep-1').click();
      await until('the box', () => t.boxOpen(), 14_000);
      const done = closed(t.app);
      await goOn(t);
      assert.ok(await within(done, 5000));
      assert.ok(await t.has('Typed last'), `${t.dir}: Typed last`);
    })(),
  ]);
  step('a save that fails while the question is open, a page that hangs altogether, and a drive that stops after the choice between two versions: the app can always be closed, and never does it without a word');
};

/** a text with BREAK in it can't be written as Markdown, until `mend` */
const breakText = (t) =>
  t.win.evaluate(() => {
    const { replace } = String.prototype;
    window.__mend = () => (String.prototype.replace = replace);
    String.prototype.replace = function (...args) {
      if (args[0]?.source?.startsWith('[`*') && String(this).includes('BREAK')) throw new Error('made for the test');
      return replace.apply(this, args);
    };
  });

parts.editors = async () => {
  const t = await open('editors', async (dir) => {
    const names = await fs.readdir(path.join(dir, 'entries'));
    const [crown, mira] = ['the-first-crown', 'mira-finds'].map((x) => names.find((n) => n.startsWith(x)));
    await fs.appendFile(path.join(dir, 'entries', mira), `\n\nShe knew [the old crown](entry:${crown.match(/--(.+)\.md$/)[1]}) well.\n`);
  });
  const { win } = t;
  const breakIt = () => breakText(t);
  const mend = () => win.evaluate(() => window.__mend());
  const why = /^“The gates close” could not be saved: made for the test$/;
  const words = async () => (await fs.readdir(t.file('.trash')).catch(() => [])).filter((x) => x.includes('(words only)')).map((x) => x.replace(/^[\dTZ-]+--/, ''));

  // it says so by itself, and the others are saved
  await t.write('The gates close');
  await breakIt();
  await win.keyboard.type(' BREAK one');
  await t.failed(why);
  await t.write('Mira finds the letter');
  await win.keyboard.type(' The other editor');
  await until('the other text is saved', () => t.has('The other editor'));
  await t.failed(why);
  await win.keyboard.press('Control+s');
  await wait(400);
  await t.failed(why);
  // closing the project and the app asks
  await t.answers('Save');
  await t.closeProject();
  await win.getByTestId('toasts').getByText('The project could not be saved, so it was left open.').waitFor();
  await t.answers('Save', 'Cancel');
  await t.closeWindow();
  await until('the boxes', async () => (await t.boxes()).length === 3);
  assert.equal((await messages(t)).at(-1), NOT_SAVED);
  assert.ok(!(await t.has('BREAK')), `${t.dir}: BREAK`);
  // tried again: Ctrl+S, the next change, and closing
  await mend();
  await win.keyboard.press('Control+s');
  await t.saved();
  assert.ok(await t.has('BREAK one'), `${t.dir}: BREAK one`);
  await breakIt();
  await t.write('The gates close');
  await win.keyboard.type(' two');
  await t.failed(why);
  await mend();
  await win.keyboard.type(' three');
  await t.saved();
  assert.ok(await t.has('BREAK one two three'), `${t.dir}: BREAK one two three`);
  // taking it back takes the error off the badge, although nothing is different then
  await breakIt();
  await wait(600); // an undo step of its own
  await win.keyboard.type('!');
  await t.failed(why);
  await mend();
  await win.keyboard.press('Control+z');
  await t.saved();
  // the small editor in a card
  await t.write('Mira finds the letter');
  await win.locator('a.entry-link:visible').first().click();
  await t.at('card-editor').click();
  await win.keyboard.press('Control+End');
  await breakIt();
  await win.keyboard.type('BREAK in the card');
  await t.failed(/^“The First Crown” could not be saved: made for the test$/);
  await win.keyboard.press('Control+s');
  await wait(300);
  await t.failed(/^“The First Crown” could not be saved: made for the test$/);
  await mend();
  await win.keyboard.press('Control+s');
  await t.saved();
  assert.ok(await t.has('BREAK in the card'));
  await t.write('The gates close');
  step('an editor that can not pass its text on: the badge says so, the others are saved, closing asks, and the next change or Ctrl+S tries again');

  // the editor goes away
  await breakIt();
  await win.keyboard.type(' four');
  await win.keyboard.press('Control+1');
  await until('the message', async () => (await t.said()).length === 1);
  assert.match((await t.said())[0], /^“The gates close” could not be saved: made for the test\. The words of the whole text, without headings and layout, are in the project’s \.trash folder\.$/);
  assert.deepEqual(await words(), ['the-gates-close (words only).md']);
  const [kept] = (await fs.readdir(t.file('.trash'))).filter((x) => x.includes('(words only)'));
  assert.match(await t.read(`.trash/${kept}`), /BREAK one two three four$/);
  await win.locator('.card').first().waitFor();
  await t.ok();
  await t.saved();

  // the page of a novel, with autosave off
  await t.autosave('off');
  await win.keyboard.press('Control+3');
  await t.at('novel-page').waitFor();
  await win.locator('[data-scene] > p').first().click();
  await win.keyboard.type('BREAK the page');
  await t.failed(/^The page of “Another book” could not be saved: made for the test$/);
  await win.keyboard.press('Control+2');
  await until('the message', async () => /The page of “Another book”.*\.trash folder/.test((await t.said()).join()));
  assert.ok((await words()).includes('the-page-of-another-book (words only).md'));
  await t.ok();
  await mend();
  await t.answers('Save');
  await t.end();
  step('an editor that goes away with such a text: its words are in .trash, and a message says so. The app stays on the screen');
};

// ---------------------------------------------------------------- a save that failed belongs to its project

/** with autosave off: an editor can't pass its text on, and the project is closed with "Don't Save" */
const leaveBroken = async (name) => {
  const t = await open(name);
  await t.autosave('off');
  await t.write('The gates close');
  await breakText(t);
  await t.win.keyboard.type(' BREAK');
  await t.failed(/made for the test$/);
  await t.answers('Don’t Save');
  await t.closeProject();
  await t.at('open-project').waitFor();
  return t;
};
/** the window closes at once, and nothing is asked. After 8 seconds the app would ask about a save that hangs */
const closesAtOnce = async (t) => {
  const asked = (await t.boxes()).length;
  const start = Date.now();
  const done = closed(t.app);
  await t.closeWindow();
  if (!(await within(done, 10_000))) assert.fail(`it asks: ${JSON.stringify((await messages(t)).slice(asked))}`);
  assert.ok(Date.now() - start < 3000, `after ${Date.now() - start} ms`);
};

parts.startscreen = async () => {
  await closesAtOnce(await leaveBroken('startscreen'));
  step('after a project that could not be saved was closed with “Don’t Save”, the window closes from the start screen without a question');
};

parts.reopened = async () => {
  const t = await leaveBroken('reopened');
  const before = await t.all();
  await t.start(true);
  await wait(700);
  assert.equal(await t.badge(), 'Saved');
  const why = await t.at('save-state').getAttribute('title');
  await closesAtOnce(t);
  assert.doesNotMatch(why, /could not be saved/);
  assert.deepEqual(await t.all(), before, 'nothing is written');
  step('the same project, opened again: the badge says nothing about the error of before, closing asks nothing, and nothing is written');
};

// ---------------------------------------------------------------- a save belongs to the project it began with

/** From now on every call to the main process on this channel about this folder waits, until `pass` lets the first one through. */
const gate = (t, channel, dir = t.dir) =>
  t.app.evaluate(
    ({ ipcMain }, [channel, dir]) => {
      const handlers = ipcMain._invokeHandlers;
      const was = handlers.get(channel);
      globalThis.__gate ??= [];
      handlers.set(channel, async (e, root, ...rest) => {
        const error = root === dir ? await new Promise((go) => globalThis.__gate.push(go)) : null;
        return error ? { done: [], changed: {}, copied: {}, error } : was(e, root, ...rest);
      });
    },
    [channel, dir],
  );
/** a call waits at the gate */
const atGate = (t, what) => until(what, async () => (await t.app.evaluate(() => globalThis.__gate.length)) === 1);
const pass = async (t, what, error = null) => {
  await atGate(t, what);
  await t.app.evaluate((_e, error) => globalThis.__gate.shift()(error), error);
};
const onStart = (t) => t.at('open-project').waitFor();
const gates = (dir) => fs.readdir(path.join(dir, 'entries')).then((all) => `entries/${all.find((x) => x.startsWith('the-gates-close'))}`);

/** with autosave off: one save runs and another one waits, and then something is typed that nobody asked to save */
const twoSaves = async (name) => {
  const t = await open(name);
  await t.autosave('off');
  await t.write('The gates close');
  await gate(t, 'project:write');
  await t.win.keyboard.type('ONE');
  await t.win.keyboard.press('Control+s');
  await atGate(t, 'the first save runs');
  await t.win.keyboard.type(' TWO');
  await t.win.keyboard.press('Control+s');
  await t.win.keyboard.type(' THREE');
  return t;
};
const onlyTwo = async (t) => {
  assert.ok(await t.has('ONE TWO'), 'what was there at the last Ctrl+S is saved');
  assert.ok(!(await t.has('THREE')), 'what was typed after it is not');
};
/**
 * The next project, in the same app: opening it writes nothing, and nothing of the one before is taken for its own.
 * `meanwhile`: this happens when something was typed in it, which nobody asked to save yet.
 */
const nextProject = async (t, meanwhile) => {
  const next = `${t.dir}-next`;
  await fs.cp(model, next, { recursive: true });
  const files = () => filesIn(next);
  const before = await files();
  await t.turnTo(next);
  await t.start(true);
  const type = async () => {
    await t.write('The gates close');
    await t.win.keyboard.type('NEXT');
    await wait(600); // the editor has passed it on
  };
  if (meanwhile) await type();
  await meanwhile?.();
  await wait(700);
  assert.deepEqual(await files(), before, meanwhile ? 'nothing is written that nobody asked to save' : 'opening writes nothing');
  assert.equal(await t.badge(), meanwhile ? 'Unsaved' : 'Saved');
  if (!meanwhile) await type();
  await t.win.keyboard.press('Control+s');
  await t.saved();
  await wait(300);
  assert.deepEqual(await t.said(), []);
  const now = await files();
  assert.match(now[await gates(next)], /NEXT/);
  assert.deepEqual(Object.keys(now).filter((x) => x.startsWith('.trash')), []);
  assert.ok(!Object.values(now).some((x) => /ONE|TWO|THREE/.test(x)), 'nothing of the first project');
  await t.end();
};

parts.dontsave = async () => {
  for (const slowly of [false, true]) {
    const t = await twoSaves(`dontsave-${slowly}`);
    await t.closeProject();
    await until('the box', t.boxOpen);
    if (slowly) await pass(t, 'the first save'); // it ends while the writer thinks, and the one that waited begins
    if (slowly) await atGate(t, 'the second save');
    await t.answer('Don’t Save');
    if (!slowly) await pass(t, 'the first save');
    await atGate(t, 'the second save');
    await wait(300);
    assert.equal(await t.at('open-project').count(), 0, 'it closes when both have ended');
    await pass(t, 'the second save');
    await onStart(t);
    await onlyTwo(t);
    assert.deepEqual(await t.said(), []);
    await nextProject(t);
  }
  step('two saves wait for each other and the project is closed with “Don’t Save”: what was typed after the last Ctrl+S is not written, what was there then is, and the next project knows nothing of it');
};

parts.dontsavewindow = async () => {
  for (const slowly of [false, true]) {
    const t = await twoSaves(`dontsave-window-${slowly}`);
    await t.closeWindow();
    await until('the box', t.boxOpen);
    if (slowly) await pass(t, 'the first save');
    if (slowly) await atGate(t, 'the second save');
    const done = closed(t.app);
    await t.answer('Don’t Save');
    if (!slowly) await pass(t, 'the first save');
    await pass(t, 'the second save');
    assert.ok(await within(done, 5000), 'it closes');
    await onlyTwo(t);
  }
  step('the same when the window is closed: the saves that were asked for end first');

  // The drive does not answer, and the writer cancels: then everything is as it was before the window was closed. They wait long, so they do that together
  const cancels = async (c) => {
    await until('the other box', async () => (await messages(c)).at(-1) === STILL && (await c.boxOpen()), 12_000);
    await c.answer('Cancel');
    await wait(300);
  };
  const more = async (c) => {
    await c.editor().click();
    await c.win.keyboard.press('Control+End');
    await c.win.keyboard.type(' FOUR');
    await wait(600);
  };
  await Promise.all([
    (async () => {
      const c = await twoSaves('dontsave-cancels');
      await c.answers('Don’t Save');
      await c.closeWindow();
      await cancels(c);
      await more(c);
      await c.closeWindow();
      await until('it asks again', async () => (await messages(c)).length === 3 && (await c.boxOpen()));
      const end = closed(c.app);
      await c.answer('Save');
      await pass(c, 'the first save');
      await pass(c, 'the second save');
      assert.ok(await within(end, 5000));
      assert.ok(await c.has('ONE TWO THREE FOUR'));
    })(),
    (async () => {
      // with autosave, which asks after a save that failed: it would have saved the last words while the window was closing
      const c = await open('dontsave-cancels-autosave');
      await c.write('The gates close');
      await wait(900);
      await c.saved();
      await gate(c, 'project:write');
      await c.win.keyboard.type('ONE');
      await pass(c, 'the first save', 'the drive is gone');
      await c.failed(/the drive is gone/);
      await c.win.keyboard.type(' TWO');
      await atGate(c, 'it is tried again');
      await c.answers('Don’t Save');
      await c.win.keyboard.type(' THREE');
      await c.closeWindow();
      await cancels(c);
      await wait(900);
      await pass(c, 'it is tried again');
      await pass(c, 'the last words');
      await c.saved();
      assert.ok(await c.has('ONE TWO THREE'));
      await c.end();
    })(),
    (async () => {
      // "Don't Save" was for the project, and still holds when the window stays open
      const c = await twoSaves('dontsave-cancels-project');
      await c.answers('Don’t Save');
      await c.closeProject();
      await wait(300);
      await c.closeWindow();
      await cancels(c);
      await more(c);
      await c.win.keyboard.press('Control+s');
      await pass(c, 'the first save');
      await pass(c, 'the second save');
      await onStart(c);
      await onlyTwo(c);
      await c.end();
    })(),
  ]);
  step('“Don’t Save” for the window, the drive does not answer, and then Cancel: closing asks again, and everything can be saved. “Don’t Save” for the project still holds then');

  // "Don't Save" for the project, and then the window is closed while the save still runs
  for (const broken of [false, true]) {
    const u = await twoSaves(`dontsave-both-${broken}`);
    if (broken) {
      await breakText(u);
      await u.win.keyboard.type(' BREAK');
      await u.failed(/made for the test$/);
    }
    await u.answers('Don’t Save');
    await u.closeProject();
    await wait(300);
    const end = closed(u.app);
    await u.closeWindow();
    await wait(500);
    await pass(u, 'the first save');
    await pass(u, 'the second save');
    if (!(await within(end, 5000))) assert.fail(`it asks: ${await messages(u)}`);
    await onlyTwo(u);
  }
  step('“Don’t Save” for the project, and the window is closed while it still saves: nothing is asked again, also when an editor holds a text that it can not pass on');
};

/** the message on the screen when "Don't Save" did not close the project */
const leftOpen = (t, why) =>
  until('it stays open and says why', async () => {
    const text = await t.at('toasts').innerText();
    return text.includes(`The last save did not work, so the project was left open: ${why}. Choose “Don’t Save” again to close it without that.`) || text;
  });

parts.dontsavefails = async () => {
  // the save that was asked for can't be written: the project stays open, and what was typed is still there
  const t = await twoSaves('dontsave-fails');
  await t.answers('Don’t Save');
  await t.closeProject();
  await wait(300);
  await t.closeProject(); // once more, because nothing seems to happen: that must not become a normal close
  await pass(t, 'the first save', 'the drive is gone');
  await pass(t, 'the second save', 'the drive is gone');
  await leftOpen(t, 'the drive is gone');
  await t.failed(/the drive is gone/);
  assert.equal((await messages(t)).length, 1);
  await wait(700);
  assert.equal(await t.app.evaluate(() => globalThis.__gate.length), 0, 'and nothing is saved by itself');
  await t.write('The gates close');
  assert.match(await t.editor().innerText(), /ONE TWO THREE/);
  // the writer knows now, so "Don't Save" leaves, also when a save fails again
  await t.win.keyboard.press('Control+s');
  await atGate(t, 'it is tried again');
  await t.win.keyboard.type(' FOUR');
  await t.answers('Don’t Save');
  await t.closeProject();
  await pass(t, 'it is tried again', 'the drive is gone');
  await onStart(t);
  assert.deepEqual(await t.said(), ['The last save of “model” before it was closed was not complete: the drive is gone.']);
  await nextProject(t);

  // only one of them fails: then everything that was asked for is saved
  const v = await twoSaves('dontsave-fails-once');
  await v.answers('Don’t Save');
  await v.closeProject();
  await pass(v, 'the first save', 'the drive is gone');
  await pass(v, 'the second save');
  await onStart(v);
  await onlyTwo(v);
  assert.deepEqual(await v.said(), []);
  await v.end();

  // autosave every 5 minutes, and its time came while the project was closing
  const w = await open('dontsave-fails-interval');
  await w.win.clock.install();
  await w.autosave('5');
  await w.write('The gates close');
  await gate(w, 'project:write');
  await w.win.keyboard.type('ONE');
  await w.win.keyboard.press('Control+s');
  await atGate(w, 'the save runs');
  await w.win.keyboard.type(' TWO');
  await w.answers('Don’t Save');
  await w.closeProject();
  await wait(300);
  await w.win.clock.fastForward('05:01');
  await pass(w, 'the save', 'the drive is gone');
  await leftOpen(w, 'the drive is gone');
  await pass(w, 'autosave');
  await w.saved();
  assert.ok(await w.has('ONE TWO'), 'the project is open again, and autosave goes on');
  await w.end();
  step('“Don’t Save” for the project while a save runs that then fails: the project stays open once and says why, and the next “Don’t Save” closes it whatever happens');

  // the same for the window, and for the window while the project is closing
  for (const both of [false, true]) {
    const u = await twoSaves(`dontsave-fails-window-${both}`);
    await u.answers('Don’t Save');
    if (both) await u.closeProject();
    if (both) await wait(300);
    await u.closeWindow();
    await wait(300);
    await pass(u, 'the first save', 'the drive is gone');
    await pass(u, 'the second save', 'the drive is gone');
    await until('the other box', async () => (await messages(u)).at(-1) === NOT_SAVED && (await u.boxOpen()));
    await wait(300);
    assert.equal(await u.app.evaluate(() => globalThis.__gate.length), 0, 'what the writer did not want is not saved');
    await u.answer('Cancel');
    await u.failed(/the drive is gone/);
    await u.win.keyboard.press('Control+s');
    await pass(u, 'it is tried again');
    await u.saved();
    assert.ok(await u.has('ONE TWO THREE'));
    await u.end();
  }
  step('the same when the window is closed: the app asks, and can go on as before');

  // the file is another one when the save comes to it. When the question would come: after the choice, while the copies are made, or before the choice
  for (const when of ['after', 'copies', 'before']) {
    const c = await twoSaves(`dontsave-conflict-${when}`);
    const file = await gates(c.dir);
    const theirs = `${await c.read(file)}From the other computer.\n`;
    await fs.writeFile(c.file(file), theirs);
    await c.closeProject();
    await until('the box', c.boxOpen);
    if (when !== 'after') await pass(c, 'the first save');
    if (when === 'copies') await atGate(c, 'the copies');
    if (when === 'before') await pass(c, 'the copies');
    if (when === 'before') await c.at('conflict-window').waitFor();
    await c.answer('Don’t Save');
    for (const end = Date.now() + 8000; !(await c.at('toasts').innerText()).includes('was left open'); await wait(50)) {
      assert.ok(Date.now() < end, `it does not say why it stays open (${when})`);
      assert.ok(when === 'before' || !(await c.at('conflict-window').count()), `nothing is asked any more (${when})`);
      await c.app.evaluate(() => globalThis.__gate.shift()?.(null));
    }
    await leftOpen(c, 'another program changed “The gates close”, and that was left as it is. Both versions are in the project’s .trash folder');
    assert.equal(await c.at('conflict-window').count(), 0);
    assert.equal(await c.read(file), theirs, 'the file is left as it is');
    const copies = await Promise.all((await fs.readdir(c.file('.trash'))).map(async (x) => [x, await c.read(`.trash/${x}`)]));
    assert.ok(copies.some(([x, text]) => x.endsWith('(in the app).md') && text.includes('ONE TWO')), 'what was to be saved is kept');
    assert.ok(copies.some(([x, text]) => x.endsWith('(in the file).md') && text === theirs));
    assert.ok(!(await c.has('THREE')), 'what the writer did not want is nowhere');
    if (when === 'copies') {
      // the next save asks, as always
      await c.win.keyboard.press('Control+s');
      await pass(c, 'the next save');
      await pass(c, 'the copies');
      await c.at('conflict-window').waitFor();
    }
    await c.answers('Don’t Save');
    if (when === 'copies') await c.closeWindow();
    else await c.closeProject();
    if (when !== 'copies') {
      await onStart(c);
      assert.deepEqual(await c.said(), []);
      await nextProject(c);
      continue;
    }
    const end = closed(c.app);
    await until('the other box', async () => (await messages(c)).at(-1) === NOT_SAVED && (await c.boxOpen()));
    await c.answer('Close Without Saving');
    assert.ok(await within(end, 5000), 'it closes');
    assert.equal(await c.read(file), theirs);
  }
  step('“Don’t Save” while a save finds a file that another program changed: nothing is asked any more, that file stays, both texts are in .trash, and the project stays open and says so. The next save asks');
};

parts.cancelled = async () => {
  // the box is open while the saves end, and then the writer cancels
  for (const what of ['closeProject', 'closeWindow']) {
    const t = await twoSaves(`cancelled-${what}`);
    await t[what]();
    await until('the box', t.boxOpen);
    await pass(t, 'the first save');
    await pass(t, 'the second save');
    await wait(500);
    await onlyTwo(t);
    await t.answer('Cancel');
    await wait(900);
    assert.equal(await t.badge(), 'Unsaved');
    await onlyTwo(t);
    assert.match(await t.editor().innerText(), /ONE TWO THREE/);
    await t.win.keyboard.press('Control+s');
    await pass(t, 'the next save');
    await t.saved();
    assert.ok(await t.has('ONE TWO THREE'));
    await t.end();
  }
  step('the box is open while two saves end: what was typed after the last Ctrl+S is not written. After “Cancel” it is still there, counts as not saved, and Ctrl+S writes it');

  // "Save" writes everything, also when the second save ended before the answer
  const s = await twoSaves('cancelled-save');
  await s.closeProject();
  await until('the box', s.boxOpen);
  await pass(s, 'the first save');
  await pass(s, 'the second save');
  await wait(300);
  await s.answer('Save');
  await pass(s, 'the rest');
  await onStart(s);
  assert.ok(await s.has('ONE TWO THREE'));
  await s.end();
  step('with “Save” everything is written, also what was typed last');

  // the writer chose the version of another program, and that goes into the file whatever box is open
  const q = await twoSaves('cancelled-answer');
  const file = await gates(q.dir);
  const theirs = `${await q.read(file)}From the other computer.\n`;
  await fs.writeFile(q.file(file), theirs);
  await pass(q, 'the first save');
  await pass(q, 'the copies');
  await q.at('conflict-window').waitFor();
  await q.closeWindow();
  await until('the box', q.boxOpen);
  await q.at('conflict-keep-2').click();
  await until('they go on', async () => (await q.at('conflict-window').count()) === 0);
  await wait(300);
  await q.app.evaluate(() => globalThis.__gate.splice(0).forEach((go) => go(null)));
  await wait(500);
  assert.match(await q.read(file), /From the other computer/);
  await q.answers('Don’t Save'); // for the box after this one, if there is something left
  const end = closed(q.app);
  await q.answer('Don’t Save');
  for (const until = Date.now() + 5000; Date.now() < until && !(await within(end, 50)); ) await q.app.evaluate(() => globalThis.__gate.splice(0).forEach((go) => go(null))).catch(() => {});
  assert.ok(await within(end, 5000));
  assert.match(await q.read(file), /From the other computer/, 'the version that the writer chose stays');
  step('an answer about two versions while the box is open is kept');

  // autosave every 5 minutes, and its time comes while the box is open
  for (const [what, answer] of [['closeProject', 'Cancel'], ['closeWindow', 'Cancel'], ['closeProject', 'Don’t Save']]) {
    const t = await open(`cancelled-interval-${what}-${answer === 'Cancel'}`);
    await t.win.clock.install();
    await t.autosave('5');
    await t.write('The gates close');
    await t.win.keyboard.type('ONE');
    await until('it is passed on', async () => (await t.badge()) === 'Unsaved');
    await t.win.clock.fastForward('05:01');
    await t.saved();
    await t.win.keyboard.type(' TWO');
    await until('it is passed on', async () => (await t.badge()) === 'Unsaved');
    await t[what]();
    await until('the box', t.boxOpen);
    await t.win.clock.fastForward('05:01');
    await wait(600);
    assert.ok(!(await t.has('ONE TWO')), 'autosave waits for the answer');
    await t.answer(answer);
    if (answer === 'Cancel') await t.saved();
    else await onStart(t);
    assert.equal(await t.has('ONE TWO'), answer === 'Cancel');
    await t.end();
  }
  step('autosave on an interval waits for the answer too: after “Cancel” it saves at once, and after “Don’t Save” not at all');
};

parts.normalclose = async () => {
  const t = await open('normalclose');
  await t.autosave('off');
  await t.write('The gates close');
  await gate(t, 'project:write');
  await t.win.keyboard.type('ONE');
  await t.win.keyboard.press('Control+s');
  await atGate(t, 'the first save runs');
  await t.win.keyboard.type(' TWO');
  await t.win.keyboard.press('Control+s');
  await t.win.keyboard.type(' THREE');
  await t.answers('Save');
  await t.closeProject();
  await pass(t, 'the first save');
  await atGate(t, 'the second save');
  await t.editor().click();
  await t.win.keyboard.press('Control+End');
  await t.win.keyboard.type(' FOUR'); // the project is still there, and can be written in
  await pass(t, 'the second save');
  await atGate(t, 'what was typed during it');
  await t.win.keyboard.type(' FIVE'); // and while the last one runs
  await pass(t, 'what was typed during it');
  await pass(t, 'the last words');
  await onStart(t);
  assert.ok(await t.has('ONE TWO THREE FOUR FIVE'), 'a normal close saves everything');
  await nextProject(t);
  step('a normal close saves everything, also when two saves wait, and what is typed while it saves');

  // a save that was asked for while the project was closing, and is only about the view: it begins last, and ends when the next project is open
  const u = await open('normalclose-late');
  await u.autosave('off');
  await u.write('The gates close');
  await gate(u, 'project:write');
  await u.win.keyboard.type('ONE');
  await u.answers('Save', 'Save');
  await u.closeProject();
  await atGate(u, 'the save before closing');
  await u.win.keyboard.press('Control+1');
  await u.win.keyboard.press('Control+s');
  await u.closeProject(); // once more, because nothing seems to happen
  await u.closeProject();
  await until('a box that gets its answer later', u.boxOpen);
  await wait(300);
  await pass(u, 'the save before closing');
  await onStart(u);
  await nextProject(u, async () => {
    await pass(u, 'the save about the view');
    await u.answer('Save');
    await wait(200);
    assert.equal(await u.app.evaluate(() => globalThis.__gate.length), 0);
  });
  assert.ok(await u.has('ONE'));
  step('a save that ends after its project was closed changes nothing in the next one, and closing twice does not close the next one');
};

parts.newest = async () => {
  const t = await twoSaves('newest');
  await wait(600); // the editor has passed it on
  await pass(t, 'the first save');
  await atGate(t, 'the second save');
  await pass(t, 'the second save');
  await t.saved();
  assert.ok(await t.has('ONE TWO THREE'));
  await t.end();
  step('nobody is asked anything: a save that waited writes the newest text');
};

parts.chosen = async () => {
  const t = await open('chosen');
  const [next, made] = [`${t.dir}-next`, `${t.dir}-made`];
  await fs.cp(model, next, { recursive: true });
  const root = async () => path.basename(await t.win.locator('.project-name').getAttribute('title'));
  const leave = async () => (await t.closeProject(), onStart(t));
  await gate(t, 'project:readAll');
  await gate(t, 'project:create', made);
  await leave();

  // the first one takes long, so another one is opened
  await t.at('open-project').click();
  await atGate(t, 'the first one is read');
  await t.turnTo(next);
  await t.start(true);
  await t.write('The gates close');
  await t.win.keyboard.type('NEXT');
  await pass(t, 'the first one is read');
  await wait(400);
  await t.win.keyboard.press('Control+1');
  assert.equal(await root(), 'chosen-next', 'the last one that was chosen stays');
  await t.saved();
  assert.match(await fs.readFile(path.join(next, await gates(next)), 'utf8'), /NEXT/);
  await leave();

  // or a new one is made
  await t.turnTo(t.dir);
  await t.at('open-project').click();
  await atGate(t, 'the first one is read');
  await t.turnTo(made);
  await t.at('new-sample').click();
  await until('both wait', async () => (await t.app.evaluate(() => globalThis.__gate.length)) === 2);
  await t.app.evaluate(() => globalThis.__gate.pop()(null));
  await t.at('save-state').waitFor();
  await pass(t, 'the first one is read');
  await wait(400);
  assert.equal(await root(), 'chosen-made');
  await t.saved();
  await leave();

  // and a new one can take long too
  await fs.rm(made, { recursive: true });
  await t.at('new-sample').click();
  await atGate(t, 'it is made');
  await t.turnTo(next);
  await t.start(true);
  await pass(t, 'it is made');
  await wait(400);
  assert.equal(await root(), 'chosen-next');
  await leave();

  // the one that takes long would ask which version of an entry to keep
  const file = await gates(t.dir);
  await fs.writeFile(t.file(file.replace('--', ' (2)--')), `${await t.read(file)}Another version.\n`);
  await gate(t, 'project:modified');
  await t.turnTo(t.dir);
  await t.at('open-project').click();
  await pass(t, 'it is read');
  await atGate(t, 'its versions are compared');
  await t.turnTo(next);
  await t.start(true);
  await pass(t, 'its versions are compared');
  await wait(400);
  assert.equal(await t.at('conflict-window').count(), 0);
  assert.equal(await root(), 'chosen-next');
  await t.end();
  step('a project takes long to open or to be made, and another one is chosen meanwhile: only the last one opens, and nothing takes its place while it is written in');
};

for (const name of wanted) assert.ok(parts[name], `there is no part ${name}`);
for (const [name, run] of Object.entries(parts)) if (!wanted.length || wanted.includes(name)) await run();
assert.deepEqual(errors, [], errors.join('\n'));
console.log('E2E SYNC PASSED');
