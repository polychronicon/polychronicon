# Mistakes are shown, part A (30 December 2026)

Point 12 of `docs/UPCOMING.md`; the design is `docs/designs/show-mistakes.md`. Built: steps 1 to 3 of its "Order of building". Not built: B, the fields of dates and the calendar editor (steps 4 and 6), and C, damaged files (step 5).

## Where it is

*   **`src/core/mistakes.ts`** is the only place that decides what is wrong. `mistakesOf(project, places)` finds everything, each time from the project; `signsOf` sorts it by card, connection, calendar and entry. Only `meant` is saved, in
    `project.json`. A new kind of mistake goes into `find` there, and then shows everywhere.
*   **`src/ui/Mistakes.tsx`** has the one sign, the reasons with "This is meant", the button and the list. `WrongPlace.tsx` is gone.
*   **`resolveLocal`** (`dates.ts`) gives the part that can be read *and* the problems. `date` alone does not mean that a date is right: what converts, copies or matches a date also asks `!problems.length`. `asWritten` marks a date that shows in
    the words of the writer.
*   **A date for the writer to read comes from `shownDate`** (`core/cal/dateLabel.ts`, was in `ui/`). It also has the words of a date without a place, where the app used to say "undated".
*   **`nearestDates`** (`graph.ts`) gives the dates that count on both sides of an entry. The mistakes and the layout both use it, so they never disagree about which connection runs back.

## Traps

*   **A calendar with a fault still knows its years.** `eng.ok` false does not mean that the year in the file may be shown or saved as it is: a year typed then was saved as the year of the files, some thousand years off after the repair.
*   **Between two dates that clash there is no right place.** An undated card there gets no sign, and the layout leaves the clashing side out when it looks for its place. Otherwise it was put past a card that follows it, and marked for that.
*   **What was meant about a place ends in the command that moves a card** (`moveMany`, `App.tsx`), because `keepPlaces` writes places anew when other dates change. A new command that moves cards needs the same.
*   **Only a split that is redone asks for another date** (`undone` and `clashed` in `novelSync.ts`). A first split of a scene with a date that can't be read asked too, in a window that has to be answered.
*   The toolbar at 900 pixels has room for the count only because the choice of the calendar gets smaller beside it (`styles.css`).

## Where the four open questions are

Nothing of them is built. Today's way stays, in these places:

1.  *A date and a calendar that has a fault or no match:* `converted` and `switchCalendar` in `DateEditor.tsx`. With a fault the words stay, because there is nothing to convert with. Without a match the date is still converted as if both began on one day.
2.  *Words that a count of days has no fields for, and two years in one date:* `resolveLocal`, in the part for counts, and `val`, which reads the first of two. The words stay in the file and do not show; two years get no sign.
3.  *A header in which `tags` is no list:* `parseEntry` in `format.ts`, part C.
4.  *Restoring a version that was made while a file was damaged:* `projectThen` in `restore.ts`, part C.

## Left for part B

*   A year that the calendar does not have (a year 0, or "0 BC") is still refused with a message, and the old date stays: the file has no way yet to say what was typed (`yearTag`). `dateDropped` in `App.tsx` is only for that.
*   Signs do not wait while a date is typed, and the lists of months and eras do not show a word that they do not have; for a month, the reason names it.
*   "+ date in another calendar" for a date that can't be read makes no empty fields (A6).
*   "Done" in the calendar editor is still grey with a fault. A calendar with a fault can come from a file. The line of years then says "No dates yet", which is not quite true.

## Small choices, not seen by the author yet

1.  Where two calendars are not matched, two dates that differ are no mistake: the difference says nothing.
2.  When a card without a date is between two that clash, every connection from the one to the other has the sign, and the list has one line for them.
3.  When every mistake is meant, a small grey triangle without a number stays in the toolbar, because the list is the way to bring one back.
4.  The list stays open when the view changes, and is not there in focus mode.
5.  A reason that names two dates that overlap ("March 1204" and "1204") says that the year counts from its first day.
6.  A fault in a calendar that was meant has its sign again after the month or rule in it gets another name.
7.  A dashed line past hidden cards gets the sign too; a click on it selects the first connection behind it.

## Checked

`mistakes.test.ts`: every connection against the dates in 1,500 random projects, compared with a slow and simple search; odd words in every field of a date; 2,000 entries with 3,000 connections in about 10 ms. `e2e-mistakes`. In both, one protection at a
time was broken, 51 in all, and the checks failed each time.

3,000 random projects written by the code of before and opened with this one: opening changes no file, and all 17,938 cards stand at the same place, in the same order. Without connections against the dates nothing changes. Projects of 1.0.1: `e2e-places` and
`eras.test.ts`.

Tests that expected a refusal expect a mistake now. The check in `e2e-links` that a refused date gives a message went: with the calendars there no date is refused any more.

Not tried: a Mac, and a project in which hundreds of mistakes show at once in the window.
