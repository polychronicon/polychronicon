# The author's decisions on the 41 open choices of the novel view

26 December 2026. The choices are in "Decisions for the author to review" in `HANDOVER-novel-view.md`, 42 numbered
points. Six were settled before (repairs 1, details panel 3, step 5 number 2, step 4 numbers 1, 4 and 5), so 36 were
left. The repairs of 26 December then added five, in "From the six changes of 26 December" in the handover on
`feature/novel-view` (`1e9534f`). That makes 41. "Step 5, 1" below means number 1 of the part "From step 5" there.
Nothing here is built yet.

**Count:** 41 of 41 answered, none put off. 16 ask for a change, 25 stay as they are (15 of those are reports).

## Decided

| Choice | Decision |
|---|---|
| Step 5, 1: putting the paths of a branch in order | **Change.** By dragging, not by clicking. The paths start in order of date, as in the lists. "Add" works at once: a branch needs no confirming, and the list "They go in like this" shows the result. |
| Step 5, 3: what goes when a path is left out | **Change.** Only the scenes up to where the paths meet go. The scenes from the meeting point on stay, also when every path is left out. The novel then goes straight from the scene before the branch to the scene where the paths meet. |
| Step 5, 4: another novel, or a new one, in the window while a novel is open | **Keep.** |
| Step 4, 2: the toolbar in two rows | **Keep** the two rows. **Add:** the app remembers its window size. It always opens at 1440 by 900 now. |
| Step 4, 3: where the novel opens after a link was followed | **Keep** the scene with the link. **Add:** it opens at the exact line that was left, not at the start of the scene. That also goes for coming back from the Timeline or Write, and for opening the app again: the place is saved with the project. |
| Step 5, 6: Shift+click in a list | **Change.** In the Write list, in the list beside the timeline and in the window "Add scenes", Shift+click takes everything in between. Ctrl+click still adds one. Cards on the timeline stay as they are. |
| Step 5, 13: ticking a whole group in "Add scenes" | **Add** a tick box beside each group name. A group by era can also hold Lore, which is then ticked too. |
| Step 5, 12: several selected entries in the Write list | **Change:** dragging them onto a category moves all of them. **Keep:** the menu shows no keys, because Delete and Ctrl+X do nothing to entries in Write. |
| Step 5, 11: scenes without a date or connection | **Change.** They still come last, but in the order in which they were made (`created` in each entry), in the lists, in the novel and in the export. |
| Step 5, 7: the outline around a selected entry in the Write list | **Keep,** also for a single entry. |
| Step 4, 6: a click on a scene in the novel's list | **Keep.** The page goes there, and the focus stays in the list. |
| Step 4, 7: the details panel while the cursor is in a chapter title | **Keep.** It goes on showing the last scene. |
| Step 4, 14: deleting a novel, and choosing another one | **Keep:** after deleting, the first novel by name is shown. **Change:** each novel remembers its own place, with the exact line (see step 4, 3). Now there is one place for the whole project. |
| Step 4, 15: a scene whose file is missing | **Change.** The novel's list shows a grey row "file missing" at its place. It can be taken out of the novel there. |
| Step 4, 9: "Remove chapter" | **Change.** Also in the right-click menu of a chapter title on the page. |
| Step 5, 8: "Add scenes here" | **Change.** Also in the right-click menu of a chapter title on the page. |
| Details panel, 1: what brings the panel back | **Keep.** Moving the cursor with the keys and selecting text do too. |
| Details panel, 2: the current pane in Write | **Keep.** Typing in a pane makes it the current one. |
| Repairs, 6: a paste that arrives while the writer types | **Keep.** The panel shows the pasted entry until the next key or click in the text. |
| Step 5, 10: a click beside the window "Add scenes" | **Keep.** It does nothing. Escape and Cancel close the window without asking. |
| 26 December, 1: a date that is typed when another card is clicked | **Keep:** it goes to its own entry. **Add:** a message with the reason when it does not fit and is dropped. |
| 26 December, 2: what is not an unsaved change | **Change.** Opening tabs, and showing or hiding panels, do not count either, as the view, the novel and the scene already do not. |
| 26 December, 3: the chosen tag type | **Keep.** It stays when the panel shows another entry. |
| 26 December, 4: suggestions that fit equally well | **Keep.** Lore, then Map, then Scene. |
| Repairs, 2: a paste that still waits when its project is closed | **Keep:** it is dropped. **Add:** a message that it was not finished. |
| Step 4, 16: the reading time of an empty text | **Change.** "0 min read", in Write and in the novel. |
| 15 reports, accepted in one go: step 5, 5 and 9; step 4, 8, 10, 11, 12 and 13; repairs 3, 4 and 5; step 6, 1 to 4; 26 December, 5 | **Keep.** Step 4, 8 counts as it is since `344598a`: the cursor goes back for every change, not only for a split. |

