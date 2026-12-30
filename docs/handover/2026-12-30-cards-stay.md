# Cards stay when a connection is made (30 December 2026)

With auto-arrange off, an ordinary new connection could move a card that had a place. Three faults are repaired, in `layoutTimeline` (`layout.ts`) and `keepManual` (`places.ts`). With auto-arrange on only a
pinned card stands elsewhere than before. The tests are under "a new connection moves no card that has a place" in `places.test.ts`.

1.  **Room for a card that stands elsewhere.** A dated card steps 36 pixels past each card before it, also past one without a date. It did so for a card that the writer had put before the date before it,
    or after the date after it, so it moved 72 pixels or more, and could push a third card into another row. Such a card (`away`) gets no room now.
2.  **Between two dates that clash** a card has no sign. So it was pulled beside a card before it that had made room, over any distance. A card whose own place is before that card stays now.
3.  **A card that showed without a place** (its file came before `timeline.json`) got one from the layout with the new connection. It gets the one where it stood.

What stays as it was, because it is meant: the small step beside a card of the same date (`MIN_ORDER_GAP`). Several cards of one date can add up to 108 pixels and more.

One test changed ("each gets a place at once, and moves no other"): a card that a new card is put before goes back from beside another to its own place, and has the sign. Before, the test did not look there,
because a dated card moved in that case.

Projects of 1.0.1: cards without a date stand where 1.0.1 had them. A dated card that the old app had pushed right of a card that stands elsewhere now goes further back to its date, which is what
"Projects of 1.0.1" in `docs/designs/free-placement.md` asks for.

**A card with a 📌** stays where it was put, also with auto-arrange on: that is decided. Between two dates that clash it was pulled beside a card that had made room, like the card of point 2; that is repaired too.
It still makes the small step beside a card of the same date. Pinning saves the card's own place, not where it is drawn (`App.tsx`), so without that step a card would jump when it is pinned.

## The small step over a card placed by hand

Decided by the author: neither card changes row, and the card at its own place lies on top. `byStep` in `placeLanes` leaves the rows where the two would not cover each other at their places, and
`NodePos.stepped` says which card stepped aside. Drawing that one underneath is still to be built (`Timeline.tsx`), so until then the order of the drawing is that of the layout.

With auto-arrange on this holds for pinned cards: they keep their row and choose it before the others, and a card without a pin takes another row. Decided by the author too.
