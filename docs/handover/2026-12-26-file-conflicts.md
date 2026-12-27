# Two versions of one entry, 26 December 2026

Built on `09e0272`. It goes on from `2026-12-26-empty-file.md`, where this was found and left for the author, who decided: show the
versions beside each other and let the writer choose.

## What was wrong

All seen in the real app, with made-up projects, on the build from before this change:

| What happened | What the app did |
|---|---|
| Syncthing left a second file (`….sync-conflict-….md`) | Opening was enough: the older text was written over the newer one, which was gone for good |
| Dropbox, OneDrive or Windows left one (`… (… conflicted copy …).md`, `…-LAPTOP.md`, `… - Copy.md`) | Both files stayed, and nothing was said |
| A file changed on disk while the project was open, and the entry was changed in the app | The text of the other computer was overwritten. No copy |
| A file name differed from the app's own in capitals only | The file went to `.trash`, and the entry was gone |
| A file started with a byte order mark | An "Untitled" was shown, and the file went to `.trash` |

## What it does now

| Subject | Where |
|---|---|
| Finds the entries with more than one version, and says which file is which | `findVersions`, `findConflicts` in `src/core/format.ts` |
| Opens the project with the answers. Stops with an error when one is missing | `openProject` in `src/core/format.ts` |
| What differs apart from the text, the dates, and what an answer does | `src/core/conflicts.ts` |
| Marks the differences in the text. Own code, no new dependency | `src/core/diff.ts` |
| The window | `src/ui/Conflicts.tsx`, the block "choosing between versions of an entry" in `styles.css` |
| Compares each entry file with what the app last read or wrote, right before it is written or removed | `project:write` in `electron/main.ts` |
| Asks, takes over the answer, saves again | `settleChanged`, `saveAll` in `src/ui/useProject.ts` |
| What to ask about files that changed on disk | `findChanged` in `src/core/format.ts` |
| The page of a novel takes over the chosen text, as one step that Ctrl+Z on the page takes back | `renewScenes` in `novelDoc.ts`, `useReplaced` in `links.tsx` |
| The app does not close by itself while it waits for an answer | `waitForMe` in `api.ts`, `ask` in `electron/main.ts` |
| Capitals and the byte order mark | `openProject` (`nameOf`), `withoutMark` in `src/core/format.ts` |

### At opening

Nothing is written, moved or removed before the last question is answered. "Cancel", Esc and closing the app leave every file as it
was, also after some answers. After the answers the app saves at once, whatever autosave says.

### Before a save

1.  `main.ts` reads the file right before it writes over it or removes it. If its text is not the one that the app knows, the file is
    left alone and reported. The rest of the save goes on.
2.  Both texts go to `.trash`, as `… (in the app).md` and `… (in the file).md`.
3.  The window comes up. No key can answer it, except Tab and then Enter or Space on a button.
4.  The answer is a normal change with its own undo step. Then the app saves again. A file that changed once more is asked about again.

There is still a gap of less than a millisecond between reading a file and writing it. Without a lock that every sync program
respects, it can't be closed.

### After an unexpected error

The first version of this work (`1a8c200`) had a fault that the main chat found: after one error while a save was prepared, nothing was
saved any more until the project was opened again, and the badge only said "Unsaved". `writeNow` kept the failed save as the one that is
still running, and every later save waited for it and failed with it. Now:

| An error | What happens |
|---|---|
| While a save is prepared, written or settled | `writeNow` ends it: the badge says "Save failed" with the reason, and the next change, Ctrl+S or closing tries again. Before `1a8c200` such an error gave no message |
| While the window with the versions is drawn | Only that window goes away (`Conflicts` in `Conflicts.tsx` catches it). Before a save: "Save failed", the file is left alone, and it is asked again at the next save. At opening: a message, and the project stays closed. In `1a8c200` the whole app would have gone blank, and could not be closed |
| That takes the whole app off the screen while it asks, or before it asks | The question ends without an answer, so the app can be closed. It says that not all is saved, and both texts are in `.trash` |

What waits for a save, after such an error: `close` leaves the project open with a message; `create` and `load` leave it open with "Save
failed"; at closing the app, it asks, and says so when saving fails again. "Don't Save" closes. In `1a8c200` it did not.

**Found, and left as they were: two ways in which the app closes without a word while something is not saved.** Both were tried in the
real app, and both are the same in `09e0272`.

1.  **A save that never comes back.** The app waits 8 seconds for a save before it closes, and then closes. What was typed last is gone.
    It can happen when the project is on a network folder or a drive that stops answering. The repair would be small: ask, as after a
    save that failed.
2.  **An editor that can't hand over its text** (an error in `docToMarkdown`). `handOver` in `useProject.ts` only writes the error to the
    log, so that the other editors are still saved. The project does not know that something changed: the badge says "Saved", and that
    text is gone after closing. More typing tries again. No text is known that causes it; the trial made the error. A repair would let
    `handOver` say that an editor failed, and make the save fail with that reason after the rest is saved.

### Speed

| | Before | Now |
|---|---|---|
| Opening 1,000 entries of 300 words, in the real app (middle of 8, measured twice) | 229 and 228 ms | 226 and 230 ms |
| Two versions of 10,000 words, from the click to the window | – | under 300 ms, and the window never stood still for more than 40 ms |

The slowest text that was tried in the unit tests, one paragraph of 10,000 words in another order, took 84 ms.

## The small choices, for the author

The author has not seen these.

**What is a question, and what is not**

