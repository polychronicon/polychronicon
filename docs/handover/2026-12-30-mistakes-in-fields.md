# Mistakes are shown, part B: fields of dates and the calendar editor (30 December 2026)

Point 12 of `docs/UPCOMING.md`; the design is `docs/designs/show-mistakes.md`, steps 4 and 6. Part A: `2026-12-30-show-mistakes.md`. Not built: C, damaged files (step 5).

## Where it is

*   **`typed` on a year tag** (`model.ts`): the calendar has no such year, such as 0 or "0 BC", and `value` is what the writer typed. Everywhere else the value of a year is the calendar's own year, so both can't stand there without a mark. The file says
    `typed: true`; 1.0.1 does not open format 3 anyway. `yearTag` makes it, `resolveLocal` gives the reason, and `followNames` (`projectOps.ts`) turns it into an ordinary year when a calendar gets that year.
*   **`wordsFor`** (`dates.ts`) takes a date that can't be converted to another calendar with the year that the writer saw.
*   **`DateEditor.tsx`** holds only the fields in which something was typed (`drafts`). They end by being passed on: when a field is left, on Enter, by a save or a closing window (`useHandOver`), and when the entry or the view goes. What is passed on
    is a function of the tags at that moment, so nothing that changed in between is written back.
*   **Signs wait** while a date is typed (`typing` in `App.tsx`): card, toolbar and lists show what was wrong at the start. The details panel says at once what is wrong now.
*   **`calendar/kept.tsx`** holds what is typed in the calendar editor and can't be used, by calendar, section, reform and field, because the fields go away with their section. `AskKept` asks before they are gone: Done, Cancel, Escape, and
    leaving or finishing the steps of a new calendar.
*   **The report of a change of calendars** (`applyCalendars`) counts with `mistakesOf` before and after, so it says the same as the toolbar afterwards.

## Traps

*   **An update of React can run later than the effect that asked for it,** in another order than the clicks. A clean-up that read inside the update which fields are on the screen took away the text of the last row when another row went. It now decides in
    the effect.
*   **A press on a button takes the focus from a field first.** A line that comes up then moves the button away before the click. So the reason under a field waits until the mouse button is up (`useAfterPress`).
*   **Escape comes before a field is left.** The calendar editor leaves the field itself and looks afterwards.
*   The items of a reform have the same ids as those of the first rules. The reform is part of the name of a field.

## Where the open questions are

As in part A, nothing of them is built. For this part: a date that goes to a calendar without a match is converted as if both began on one day (`converted` in `DateEditor.tsx`); and words that a count of days has no fields for stay in the file, come back
when the date goes to a calendar with years, and do not show (`tagsFromDraft`).

## Small choices, not seen by the author yet

1.  Signs on the card and in the toolbar wait until the date is left, or Enter.
2.  An emptied number field in the calendar editor goes back to the number that counts.
3.  "Done" without any change closes the window. It used to be grey.
4.  The question before a calendar is deleted names two groups: entries dated only in it, and entries that have a date in it beside another one.
5.  Escape does nothing while a calendar has other changes, as before.

## Limits

*   Closing the app or the project while the calendar editor is open still loses everything in it that is not "Done", without a word. That was so before.
*   Texts that a calendar can't use are only kept while its window is open; the file has no place for them.

## Checked

`typedYears.test.ts`: a year 0 and "0 BC" in four kinds of calendar, 4,000 random texts for a year, and 400 random changes of a calendar, of which the report says what the list of mistakes shows afterwards. `e2e-fields`: 16 ways out of a field of a
date, random texts in each of them, and the calendar editor. One protection at a time was broken, 34 in all, and a check failed each time but for one: `DateEditor` also passes on what was typed when it goes away. No way was found that needs this,
because all commands that change the view ask for the words first. It stays as a safety net, as in the editor of texts.

3,000 random projects of the code before part B: opening changes no file, and the places, the order and the mistakes are the same.

Not tried: a Mac.
