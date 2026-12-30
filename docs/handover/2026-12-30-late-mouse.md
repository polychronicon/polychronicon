# An unsteady step of the `menus` part (30 December 2026)

`e2e-novel` failed once under load with "ArrowDown to row 2: 5 seen", in the list for choosing an entry to link to.

The test moved the mouse onto the list and pressed an arrow key at once. When the app noticed the mouse only after that key,
the choice went back to the row under the mouse in the middle of the walk. With the mouse handlers of
`src/ui/editor/links.tsx` delayed by 60 ms in a trial build, the old test failed with that very line, and the new one passed.

The test now waits until the row under the mouse is lit. The app is unchanged: for a writer, a mouse that has just moved
chooses the row under it.

## Choices

None.
