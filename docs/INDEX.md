# Index: decisions, past problems, open points

Read this once at the start. It is complete but short: each line names the full text, which you open only when you
need it.

*   **H** = `docs/handover/HANDOVER-novel-view.md`, **D** = `docs/designs/novel-view.md`.
*   **The app was called Chronicle up to version 0.8.** Finished documents still have that name, and so has
    `src/core/oldName.ts`, which reads what the old app saved. `docs/handover/2026-12-26-rename.md` lists every place.
*   **Commit numbers in these documents** (like `1e9534f`), and the branch `feature/novel-view`, belong to the repository in which
    the app was made before it became public. They can't be looked up here.
*   To open one section: `grep -n '^#' <file>` gives the headings with their line numbers. Read only those lines.
*   **State when first written:** 26 December 2026, commit `1e9534f`, version 0.8.0. The novel view is built, with six changes
    after it. Newer: `git log`, and the files with a date in `docs/handover`. H "Handover: novel view, all six steps done"

**Keeping this true.** The chat that finishes a piece writes the details in a new file
`docs/handover/<date>-<subject>.md`, and adds its lines here in the same commit. A line that became untrue is
corrected at once. Finished files are not changed. The main chat checks this when the work comes in.

## Decisions by the author

Do not ask these again, and do not undo them.

*   **Timeline:** a connection that would close a circle is refused; one against the dates is a mistake, which is shown (30 December 2026). One timeline per project. Cards are
    placed by hand; auto-arrange is off until the writer turns it on (30 December 2026). Selecting several cards is for moving and deleting, never for connecting
    them all. The axis can be at the top, in the middle or at the bottom, without overlaps. Any card can be hidden,
    and a list finds it again. Copy and paste also work between projects. A connection that is dropped on an empty
    spot of the timeline asks for a new entry there: on as standard (30 December 2026), and a setting switches it off.
    `docs/handover/2026-12-30-dropped-line.md`
*   **Lists and saving:** categories, grouped by era at first. Right-click menus on cards and entries. Autosave after
    every change is the standard; intervals and "off" exist. Closing asks to save when needed.
*   **Calendars:** all kinds, several per project, one viewing calendar, matched to each other. **No approximate
    matches. No second calendar on the axis.** A range "in use from/until". Days have 24 hours; keep other lengths
    possible for later. The editor starts from templates, with sections, a live preview and an optional step-by-step
    guide. Counting years by ruler works already, with an era per reign; nothing was built for it.
*   **Left out of version 1:** AI features, automatic mentions, a plot grid.
*   **Next:** search, statistics, map notes (an image with pins, no more). Import from other programs waits.
    `docs/ROADMAP.md`
*   **Novel view, what was asked:** scenes go in one at a time, several at once, or as everything that follows. Novel
    order and timeline order are separate. The writer takes one or more paths of a branch, in any order. A split scene is
    followed directly by its second half, with the same date. **Scenes never merge.** Lists and export use the new
    timeline order. H "What the author wants", D "Goals", "Non-Goals"
*   **Novel view, refused:** separate editors on one page, an order locked to the timeline, a novel that
    follows the timeline by itself, a list without chapters. D "Alternatives Considered" (A to F; the author was not
    asked about E and F)
*   **Novel view, chosen:** one file per novel; the project format stays 2 (it did; it is 3 since the count of years, see "Timeline and calendars"); an emptied scene stays in the novel; new
    scenes and splits can be made in the view; a rescue copy only when a save empties a scene; any type by hand, but
    only type Scene when following; Ctrl+Z on the page is the editor's undo; a card of a scene in the open novel is
    read-only; a scene with a missing file keeps its place; the border is a line or a title, not ⁂. D "Smaller
    choices"
*   **25 December 2026:** the details panel goes back to the entry being written in. When a redone split no longer
    fits its date, the writer chooses one. Tests may overwrite the clipboard.
*   **26 December 2026:** test windows never take the focus or appear on the main screen. New chats read this index,
    not the full texts.
*   **26 December 2026, about the app** (all built): the type Bible went into Lore, which leaves Scene, Lore and Map;
    new Lore entries start on the timeline. A scene break shows three stars (⁂). After adding on the novel page, the
    cursor goes to the last scene that was added. A half-typed tag is cleared when the panel shows another entry.
    Moving the cursor to another scene is not an unsaved change. A scene or chapter that is dropped below the last
    row of the novel's list goes last. H "Changed after step 6". Undo and redo put the cursor or selection back
    (`docs/handover/2026-12-26-cursor-after-undo.md`).
*   **26 December 2026, the choices that were made without asking:** the author went over all 41. 25 stay as they are. 16 are
    changed, and built:
    *   Adding scenes: paths are put in order by dragging, starting by date, without confirming. The scenes from where the
        paths meet stay, also when all paths are left out. A whole group can be ticked.
    *   Lists: Shift+click takes everything in between. Dragging moves all selected entries. Without a date or a connection,
        entries go in the order in which they were made.
    *   The novel opens at the line that was left, also after a restart, and each novel remembers its own place. After a
        link, that is the scene with the link. A scene with a missing file gets a grey row. A chapter title on the page gets
        "Add scenes here" and "Remove chapter" in its menu.
    *   The toolbar keeps its two rows, and the app remembers its window size. Tabs and panels are not an unsaved change. A
        date that is dropped and a paste that is not finished give a message. An empty text says "0 min read".

    `docs/handover/2026-12-26-decisions.md` has each choice. `docs/handover/2026-12-26-sixteen-changes.md` has what was
    built, where, and the small choices made on the way, which the author has not seen yet.

*   **26 December 2026, how it looks:** wrapping goes before scrolling sideways wherever possible; only the timeline goes
    sideways, and "…" stays on titles in tabs, cards and lists. Scroll bars have the style of the app. The logo is a book with
    an eye on its cover: the author approved both drawings, so change no shape or colour. Built.
    `docs/handover/2026-12-26-scrollbars-wrapping-logo.md` has the small choices, not seen by the author yet.
*   **26 December 2026, the new name:** the app becomes **Polychronicon**. The author let Claude decide the rest, to be
    logged: `docs/handover/2026-12-26-decisions-by-claude.md`. Built as version 0.9.0, with some more small choices:
    `docs/handover/2026-12-26-rename.md`. The author has not seen any of them yet.
*   **26 December 2026, two versions of one entry:** the writer sees them beside each other and chooses: one of them, or both.
    Also before a save, when the file changed on disk. Built. `docs/handover/2026-12-26-file-conflicts.md` has the small
    choices, not seen by the author yet.
*   **26 December 2026, sync and closing:** the author chose three repairs: a copy and a message before a file that another program changed is
    written over (no question), a message about a second `project.json` or `timeline.json`, and never closing without a word while
    something is not saved. Joining the connections of two computers was not chosen. Built.
    `docs/handover/2026-12-26-sync-closing-fixes.md` has the small choices, not seen by the author yet.