The example for step 5, 3: A leads to B1 and C1. B1 leads to B2, and B2 and C1 both lead to D, then E. With both paths
left out, the novel has A, D, E.

## Where the log did not fit the app

*   Step 4, 2: the log says that one row needs about 1,700 pixels in all three views. Worked out from the pictures of the
    user guide: about 1,570 for Novel, 1,710 for Write and 1,770 for the Timeline. With one calendar about 230 less.
*   Step 4, 3: not in the log: the novel opens at the start of the remembered scene, not at the line that was left.
*   Step 5, 11: the log says that they keep the order of their file names, which is by title. A new entry stands at the very
    end until the project is opened again, and only then moves to its place.
*   Step 4, 15: not in the log: the app gives no message about such a scene, and it cannot be taken out of the novel.

Everything was checked by reading the code, up to `35501cb`. The app was not started.

## The 16 changes that follow

Grouped by the files they share. `App.tsx` and `NovelView.tsx` are in several groups, so one chat should build them one after
the other, not several chats at once.

| Group | Changes | Files, besides tests |
|---|---|---|
| A. The window "Add scenes" and the order | 1. Put paths in order by dragging, starting by date, without confirming (step 5, 1). 2. Leave out only the scenes up to where the paths meet (step 5, 3). 3. A tick box for a group (step 5, 13). 4. Scenes without a date or connection in the order in which they were made (step 5, 11). | `src/ui/AddScenes.tsx`, `src/core/order.ts`, `src/ui/styles.css` |
| B. Selecting in lists | 5. Shift+click takes everything in between, in both lists and in the window (step 5, 6). 6. Dragging moves all selected entries to a category (step 5, 12). | `src/ui/WritingView.tsx`, `src/ui/TimelineEntryList.tsx`, `src/ui/AddScenes.tsx`, `src/ui/App.tsx`, perhaps `src/ui/platform.ts` |
| C. The place in the novel | 7. Open at the exact line, saved with the project (step 4, 3). 8. Each novel has its own place (step 4, 14). | `src/core/model.ts`, `src/core/format.ts`, `src/ui/App.tsx`, `src/ui/NovelView.tsx`, `src/ui/editor/NovelEditor.tsx` |
| D. The novel's list and menus | 9. A grey row for a scene with a missing file, which can be taken out (step 4, 15). 10. "Remove chapter" (step 4, 9) and 11. "Add scenes here" (step 5, 8) on a chapter title on the page. | `src/ui/NovelView.tsx`, `src/core/novelDoc.ts`, `src/ui/editor/NovelEditor.tsx`, `src/ui/styles.css` |
| E. Small things | 12. The app remembers its window size (step 4, 2). 13. A message for a date that is dropped (26 December, 1). 14. Tabs and panels are not an unsaved change (26 December, 2). 15. A message for a paste that was not finished (repairs, 2). 16. "0 min read" (step 4, 16). | `electron/main.ts`; `src/ui/App.tsx`, `src/ui/DateEditor.tsx`; `src/ui/NovelView.tsx`, `src/ui/WritingView.tsx` |

What to watch:

*   Change 1: `settle` in `order.ts` holds "Add" back until every branch has an answer. A branch has one from the start now.
*   Change 2: when all paths to a scene are left out, that scene follows the one before the branch. This can give a new
    branch there, as when one of three paths goes on by itself.
*   Change 4: also changes the lists and the Markdown export. `created` has no value in files written by hand: those get the
    moment of opening, so the order among them must still be a fixed one.
*   Change 5: cards on the timeline keep Shift+click as it is. `isAdditive` in `platform.ts` is shared with them.
*   Changes 7 and 8: the place is not an unsaved change, as decided for the scene and in change 14. Text may have changed since,
    so the place can lie past the end. The project format stays 2.
*   Change 12: the window must also open on a screen when the one it was on is gone. Test windows stay out of sight
    (`electron/outOfSight.ts`).
*   The README describes clicking the paths, and Ctrl or Shift+click in lists.

## The user guide

`docs/guide/index.html`, still on a branch of its own (`23a7035`), has five places marked `OPEN`:

| Place | Can it be filled in? |
|---|---|
| Toolbar in two rows | Yes. Two rows stay, and one row in a wide window. |
| One star or three | Yes: three. Built. |
| Where the cursor is after adding | Yes: in the last scene that was added. Built. |
| Which scene opens after a link | Half: the scene with the link is decided. "At the line you left" only after change 7. |
| How paths are put in order | Decided: by dragging. Only after change 1; the picture of the window changes too. |
