# Closing asks about the calendar editor (30 December 2026)

Follows "Decided when the points were built" in `docs/UPCOMING.md`: the calendar editor keeps its changes until "Done", and closing the window, the app or the project lost them without a word.

## How it works

*   `CalendarEditor` registers with `store.onLeaving`. It takes over the field that is not left, and answers with what closing needs, or null to stay. Without changes it asks nothing.
*   `useProject`: `askDraft` saves first what autosave would save anyway (at most 3 seconds, then the question comes anyway), then asks. `close` and `onCloseRequest` use it.
*   Window: the reply to `app:close-request` can be a promise; `waitForMe` stops the 3 seconds that the system waits. `stay` is handled like "Cancel": `closing`, `quitting` and the open boxes are reset.
*   `waitForMe` is now counted, so that the question about two versions of an entry that ends does not restart the clock while this one is up.
*   The question is over everything (`useModal`). Texts that a calendar can't use stand in the same question. With no other change, the editor's own question for them is used.

## Choices

1.  **With autosave off or on an interval, "Save them and close" is followed by the usual "Save / Don't Save" box**, also when nothing else was unsaved. The saved calendars count as unsaved like any change. Other way: skip the box when nothing else waits, so there is one question; the code then has to tell apart what was unsaved before.
2.  **With autosave off or on an interval, unsaved text is not saved before the question**: that would take "Don't Save" away. A computer that shuts down then loses it, as it did before. Other way: save it anyway.
3.  **"Back to the editor" has the focus**, so Enter loses nothing. Other way: "Save them and close" first, as the box of the system does.
4.  **"Close without them" leaves the editor as it is until the app or project has really closed.** When the next box is cancelled, the changes are still there. Other way: drop them at once.
5.  **What was typed in the steps of a new calendar counts.** As soon as something in the steps differs from how they start, the editor says "The new calendar “…” is not finished." with the texts it can't save: Cancel, Done, Escape (with no other change), leaving the steps and closing all ask. Choosing another shape of year counts too. "Create calendar" does not ask. Other ways: ask only about typed names, not about choices; or ask nothing, as "Cancel" did before.
6.  **A window that closes while closing the project asks:** one question; the window wins.
7.  **When the calendars can't be applied, nothing closes** and a message gives the reason. The editor keeps the changes, and "Close without them" still closes. Other way: close without them after the message.

## What happens at shutdown

*   Windows: the app has no handler for `session-end`, so Windows ends it without the question (not tried). The calendars that were not "Done" are lost; everything saved before is kept.
*   Mac and Linux: the question stays up and the system's own time limit applies (not tried).

## Other windows that hold something back

Not changed: the note of a connection on the timeline (`LinkCard`, until "Save"), "Add scenes to a novel" (ticks and order, until "Add"), the date window of a split scene, the small window that asks for a name, and a half-typed tag type name in "Tag types".

## When the editor counts as changed

*   By what is in the draft, not by which objects it holds: a click can write a value that is there already, and a change can be taken back.
*   The calendar to show is only kept in the editor when one was picked there. `Ctrl+Shift+C` behind the editor changed the one that is shown, the draft held the old one, and so the editor counted as changed and "Done" swapped back.

## Checked

*   `e2e-closing`, part 11: each way of closing with each choice, the editor without changes, the steps of a new calendar, calendars that can't be applied, autosave off, a page that does not answer. One protection at a time was broken, five in all, and a check failed each time.
*   The window suites ran once on the merged code: 15 of 17 passed. `e2e-novel` failed once in a check of a menu's lit row and passed alone (not run on `main`). `e2e-layout` stops at a greyed-out Undo, also without this change; its new stops passed in a temporary copy without the broken part.
*   The calendar part of `docs/guide/check-guide.mjs`.

Not tried: a Mac, a shutdown, a drive that does not answer while the save before the question runs. `website/guide/` was not made again.
