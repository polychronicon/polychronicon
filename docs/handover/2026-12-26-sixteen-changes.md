# The sixteen changes, and three menu faults (26 December 2026)

Built on `76fdd32`. What was asked: `2026-12-26-decisions.md`. The project
format stays 2.

## What was built, and where

| Group | What the writer sees | Where | Checks |
|---|---|---|---|
| A, 1 to 4: adding scenes | All questions about paths show at once. Paths start by date and are dragged into order, without confirming. The scenes from where paths meet stay, also when all paths are left out. A box beside each group. | `settle` in `order.ts`, `AddScenes.tsx` | `order.test.ts`; `e2e-novel` part `adding` |
| B, 5 and 6: lists | Shift+click takes everything in between. Dragging moves all selected entries. Without a date or connection: in the order in which they were made. | `src/ui/range.ts`, `TimelineEntryList.tsx`, `WritingView.tsx`, `timelineOrder` in `order.ts`, `clipboard.ts` | `range.test.ts`, `order.test.ts`; parts `lists` and `order` |
| C, 7 and 8: place | Each novel opens at the line where the cursor was, also after a restart. | `places` in `model.ts`, `withPlaces` in `format.ts`, `placeOf` and `cursorAt` in `novelDoc.ts`, `keepPlace` in `App.tsx`, `onPlace` in `NovelEditor.tsx` | `novelDoc.test.ts`, `format.test.ts`; part `place`; `e2e-closing` step 6b |
| D, 9 to 11: novel | A grey row for a scene with a missing file. "Add scenes here" and "Remove chapter" in the menu on a chapter title. | `moveItem` and `takeOut` in `novelDoc.ts`, `NovelView.tsx`, `moreItems` in `NovelEditor.tsx` | `novelDoc.test.ts`; part `missing` |
| E, 12: window | The window opens at the size and place it had. | `src/core/windowPlace.ts`, `rememberWindow` in `electron/main.ts` | `windowPlace.test.ts`; opening it for real was checked by hand, see below |
| E, 13: dates | A date that does not fit and is left behind gives a message with the reason. | `onDropped` in `DateEditor.tsx` | `e2e-links` step 5d |
| E, 14: unsaved | Tabs, panes and panels do not make the badge say "Unsaved", and closing does not ask about them. | `scheduleSave(quiet)` in `useProject.ts`, `setWs` and `openEntry` in `App.tsx` | `e2e-closing` step 6c |
| E, 15: paste | A paste whose project was closed gives a message. | `paste` in `App.tsx` | `e2e-closing` |
| E, 16: reading time | An empty text says "0 min read". | `minutesToRead` in `markdown.ts` | `markdown.test.ts`, `e2e-writing`, part `missing` |
| Menu faults | See `2026-12-26-menu-highlight.md`. | `ContextMenu.tsx`, `links.tsx` | part `menus` |

## Small choices, not seen by the author yet

Nobody asked the author about these. Each can be changed by itself, in the place that the table names.

**Adding scenes**

1.  An undated first scene of a path counts with the date before it. Paths with the same date keep the order of the list.
2.  The arrow keys move a path too, one place at a time and past paths that are left out. A path that is left out keeps its
    place in the question. A path that appears later comes last once the writer has dragged.
3.  When all paths are left out, the scene where they meet follows the scene before the branch. Beside a path that goes on
    by itself it becomes a path too, and can be left out there.
4.  A scene that the scene before the branch also leads to directly stays.
5.  The count of a path goes down when something inside it is left out.
6.  The box beside a group ticks what is shown: with a search only that, also Lore, not what is in the novel already. When
    it is partly ticked, a click ticks the rest.

**Lists**

7.  "In the order in which they were made" is for entries with no date at all, their own or through a connection. Scenes
    with the same date keep the order they had.
8.  Files made by hand without a time get the moment of opening, 1 ms apart. Pasted copies are 1 ms apart too.
9.  Shift+click replaces the selection and Ctrl+Shift+click adds to it. Only rows that are shown count. In the window for
    adding scenes, everything in between gets the state of the box that was clicked.
10. While several are dragged, only the row under the mouse is drawn. Dropped on a pane, only that one opens.

