# The highlight in a right-click menu

26 December 2026, branch `feature/novel-view`. The author asked for it.

## What was wrong

In a low window a long right-click menu scrolls. With the arrow keys, it scrolled under a mouse that rested on it. The
browser then reports that the mouse is on another row, and the highlight jumped there, for example from "Delete" to "Copy".
Enter runs the row with the highlight, so "Delete" could not be used with the keys, and "Copy" ran.

A second row was lit as well: the one under the mouse, through `:hover`.

The check in `e2e-novel` was there since step 5, but it looked before the jump. So it passed most of the time, and stopped
now and then at "“Delete” can be reached with the keys".

## What it does now

*   Only one row is lit, and Enter runs that one.
*   The arrow keys keep the highlight until the mouse moves or the wheel turns. Then the row under the mouse has it.

| Subject | Where |
|---|---|
| Who chooses, the keys or the mouse | `byKeys` in `src/ui/ContextMenu.tsx` |
| Only one row is lit | `.cm-item` in `src/ui/styles.css` |
| The check | `e2e-novel`, part `adding`, step 24. It looks at the colours on the screen, so it waits 300 ms: they fade. |

The check also uses the menu: with the keys on "Delete" and the mouse resting on "Copy", a click copies and Enter deletes,
and nothing else changes.

It failed on the code before the repair. Six mistakes were put in on purpose, one at a time, and all six are noticed: the
jump, a highlight that does not follow the mouse, a wheel that does not give the choice back, two lit rows, Enter on the row
under the mouse, and a click on the row with the highlight. The old check stopped in 3 of 10 runs. The new one passed 15
times out of 15, three at a time.

## Repaired later the same day

The author wanted these three faults repaired as well. All three were seen failing first.
The checks are step 35 and 36 in `e2e-novel` (part `menus`).

*   **Enter on a greyed-out row** ran that row. Now it does nothing and the menu stays open, as with a click there.
*   **ArrowUp with no row chosen, or with the mouse on a greyed-out row,** went to the last row but one. Now it goes to
    the last row that can be used, and ArrowDown to the first.
*   **The list for choosing an entry to link to** (`EntryPicker` in `src/ui/editor/links.tsx`) did not scroll with the arrow
    keys, so Enter could link an entry that nobody saw. Now the chosen row is always in sight, down to the rows for a new
    entry. It has the same `byKeys` as the menu, set by every key: typing changes the list under a resting mouse too.
    Only the chosen row is lit, not the one under the mouse as well.
