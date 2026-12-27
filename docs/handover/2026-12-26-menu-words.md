# Words that broke in the middle (26 December 2026)

Built on `250ae7c`. The new wrapping
(`2026-12-26-scrollbars-wrapping-logo.md`) broke short words of the app: "Yello w" in the menu on selected text, and more in
places that the tour of `e2e-layout` did not visit. Nothing changes in the files of a project.

## The rule now

`body` had `overflow-wrap: anywhere`. With that, a box in a row can get as narrow as one letter, and a list of exceptions had to
name every label of the app. That list always misses one.

Now `body` has `overflow-wrap: break-word`: a word breaks only when it is longer than its line, and a box in a row stays as wide as
its longest word. **So a new label, button or menu needs nothing.** One short list, right below it, names the boxes that stand
in a row, a menu or a grid with words of the writer. Those may still get narrower (`anywhere`). A new place of that kind belongs
in the list. If it is forgotten, a very long name sticks out or something scrolls sideways, and the tour says so.

## What was repaired

| Where | What was wrong |
|---|---|
| Menu on text, on selected text and on a misspelled word, also in the novel | "Yellow", "Green", "Orange", "Purple", "Scene" and "New entry from selection" broke |
| Menu on a misspelled word near the bottom | It went out of the window: the suggestions come in a moment after the menu was placed. This is older than the wrapping. |
| Card of a linked entry | The "×" stood alone on a second row. Not new: it was so before the wrapping too. |
| Details, "Linked from" | "mentions" and the type of a tag broke, down to one letter on a line |
| Card on the timeline with a long date | "Lore" broke |
| Note of a connection | "Cancel" broke |
| Calendar window | "Calendars" and "Cancel" broke beside a long message, "Month" broke in the table, and "Outside months" was cut off |

## Choices, not seen by the author yet

1.  "New entry from selection" stands on one line before its three buttons. There is room for it, so it did not need a line of
    its own.
2.  The card of a linked entry is 420 pixels wide. It was 380.
3.  The four columns of the calendar window go below each other under 1416 pixels. It was 1390. The table needs the difference
    to show "Outside months".
4.  In "Linked from", the type of a tag takes at most half of the line.
5.  The title of a linked entry in a tag starts at the left when it takes several lines. It was in the middle.
6.  Messages at the bottom can be a little wider and take fewer lines. That comes with the rule.

## The tour

It had 60 stops and has 153. New are every right-click menu, the cards of links, the windows that ask or refuse something, every
section of the calendar window with one more of each thing, the other kinds of calendar, and the list and details in more
states. It now looks for broken words on the cards of the timeline too, and at every word of a text instead of only the first
long one. It also checks that the buttons of a card stay in one row.

*   The suggestions for a misspelled word come from a stand-in, because the hidden window gets none from the system.
*   Tags that point to an entry are written as `entry: <id>`. The tour had `link:`, so it never saw one until now.
*   A tag has no right-click menu, and the text in a card has none of the app's own. So there was nothing to visit there.

## Found, and left as it is

*   After OK was refused in a window that asks for a name, Esc does not close the window until the field is clicked. "Cancel" works.
*   The badge with the scale, such as "Months · compact", can lie over the bottom of the note of a connection.

## How it was checked

*   The new tour on the old code found every fault in the table above. On the new code it finds nothing, at 900 by 600 and at
    1440 by 900.
*   Parts of the repair were taken out again, in groups, and the tour noticed: the list for the writer's words, the place of
    the menu, the width of the label, the half line in "Linked from", and the width of "Outside months". **Not noticed:** the
    rule that keeps "How they relate" on one line, and the title in a tag that starts at the left. Those were only looked at.
*   The pictures of all stops at 900 by 600 were compared between the old and the new code, and those that differ were looked at.
*   Not tried: the menu with real suggestions from the system, a Mac, and a screen with another scale.
