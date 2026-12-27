# Scroll bars, wrapping and the logo (26 December 2026)

Built on `86c963e` (the sixteen changes). The author asked for three things: scroll bars in
the style of the app, wrapping instead of scrolling sideways wherever possible, and the logo in the app. The project format
stays 2, and nothing in a file is written in another way.

## What was built, and where

| Part | What the writer sees | Where | Checks |
|---|---|---|---|
| Scroll bars | One thin dark bar for everything that scrolls, lighter under the mouse. | `::-webkit-scrollbar` in `styles.css` | `e2e-layout`: every bar is 12 pixels |
| Tabs | They go on in a second row. Closing, the right-click menu and dragging work in every row. | `.pane-tabs`, `.tab` | `e2e-layout`, its own step |
| Long words | A word or web address that is longer than its line goes on below, in the text, lists, panel, cards, menus and messages. | `overflow-wrap` on `body` | the tour in `e2e-layout` |
| Long titles | The field of a title shows all of it: above the text, in the panel, on a card that stays open, and the name of the project. | `TitleField.tsx` | `e2e-layout`, its own step |
| Calendar window | Under 1416 pixels the four columns go below each other, and the window scrolls as one. | `@media` in `styles.css` | the tour |
| Small window | The settings, menus and colours stay inside it. The line under a text goes on in a second line. The margins beside a text shrink in a narrow pane. | `styles.css`, `Popover` in `FormatBar.tsx`, `Relationships.tsx` | the tour |
| Logo | The icon of the program, the window and the taskbar, and the book beside the name on the start screen. | `build/`, `scripts/make-icons.mjs`, `scripts/build-electron.mjs`, `createWindow` in `electron/main.ts`, `index.html`, `Welcome` in `App.tsx` | `e2e-layout`, first step |

**The tour** goes through 60 views and windows at 900 by 600, and two sections of the calendar window in its four columns, with
titles of 150 letters and words of up to 200. It fails when something other than the timeline can scroll sideways, is cut off
without "…", or sticks out of its box or the window. It also fails when a short word is broken, when a short text does not fit in
its field, and when a tick box, dot, arrow or cross gets smaller in a full row. `E2E_SIZE=1440x900` takes another size,
`E2E_SHOTS=<folder>` keeps a picture of every stop, and `E2E_LIST=1` lists everything instead of stopping.

**The icon files** come from two drawings that the author approved: `build/logo.svg` for 32 pixels and more, `build/logo-small.svg`
for 24 and less. Change no shape or colour. `npm run icons` makes the rest: `icon.ico` (nine sizes, each drawn at its own size),
`icon.icns` (Mac) and `logo-book.svg` (the book without the dark square). electron-builder finds the first two in `build/` by
their names. The window takes `dist-electron/icon.ico`, which the build copies there, and `dist-electron/**` is in a packed app.

## Small choices, not seen by the author yet

**Scroll bars**

1.  12 pixels wide, of which 6 are seen; it was 15. At least 40 long. No arrow buttons at the ends, and no visible track.
2.  On a Mac the bar then always shows where something scrolls, instead of only while scrolling.

**Wrapping**

3.  The rows of tabs take at most 40% of a pane. With more tabs, the rows scroll up and down.
4.  A title is still one line of text: Enter goes to the text, and a line break in pasted text becomes a space. In a title of
    several lines the down arrow goes to the end of the title first, and then to the text.
5.  In a narrow window the calendars and the sections stand in rows at the top, and the preview of the year at the bottom.
6.  In the comparison of two calendars, the name of a month beside its line has at most 170 pixels, and then "…".
7.  A tag has less round corners, because a long one takes several lines.
8.  A menu is at most 420 pixels wide.
9.  In the calendar window the table gets its room first, and then the preview of the year: that has two months beside each
    other from about 1470 pixels on. The name of a month has at least 100 pixels; it had 66 or less, and lost its last letters.
10. In the calendar window, choices such as "How they relate" and "Each month" stay on one line when there is room.
11. Ticks are amber everywhere. They were blue in "Add scenes" and in the list beside the timeline.

**Logo**

12. On the start screen the book is 48 pixels high, and the name stands 14 pixels beside it. The toolbar shows only the name, as
    before.
13. On a Mac the dark square fills the whole icon. Icons from Apple keep an empty edge around theirs, but that would change the
    drawing.

## What stays as it was

