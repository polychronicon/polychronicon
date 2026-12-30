# Jumping straight to a scale (30 December 2026)

Point 5 of `docs/UPCOMING.md`. A click on the box at the bottom left of the timeline, which names the scale, opens a list of the scales of the viewing calendar. A click on one goes there.

## Where it is

*   **The scales** come from `scalesOf` (`cal/ticks.ts`), which asks `chooseTickScale` at many zooms. So the list can't differ from what the axis does, and a change of a threshold needs nothing here. For the Gregorian kind of
    calendar: Days, Months, Years, 2 years, 5 years, Decades, Centuries, Millennia. "Aeons" is beyond the widest zoom. A calendar that only counts has one entry for each name that the badge can show.
*   **A jump** aims well inside a scale (`scaleAim`), at its closest marks: Decades goes to marks every 10 years. It is `jumpToScale` in `App.tsx`.
*   **The list** is the right-click menu (`ContextMenu.tsx`), which got `checked` and `note` for an item. **Point 9, "Room for the lines", is one more item in `openScaleMenu`.**
*   The badge is a button now. It stops the pointer, or the timeline would take it for a drag or a double click that makes a card. So a drag that begins on it no longer moves the view. A test that looks for the button "Compact" by its name finds the badge too: use `scale-compact`.

## What stays where it is

A selected card that is in view; else a card that stands across the middle of the view, the nearest to the middle of the height; else the date at the middle (`scaleAnchor`). A held card keeps its place on the screen, and the
scale is that of the stretch after its date. **The card counts for more than the date under it,** because where the compact scale shortens, one pixel can be years: a jump from the date at the middle then ended far from the card
that was looked at. In free placement the cards stand still and the line holds the date at the middle (`holdDay`).

## The compact scale

A stretch between two dates has a narrowest width (cards must not overlap) and widens only slowly with the zoom, so from a given place only some scales can be had; often few. The others say "in true scale" in the list, and
choosing one switches the view to True scale. `zoomForScale` finds the zoom in the compact scale, or says that there is none.

## Choices, not seen by the author yet

1.  Switching to the true scale, and not greying out the scales that the compact view can't show.
2.  A card across the middle is held like a selected one.
3.  A jump is no step for undo, like zooming with the wheel.
4.  The badge tells the scale at the middle of the view. With a selected card far from the middle in the compact view, it can name another scale than the one chosen.

## Found and left

*   **In the true scale, at a close zoom, cards far from the first date are drawn wrong.** The browser can't place anything beyond about 33 million pixels; at Days a card 2,500 years after the first one is already near that.
    This could be done with the wheel before. The limit (33,554,428 px) was measured in a browser; not looked at in the app. It concerns a jump to Days or Months in a long story.

## Checked

`scales.test.ts`; the last part of `scripts/e2e.mjs` jumps to each scale in both views, with the middle on a card, with a selected card, with an empty middle, in a window of 900 by 600 and in free placement; the guide's
check of the timeline has two steps. Not tried: a Mac, a calendar that only counts in the window.
