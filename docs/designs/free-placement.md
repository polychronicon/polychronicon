# Who chooses the place of a card

*   **Author:** The author of Polychronicon
*   **Status:** Approved and built
*   **Date:** 2026-12-30

Points 1 and 13 of `docs/UPCOMING.md`. There are three ways. *By hand* is the standard. *Auto-arrange* is a checkbox. *Free placement* is a second checkbox beside it;
while that is on, auto-arrange has no effect and its checkbox is grey.

## By hand

*   Every card has a saved place, also one made with "Next" or by dropping a connection. So a new card does not change the place of another.
*   A card dragged up or down stays at its date. Dragged sideways, it stays where it is dropped, and is off its date. Within 24 pixels on the screen from its date it catches on it, so that
    dragging up or down does not put it off its date by accident. When several are dragged, the one that is held decides that for all.
*   A card off its date has the sign of a mistake (`show-mistakes.md`), with the reason in the details panel.
*   Back to its date: drag it there, or "Back to its date" in the panel or the right-click menu. "Re-arrange" does it for all cards. All can be undone.
*   The line of years does not change when a card is dragged off its date, and no other card moves.
*   **Between the first and the last date a place is a moment:** a card dropped above 1310 stays above 1310 at every zoom, in both scales. **Before the first or after the last date it is a
    distance to that date,** and is the same at every zoom.
*   A card off its date that gets another date stays where it is, marked, until it is brought back. When its date is taken away, it stays, and nothing is wrong any more.
*   A card without a date that is dragged before a card that it follows, or after one that follows it, stays there and is marked. The connection stays. "Back to its place" puts it beside the cards it is connected with.
*   A connection takes the sides that face each other. When the second card stands further left, the arrow points left.

## Auto-arrange

It works as before, but is off in every project until the writer turns it on, and the project remembers that. A card dragged while it is on gets a 📌 and keeps its place, also off its date. Turning it on
sends cards off their date to their date, except those with a 📌. Turned off again, all are where the writer had them.

## Free placement

*   The first time, all cards start where they stand. After that each can stand anywhere, also over another, on the line, or before a card that it follows. Years stay on the cards, and nothing is marked.
*   These places are kept apart. Switching to and fro changes neither set. A card made in one way starts at the same spot in the other.
*   The line of years stays in view, and a button beside the checkbox hides it. It says nothing about where cards stand. The wheel stretches only the line, around the pointer; the cards stand still. Ctrl with the wheel zooms all.
*   With the line hidden the wheel zooms the whole view, and the buttons of the scale and of the line are grey.
*   The line lies behind the cards. It moves sideways with them, and when they are moved up or down it stops at the edge of the view. "Axis top", "Middle" and "Bottom" move only the line.
*   When dates change, no card moves, and the years on the line stay above the same spot.
*   "Fit" shows the cards, and brings the line back to them. "Re-arrange" puts the free places as auto-arrange has them. "Follow auto-arrange" is grey.
*   A new card that is connected with one that stands elsewhere than by hand goes beside that one, and not to the same spot in both. The same holds the other way round.

## What is saved

*   `timeline.json`: in `manual`, `dx` for a place that is a distance, and `offDate` on a card off its date. The latter is needed: files of 1.0.1 have places for dated cards too, often out of date, which never showed.
    Free places are in a list of their own, `free`: the top left corner of each card, in pixels. A project that never used free placement has none.
*   `project.json`: `arrange` in `view`, only when auto-arrange is on; `free`, that free placement is on; `hideLine`; and `lineAt`, how far the line is moved sideways, which like the zoom only says how the window looks.
*   Version 1.0.1 does not open a project saved by the new version. The format is 3, once for all points after 1.0.1.

## Projects of 1.0.1

Their `autoLayout: true` can't tell a choice from the old standard, so it does not count: they open with auto-arrange off, once. The app works out where auto-arrange has the cards, and takes that as their places.
Opening writes nothing: the files stay as they are until the first real change, and each opening gives the same result.

*   A project that had auto-arrange off keeps its places. Only cards without one get the place where they stand.
*   Places that were not in sight in 1.0.1, because auto-arrange was on, go.
*   The old app pushed a dated card right of an undated card before it. That card goes to its date, and the undated one is marked if it stands after it.

## Alternatives Considered

*   **Undated cards outside the dates as moments, as before.** They pile up in stairs when zooming out and fly apart when zooming in.
*   **In free placement the cards and the line zoom together, like a picture.** The author chose cards that stand still.
*   **A card off its date goes to a new date by itself.** The author chose that it stays.
*   **1.0.1 can open and save new projects.** It would lose free places and put cards back to their date without a word.