*   **26 December 2026, version history and exporting:** both were asked for, exporting in formats that Word and Google Docs open easily.
    Built. How versions stand on the disk, and that old ones are never removed, are
    the two larger choices: `docs/handover/2026-12-26-version-history.md`. **Removing old versions by itself needs a word from the author.** The small
    choices, not seen by the author yet, are in that file and in `docs/handover/2026-12-26-export.md`. Two faults that came up in the check of
    these two, around "Don't Save" and links in Markdown, were repaired, with small choices of their own:
    `docs/handover/2026-12-26-history-export-repairs.md`.
*   **27 December 2026, the version and the license:** 1.0.0 is the version with version history, exporting and the first installer. Nobody may sell the app;
    writers may sell what they write in it. `docs/handover/2026-12-27-installer.md`
*   **27 December 2026, the installer:** before it installs anything, it asks whether the person wants to install, and to agree to the license. The author wants a box to
    tick for the license, our logo on the pages, and the question in English. Public since 1.0.1; the installer of 1.0.0 has none of this. Five small choices, not seen by the author yet: `docs/handover/2026-12-27-installer-consent.md`
*   **28 December 2026, what changes after 1.0.1:** thirteen points, among them mistakes that are shown and not refused, auto-arrange off by default, a continuous count of years instead of one by era, and eras with an
    end. They change some of the decisions above. `docs/UPCOMING.md` says which are built.
*   **29 December 2026, mistakes are shown and not refused** (point 12; built in three parts: A, the signs, the list and "meant", B, the fields of dates and the calendar editor, and C, damaged files): what was typed or placed stays, with a sign, a reason and
    a list; a mistake can be "meant"; only what can't be drawn or saved is refused. `docs/designs/show-mistakes.md` has every refusal and silent correction of the app in tables ("Everything that is refused or changed
    back now"), what is still refused, and "Damaged files". The four small points under "Open Questions" are decided (`docs/UPCOMING.md`, "Decided when the points were built"). What is built, choices not seen by
    the author yet, and the places that wait: `docs/handover/2026-12-30-show-mistakes.md`, for part B `docs/handover/2026-12-30-mistakes-in-fields.md`, and for part C
    `docs/handover/2026-12-30-damaged-files.md`
*   **30 December 2026, a list of tags with something else in it, and versions made while a file was damaged:** such an entry file counts as damaged (built). Those versions
    stay restorable entry by entry only, as built. `docs/handover/2026-12-30-tag-list.md`
*   **30 December 2026, who chooses the place of a card** (points 1 and 13): by hand is the standard, auto-arrange is off in every project until the writer turns it on, and a card can stand off its date with a sign and
    "Back to its date". In free placement a card can stand anywhere, its places are kept apart, and the wheel stretches only the line of years. All answers of the author: `docs/designs/free-placement.md`. Not seen by
    the author yet: eight small choices of the first part and twelve of free placement, in `docs/handover/2026-12-30-free-placement.md`
*   **30 December 2026, a card in the middle of a connection** (point 11; built): the point of a connection is dragged onto a card. Five small choices, not seen by the
    author yet: `docs/handover/2026-12-30-card-in-the-middle.md`
*   **30 December 2026, the View menu** (built): the choices of placement and of scale are in one menu "View" of the toolbar, which stays open while things are chosen and closes with
    a jump. What is something the writer does stays in the toolbar. The choices made on the way, which are decided: `docs/handover/2026-12-30-view-menu.md`
*   **31 December 2026, the chosen view stays** (point 15; built): Compact, True scale and Room for the lines are three views. Room for the lines no longer zooms once, which takes back that part of
    point 9: every stretch keeps its length, except that two dates are never closer than a card needs. Choosing a view keeps the level, and a level keeps True scale and Room for the lines. The level
    belongs to the whole line. Choices not seen by the author yet: `docs/handover/2026-12-31-room-view.md`

**Not decided yet:** none of the choices in H "Decisions for the author to review". That list was not changed, so the file above
counts.

## By part of the app

### Saving and commands

*   Change the project only with `store.update((p) => …)`, and make the result from `p`. **The type checker does not
    see `store.update(() => …)` with something made from `project`: text is then lost without a message.** H "Commands
    put older text back"
*   Never set `current` while drawing: a redraw can show an older project. H "The badge that stayed on "Unsaved""
*   Look for the gap in time too. A command that waits for a file or a question has the same gap, for seconds. H
    "Lessons so far"
*   **The calendar editor keeps its changes until "Done", so closing asks it** (`onLeaving` in `useProject.ts`, one window at a time). It answers with what closing needs, or "stay". The window close waits for it (`CloseState.stay`, `waitForMe`). A new window that holds changes back registers there. The calendar editor counts as changed by what is in its draft (`differs`), and keeps a calendar to show only when one was picked there. An error in what it answers leaves everything open: the page's default answer would close the window.
    `docs/handover/2026-12-30-closing-calendar.md`
*   Every editor passes its text on (`useHandOver`) before a save, closing, undo, a command, or leaving a view. D
    "Handing over typed text"
*   **An editor that passes its text on by itself (timer, blur, going away) uses the `pass` that `useHandOver` returns.** An error then counts as a
    save that failed, and with `words` the words of an editor that goes away are kept in `.trash`. An error outside `pass`, in an effect that
    cleans up, takes the whole app off the screen. The editor makes the Markdown before it clears its timer, or the text is no longer due.
*   A save that empties an entry copies the old files to `.trash`. New files are written before changed ones. A new
    autosave setting first saves what was due. Undo in the Timeline keeps the open view. D "Saving", H "What step 1
    changed"
*   What only says how the screen looks is no unsaved change: the open view, novel, scene, tabs, panes and panels, and
    the place in a novel. Pass `quiet: true` for those, and for nothing else. Such a change does not touch the badge.
    H "Changed after step 6", `docs/handover/2026-12-26-sixteen-changes.md`
*   **A project saved under the old name, or by an older version, stays as it is until the first change that is not `quiet`** (`asFound` in
    `useProject.ts`). Until then nothing is written, not at closing or with Ctrl+S either. What happens by itself at opening
    must be `quiet`, or opening rewrites the project. `docs/handover/2026-12-26-rename.md`
*   **What a file holds and the app can't show is in `project.aside`:** connections and places by hand of an entry whose file is
    missing or damaged, connections that would run in a circle, and the place in a damaged novel. `links` and `manual` never hold it, and saving puts it back where it
    stood. A command that takes connections away from an entry, or gives them to another one, uses `changeLinks`
    (`src/core/aside.ts`), or what was deleted comes back. `docs/handover/2026-12-26-missing-file.md`
