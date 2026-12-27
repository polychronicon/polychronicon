# Syncing and closing: three repairs, 26 December 2026

Built on `65849de`. It goes on from `2026-12-26-file-conflicts.md`, where these three faults were
found and left for the author, who chose to have them repaired. Joining the connections of two computers was not chosen.

| Commit | What |
|---|---|
| `0125df0` | A copy in `.trash` before a file that another program changed is written over, and a message |
| `2608d50` | A message about a second `project.json` or `timeline.json` |
| `99ebbaa` | The app never closes by itself while something is not saved. Also the documents, and a repair of the messages (below) |
| The one after it | What says how saving went ends with its project (below, "A fault in the third commit") |

## What was wrong

All seen in the real app, with made-up projects, on the build of `65849de`:

| What happened | What the app did |
|---|---|
| Another program changed `timeline.json`, `project.json` or a novel while the project was open | The next save wrote over it. No copy, no message |
| A second `project.json` or `timeline.json` was in the folder | Nothing was said |
| A save did not come back, and the window was closed | It closed after 8.1 seconds, without a question. The last text was gone |
| The whole page of the app hung | It closed after 11.1 seconds, without a question |
| An editor could not pass its text on | The badge said "Saved", also after Ctrl+S. Closing took 0.1 seconds and asked nothing. The text was gone |
| The same, and then another view was opened | **The whole app went blank.** This was not known before |

## What it does now

| Subject | Where |
|---|---|
| Does a file hold something new? What to say about it | `holdsNews`, `aboutCopied` in `src/core/synced.ts` |
| Compares every file right before it is written or removed. Makes the copy first | `project:write` in `electron/main.ts` |
| Which file names count as a second one, and what to say | `secondOf`, `aboutSecond` in `src/core/synced.ts`, `project:secondFiles` in `main.ts`, `load` in `src/ui/useProject.ts` |
| Messages that stay until OK | `tell` in `src/ui/App.tsx`, `.toast.stay` in `styles.css` |
| The question when saving takes long | `ask`, `saveFirst` in `electron/main.ts` |
| A text that an editor can't pass on | `handOver`, `pass`, `saveAll` in `src/ui/useProject.ts`, `useHandOver` in `src/ui/editor/links.tsx` |

### Before a save

1.  `main.ts` compares each file with the text that the app last read or wrote. This is the check that was there for entries.
2.  A `project.json`, `timeline.json` or novel that holds something new is copied to `.trash` as `… (in the file).json`. If that fails,
    the file is left alone, and the save fails with the reason.
3.  The file is written, and the app says once what happened. From then on the version on disk counts as known, so a save that fails
    and is tried again makes no second copy.

What does **not** count as new:

*   In `project.json`: `view.workspace` (the open view, tabs, panels, the scene of a novel) and `view.pxPerDay` (the zoom). **These two
    are all that is left out.** The place of the axis, the scale, cards that arrange themselves and the calendar that is shown do count.
*   The order of the fields, line ends, spaces, a byte order mark, and the old or the new name of the app.
*   A file that is empty or gone. There is nothing to copy, and the app has the whole text.

A file that is cut off does count, because it can't be read. It is copied as it is.

### A second file

A name counts when it is `project` or `timeline`, then a sign that is no letter or digit, then anything, and `.json`. Then the content
decides: the file must be one of the app, and say something else than the one that is open. So a file with another name after such
a sign is found too, and one of another program is not.

| Program | Name | Source |
|---|---|---|
| Syncthing | `<filename>.sync-conflict-<date>-<time>-<modifiedBy>.<ext>`. The older version gets that name | https://docs.syncthing.net/users/syncing.html |
| Dropbox | The page says that a user's name, the words "conflicted copy" and the date are added. The exact form is **not confirmed**. Tried: `project (Anna’s conflicted copy 2026-12-26).json` | https://help.dropbox.com/files-folders/share/conflicted-copy |
| OneDrive | The page says that the computer's name is added. The exact form is **not confirmed**. Tried: `timeline-LAPTOP.json` | https://support.microsoft.com/en-us/onedrive/duplicate-files-in-onedrive |
| Windows | `timeline - Copy.json`. **Not confirmed**, no source was looked up | |

### Closing

1.  The app asks the page to save. After 8 seconds without an answer it asks: *Keep Waiting*, *Close Without Saving* or *Cancel*. After
    *Keep Waiting* it asks again every 15 seconds.
