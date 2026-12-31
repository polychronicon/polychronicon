# Never out at the top or bottom (31 December 2026)

Point 18 of `docs/UPCOMING.md`: a jump to a level, or another view, puts no card out of sight at the top or bottom. Where True scale or Room for the lines would, Compact stands in, with a message, and the chosen view comes back at the next level that fits.

## What the core has (`src/core/onScreen.ts`)

*   `nearestCard`: the card that a jump holds on to.
*   `landing`: where the view is after a jump, and which cards are cut off at the top or bottom, also in part. The nearest card comes to the middle sideways and keeps its height, and when all cards
    across the width shown fit, the view moves up or down as little as it takes.
*   `viewAt`: the view that a level is shown in. The chosen one, unless cards are cut off there and fewer in Compact.
*   `fitsFrom`: from which level on a view fits, for the message.

Free placement does not ask any of this: cards stand still there.

## In the window

*   **What is chosen and what is shown.** `view.scaleMode` is what is shown, so all that draws reads it as before. `view.chosen` (`'true'` or `'room'`) is there only while Compact stands in, and is saved. `chosenView(view)` in `model.ts` gives what the writer chose.
*   **`zoomTo` in `App.tsx`** is the one way for a jump and for another view. It asks `viewAt`, sets or clears `chosen`, and gives the message.
*   **There and back ends at the same place:** the card that the jump held on to is in the middle in Compact too, so the next jump holds on to it again. The zoom is that of the level in every view.
*   **Files:** a jump that makes Compact stand in is no difference between two files (`contentOf` in `synced.ts` compares the chosen view).
*   **The menus** tick the chosen view, with the note "Compact stands in" (`scaleItems`).

## Choices

Decided by the author: which cards count, moving the view first, the chosen view that comes back, choosing the true scale at a level where it does not fit, and that Compact stands in only when it cuts off fewer cards. Decided while building, not seen by the author yet:

1.  **`scaleMode` is what is shown, and the new field is what was chosen.** Other way: the reverse. Every place that draws would have to ask which of the two holds, and one that was missed would draw another view than the rest.
2.  **"From Years on" means that Years and all closer levels fit.** Other way: the next closer level that fits. The message could then name a level with one beyond it that does not fit.
3.  **When not all cards fit even after moving, the view stays where the jump put it.** Other way: move to where the fewest are cut off. The card that the jump holds on to would then leave its height for nothing the writer can see.
4.  **While Compact stands in, the wheel stays in Compact,** also at a zoom where the chosen view would fit; the next chosen level brings it back. Other way: switch back during the wheel, which makes the cards jump under the pointer.
5.  **The message comes at every jump that ends in a stand-in,** and stays for 7 seconds instead of 3.5. Other way: only at the first. The writer could then pick a level and get another view without a word.
6.  **Free placement:** the rule does not hold there. A jump or a choice there shows the chosen view again. Switching free placement on or off changes no view by itself.
7.  **Choosing Compact while it stands in** moves nothing: it only becomes the choice.
8.  **A lower window, other cards or another place of the line** do not make Compact stand in by themselves; the next jump does. Other way: switch at once, which would change the view while the writer works on something else.
9.  **While Compact stands in, a jump holds on to the card nearest to the middle in Compact,** which is what the writer sees. Other way: the card that would be nearest in the true scale, which is not on the screen. That was tried: in a crowded
    project the way back then ended at another card.

## Good to know

*   Compact can still cut cards off when the view itself is zoomed in, because folded rows don't count that zoom. So `viewAt` compares the two.
*   The level in the message is worked out for the card that the jump held on to. When the writer has moved the view since, another card is the nearest, and the levels that fit can differ.

## Checked

*   `onScreen.test.ts`, `format.test.ts`, `synced.test.ts`, `viewItems.test.ts`.
*   `scripts/e2e-stay.mjs`: thirty scenes in a hundred years, and nine scenes of one date, at every level, in both views, with the line at each place; the sample world in a low window; the message, the menus, there and back, the wheel, "Fit", free placement, closing and opening.
*   In the sample world at Millennia it depends on the window and on the card that the jump holds on to whether the true scale fits after the view moved up or down. When it does not, Compact stands in.
*   Eight protections in `zoomTo`, `setScaleMode` and the menus were broken one at a time, and `e2e-stay` failed each time. Not proved that way: that `zoomTo` asks `rowsFor` for the rows of Compact before it is shown.
*   `e2e.mjs` has two new expectations: in the true scale at Millennia Compact stands in, and a jump with no card in view brings all cards across the width into view, not only the nearest.
*   All window suites, and the part `timeline` of the check of the guide. Not tried: a Mac, and a jump to a stand-in with the view zoomed in with Ctrl and the wheel.
