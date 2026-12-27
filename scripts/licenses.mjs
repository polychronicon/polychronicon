// Makes two files that go into the packed app: dist/licenses.txt, with the license texts of exactly the packages that are in it, and
// dist/license.txt, our own LICENSE below a few lines of the author. The installer for Windows shows the second one, from a copy of its own.
// electron-builder calls this before it packs (`beforePack` in package.json). A package without a text stops the packing.
import { readdir, readFile, writeFile } from 'node:fs/promises';

/** They put some lines of their own into the files that they make. */
const TOOLS = ['vite', 'rolldown', 'esbuild'];

/** What the license itself does not say. The README has the same words. */
export const STATEMENT = 'Books and other texts that you write with Polychronicon are yours, and you may sell them. Nobody may sell Polychronicon itself.';

export const ownLicense = (license) => `Copyright (C) 2026 the author of Polychronicon

The author of Polychronicon is the licensor, and states:
${STATEMENT}

${'='.repeat(80)}

${license}`;

/** The file for the installer: `nsis.license` in package.json. */
export const INSTALLER_LICENSE = 'dist/license-installer.txt';

/**
 * The same words for the page of the installer. It is narrower than the lines of LICENSE, so each paragraph becomes one line, which the page
 * wraps, and the dividing line is shorter. Without the mark at the start, the installer shows other signs for ’ and “.
 */
export const installerLicense = (text) =>
  `\uFEFF${text.replaceAll('\r\n', '\n').replace(/^=+$/m, '='.repeat(40)).replace(/(?<=[^\n])\n(?=[^\n])/g, ' ').replaceAll('\n', '\r\n')}`;

const json = async (file) => JSON.parse(await readFile(file, 'utf8'));

/** The package in a folder, in the form in which Vite lists those of the window. */
async function packageIn(folder) {
  const { name, version, license } = await json(`${folder}/package.json`);
  const file = (await readdir(folder)).find((f) => /^(licen[cs]e|copying)/i.test(f));
  // Vite's file goes on with what is in Vite itself, and that does not come into the app
  const text = file && (await readFile(`${folder}/${file}`, 'utf8')).split('\n# Licenses of bundled dependencies')[0];
  return { name, version, identifier: license, text };
}

/** The folders of the packages among the files that a source map in dist-electron/ names. */
export function foldersIn(sources) {
  const found = sources.map((s) => /^\.\.\/(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(s)?.[1]);
  return [...new Set(found.filter(Boolean))];
}

export function licenseTexts(packages) {
  const without = packages.filter((p) => !p.text?.trim()).map((p) => `${p.name} ${p.version}`);
  if (without.length) throw new Error(`No license text found for: ${without.join(', ')}. The app can't be given away without it, so nothing was packed.`);
  const each = new Map(packages.map((p) => [`${p.name} ${p.version}`, p]));
  const parts = [...each].sort(([a], [b]) => (a < b ? -1 : 1)).map(([title, p]) => {
    const line = `${title}${p.identifier ? ` (${p.identifier})` : ''}`;
    return `${'='.repeat(80)}\n${line}\n${'='.repeat(80)}\n\n${p.text.replaceAll('\r\n', '\n').trim()}\n`;
  });
  return `Polychronicon is made with the packages below. These are their licenses.
The license of Polychronicon itself is in LICENSE.txt, that of Electron in LICENSE.electron.txt,
and those of Chromium in LICENSES.chromium.html.

${parts.join('\n')}`;
}

export default async function () {
  const own = ownLicense(await readFile('LICENSE', 'utf8'));
  await writeFile('dist/license.txt', own);
  await writeFile(INSTALLER_LICENSE, installerLicense(own));
  const inWindow = await json('dist/licenses.json'); // made by Vite: `license` in vite.config.mts
  const maps = await Promise.all(['main', 'preload'].map((f) => json(`dist-electron/${f}.cjs.map`)));
  const folders = [...foldersIn(maps.flatMap((m) => m.sources)), ...TOOLS.map((t) => `node_modules/${t}`)];
  await writeFile('dist/licenses.txt', licenseTexts([...inWindow, ...(await Promise.all(folders.map(packageIn)))]));
}
