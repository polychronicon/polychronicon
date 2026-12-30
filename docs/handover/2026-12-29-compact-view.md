# Faults of the compact view (29 December 2026)

The rest of point 6 of `docs/UPCOMING.md`. Quick zooming was repaired before: `2026-12-29-quick-zoom.md`.

## Repaired

| What was seen | Why | Repair |
|---|---|---|
| A date added, changed or taken away moved the whole timeline, in both scales by far: all cards could be out of sight | The drawing starts at the earliest date, and the view did not go along | `keepInPlace` in `layout.ts`: a dated card near the middle of the view stays where it is (a layout effect in `App.tsx`). Not on zoom or on switching the scale, which move the view themselves |
| Labels on the axis stood over each other ("28 September 120029") | Only the length of the later label counted | `labelsShown` in `cal/ticks.ts` looks at both |
| The name of a new month or the year was dropped, and bare day or month names stayed ("28", "2" around 1 March) | Labels were taken from left to right | The first label of a stretch goes first, then the major ones, then the rest |
| A month without its year at the start of a stretch | Months before the stretch were drawn into the one before, and took the year with them | Each stretch writes only the ticks within it |
| "≈ 3,001 years" was off screen, often already after Fit | It stood in the middle of the whole stretch | It stands in the middle of what is in view |
| A stretch made wider than true, for undated cards, was marked as shortened | The mark looked at the true width only | Marked when narrower than true |
| Undated cards in a chain were squeezed together, and left their row, when an unrelated dated card lay between the two dates of the chain | The room was looked up for two neighbouring dates only | The room is shared over all stretches between the two dates |
| Switching Compact and True scale moved the middle of the view beside undated or hidden entries | `setScaleMode` made a scale of its own | It takes the scales of `layoutFor` |
| Quick Shift+wheel or sideways steps were lost, also right after a zoom step | They started from the drawn view | They start from the newest view |

## Choices, not seen by the author yet

1.  When dates change, the view holds on to the dated card nearest to the middle whose date stayed. It could hold on to the selected card instead.
2.  The words of a shortened stretch move with the view, and the zigzag with them.
3.  Each stretch has only the marks of its own steps, evenly spaced. Before, a neighbour's marks reached into it, so some stretches now have fewer (the picture of the timeline in the guide shows it).

## Open, for the author

*   **Fit in the compact scale does not zoom**, so long stretches can stay wider than the window although zooming out would show all cards.
*   **Zooming out in the compact scale goes on when nothing moves any more.** When every stretch is as narrow as cards allow, further steps change only the axis outside the dates, and as many steps back seem to do
    nothing.
*   **Switching to the true scale could show an empty stretch.** Decided on 30 December 2026: "Compact" and "True scale" bring the card nearest to the middle to the middle, like a jump to a scale, and no longer keep the date at the middle.
*   **All cards without a date and without connections start at the first date,** one under the other.

## Found and left

*   In a project without any date, a card placed by hand keeps its place as a number of days from zero. When the first date is added, such cards go far to the left (in a test from 1000 to -218,000). This belongs to
    how places are stored, which the work on free placement changes.
*   From reading only: a zoom while the left button drags the view is undone by the next mouse move, because the drag starts from the view where it began.
*   From reading only: between two dates, a card without a date that was placed by hand keeps its place in that stretch while zooming. Before the first and after the last date it does not (free placement).

## Checked

*   Unit tests in `layout.test.ts` and `axisLabels.test.ts`, window checks in `e2e.mjs`; each failed with its repair taken out.
*   All thirteen window suites, 592 unit tests, and the timeline part of the guide's check passed.
*   Order of days and the way from a day to a place and back: 400 random sets of dates, five zoom levels, both scales. Ticks of the sample's two calendars stay in order.
*   Not tried: a real wheel or trackpad, a calendar with "in use from/until", a Mac.
