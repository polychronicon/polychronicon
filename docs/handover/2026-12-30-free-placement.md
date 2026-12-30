# Places by hand, and cards off their date (30 December 2026)

Part A of `docs/designs/free-placement.md`: point 1 of `docs/UPCOMING.md`, and the first half of point 13. Free placement itself is part B, and is not built.

## Where it is

*   **`src/core/places.ts`** has everything that gives cards their places. `layoutOf(p)` is the one way to the layout of a project. `keepPlaces(was, now)` runs on every change, because `App.tsx` wraps
    `store.update` and `store.restore`: it gives new cards a place, and keeps the others where they are when dates change. A new command needs nothing for it, as long as it uses that `store`.
*   **`ManualPos`** (`model.ts`): `tDay` is a moment between the first and the last date. With `dx` it is a distance in pixels to `tDay`, which is then the first or the last date, or nothing in a project without dates.
    Never work out a place from `tDay` alone: use `placeX` and `placeAt` (`layout.ts`).
*   **`NodePos`**: `x` is where the card is drawn, `own` is its own place, `dateX` is where its date is, and `wrong` is why it has a sign. `own` differs from `x` when a card made room.
    **Whether a card is on the wrong side is told by `own`,** or a sign would come and go with the zoom.
*   **`takeOverPlaces`** runs when a file without `arrange` is read that has `autoLayout` or an older version. It is the only user of `asBefore` in `layoutTimeline`, which has the rules of 1.0.1: do not change those.
*   **`WrongPlace.tsx`** has the sign and the reasons. The list of mistakes, "meant" and the counts of `show-mistakes.md` are not built; they can use both.

## Traps

*   **`timeline.json` can be missing because a sync is late.** An app that then gives cards places by itself writes a new file where the real one belongs, without the connections. `aside.noTimeline` stops
    that until the writer connects or places a card. `e2e-visibility` found this.
*   A card with a date has a place in `manual` too, which counts only with `offDate`. Without that check, projects of 1.0.1 show cards at out-of-date places.
*   In the true scale the project is zoomed to fit at opening, so there is no zoom to take places over at. `takeOverPlaces` uses a timeline of 1000 pixels wide.

## Checked against the code of before

3,000 random projects with 35,874 card comparisons, opened with the old and the new code, also after saving and opening again: always the same number of cards, and no undated card moved. 1,320 comparisons of dated cards
differ, in 447 projects: the old code had pushed those right of an undated card, and they now stand at their date. In 34 projects a row differs, always with such a card.

## Small choices

1.  Close to a crowd of dates in the compact view, a new undated card between two dated ones can still widen the gap, or push a close dated card 36 pixels. Otherwise they would overlap.
2.  When a change of a date would leave an undated card on the wrong side, it goes along to the right side, without a sign. A card that the writer dragged to the wrong side stays there.
3.  An undated card dropped in a crowd in the true scale takes the moment under the pointer. So it can get a sign although it looks right on the screen.
4.  "Follow auto-arrange" with auto-arrange on takes the place of the card away, as before.
5.  When a date is taken away and another given later, the card goes to that date.
6.  A copy of a card off its date is off its date too.
7.  The 📌 shows only while auto-arrange is on.
8.  Several cards that are dragged with an undated one in the hand catch where they were, so that dated ones stay at their date.

## The wheel during a drag (a fault from before, repaired after part A)

Turning the wheel while the view was dragged made the timeline jump at the next move of the mouse, and a dragged card, the selection box and a new connection were drawn beside the pointer. A drag remembered places on the timeline
from where it began, and the wheel changes what those mean. Now `Drag` (`Timeline.tsx`) holds only where the pointer is in the window and what it holds; the rest is worked out from the view and the layout of that moment. The
view is moved from `panFrom`, which the wheel makes begin anew. The box begins at a moment, so that what was in it stays in it. The last step of `e2e-places` tries every kind of drag with both kinds of wheel, in both scales.
