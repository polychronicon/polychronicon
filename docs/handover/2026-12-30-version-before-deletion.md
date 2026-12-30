# The version before a larger deletion

The guide check, part `history`, once failed at "a large deletion keeps the version before it". The list had only "First draft"
and "When the project was opened".

## The cause of the failed check: the check

It typed " The Grey Heron.", waited 900 ms and rewrote the whole entry. The editor passes its text on after 300 ms and autosave
writes 600 ms later, so 900 ms is exactly the time of the two. When the rewrite came first, those three words were never saved.
The project before the deletion was then the one of "First draft", and a version that says the same as the last one is not
written a second time. Nothing that had been saved was lost. The list is the same as in the failed run when the wait is left
out, and the unchanged step also failed once by itself.

The check now waits for the words to be in the file, and for a version to be on the disk before it opens the window, which
reads the list once. The second had not been seen to fail.

## A fault that was found on the way, in the app

`Recorder.keep` (a named version, and the one before a restore) set what deletions are compared with to the state it had just
written, also when a save came in while it was writing. Words that such a save brought, deleted later, were then in no version.
It takes a writer who closes the window and writes on while the version is still being written, so a large project or a slow
folder. `keep` now leaves a newer save as it is. The rule for when a version is kept is the same. A test in
`src/core/history.test.ts` fails without the repair. It was not made to happen in the app itself.