**Place in a novel**

11. The place is the cursor, not what was scrolled to without a click. The line is brought into view, not to the same height
    on the screen. If the text was changed elsewhere, the place can shift inside that scene.
12. The place is written at a change of scene, a save, leaving and closing. After a crash it is that of the last save.
13. The place of a scene that is gone is dropped.

**Missing files, chapters**

14. The grey row can be dragged too. A click on it does nothing, and its menu has only "Take out of novel". Moving a scene
    no longer takes the grey rows after it along.

**Small things**

15. The window: also whether it was maximised, not full screen. A window that is half outside is moved onto the screen that
    showed most of it. If its screen is gone, it opens in the middle of the main screen with its own size, or smaller when
    that does not fit. The first time it opens at 1440 by 900 as before.
16. The message about a date comes whenever the refused fields are cleared: at another entry, a closed panel, an added tag.
    It does not come while the panel itself shows the reason, or when the entry was deleted.
17. Also no unsaved change: grouping the list, folded groups, and the list beside the timeline. Zoom, scale and axis of the
    timeline still are, as before. With autosave on, all of it is written as before, without "Unsaved" showing.
18. The message about a paste names the project that was closed.

**Menus**

19. ArrowUp on the first row goes to the last one, and the other way round, as before. The list for a link stops at its
    ends, as before.
20. In the list for a link only the chosen row is lit. Before, the row under the mouse was lit as well.

## Good to know

*   On a screen that enlarges (125%, for example), Windows makes a window a few pixels larger than it was asked to be. Without
    `toRemember` in `windowPlace.ts` the window would grow at every start. A window that nobody touched is remembered as it
    was given.
*   `window.json` is written when the window closes. A file that cannot be read counts as none.
*   After a click on a scene in the novel's list, the page has no focus. If the writer then goes to the page with Tab, the
    cursor is shown, and types, where it was before the click. As before; not changed here.
*   When the file of an entry is missing, opening the project drops its connections, as in the version before. When the file
    comes back, the scene is back in the novel but its connections are not. Not changed here.

## How it was checked

*   Each check failed first on the code without the change. After that, protections were broken one at a time, and a check
    noticed each one.
*   A project saved by the version before (`76fdd32`) was opened: the only difference afterwards is the place, in
    `project.json`. The version before still opens the result.
*   The real opening and closing of the window, with a copy of the app whose window was never shown: screens with and without
    enlargement, maximised, a screen that is gone, larger than the screen, a broken file, and five starts in a row.

**The last run, on the finished app:** the build, 272 unit tests, and all nine suites in one call of `run-suites.sh`. All
passed. `watch-windows.ps1` looked 17,182 times and never saw a test window on a screen, in front or in the taskbar.
After that, the whole of `e2e-novel` passed three times at once.

The run before it failed once, in step 31 of `e2e-novel`: a new check, which pressed a key within 20 ms after the page got
the focus. An older check, for undo after pasting, failed once with three runs at the same time: `cursorAfter` did not wait
for the editor. Both were faults in the checks, found and repaired. The app was not changed for them.

**Not checked**

*   The window as the writer sees it: a test may not show one. So a visible window that is maximised or snapped to a side of the
    screen was not tried, nor was pulling out a screen while the app runs.
*   A Mac. Selecting with Cmd instead of Ctrl is in the code, but nobody has tried it.

## The user guide

`docs/guide` was still on a branch of its own, and was not touched. What it has to change:

*   The order of paths: by dragging or with the arrow keys, starting by date, without confirming. All questions show at once,
    and the paths have no numbers. **The picture of that window changes.**
*   The scenes from where paths meet stay. The box beside a group.
*   After a link: the scene with the link, "at the line you left". Each novel remembers its own place.
*   Shift+click takes everything in between, Ctrl+Shift+click adds. Several entries can be dragged to a category.
*   Entries without a date or connection: in the order in which they were made.
*   The grey row for a missing file. The menu on a chapter title.
*   The window opens as it was left. Tabs and panels are not an unsaved change.
*   The messages for a dropped date and an unfinished paste. "0 min read" for an empty text.
