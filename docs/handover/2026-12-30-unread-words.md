# Words of a date that no field holds (30 December 2026)

Section "Decided when the points were built" of `docs/UPCOMING.md`. A year, month or era in a calendar that counts days shows under the date and can be
taken away there. A date with two years is read by the first, as before, and now has a sign that names both.

## Where it is

*   **`splitDate`, `unreadWords`, `withExtras`, `withoutWord`** (`dates.ts`). `resolveLocal` is unchanged, so no date moved.
*   **`withUnread`** (`system.ts`) puts the words back after a conversion, also when a deleted calendar is the reason (`applyCalendars`).
*   **The mistake `double`** (`mistakes.ts`) is one for each date of an entry. "This is meant" is saved with all words of the date.
*   **`DateEditor.tsx`** lists the words. A count of days now has fields for hour and minute, which it always counted.

## Traps

*   **An empty tag can hold the first place of its type,** so that a second word of that type does not become the date: an hour after a conversion that
    wrote none, or a second era beside a year in the new form. `val` reads the first tag, also an empty one.
*   The fields show the first of each type. Before, they showed the last, while the date was read by the first.

## Choices

1.  **The same year twice gets the sign too.** Else one word would stay without a word about it. Other way: no sign, only the line under the date.
2.  **A word is listed with a × of its own.** Other way: one button for all, which takes more than the writer may want.
3.  **Emptying a field does not bring the second word up.** The date changes only by what is typed. Other way: taking away the first year would make the
    second one count.
4.  **A conversion takes the words along.** A year that a count of days could not use stands, after the date goes back to years, beside the converted year,
    with the sign. Other ways: drop it, which loses words, or do not convert, which changes the moment.
5.  **A count in a calendar with years is listed the same way.** It has no field there either. It already had a sign.
6.  **Hour and minute have fields in a count of days.** Other way: list them as words without a place, which they are not.

## Checked

`unreadWords.test.ts`: random dates in four calendars. No word is hidden or lost by typing, by another calendar, by the new form or by taking one word
away, and the date is read as without the second words. Meant holds after saving and opening. `e2e-mistakes`.

A year tag with an era and no year, which only a hand-made file can hold, is not covered. Not tried: a Mac.
