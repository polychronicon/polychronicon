# Cards far from the first date (31 December 2026)

Point 19 of `docs/UPCOMING.md`. At a close zoom, cards and lines far from the first date were piled up, drawn in wrong places or missing, and in the sample
world Days could show an empty timeline.

## Cause

The browser can't draw far from where `.world`, the layer that the cards are in, begins, and `.world` began at the first date. Measured in the app's window, in
pixels of the display (the scale of the display is divided out of them):

*   A card stands wrong from 2^25: 33.5 million pixels at 100%, 26.8 at 125%, 16.8 at 200%. At Days that is from about 1,400 to 2,800 years.
*   A line of a drawing (SVG) that lies wholly beyond 2^23 is not drawn: 8.4 million at 100%, 6.7 at 125%, 4.2 at 200%.
*   One line that reaches very far the other way can leave the whole drawing out, all lines with it. So it is not enough to move where the drawing begins: each line is cut.

The line of years, its marks, the eras and the faint lines of Compact are drawn in places on the screen, and were right all along.

## Where the repair is

*   **`Timeline.tsx`:** `.world` begins at `origin`, near the view, in steps of `DRAWN_STEP` (2^19 pixels of the timeline). Cards and the selection box take `origin` off their place.
    `drawn` shifts a line and cuts it to one step on either side. Near the first date `origin` is 0 and all is drawn as before.
*   The lines are worked out from the real places (`routes`), as before; `lines` is that shifted and cut, so that a new start does not work them out again.
*   **`core/lines.ts`:** `pathBetween` gives the part of a curve between two places, by halving it, with no rounding that would bend it.
*   **Whatever is new in `.world` takes `origin` off its `x`,** and a new line goes through `drawn`. What is drawn over the timeline in places on the screen needs neither.
*   Nothing else changed: no place, no file, no zoom, no limit for zooming.

## Choices, not seen by the author yet

| The pick | Other ways, and what each means for a writer |
|---|---|
| The drawing begins near the view, and lines are cut there | A limit for zooming in: a long story could not be seen by days. Scrolling in pieces, with a jump between them: the writer would notice the seams |
| A step of 524,288 pixels | Smaller: the cards get new places more often while moving sideways. Larger: less room to the browser's limit at a high display scale |
| A check of its own, `e2e-far` | In `e2e.mjs`: that suite gets much longer, and a failure is harder to place |

## Speed, with 1,000 cards

One step of the wheel, at 125%, against the code before: a zoom through time, a zoom of the view and a short step sideways take the same time or a little less, at
the fitted view and at Days. **The one dearer step** is the sideways one at which the drawing gets a new start, once in about 500,000 pixels: 36 ms against 23.
It gives all cards their new places.

## The check

`scripts/e2e-far.mjs`: pairs of cards 1,000 and 10,000 years after the first one; the selection box, lines that are being made, a double click; what a drag, the
selection box, a double click and a dropped line write to the files; moving far by drag and wheel; free placement, auto-arrange and Room for the lines; and the
sample world at Days. `E2E_DISPLAY_SCALE=2` runs it as on a display at 200%.

## Not tried

*   A Mac or Linux, a real wheel or trackpad (the steps are made by the check).
*   Compact far from the first date: it comes close to the step only with many thousands of cards. Near the first date it is drawn as before.
*   Display scales other than 100%, 125% and 200%.
