# The installer: license texts, the id of the program, the version, the license

27 December 2026, on top of `558dd61`.

## The license texts

The packed app had the license files of Electron and Chromium, but not our own, nor those of the packages that are in it. Now it has two more files. On
Windows they stand beside `Polychronicon.exe`, on a Mac in `Contents/Resources`, where electron-builder puts those of Electron too:

| File | What is in it |
|---|---|
| `LICENSE.txt` | The copyright, what the author states, and below a line our `LICENSE`, word for word |
| `LICENSES.packages.txt` | The name, version, license and text of each package in the app: 50 now |

*   `npm run build`: Vite writes `dist/licenses.json`, a list with the text of every package that it put in the window (`license` in `vite.config.mts`).
    So the list always belongs to that build, and what is only used to make the app is not in it.
*   Every packing: electron-builder first runs `scripts/licenses.mjs` (`beforePack` in `package.json`), also after a direct
    `npx electron-builder --win zip`. It adds the packages of the main process, which it reads from the source maps in `dist-electron/` (there are none
    now), and makes `dist/licenses.txt`. It makes `dist/license.txt` too, which becomes `LICENSE.txt`.
*   **A package without a text stops the packing, and the message names it.** Then look for the text in the package or at its source. Do not take the check out.
*   Vite, Rolldown and esbuild are in the list by hand (`TOOLS`), because they put some lines of their own in the files. Of Vite's file only the first part is
    used: the rest is about what is in Vite, and not in the app.

## An older version that is installed

An installer recognises an earlier one by a number that electron-builder makes from `appId`. Its documentation says not to change `appId` once an app is in use
(https://www.electron.build/docs/nsis#guid-vs-application-name). It was changed after 0.9.0. Found by reading the templates in
`node_modules/app-builder-lib/templates/nsis`, and by building an installer with each id and comparing what went into it. Neither was run.

| | Old id | New id |
|---|---|---|
| Folder of the app | `%LOCALAPPDATA%\Programs\polychronicon` | the same |
| Program that removes it | `Uninstall Polychronicon.exe` in that folder | the same file |
| Place in the registry, and so the entry in the list of apps of Windows | its own | its own |

So, when 0.9.0 is installed and the new installer runs:

1.  It does not find 0.9.0, does not remove it, and writes the new files over the old ones, in the same folder.
2.  Windows lists two entries. Both start the same program for removing, and that is the new one by now.
3.  **Removing either of them removes the new app.** The old entry then stays in the list, and leads nowhere.

Settings, the recent list and projects stay in each of these cases. They are in `%APPDATA%\polychronicon` and in the folders that the writer chose, and the
program for removing leaves `%APPDATA%` alone, because `deleteAppDataOnUninstall` is not set. **Do not set it.**

The way out is to remove 0.9.0 first, in the settings of Windows. Not chosen: the old number in `nsis.guid`, which would let the new installer replace
0.9.0, but would keep a trace of the old id in a public project for good. From now on the id stays as it is, and each installer replaces the one before.

**It touches nobody, as far as is known:** no 0.9.0 is known to be installed. Every version before this one was a folder that was unpacked. Such a folder and an installed app do
not touch each other.

## The version

1.0.0, chosen by the author. New since 0.9.0: version history, exporting, repairs around saving, and the installer. `docs/ROADMAP.md`

## The license of the app

The Sustainable Use License, version 1.0 (`SUL-1.0`).

*   **Why:** the author wants nobody to sell the app. Writers may sell what they write in it.
*   PolyForm Noncommercial was not taken: it would shut out writers who want to publish for money.
*   `LICENSE` is the text of SPDX, unchanged (https://spdx.org/licenses/SUL-1.0.html). It has the same words as the part with that name in the license of n8n, which SPDX names as its source
    (https://github.com/n8n-io/n8n/blob/master/LICENSE.md); only the marks of the headings differ. What n8n says above that part, about its own files, is not ours.
*   The license allows use for "your own internal business purposes" and for non-commercial or personal use. It says nothing about books, so the README has a statement of the
    author, as the licensor, that they are the writer's, who may sell them. `LICENSE.txt` in the packed app begins with it too, because whoever gets only
    the installer never sees the README. **The statement has to stay.** It is `STATEMENT` in `scripts/licenses.mjs`, and `licenses.test.ts` fails when the README says something else.
    `LICENSE` in the project stays the bare text.
*   The license does not ask anybody who passes on a changed version to give its source.

## Good to know

*   While it makes an installer, electron-builder starts a small program of its own once, to get the file `Uninstall Polychronicon.exe` out of it. It shows
    nothing and installs nothing: afterwards there was no entry in the registry, no folder and no shortcut.
*   An installed app leaves a copy of its installer (about 120 MB) in `%LOCALAPPDATA%\polychronicon-updater`, also after it is removed. That is how electron-builder
    makes it. Each new version writes over it.
*   **Close the app before an installer runs.** When it is open, the installer asks once, and after OK it ends the app from outside (`_CHECK_APP_RUNNING` in
    `allowOnlyOneInstallerInstance.nsh`), so what was not saved yet is lost.
*   There is no signature on the installer. Windows can warn about an unknown publisher at the first start.

## How it was checked

*   The list has the same 47 packages as the parts of the bundle, counted in two other ways: what Vite says is in each file, and its source map.
*   Without the text of one package, electron-builder ended with an error before it made any folder.

**Not checked:** installing, updating and removing in earnest. A Mac. The licenses of the installer program itself (NSIS, which electron-builder adds) were not looked at.
