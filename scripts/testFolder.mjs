// The folder in which a suite works: E2E_BASE, or one in the temp folder of the system, the same as in run-suites.sh.
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// without the app, Electron shows a box about it on the screen, before any code of the app runs
if (!existsSync('dist-electron/main.cjs')) throw new Error('Nothing to test here. Run "npm run build", and start the tests from the project folder.');

// `resolve` adds the drive on Windows: the app does not start with a folder that has none
export const base = path.resolve(process.env.E2E_BASE || path.join(os.tmpdir(), 'polychronicon-e2e', path.basename(process.argv[1], '.mjs')));
