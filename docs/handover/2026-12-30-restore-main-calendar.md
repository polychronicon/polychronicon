# Restoring from a version with another main calendar (30 December 2026)

The fault that `2026-12-30-damaged-files.md` names under "Found and left": a date that does not name its calendar belongs to the main one, and
`restoreSome` did not look at which one that is.

## What was wrong

*   Restoring only the settings, of a version with another main calendar, moved the date of every entry that was not ticked and named no calendar.
*   When the version did not have the main calendar of now at all, that calendar was dropped although dates were written in it.
*   Cards placed by hand stayed at the same number, which then counted the days of another calendar.
*   Restoring an entry or the timeline without the settings read the dates and places of the version under the main calendar of now.

## How it works now

`underMain` in `restore.ts` gives dates the calendar name that they need under another main calendar, and moves places by the matches. It is used
twice: on the project of now when the settings change its main calendar, and on the version before anything is taken from it. The main calendar of
now stays in the project while a date is written in it, and while an entry file is damaged.

`applyCalendars` was not used for this: it leaves out a date in a calendar that is not there when the entry has another date, and it reorders tags.

A date that was renamed like this is different from the one in the version, although it means the same, so the window of the version history
names that entry as changed. Its `updated` stays.

## Not built

*   An entry restored without the settings, from a version whose main calendar is not in the project any more: its date is read in the main
    calendar of now, as before. A question for the author.
*   "Restore this version" of one entry (`History.tsx`): an old entry file does not say which calendar was the main one, so its date is read in the
    one of now.

## Checked

`restore.test.ts`, "a version with another main calendar", with 400 random projects (8,000 were run once). Each protection was broken once, and a
check failed each time. Not tried in the window: no suite restores from a version with another main calendar; `e2e-history` and `e2e-calendars` pass.
