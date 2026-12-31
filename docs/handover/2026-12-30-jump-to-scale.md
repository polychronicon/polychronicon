# Jumping straight to a scale (30 December 2026)

Point 5 of `docs/UPCOMING.md`. A click on the box at the bottom left of the timeline, which names the scale, opens a list of the scales of the viewing calendar. A click on one goes there.

## Where it is

*   **The scales** come from `scalesOf` (`cal/ticks.ts`), which asks `chooseTickScale` at many zooms. So the list can't differ from what the axis does, and a change of a threshold needs nothing here. For the Gregorian kind of
    calendar: Days, Months, Years, 2 years, 5 years, Decades, Centuries, Millennia. "Aeons" is beyond the widest zoom. A calendar that only counts has one entry for each name that the badge can show.
*   **A jump** aims well inside a scale (`scaleAim`), at its closest marks: Decades goes to marks every 10 years. It is `jumpToScale` in `App.tsx`.
*   **The list** is the right-click menu (`ContextMenu.tsx`), which got `checked` and `note` for an item. **Point 9, "Room for the lines", is one more item in `openScaleMenu`.**
*   The badge is a button now. It stops the pointer, or the timeline would take it for a drag or a double click that makes a card. So a drag that begins on it no longer moves the view. A test that looks for the button "Compact" by its name finds the badge too: use `scale-compact`.

## What stays where it is

Decided by the author on 30 December 2026, in place of what was first built. The card whose middle is nearest to the middle of the timeline, in both directions, comes to the middle sideways. A selected card does not count more, and when no card is
in view it is the nearest one outside. Hidden cards never count. It keeps its height on the screen, unless it would then not be fully in view (below an axis that is at the top, or above one at the bottom): then it moves as little as will do
(`zoomTo`). This holds in both scales, also when the present scale is picked again. The scale is the one the badge will read at the middle of that card as it will stand (`scaleAnchor`), so the badge names what was picked. In free placement
the cards stand still and the line holds the date at the middle (`holdDay`). The buttons "Compact" and "True scale" follow the same rule, at the zoom as it is; the one that is on does nothing.

## The compact scale

A stretch between two dates has a narrowest width (cards must not overlap) and widens only slowly with the zoom, so from a given place only some scales can be had; often few. The others say "in true scale" in the list, and
choosing one switches the view to True scale. `zoomForScale` finds the zoom in the compact scale, or says that there is none.

The scale is read at the middle of the card, and that can pass from a short stretch into a long one when the zoom grows (an undated card, or one wider than the stretch after its date). So the scale there can **fall** with more zoom. `zoomForScale`
looks at 60 zooms, narrows down between them, and returns only a zoom at which the scale is the picked one. The list asks `hasZoom`, which is the same answer, so it says "in true scale" exactly when a jump switches. A zoom that lies wholly between two
looks, with both on one side of the scale, is not seen. The layouts for this leave the rows out (`xOnly`): with 1,000 cards the list takes about 0.3 s, measured in a unit test and not in the window.

## Choices

Decided by the author on 30 December 2026: which card is held and where it ends (the heading above), in place of choices 2 and 4; and that the view switches to the true scale where the compact view can't show a scale (choice 1).

3.  A jump is no step for undo, like zooming with the wheel. Not seen by the author yet.

## Found and left

*   **In the true scale, at a close zoom, cards far from the first date are drawn wrong.** The browser can't place anything beyond about 33 million pixels; at Days a card 2,500 years after the first one is already near that.
    This could be done with the wheel before. The limit (33,554,428 px) was measured in a browser; not looked at in the app. It concerns a jump to Days or Months in a long story.
    Repaired on 31 December 2026: `2026-12-31-far-drawing.md`.

## Checked

`scales.test.ts`; the last part of `scripts/e2e.mjs` jumps to each scale in both views, with the middle on a card, with a selected card, with an empty middle, in a window of 900 by 600 and in free placement; the guide's
check of the timeline has two steps. Not tried: a Mac, a calendar that only counts in the window.
