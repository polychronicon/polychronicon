# An entry file with nothing in it, 26 December 2026

Built on `625f8dc`. It goes on from `2026-12-26-missing-file.md`, where this fault was found and left.

## What was wrong

A sync program or a crash can leave an entry file that is there, but empty. The app read it as an entry "Untitled", wrote that under
a new name, and moved the empty file to `.trash`. When the real file came, two files had one id. The app showed the last one by
name, which was nearly always the empty "Untitled". If that got the title of the real entry, the save **overwrote the real file,
and no copy was kept.**

## What it does now

| Subject | Where |
|---|---|
| An entry file that is empty, or cut off in its header, counts as missing. Its connections, place by hand, tabs and place in a novel stay, and are back with the real file. | `notYetThere` in `src/core/format.ts` |
| That file is not in the files that the app counts as saved, so no save writes, renames or removes it. This was in `load`, and is now a function that unit tests can call. | `openProject` in `src/core/format.ts` |
| Two files with one id: the one with text wins, then the one with a title or other details, whatever their order. | `worth` in `src/core/format.ts` |
| A file that the app does not know to be there is copied to `.trash` before a save overwrites it. | `created` in `useProject.ts`, `project:write` in `electron/main.ts` |

"Empty" is: no bytes, only white space, only zero bytes, or a byte order mark. An entry without title and text that the writer made has a
header, so it stays an entry.

### A file that is cut off

*   **In the header:** it was read as an "Untitled" with the pieces of the header as its text. Now it counts as missing. The rule: the
    text starts with `---` and the id that is also in the file name, and has no end of the header and no other text below it. The app
    writes the id first, so a file that somebody writes by hand without a header never fits this. A header whose last line was taken away
    by accident, with text below it, is read as before.
*   **In the text:** it can't be told from a shorter text. The app shows the part that is there. The real file replaces it, unless the
    entry is changed in the app before that.

### The real file comes while the project is open

The app does not see it until the project is opened again. The entry is not in the project, so no save touches the file. One case is
different: an "Untitled" from before this repair is open, the real file comes, and the "Untitled" gets the same title. Both then have
one file name. The save overwrites the file, and the text that came is in `.trash`.

### Empty `project.json`, `timeline.json` or novel file

Nothing had to be repaired. The project does not open, nothing is written, and a message names the file: "timeline.json could not be
read: Unexpected end of JSON input". For a novel it adds how to open the project without it.

## Two files with text: the author has to choose

Not changed. It happens when a sync program keeps both versions after a conflict, or when a file is put back from `.trash` beside
the one that is there. Seen in the real app, by only opening the project and closing it:

| Name of the second file | Shown | What happens to the files |
|---|---|---|
| `….sync-conflict-….md` (Syncthing) | The second file | **Its text is written over the original, and the second file goes to `.trash`. The text of the original is gone for good.** Syncthing gives the older version this name, so the newer text is lost. |
| `… (Someone's conflicted copy …).md` (Dropbox), `…-LAPTOP.md` (OneDrive), `… - Copy.md` (Windows) | The original | Both files stay, and nothing says that there is a second one. It goes to `.trash` at a later opening at which the app has to write files anew. |

The rule behind it: the last one by name wins. A `.` comes after a space and a `-`, and `.s` comes after `.m`.

Options:

1.  **Show both (recommended).** The file with its own name keeps the id, the connections and the place. The other one becomes an
    entry of its own, with a new id and "(copy)" behind its title. The writer compares them in the app and deletes one. Novels with
    one id do this already.
2.  **Show the file with its own name, leave the other one alone,** and say so in a message at opening. The writer compares them outside
    the app.
3.  **Show the file with its own name, and move the other one to `.trash`.** The least to do for the writer, but nothing says that
    there was a second text.

The names come from the makers' pages: [Syncthing](https://docs.syncthing.net/users/syncing),
[Dropbox](https://help.dropbox.com/files-folders/share/conflicted-copy),
[OneDrive](https://support.microsoft.com/en-us/onedrive/duplicate-files-in-onedrive). The pages were read as search results only, and
no sync program was run.

## Small choices

1.  An "Untitled" without anything in it, beside the real file, goes to `.trash` at the next save, or at closing. If it stayed, it would
    come back as an empty entry after the writer deletes the real one.
2.  A second file without text but with a title or tags stays where it is, because somebody made those.
3.  A new, empty file that somebody makes by hand in the folder `entries` is not an entry until there is something in it. Before, it became
    an "Untitled".
4.  No message, as decided for a missing file. In a novel, the row says "file missing".
5.  The copy in `.trash` is made for every file that the app did not know, also a novel or the files of a folder in which a new project
    is made. It does not cover a `timeline.json` that comes late: that is still for the author to decide.
6.  The test with 400 random projects got a limit of 30 seconds. It takes 2, but went over the limit of 5 with four test runs at once.

## How it was checked

*   53 unit tests in `src/core/emptyFile.test.ts`. 36 of them fail on the code from before. The others check what has to stay as it was.
*   `e2e-visibility`, step 9, with the real app and real files. It fails on the code from before, and also with each of three protections
    taken away.
*   20 protections were broken one at a time, and the unit tests noticed all of them.
*   Opening 1,000 entries takes as long as before (125 ms).
*   At the end: the build, 358 unit tests, every step of the user guide (`check-guide.mjs`), and all ten suites in one call, with the
    watcher beside them. No test window was on a screen or in front.

Not checked: a real sync program, a real crash, and a project of a real writer.

## Found, and not repaired

*   **A file name that differs only in capitals from the one that the app gives.** `Flight-from-kessel--….md` instead of
    `flight-from-kessel--….md`: at opening, the app writes the new name and then moves the old one to `.trash`. On Windows that is the
    same file, so the entry is gone from the folder, and is missing the next time. Its text is in `.trash`. Seen in the real app.
*   **A whole entry file that starts with a byte order mark,** as some editors save it. The app doesn't see the header. The entry becomes
    an "Untitled" with the header in its text, and the old file goes to `.trash`. Nothing is lost, but it is wrong. Seen in the real app.
