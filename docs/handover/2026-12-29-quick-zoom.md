# Zooming ended at the wrong place

Part of point 6 of `docs/UPCOMING.md`. Repaired.

## The two causes

1.  **Wheel steps that arrive before the next drawing.** The wheel handler in `Timeline.tsx` took the zoom and the view from
    the last drawing. Every such step started from the same values, so all but the last were lost, and as many steps out as in
    did not lead back. It happened in both scales, also with Ctrl+wheel (the size of the view).
2.  **A second scale.** `onZoomTime` in `App.tsx` built its own scale, with the dates of all entries and without the room for
    undated cards. Where the drawn scale differed (a stretch with undated cards, or a hidden entry with a date), one slow step
    was enough to move the date away from the cursor, in the compact scale. This is the likelier one of the two to be seen.

A selected card made no difference.

## Now

*   `onZoomTime(zoom, screenX)`: `zoom` turns the newest pixels per day into the new ones. `App.tsx` takes the scale before and
    after from `layoutFor`, the one the cards are placed with, and works out the date from the newest view, inside `setViewport`.
*   Ctrl+wheel also changes the newest view.
*   At the smallest and largest zoom the step does nothing more, and the date stays under the cursor. What went beyond the limit
    is not remembered: the steps back count from the limit, so they end further out, or in, than where zooming began.

The check is the last part of `scripts/e2e.mjs`. It sends the wheel steps inside the window, without a pause between them.
A real wheel or trackpad was not tried.

## Found and left

*   Shift+wheel and sideways scrolling still start from the drawn view (`Timeline.tsx`): quick steps can be lost, also between a
    zoom and a sideways step.
*   `setScaleMode` in `App.tsx` also builds its own scale, so switching Compact and True scale does not keep the middle where
    there are undated or hidden entries.
