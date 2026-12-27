# The installer asks first, and shows the license

27 December 2026, on top of `4dbe406`. The version is still 1.0.0, and nothing was published: the public installer of 1.0.0 does not have this.

## Why

The installer of 1.0.0 is electron-builder's one-click installer: it has no pages, and starts to install when it is opened. The author wants it to ask two things
first: whether the person wants to install, and whether they agree to the license.

**Decided by the author, after the first version of this:** a box to tick for the license, our logo on the pages instead of the standard picture, and the question stays in English.

## What the person sees now

| | 1.0.0 | Now |
|---|---|---|
| 1 | | "Do you want to install Polychronicon 1.0.0?", with Next and Cancel |
| 2 | | The license, with the author's statement on top: a box to tick, and Back, Next and Cancel. The box is not ticked, and Next can't be used until it is. Next then installs |
| 3 | A small window while it installs | A page with a bar while it installs |
| 4 | The app starts by itself | A last page, with a tick for "Run Polychronicon" that is on. The app starts after Finish |
| The picture on the left of the first and last page | | Our logo with its name, also when the app is removed |
| Removing the app | One question, then it is gone | The same kind of window: a first page with Next and Cancel, a bar, a last page |

The same as before: for the current user, in the same folder, without administrator rights, with the same shortcuts and the same entry in the list of apps of Windows. An
installed 1.0.0 is found and replaced. The zip and the Mac build do not change.

## How it is made

*   `nsis` in `package.json`: `oneClick: false` is electron-builder's own installer with pages, and `license` is the text for the license page.
*   `installerSidebar` is the picture, `build/installerSidebar.bmp`. electron-builder uses it for the program that removes the app too, as long as `uninstallerSidebar` is not set.
*   `MUI_LICENSEPAGE_CHECKBOX` in `build/installer.nsh` is the box. It is what the installer program (NSIS) has for this: it blocks the button until the box is ticked
    ("LicenseForceSelection", https://nsis.sourceforge.io/Docs/Chapter4.html). The words beside the box are its own, in the language of Windows.
*   `build/installer.nsh` also has three small macros, for what no setting can do. electron-builder's script has a place for each:
    *   `customWelcomePage`: the first page. There is none without it.
    *   `customInstallMode`: passes over a page that offers to install for all users.
    *   `customHeader`: see "Nothing before the license" below.
*   `scripts/licenses.mjs` makes `dist/license-installer.txt` before each packing, from the same text as `LICENSE.txt` in the packed app. The words are the same. What differs:
    *   **A mark at the start (UTF-8 BOM).** Without it the installer shows `licensorâ€™s` for `licensor’s`: tried with a small installer of each kind, and the text read back
        from it. For one license file electron-builder does not add the mark itself.
    *   Each paragraph is one line. The page is about 430 pixels wide, and half of the lines in `LICENSE` are wider, so they would break in odd places.
    *   The dividing line is shorter, for the same reason.

## The picture

*   `npm run icons` makes it from `build/logo-with-name.svg`, which the start screen shows too, at the same size: 135 pixels wide. No shape or colour is changed. The background is the
    dark colour of `logo-on-dark.svg`, because the letters are light. The script draws in a window that is never shown.
*   It is exactly 164 × 314, a BMP with 24 bits. **A larger one would not be sharper.** The installer does not tell Windows that it can adapt to the screen, so at 125% or 150% Windows
    enlarges its whole window like a photo, and the picture and the text get equally soft. The logo and its name can still be read well then: looked at in a drawing of the page at
    100%, 125% and 150%, not in the installer itself.
*   `ManifestDPIAware true` in `build/installer.nsh` would make the text sharp there, and then a larger picture could help too. Not done: it changes how every page is laid out, and can only be
    judged by opening the installer on such a screen.

## Nothing before the license

*   The pages stand in this order in the script: question, license, (all users), installing. Cancel, or closing the window, ends the installer on both of the first two.
*   To find out where to install, electron-builder's script asks Windows for the folder `%LOCALAPPDATA%\Programs`, before the first page, and with a flag that makes this folder
    when it is not there. So an empty folder could stay behind after Cancel. `customHeader` changes the flag to one that only asks for the place. Installing makes the folder.
*   What stays, as in every installer of this kind: while its window is open, it keeps a few small files of its own in the folder for temporary files, and it removes them when it closes.
*   **Two ways past the questions, both only for who types them on purpose:** with `/S` the installer shows no pages at all, as 1.0.0 did. With `/D=<folder>` that folder is made at the
    start. With `/allusers` the pages come, and then Windows asks for an administrator; 1.0.0 did not have this one.

## Small choices, not seen by the author yet

1.  No page that offers "for all users". Without `customInstallMode` it comes between the license and installing, with "Only for me" chosen.
2.  The button on the license page is "Next", in the language of Windows, and it starts the installation. The first page says so. "Install" would be clearer, but the line above the box, which
    NSIS has in every language, says "Click Next to continue", so then that line would have to be ours, and in English.
3.  The logo stands a little above the middle of the picture, with nothing else on it.
4.  The first page asks to save and close Polychronicon when it is open. The installer still ends an open app after one more question, as before.
5.  Removing has the pages that belong to this kind of installer. A setting can take out its first page, but then it would remove the app without a question.

## How it was checked

*   `src/core/installer.test.ts`: the settings, our three macros, that electron-builder still has a place for each and still has the pages in this order, and that the text has the same
    words as `LICENSE.txt`. Also the box, what the first page says about it, and the size and the colours of the picture. All six tests failed without the change, and each of twelve single
    faults made one fail: one-click, the bare `LICENSE`, no first page, all users offered, the flag that makes the folder, `deleteAppDataOnUninstall`, no mark, no statement, no box, the old
    words on the first page, no setting for the picture, the standard picture.
*   The installer was built with `npm run dist:win`, and read without starting it:
    *   The license page is the one with a box, which has to be ticked and is not ticked at first, and its button is "Next". In the first version it was the one without, with "I Agree".
    *   The picture in the installer, and the one in the program that removes the app, are `build/installerSidebar.bmp`, byte for byte.
    *   Its pages, in this order: ours, the license, the one that is passed over, installing, and the last one. The passed-over page gets "current user" before it could show.
    *   The question and the text of the first page are in it, and fit, by measuring them in three fonts. The license in it is `dist/license-installer.txt`, sign for sign.
    *   In all steps up to the license, the only files that it writes are its own, in the folder for temporary files. The flag that asks Windows for `Programs` is ours there.
        The other flag is only in the page that comes after the license.
    *   It has the same number in the registry as 1.0.0, so it finds one that is installed.
*   `LICENSE.txt` in the zip is `dist/license.txt`, without the mark, and the copy for the installer is not in the packed app.

**Not checked:** nobody has run this installer yet: how the pages look, also on a screen with 125% or 150%, installing, replacing an installed 1.0.0, removing.
