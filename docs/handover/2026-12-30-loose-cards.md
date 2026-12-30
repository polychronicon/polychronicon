# Cards without a date and without a connection stand side by side (30 December 2026)

"Decided when the points were built" in `docs/UPCOMING.md`, point 1. They all started at the first date, one under the other. Now their automatic place is a row before the first date, the oldest at the left,
next to each other as cards that follow by order do (`STEP_PX`). The code is `looseRow` in `layout.ts`; the tests are `looseCards.test.ts`.

*   Only the automatic place changed: auto-arrange, "Re-arrange" in free placement, and a card that never got a place. Saved places stay, and a project from 1.0.1 opens as before (`asBefore`), also the sample.
*   A card that was put in the row (the row next to the line), and a hidden one with a place there, keeps its spot; the others stand beside it.
*   With auto-arrange off, the cards that are there have places. A new one takes the next free spot, which is further left, so there the newest is at the left.
*   Without any date there is no first date: the row begins where the line does and grows to the right.
*   In free placement a new loose card goes further along the row until it covers no card (`keepFree`): the free places can differ from the others.
*   A dated card without a connection, near the first date, can now be a row nearer to the line: the pile is no longer in its way.

## Limits, for the author

*   **A long row and "Fit".** A card takes 270 pixels, and "Fit" and opening never zoom out below 70%, and then begin at the left. In a window 1,200 pixels wide the first date is out of sight from about 7 loose
    cards on; with 200, the row is 54,000 pixels long. Dates and rows of other cards are not changed by it.
*   **"Re-arrange" by hand** leaves a loose card that has a place where it is (`held` in `layout.ts`), as before. So an old pile stays.
*   With auto-arrange off, a date that is added before the first one does not take the saved row along: it stays where it was, and is then no longer before the first date.
*   In a project without any date, the first date given to one card leaves the saved places of the others where they are around it: newer ones are then right of the first date.
