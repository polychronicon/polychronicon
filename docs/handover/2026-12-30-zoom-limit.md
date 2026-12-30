# Zooming out in the compact scale: "Fit", and a limit

The first two points of `2026-12-29-compact-view.md` under "Open, for the author". Both are built.

## The limit

The zoom at which every stretch between two dates is as narrow as the cards allow. Further out only the axis outside the dates
changes. `src/core/zoomLimit.ts` finds it in the real layout, because the room for cards without a date is shared between stretches:
with that, it is not simply the longest stretch against the width of a card. It is found anew at each step, so a change of dates
moves it.

*   A step out stops at the limit. From the limit, or from further out, a step out does nothing and is no change of the project.
*   A step in from further out than the limit counts from the limit, so the first one moves something.
*   The wheel is the only way to zoom time out step by step. "Jump to a scale", "Compact" and "True scale" keep their own rules.
*   The true scale and free placement have no limit.

## "Fit"

In the compact scale it zooms time out only when the cards are wider than the view at the smallest size that "Fit" uses (0.7), and
only as far as that needs, at most to the limit. It never zooms in. The fit at opening does not zoom: it would change what was
saved. Only the width counts, as before: rows that are higher than the view are not helped by a zoom through time.

## Choices

Decided while building. Each has the pick first, then the other way and what it would mean for a writer.

1.  **The cards don't all fit even at the limit:** "Fit" goes to the limit and shows as many as it can. The sample world in a
    window 1440 wide is such a case.
    Other way: leave the zoom. The axis would keep its shortened stretches and their "≈ … years", and cards would not be pushed
    close together, but fewer cards would be in view, and "Fit" would seem to do nothing to time.
2.  **Fewer than two different dates, or dates so close that no zoom parts them:** there is no limit, and the wheel acts as before.
    Other way: take no step out. The wheel would seem dead in a new project with one date, and the years on the axis could not
    be changed with it.
3.  **Steps back count from the limit,** so out to the limit and as many steps back ends further in than it began. The same holds
    at the smallest and largest zoom (`2026-12-29-quick-zoom.md`).
    Other way: remember the steps that went beyond. As many steps back would end where zooming began, but the first of them
    would move nothing, which is the fault that was to be repaired.

## What follows from it

*   Where "Fit" goes to the limit, no stretch is shortened any more, so the axis has no zigzags and no "≈ … years": the longest
    stretch is exactly as wide as it is in time there, and the shorter ones are wider. The same was true before when zooming out
    this far by hand.
*   The cards stand as close together as they go, so a card that is dragged sideways soon covers its neighbour. `e2e-places` and
    the guide's check zoom back in where they need room.

## Checked

*   Unit tests in `zoomLimit.test.ts`, among them 300 random projects; a part at the end of `scripts/e2e.mjs`; two checks in the
    part "timeline" of the guide's check.
*   Not tried: a real wheel or trackpad, a very large project, a Mac. A step out that reaches the limit
    lays the cards out up to about 25 times, once; a step out at the limit or beyond it, 4 times.
