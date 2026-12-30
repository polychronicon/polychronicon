# A mistyped date in one calendar no longer hands the card to the other (30 December 2026)

In the sample world the calendars are matched through "The Ember Pact", which has a date in both. With 99 as its day the match no longer counts, and the card
stood at the elven date, read as if both calendars began on the same day: "25 Longnight 3001", which nobody had written.

`resolve` (`core/cal/system.ts`) now picks the placing date from the calendars that are not `unmatched` first (the main one and those matched to it): the first
that can be read whole, or else the first in part. Only without one do the other calendars count, in the same order. `others` is every whole date but the
placing one. The panel, the card, the reason "The card stands at …" and the order of the entries all follow from this.

A side effect: when all calendars of an entry are deleted, and the date that places it can only be read in part, its dates keep their words
(`applyCalendars`), also if another of them, in a calendar that was not matched, could be read whole. Before, that one was converted by days that meant nothing.

## Checked

`system.test.ts`, "which date places the card": the sample case (failed before the change), a match by a day, an entry with only an unmatched date, two readable
dates. The guide has a check in its part `hiding`.

## Choices

1.  **A date of a matched calendar goes first, also when only a part of it can be read.** The card shows what was typed, "99 Highsun 2950", and stands at Highsun
    2950. Other way, as before: the whole date wins. The writer then sees the card jump to a day that stands in none of their dates.

`e2e-mistakes`, `e2e-calendars`, `e2e-layout` and the guide's part `hiding` passed. Not tried: a Mac.

Seen and left: the list below the fields shows, for a calendar that is not matched, the placing date counted over ("≈ Hush Moon -53", marked "not matched"),
also when the entry has its own date in that calendar.