2.  When the save ends while the question is there, the question goes away by itself. The app then closes, or says that saving failed.
3.  What was typed during a slow save is saved too, before the app closes.
4.  No time counts while the app itself has a question open, about two versions of an entry.
5.  A page that hangs altogether gives the same question, after 11 seconds: 3 for asking whether something is unsaved, and 8 for saving.

### A text that can't be passed on

The other texts are saved first. Then the save fails: *“The gates close” could not be saved: …*. The badge says so, closing asks, and the next
change, Ctrl+S or closing tries again. If the editor goes away, its words go to `.trash` as `… (words only).md`, and a message says so. No text is
known that causes this. The tests make the error.

### A fault in the second commit, repaired in the third

A message that stays until OK also stayed when the project was closed and another one was opened, and then seemed to be about that one. It now goes
away when a project opens. On the start screen it can still be read. The check of the user guide found it.

### A fault in the third commit, repaired in the fourth

The main chat found it. `stuck`, which says that an editor holds a text it can't pass on, stayed on after that project was closed with "Don't
Save". Closing the window from the start screen then never ended: the page hung, and the app asked about a save although no project was
open. A project that was opened after it asked to save changes that were not there.

*   `swap` in `useProject.ts` now puts a project, or none, in the place of the one before, for `load`, `create` and `close`. It ends what belongs
    to the one before: the timer of autosave, `stuck`, `dirty`, `failed`, and the reason on the badge. That reason was older than this
    work: a project that was opened again said "Saved", and the old error when the mouse was on it.
*   The loop that saves before closing only goes on when something was changed since that save began. So `dirty` alone can't keep it going. It also fails
    when a text that was typed during a slow save can't be passed on.

## The small choices, for the author

The author has not seen these.

1.  A message about a copy, a second file, or a text that could not be saved stays until the writer clicks *OK*. That is also so for the older message about a
    deleted entry whose file was changed. Other messages go away by themselves, as before.
2.  One message names all files of one save.
3.  When the last save before closing makes a copy, there is no time to read a message. A system box then says "The project is saved", with the
    message, and the app closes after *OK*.
4.  The message about a second file comes back at each opening, until the file is moved out of the folder, or says the same.
5.  With more than four such files, it names three and says how many more there are.
6.  *Keep Waiting* is the main button, so Enter waits. Esc is *Cancel*.
7.  After *Keep Waiting* the app closes without another click as soon as everything is saved.
8.  The words of a text that can't be written are kept without headings and layout.

## Tests

*   `src/core/synced.test.ts`, 18 tests. A new suite `e2e-sync` with nine parts, a stop in `e2e-layout` (two messages with very long names, at 900 by
    600), and a part `otherfiles` in `docs/guide/check-guide.mjs`.
*   Each protection was broken once, one at a time, and a test noticed each: 15 for the copies, 7 for the second files, 16 for closing and
    the messages. The same for the fourth commit: `startscreen` and `reopened` fail on `99ebbaa`, each with the question that should not come.

## Not checked

*   The real system boxes. The tests put a stand-in in their place, because a real one would come up on the screen. That Electron takes such a box
    away when the save ends (`signal`) is from its documentation.
*   A real network drive that stops answering, and real sync programs. The tests let the write call wait or fail, and write the files themselves.
*   Whether the program really ends while Windows itself holds a file that does not answer.
*   Shutting down Windows during a save that hangs. A Mac, and Linux.

## Found and left

*   **"Close project" in the menu waits without a word while a save hangs.** Nothing is lost, and the window can be closed, which asks.
*   **An error on one file stops the save.** The files after it are not written until it works, and entries come after `project.json` and
    `timeline.json`. The badge says that saving failed.
*   Clicking in and out of an entry can rewrite Markdown that was made by hand in the style of the app, without typing.
*   One scene on the page of a novel that can't be written keeps later typing on that page from being passed on, also in other scenes. Ctrl+Z
    is refused there then.
*   A novel that got another name on the other computer gives two novels.
*   Read in the code, not tried: when two saves wait for each other and a project is closed with "Don't Save", `close` waits for the first one only.
    The second then still writes to the closed project, and can count as known what belongs to it after another one was opened. Older than this work.

## For version history

*   `project:write` is the one place where a project file is written over, and it has the old text at hand there.
*   `Written.copied` and `Written.changed` say what another program did. A version of before such a save is in `.trash`, not in the history.
*   A save before closing can now last as long as the writer wants to wait, and `saveAll` can run more than once for one close.
