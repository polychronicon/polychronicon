# Years that count on, and eras with an end (29 December 2026)

Points 2 and 3 of `docs/UPCOMING.md`, after the approved design `docs/designs/years-and-eras.md`. It was built in two parts. **Part A:** the
calendar code, dates, files, the date fields and the calendar window. **Part B:** what the timeline and the lists show, which are the line of years, the strip, the
tint and the colors of eras.

## Three numbers for one year

| | In the sample world | Where |
|---|---|---|
| Own year | 311 | in the code (`DayParts.year`), the settings of a calendar, and the files. It has a year 0 |
| Overall year | 311, or 3312 when year 1 is the first of the Age of Embers | what the writer sees and types |
| Era year | 312 AM | beside it |

`yearOne` in the calendar is the own year that the writer calls 1. Without it that is own year 1, so nothing gets another number by itself. Without a year 0,
the overall years go from 1 to "1 BC", or to -1 in a field when the calendar has no word for it.

## Why no date moves

*   Up to 1.0.1 a date held an era and a year inside it, so a changed era moved its dates. Now the calendar keeps the eras of before their first change in
    `erasAtFirst`, and every saved date is read by those (`readerOf` in `engine.ts`). An era that gets only an end, a color or another place in the list does
    not need it, because those say nothing about the first form of a date.
*   Everything that replaces the calendars of a project calls `keepErasAtFirst` and `entriesAfter`: `applyCalendars`, and `restoreSome` for the settings of
    an older version. The preview in the calendar window uses the first one too.
*   The app writes the new form: one `year` tag with the own year, and the chosen era in its field `era`. Dates in the first form stay until the writer changes
    them. A calendar without year 0 and without eras wrote -1 for the year before 1, and still does, also when it gets eras later.
*   Copied entries carry their own year (`own` in the clipboard). `carryDate` keeps the tags when the other calendar reads the same year from them, and
    writes the new form if not. A copy from 1.0.1 has no `own`, and is pasted as it is.
*   Renaming an era renames it in the dates that chose it, by its id, so two eras can swap names in one go. "5 BC" in the first form is written anew when the
    word for BC changes.

`src/core/cal/dates-1.0.1.json` was made with the code of 1.0.1: 93 calendars and 7,390 dates, with eras that count down, eras by anniversary, calendars
without a year 0, and random ones. `eras.test.ts` reads them through a project of format 2, changes eras at random, and compares every day.

## The format

`FORMAT_VERSION` is 3, once for all points after 1.0.1. A project of format 2 is not written at opening (`asFound`), only with its first change. Choosing
another calendar in the toolbar counts as one; that was so already for projects from before the new name. The number is left out where two files are compared.
Otherwise the file of a computer that still has 1.0.1 would be reported as different from the same file here.

## Small choices

*   An unchanged field writes nothing, also after Enter. Only another era keeps the date to the day, even when it stands on a day that it does not name ("year 3
    of the reign"): its month and day are then written with it.
*   A chosen era that does not run on that date is kept. The panel says "Age of Embers ended in -1.", and the date shows the era without a year. The same for an
    era that no longer exists.
*   Two eras that start on one day are no mistake any more: the lower one in the list counts.
*   In the pair "Year 1 of this era is year 2992", what was typed stays. Saved is the number of the first year (`firstYear`).
*   The history shows the years of calendar settings as the calendar window does, and does not mention `erasAtFirst`.

## Part B: the timeline and the lists

*   **The marks on the line** (`generateTicks`) stand at round overall years. Without a year 0 the years go 2, 1, 1 BC, 2 BC, and overall year 0 is 1 BC. So round years before year 1 are
    one further on: 1, 100 BC, 200 BC, and not 1, 101 BC. The design says this only for the mark at 0. No label on the line has an era.
*   **`eraSpans.ts`** works out what there is to draw, from `eraRanges` and `gaps`, once for each calendar: the stretches of the strip with their rows, the number of rows (`eraRows`, 0 when the
    strip is off), the stretches of the tint, and the colors. `EraStrip.tsx` draws them. An era that began later stands above the one that it overlaps, on both sides of the line.
*   **The room beside the line** is `axisRoom` in screen pixels: 40 without the strip, 36 + 16 for each row with it. `axisHalfAt` in `App.tsx` turns it into the room between the cards, also for "Fit".
    So whatever is drawn beside the line in future needs its height in `stripEnd`, or cards cover it. Behind a line at the top or bottom, `axis-cover` has the same height.
*   **The tint is a drawing of its own, below everything.** With the line at the top or bottom, the line's drawing is above the cards and its cover hides the tint, so the tint is drawn there once more.
*   Both take the days in view from `datedRange`, like the numbers, and so stop where the undated cards begin.
*   **An era without a color** has one by its place in the list. If such an era is moved up or down or removed, the others that have none get another one. A new era has its own from the start.
*   **The lists** (`entryEras`): the chosen era first, but only when the date is written in the viewing calendar. `without` in `EraInfo` means between two eras or after the last. The key of its group does
    not begin with `era:`, so no name of an era can be the same.
*   The sample world has year 1 at own year -3000. That is why the tests type 3312 where they had 311.

The strip is the only part of the line that takes the pointer, so a drag could start on an era. React removes the era when it leaves the screen, and the browser then ended the capture: over the details
panel the view stopped following, letting go there was not seen, and the view (or the selection box) went on without a button. `onPointerDownBg` captures on the timeline now. The step after 18 in
`e2e-calendars` failed in all four cases before: the left button on an era and on its name, the middle button, and the selection box.

A fault from part A came up in the window test of the merged version, and only while the computer was busy: a year typed for "Year 1" was applied twice when the field was left right after Enter. The
field got its new text in an effect that runs a little later. It is a layout effect now (`YearInput`), and the test leaves the field in the same moment, so that it fails every time without the repair.

## Tests

`src/core/cal/eras.test.ts`, one test in `synced.test.ts`, and steps 14 to 16 of `e2e-calendars`. Thirteen protections were taken out one at a time, and each time a
test failed. The check of the settings that come from a version of before a change in 1.0.1 was missing at first, and was added. The window test found a
fault that the unit tests can't see: Enter and then leaving the field applied a change twice, in fields where the typed number changes its own meaning.

Part B: `src/core/cal/eraSpans.test.ts`, four tests in `categories.test.ts`, and steps 17 to 19 of `e2e-calendars`: the war inside an age, no card and no label over the strip with the line in all three
places, in both scales and at three zooms, the name that stays in view, the tint, and a stretch that must have an era.
Twenty-eight protections were taken out one at a time, and each time a test failed; two of them only after a test was added.
