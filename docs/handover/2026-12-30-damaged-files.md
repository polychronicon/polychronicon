# Mistakes are shown, part C: damaged files (30 December 2026)

Point 12 of `docs/UPCOMING.md`; the design is `docs/designs/show-mistakes.md`, step 5. Parts A and B: `2026-12-30-show-mistakes.md` and `2026-12-30-mistakes-in-fields.md`. With this the point is built.

## What it does

*   A project opens without an entry or a novel whose file can't be read. One message at each opening, however many files there are, and the list of mistakes says which and why. A click on the row shows the file in its folder.
*   **Nothing in the app writes to that file, moves it, renames it or deletes it.**
*   What belongs to it waits, and is there again when the file is repaired and the project opened again.
*   `project.json` and `timeline.json` still have to be readable. The message names the file and the reason.
*   Connections that are not shown because they would close a circle have a message too (E5 of the design).

## Where it is

| Subject | Where |
|---|---|
| What counts as damaged | `splitHeader`, `readEntry` and `parseNovel` in `format.ts`; `readProject` in `electron/files.ts` for what the system can't read, or what is no UTF-8 |
| The reasons, the messages, names of files, the note about the main calendar | `damaged.ts` |
| The damaged files | `Project.damaged`, found at each opening and never saved |
| Names that keep off a damaged file | `fileFor`. A good second file of the same entry keeps its own name (`beside`), and an entry from the version history gets `the-siege (2)--id.md` |
| Which calendar was the main one | `Project.mainWas`, by the path of the file, saved in `project.json`. `noteMain` writes it, `readEntry` uses it, and it goes when the file is read |
| The place in a damaged novel, and that it was the last one shown | `aside.novels`. `workspaceInFile` puts it back, always in one order of fields, or opening would change `project.json` |
| An entry comes back from the version history while its file is damaged | `bringBack` in `aside.ts`: what waited is newer than what the version has |
| Can a version be restored as a whole? | `canGoBack` in `restore.ts`, the only place |

## Two questions that the author has not answered

*   **Something else than tags in the list of tags (E9):** opens as before, and those words are dropped. `TAGS_COUNT` in `format.ts` is the only thing to change to make it count as damaged.
*   **A version that was made while a file was damaged:** its entries can be restored one by one, but not the whole, and the window says why. The other way would take the entry away. `canGoBack` is the only place to change.

## Small choices, not seen by the author yet

1.  A file that is empty, or cut off in its header, gives a message at each opening. Before, the entry was missing without a word.
2.  A file with a letter that is no UTF-8 counts as damaged. Before, it opened with a � in place of that letter, and the next save wrote that down.
3.  Marks of two versions (`<<<<<<<`) in the text of an entry, with a good header, open as text, because nothing is lost by it.
4.  A `timeline.json` that is readable but holds no connections and places of a project keeps the project closed. Before, it opened without connections.
5.  A header without any field is text (E8). A category that is a number is read as a word.
6.  A damaged novel that was the last one shown stays the one to open. Until it is repaired, the first of the others is on the page.

## Limits

*   A text that is cut off below its header can't be told from a shorter text. It opens.
*   A file that becomes damaged while the project is open: the app has the text, so the rules for files that another program changed hold (`2026-12-26-file-conflicts.md`).
*   A repaired file is read at the next opening only.
*   When eras or titles that a tag points to change in the meantime, the damaged file does not follow.
*   A calendar matched by a damaged entry is not matched by it until the repair. The list says so. If another calendar becomes the main one in that time, cards placed by hand stay at the same number of days, as always without a match.
*   Room between dates that is asked for while a file is damaged does not count its card.
*   After the repair of a file of which the entry was put back from the version history there are two files of one entry, and the app asks which one to keep, as ever.

## Found and left

*   Restoring only the settings of a version that has another main calendar: an entry made since then, with a date that does not name its calendar, is read in the other calendar, so the date moves. Seen in a small test, not in the window, and older than this part.
    `restoreSome` in `restore.ts`, where it calls `entriesAfter`.

## Checked

*   `damaged.test.ts`: 14 kinds of damage, to an entry and to a novel, with work, saves and a repair; the two files that the project needs; a real folder; and random projects with 1 to 3 damaged files, in which entries are renamed, made, deleted and put back,
    connections drawn and cut, calendars exchanged, and whole versions restored, with undo and opening again in between. After each save no damaged file may be touched, and after the repair all is compared with the start. It runs 400 projects; 10,000 more were run once.
*   `e2e-damaged`: the same on screen, with the bytes and the time of each file, ten damaged files with one message, and `project.json` and `timeline.json`.
*   One protection at a time was broken, 48 in all, and a check failed each time but for one: `History.tsx` gives the damaged files of now to the comparison with a version. It only saves reading a text that is the same, so nothing depends on it.
*   3,000 random projects of the code before part C, also with novels and places in them: what opening changes in the files, the places, the order and the mistakes are the same as before. This found that `novel`, `novelScene` and `places` have to stay in that order in
    `project.json`: with another order, opening alone changed the file.
*   `e2e-novel` expected that a damaged novel keeps the project closed. That rule changed.

Not tried: a Mac or Linux; a real sync program; a file that is locked by another program (only a folder with the name of a file, and bytes that are no UTF-8, on a real disk). In a test the click that shows the file in its folder opens no window, so that was not seen.
