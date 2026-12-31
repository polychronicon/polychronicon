# Upcoming changes

What changes after 1.0.1, asked for by the author on 28 December 2026. How a point works now is looked up in the code first, as the first step of each.
What is done stays here until it is released, and then moves to `docs/ROADMAP.md`, under its version.

| | Change | Kind | Status |
|---|---|---|---|
| 1 | Auto-arrange is off by default when entries are made on the timeline | Changed default | Done |
| 2 | Years are counted continuously; eras are no longer the main way of counting | Change | Done |
| 3 | An era can have an end | New | Done |
| 4 | Text typed in the box of a new entry on the timeline becomes its title | Change | Done |
| 5 | Jump straight to a view of months, years, decades, centuries, and any others | New | Done |
| 6 | The compact view has faults, among them zooming quickly, which ends at the wrong place | Repair | Done |
| 7 | Auto-arrange places cards without a clear logic | Review and repair | Done |
| 8 | Clean lines between connected cards that stand almost above or below each other | Repair | Done |
| 9 | A view that zooms in until no line has to bend more than normal | New | Done |
| 10 | Dragging the timeline goes sideways only, unless the cards do not fit in its height | Change | Done |
| 11 | Dragging the point on a connection onto a card puts that card in the middle of the connection | New | Done |
| 12 | What is wrong is shown, not refused: it stays where the writer put it, or as the writer wrote it | Changed rule | Done |
| 13 | Free placement: cards can stand anywhere on the timeline, also with years | New | Done |
| 14 | A line dropped on an empty spot of the timeline makes a card, without a setting that has to be switched on first | Changed default | Done |
| 15 | Room for the lines is a view of its own that stays on, and a level keeps the view that was chosen | Change | Done |
| 16 | In Compact the timeline makes no room for cards: they stand side by side, with faint lines to their dates | Change | Done |
| 17 | Every level can be had in Compact, also with the wheel, and the level is remembered | New | Done |
| 18 | Where a level would push cards out at the top or bottom, the timeline shows it in Compact | New | Done |
| 19 | Cards far from the first date are drawn wrong at a close zoom in the true scale | Repair | Done |
| 20 | A line between two cards of one row does not run behind a card between them | Repair | Done |

## For all points

*   Decided on 29 December 2026: 1.0.1 does not open a project that the new version has saved. It says that the project is from a newer version, so nothing is lost without a word. The
    number of the format goes up once for all points together, and a project gets it with its first real change, not by being opened.

## The points

1.  **Auto-arrange off by default.** A new entry on the timeline stays where it was made.
    *   Decided: off at all times, so also in projects that exist. Their cards stay where they stand at that moment. When the writer turns it on, the project remembers that.
    *   Decided on 29 December 2026: when it is turned on, cards that are off their date go to their date, except pinned ones. Turned off again, all cards go back to where the writer had them.
    *   Decided: a card off its date that gets another date stays where it is, and stays marked until it is brought back to its date.
    *   Decided on 30 December 2026: with auto-arrange off, a new connection moves nothing. The years of the compact view stay where they are too.
    *   Decided on 30 December 2026: a card that was placed by hand keeps its row when another one steps aside over it, and lies on top.
2.  **A continuous year count.** The main timeline shows years that count on without starting again. An era that is added does not take over the counting.
    *   Decided: the writer chooses where eras show: on the timeline, beside the year in a date, or both.
3.  **The end of an era.** An era has an optional end date, or shows that it ends when the next one begins.
    *   Decided: there can be years without an era while others have one. Whether that is possible differs per calendar, so it is a choice in the era settings of each calendar.
4.  **Title first.** What is typed in the box of an entry that was just made on the timeline is its title, and does not go onto its page.
5.  **Jump to a scale.** One step to each scale that the timeline has, without zooming through the others.
    *   Decided on 30 December 2026: a jump always uses the scale that was picked, and puts the card that was closest to the middle of the screen in the middle. Where the compact
        view cannot show that scale, it switches to the true scale. No shortcut keys.
    *   Decided on 30 December 2026: the buttons for the compact and the true scale follow the same rule. The card closest to the middle of the screen goes to the middle.
    *   Changed on 31 December 2026: a level never switches the compact view to the true scale any more (15 to 17).
6.  **Compact view.** Find the faults first, with a project that shows each, and then repair them. 
    *   Known: zooming in and out quickly ends at the wrong place on the timeline, each time. A card was probably selected then. Try it with and without one, and in
        the true scale too.
