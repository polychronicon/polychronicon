# A line goes round a card in its row (31 December 2026)

A connection between two cards of one row ran straight behind a card between them. It then looked like the connections between neighbours: A to C and
B to D read as A, B, C, D. That came up when a card that is dropped between two others began to stay in their row (point 16 of `docs/UPCOMING.md`).

## Cause

`lineBetween` draws one level S between cards that stand well apart, and does not look at other cards (choice 3 of `2026-12-29-lines.md`). In one row that S is a straight line
at half the height of the cards, so all of it is hidden behind a card between the two. It was so in all three views, and in free placement for cards at about the same height.

## The rule

*   **`aroundCards`** (`core/lines.ts`) comes after `lineBetween` and before `freePoints`. It changes only lines between two cards of one row that are not close (`needsMoreBends`) and
    whose S passes behind another card. All other lines are the same objects as before.
*   Such a line leaves the bottom of its first card, runs level below the row, and comes up into the second. For rows above the line of years: the top, and above the row.
    So it runs away from the line of years, its numbers and its strip.
*   Between two rows there is 28. A level stretch is 14 or 21 from the cards. Lines that overlap take different tracks, the shorter line nearest to the cards; then the two
    tracks on the other side of the row.
*   A card placed by hand can stand in the way there. The line then runs past that one too, on the side where that is shorter.
*   The points of these lines keep 18 apart from all others, also when no card covers them (`freePoints`).
*   Dashed lines over hidden entries follow the same rule.
*   The line has two bends more than one curve can have: `Line.ends`. `curve` is its level stretch, with the point on it. `pathBetween` takes the ends as well.

*   **It runs at each step of the wheel and each move of a dragged card,** so it must not ask every line about every card. `nearby` sorts the cards by `x` once and looks only at those beside the line.
    1,000 cards in 5 rows with 1,499 lines, 368 of them round a card: 2.7 ms instead of 44. 3,000 cards with 4,499 lines: 7 ms instead of 329. When a third of the lines of 1,000 cards
    reach over up to all others, it takes 6 to 8 ms.

No card moves, and nothing in the files of a project changes.

## Choices, not seen by the author yet

1.  **Below or above the row, with a level stretch.** Other ways: one wide arc, as between cards that almost touch; over a long way it is nearly flat at its ends, and the arrow
    does not seem to belong to it. Or a lower row for the card, as before point 16: that takes back a decision.
2.  **Away from the line of years.** Other way: always below. For rows above the line of years the connections would run over its numbers.
3.  **Two tracks on each side.** Other way: more tracks, closer together, which look like one thick line. With more than four lines over the same stretch, some lie on each other;
    their points are still apart.
4.  **Only lines within one row.** A line to another row can still pass behind a card on its way. It comes out again and shows where it goes, and its point is moved beside the card. Other way:
    lead every line round every card, which gives many more bends in a full timeline.
5.  **The line leaves near the middle of the card, not at its right side,** where the ring for a new connection is. Other way: from the ring and then down, which puts more lines into the
    room of 56 between two cards.

## Found and left

*   While the point of a connection is dragged over a card, the two lines shown for that moment run straight, also behind cards.
*   A line that has to go past several cards placed by hand below each other can cross one of them with its upright piece.
*   With the arrow of one line and the level stretch of another below the same card, the two cross.

## Checked

*   Unit tests in `lines.test.ts`. Ten parts of the rule were broken one at a time, and a test failed each time.
*   The lines are the same as before `nearby` came: 5,000 random arrangements, with cards at any height and over each other. A test compares 600 with the plain way.
*   Part 15 of `e2e-places`: the sample world with a card dropped between two others, in the three views, along the lines as they are drawn. It fails on the code without the repair.
*   The last part of `e2e-mistakes` expected a line in one row to stay when a card is held over it. That is no longer so. It now checks both: in one row the line goes round,
    and between two rows the line stays and its point moves.
*   Two steps in `docs/guide/check-guide.mjs timeline`.

Not tried: a Mac, and a real project with hundreds of connections in one row.
