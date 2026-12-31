# Room for the lines (30 December 2026)

**Replaced on 31 December 2026:** it is a view now, and `core/room.ts` is gone. `docs/handover/2026-12-31-room-view.md`

Point 9 of `docs/UPCOMING.md`. The last item of the list of scales (the badge at the bottom left) zooms in until no line between connected cards needs extra bends. It zooms once; it is no state.

## Where it is

*   **`src/core/room.ts`** finds the zoom (`findRoom`) from the layout as it is at each zoom. What needs a bend is `needsMoreBends` (`lines.ts`), and nothing else.
*   **`App.tsx`:** `roomIn`, `roomMode`, `roomForLines` and the menu item in `openScaleMenu`. The view is moved like after a jump to a scale (`zoomTo`, which both use), also when the zoom stays.

## How the zoom is found

Rows change with the zoom, so more zoom is not always better. The zoom is doubled from the present one up to the widest, and narrowed down below the first step that leaves the fewest bent lines. A better zoom that lies wholly between two steps
is not seen. Two cards at one date are not looked at: no zoom moves them apart. A card off its date is looked at, whatever its date.

The widest zoom is `MAX_PX`, or less where the last card would pass 33,000,000 pixels on the screen (`FARTHEST`). That matters in the true scale.

## Choices, not seen by the author yet

1.  **It never zooms out.** In the compact view cards of different dates have room at any zoom, so the smallest zoom that is enough would be the widest view there is. When there is room already, a message says so.
2.  When the compact view can't free as many lines as the true scale, the list says "in true scale", and the item switches to it. There the smallest zoom that is enough is taken, whatever the zoom was before.
3.  What is left is told in one message, only after it was chosen.

## Speed

With 1,000 cards: opening the list takes up to 0.2 s more, choosing the item up to 0.5 s (the core alone, measured in a unit test, not in the window).

## Checked

`room.test.ts`; in `scripts/e2e.mjs` after the jumps, both scales and free placement; one step in the check of the guide. In `e2e.mjs`, the check that a jump in free placement changes the time axis read the labels with `innerText`, which gives nothing
for text in a drawing: it compared only how many there were. It reads `textContent` now. Not tried: a Mac, a project large enough to meet the limit of 33 million pixels in the window.
