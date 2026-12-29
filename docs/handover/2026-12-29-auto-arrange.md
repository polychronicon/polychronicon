# In which row auto-arrange puts a card (29 December 2026)

Point 7 of `docs/UPCOMING.md`. The code is `placeLanes` in `src/core/layout.ts`, the tests are `src/core/layout.test.ts`, and the guide has the
short version ("Where auto-arrange puts a card"). Only the row was changed. How far to the right a card stands, how connections are drawn, and
whether auto-arrange is on at first were left alone. Nothing changes in the files of a project.

## The rules

Row 0 is the first below the axis, 1 the next one down; -1 is the first above it. "Room" is the width of a card plus the gap beside it.

1.  **A card placed by hand keeps its row.** Only when it would cover another one placed by hand does it go to the nearest free row. That can happen
    after the axis moved. With auto-arrange on, "by hand" is a card with 📌, or a card without connections that was put somewhere.
2.  **Connected cards that follow each other form a line, and a line has one row.**
    *   Several cards after one card: the earliest goes on in the line. With the same date, that is mostly the one that was connected first. The others
        begin lines of their own, as branches.
    *   A card after several cards goes on in the line that began first, of the lines that have not gone on already.
    *   A connection that skips cards (A to D, beside A to B to C to D) changes nothing.
3.  **Lines choose their row in the order in which they begin.** With the same beginning, a branch goes before a line that stands by itself.
    *   A line takes the nearest row in which no other line runs from its first card to its last. So no other card stands on a connection
        between two cards of a line, except one that was placed there by hand.
    *   "Nearest" is counted from the axis (row 0, or -1 with the axis at the bottom). For a branch it is counted from the card that it comes from; from
        several, the one whose line began first.
    *   Below comes before above: 0, 1, -1, 2, -2. With the axis at the top there are only rows below, at the bottom only rows above.
    *   A branch never uses the row of the line that it left, also when that row is free further on: it would look as if the line went on.
4.  **A card leaves the row of its line only when there is no room for it:** the card before it is too close, or a card placed by hand stands there. It
    goes to the first row with room, away from the axis. The next card with room is back in the row.
5.  **Cards without connections come last,** from left to right. Each takes the row nearest to the axis with room, and stands on no connection that runs within a
    row. With the same date they go in the order in which they were made.
6.  **Placing a card of a line by hand moves only that card.** The others keep the row of the line. When a line *begins* with cards placed by hand, it
    goes on in the row of the last of them. So the first card takes its line along, and a new card after one placed by hand comes beside it. This also holds
    for a new card with auto-arrange off.

What follows from them: a new card without connections never moves a connected card up or down. What can move others: a new line that begins earlier than others in the same time, a connection
that joins two lines, or a card that makes the first card of a line an earlier one.

## What was wrong

| What was seen | Why |
|---|---|
| A strange card stood in the middle of a connection, as if it belonged to it | Only the places of cards were taken, not the connection between them |
| A line jumped to another row halfway, and stayed there | A card without connections with the same date, or an earlier one, had taken the place |
| A card with two connections coming in went a row down, and all after it | Only the connection that was made first counted. In a line with a second connection A to D, that is A, whose row was "used" already |
| Cards close in time went down like stairs without an end: in a test, 2,000 connected cards took 2,000 rows | Each card started from the row of the one before it, and never went back. Now that takes 4 rows |
| Dragging one card took all cards after it along | The same |
| Cards with the same date could change places after the project was opened again | Their order was that of the files, by name. `timelineView` in `visibility.ts` now puts them in the order in which they were made |

## Choices, not seen by the author yet

Each time the simplest rule was taken. The other one:

1.  The earliest card goes on in the row. Other: the branch with the most cards does, so that a short side story never takes the row of the main story.
2.  A card dragged out of a line goes alone. Other: the cards after it come along, as before.
3.  A long connection keeps its row free, also over centuries, so a timeline can become some rows higher. Other: strange cards may stand on a connection when
    the gap is long.
4.  Lines are ordered by their beginning. Other: the line with the most cards next to the axis. Then one more card could make two lines change places.
5.  A card placed by hand on a line stays there, and the line does not make way. Other: the whole line moves to another row.

## Checked

*   Tests for every rule; each protection in `placeLanes` was removed once, and a test failed each time. 300 random projects: no card covers
    another, and a new card without connections moves no connected one.
*   Pictures before and after of the sample and of eight projects: a skipping connection, cards between connected ones, a crowd on one day, branches, cards without a
    date, cards placed by hand, long gaps, and close cards in the true scale; three of them with the axis at the top and at the bottom too.
*   2,000 cards take 10 to 30 ms, where it was 2 to 30 ms.

## Found and left

*   All cards without a date and without connections start at the same place on the left, so they stand in a pile there. That is about left and right.
*   A connection between two rows can run behind a card, most of all between close cards in the true scale. That is point 8.
*   Two lines can stand in one row one after the other, without a connection between them. Only the missing arrow shows that they do not belong together.
