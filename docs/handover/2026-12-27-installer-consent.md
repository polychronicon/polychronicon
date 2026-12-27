# The installer asks first, and shows the license

27 December 2026, on top of `4dbe406`. The version is still 1.0.0, and nothing was published: the public installer of 1.0.0 does not have this.

## Why

The installer of 1.0.0 is electron-builder's one-click installer: it has no pages, and starts to install when it is opened. The author wants it to ask two things
first: whether the person wants to install, and whether they agree to the license.

## What the person sees now

| | 1.0.0 | Now |
|---|---|---|
| 1 | | "Do you want to install Polychronicon 1.0.0?", with Next and Cancel |
| 2 | | The license, with the author's statement on top: I Agree, Back and Cancel |
| 3 | A small window while it installs | A page with a bar while it installs |
| 4 | The app starts by itself | A last page, with a tick for "Run Polychronicon" that is on. The app starts after Finish |
| Removing the app | One question, then it is gone | The same kind of window: a first page with Next and Cancel, a bar, a last page |

The same as before: for the current user, in the same folder, without administrator rights, with the same shortcuts and the same entry in the list of apps of Windows. An
installed 1.0.0 is found and replaced. The zip and the Mac build do not change.

## How it is made

*   `nsis` in `package.json`: `oneClick: false` is electron-builder's own installer with pages, and `license` is the text for the license page.
*   `build/installer.nsh` has three small macros, for what no setting can do. electron-builder's script has a place for each:
    *   `customWelcomePage`: the first page. There is none without it.
    *   `customInstallMode`: passes over a page that offers to install for all users.
    *   `customHeader`: see "Nothing before the license" below.
*   `scripts/licenses.mjs` makes `dist/license-installer.txt` before each packing, from the same text as `LICENSE.txt` in the packed app. The words are the same. What differs:
    *   **A mark at the start (UTF-8 BOM).** Without it the installer shows `licensorâ€™s` for `licensor’s`: tried with a small installer of each kind, and the text read back
        from it. For one license file electron-builder does not add the mark itself.
    *   Each paragraph is one line. The page is about 430 pixels wide, and half of the lines in `LICENSE` are wider, so they would break in odd places.
    *   The dividing line is shorter, for the same reason.

## Nothing before the license

*   The pages stand in this order in the script: question, license, (all users), installing. Cancel, or closing the window, ends the installer on both of the first two.
*   To find out where to install, electron-builder's script asks Windows for the folder `%LOCALAPPDATA%\Programs`, before the first page, and with a flag that makes this folder
    when it is not there. So an empty folder could stay behind after Cancel. `customHeader` changes the flag to one that only asks for the place. Installing makes the folder.
*   What stays, as in every installer of this kind: while its window is open, it keeps a few small files of its own in the folder for temporary files, and it removes them when it closes.
*   **Two ways past the questions, both only for who types them on purpose:** with `/S` the installer shows no pages at all, as 1.0.0 did. With `/D=<folder>` that folder is made at the
    start. With `/allusers` the pages come, and then Windows asks for an administrator; 1.0.0 did not have this one.

## Small choices, not seen by the author yet

1.  No page that offers "for all users". Without `customInstallMode` it comes between the license and installing, with "Only for me" chosen.
2.  The question and what is below it are ours, and in English, like the app and the license. All other words and the buttons are in the language of Windows, as before.
3.  "I Agree" starts the installation. The first page says so. Instead there could be a box to tick, and then a button.
4.  The first page asks to save and close Polychronicon when it is open. The installer still ends an open app after one more question, as before.
5.  The picture on the left of the first and last page is the standard one of the installer program, not our logo. `build/installerSidebar.bmp` (164 × 314) would change it.
6.  Removing has the pages that belong to this kind of installer. A setting can take out its first page, but then it would remove the app without a question.

## How it was checked

*   `src/core/installer.test.ts`: the settings, our three macros, that electron-builder still has a place for each and still has the pages in this order, and that the text has the same
    words as `LICENSE.txt`. All four tests failed without the change, and each of eight single faults made one fail: one-click, the bare `LICENSE`, no first page, all users offered, the
    flag that makes the folder, `deleteAppDataOnUninstall`, no mark, no statement.
*   The installer was built once with `npm run dist:win`, and read without starting it:
    *   Its pages, in this order: ours, the license, the one that is passed over, installing, and the last one. The passed-over page gets "current user" before it could show.
    *   The question and the text of the first page are in it, and fit, by measuring them in three fonts. The license in it is `dist/license-installer.txt`, sign for sign.
    *   In all steps up to the license, the only files that it writes are its own, in the folder for temporary files. The flag that asks Windows for `Programs` is ours there.
        The other flag is only in the page that comes after the license.
    *   It has the same number in the registry as 1.0.0, so it finds one that is installed.
*   `LICENSE.txt` in the zip is `dist/license.txt`, without the mark, and the copy for the installer is not in the packed app.

**Not checked:** nobody has run this installer yet: how the pages look, installing, replacing an installed 1.0.0, removing.
