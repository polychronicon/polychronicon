# "Restore this version" of one entry, with another main calendar (30 December 2026)

The second of the two ways that `2026-12-30-restore-main-calendar.md` names under "Not built". The first one, an entry restored without the settings when
the main calendar of the version is gone, is still a question for the author.

## What was wrong

An old entry file does not say which calendar was the main one, so a date without the name of a calendar was read in the one of now.

## How it works now

*   `versionsOfEntry` (`electron/history.ts`) looks up in the `project.json` of every version which calendar was the main one when each text was kept. A text
    that was kept under two of them comes twice: it can be two dates.
*   `asReadIn` (`restore.ts`) reads such a text as it was then, with `underMain`. What says the same as now after that is left out, as before.
*   A row of the list says "dates in …" when a date without the name of a calendar is read in one that is not the main one now, and "some dates in …" when the text also names another calendar (`datesReadAs`). Without it, two rows of one text look alike.
*   When that calendar is not in the project any more, or no version that can be read holds the text, it is read in the main calendar of now, as before.

Each list of names is read with only the names of that entry: with 2,000 versions of 1,000 entries, opening the window took 3 seconds before that, and
takes under 0.2 seconds with it (measured in a unit test, on one computer).

## Found and left

*   When two rows differ only in the calendar of a date, the comparison beside them marks the tag but writes the same words on both sides.
*   Restoring the settings together with the entry that matches the calendars, when they are not matched now: cards placed by hand keep their number of
    days and do not follow the dates.

## Checked

`history.test.ts`, `restore.test.ts`, and a step in `e2e-history` that restores one entry from a time with another main calendar; it failed on the code
without the change. The other calendar was set up in the files, not through the calendar window. Not tried: a history from two computers.