*   **A missing `timeline.json` can still come, so the app writes none by itself** (`aside.noTimeline`): only the first connection or place by the writer does. What gives cards places without being asked must stop for it.
*   **An entry or novel file that can't be read, is empty, or is cut off in its header is in `Project.damaged`, and nothing may write to it, move it or delete it.** `openProject`
    keeps it out of the files that the app counts as saved, because `diffFiles` moves what is in there and not in the project to
    `.trash`. What counts as damaged is decided in `readEntry` and `parseNovel` (`format.ts`) and `readProject` (`electron/files.ts`).
    `docs/handover/2026-12-30-damaged-files.md`; how empty files were found: `docs/handover/2026-12-26-empty-file.md`
*   **The name of a file comes from `fileFor(p.damaged, entryPath(e))`** (`damaged.ts`), never from `entryPath` or `novelPath` alone, or a save can write over a damaged file.
*   **What makes another calendar the main one goes through `noteMain`** (`damaged.ts`): a damaged file can have dates without the name of a calendar, and those belong to the main one of when it was last read.
*   The files for the version history go through `withDamaged`, so a version knows what is missing in it. `canGoBack` (`restore.ts`) decides whether it can be restored as a whole.
*   **Two or more files of one entry with something in them: the writer chooses before anything is written** (`findConflicts` and
    `openProject` in `format.ts`, `conflicts.ts`, `ui/Conflicts.tsx`). `openProject` stops with an error when an answer is missing.
    `docs/handover/2026-12-26-file-conflicts.md`, also for all of the next five points
*   **`known` in `api.write`: each file as the app last read or wrote it.** `main.ts` compares an entry file with that right before
    it writes or removes it. One that differs is left alone and comes back in `changed`. Then `settleChanged` asks, and `saveAll` saves
    again.
*   **`project.json`, `timeline.json` and novels that differ from `known` get a copy in `.trash`, and are then written over, without a
    question** (`holdsNews` in `src/core/synced.ts`). They come back in `copied` and count as known from then on, or each try of a save that fails
    makes another copy. Only the open view, tabs, panels, places and zoom in `project.json` are no difference. **A new field in `project.json` that only
    says how the window looks belongs in `contentOf` there,** or a copy is made nearly every time.
    `docs/handover/2026-12-26-sync-closing-fixes.md`, also for the next lines with "closing"
*   **A second `project.json` or `timeline.json` is read by `api.secondFiles` only, to compare it, and never comes into `known`:** the next save
    would move it to `.trash`. A message names it at each opening (`aboutSecond` in `synced.ts`).
*   A message from `useProject` stays until OK, or until a project opens (`tell` in `App.tsx`). One that comes up during the save before closing is
    shown again by the system.
*   **Only `saveAll` calls `api.write` for the project, and only one at a time** (`writeNow`). `saved.current` is brought up to date for
    each file in `done`, also after a save that stopped halfway. If not, the app takes its own text for that of another program.
*   **`writeNow` and `saving.current` never end with an error, and a question always ends** (`stopAsking`). Others wait for them: one
    error that got through stopped all later saves. `saveAll` may throw; the badge then gives the reason. The same file, "After an
    unexpected error"
*   **The window never closes by itself while a save runs** (`saveFirst` in `main.ts`): after 8 seconds, and then every 15, the system asks. Time does
    not count between `api.waitForMe(true)` and `(false)`, while the app itself asks the writer something. A save can wait for the
    writer for minutes, so whatever comes after `await store.save()` has the gap in time that is named above.
*   **What says how saving went belongs to one project** (`stuck`, `dirty`, `failed`, the timer, the reason on the badge). `swap` in `useProject.ts` ends it, for
    opening, making and closing a project. A new one of these belongs there too, or the next project asks to save what was not changed.
*   **A save holds on to the project it began with** (`mine`, an `Open` in `useProject.ts`), and looks after every `await` whether that is still the open one
    (`current.current !== mine`). Without that, a save that ends late takes its files for those of the next project.
    `docs/handover/2026-12-26-history-export-repairs.md`, also for the next five points
*   **While the box with "Don't Save" is open, a save writes what was there when it was asked for (`mine.asked`), not what is there when its turn comes.**
    The project is `held` then: `mine.boxes` says which box is open, and `askToSave` sets `mine.asked`. Without a box, a save that waited writes the newest text.
    A new box about saving belongs in `mine.boxes`.
*   **Autosave goes through `autosave()`, never through `writeNow` directly:** it waits while the project is `held`, and `goOn` makes up for it after "Cancel".
*   "Don't Save" goes through `leave`, for the project and for the window: saves that were asked for end first, and nothing is asked any more
    (`mine.left`, until the window says that it stays open). A normal close goes through `saveEverything`, which saves until nothing is left. **Never close with one `writeNow` only:** what is
    typed while it writes is then lost.
*   When a save fails after "Don't Save", the project stays open once and says why. When the badge said before the box that saving does not work, it closes, with
    a message on the start screen. **"Don't Save" must always be able to leave** (b8e974a).
*   What opens a project counts itself in `chosen`, and stops when another one was chosen meanwhile.
*   `handOver` returns an error when an editor can't pass its text on. `saveAll` saves the rest first, and then fails with it (`stuck`).
*   An editor that holds a text by itself, like the page of the novel, needs `useReplaced`: it gets the version that was chosen.
*   **Only a save that worked tells the version history** (`recorder.current?.saved(files)` at the end of `saveAll`), and no save waits for it.
    "Version history" below
*   After a change here, run all 20 suites. The unit tests miss faults.

### Novel view

*   Everything that changes the list of an open novel goes through `NovelPage.run`. The page does not take over a
    change made to `project.novels` from outside. H "What step 4 added"
*   A new way to leave the view, or to change the project from outside the page, calls `store.handOver()` first. The
    call in `openAddScenes` stays, although no test needs it.
*   `!writing` does not mean the Timeline. There are three views: use `onTimeline`, `writing`, `inNovel`.
*   The place in each novel is `view.workspace.places` in `project.json`, written by `keepPlace` at a change of scene and
    with every hand-over, not at each key. `novelScene` is only read, for older projects.
*   A scene with a missing file is in `novel.contents` and not on the page. `moveItem` and `takeOut` work on that list, so
    its place stays. `2026-12-26-sixteen-changes.md` in `docs/handover`
*   Novels come in the order of their files. Use `novelsByName` and `shownNovel`.
*   How it should look and act: D "The novel view on screen", "Commands", "Scenes that are also open in a card",
    "Reusing the Write editor"
*   Speed goals (50 ms per key, 2 seconds to open) are met and tested. D "Speed"

### Rules of the page

*   `syncPage` needs the editor's own document from the last sync as `before`. **A page from `buildPage` never counts
    as equal, and rewrites files without a sign.** H "What step 3 added"
*   Sync before every undo, redo and command, and at once after every undo and redo.
*   Undo puts the cursor where it was before the change, redo where the change had left it (`keepCursor`). It counts the
    history's steps, so it comes after the history, and no change of the text may skip the history
    (`addToHistory: false`). Write and the cards use it too. `2026-12-26-cursor-after-undo.md` in `docs/handover`
