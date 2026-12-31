# Compact: cards side by side

*   **Author:** The author of Polychronicon
*   **Status:** Built on 31 December 2026, without a review. Where building differed, the text is corrected. `docs/handover/2026-12-31-compact-side-by-side.md`
*   **Date:** 2026-12-31

--------------------------------------------------------------------------------

## Overview

Points 16 and 17 of `docs/UPCOMING.md`. In Compact the line of years makes room for cards today: two dates are never closer than a card is wide. So around close dates it can't show decades or
centuries. From now on the line follows time only. Cards that don't fit at their dates stand side by side, each with a faint line to its date. Then every level can be had in Compact.

Point 15 is built before this: Room for the lines is a third view, which makes the room that Compact gives up, and the level belongs to the whole line.

## Terms

| Term | Meaning |
|---|---|
| Line of years | The line on the timeline with the marks and year numbers. |
| Level | What a jump goes to: days, months, years, decades, centuries, millennia. |
| Stretch | The line between two dates that follow each other. A long one is shortened in Compact, with a label such as "≈ 312 years". |
| Own place | Where a card belongs: at its date, or where the writer put it. This is what is saved. |
| Shown place | Where a card is drawn. In Compact it can be beside its own place. It is never saved. |
| Moment | An own place as a time on the line. A card without a date has one too, between the dates around it. |
| Row | The height of a card, counted from the line. The saved row is the one the writer or the app gave it. |
| Off its date | The writer dragged a card with a date elsewhere. It has a sign (`show-mistakes.md`). |

## Goals

*   Every level can be had in Compact, from the menu and with the wheel, and comes back after closing and opening.
*   No card covers another, and none is out of the window at the top or bottom. Out at the sides is fine.
*   It can always be seen where the date of a card is.
*   Nothing that a writer placed changes by looking at it: not by zooming, by changing the view, by another window size, or by opening an older project.

## Non-Goals

*   True scale and Room for the lines keep their own ways to place cards. When the true scale gives way to Compact is point 18.
*   Free placement: cards stand still there, and get no faint lines.
*   All cards of a crowded century in one window. In one row that can't be had.

## What the writer sees

### Cards

*   A card stands at its date when there is room. Otherwise the cards of a row stand side by side, 56 pixels apart, in the order of time, and as near to their dates as they can.
*   Zooming in, they glide to their dates. Zooming out, they come together until they stand side by side; after that only the marks change.
*   A card keeps its row at every zoom. Close dates no longer send it to another row.
*   Cards with the same date stand side by side, in the order in which they were made, unless they have rows of their own.
*   A card that follows another is never drawn before it, also not in another row, when their dates are in order.
*   A card without a date keeps its place in the order, and has no faint line, because there is no date to show.
*   A card off its date keeps its sign. It stands in the row by the moment where the writer put it, and its faint line goes to its date.

### Rows that don't fit

When the rows are higher than the window, the outermost row is shown together with the next one, on the side that has more rows, until all fit. The saved rows stay: in a higher window, and in the other
views, the cards are back in them. Zooming the whole view in with Ctrl and the wheel folds no rows, because the writer looks at a detail then.

### The faint line

*   It goes from the edge of the card that faces the line of years (the top of a card below it, the bottom of one above it) straight to the exact date, with a small dot there. It starts at the point of
    that edge that is nearest to the date, so it is as short and as steep as it can be.
*   It fades as the card comes near its date: full from 120 pixels on the screen, gone at 24. The same 24 pixels are the distance at which a dragged card catches on its date.
*   It runs under all cards. From the second row on it can be partly hidden.
*   **It can't be taken for a connection.** A connection is a curve, 2 pixels thick, with an arrow head and a point in the middle that can be clicked, and it goes from card to card. A faint line is straight,
    1 pixel thick, a little transparent, in the colour of the line of years, without an arrow or a point, and it ends on the line of years. It is not dashed: a dashed line stands for hidden entries. It can't be clicked.