7.  **Auto-arrange.** Cards end up above or around each other for no reason that can be seen. Review the rules, write down in plain words where a card goes and why, and
    repair what does not follow them.
8.  **Lines between close cards.** When two connected cards stand almost above or below each other, their line partly disappears behind the cards. It has to be visible as a whole, and
    look clean.
    *   Decided on 29 December 2026: when the second card stands further left, the line joins the sides that face each other, and the arrow points left.
9.  **A view with room for the lines.** An option that zooms in by itself until no two cards are so close that the line between them needs extra bends. That can be very far in.
    *   Decided: it zooms once, when it is chosen. It does not stay on, and nothing shifts when cards are added or moved. Changed on 31 December 2026: see 15.
10. **Dragging stays level.** Holding the middle mouse button and dragging moves the timeline sideways only, as long as all cards fit in its height. Now it also moves up and down, and then
    the cards are easily lost from sight. Up and down is possible only when there are more cards than fit.
    *   Proposed: then no further than the highest and the lowest card.
11. **A card in the middle of a connection.** Cards 1 and 3 are connected. Dragging the point on their line onto card 2 makes it 1 to 2 to 3, and the line from 1 to 3 goes. When the dates
    are in the wrong order, the cards are connected all the same, and a warning shows what does not fit.
    *   Decided: an ordinary new connection against the dates can be made too, with the same warning (12).
    *   Still refused: a connection that would run in a circle, because the timeline cannot be drawn with one. A message says why.
    *   Proposed: a note on the old line stays on the line from 1 to 2; a line that is there already is not made twice; one undo puts everything back.
12. **Show it, do not refuse it.** A mistake that does not break the app, above all one with dates, is no wall any more. The app shows what is wrong and where, and leaves the card where it was
    put and the text as it was written. This is the rule for the whole app, unless something says otherwise.
    *   First step: a list of everything that is refused or changed back now, with for each whether it can be shown instead.
    *   Still refused: only what the app cannot draw or save, like connections in a circle. The message then says why.
    *   What was written has to come back the same after saving and opening, also when it is no valid date.
    *   Decided on 29 December 2026:
        *   A date that is half readable, like 31 February 1204, stays as typed, with a mark, and its card stands at the part that can be read: February 1204.
        *   A small sign on the card or the line shows a mistake, with the reason in the details panel. A count in the toolbar opens a list of all mistakes.
        *   The writer can say of a mistake that it is meant. Its sign then goes quiet, and the mistake stays in the full list for good, where it can be brought back. A mistake that is repaired leaves the list.
        *   A calendar with a fault can be saved, with its faults marked. When it can't count at all, its dates have no place until it is repaired, and the editor says beforehand
            for how many entries.
        *   A project opens without an entry or a novel whose file is damaged. The file stays untouched, and a message names it.
        *   Redoing a split when the date of the second half no longer fits: the window that asks stays, as decided before.
        *   A card with a date that is dragged sideways stays where it is dropped, marked as not at its date.
13. **Free placement.** An option of the timeline in which the writer arranges the cards at will. The years stay on the cards, and do not decide where they stand.
    *   Outside this option a card can be dragged off its date too, and is then marked (12). In free placement that is no mistake.
    *   Decided on 29 December 2026: zooming with the wheel stretches only the line of years, and the cards stand still.
    *   Decided: the line of years stays in view, also in free placement. The writer can hide it.
    *   Proposed: the places of free placement are kept apart, so that switching back and forth loses nothing.

Points 15 to 18 belong together, and were decided on 31 December 2026, after the first trial of what was built. "Level" is what a jump goes to: days, months, years, decades, centuries.
The rule for all of them: **cards may run out of the window at the sides, never at the top or bottom.**

15. **The chosen view stays.** Compact, True scale and Room for the lines are three views, and the one that was chosen last is the preferred one. Choosing a level keeps the view, and choosing a view keeps the level.
    *   Room for the lines becomes a third way to space time. Stretches keep their true length, except that two dates are never closer than a card needs. It does not zoom any more.
    *   The level belongs to the whole line of years, not to the place under the card in the middle. The line shows no finer marks than those of the level, also not between close dates.
16. **Compact without room for the cards.** The line of years follows time only; long empty stretches stay shortened. A card stands at its date when there is room, and otherwise beside its neighbours in its row, as near to
    its date as possible.
    *   A faint line goes from the side of the card that faces the line of years to the date of the card. Cards that share a year, a decade or a century are seen to share that spot. It fades as the card gets near its date, and
        is gone when the card stands there.
    *   Many cards in one century stay in one row, also when that runs out of the window at the sides.
    *   No place that a writer gave to a card may be lost.
