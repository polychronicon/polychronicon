// The settings folder takes its name from the app, so the app found an empty one after it got its new name.
import { constants, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import * as path from 'node:path';
import { OLD_NAME } from '../src/core/oldName';

/** What the user set or did. The last one is where Chromium keeps the words that were added to the dictionary. */
const FILES = ['settings.json', 'recent.json', 'window.json', 'Custom Dictionary.txt'];

/**
 * At the first start, copy the settings from the folder with the old name, which lies beside this one and stays as it is.
 * Call it before the app is ready: Chromium reads its file once. A copy that fails stops nothing.
 */
export function copyOldSettings(folder: string) {
  if (FILES.some((f) => existsSync(path.join(folder, f)))) return;
  const old = path.join(path.dirname(folder), OLD_NAME);
  for (const f of FILES) {
    if (!existsSync(path.join(old, f))) continue;
    try {
      mkdirSync(folder, { recursive: true });
      copyFileSync(path.join(old, f), path.join(folder, f), constants.COPYFILE_EXCL);
    } catch (err) {
      console.error(err);
    }
  }
}
