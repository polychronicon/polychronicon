# `e2e-writing` stopped once in `typeInAStall`

## What happened

In one run of 13 suites, `waitForFunction(() => window.__sent)` ran out of time on the first call of `typeInAStall`. It passed in
14 later runs. The fault was in the test. No text was lost.

## Cause

`typeInAStall` replaces `setTimeout`, and lets its commands follow when the editor's 300 ms timer passes the typed text on. A
save also passes the text on (`askToSave` calls `handOver`), and that cancels the timer. `__sent` is then never set.

The click in the entry list just before is a `quiet` change. It leaves a save due 600 ms later, and the badge, which `saved()`
watches, stays "Saved". In a probe the editor's timer ran about 85 ms before that save. With a pause of 150 ms before typing,
the save came first: the same timeout. The text was on the page and in the file, the focus was in the editor, the badge said
"Saved".

That this happened in the one failed run is concluded from the same call and the same line. That run left nothing to check it with.

## Repair

`typeInAStall` presses Ctrl+S before it waits for "Saved", which runs what is due. With a pause of 400 ms before typing the
suite passes with that line, and fails without it (at `Panel 0`). A failure now names the timer's state, the focus, whether
the text is on the page, and the errors.

## For other tests

"Saved" on the badge does not mean that no save is due. A test that depends on the editor's own timer presses Ctrl+S first.