17. **Every level in Compact.** With the wheel the marks go on when the cards can't come closer; the cards stand still then. The level that was chosen comes back after closing and opening.
18. **Never out at the top or bottom.** When a level would push cards out there in the true scale, that level is shown in Compact, with a short message. At the next level that fits, the preferred view comes back. The same holds
    when the true scale is chosen at a level where the cards would not fit. The wheel in the true scale, "Fit" and opening a project do not switch the view.
20. **No line behind a card of the same row.** Compact keeps a card in line where it was put between two others (16). A connection that passes such a card runs level below the row, or above it for rows above the line of years.

## Decided when the points were built

All on 30 December 2026, and all built:

| Point | Change | Status |
|---|---|---|
| 6 | "Fit" in the compact view zooms out too, as far as the view can shrink | Done |
| 6 | Zooming out in the compact view stops when everything is at its smallest | Done |
| 1 | Cards without a date and without a connection stand side by side before the first date, the oldest first | Done |
| 12 | A date that gets a calendar with a fault, or one that is not matched, keeps its words and is not converted | Done |
| 12 | In a calendar that only counts days, words that have no place in the date stay visible, and two years in one date get a sign | Done |
| 12 | An entry file with something else than tags in its list of tags counts as damaged, so nothing in it is lost | Done |
| 12 | Closing the app or the project asks first when the calendar editor has changes that are not confirmed with "Done" | Done |
| 13 | The choices of placement and scale move from the toolbar into one "View" menu | Done |
| 11 | The triangle of a line that lies under another card moves along the line to the nearest free spot | Done |
| | An entry restored from an old version brings back the calendar that its date belongs to, when that is not in the project any more | Done |

What stays as it was built:

*   Point 1: cards that 1.0.1 arranged by itself take the new, tidier rows once. A changed date can take a connected card without a date along, without a sign, unless the writer dragged it there.
*   Point 2: round marks before year 1 are 100 BC and 200 BC when there is no year 0. When an era of 1.0.1 without a colour of its own is moved or removed, the colour of others can change.
*   Point 6: a new card without a date can push a card with one a little aside in a crowded compact view.
*   Point 12: a version that was made while a file was damaged is restored only entry by entry. The sign for a mistake in a date comes when the date is left, or with Enter. An emptied number
    field in the calendar editor gets its old number back. An empty or cut-off file, or one that is not UTF-8, counts as damaged, with a message at each opening.
*   Point 13: the wheel zooms the whole view when the line of years is hidden. The place of the line is one setting for both kinds of placement. Restoring the timeline of a version from before
    free placement takes the free places away, and undo brings them back.

## Choices, and the other ways

Every choice that was made while the points were built, with what the other way would mean. Any of them can still be turned round. The ones that a chat made by itself in its own piece are in
the handover of that piece, under "Choices" or "Small choices".