*   When the pointer is on a card, or the card is selected, its own faint line is drawn stronger. That is how one line is found among many.
*   Between the line of years and the first row there is more room in Compact, 72 pixels instead of 42, or the lines would lie almost flat.

### Levels and the wheel

*   A chosen level is the same number of pixels for a year in all three views. Marks are those of the level; in a shortened stretch they are coarser, because finer ones would not be readable.
*   Zooming out goes on when the cards can't come closer. It ends at the widest level in the list, or later, when the cards still come closer there.
*   The wheel holds what is under the pointer. Where the nearest card stands beside its date, that card stays under the pointer. Otherwise it is the date, as now. Without this, zooming in on a card in a
    crowd would drive it out of the window, because its date is somewhere else.
*   "Fit" zooms out only as far as the cards still come closer.
*   Opening a project brings back the zoom through time and the zoom of the whole view as they were left, so the level is the same. A project that has not saved the second one yet opens as before.

### Dragging and dropping

| The writer | What happens | What is saved |
|---|---|---|
| Drags a card up or down, sideways less than 24 pixels from where it stood | It gets the new row, also when it stood beside its date | Only the row. Its moment, and whether it is off its date, stay |
| Drags a card with a date to within 24 pixels of its date | It is at its date. If it was off its date, that is over | The row, and no "off its date" |
| Drags it further sideways | It is off its date, with the sign | The row, the moment of the drop, and "off its date" |
| Drags a card without a date sideways | It stands where it was dropped, between its new neighbours | The row and the moment of the drop |
| Drags a card that is shown in another row than its own, without changing its row | It stays in the row where it is shown | Its saved row stays |

*   **The moment of a drop comes from the cards beside it.** Between two cards of a row it lies between their moments, as far along as the drop is between the two cards. When both stand at their dates, that is exactly
    the moment on the line below, as now. Beyond the last card of a row it is that card's moment and the distance to it. In an empty row it is the moment on the line below.
*   The other cards of the row make way for the dropped one. Their own places don't change.
*   The same holds for all that puts something at a spot: a double click, a connection dropped on an empty spot, and pasting.
*   Between two cards with the same moment there is no moment. A card dropped there gets that moment too, and stands beside the two.

## Decided

By the author on 31 December 2026: the line makes no room in Compact; faint lines, to the exact date, gone when the card stands there; one row for many cards in one century; the wheel goes on through the levels;
the level is remembered; never out at the top or bottom. `docs/UPCOMING.md`, points 15 to 18, has the other ways.

## Choices made in this design

| Choice | The other way, and what it means for a writer |
|---|---|
| Rows that don't fit are shown together with the next one | A smaller view: with many rows the text is too small to read |
| Folding doesn't count zooming in with Ctrl and the wheel | It does: a closer look would push all cards into one row |
| Of cards that follow each other in different rows, the later one stands at least 36 pixels further right | Each row by itself, a little nearer to the dates: about 2 in 100 connections then point backwards although the dates are right |
| Rows in Compact don't depend on the zoom | A card goes to another row when it gets close: cards jump up and down while the wheel turns, and the rows get higher |
| The moment of a drop comes from the neighbours | From the line below the pointer, as now: in a crowd a card then often lands elsewhere than between the two cards where it was dropped |
| The wheel holds a card that stands beside its date | It always holds the date: zooming in on a card in a crowd loses it |
| The faint line starts at the nearest point of the edge | In the middle of the card: calmer, but flatter and longer |
| Two cards with the same moment can't be parted by a drop | An order of their own is saved: one more thing in the file, for a rare case |
| The level comes back in all three views | Only in Compact: the true scale opens zoomed to fit, as now, and forgets the level |
| The faint line of a card off its date goes to its date | None: the sign says that something is off, but not where the date is |

Made while it was built:

