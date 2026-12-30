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

## Choices, not seen by the author yet

1.  When the cards don't all fit even at the limit, "Fit" still goes to the limit, to show as many as it can. It could leave the
    zoom as it is instead. The sample world in a window 1440 wide is such a case.
2.  With fewer than two different dates, or dates so close that no zoom parts them, there is no limit: the wheel acts as before.
3.  Out to the limit and as many steps back ends further in than it began, because the steps back count from the limit. The same
    holds at the smallest and largest zoom (`2026-12-29-quick-zoom.md`).

## What follows from it

*   Where "Fit" goes to the limit, no stretch is shortened any more, so the axis has no zigzags and no "≈ … years": the longest
    stretch is exactly as wide as it is in time there, and the shorter ones are wider. The same was true before when zooming out
    this far by hand.
*   The cards stand as close together as they go, so a card that is dragged sideways soon covers its neighbour. `e2e-places` and
    the guide's check zoom back in where they need room.

## Checked

*   Unit tests in `zoomLimit.test.ts`, among them 300 random projects; a part at the end of `scripts/e2e.mjs`; two checks in the
    part "timeline" of the guide's check.
*   Not tried: a real wheel or trackpad, a very large project (each step out lays the cards out up to about 25 times), a Mac.