*   After a change here, run several thousand seeds of `randomRun` once, and count the faults in the output, not the
    exit code.
*   The rules: D "The page", "Scenes never merge", "Undo", "How the parts fit together"

### Novels, order and splitting

*   Undo a split with `undoSplit`, never `deleteEntry`, which loses the notes on connections. D "Splitting and
    starting scenes"
*   `settle` goes through all branches with the answers so far, and asks `nextBranch` again after a path is left out. What
    goes with a path (`onlyThrough`) is worked out on everything that is ticked, before anything is left out, so the scenes
    from where paths meet stay. H "What step 2 added", "What step 5 added", `docs/handover/2026-12-26-sixteen-changes.md`
*   The rules: D "Timeline order and branches", "Adding scenes", "The novel and its file"

### Text as Markdown

*   Text must come back exactly. Add each new kind of text to the random tests in `markdown.test.ts`.
*   Repaired, and tested now: deep bullets and quotes, a line with only Shift+Enter, a heading ending in "#", line
    breaks at the edge of a code block. H "Repaired after step 3"
*   `readType` in `src/core/model.ts` reads the type of an entry, and turns the old `bible` into `lore`. H "Bible is part of
    Lore"
*   Count words with `wordsInMarkdown`, which reads text as the page does. H "Word counts"

### Version history

*   `src/core/versionFiles.ts` says how versions stand in `.history`, `electron/history.ts` reads and writes them, `src/core/recorder.ts` decides
    when one is kept, `src/core/restore.ts` compares and puts back, `src/ui/History.tsx` is the window.
    `docs/handover/2026-12-26-version-history.md`, also for the next points
*   **Files in `.history` are only added, never written over,** so a sync program has nothing to choose between. A name with a sum in it shows
    whether the text arrived whole; the file of a version ends with `end`. What is not whole is named, never shown as something else.
*   **A new field in `project.json` that only says how the window looks belongs in `forHistory` too,** beside `contentOf` in `synced.ts`, or looking
    around makes versions. A new setting that is content belongs in `settingsOf` and `restoreSome` in `restore.ts`.
*   A restore goes through `store.restore`, which keeps the present first and changes nothing when that fails. It counts `restored`, which makes the
    page of a novel anew: that page holds its own text and order.
*   In a test, the time of the recorder moves on when `Date.now` in the window is replaced (`later` in `scripts/e2e-history.mjs`).
*   **A save can come while a version is being written:** `Recorder.keep` must not put its older state over it. In a test, wait for the words to be in the file before
    deleting them, and for the version before opening the window: a fixed time is not enough. `docs/handover/2026-12-30-version-before-deletion.md`
*   **A date without the name of a calendar, and a place by hand, mean something only with a main calendar.** What `restoreSome` takes over from a version, or keeps under other settings, goes through `underMain`. `docs/handover/2026-12-30-restore-main-calendar.md`, also for the two repairs before this. **A restored date brings back the calendar that it is written in** (`withNeeded`, `withTheirMatches`): `docs/handover/2026-12-30-calendar-comes-back.md`. An old text of one entry is read by the main calendar of its time (`versionsOfEntry`, `asReadIn`): `docs/handover/2026-12-30-restore-one-entry.md`

### Exporting

*   `src/core/book.ts` decides what goes into the file (`bookOf`), `docx.ts` makes the Word file, `webPage.ts` the web page, and `book.ts` also
    Markdown and plain text. All of them read a text with `markdownToDoc`. **New formatting in the editor needs a line in each of the
    four;** `book.test.ts` fails until its text has it.
*   **Word refuses a whole file for one mistake:** the order of the elements in `w:pPr` and `w:rPr`, a sign that XML does not allow, an address
    above 2,000 signs. The zip is made by `electron/zip.ts`, without entries for folders.
*   In Markdown, a link leads to a title by the name that other programs give it (`headingAnchors` in `links.ts`). They number equal names over all
    headings of the file, so a heading that is added to the file by `toMarkdown` belongs in `anchorsOf` too.
*   No `entry:` address may come into a file. Which programs open what, with sources, and the small choices:
    `docs/handover/2026-12-26-export.md`

### Links, menus and details panel

*   The View menu of the toolbar is a `ContextMenu` (`ViewMenu.tsx`, its rows in `viewItems.ts`) with `focus`, `anchor` and rows that `stay`. A new choice of placement or scale goes there,
    not into the toolbar. The toolbar is often just one row, and a new sign can give it a second: `onResize` in `App.tsx` then keeps the cards where they are on the screen. The badge of the scale has a menu of its own with the jumps: both take them from `jumpItems` in `App.tsx`, and the three views from `scaleItems` in `viewItems.ts`. `docs/handover/2026-12-30-view-menu.md`
*   Do not cancel the right-click event in Electron, or spelling suggestions disappear. A waiting card must not open
    over the menu.
*   The editor reads Shift+arrow selections late, and takes Ctrl+click for "select this block". The code works around
    both: `view.domObserver.flush()` before the menu opens, and clicks on links are caught on the box around the editor,
    not in `handleClickOn`. Keep that. The style of a missing link needs `:has(.broken)`, because the editor puts the mark
    for it inside the link.
*   In a right-click menu only one row is lit, and Enter runs that one. The arrow keys can scroll the menu under a mouse
    that rests; the mouse chooses again when it moves or the wheel turns. The list for choosing a link works the same way
    (`byKeys` in both). Enter does nothing on a greyed-out row. `docs/handover/2026-12-26-menu-highlight.md`
*   When text from elsewhere replaces the text of an editor, set the text and the cursor in one `chain()`. Otherwise a redo
    loses the cursor. `docs/handover/2026-12-26-cursor-after-undo.md`
*   **A request for the cursor in the title is used once** (`focusTitle` in `App.tsx`, cleared by `onTitleFocused`). Left standing, a
    panel that is drawn anew takes the cursor: an entry chosen in the list got its title selected, so a shortcut key overwrote it, and Enter in the box of a dropped line
    went on into it and wiped the name. In that box, a click on a type leaves the cursor in the title. Type for real in a test:
    `fill` also writes into a field without the cursor. `e2e-interactions`, the last two parts
*   The panel shows the entry being written in, also after "Edit details". H "The details panel goes back to the entry
    being written in"
*   What is half typed in the panel belongs to the entry it was typed for. A new field there needs the same: cleared, or
    handed over, when the panel shows another entry. H "Changed after step 6"
*   **Clear such a field with `useWhenNew`, never in an effect.** An effect comes after the first drawing, and what is typed in
    between is saved in the wrong entry. `docs/handover/2026-12-26-missing-file.md`
*   **The point of a connection takes the pointer only when it moves** (`between` in `Timeline.tsx`): taken at once, a click on it no longer opens the
    note. What it does when dropped is `putBetween` in `core/ops.ts`. `docs/handover/2026-12-30-card-in-the-middle.md`

### How it looks

All of it: `docs/handover/2026-12-26-scrollbars-wrapping-logo.md`

