// Bundles the Electron main and preload scripts into dist-electron/, and puts the icon of the window beside them.
import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';

const common = { bundle: true, platform: 'node', format: 'cjs', target: 'node20', external: ['electron'], sourcemap: true };
await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.cjs' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.cjs' });
await copyFile('build/icon.ico', 'dist-electron/icon.ico');
console.log('electron bundles built');
