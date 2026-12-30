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

*   **"Re-arrange" by hand** leaves a loose card that has a place where it is (`held` in `layout.ts`), as before. So an old pile stays.
*   With auto-arrange off, a date that is added before the first one does not take the saved row along: it stays where it was, and is then no longer before the first date.
*   In a project without any date, the first date given to one card leaves the saved places of the others where they are around it: newer ones are then right of the first date.
*   A new scene from the novel view can stand outside the view: it takes another way than “+ Entry”, and switching to the timeline shows it where it was left. The scene is found through Entries, “Find on timeline”.

## The first and the last year on the axis

With cards without a date before the first date, its year was not written: a label had to fit inside the counted stretch, which ends 16 pixels past the date (`Timeline.tsx`). The same held for the
last date with an undated card after it. Now a label of the counted stretch can reach past its end, and "← undated" or "undated →" stands further out when the two would lie on each other.
The check is part 12 of `e2e-places`: both ends, both scales, far in and far out, the three places of the axis.

## Choices, not seen by the author yet

Each with the other ways.

1.  **One row, however long.** Other: wrap after some cards into a block of several rows; or a button that folds the loose cards away.
2.  **Opening and "Fit" with a long row begin at the story** (`fit` in `App.tsx`): when all cards don't fit at the smallest size that "Fit" uses, the view begins at the first date, or at a card left of it
    that is not in the row, with room for the newest card of the row beside it. The rest is reached by dragging. That row is left out when "Fit" zooms the time, and only cards in the width shown
    count for the height. Other: zoom out until all shows, which makes 200 cards unreadably small; or begin at the left end, which shows only loose cards. Not in free placement or without any date. Checked in part 13 of `e2e-places`.
3.  **A new card with auto-arrange off goes to the left end.** Other: a row further from the line, at the right end; or move the others along, which breaks the rule that nothing moves by itself.
4.  **"Re-arrange" by hand keeps loose cards that have a place.** Other: it puts all of them in the row, except pinned ones.
5.  **The sample and projects from 1.0.1 keep their places.** Other: none that keeps the rule, as far as projects from 1.0.1 go.
6.  **“+ Entry” goes to the new card** (`comeIntoSight` in `App.tsx`): sideways only, only as far as it takes, with 40 px beside it; the zoom stays. Other: the view stays, and the card is found through Entries.

## Two tests that had to change

*   `e2e.mjs`, the middle button: six new cards were to stand in rows of their own. Without a date they are now side by side, so they get a year, and there are eight: six dated ones stand
    not quite as high as the old pile.
*   `e2e-layout.mjs`: it renamed months that the date of the match between its two calendars names, so the calendars counted as not matched. Not caused by this piece.
*   The guide's check, part "novel": it presses F before it clicks the new scene, which is left of the view.

*   `e2e-layout.mjs`, further on: with the calendars matched again its project had no mistake left for the list of mistakes, so one entry now has a date with a month that no calendar has. The date of
    the match took "Harvest": "Highsun" got a name that other steps look for on a card.

With that date the step found a fault that was there before: a long unreadable date made the entry list and the list beside the timeline scroll sideways. Repaired in `styles.css` (`.ei-meta`,
`.tl-row-meta`, and the second column of `.tl-row`).