| Choice | The other way, and what it means for a writer |
|---|---|
| Several cards that are dropped together in a crowd go each where its own spot is, in the order they had | They stay side by side as a block: then their moments would have to change, so in the true scale they would stand elsewhere than where they were dropped |
| Each card of such a group catches on its own date | The card that is held decides for all: side by side each stands at another distance from its date, so cards near their dates would be marked as off |
| Cards without a saved place share the way to the next card of their row | A step of 270 pixels each, as in the other views: far out that is hundreds of years, and a new card would stand behind the whole crowd |
| The outermost row of the side that has more rows is folded first, and at least one row stays on each side that has cards | Every side gets half of the height: rows are folded although the other side has room |
| The view moves up or down when rows are folded or come back, and not when the writer moves it | It stays where it is: the outermost cards can be out of the window |
| The wheel holds a card beside its date only when that card is in the window | Always the nearest one: the view would hold on to something that can't be seen |
| A faint line is drawn at 80% of the colour of the line of years | At 50%, as planned: on the dark ground it can hardly be found, unless the pointer is on its card |
| Zooming out ends at the zoom to which the list jumps for the widest level | At the last zoom with the marks of that level: the wheel and the list would end at different places |
| The wider room beside the line of years is there in free placement too, when Compact is chosen | Not there: turning free placement on and off would move the cards up and down by 30 pixels |

## Critical User Journeys (CUJs)

### CUJ 1: Centuries in a crowd

The writer has twelve cards between 1203 and 1296 and chooses Centuries. Compact stays on. The cards stand in one row, about 3,500 pixels wide, and their faint lines come together between 1200 and 1300. The writer points at a
card: its line gets stronger. Zooming in on it, the card stays under the pointer, and glides to its date.

### CUJ 2: Another row

A card stands 300 pixels beside its date. The writer drags it one row down. It is not marked as off its date, and at Years it stands at its date, in the new row.

### CUJ 3: Between two cards

At Centuries the writer drops a card without a date between the cards of 1224 and 1238. It stands between them now, and also at Years and in the true scale.

### CUJ 4: Through the views and back

The writer goes from Compact to the true scale, to Room for the lines and back, makes the window lower and higher again, and closes the project. `timeline.json` is the same file as before.

### CUJ 5: A project of 1.0.1

It opens in Compact. Cards that 1.0.1 spread along the line stand closer together, each with its row. The files are not written by opening. In Room for the lines the dates are apart again.

## Technical Plan

### Own places for writing, shown places for drawing

This is the rule that keeps everything safe. `layoutOf` (`places.ts`) gives own places, and every function that writes uses it: it never spreads cards and never folds rows. `shownLayout`, which the app draws from, runs one more step
after it in Compact: `sideBySide`, a new file. It changes `x`, `y` and `lane`, and leaves `own` and `dateX` alone. A new field, `ownLane`, has the row before folding. Nothing that `sideBySide` works out goes into the project,
except the spot of a drop, which is turned back first (`placeOfSpot`).

These places read `x`, `y` or `lane` for writing today, and need the own ones, or must turn the spot back:

| Where | Today | Needed |
|---|---|---|
| `moveMany`, `toSpot`, `addAt`, `createFromDrop`, `paste` (`App.tsx`) | `placeAt` of the drawn spot | `placeOfSpot`. A move says whether it went sideways, and whether it changed the row |
| `setPinned` | The row from the drawn height | `ownLane` |
| `rearrange` | `layoutFor`, with the drawn height | `layoutOf` |
| `posMap`, for copying | The drawn row | `ownLane`; the drawn `x` is right, because the paste turns it back |
| `afterDates` (`places.ts`), for a date that is taken away | `old.x` | From `layoutOf` it is the own place; a test holds that |
| `takeOverPlaces` | Compares `x` in the view of the project | The line that makes room, whatever the view |
| `keepFree`, for the first free places | The drawn spots | The drawn spots are right, but it needs the height of the window for them, as it gets `axisHalf` now |

These read drawn places for looking only, and need another test than "`x` is at `dateX`": `keepInPlace` (`layout.ts`) and `draggedTo` (`Timeline.tsx`). `datedRange` (`Timeline.tsx`) tells where the undated cards at both ends begin; it
must use `own`, or a crowd at the first date would make the line dashed in the middle of the story.

