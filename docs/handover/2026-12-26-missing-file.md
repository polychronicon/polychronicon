# A date in the wrong entry, and connections of a missing file

26 December 2026. The author asked for both. The decisions are 13 to 16 in
`2026-12-26-decisions-by-claude.md`.

## 1. A date of another entry in the date fields

### What was wrong

After a click on another entry, the details panel was drawn once with the new title and the old date. The right date came
about 4 milliseconds later, because an effect cleared the fields (`useEffect`), and React runs what an effect changes in a
later task. This was so at every click: 25 of 25.

What was typed in that moment was put together with the old date, and leaving the field saved it. So the day of one entry
**was really written in another entry**, and stayed there. A person has to be quick for that, but the moment is longer on
a slow computer or in a large project.

This is what made `e2e-links` fail in 1 of 9 runs, at "the panel shows its own entry, title and date". The test types the year right
after the click. The failure came a few steps later, when the entry with the wrong day was opened again. With the same steps in
a loop, it happened in 9 of 75 rounds. After the repair: 0 of 75, and `e2e-links` passed 21 of 21 runs, three at once.

### What it does now

The fields are cleared while the panel is drawn, before anything is on the screen. The first drawing of another entry has
nothing of the entry before.

| Subject | Where |
|---|---|
| Clearing in time | `useWhenNew` in `src/ui/useWhenNew.ts` |
| The date fields, the message under them, the time of day, and the calendar picked for an entry without a date | `src/ui/DateEditor.tsx` |
| Half a tag, and the name of a new tag type | `EntryPanel` in `src/ui/Inspector.tsx` |
| The picture of the entry before, until the new one was read | `src/ui/useAsset.ts` |
| The check | `e2e-links`, step 5e. It looks and types in the same instant as the click, so it fails each time without the repair. |

It is the same after undo in one entry: the fields had the undone date for a moment, and leaving the field put it back.

**Not `key={entry.id}`**, which looks simpler. It does nothing for undo. It also makes the fields anew, so a field that has
the focus loses it. With `useWhenNew` the focus, the message about a date that was not kept (`onDropped`) and a date that
is typed but not finished are as before.

The title, the category and the note of a connection are read from the project at each drawing, so they never had this fault.

## 2. Connections and places of an entry whose file is missing

### What was wrong

`parseProject` dropped the connections of an entry without a file, and its place by hand. That alone counted as a difference with
the files, so **opening the project was already enough** to write `timeline.json` without them. The tab of the entry went the
same way.

### What it does now

What can't be shown is kept apart, in `project.aside`. `links` and `manual` hold only what can be shown, so nothing else in the app
had to change. Saving puts everything back where it stood in the file. While nothing is changed, no file changes, also when
something is missing.

| Subject | Where |
|---|---|
| Taking apart and putting back; one change for all connections (`changeLinks`) | `src/core/aside.ts` |
| Reading and saving, also the open tabs | `parseProject`, `serializeProject` in `src/core/format.ts` |
| Deleting an entry takes its unseen connections along. "Add next" and the second half of a split take them over, and undoing the split gives them back. | `src/core/ops.ts`, `src/core/novel.ts` |
| Another main calendar moves the unseen places too | `applyCalendars` in `src/core/cal/projectOps.ts` |
| Circles | `inCircles` in `src/core/graph.ts` |
| A missing `timeline.json` | `load` in `src/ui/useProject.ts` |

Undo and redo needed nothing: `aside` is a part of the project, and goes along with it.

### When it no longer fits

What the app did before with such a file, and does now:

| In the file | Before | Now |
|---|---|---|
| Connections in a circle | The layout stopped with an error, so the project did not open | The newest are shown. An older one that closes the circle stays in the file, unseen, and is shown again once the circle is gone and the project is opened. |
| Two connections between the same entries | Both are shown | The same |
| A connection backwards in time | It is shown. The app knows this already: a new calendar can cause it, and a message counts them. | The same |

"Newest" is the order in the file, because new connections are added at the end. What was set aside always goes back before what
is new. The commands that change a connection in place (add next, split) never make a circle by that.

### Small choices

1.  **Two connections between the same entries, and one backwards in time, are shown, not hidden.** The log speaks of circles
    only. Both exist in files today without any missing file, and hiding those would take something away that can
    be seen now. The writer can take away one of the two, or change the date. While a file is missing, nobody can draw a second
    connection to that entry. It can only happen after a circle.
2.  An entry that is deleted while its neighbour is missing: its predecessors are not joined to the missing one. With both
    there, the app does join them.
3.  "Return all cards to auto-arrange" and "Re-arrange" change the cards that are there. A missing one comes back at its own place.
4.  The new entry of "Add parallel" gets no connection to a missing entry.
5.  Open tabs are kept as well, as long as no tab is opened, closed or chosen. The log allows dropping them, but then opening would
    write `project.json`.
6.  A connection without an id is dropped when an end is missing, as before. With both ends there it is kept, as before.
7.  **A missing `timeline.json`** was not in the task. Opening wrote an empty one in its place, which could then win
    from the real file that came later. Now it is only written when there is a connection or a place to write.

### How it was checked

*   25 unit tests in `src/core/aside.test.ts`, one of them with 400 random projects: random files missing, connections made and
    deleted, entries deleted, saved and opened in between. Every connection that was not deleted has to be there at the end.
    20 of the first 23 failed on the code from before. The other three check what was right already.
*   `e2e-visibility`, step 8, with the real app and real files: file away, look, save, change, delete, file back; then `timeline.json`
    away; then a circle. It failed on the code from before, at the first save without a change.
*   23 protections were broken one at a time, and all were noticed. The five in the details panel (part 1) too.
*   At the end: the build, 305 unit tests, and all ten suites in one call, with the watcher beside them. No test window was on a
    screen or in front.
*   Not checked: a real sync program, and a project of a real writer.

### Looked at, and left as it is

Nothing is lost here when an entry file is missing: a tag that points at the entry, the match of two calendars that uses it, its
place in a novel, a link to it in a text, and its category. All of these stay in the files.

Not repaired, because it is not as simple, or loses no work:

*   **An entry file that is there but empty,** as some sync programs leave it. The app reads it as an entry without a title,
    writes it under a new name, and moves the empty one to `.trash`. If the real file comes later, there are two files with one
    id. The app then shows one of them, and the other goes to `.trash`.
*   **`timeline.json` missing, and a connection or a place is made in the meantime:** then a new file is written, with only that.
    A message at opening could prevent it.
*   **The main calendar is changed while an entry is missing:** its date is then read in the new main calendar. This was read in
    the code, not tried.
*   **The file of a novel is missing:** which novel was open, and the place in that novel, are forgotten. The novel itself comes back.
