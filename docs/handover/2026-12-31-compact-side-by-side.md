# Compact with cards side by side (31 December 2026)

Points 16 and 17 of `docs/UPCOMING.md`. The reasons and the choices are in `docs/designs/compact-side-by-side.md`; this says where things are.

## Where it is

*   **`layout.ts`:** in Compact the line follows time only (`makeTimeScale`; `wide` makes room, for Room for the lines and for the places of 1.0.1). A card's place in the layout is its own place. Its row comes from `rowsOf`, which looks at the
    order of time and not at the zoom.
*   **`core/sideBySide.ts`:** `sideBySide` spreads the cards that have no room, and folds rows that don't fit. `dragTo`, `placesOfDrop`, `placeOfSpot` and `placeAfter` turn a spot on the screen back into a place. `lineToDate` is the faint line.
*   **`places.ts`:** `layoutOf` gives own places, `shownLayout` what is drawn. **What writes asks the first, what draws the second.** The first test of `sideBySide.test.ts` holds that: looking at 300 projects in every way leaves all files as they are.
*   **`zoomLimit.ts`:** `zoomStep` gets the zoom of the widest level.
*   **`Timeline.tsx`:** the faint lines are in a drawing under the cards. With the line of years at the top or bottom its cover would hide their last piece, so they are drawn a second time there, only on the cover.
*   **`App.tsx`:** `fits` is the number of rows that there is height for. An effect moves the view up or down when rows come or go. `onZoomTime` holds the nearest card if it stands beside its date.
*   **The level:** `view.zoom` in `project.json` is the zoom of the whole view. An effect keeps it, quietly, at each change, so that closing right after it loses nothing. Opening uses it; without it the project is fitted as before.
*   **Switching between the three views changes no zoom,** so the level stays and there and back ends where it began (`setScaleMode`; held by `e2e.mjs`). Choice 3 of `2026-12-31-room-view.md`, where Compact had to take another zoom, is past.

## Choices, not seen by the author yet

They are in the design, with the other ways and what each means for a writer: "Choices made in this design" has ten, and "Made while it was built" nine more.

## Good to know

*   **The date of a card is at its left edge** on the line of years.
*   A card that is dropped in a full row does not stay exactly at the pointer: cards of a row are at least 256 pixels apart, so it takes the place between its neighbours. With room it stays where it is dropped.
*   A card that is dropped alone in a row, but is connected with one that stands beside its date, can stand a little to the side, so that the connection does not point backwards.
*   In a shortened stretch the marks are coarser than the level, because finer ones could not be read: at Days a stretch of 51 years has marks of years.
*   Undo also brings back the zoom through time that was there at that step. That was so before.