*   Every scroll bar has one style, at the top of `styles.css`. **Never give an element its own `scrollbar-width` or
    `scrollbar-color`: it gets the light bar of the system back.**
*   **Never put `overflow-wrap: anywhere` on `body` or on a label of the app: short words then break in the middle.** `body` has
    `break-word`, so a new label needs nothing. A box in a row, menu or grid that holds words of the writer belongs in the one
    list right below it. `docs/handover/2026-12-26-menu-words.md`
*   In a row, give what can be long `min-width: 0`, and what is small `flex: none`. Tick boxes have that by one rule, right below
    the one for fields.
*   A field for a title is a `TitleField`: it shows several lines, and stays one line of text.
*   Windows can lie over each other: `useModal` keeps a list, and only the top one can be used. A window that can come up by itself
    gives no button the focus, so that a key meant for the text answers nothing. `docs/handover/2026-12-26-file-conflicts.md`
*   After a new window, view or menu, add a stop to the tour in `e2e-layout`. It goes through everything at 900 by 600 with
    very long names. A menu that gets more rows after it opened has to be placed again (`ContextMenu.tsx`).
*   A new button, menu item or window gets a `data-testid`, and a step in a suite. Names of keys go through `kbd()`, and checks
    for Ctrl or ⌘ through `src/ui/platform.ts`, so that both are right on a Mac.
*   The start screen shows `build/logo-with-name.svg`, a drawing that the author approved. The toolbar has the name as text, and gives it
    less room in a window under 930 pixels: with more, Write and Novel get a third row. `docs/handover/2026-12-26-rename.md`
*   The icons are made from the drawings in `build/` with `npm run icons`. The build copies `icon.ico` beside `main.cjs`.
    The same command makes the picture of the installer, `build/installerSidebar.bmp`.

### Timeline and calendars

*   **What is wrong in a project is decided in `core/mistakes.ts` only,** and is worked out anew each time. Only "This is meant" is saved (`meant` in `project.json`). A new check goes there. A date can be there and still have problems: what
    converts or copies it asks for both. A date for the writer to read comes from `shownDate`. `docs/handover/2026-12-30-show-mistakes.md`, also for the traps
*   **A circle in the connections stops the layout with an error.** `parseProject` keeps circles out (`inCircles` in `graph.ts`); the
    newest connections stay, and new ones are added at the end of the list. Two connections between the same entries, and one
    backwards in time, do no harm and are shown. `docs/handover/2026-12-26-missing-file.md`
*   **The row of a card** follows six rules, in `placeLanes` (`layout.ts`): connected cards that follow each other are a line with one row, and no other card stands on it. A card
    leaves the row only without room, and cards without connections come last. Cards with the same date go in the order in which they were made, which
    `timelineView` takes care of. Rules, reasons, and five choices not seen by the author yet: `docs/handover/2026-12-29-auto-arrange.md`
*   **The places of cards** come from `src/core/places.ts`: `keepPlaces` runs on every change through the `store` of `App.tsx`, and `layoutOf` is the one way to a layout. Never read `tDay` of a place alone: use `placeX` and
    `placeAt`. The place of a dated card counts only with `offDate`. Whether a card stands on the wrong side is told by `own`, never by `x`. `docs/handover/2026-12-30-free-placement.md`
*   **Cards without a date and without a connection stand in a row before the first date** (`looseRow` in `layout.ts`), the oldest at the left; without any date, from the start of the line. With auto-arrange off a
    new one takes the next free spot further left, as no card moves. Where the row does not fit, opening and "Fit" begin at the first date and leave the row out of the zoom through time (`looseBefore` in `App.tsx`). "Re-arrange" by hand leaves loose cards with a place. After "+ Entry" the view goes sideways to the new card, no further than it takes (`comeIntoSight`). A label of the axis can reach past the counted stretch, and the "undated" words make way for it. `docs/handover/2026-12-30-loose-cards.md`
*   **A connection moves no card that has a place,** but for the small step beside a card of the same date. A card that stands elsewhere gets no room made for it (`away` in `layout.ts`); one without a place gets the one where it showed. A small step that covers a card placed by hand changes no row, and lies under it (`stepped`). **Connections never move the years by hand:** `keepRoom` writes the room on the line into `timeline.json` (`room`); a restored version brings its own (`withItsLine`), and "Re-arrange" drops it. `docs/handover/2026-12-30-cards-stay.md`
*   **In free placement what is on the screen is `shownLayout`, not `layoutOf`:** cards stand at `project.free`, in pixels, and the line of years is moved from them by `view.lineAt`. So a place on the screen is no date there,
    and `scale` belongs to the line only. Every command that puts a card somewhere writes to the set that shows. The same file, "Free placement"
*   **How a line between two cards runs** is `lineBetween` (`src/core/lines.ts`): from side to side when the cards stand beside each other, from bottom to top when
    above each other, round a card that is in the way. `needsMoreBends` says when a line is not the normal S. The arrow head there is 12 long: a change of the marker in `Timeline.tsx`
    belongs there too. Choices not seen by the author yet: `docs/handover/2026-12-29-lines.md`
*   **A line that would run behind a card of its own row goes round it** (`aroundCards`, `lines.ts`), in all views: away from the line of years, on one of two tracks on each side of the row. It has `ends`, the bends, beside its `curve`: what draws or
    cuts a line takes both. `docs/handover/2026-12-31-line-round-a-card.md`, also for the choices not seen by the author yet
*   **The point of a connection lies on no card:** `freePoints` (`lines.ts`) moves it along its line after all lines are drawn; the route stays. The sign of a dashed line too.
    Choices not seen by the author yet: `docs/handover/2026-12-30-free-points.md`
*   The middle button moves sideways only; up and down only to reach cards that do not fit or are out of sight (`middlePanY` in
    `Timeline.tsx`). The left button drags freely. `docs/handover/2026-12-29-level-dragging.md`
*   The browser scrolls the timeline box when a card off screen gets the focus; the box sets that back.
*   Several wheel steps can arrive before the next drawing: work from the newest view and project, never from what was drawn. A date on
    screen is worked out with the scale of `layoutFor`: one made with `makeTimeScale` alone lacks the room for undated cards and counts hidden entries.
    `docs/handover/2026-12-29-quick-zoom.md`
*   **The drawing starts at the earliest date.** A layout effect in `App.tsx` moves the view along when dates change (`keepInPlace`), not on zoom or on switching the scale: those move it themselves.
    Which labels the axis writes is `labelsShown` (`cal/ticks.ts`). Open points for the author and faults left: `docs/handover/2026-12-29-compact-view.md`
*   **Jumping to a scale** is a list that the badge at the bottom left opens (`scalesOf`, `scaleAim` in `cal/ticks.ts`, `jumpToScale` in `App.tsx`). The three views follow the levels. The card nearest to the middle, selected or not, in view or not, comes to the middle (`nearestCard`,
    `zoomTo`; also "Compact" and "True scale"; decided on 30 December 2026, no shortcut keys). `docs/handover/2026-12-30-jump-to-scale.md`, also for the small choices, not seen by the author yet