1.  Files that say the same are no question. The dates in the file, the line ends, the order of the tags and another way to write the
    same Markdown do not count. The extra file goes to `.trash` at the next save, or at closing.
2.  A file with only a title, tags or other details counts as a version too, because somebody made it. An "Untitled" with nothing in it
    does not, and goes to `.trash` as before.
3.  A file that is empty or cut off when the app wants to save: the text of the app goes over it, without a question. There is no text in
    it, and the app has the whole one.
4.  An entry that was deleted in the app, while its file changed on disk: no window, because there is nothing left to compare. The
    changed file goes to `.trash`, and a message says so.
5.  A file that changed on disk, of an entry that is not changed in the app: nothing is asked, and nothing is written. The app shows the
    new text the next time the project is opened.
6.  A project that can't be opened, for example because of a damaged `project.json`, says that before it asks anything.

**The window**

7.  Version 1 is the file with the app's own name for the entry. If there is none, it is the newest one. While the project is open, it is
    the version in the app.
8.  The dates are those that the app wrote in the files. If a file has none, or two are the same, which happens when a text is changed
    in another program, the dates of Windows count for all of them. If two are equally new, none is called "newer".
9.  With three versions or more, the writer can keep one or all. Two out of three is not possible: keep all, and delete one.
10. Three or more equal paragraphs in a row are folded up, with a button that shows them.
11. No button is the main one, and none has the focus. Esc is "Cancel" at opening, and does nothing before a save.
12. There is no "Cancel" before a save. The app can't go on without an answer, and "Keep version 1" is the same as going on.
13. A file whose header can't be read is shown with all of its text, the header too.

**What an answer does**

14. An answer is a change by the writer. So a project from version 0.8 or older gets the new name then, and can't be opened with those versions any
    more. "Cancel" leaves it as it was.
15. "Keep both" before a save leaves the text of the app where it is, and the one on disk becomes the new entry. The new entry has no
    connections, no place by hand, and is in no novel. A third version is called "(copy 2)".
16. Tags that point at the entry follow the title of the version that is kept, as they do after a new title.
17. Before a save, both texts go to `.trash` before the writer answers, so the version that is kept is there too. It costs a file, and nothing
    is lost if the computer stops meanwhile.
18. A scene that was taken off the page of a novel, and comes back there with Ctrl+Z after such an answer, can bring its older text back.
    The other one is in `.trash`.
19. A name in other capitals stays as it is on disk. This is also so for the files of novels.
20. A byte order mark that another program put in a file is taken out at the next save.

## The other files of a project

Looked at in the real app, and not changed. **The author has to choose.**

| What a sync does | What the app does |
|---|---|
| Leaves a second `project.json` or `timeline.json` | Never reads it, and says nothing. The changes of the other computer (connections, places by hand, calendars, tag types) don't show. The file stays |
| Leaves a second file of a novel | Shows two novels with the same name. The second one gets an id and a file of its own, and its old file goes to `.trash`. Nothing is lost |
| Changes `timeline.json` while the project is open | The next change to a connection or a place writes over it. **The connections made on the other computer are gone, without a copy** |
| Changes `project.json` while the project is open | Opening a tab is enough to write over it. **The other computer's calendars, tag types and project name are gone, without a copy** |
| Changes the file of a novel while the project is open | The next change to that novel writes over it, **without a copy**. The texts are safe, because they are in the entries |

Options:

1.  **A copy in `.trash` before the app writes over one of these, and a message (recommended first).** Small: the check is there already, and only
    looks at entries. For `project.json` it should leave out what only says which tabs are open, or there would be a copy nearly every time.
2.  **A message at opening when there is a second `project.json` or `timeline.json`,** with the name of the file. Also small. The writer then
    compares them by hand, which is hard to do for these files.
3.  **Put the connections of both together.** A connection has an id, so most of it can go by itself. What was deleted on one computer comes
    back, unless the writer is asked. This is a feature of its own.
4.  **The same window for these files.** Not advised: "version 1 or 2" says little about a list of connections.

## Tests

*   Unit tests: `conflicts.test.ts`, `diff.test.ts`, and "renew" in `novelDoc.test.ts`. In all 428 now.
*   `e2e-visibility` steps 10 and 11: the four kinds of names, three files, only details, Cancel, closing the app, an old project, capitals,
    the byte order mark. `e2e-closing` step 9: a change on disk with autosave, Ctrl+S, a new title, deleting, a save that stops halfway,
    closing after more than 8 seconds, and the app killed during the question. Step 10: an error while a save is prepared, while the window
    is drawn, and one that takes the app off the screen. `e2e-novel`, part `versions`. `e2e-layout`: three stops at 900 by 600.
*   Two tests in `emptyFile.test.ts` had the old rule for two files with text. One was changed, one was taken out.
*   **Broken one at a time, to see that a test fails:** 29 protections in the core, 21 in saving and the window, and 6 for errors. Seven were missed at first:
    five got a test, and the steps for "a save that stops halfway" and "the app is not on the screen" were made to reach what they test.
*   To kill the app in a test, use its own process number. `app.process()` is the shell that started it: two test windows stayed behind, out
    of sight, until that was found.

## Not checked

*   No sync program was run. The names of the files come from their makers' pages, see `2026-12-26-empty-file.md`.
*   A Mac or Linux, a slower computer, a folder on a network.
*   A file that the sync program holds locked at the moment of a save. The app then says "Save failed", as before, and saves at the next change or with Ctrl+S.
*   A screen reader.