### The line

In Compact `makeTimeScale` keeps `compressGap` for stretches above 520 pixels, and drops its narrowest width and `minGaps`. Both stay for Room for the lines, and for `asBefore`, which has the rules of 1.0.1 and must not change.
A stretch that is not shortened then has the density of the whole line.

### Side by side

1.  **Order.** All cards in one order: by moment, then by the order of the connections (`topoOrder`), then by when they were made.
2.  **Rows.** By hand a card has its saved row. For cards without one, and with auto-arrange on, `placeLanes` runs with the number of a card in that order as its place, 256 pixels each. So every card has room, no card leaves the row of its line,
    lines still get rows of their own, and a card without connections stands on no line. A card with a 📌 keeps its row. This does not depend on the zoom.
3.  **Folding.** The number of rows that fit comes from the height of the timeline, the place of the line, the room beside it, and the zoom of the view, at most 1.
4.  **Each row by itself.** Neighbours at least 256 pixels apart, with the smallest sum of the squared distances to the own places. One pass from left to right does it: a card that is too close joins the group before it, and a group stands
    around the middle of its own places.
5.  **Across rows.** Two passes over all cards in their order, for the 256 pixels within a row and the 36 between connected cards. One pushes to the right only, the other to the left only. The middle of the two keeps every distance, because both do.
    Where nothing was in the wrong order, both change nothing. A connection against the order of the moments asks for nothing.

Steps 1 to 3 run once for each change of the project or the window. Steps 4 and 5 run for each step of the wheel.

**Tried in a model, outside the app,** with the app's calendars, layout and random test projects: 400 projects at six zooms, with 10,824 connections looked at. After step 4 alone, 207 pointed backwards; after step 5 none did, and no two cards of a row were
closer than 256 pixels. Step 5 moved a card by 3.5 pixels on average. With 1,000 cards and 1,500 connections, steps 1 and 2 took 18 ms, and steps 4 and 5 0.5 ms, where the whole layout of today takes 7.4 ms.
Of 3,258 drops halfway between two cards of a row, all got a moment between the two; with the line below the pointer 1,898 would not have.

### The moment of a drop

`placeOfSpot(l, x, row, without)` takes the cards of the shown row, without those that are dragged. Between a card at `xL` and one at `xR` the spot on the line is `ownL + (x - xL) / (xR - xL) * (ownR - ownL)`; beyond the last card it is
`own + (x - xLast)`. `placeAt` turns that into a moment, or a distance to the first or last date, as now. A drop below the last row that fits is in that row, unless the saved row of the card is further out already.

### What is saved

*   `timeline.json`: nothing new. `room` stays, is kept up by `keepRoom` as now, and only Room for the lines reads it. `roomApart` (`restore.ts`) asks for that view.
*   `project.json`: `zoom` in `view`, the zoom of the whole view. It is a new field, left out until it is first set, and it is no difference between two files, like `pxPerDay`: `contentOf` in `synced.ts` has to leave it out. It is written with each zoom through time or jump, and when the view itself was
    zoomed, without an undo step and without an unsaved change. Format 3 stays.

### Projects of 1.0.1 and of the present version

Moments and rows are saved already, so nothing is converted. `takeOverPlaces` works out the places of 1.0.1 on the line as it was then. A card without a date that stood in the middle of a widened stretch has the moment in the middle of it, and keeps
it. Cards that were sent to other rows by a crowd have those rows saved; "Re-arrange" brings them into one.

### Zooming out and "Fit"

Compact gets another limit in `zoomStep`. Zooming out ends at the smaller of two zooms: the one to which the list jumps for the widest level, and the zoom from which the cards come no closer. `zoomToShow` looks for the largest zoom at which the cards fit, or are at most 2% wider
than at the zoom furthest out. `xOnly` puts all cards in one row, which is no longer right here: in Compact these functions keep steps 1 to 3 and run 4 and 5 for each zoom.

