# A calendar comes back with a restored date (30 December 2026)

Decided by the author: an entry that is restored from an old version brings back the calendar that its date is written in, when that one is not in the
project any more. It answers the question of `2026-12-30-restore-main-calendar.md`, "Not built".

## How it works

*   Only when the settings are not restored. It holds for ticked entries, scenes that come back with a novel, and "Restore this version" of one entry.
    Connections and places bring back no calendar: places are converted by the matches of the version.
*   `withNeeded` (`restore.ts`): the calendars that a restored date needs, as the version had them, at the end of the list. The main one and the viewed one stay.
    One that is there with the same id is used as it is. One that the version does not have stays unknown.
*   `withTheirMatches`: their matches, after the entries, because a match can be made by one. One that would move a calendar that was there, or does not agree
    with the others, or misses its entry or a date of it, is left out.
*   The message after restoring names what came back. It is one change, so one undo takes back everything.
*   One entry: `versionsOfEntry` gives with each text a `project.json` of then, with every calendar that a version with this text had under that main one.

## Limits

*   A date in that calendar that was in the project all along, and was shown as "not in this project", is read again. Its card can then stand by that date.

## Choices

*   **A calendar that comes back with the name of another one** gets " (restored)" behind its name, then " (restored 2)" and so on. The other one keeps its
    name. Names are compared without capitals and spaces at the ends. The message says the new name, so that the writer can find and rename it. A row of the version
    list says the name of then. Not chosen: keep both names (no list could tell them apart), or use the calendar of now with that name (the date could
    mean another day).
*   **The message** says why the calendar came: "because a date is written in it". Not chosen: only that it came back, which leaves a writer who deleted it wondering.
*   **Connections and places alone bring no calendar back.** Not chosen: bring it, which would add a calendar in which nothing is written.

## Checked

`restore.test.ts`, "a calendar that a restored date needs and that is gone", with 400 random versions with deleted calendars; `history.test.ts`; a step in
`e2e-history` that restores one entry and undoes it, which failed on the code before. Not tried in the window: ticked entries, a novel, a match that is left
out, and two calendars with one name.