*   **`.world` of the timeline begins near the view (`origin`), not at the first date,** because the browser can't draw millions of pixels away. What is new in it takes `origin`
    off its `x`, and a new line goes through `drawn` (`Timeline.tsx`); what is written to a file never does. `docs/handover/2026-12-31-far-drawing.md`, also for the
    measured limits and the choices not seen by the author yet
*   **Compact: the line of years makes no room; cards without room stand side by side,** with a faint line to their dates (`core/sideBySide.ts`). Decided on 31 December 2026. **What writes a place asks `layoutOf` (own places, `own`), what draws asks `shownLayout` (`x`):**
    a drawn place that is saved moves a card for good, without a word. A spot of a drop goes through `placesOfDrop` or `placeOfSpot`. Rows do not depend on the zoom (`rowsOf`); rows that don't fit in the window are drawn with the next one (`fits`, `ownLane`).
    `docs/handover/2026-12-31-compact-side-by-side.md`, also for the choices not seen by the author yet; the reasons are in `docs/designs/compact-side-by-side.md`
*   **The date of a card is at its left edge** on the line of years, not at its middle.
*   **The level** is the zoom through time (`view.pxPerDay`) with the zoom of the whole view (`view.zoom`), in all three views, for the whole line. Both are saved, and neither is a difference between two files. A project without `zoom` is fitted when it opens.
*   **Room for the lines** is a third scale mode (`scaleMode: 'room'`, `layout.ts`): true lengths, but two dates never closer than a card, and rooms for cards without a date. It is the only view that makes room (`wide`). The axis shows no finer marks than the
    level, and the badge names it. It has no limit for zooming out. `docs/handover/2026-12-31-room-view.md`
*   **The compact scale zooms out to the widest level, or further when its cards still come closer there** (`core/zoomLimit.ts`), by the wheel; "Fit" zooms out only as far as the cards need. A new way of zooming time out goes through `zoomStep`. The fit at opening never zooms there.
    `docs/handover/2026-12-30-zoom-limit.md` has the limit as it was before
*   **Never out at the top or bottom** (point 18): `core/onScreen.ts` tells where a jump lands, which cards are cut off, and when Compact stands in for the chosen view; `zoomTo` in `App.tsx` asks it.
    **`view.scaleMode` is what is shown; what the writer chose is `chosenView(view)`** (`model.ts`). The wheel and "Fit" never switch. `docs/handover/2026-12-31-stay-on-screen.md`, also for the choices not seen by the author yet
*   Style rules win over attributes in a drawing (SVG): set `text-anchor` with inline `style`.
*   Text in a drawing (SVG) does not wrap. The line "No dates yet" of a project without dates does, so it is a `foreignObject` with room for
    two lines between the axis and the edge: a longer text there needs more. The last step of `e2e-organise` checks it in an empty project,
    for each place of the axis, down to 900 by 600 with the entry list open.
*   Write calendars with `cleanCalendar`, which keeps the order of the fields. Otherwise every save changes the file.
*   **The project format is 3, once for all thirteen points after 1.0.1** (`FORMAT_VERSION` in `model.ts`). Do not raise it again before the next release. A point that
    needs a new field adds it, reads files without it as before, and writes it only when it differs from what a file without it means. Version 1.0.1 does not open a project of
    format 3; one from 1.0.1 gets the 3 with its first change (`savedByOlderVersion`). The number is no difference between two files (`contentOf` in `synced.ts`).
*   **The years of a calendar count on; an era is a name for a part of them.** Three numbers: the *own year* is in the code and the files, the *overall year* is what the writer sees
    and types (`overallOf`, `ownOf`, from `yearOne`), the *era year* stands beside it. **Never show an own year, and never read one from a field:** use `yearLabelOfYear`,
    `yearText` and `yearFromField`, and `YearInput` in the calendar window. `docs/handover/2026-12-29-years-and-eras.md`, also for the next three points
*   **Saved dates are read by the eras of before their first change** (`erasAtFirst`, `readerOf`), so that no change of eras moves a date. What replaces the calendars of a project
    goes through `keepErasAtFirst` and `entriesAfter` (`projectOps.ts`), or dates move. `src/core/cal/dates-1.0.1.json` holds 7,390 dates as 1.0.1 read them: never make it anew.
*   A date is written as one `year` tag, with the chosen era in its field `era`. The app still reads an `era` tag with a year inside it, and leaves it until the writer changes that date.
*   **Eras on the timeline:** `eraSpans.ts` works out the strip, its rows, the tint and the colors, and `EraStrip.tsx` draws them. The marks on the line stand at round overall years. **What is
    drawn beside the line of years needs room in `stripEnd` / `axisRoom`**, or cards cover it: the layout, "Fit" and the cover behind a line at the top or bottom all take it from there.
*   **A drag on the timeline captures the pointer on the timeline itself** (`host`), never on what is under the pointer: an era of the strip can leave the screen during the drag, and the drag then never ended.
*   **A drag remembers where the pointer is in the window, never a place on the timeline:** the wheel can change the view and the zoom during it. `docs/handover/2026-12-30-free-placement.md`
*   In the lists the chosen era comes before the one that runs then, and years between eras or after the last are under "Without an era" (`without` in `entryEras`).
*   **A field whose value changes the meaning of what is typed takes its new text in a layout effect** (`YearInput`). With a normal effect, leaving the field right after Enter applied it twice.
*   **A year that the calendar does not have (0, "0 BC") has `typed: true` in its tag, and its value is what the writer typed, not an own year.** `yearTag` always gives a tag; code that reads the
    value of a year asks for `typed` first. It becomes an ordinary year when the calendar gets it (`followNames`). A date that can't be converted goes to another calendar through `wordsFor`, or it shows an own year.
*   **Which date places a card** (`resolve`, `system.ts`): dates of calendars that are not matched come after all others, even after one that can be read only
    in part. Their days mean nothing on the shared count. `docs/handover/2026-12-30-placing-date.md`
*   **A date is read by the first tag of each type, and the others stay** (`splitDate`, `unreadWords`, `dates.ts`): a second year, and in a count of days a year,
    month or era. They show under the fields until the writer takes them away. Whatever writes a date anew adds them back (`withExtras`): the fields,
    `inNewForm`, and a conversion (`withUnread`, `system.ts`). A new way to write a date must too. `docs/handover/2026-12-30-unread-words.md`
*   **A date moved to another calendar is converted only when both are matched** (`switchedDate` and `convertedDate`, `system.ts`); else its words stay (`keptWords`), with `typed` where the calendar
    would write the year differently. `docs/handover/2026-12-30-unmatched-date.md`
