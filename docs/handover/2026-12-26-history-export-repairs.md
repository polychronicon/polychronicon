# Repairs after the check of version history and exporting

26 December 2026, on top of `138f49a`. It goes with `2026-12-26-version-history.md` and
`2026-12-26-export.md`. The check in the real app found two faults; three more of the same kind came up during the work.

## What was wrong

| What happened | Cause |
|---|---|
| One save ran, one waited, something more was typed, and the project was closed with "Don't Save". What was typed last was written after all. The project that was opened next got a first version although nothing was changed in it, and later a question about a file "changed outside" | `close` waited for the first save only. The second one began after that, took what was there by then, and ended when the next project was open. It then wrote down its own files as known files of that project |
| The same when the window was closed, only the other way round: "Don't Save" ended the app in the middle of a save, and what had been saved with Ctrl+S was gone. **Found on the way** | `main.ts` did not wait for a save that was running |
| A project took long to open, another one was opened meanwhile, and something was written in it. Then the first one came in its place, and the last text was gone. **Found on the way** | `load` did not look whether another project was open by then |
| In a Markdown file, links to two entries with the same title both led to the first | Programs that show Markdown number equal headings, and the links did not. An underscore or a separate accent in a title was left out of the link too, so that it led nowhere |

Also **found on the way**: "Close project" with "Save" lost what was typed during its last save (`normalclose`). Closing the window did not.

## How it works now (`src/ui/useProject.ts`)

*   `Open` is a project from opening to closing. A save gets it at the start (`mine`), and looks after each wait whether it is still the open one. If not,
    it stops, and changes nothing: no known files, no badge, no message, no version.
*   **While the box with "Don't Save" is open, a save writes what was there when it was asked for** (`mine.asked`). A person needs a second to answer, and
    a save that waited can begin in that time. The project is `held` then, from the box (`mine.boxes`) until "Cancel" or until it is closed. Without a box, a
    save that waited writes the newest text, as before.
*   Autosave waits while the project is `held`. When its time came then, it saves at once after "Cancel" (`goOn`).
*   `close` asks by itself now, so that it knows when the box is open. Before, `App.tsx` did.
*   `leave` is "Don't Save": the saves that were asked for end, and nothing else begins. `saveEverything` is a normal close.
*   The window tells the page which of the two it is (`app:flush` with `all`), and waits for both. The question after 8 seconds is there for both. When the
    window stays open after all, it says so (`app:stays-open`), and "Don't Save" no longer counts: later text can be saved as before.
*   `chosen` counts the projects that were chosen on the start screen. Only the last one opens.

In a Markdown file, `anchorsOf` in `src/core/book.ts` goes through all headings, also those in a text and the name of a novel. `headingAnchors` in
`src/core/links.ts` gives the second one with the same words `-1`, the third one `-2`, and passes over a number that a title has already. The rule is
described at https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax .

## Small choices, for the author

1.  **After "Don't Save", what was there at the last Ctrl+S is saved, also when that save still had to begin.** The box says that only the changes since
    the last save are lost. The other way, to drop a save that has not begun, would lose a text for which Ctrl+S was pressed, without a word.
2.  When such a save goes wrong, the project stays open, and a message says why: *The last save did not work, so the project was left open: …. Choose "Don't
    Save" again to close it without that.* **It stays open only once.** When the badge already said "Save failed" before the box, the writer knows, and
    "Don't Save" closes the project, with a message on the start screen. Without that, a drive that is gone could keep the writer in the project for ever.
    When the window is closed, the app asks, as with any save that fails.
3.  When such a save finds an entry that another program changed, nothing is asked at that moment. The file stays as the other program made it, both texts are
    in `.trash`, and the project stays open as in 2, with the name of the entry. The next save asks which version to keep.
4.  "Don't Save" at closing the window waits for a save that runs. With a drive that does not answer, the known question comes after 8 seconds.
5.  When two projects are chosen shortly after each other, the last one opens.

## Tests

*   `src/core/book.test.ts`: three more. Seven protections were broken one at a time, and a test noticed each.
*   `scripts/e2e-sync.mjs`: seven more parts, `dontsave`, `dontsavewindow`, `dontsavefails`, `normalclose`, `cancelled`, `newest`, `chosen`. All but `newest` were run on
    the build before the repair, and fail there; `newest` holds what was right before. 43 protections were broken one at a time, each in a build of its own,
    and a part noticed each.
*   **No test fails without two of the checks in `settleChanged`** (is this project still open, after the copies and after the answer). No way was found to get
    there: the project stays open as long as that runs. They are there in case that changes.
*   When `e2e-sync` ended, it stopped every app that it had started by its number, also those that had ended long before. Windows gives such a number to another
    program, so it could stop that one. Now an app that has ended goes out of the list. `e2e-export` and `e2e-history` do the same with their last app only,
    right after it ended, and were left as they are.
    It is probably why `dontsavewindow` failed once, when its app was gone in the middle: another part ended at that moment. This is **not proven**. After that
    it passed every time (more than ten runs).
*   `docs/guide/check-guide.mjs`, part `saving`: "Don't Save" drops only what was typed after the last save.

## Not checked

*   A real slow drive or network folder. The tests hold the calls to the main process.
*   A Mac. A Markdown file in a program that shows it: the names are from the description of GitHub, and other programs can count in another way.

## Found and left

*   "Close project" with a drive that does not answer still waits without a word. The window can be closed, which asks.
*   A title is written in Markdown as it is, so signs like `*` in it work as Markdown in the file. This was so before.
