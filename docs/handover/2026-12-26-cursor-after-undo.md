# The cursor after undo and redo

26 December 2026, branch `feature/novel-view`. First the novel page (`344598a`), as the author asked. Then Write and
the cards, on the condition that the repair works the same there. It does.

## What was wrong

On the novel page, the first Ctrl+Z put the cursor back where it was. After a redo and another undo, it stood at the end
of the changed text. That was often in the next scene or in the next chapter title, and typing went on there. In the unit
tests, 17 of 20 kinds of changes ended in the wrong place or lost the selection.

**The cause** is in the editor's own history (`prosemirror-history`). Every undo and redo sets a mark that the cursor was
moved. With that mark, the next undo or redo does not remember the cursor, but the end of the changed text
(`selectionFromChanges`).

Write and the cards had the same cause with a smaller effect. The cursor stayed in the same text, but after undo, redo and
undo, a selection did not come back. The exception was an entry that is open twice: after a change that arrived from the
other place, the cursor could jump to the end of the text.

## What it does now

| | Where the cursor goes |
|---|---|
| Undo | where it was just before the change |
| Redo | where the change had left it |

*   This holds however often, for all commands, typing, pasting, formatting and changes across scenes, and also when the
    writer clicks somewhere else in between. A selection comes back too.
*   Quick typing is one step, as before. Undo goes to where it began, redo to its end.
*   The page shows the cursor, and the details panel shows its scene. That needed no change.
*   Text, files and undo steps are as before.

## Where

| Subject | Where | What later steps need to know |
|---|---|---|
| The repair | `keepCursor` in `src/core/novelDoc.ts` | It remembers the cursor before and after each step, and counts along with the history. It uses only public functions of the history. |
| Its place | the extension `KeepCursor` in `src/ui/editor/extensions.ts`, for the novel page, Write and the cards | It has to come after the history, so its priority is below 100. Otherwise the first edit gives an error. |
| Text that arrives from elsewhere | the effect with `setContent` in `src/ui/editor/RichEditor.tsx` | It sets the text and the cursor in one `chain()`. In two actions, a redo went to the end of the text. |
| Splitting | was `cursorAfterUndoneSplit` in `novelPlugins.ts` | Taken out. The general repair covers it, and its checks still pass. |
| Unit tests | "the cursor after undo and redo" and the random test in `novelDoc.test.ts` | The random test compares the cursor after every undo and redo. |
| In the app | `e2e-novel`, part `commands` | Every command compares the cursor. Step 9 of the output goes through eight kinds of changes in a low window, types after the last undo, and reads the file. |
| In the app, Write and cards | `e2e-links`, step 6 of the output | The same with five kinds of changes in a pane and in a card, and with a change that arrives from the card in the pane. |

**Every change of the text has to go into the history.** That is so today, in all three. A change with `addToHistory: false`
would not be a step. `keepCursor` would count it as a part of the step before it, and when there is no step yet, the
window goes blank. The links suite notices that.

That it is so today was checked in the code and in the app. Text comes in from outside in two places, the `setContent` in
`RichEditor.tsx` and the one in `links.tsx`, and both are steps. Another entry gets a new editor with an empty history. Only
getting and losing the focus skip the history, and they change no text. A trial copy of the app that reported every text
change outside the history, and every difference between the two counts, reported nothing in the suites links, writing and
interactions, and in `e2e-novel` without its speed check.

The editor itself changes the page after an undo in one rare case: when everything was selected and the page is empty
afterwards, it turns what is left into an ordinary line. The remembered places move along with that.

## Checks

*   The new checks failed on the code before the repair, in the unit tests and in the app with real keys.
*   4,200 other random runs, with 99,217 edits: no fault.
*   Nine mistakes put in on purpose. Eight were noticed. The ninth kept too many places, which only costs memory. There is
    a check for it now.
*   Write and the cards: their check failed on `344598a`. Four more mistakes were put in on purpose: no repair in Write and
    the cards, no repair on the page, the repair before the history, and text and cursor set in two actions. All four were
    noticed.

## Speed

The repair does not slow down typing. With 150,000 words, one key press costs the editor 0.0084 ms instead of 0.0075 ms, and
an undo or redo 0.0103 instead of 0.0075 ms (without drawing). In the app, two builds that differ only in the repair ran the
speed check four times each, in turns, with no other test running:

| | Slowest key, steady typing | Slowest key, with pauses | Usual |
|---|---|---|---|
| Without the repair | 22, 27, 25, 25 ms | 17, 19, 14, 13 ms | 8 to 9 ms |
| With it | 17, 16, 26, 17 ms | 17, 14, 14, 14 ms | 8 to 9 ms |

The slowest key differs by about 10 ms from run to run, so one run proves nothing.
