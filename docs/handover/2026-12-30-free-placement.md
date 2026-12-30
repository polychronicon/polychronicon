# Places by hand, and cards off their date (30 December 2026)

`docs/designs/free-placement.md`, points 1 and 13 of `docs/UPCOMING.md`. Built in two parts: by hand and auto-arrange first, then free placement (the last heading here).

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

## Free placement

*   **`shownLayout(p)`** (`places.ts`) is the layout as the writer sees it. In free placement it puts the cards of `layoutOf` at `project.free`, without `dateX`, `wrong` or 📌, so signs, the catch at a date and "Back to its date" stop by
    themselves. `layoutOf` still gives the places by hand or of auto-arrange, whatever is on.
*   **`keepFree`**, a part of `keepPlaces`, gives every card a free place as soon as `free` or `view.free` is there, and the first time takes over where the cards stand. `keepManual` goes on while free placement is on, so both sets are complete.
    It needs the room beside the line (`axisHalf`), which depends on the eras and the zoom of the view; without it the cards jump when free placement is turned on.
*   **`view.lineAt`** is how far the line is moved from where it is otherwise. The wheel and the scale change it, so that the date under the pointer stays (`holdDay` in `App.tsx`). A change of dates moves it too: seen from a dated card that kept its
    date, never from the first date, because another main calendar gives every date another number.
*   `timeline.json` that is still missing: `waits` counts free places too. The first card that is dropped gives all cards their place in both sets, or the connections that come later would push the others.
*   `aside.free` holds the free places of entries whose file is missing. The history compares and restores `free`, and whether free placement was on.
*   A test that compares places by hand before and after free placement compares `manual`, not pixels: the wheel changed the zoom, and a card between two dates stands at a moment.

**Small choices**

1.  With the line hidden the wheel zooms the whole view.
2.  "Re-arrange" is there in free placement, and changes only the free places.
3.  "Axis top", "Middle" and "Bottom" are one setting for both ways. In free placement they move only the line, but by hand the cards then stand on the other side too.
4.  A new card beside one that stands elsewhere here goes beside that one, not to the same spot as by hand.
5.  A connection that is dropped to the left of where its first card stands by hand gives the new card a place beside that card there, or it would be marked.
6.  "Fit" brings the line back to the cards. Opening a project does not: the line stays where it was.
7.  When free placement is turned on or off, the card nearest to the middle of the view stays where it is on the screen.
8.  Restoring an earlier version from before free placement takes the free places away, as everything else that was not there then. Undo brings them back.
9.  A selected card lies over the others, so that one of a pile can be seen by a click.
10. The menu has no "Exclude from auto-arrange" in free placement.
11. Hiding the line is saved in the project, and is no step for undo, like the scale and the place of the line.
12. The checkbox made the toolbar 135 pixels wider. A maximised window of 1920 pixels, where the buttons could stand on one row, now has two. How wide it has to be depends on the name of the project.

Checks: `freePlaces.test.ts`, and step 10 of `e2e-places`. 30 protections in the core and 12 in the window were broken one at a time, and each was caught.