| Point | Chosen | The other way |
|---|---|---|
| 1 | Cards without a date and a connection stand side by side before the first date | One under the other at the first date, as in 1.0.1: they hide each other and the dates. Side by side from the first date on: they look as if they had dates |
| 1 | Cards that 1.0.1 arranged by itself take the new rows once | Keep exactly the rows of 1.0.1: nothing moves at the first opening, and the untidy rows stay |
| 1 | A changed date takes a connected card without a date along, without a sign | The card stays, with a sign: nothing moves, and there are more signs to clear away |
| 2 | Round marks before year 1 are 100 BC and 200 BC when there is no year 0 | 101 BC and 201 BC: exactly a hundred years apart, but odd to read |
| 2 | Moving or removing an era of 1.0.1 can change the colour of others that have none of their own | Give every era its colour for good at the first change: colours stay, and the project is changed in more places than the writer touched |
| 6 | "Fit" in the compact view zooms out too | It only centres, as before: the zoom stays, and long stretches stay wider than the window |
| 6 | Zooming out stops when everything is at its smallest | It goes on without anything moving: then as many steps back do nothing |
| 6 | A new card without a date can push one with a date a little aside in a crowded view | No card ever moves: then cards can cover each other |
| 11 | The point of a line under another card moves along the line | It stays in the middle: always at the same place, but sometimes not seen |
| 12 | A date that gets a calendar without a match keeps its words | It is converted as if both calendars began on one day: always a date, but one that means nothing |
| 12 | Words that a count of days has no place for are shown; two years get a sign | They stay hidden in the file: a quieter panel, and nobody knows that they are there |
| 12 | Something else than tags in a list of tags makes the file count as damaged | The entry opens and those words are lost with the next save |
| 12 | That holds too for a tag without a type, and for `true` or `false` as a value without quotes | Read them as an ordinary tag and as the word: more files open, and the app guesses what was meant |
| 12 | `tags: false`, `tags: 0`, and a field inside a tag that the app does not know, count as damaged too | They open, and the word or the field is lost with the next save |
| 12 | A version made while a file was damaged is restored only entry by entry | As a whole: quicker, but the entry whose file was damaged then goes to the trash |
| 12 | The sign for a mistake in a date comes when the date is left, or with Enter | At once: signs come and go while a date is typed |
| 12 | An emptied number field in the calendar editor gets its old number back | It stays empty, with a reason: then a calendar can hold a field without a number |
| 12 | An empty or cut-off entry file gives a message at each opening | No message: the entry is missing without a word |
| 12 | A file that is not UTF-8 counts as damaged | It opens with a � in it, and the next save makes that permanent |
| 12 | Closing asks first when the calendar editor has unsaved changes | It closes, and they are gone |
| 13 | The wheel zooms the whole view when the line of years is hidden | It does nothing then |
| 13 | The place of the line (top, middle, bottom) is one setting for both kinds of placement | One for each: more to set, and the line jumps when the placement changes |
| 13 | Restoring the timeline of a version from before free placement takes the free places away | They stay, and free placement goes off: the timeline is then a mix of two versions |
| 13 | The choices of placement and scale are in one "View" menu | They stay in the toolbar, which needs two rows even at 1920 pixels |
| 14 | A saved "off" of the setting stays off | Switch it on once for everybody: a writer who chose "off" gets the box again |
| 15 | Room for the lines widens stretches | It zooms in until the lines are free, as before: then the chosen level is lost |
| 15 | With Room for the lines on, a new or changed date makes room at once; connecting moves nothing | Nothing shifts until the view is chosen again: new cards can crowd |
| 16 | A faint line ends at the exact date of its card | At the mark that the cards share: calmer with many cards, but 3390 points to 3300 at centuries, and the ends jump with each level |
| 16 | The faint line goes when the card stands at its date | When the dates have marks of their own: a card can then stand beside its date with nothing to show it |
| 17 | The wheel goes on through the levels when the cards can't come closer | It stops there, as before: centuries can only be had from the menu, and one step in jumps back |
| 18 | The preferred view comes back at the next level that fits | Compact stays until the writer chooses another view |
| 18 | Choosing the true scale where the cards don't fit follows the same rule | It is switched on, with cards out of sight |
| 20 | The line goes round the card, close to the row | The card goes a row lower when it has such a connection: then it is not in line with the others |
| | A restored entry brings its calendar back when that is gone | Its date gets a sign and no place, or is read in the main calendar of now and moves |

## Order of work

*   2 and 3 belong together, and come first: they decide what the axis shows.
*   7 and then 6: both are about where cards and years are placed. The fault with quick zooming in 6 can be repaired before that, by itself.
*   8 after 7, because the place of the cards decides which lines are difficult.
*   5 after 2 and 6, because it uses the same axis. 9 after 5 and 8: it is one more way to choose a scale, and needs to know when a line bends too much.
*   12 before 11, because 11 needs its warnings. 11 after 8 too, because both are about the lines.
*   13 after 7 and 8, together with 1: they decide who chooses the place of a card, and 13 needs lines that can run to the left.
*   4 and 10 are small and stand alone.
*   15, 16, 17, 18, 19, one after the other: they change the same files. 15 first, so that making room has its new home before Compact gives it up. 16 is designed and reviewed while 15 is built.

## Earlier decisions that this changes

*   Cards arrange themselves, with an opt-out per card: it becomes a choice that is off at first (1).
*   Connections against the dates or the order are refused: they can be made, with a warning (11, 12). Only a circle is still refused.
*   Compact makes room for cards on the line of years, zooming out stops where the cards can't come closer (6), a jump can switch to the true scale (5), and Room for the lines zooms once (9): see 15 to 18.
*   Lists are grouped by era at first, and years by ruler are counted with an era per reign: look at both again with 2 and 3.
