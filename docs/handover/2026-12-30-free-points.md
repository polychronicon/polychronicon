# The point of a connection lies on no card (30 December 2026)

Decided when the thirteen points were built. A line that passes behind a third card could have its point on or under that card, where the
triangle was not seen or covered the text. Now the point moves along its own line to the nearest free spot. The line stays as it was.

## Where it is

*   **`freePoints`** (`core/lines.ts`), after all lines are drawn: it changes `mx` and `my` only. `Timeline.tsx` calls it once for all
    connections, and for the dashed lines that have a sign.
*   A point is **free** when its middle is at least 7 from every card. Free points stay exactly where they were.
*   A covered one takes the nearest spot along the line that is free and off the arrow head. Within 24 further, a spot with 12 of room is
    preferred, and points that move keep 18 from other points where the line has room for that.
*   A line without a free spot keeps its point in the middle.

## Traps

*   The result depends on the cards and lines only, not on the window or the zoom. That is why the point does not move while the view does,
    and changes sides once while a card is dragged past.
*   `lineBetween` gets `others` only for close cards. `freePoints` needs all cards that show.

## Choices, not seen by the author yet

1.  The dot moves like the triangle: they are one point.
2.  The triangle of a dashed line over hidden entries moves too.
3.  The window plays no part: the nearest free spot can be outside it while a further one is inside.
4.  A point that nothing covers stays, also when it touches a card (7 from its middle; the triangle is 10.5 to its edge).

## Found and left

*   Zoomed far out with Ctrl, the point keeps its size on the screen and can still reach over a card.
*   The strip of eras, and the axis at the top or bottom, can lie over a point. Only cards are looked at.
*   Two free points that lay on each other before still do.

## Checked

*   Unit tests in `lines.test.ts`, with 300 random arrangements. Each rule was taken out once, and a test failed.
*   The last part of `e2e-mistakes`, and one step in `docs/guide/check-guide.mjs`.
*   500 connections: working out the points adds about 1 ms (400 cards, short connections), 2 ms (long ones) and 5 ms (600 cards close
    together). Drawing the lines took 0.3 to 4 ms in the same measurement.

Not tried: a touch screen or pen, and a Mac.
