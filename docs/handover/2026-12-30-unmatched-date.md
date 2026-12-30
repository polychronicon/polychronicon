# A date keeps its words in a calendar that is not matched (30 December 2026)

Section "Decided when the points were built" of `docs/UPCOMING.md`. When the writer chooses another calendar for a written date, it is converted only if
matches lead from both calendars to the main one. Otherwise, and with a fault in either, the words stay, and what the new calendar cannot read is a mistake.

## Where it is

*   **`switchedDate` and `convertedDate`** (`core/cal/system.ts`) hold the rule. `DateEditor.tsx` uses the first for the choice of the calendar and the second for
    "+ date in another calendar", which makes empty fields where nothing can be converted.
*   **`keptWords`** (`dates.ts`) is `wordsFor` with one more step. A calendar can write the same year in other words (the name of a year, "BC", Roman numerals).
    The tag then keeps the writer's words and says `typed`, so that there and back gives the same tags.
*   **A `typed` year shows in its own words in the field** (`yearToField`), also when the calendar can read it. The card shows it as the calendar writes it.

## Traps

*   **A match through an entry ends when that entry loses one of the two dates.** Choosing another calendar for one of them does that: the calendar is then
    unmatched, and choosing it again keeps the words of the converted date. Undo brings everything back.
*   **Two calendars matched to each other but not to the main one share no days**, as everywhere else in the app.
*   A calendar with a fault is never matched, so `status` alone tells. A main calendar with a fault leaves all others unmatched.

## Checked

`switchedDate.test.ts`: 4,000 random sets of four calendars and dates. Where both are matched the result is that of before; else no word changes and there and
back gives the same tags. `e2e-fields`: the choice in the window, one step of undo, "+ date in another calendar".

Not changed: the list below the fields still shows a date in calendars that are not matched, with "not matched" beside it. Changes of the calendars themselves
(`projectOps.ts`) are as before. Not tried: a Mac.

## Choices

1.  **"+ date in another calendar" without a match makes empty fields.** Other ways: copy the words into the second calendar (the writer would get a second date
    that nobody wrote); hide the button (no way to type the second date by hand).
2.  **Two calendars matched only to each other are not converted.** Other way: convert by that one match. The writer would get a converted date here, while the
    rest of the app calls both calendars "not matched".
3.  **The writer's words are kept where the new calendar writes the year differently.** Other way: write the year the new calendar's way, such as its name for the
    year. Going back could then give another text, or one that can't be read.
4.  **The field shows such a year in the writer's words.** Other way: the new calendar's way of writing it. The field would look changed although the file is not.
5.  **With a match, a date that can't be read goes over as before** (`wordsFor`), also where the new calendar writes the year differently. Other way: keep its words
    too, as without a match. In rare calendars (names of years, "BC") the writer then finds the same text again after going back.
6.  **The list below the fields is as before:** a calendar that is not matched shows a date there, marked "not matched". When the date itself is written in such a calendar, the others show theirs without that mark. Other way: show no date for it, which
    tells the writer less but invents nothing.
7.  **Words on screen:** the tip of the choice says "Switching converts the date between matched calendars. Otherwise, and when it can’t be read, its words stay."
