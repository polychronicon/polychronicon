# A card in the middle of a connection (30 December 2026)

Point 11 of `docs/UPCOMING.md`. Built: the point on a connection, dot or triangle, can be dragged onto a card. A to B becomes A to the card to B.

## Where it is

*   **`putBetween`** (`core/ops.ts`) does all of it in one change, so one undo puts it back. The old connection stays, with its id and all that it
    holds, and now ends at the card. Where A to the card is there already, that one stays, and the old note goes below its own.
    A circle on either side is refused with the reason of `checkConnect`, asked without the old connection.
*   **`Timeline.tsx`**: the drag `between`. `middleAt` asks `putBetween` what would happen, and `orderReason` on the result, for both halves. A
    drop onto one of the two ends does nothing.

## Traps

*   **The pointer is taken only when the point moves** (more than 4 pixels). Taken at once, the click that opens the note goes to the timeline.

## The dashed line past hidden cards

It has no point of its own. Where a connection behind it has a mistake, its sign stands there; dragging that does nothing. A click selects the
connection behind it, as before.

## Small choices, not seen by the author yet

1.  While the point is dragged, a box beside the mouse says what will happen: "“A” → “card” → “B”", or where it is over no card, "Drop on a card to put it between “A” and “B”."
2.  Over a card, the two new lines show, and the old line is faint. Elsewhere, lines run from both ends to the mouse.
3.  Both halves can be against the dates. Then the box has both reasons.
4.  A circle shows its reason in red while the point is over the card, and again as a message after the drop.
5.  Escape and a right click cancel, as for a new connection.

## Checked

`between.test.ts`, the last parts of `e2e-mistakes`, and one check in `docs/guide/check-guide.mjs`. Each protection was taken out once, and a check failed.

Not tried: a touch screen or pen, and a Mac.