*   **What is typed in the calendar editor and can't be used is in `useKept`** (`calendar/kept.tsx`), by the place of its field. A new field there needs an `id`, and a list of rows without an id calls `useRows` when
    a row moves or goes. An update of React that reads what is on the screen can run later than its effect: decide in the effect. `docs/handover/2026-12-30-mistakes-in-fields.md`
*   Cycles: year offset+1 is position 1. All options: `docs/CALENDARS.md`
*   The code of the calendars, `src/core/cal/`: `rules.ts` counts how often a rule applies, `structure.ts` builds years, months and
    leap days, and `engine.ts` (`compile`, with a cache) puts weeks, cycles, eras, moons, seasons, festivals and the time of day on
    top. In `system.ts` the first calendar is the main one, the others are placed from there by their matches, and extra
    matches are checks. `projectOps.ts` converts the dates when calendars change, `migrate.ts` reads format 1.

### Tests

*   **`mouse.wheel` goes further than asked on a screen with display scaling** (1.25 times at 125%), which shows over long ways. `slideTo` in `scripts/testFolder.mjs` moves the timeline until a card is where a check wants it; `toLevel` jumps to a level.
    In Compact a card can stand beside its date, so a check that needs it at its date goes to a level that is close enough
*   `e2e-far` is a suite of its own: cards, lines and written dates thousands of years after the first date, at a close zoom. `E2E_DISPLAY_SCALE=2` runs it as on a display at 200%.
*   `e2e-view-menu` is a suite of its own: the View menu of the toolbar, and how many rows the toolbar has. A test opens the menu (`view-menu`) before it uses a choice.
*   `e2e-stay` is a suite of its own: no level puts cards out of sight at the top or bottom, and Compact stands in. A test that wants the true scale at a wide level looks at the badge: Compact can be there.
*   Commands, the parts of `e2e-novel`, and times: H "Commands"
*   `e2e-mistakes` is a suite of its own: the signs, the list, "meant", and a calendar with a fault. `e2e-fields` tries every way out of a field in which something was typed, and `e2e-damaged` works in a project with damaged files. The sign on a card waits until the fields
    of its date are left: a test leaves them (or presses Enter) before it looks.
*   The parts of `e2e-novel` are in the script as `part('…')`. Newer than the list in H: `lists`, `place`, `missing`,
    `menus`, `versions`.
*   The variables are `POLYCHRONICON_TEST_DIR`, `_USER_DATA`, `_TEST_IMAGE` and `_TEST_SHOW`. The app stops at once when one is set under
    its old name only. **Always set `_USER_DATA`:** the app copies old settings from the folder `chronicle` beside it, and without
    the variable those are the real ones of whoever uses the computer. `docs/handover/2026-12-26-rename.md`
*   The window's size is kept in `window.json` in the app's data folder. Test windows neither read nor write it, so no suite
    tests opening at that size. `2026-12-26-sixteen-changes.md` in `docs/handover` says how it was checked.
*   Name all suites in one call of `run-suites.sh`. It runs three at once and `e2e-novel` by itself, and its last line
    names every suite that failed.
*   Test windows are out of sight because of `electron/outOfSight.ts`. **A branch or a build from before `b4f7496` still
    shows them:** merge first, then build again. `docs/handover/watch-windows.ps1` checks it from outside, and ends a
    test that is seen. H "Commands"
*   A test app that can't start says why in the console and ends with code 1. Without that, Electron shows an error box on the
    main screen. So `./outOfSight` stays the first import in `main.ts`. A script that starts the app takes `base` from
    `scripts/testFolder.mjs`: a folder without a drive letter, or a missing build, gives such a box too.
*   In a test window, Ctrl+V in an ordinary field takes the real clipboard. Use `keyboard.insertText`. The app's own copy and
    paste has a clipboard of its own there.
*   Random numbers: use `numbers` in `src/core/testTimeline.ts`. **`engine.test.ts` still has the old formula, which
    soon repeats itself. Do not copy it.**
*   Chats that run the same suite at the same time use the same folder, `polychronicon-e2e` in the temp folder of the system. Set `TEMP` and `TMP` to a folder of your
    own for `run-suites.sh`.
*   When the computer is busy with something else: run fewer suites at once, and wait for a result, not for a time.
*   Two clicks within half a second are a double click. Do not use Shift+Home to select a paragraph. Bring a card into
    view before dragging. After Ctrl+Shift+F, wait until the window fills the screen.
*   Run `e2e-novel` in one piece before the last commit. The parts can pass while the whole fails.
*   To kill the app in a test, use its own number: `process.kill(await app.evaluate(() => process.pid))`. `app.process()` is only the
    shell that started it, and the app then stays behind, out of sight. `docs/handover/2026-12-26-file-conflicts.md`
*   `e2e-sync` has parts too (`copies`, `novels`, `refused`, `oldname`, `second`, `waiting`, `editors`, `startscreen`, `reopened`, `dontsave`,
    `dontsavewindow`, `dontsavefails`, `normalclose`, `cancelled`, `newest`, `chosen`): `node scripts/e2e-sync.mjs waiting`.
    `waiting` takes 30 seconds, because it waits for the question. `gate` there holds each call to the main process until `pass`, so a test does not
    depend on how fast the computer is.
*   **"Saved" does not mean that no save is due:** a `quiet` change leaves one without touching the badge, and a save cancels the
    editor's 300 ms timer (`handOver`). A test that depends on that timer presses Ctrl+S first. `docs/handover/2026-12-30-writing-stall.md`
*   At its end a test stops only the apps that still run. Windows gives the number of an app that has ended to another program.
*   A run that passes may have tested nothing: check the number of steps.
*   After `mouse.move`, wait until the row under the mouse is lit before pressing a key: a mouse move noticed late takes
    the choice back from the keys. `docs/handover/2026-12-30-late-mouse.md`
*   The editor takes over a key or the focus some milliseconds later. A check that reads the cursor or types right after
    it can fail on a busy computer: use `cursorAfter`, which waits, and `editor.view.focus()` instead of `page.focus()`.
*   Trials of the checks so far, with the gaps that no test covers: H "Lessons so far"

### Releases and documentation

*   **The website is the folder `website/`:** the web page, and the user guide as pages. `.github/workflows/website.yml` puts it online. **A push to `main` that changes
    `website/` is a publication.** The app does not use the folder. In the settings on GitHub, Pages must have "GitHub Actions" as its source: with a branch as its source,
    GitHub would show the app's own `index.html`, which is an empty page there.
*   `website/guide/` is made from `docs/guide` with `node website/make-guide.mjs`: do not edit its pages by hand. The line at the top of the
    guide's first page is in the script (`status`).
*   `website/index.html` has the addresses of the two downloads, and their sizes. They hold the version and the names of the files, so a new release
    needs new ones there and in the README. A release has two files, the installer and the zip, and its tag is only the version, like `1.0.1`: a tag that begins with `v` starts `.github/workflows/build.yml`. The names of the
    files have no spaces, because GitHub changes them.
