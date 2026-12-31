// The folder in which a suite works: E2E_BASE, or one in the temp folder of the system, the same as in run-suites.sh.
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// without the app, Electron shows a box about it on the screen, before any code of the app runs
if (!existsSync('dist-electron/main.cjs')) throw new Error('Nothing to test here. Run "npm run build", and start the tests from the project folder.');

// `resolve` adds the drive on Windows: the app does not start with a folder that has none
export const base = path.resolve(process.env.E2E_BASE || path.join(os.tmpdir(), 'polychronicon-e2e', path.basename(process.argv[1], '.mjs')));

/** The choices of placement and scale are in the View menu of the toolbar: open it, do `what` there, and close it again, as a writer would. */
export async function inView(win, what) {
  await win.getByTestId('view-menu').click();
  await what();
  await win.keyboard.press('Escape');
  await win.getByTestId('view-menu').and(win.locator('[aria-expanded=false]')).waitFor();
}
/** Go to a level of the line of years, such as Decades, from the box at the bottom left. */
export async function toLevel(win, name) {
  await win.getByTestId('scale-badge').click();
  await win.getByTestId(`jump-${name}`).click();
  await win.waitForTimeout(250);
}
/** Move the timeline sideways until the card starts at `x`. On a screen with display scaling the wheel goes further than asked, so this takes a few turns. */
export async function slideTo(win, card, x) {
  const { x: left, y: top, width } = await win.getByTestId('timeline').boundingBox();
  await win.mouse.move(left + width / 2, top + 40);
  await win.keyboard.down('Shift');
  for (let i = 0; i < 12; i++) {
    const by = (await card.boundingBox()).x - x;
    if (Math.abs(by) < 3) break;
    await win.mouse.wheel(0, by);
    await win.waitForTimeout(80);
  }
  await win.keyboard.up('Shift');
}
/** Choose rows of the View menu, one after another. */
export const choose = (win, ...ids) => inView(win, async () => {
  for (const id of ids) await win.getByTestId(id).click();
});
