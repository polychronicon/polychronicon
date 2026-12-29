# Upcoming changes

What changes after 1.0.1, asked for by the author on 28 December 2026. Nothing here is built yet. How each point works now has not been looked up in
the code yet: that is the first step of each. A point that is done moves to `docs/ROADMAP.md`, under its version.

| | Change | Kind | Status |
|---|---|---|---|
| 1 | Auto-arrange is off by default when entries are made on the timeline | Changed default | To do |
| 2 | Years are counted continuously; eras are no longer the main way of counting | Change | Question open |
| 3 | An era can have an end | New | Question open |
| 4 | Text typed in the box of a new entry on the timeline becomes its title | Change | To do |
| 5 | Jump straight to a view of months, years, decades, centuries, and any others | New | To do |
| 6 | The compact view has faults, among them zooming quickly, which ends at the wrong place | Repair | To find out |
| 7 | Auto-arrange places cards without a clear logic | Review and repair | To find out |
| 8 | Clean lines between connected cards that stand almost above or below each other | Repair | To do |
| 9 | A view that zooms in until no line has to bend more than normal | New | To do |
| 10 | The timeline no longer moves by clicking and holding; it moves only while a certain button or key is held | Change | Question open |

## The points

1.  **Auto-arrange off by default.** A new entry on the timeline stays where it was made.
    *   Open: only for new projects, or also for projects that exist?
2.  **A continuous year count.** The main timeline shows years that count on without starting again. An era that is added does not take over the counting.
    *   Open: where does an era still show: as a band or name on the timeline, beside the year in a date, or both?
3.  **The end of an era.** An era has an optional end date, or shows that it ends when the next one begins.
    *   Open: may there be years between two eras that belong to none?
4.  **Title first.** What is typed in the box of an entry that was just made on the timeline is its title, and does not go onto its page.
5.  **Jump to a scale.** One step to each scale that the timeline has, without zooming through the others.
6.  **Compact view.** Find the faults first, with a project that shows each, and then repair them. 
    *   Known: zooming in and out quickly ends at the wrong place on the timeline, each time. A card was probably selected then. Try it with and without one, and in
        the true scale too.
7.  **Auto-arrange.** Cards end up above or around each other for no reason that can be seen. Review the rules, write down in plain words where a card goes and why, and
    repair what does not follow them.
8.  **Lines between close cards.** When two connected cards stand almost above or below each other, their line partly disappears behind the cards. It has to be visible as a whole, and
    look clean.
9.  **A view with room for the lines.** An option that zooms in by itself until no two cards are so close that the line between them needs extra bends. That can be very far in.
    *   Decided: it zooms once, when it is chosen. It does not stay on, and nothing shifts when cards are added or moved.
10. **Moving the timeline on purpose only.** Clicking and holding the main timeline does not move it any more. It moves, sideways and up or down, only while a certain button or key is
    held, like the middle mouse button.
    *   Open: a key as well, for a laptop without a middle button, such as the space bar?
    *   Check in the same step: what the mouse wheel does stays as it is, and the user guide says how to move the timeline.

## Order of work

*   2 and 3 belong together, and come first: they decide what the axis shows. They need the answers above.
*   7 and then 6: both are about where cards and years are placed. The fault with quick zooming in 6 can be repaired before that, by itself.
*   8 after 7, because the place of the cards decides which lines are difficult.
*   5 after 2 and 6, because it uses the same axis. 9 after 5 and 8: it is one more way to choose a scale, and needs to know when a line bends too much.
*   1, 4 and 10 are small and stand alone.

## Earlier decisions that this changes

*   Cards arrange themselves, with an opt-out per card: it becomes a choice that is off at first (1).
*   Lists are grouped by era at first, and years by ruler are counted with an era per reign: look at both again with 2 and 3.