*   **The public version is 1.1.0.** 1.0.0 and 1.0.1 stay online as they are. The project format went up to 3 with it, so 1.0.1 can't open a project that 1.1.0 has changed: a release text says so.
    What to know for the next release (the version by hand, the pictures of the front page, trying the packed app): `docs/handover/2026-12-31-release-1-1-0.md`
*   A release goes in this order, so that no link ever leads to a file that is not there: a commit with the version; the tests;
    `npm run dist:win` from that commit; push it; a draft release on it with the two files; publish; download both and compare their SHA-256; and only then push a second commit, with
    the links and sizes in `website/index.html` and the README. A size there is the number of bytes divided by a million, rounded.
*   `README.md` is the first thing a visitor sees, so it begins with the logo, the notice that the project is developed entirely by AI, and links to the guide on the web
    (GitHub shows `docs/guide/index.html` as code). Its logo is `build/logo-on-dark.svg`: the name in `logo-with-name.svg` has light letters, which can't be
    read on a white page.
*   Commit after each version. A release has two files, named above; the names are changed by hand. There is no download for a Mac. After `npm run build`,
    `npx electron-builder --mac zip --x64 --arm64` makes two zips for it in `release/` (`…-arm64-mac.zip` is Apple Silicon, `…-mac.zip` Intel).
    GitHub adds the source to a release by itself; `git archive --format=zip -o <file> HEAD` makes such a zip here.
*   On Linux without a screen, a suite runs with `xvfb-run -a -s "-screen 0 1600x1000x24" node scripts/<suite>.mjs`.
*   The license is the Sustainable Use License, version 1.0 (`SUL-1.0`): nobody may sell the app, and writers may sell what they write in it. The license does not say the
    second by itself: the author states it in the README and on top of `LICENSE.txt` in the packed app (`STATEMENT` in `scripts/licenses.mjs`). **Say that the source is
    open to see and to change, and no more than that:** the usual names for licenses without such a limit do not fit. A new package must have a license that does not ask for
    the same license for the whole app. `docs/handover/2026-12-27-installer.md`, "The license of the app"
*   **The packed app has the license text of each package in it.** `scripts/licenses.mjs` makes the file before each packing, from a list that Vite makes,
    and stops when a text is missing. `docs/handover/2026-12-27-installer.md`, also for the next point
*   **The installer asks first, and shows the license.** It is electron-builder's installer with pages (`nsis` in `package.json`), with a box to tick and three macros of ours in
    `build/installer.nsh`. The picture on its pages must stay 164 × 314. Its license text is `dist/license-installer.txt`, made by `scripts/licenses.mjs`: without the mark at the start of that file, ’ and “ come out as other
    signs. Nothing may be written before the person agrees, also no empty folder. `src/core/installer.test.ts` fails when a new electron-builder drops a place that this
    needs. `docs/handover/2026-12-27-installer-consent.md`
*   The id of the program (`appId` in `package.json`) was changed to `app.polychronicon` after 0.9.0. **Never change it again:** an installer finds the
    version that is there by that id. No 0.9.0 is known to be installed; one that is has to be removed first, or removing it later removes the new one. The settings do not depend on it.
*   Never unpack `package.json` from `app.asar` into the project. It overwrote the real one once.
*   Signing a Mac build here was blocked. Do not try it, and look for no way around it.
*   The user guide is `docs/guide/index.html`: one page with its pictures, for version 1.1. `docs/guide/check-guide.mjs` goes
    through its steps in the real app, out of sight, and takes the pictures. Run `npm run build`, then
    `node docs/guide/check-guide.mjs` (90 seconds; add names of parts for less). After a change that the writer sees, the
    guide needs the same change, with a check there.
    "Fit" zooms the sample world out: a picture of it calls `zoomBack` first. `docs/handover/2026-12-30-guide-pictures.md`

## Signs

| What you see | What it can be |
|---|---|
| The badge stays on "Unsaved", or text is gone after a command | "Saving and commands" above |
| Files change although nobody edited them | `before` in `syncPage`, or a calendar without `cleanCalendar` |
| `watch-windows.ps1` counts a taskbar button, for a window without a name at 0,0 with size 0x0 | That window went away while the script looked at it |
| Far more unit tests than expected (700 since the jump to a scale) | `--dir src` is missing |
| `e2e-links` step 2 fails now and then | Cause not known. Look for a fault in the app: a selected whole text is dangerous. H "Not checked, and still open" |
| Now and then a field in the panel has something of another entry | It is cleared in an effect: "Links, menus and details panel" above. `e2e-links` failed on this in 1 of 9 runs until it was repaired |
| The dimming check in `e2e-writing` fails | Failed once, cause not proven. The same section |
| The app ends at once with "The app was not started" | A script sets the variables of before the rename: "Tests" above |
| Closing asks although nothing changed, in `e2e-closing` | Twice, before the windows were out of sight. Cause not proven. The suite shows what was changed. The same section |
| A suite fails only on a busy computer | Can still be a real fault. The same section, and H "Lessons so far" |
| The app crashes after an effect ran | `scrollIntoView` returns something here: put it in braces |
| "Cannot detect repository" at the end of packaging | Harmless, the files are there |

## Open points

*   Not tried: a Mac, a real input method, spelling on the novel page by itself, novels far above 150,000 words, a
    slower computer, and each calendar and tag command during a stall. H "Not checked, and still open", D "Not covered
    by these tests"
*   What else can go wrong with a late sync: the last parts of `docs/handover/2026-12-26-file-conflicts.md` (repaired since then, except for a
    second file of a novel, which gives two novels) and of `docs/handover/2026-12-26-missing-file.md`
*   Small faults around saving that were found and left, "Close project" that waits without a word among them:
    `docs/handover/2026-12-26-sync-closing-fixes.md`, "Found and left"
*   Two small faults that were found and left: Esc in a window that asks for a name after OK was refused, and the badge with
    the scale over the note of a connection. `docs/handover/2026-12-26-menu-words.md`, which also has six choices the author has not seen.
*   The installer with the question and the license was run on Windows: it replaced an installed 1.0.0, with one entry in the list of apps, and the
    settings stayed. That was a build from before 1.0.1, with the same pages; the installer of 1.0.1 itself was only read, not run. Not tried: removing the app. Not known: how its pages look at 125% or 150%. `docs/handover/2026-12-27-installer-consent.md`
*   Nothing is known yet about using the app, or its novel view, for real work.
*   Known limits: `docs/ROADMAP.md`. What could come next: H "What could come next"

## Finished: open only to look something up

*   H "Start here" (replaced by `CLAUDE.md`), "Starter message for a new chat", "Prototypes", "Repaired after step 6"
    (its parts are named above)
*   D "Novel view", "Overview", "Terms", "The Problem", "Open Questions", "Critical User Journeys (CUJs)" (all seven),
    "Technical Plan (Architecture)" (its parts are named above), "Detailed Implementation Plan" (all six steps,
    "Definition of done")