*   The timeline goes sideways: that is going through time. Titles in tabs, on cards, in the list beside the timeline and in the
    list for choosing an entry still end in "…".
*   A field of one line, such as the name of a calendar or a month, shows as much of a long name as fits. So does a closed
    list to choose from; open, it shows more. A field cannot wrap. Only titles got the other kind of field.
*   Two panes at 900 by 600, with the list and the details open, leave one or two words on a line.

## Repaired afterwards

The rule that lets fields give way in a row (`min-width: 0` on `input, select, textarea`) also shrank tick boxes and round buttons:
two in the settings, one in the calendar window. The main chat saw it in a picture. They are excepted now, and the tour measures
every tick box. No dot, arrow or cross gave way. Compared with the version before, no other field became too narrow, apart from
the lists in the tables of the calendar window, which have a least width now.

**An error box on the main screen.** Started without `E2E_BASE`, a suite used `/tmp/…`, which has no drive letter on Windows. The
app stopped at once, before a test was protected, and Electron showed its own error box, in front, for as long as the test waited.

*   The protection is now the first thing that runs, with the handling of errors first in it. An error at the start, also while
    the window is made, goes to the console, and the app ends with code 1. After the start this also holds for a promise that
    fails in the main process: it was only a warning before.
*   Every suite takes its folder from `scripts/testFolder.mjs`: `E2E_BASE`, or `chronicle-e2e/<suite>` in the system's temp folder,
    the same as `run-suites.sh`. Two runs at the same time need a `TEMP` of their own, as before.
*   The same file stops a suite when there is no build, or when it is started from another folder. Electron shows a box then
    before any code of Chronicle runs.
*   The first step of `e2e` starts the app with a folder that is not valid, and once with a page that can't load. It catches
    the box before the app runs, so nothing comes up if it fails. It failed on the old code, and on three parts broken on purpose.

## Good to know

*   **An element with a `scrollbar-width` or `scrollbar-color` of its own gets the light bar of the system back.** Use neither.
*   Code blocks wrapped already, through TipTap's own style. The file keeps the lines as they are; `e2e-layout` compares them.
*   The rule for long words was turned around afterwards, because it broke short words in menus: `2026-12-26-menu-words.md`.
*   In a test window, Ctrl+V in an ordinary field takes the real clipboard of the computer. Only the app's own copy and paste
    has a clipboard of its own there (`outOfSight.ts`). Use `keyboard.insertText`.
*   A picture by Playwright writes a `style` on every field while it is taken. A rule with `:not([style])` then shows something else
    than the app does.
*   In a script for Electron, `await app.whenReady()` at the top level never ends: Electron waits for the script to be read first.
*   A project with files that were made by hand is saved once in the app's own form, so its badge says "Unsaved" for a moment.
    That is no fault.

## How it was checked

*   The checks failed on the code without the change. After that, 19 parts were broken one at a time, and every one was noticed.
    Two gaps came out of that and were closed: the down arrow in a title, and code that does not wrap.
*   For the repair, five more: the rule for tick boxes, the room for names, for lists and for the table, and a dot put in a full
    row. All were noticed. Without its `flex: none`, the dot in the tag types stays as it is, because its row has room.
*   No test looks at the colour of the ticks, or at the choices in the calendar window that stay on one line.
*   Scroll bars on a novel of 150,000 words: typing and scrolling take as long as with the old bars.
*   With ordinary short titles the views look as before, apart from 1 to 3 pixels in height.
*   Every icon size was looked at as a picture. Windows itself was asked which icon a hidden test window has: the small drawing at
    20 pixels for the title bar, the other at 40 for the taskbar. electron-builder's own search finds both icon files.
*   At the end the build, 272 unit tests and all ten suites, with the recorder of windows beside them.

**Not checked**

*   The button in the taskbar itself: a test window has none.
*   A packed app and its installer: none was built. A Mac: the `.icns` file was only read back on Windows.
*   The scroll bar in a list that folds out (the lists to choose from). It got the dark style, but such a list cannot be opened
    in a test window.
*   Real hands on the bars and tabs, and a screen with another enlargement than 125%.

## The user guide

`docs/guide` was still on a branch of its own, and was not touched. What it has to change:

*   **Pictures:** every one that shows a scroll bar, and the start screen, which has the logo now.
*   "Tabs. A pane can hold several entries": they go on in a second row.
*   The calendar window in a narrow window: the columns stand below each other.
*   Pictures of long titles: they show in full in the panel and above the text.