`zoomForScale`, `hasZoom`, `zoomOfLevel` and "in true scale" in the list are gone.

### Drawing

The faint lines are drawn under the connections and cards, in a drawing over the whole timeline, because they end on the line of years, which can stay at the edge while the cards move beneath it. Only those that touch the window are drawn. While a card is dragged, its
faint line follows.

## Risks and limits

*   **A place is written from a drawn spot by a function that was missed.** Then a card moves for good, without a word. The test of CUJ 4 compares the whole of `manual` after every way of looking, and the table above is worked off one by one.
*   With many cards the outer ones stand far from their dates: of 12 in one century the outermost is about 1,370 pixels away, and its date can be out of the window.
*   A card can stand below years that are not its own. The faint line, and the date on the card, say which it is.
*   Two rules of "By hand" (`free-placement.md`) no longer hold in Compact: that no other card moves when one is dropped, and that a card dropped above 1310 stays above 1310. The saved places of the others stay the same.
*   Existing projects look different in Compact from the first opening.
*   In a short story the cards stand still for many steps of the wheel, from years to millennia about 40.
*   Speed is measured in a model only. The lines between cards (`lineBetween`, `freePoints`) are worked out anew at each step, as now, and are not part of the numbers above.

## Alternatives Considered

*   **Marks of centuries, but room as before.** The first idea: the narrowest width stays, and only finer marks go. A year can then be as wide as three centuries beside it, without a sign.
*   **Spread a crowd over all rows that fit.** Twelve cards of one century stay within about 110 pixels of their dates, but most faint lines are hidden, and connections run up and down. Refused by the author.
*   **Faint lines to the mark that the cards share.** The ends jump with each level. Refused by the author.
*   **Work out the best places for all rows at once.** A little nearer to the dates than steps 4 and 5, but it needs many rounds with long rows, and a step of the wheel has to be quick.

## Order of building

Each step is a commit of its own, with its tests, and the app works after each. All wait for point 15.

1.  **Own and shown places apart.** `ownLane`, `placeOfSpot` and the table above, with a `sideBySide` that changes nothing yet. Files: `layout.ts`, `places.ts`, `restore.ts`, `App.tsx`, `Timeline.tsx`. Nothing to be seen.
2.  **Side by side.** `src/core/sideBySide.ts` (new), the line without room in Compact, rows, folding, dragging and dropping, and the wheel that holds a card.
3.  **Faint lines.** `Timeline.tsx`, `styles.css`, and the room beside the line. It is released only together with step 2.
4.  **Levels** (point 17). The end of zooming out and "Fit" (`zoomLimit.ts`), and the level that comes back (`model.ts`, `format.ts`, `synced.ts`, `App.tsx`).
5.  **Documentation.** The user guide with its pictures, `docs/INDEX.md`, and a handover.

## Verification Plan

*   **Unit tests, 300 random projects each:** no two cards of a row closer than 256 pixels; no connection backwards where the moments are in order; shown is own where there is room; rows are the same at every zoom; a row that was folded comes back.
*   **Nothing is written by looking:** `manual`, `free` and `room` are the same after all three views, all levels, both directions of the wheel, three window heights, auto-arrange on and off, and saving and opening.
*   **Every drag of the table,** with a card at its date, beside it, off it, without a date, and in a folded row, by hand and with auto-arrange; several cards at once; a wheel that turns during the drag.
*   **Projects of 1.0.1:** the same places as the version before this one gives them, in 300 random projects, taken from the own places.
*   **Speed:** 1,000 cards and 1,500 connections, a step of the wheel in the window, before and after. It may not be slower than now.
*   **In the window:** the sample at Months, Years, Decades and Centuries; twelve cards in one century; the line at the top, in the middle and at the bottom; a window of 900 by 600; eras on. The faint lines are looked at beside connections.
*   Each new check fails once without its change. Not covered: a real trackpad, a Mac.
