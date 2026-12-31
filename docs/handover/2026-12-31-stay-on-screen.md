# Never out at the top or bottom (31 December 2026)

Point 18 of `docs/UPCOMING.md`. **Only the core is built** (`src/core/onScreen.ts`): nothing in the app uses it yet. The part in the window follows when points 16 and 17 are in.

## What the core has

*   `landing`: where the view is after a jump, and which cards are cut off at the top or bottom, also in part. It has the rule of `zoomTo` in `App.tsx` (the nearest card comes to the middle sideways and keeps its height), and one more: when all cards
    across the width shown fit, the view moves up or down as little as it takes.
*   `viewAt`: the view that a level is shown in. The chosen one, unless cards are cut off there and fewer in Compact.
*   `fitsFrom`: from which level on a view fits, for the message.

Free placement does not ask any of this: cards stand still there.

## The plan for the window

1.  **What is chosen and what is shown.** `scaleMode` stays the view that is shown, so all that draws reads it as now. A new field of the view, `chosen` (`'true'` or `'room'`), is there only while Compact stands in. It is saved in `project.json`, so a
    project opens with what was shown; like `pxPerDay` it is no difference between two files (`contentOf` in `synced.ts`).
2.  **A jump** asks `viewAt` with `chosen ?? scaleMode`. When Compact stands in, `chosen` is set; when the chosen view fits, it goes.
3.  **Choosing a view** asks the same at the level that is shown. Compact chosen by the writer takes `chosen` away.
4.  **The wheel and "Fit"** never switch the view.
5.  **The message** says that Compact stands in, and from which level on the chosen view fits, or that it fits at none.
6.  **The menus** tick `chosen ?? scaleMode`, with a note that Compact stands in.

## Choices

Decided by the author: which cards count, moving the view first, the chosen view that comes back, choosing the true scale at a level where it does not fit, and that Compact stands in only when it cuts off fewer cards. Decided while building:

1.  **`scaleMode` is what is shown, and the new field is what was chosen.** Other way: the reverse. Every place that draws would have to ask which of the two holds, and one that was missed would draw another view than the rest.
2.  **"From Years on" means that Years and all closer levels fit.** Other way: the next closer level that fits. The message could then name a level with one beyond it that does not fit.
3.  **When not all cards fit even after moving, the view stays where the jump put it.** Other way: move to where the fewest are cut off. The card that the jump holds on to would then leave its height for nothing the writer can see.
4.  **While Compact stands in, the wheel stays in Compact,** also at a zoom where the chosen view would fit; the next chosen level brings it back. Other way: switch back during the wheel, which makes the cards jump under the pointer.

## Good to know

*   Compact can still cut cards off when the view itself is zoomed in, because folded rows don't count that zoom. So `viewAt` compares the two.
*   The level in the message is worked out for the card that the jump held on to. When the writer has moved the view since, another card is the nearest, and the levels that fit can differ.

## Checked

`onScreen.test.ts`: by hand, 300 random projects against the drawn places, and thirty scenes in a hundred years with the line at the top, in the middle and at the bottom. Each protection was broken once, and a test failed. Not looked at in the window, as nothing uses it yet.
