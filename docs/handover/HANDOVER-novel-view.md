# Handover: novel view, all six steps done

State on 26 December 2026. All six steps are done. Step 1 is committed on the branch `feature/novel-view` as
`5b51e2c` and `7410a72`, step 2 as `87fbab7`, the handover and the review reports as `a0c8821`, step 3 as `231fa45`,
step 4 as `c10dd9e`, and step 5 as `d926025`. Four older faults in saving text are repaired in `3209ccc`, merged as
`da2620d`. Step 6, the README, the roadmap and version 0.8.0, is `fc33d70`. After that, four things were repaired: the
badge that stayed on "Unsaved" (`10c4449`), the word counts (`f3822da`), commands that put older text back (`04a42a6`),
and the details panel that stayed on another entry (`0a39f7a`). See "Repaired after step 6". On 26 December the test
windows went out of sight (`b4f7496`), and the author had five small things changed and Bible made part of Lore. See "Changed
after step 6".
**What is left is for the author:** to look at the view, at adding scenes, and at the decisions that are still
open. Nothing has been published, and no installer has been built.

## Start here

1.  Read this file.
2.  Read [the design](../designs/novel-view.md) in full. The author approved it on 25 December 2026. It holds every decision
    and the plan for each step, so this file does not repeat them.
3.  Read the rules for work in [CLAUDE.md](../../CLAUDE.md), and the code map in [README.md](../../README.md). (They took the
    place of an older handoff for v0.7.)
4.  Confirm the state with the commands under "Commands". Expect 242 unit tests and nine suites to pass.
5.  Look at the view once yourself: open a project with `npm run dev` or a built app, and press Ctrl+3. Then right-click
    a card on the timeline and choose "Add everything that follows…".

## What the author wants

A third view, next to the Timeline and Write, that shows chosen scenes as one continuous text. Each scene stays its own
entry and its own file. The parts that the author asked for or decided, which must not be made smaller:

*   Scenes can be added one at a time, several at once, or as everything that follows a scene.
*   Novel order and timeline order are separate. When scenes go in by timeline order, the writer puts the paths of each branch
    in order, until every branch is settled.
*   When a scene is split, the new one comes directly after it, with the same timeline details.
*   Scenes never merge.
*   The entry lists and the export use the new timeline order too.

If something forces a smaller version, show the author the limit and the options, and let the author choose.

## What step 1 changed

| Subject | Where | What later steps need to know |
|---|---|---|
| Handing over typed text | `useHandOver` in `src/ui/editor/links.tsx`, `handOver` in `src/ui/useProject.ts` | Runs before each save, before closing, and before the check for unsaved changes. The novel page must register with `useHandOver` too (step 4). |
| Rescue copies | `rescueFiles` in `src/core/format.ts` | A save that empties an entry first copies the old files of all entries it changes to `.trash`. |
| Order of writing | `diffFiles` in `src/core/format.ts` | New files are written before changed ones. A split relies on this. |
| Undo and redo in the Timeline | `travel` in `src/ui/useProject.ts` | They keep the open view. It copies the whole `view.workspace`, so the new fields `novel` and `novelScene` are covered. |
| Shared text tools | `src/ui/editor/useTextTools.tsx` | Right-click menu, spelling, links, cards and typewriter scrolling, for both views. |
| Spelling suggestions | the same file | They never appeared in v0.7. The app cancelled the right-click event, and Electron then does not report the word. Do not cancel that event in Electron. |
| Card over the menu | `src/ui/editor/useTextTools.tsx` | Right-clicking a linked phrase right after pointing at it opened its card over the menu, in v0.7 too. The right-click now stops the waiting card. |
| Autosave setting | `src/ui/useProject.ts` | Changing it saves at once what was still due. |

## What step 2 added

Novels in the project and on disk, and the timeline order. Nothing of it is visible in the app yet.

| Subject | Where | What later steps need to know |
|---|---|---|
| Second half of a split | `secondHalf` in `src/core/novel.ts` (not in the design's list of functions) | Makes the entry by the table in the design, with a fresh id. The page sets its own: `{ ...secondHalf(e, body), id }`. |
| Splitting | `splitEntry`, `undoSplit` in `src/core/novel.ts` | `splitEntry` leaves the first half's text to the caller. The connection between the halves has the id `l-<id of the second half>`, so a redo gives exactly the same project. |
| Missing scenes and a split | `splitEntry` | The second half goes directly after the first in every novel, also when a scene with a missing file stood there. The page has to give the same result: after a split, those missing scenes follow the second half. |
| Last novel and scene | `parseWorkspace` in `src/core/format.ts` | Deleting an entry leaves `novel` and `novelScene` as they are. They are checked when a project opens. |
| Timeline order | `timelineOrder`, `nextBranch`, `follow` in `src/core/order.ts` | Used from step 5 on. The order is complete and valid while branches are still open, so it can serve as a preview. |
| Leaving a path out | `nextBranch` | `settle` from step 5 does this now. Take the path's `scenes` out of the ids, then call it again before the next path is left out. When two of three paths meet and both are left out, the second call shows the scenes after the meeting point as part of the second path. |
| Lines that start separately (step 5) | `nextBranch` | The `key` of such a branch can change when a line is left out. The answer still counts. |
| Order of the novels (steps 4 and 5) | `Project.novels` | After opening, it follows the file names. Sort by name on screen. |
| Test helper | `src/core/testTimeline.ts` | Small written-out timelines, and random ones from a seed. Useful for the random tests of step 3. |

Three choices were made where the design was silent. The author was told about them before step 2 was committed, and
asked for no change:

*   A scene or chapter in a novel file with an extra field keeps the project closed, so that the field is not lost. An
    extra field at the top of the file is dropped at the next save, as in `project.json`.
*   When two lines start separately and the scene where they meet is left out, they are no longer connected, and dates
    place them.
*   The second half of a split goes directly after the first half, as in the table.

## What step 3 added

The rules of the page, without a window. Nothing of it is visible in the app yet.

| Subject | Where | What later steps need to know |
|---|---|---|
| Setting up the editor (step 4) | `pageExtensions`, `buildPage`, `pageRules` in `src/core/novelDoc.ts` | Use `pageExtensions()` in the place of `documentExtensions()`, load `buildPage(project, novelId).toJSON()`, and add the plugin `pageRules(onRefused)`. `onRefused` runs each time a change is refused; the design shows the message the first time. |
| Editing (step 4) | `replaceSelected`, `pressEnter`, `dropText`, `crossesBorder` in the same file | `replaceSelected` is for typing, deleting, cutting, pasting, corrected words and input methods. Null from it or from `dropText` means that the edit is not possible. Null from `pressEnter` means that the page has no rule of its own here. Inside one scene, leave the keys to the editor. |
| Pasting (step 4) | `unwrapScenes` | `replaceSelected` and `dropText` do it themselves. Use it in `transformPasted` if a paste inside one scene is left to the editor. |
| Commands (steps 4 and 5) | `newScene`, `splitScene`, `addScenes`, `takeOut`, `moveItem`, `newChapter`, `renameChapter` | Each returns a change to apply, or null. `takeOut` also removes a chapter's title. They set the cursor, and leave scrolling to the caller. |
| Passing the page to the project (step 4) | `syncPage` in `src/core/novelSync.ts` | Run it before every undo, redo and command, and wherever the Write editor hands over. `before` has to be the editor's own document from the last sync, first of all `editor.state.doc` right after loading. A page from `buildPage` belongs to another copy of the format, never counts as equal, and would rewrite files. |
| Dates after a redo (step 4) | `conflicts` in the result of `syncPage` | The second halves whose date no longer fits, each with its old date tags and the reason. They have the first half's date for now. Open the window for each, and set the date with `setTags` in `src/core/ops.ts`, which refuses one that does not fit. Run the page sync at once after every undo and redo. Before it, the project still holds the undone half, and refuses dates because of it. |
| Text written by hand | `syncPage` | Opening, adding or moving a scene rewrites no file. A scene that is edited, and then undone, is saved in Chronicle's own Markdown style, as in Write. |
| Tests | `src/core/novelDoc.test.ts` | `randomRun(seed)` compares up to 80 random steps with a simple model. For more seeds, raise the number in the loop. |

Where the design was silent, these choices were made. The author has them in the report on step 3:

*   A moved chapter goes to the end of the chapter that it lands in, so no other scene changes chapter. It can therefore
    not go before scenes that have no chapter.
*   A new chapter is called "New chapter", and its title is selected, so that typing replaces it.
*   A split leaves no empty line at the cursor behind. A numbered list starts at 1 again in the second half.
*   Lines, bullets and scene breaks that are selected to their end go as a whole. New text takes the format of the text
    it replaces. Enter across a border inside a bullet starts a new paragraph in that bullet, as in Write.
*   Text dropped between two items goes to the end of the scene above, or else to the start of the scene below. Between
    two chapter titles it is refused.
*   New, split and added scenes go directly after their item, before scenes there with a missing file. A moved scene
    takes the missing ones that follow it along.
*   The page refuses more than the design says. Deleting from a title into the scene below it, by a way that does not
    pass through `replaceSelected`, kept the list as it was and put the scene's first line in the title. Every change
    that reaches over a border is now refused, unless it is one of the page's own.
*   `Undone` has no `splitFrom`, because the page's own list of new scenes already holds it.

The author decided one more thing after that report: when a split is redone and the second half's date no longer fits, the
writer has to choose a date. The rule is in the design under "A date that no longer fits". Step 3 has the part without a
window. **Step 4 has to build the window**, and test it.

## What step 4 added

The view itself. Everything under "Step 4: The view" in the design works.

| Subject | Where | What later steps need to know |
|---|---|---|
| The page | `src/ui/editor/NovelEditor.tsx` | `NovelPage` is what the rest of the app can do with it: `run(command, show)` applies a command from `novelDoc.ts`, `goTo`, `undo`, `redo`, `focus`. **Everything that changes the list of an open novel has to go through `run`.** The page does not take over a change made to `project.novels` from outside. |
| Adding scenes from the novel view (step 5) | `addScenes` in `src/core/novelDoc.ts` | `page.current?.run((s) => addScenes(s, …), true)`. Add the scenes' ids there, not to the project, so that Ctrl+Z on the page works. The page locks the cards of the new scenes by itself. |
| Adding scenes from the Timeline or Write (step 5) | `src/ui/App.tsx` | The page is not open then, so changing the project with `store.update` is enough. The page is built from the project when the view opens. |
| Panel, footer, novel menu, date window | `src/ui/NovelView.tsx` | `shownNovel(project)` gives the novel that is shown, `novelsByName` the order for menus. Step 5 added the buttons "Add scenes". |
| Keys, paste, drop, borders | `src/ui/editor/novelPlugins.ts` | `pageBehaviour` joins the rules of step 3 with the keys. Bullets over several scenes are set scene by scene (`PageLists`). |
| Leaving a view | `store.handOver()` in `src/ui/App.tsx` | `openEntry`, `setMode` and `showOnTimeline` pass typed text on first. A new way to leave the view, or to change the project from outside the page, has to do the same. |
| Which view is open | `onTimeline`, `writing`, `inNovel` in `src/ui/App.tsx` | `!writing` no longer means the Timeline. |
| Cards | `textLocked` in `src/ui/editor/links.tsx` | A card's text can only be read when the page has had that scene since the novel was opened. |
| Setting | `sceneBorder` in `src/ui/settings.ts` | "Line" or "Title", in Settings under "Writing". |
| Tests | `scripts/e2e-novel.mjs` | Steps 1 to 5 are about the files, 6 to 22 about the view. The helpers (`fresh`, `lines`, `shows`, `saved`, `select`, `clip`, `drag`) are made for step 5 too. See "Commands" for running only a part. |

**Speed.** The goal is met inside the app, with 150,000 words in 150 scenes and 15 chapters, on the author's computer:

| | Goal | Measured |
|---|---|---|
| From Ctrl+3 until the novel can be typed in | 2,000 ms | 118 ms |
| Slowest of 200 key presses | 50 ms | 15 ms (usual: 7 to 8 ms) |
| Slowest of 40 key presses in focus mode | 50 ms | 10 ms |

These are the figures of the last full run. In three runs, opening never took longer than 122 ms and a key press
never longer than 28 ms. Passing the text on and saving never held up the page for 50 ms. So the remedy of not drawing off-screen scenes was not needed. The time to
open the project itself is not part of this figure. The suite fails when a goal is missed.

## What step 5 added

Adding scenes that already exist, and one timeline order. Everything under "Step 5" in the design works.

| Subject | Where | What later steps need to know |
|---|---|---|
| The window "Add scenes" | `src/ui/AddScenes.tsx` | It decides nothing by itself: it gives the novel, the place and the scenes in their order to `onAdd`. |
| Opening it, and adding | `openAddScenes`, `addToNovel` in `src/ui/App.tsx` | The novel on the page takes the scenes through `NovelPage.run`, so Ctrl+Z on the page undoes it. Any other novel is changed in the project, and the Timeline undoes it. |
| Questions about branches | `settle` in `src/core/order.ts` | Takes the ticked scenes and the writer's answers, and gives the questions, the scenes that are left, and the choices for `timelineOrder`. Each group of connected scenes is asked about on its own, so an open question never hides an answered one. |
| What belongs to a path | `onlyThrough` in the same file | Repairs a fault of step 2: leaving a path out also removed a scene that another ticked line leads to. |
| Order of the lists and the export | `useTimelineOrder` in `src/ui/App.tsx` | Both entry lists, the export and the window use this one order. It is sorted again only when a date, a connection, a calendar or the set of entries changes. |
| Selecting several entries in Write | `toggleSelected` in `src/ui/App.tsx`, `EntryList` in `src/ui/WritingView.tsx` | Ctrl or Shift+click. A right-click on a selected entry keeps the selection, except on a tab. |
| Windows that block the rest of the app | `src/ui/useModal.ts` | Taken out of the date window of step 4, which uses it too. |
| Right-click menus | `src/ui/ContextMenu.tsx` | A menu that is taller than the window scrolls, with the wheel and with the arrow keys. |
| Tests | `scripts/e2e-novel.mjs` | Steps 23 to 31, in the parts `adding`, `page` and `order`. `world(titles, links)` writes a small timeline, and `fresh(novels, world)` opens it. |

**Speed** with 600 entries, 599 of them ticked and with very many branches: the window opens in about 95 ms, and a click
on a path takes 15 ms, at most 38 ms.

## Repaired after step 3

Four faults in saving text as Markdown, in Write and in v0.7 too. The random tests of step 3 found them. The repair is in
`src/core/markdown.ts`:

*   Text in bullets nested 10 or more levels deep, or quotes nested 20 or more, was gone when the project was opened again.
*   A line with only a Shift+Enter in it came back as the letters `<br>`.
*   A heading that ends in a space and "#" lost the "#".
*   Line breaks that ended up outside a code block, after a paste, a drop or a deletion across its edge, became spaces.

The random test of the page no longer makes an exception for these faults. It passed with 4,000 seeds. Step 4
does not have to work around them.

## Repaired after step 6

### The details panel goes back to the entry being written in

After a click on a linked phrase or on a connection, the details panel shows that other entry. It stayed there while
the writer went on writing, so a tag or a date added then went to the wrong entry. The author decided on 25 December 2026 that
the panel has to switch back, in the novel view and in Write.

| What the writer does | What the panel shows |
|---|---|
| Clicks a linked phrase, or an entry in the panel's connections | that entry |
| Types in the panel's own fields, or uses its buttons | still that entry |
| Types, clicks, or moves the cursor in the text | the scene with the cursor; in Write, the entry of that text |
| Types or clicks in the title above the text (Write) | the entry of that title |
| Types, clicks, or moves the cursor in a chapter title (novel view) | the last scene, as before |

| Subject | Where | What later steps need to know |
|---|---|---|
| Showing the entry being written in | `showWritten` in `src/ui/App.tsx` | It does nothing when the panel shows that entry already, so typing stays fast. |
| When the writer is at work | `onWriting` in `src/ui/editor/RichEditor.tsx`, `follow` in `src/ui/editor/NovelEditor.tsx` | Only when the text has the focus. A change that comes from elsewhere, such as a new title typed in the panel, does not count. |
| Checks | steps 5b and 5c of `e2e-links`, step 19 of `e2e-novel` | They fail on the code before the repair. |

One older fault was repaired along with it, because it is in the same place. After "Edit details", a click on "+ note"
and a click back in the text, the panel's title took the cursor: what the writer typed became the title of the entry, and
was not in the text.

### Commands put older text back

**This was more serious than it was first called.** Text could be lost in ordinary use, without a computer that stalls. It was
tried with real keys and mouse on the code before the repair. All of it is in v0.7 too, by reading the code.

| What the writer does | Before | After |
|---|---|---|
| Pastes entries with pictures from another project in Write, and goes on writing while the pictures are copied | the new text is gone from the page and the file, the badge says "Saved" | text kept |
| Chooses a background image, and goes on writing while it is copied | the same | text kept |
| Pastes in the same way, closes the project before the pictures are there, and opens another project | **the project that is open now gets the name and the entries of the closed one; its own entries go to its `.trash` folder** | nothing changes there |
| Clicks a button in the details panel, or uses a menu or a question that was open, while the computer stalls (timing forced) | text gone from the file, in part also from the page | text kept |
| Gives two commands on the Timeline while the computer stalls (forced; ten commands tried) | the first one is dropped | both count |
| Changes something before the first frame after opening, with the "true" time scale (forced) | the change is dropped | it stays |

The first two need a copy that takes longer than writing a sentence: a slow or a network drive, or very large pictures.
With ordinary pictures on a fast disk, nothing was lost. After the paste, Ctrl+Z on the page brought the text back.
A right-click on another entry straight after typing, with pauses from 0 to 310 ms, lost nothing in ordinary use, because
the page passes its text on when it loses the focus.

The cause: commands changed the project as last drawn, or as it was when a menu, a question or a wait began, and handed the
whole of it back. Now a command says what to change, and the change is made to the latest project.

| Subject | Where | What later steps need to know |
|---|---|---|
| The latest project | `latest()` in `src/ui/useProject.ts` | Null when the project that the command began in is no longer open. Such a command changes nothing. |
| Changing the project | `store.update((p) => …)` in the same file | The only way. `commit`, which took a finished project, is no longer handed out, and `store` in `Workspace` has no `project`. The type checker therefore refuses the old way. Do not write `store.update(() => …)` with something made from `project`: the checker cannot see that. |
| Commands that can be refused | `change`, `refusal`, `apply` in `src/ui/App.tsx` | They take a function such as `(p) => ops.addNext(p, id)`. A refusal is judged on the latest project. |
| Whole projects from windows | `onUpdateProject` in `Inspector.tsx`, `onChange` in `TagTypes.tsx` | They take a function too. |
| Checks | steps 13d to 13f of `e2e-writing`, the last two steps of `e2e`, step 8 of `e2e-closing` | All fail on the code before the repair. |

### Word counts

An entry with a numbered list had more words in the lists than on the page. The lists stripped the Markdown signs with a few
patterns, which took "1." for a word. They also went wrong with `<br>`, bold inside a word, "<", `&amp;` and links with
brackets: 978 of 5,000 random texts had another number than the page. `wordsInMarkdown` in `src/core/markdown.ts` now reads
the text as the page does, so the lists, the details panel, the novel view and the page agree. The random tests compare
them. It takes 50 to 90 ms for 143,000 words, once, when a project opens. After that, only the entry that changes is counted
again.

### The badge that stayed on "Unsaved"

The badge could stay on "Unsaved" after a save, and typed text could be lost. `src/ui/useProject.ts` keeps the latest
project in `current`, ahead of the screen. One line set it again at every redraw, and a redraw can still show an older
version. The author asked for the repair, and the line is gone. Every place that changes the project sets `current` itself.

| Check | Before | After |
|---|---|---|
| Opening a project written by hand, then Ctrl+3 and Ctrl+S at once: badge stuck | 9 of 36 | 0 of 36 |
| Typed text passed on, then Ctrl+S and Ctrl+1 before the screen is redrawn (timing forced) | text gone from the page and the file | text kept |

The second check is step 13c of `e2e-writing`, and it fails on the old code. `e2e-novel` presses Ctrl+S right after opening
again, instead of waiting for the first save.

## Changed after step 6

The author decided all of this on 26 December 2026.

| What | Commit | Now |
|---|---|---|
| Scene breaks | `975cce7` | All three stars of the ⁂ show, in Write, on the novel page and on cards. |
| Adding scenes in the novel view | `8e066d5` | The cursor goes to the last scene that was added, and the page shows it. A second batch follows the first. An empty novel does the same. One Ctrl+Z brings the text and the cursor back. |
| Fields in the details panel that are half filled in | `589161b` | Half a tag, or the name of a new tag type, is cleared when the panel shows another entry. A date goes to its own entry. |
| Going to another scene | `f332eb9` | No longer an unsaved change. With autosave off, closing asks only when something was changed. The novel still opens at the last scene. |
| Dropping below the last row of the novel's list | `8ebdccb` | The scene or chapter goes last. |
| Bible | `0f98c64` | Part of Lore. Entry types are Scene, Lore and Map. |

### Bible is part of Lore

*   `readType` in `src/core/model.ts` reads the type from a file and from the clipboard. "bible" becomes `lore`. Everything
    else about such an entry stays, also whether it is hidden from the timeline.
*   The files get the new type with the first save. With autosave on every change, that is right after opening. With
    autosave off, an older project counts as changed when it is opened, so closing asks. That was so already for every
    project that the app writes in another way than it found it.
*   **A new Lore entry starts on the timeline. The author decided this**, although new Bible entries
    started off it. A project's own setting for Lore stays, and an old setting for Bible is dropped.
*   Counted in the real app, with a project written by hand: 48 entries before and after. 8 Lore and 16 Bible entries, 8 of
    them hidden, became 24 Lore entries. Every other byte of every entry, `timeline.json`, the novel and the picture
    stayed the same, and in `project.json` only the old setting and one closed list group for Bible went. This is step 8 of
    `e2e-visibility`.
*   Counted once more with the app as it was (`0a39f7a`) making the project: 10 entries before and after, 4 Lore and 5 Bible
    entries (3 hidden) became 9 Lore entries. Entries copied in the old app and pasted in the new one became Lore too.

## Decisions for the author to review

On 25 December 2026 the author asked for step 4 to go as far as possible without questions, with each decision logged for
review. So decide where the design is silent, commit without asking, and write each decision here: what was open, what was chosen, why, and what it would take to change it.

**From the six changes of 26 December.** Details that the changes left open:

1.  **A date that is typed when another card is clicked goes to its own entry.** Until now it was lost, and its text stood
    in the fields of the other entry. Clearing it, as with half a tag, would have lost it too. A date that does not fit is
    still dropped. *To change it*: remove `onPointerDownCapture` in `Timeline.tsx`.
2.  Which view and which novel are open do not count as unsaved either. Otherwise Ctrl+3 alone would make closing ask. They
    are written with the next save, or at closing. When the program is ended by force, the novel can open at an older
    place. With autosave on every change, everything is written at once, as before.
3.  The choice of a tag type in the panel stays when another entry is shown. It is a choice, and nothing is half typed.
4.  When a typed word fits several entries equally well, the suggestions show Lore first, then Map, then Scene. Within Lore
    they go by title. Bible came before Lore until now.
5.  The green of Bible is gone from cards and lists. A link in the text keeps its green line when the mouse points at it.

**From the repairs after step 6.** Number 1 is decided, and the others are details.

1.  **Decided and done.** A scene break showed one small star. The author wants all three (⁂). See "Changed after step 6".
2.  A paste that is still waiting when its project is closed is dropped without a message. When the same project is open
    again by then, the paste still goes in.
3.  Positions stay as they are on screen: a card that is moved, pinned or placed goes where the writer sees it.
4.  Which view, tabs and panels are open still builds on the screen in most places (`setWs({ ...ws, … })`). It goes through
    `store.update`, so no text can be lost. The worst case is a tab or a panel that has to be opened again.
5.  Copying, cutting, duplicating and exporting take the latest text too, not the text as last drawn.
6.  A paste that arrives while the writer types puts the pasted entry in the details panel, although the cursor stays in
    the text. With the next key or click in the text, the panel goes back to the entry being written in.

**From the details panel that switches back.** The author decided that it does. These are the details:

1.  Moving the cursor with the keys, or selecting text, brings the panel back too, also inside the same scene. That was the
    simplest: the panel shows the entry the writer is at work in, whatever the key. *To change it*: in `follow` in
    `NovelEditor.tsx` and `onSelectionUpdate` in `RichEditor.tsx`, leave out the change of the selection.
2.  In Write, typing in a pane also makes it the current pane. After Ctrl+click on a linked phrase, the pane that opened
    beside it was the current one, although the writer went on in the first.
3.  **Decided and done.** A tag that was half typed stayed in its field when the panel switched. The author wants it cleared. See
    "Changed after step 6".

**From step 6.** Small, and only about documentation:

1.  The README's status line still said v0.4. It now says v0.8 and names what the app can do.
2.  The roadmap said that Chronicle had never run on Windows. It now says that it is built and tested on Windows and
    Linux, and not yet on a real Mac. The line about spelling suggestions stays, because the test replaces the
    dictionary's answer.
3.  `package-lock.json` still said 0.2.0. It now says 0.8.0, like `package.json`.
4.  The older handoff still described v0.7, because the design does not name it for this step. It is gone now.

**From step 5. Please look at numbers 1, 3 and 4. Number 2 is decided, and the others are details.**

1.  **You put paths in order by clicking them.** The design says that the writer puts them in order, but not how. The
    first click gives a path number 1, the next one number 2, and another click takes the number away. Nothing is
    filled in beforehand, because a suggestion is easily accepted without reading. When every branch is settled, the
    window lists the scenes as they will go in. That list is an addition to the design. *To change it*: arrows, dragging,
    or numbers filled in by date, in `PathQuestion` in `AddScenes.tsx`.
2.  **Decided and done.** The cursor stayed where it was after adding, so a second batch went above the first. The author wants it
    in the last scene that was added. See "Changed after step 6".
3.  **What goes when a path is left out.** Everything goes that only this path leads to. When two paths meet and both are
    left out, the scenes after the meeting point go as well. The number of scenes next to each path shows it. A scene
    that another ticked line leads to stays, and the window may ask where it goes. *To change it*: `onlyThrough` in
    `order.ts`.
4.  **In the novel view, another novel or a new one can be chosen too.** That is a change to the project, so the Timeline
    undoes it and not the page, and the message says so. A new novel is shown at once. *To change it*: show only the
    open novel there.
5.  Scenes that are in the novel already are ticked, grey, and marked "in this novel already". They are not part of the
    questions about branches, because they stay where they are.
6.  Shift+click selects one more entry, as on the timeline, and not everything in between.
7.  A selected entry in the Write list has an outline, as in the list beside the timeline. That is new for a single
    entry too. Without it, the selection could hardly be seen.
8.  "Add scenes here" is only in the panel's menu of a chapter, as in the design's table, and not on the page.
9.  "Add everything that follows…" is grey when no scene follows. The menu of a tab has both new items, for that entry
    alone.
10. A click beside the window does not close it, so that a slip does not lose the answers. Escape and Cancel close it
    without asking.
11. Scenes without any date or connection come last, as designed. Among themselves they keep the order of their file
    names, in the lists and in the novel.
12. In Write, the menu for several entries shows no keys, because those keys do nothing there. Dragging a selected entry
    onto a category still moves only that one.
13. Not built, because the design does not ask for it: ticking a whole group in the window at once. Several entries can be
    selected in a list first.

**From step 4. Please look at numbers 2 and 3. Numbers 1 and 4 are decided, and the others are details.**

1.  **Decided and done.** A connected entry stayed in the details panel until the cursor moved to another scene, so a tag
    or a date could go to the wrong entry. The author chose on 25 December 2026 that the panel switches back. See "The details
    panel goes back to the entry being written in" above.
2.  **The toolbar takes two rows at the normal window size, in all three views.** The design says that it wraps when it
    has to, and with a third button it has to, at 1440 pixels. Calendar, Settings, Project and the save state move
    together, at the right of the second row. The Timeline therefore loses about 50 pixels of height. *To change it*:
    make something shorter or move it into a menu. In a window of roughly 1,700 pixels or more
    it should be one row (worked out from the pictures, not tried).
3.  **Coming back after following a link opens the scene with the link**, not the scene in which the cursor was last. The
    cursor moves to the link when it is followed. The design says "the scene the writer was in", which could mean
    either. *To change it*: remove `leaveFrom` in `NovelEditor.tsx`.
4.  **Decided and done.** Moving the cursor to another scene marked the project as changed. The author does not want closing to
    ask for that. See "Changed after step 6". Changing tabs in Write still counts as a change.
5.  "Add scenes" was not shown yet. Step 5 added it.
6.  A click on a scene in the panel goes to it, and the focus stays in the panel. That is why Delete and Ctrl+X then do
    nothing. To write, click on the page.
7.  With the cursor in a chapter title, the details panel keeps showing the last scene.
8.  Undoing a split puts the cursor where the split was, also after a redo. The editor by itself then put it in the scene
    below, and typing went into the wrong scene.
9.  "Remove chapter" is only in the panel's right-click menu, as the design's table says, and not on the page.
10. Ctrl+Shift+Enter starts a new scene also when the focus is in the panel.
11. Names and texts: a new novel is offered the name "New novel". An empty name is refused: "A novel needs a name." An
    impossible edit says: "That isn’t possible here. Text goes into a scene, and scenes stay apart. “+ Scene” starts a new
    one."
12. The window for a date has the buttons "No date" and "Use this date". Tab, Ctrl+S and Alt still work while it is open.
    A date is only taken over when it fits.
13. Focus mode is switched off in a project without a novel.
14. After a novel is deleted, the first one by name is shown. When another novel is chosen, it opens at the remembered
    scene if that scene is in it too, and else at its start.
15. A scene whose file is missing is not listed in the panel. It stays in the novel's file, as decided in step 2.
16. The footer says "1 min read" for an empty novel too, as in Write.

## Prototypes

These were trials, not app code. They showed that the rules work. They are not in this repository, because the app and its tests
have taken their place. What each one showed:

| Trial | For step | Showed |
|---|---|---|
| `order.ts` with `order.proto.ts` and `order2.proto.ts` | 2 | Timeline order and questions about branches. 3,000 random timelines without a fault. In 3,000 others the chosen order was kept, except in 608 of 7,136 pairs where a connection forbids it. |
| `splitundo.proto.ts` | 2 | Splitting and undoing it, 3,000 times, gives back the same project. Using today's `deleteEntry` for the undo would lose connection notes in 946 of them, which is why `undoSplit` exists. |
| `page.proto.ts` | 3 | A scene has to become a single entry before `docToMarkdown` accepts it. |
| `sync.proto.ts` | 3 | Without the hand-over rule, 715 of 4,000 random runs end with a wrong file. With it, none do. |
| `undo.proto.ts` | 3 | Undo and redo of new scenes, and changes from outside. |
| `page-rules/` | 3 and 4 | Editing across borders in a real window: delete, cut, paste, input methods. |
| `speed/` | 4 | Opening and typing in a page of 156,750 words. |

## Commands

Run them in Git Bash from the project folder. If `node` is not found, run this first:
`export PATH="/c/Program Files/nodejs:$PATH"`

```bash
npx vitest run --dir src                                             # 242 unit tests
npm run build                                                        # needed before the suites; also checks types
bash docs/handover/run-suites.sh e2e e2e-writing e2e-links           # 40 seconds; the next two lines about 15 each
bash docs/handover/run-suites.sh e2e-closing e2e-organise e2e-visibility
bash docs/handover/run-suites.sh e2e-calendars e2e-interactions
bash docs/handover/run-suites.sh e2e-novel                           # 85 seconds; alone, because it measures speed
E2E_PART=text E2E_BASE=/tmp/novel-text node scripts/e2e-novel.mjs    # one part: 6 to 15 seconds, speed 40
```

*   The parts of `e2e-novel` are `commands`, `borders`, `text`, `screen`, `random`, `speed`, `adding`, `page` and
    `order`. An unknown name fails. Up to three can run at the same time, each with its own `E2E_BASE` folder.
    `E2E_SEED=12` gives the random part other actions, `E2E_SHOTS=<folder>` keeps pictures of the windows, a read-only
    card and a failed check, and `E2E_MEASURE=1` shows the speed without failing on it.
*   **Test windows never take the focus and never appear on the main (largest) screen.** That is a rule of 26 December
    2026, because the windows interrupted other work on the computer. A second screen would be fine. The tests use no
    screen at all, which also works on a computer with one screen. Every start with `CHRONICLE_TEST_DIR` set, so every
    suite, creates its window hidden and shows it to the right of all screens, without the focus and without a button in
    the taskbar. The code is in [`electron/outOfSight.ts`](../../electron/outOfSight.ts).
    An app that is started by hand does not use it. `CHRONICLE_TEST_SHOW=1` shows the windows after all. Use it only when
    the author says so, and never run a build from before this change without giving it the new `dist-electron` folder.
*   To check that nothing is seen, start the watcher first and the suites after it. It ends a test whose window comes on
    a screen or to the front, and says at the end what it saw:
    `powershell -ExecutionPolicy Bypass -File docs/handover/watch-windows.ps1 -Seconds 90`
*   In a test, the app's own copy and paste, Windows' dialogs, Explorer and the browser have stand-ins. The clipboard of
    the computer is not touched any more, so `e2e-interactions` can run next to other suites. A dialog that no test
    answers counts as cancelled, and its text goes to the test's output.
*   The project uses npm and has a `package-lock.json`. It stays that way.
*   Git has no name or e-mail set. Earlier commits are by `Claude <noreply@anthropic.com>`. Pass that per commit with
    `git -c user.name=Claude -c user.email=noreply@anthropic.com commit`, and leave the settings alone.
*   Do not push or publish without a word from the author.
*   `--dir src` keeps the test run to this folder. Without it, the tests of other chats' work folders under
    `.claude/worktrees` run too, and the count is wrong.

## Lessons so far

*   Run all nine suites after a change to saving. `e2e-organise` caught a save that was still due under the old
    autosave setting. The unit tests did not.
*   The computer may be busy with something heavy. Suites then run slower, and checks that wait a
    fixed time can fail. Run fewer at once, and let a check wait for a result instead of a number of milliseconds. A
    failure on a busy computer can still be a real fault: that is how the card over the menu was found.
*   Run a new check once against the code without the change. It must fail there.
*   A random test that passes can still miss a fault. The gap with the chapter title (above) turned up only in 59 of
    7,700 further runs. After a change to the rules of the page, run several thousand seeds once, and count the faults
    in the output instead of trusting the exit code. The last such run, 9,600 seeds with 226,323 edits and 758 redone
    splits that needed another date, had no fault.
*   Check that random numbers are random. The generator in `testTimeline.ts` multiplied past what JavaScript counts
    exactly, and nearly every seed ended in the same loop of 10,466 numbers. It was replaced in step 3. The tests of
    step 2 pass with the new one too. The trials named under "Prototypes" had the old one, so their counts say less than they seem to.
*   To prove a check, break one protection in the code at a time and run the part that should notice. Of nine such trials
    in step 4, two were not noticed at first: passing typed text on when the view changes, and passing it on before a
    command. The checks were then made stricter, and now all nine are noticed.
*   In step 5, twelve such trials. All but one are noticed now, two of them only after stricter checks. The one that
    is left: without `store.handOver()` in `openAddScenes`, nothing goes wrong that a test could show, because the
    window takes the focus and the editors then pass their text on by themselves. The call stays as a safeguard. A
    thirteenth trial showed that a line in `settle` did nothing, and it was removed.
*   In the repair of the commands, eleven such trials. Ten are noticed. The one that is left: `addToNovel` with the project as
    last drawn. The window "Add scenes" blocks everything else, so no test was found that gets in between. The code
    before the repair was safe there too.
*   In the repair of the details panel, eight such trials. Three were not noticed at first, all of them about a click
    where the cursor already is. Two clicks within half a second count as a double click, which selects a word, so the
    check never tried that. All eight are noticed now.
*   Look for the gap in time, and not only for the fault. This one was first called rare, because it was seen between two
    redraws. A command that waits for a file has the same gap, and it is seconds long.
*   Run the whole of `e2e-novel` in one piece too, before the last commit. In step 5 all parts passed one by one, and the
    whole run failed. That led to the cause of the wrong badge, above.
*   A run that passes may have tested nothing. A name in `E2E_PART` with an invisible character at its end matched no
    part, and everything "passed". An unknown name now fails.
*   A window outside the screens behaves almost as one on a screen, but not by itself. Windows stops drawing it unless the
    feature `CalculateNativeWinOcclusion` is off, and it gets no frame, which made the page 14 by 39 pixels larger than
    the writer sees it. Its size now leaves room for the frame. Full screen would bring it onto a screen, so in a test it only
    becomes as large as one: **that Windows really fills the screen in focus mode is not checked by any suite.**
*   "Fast" can also mean "not drawn". So the page painted the number of each picture as a colour, and another program
    read that colour from the window: 165 new pictures a second. A window that is never shown gave the same time per
    picture inside the page, and nothing at all from outside. The speed check is therefore still worth something.
*   Eight mistakes were put in on purpose while the windows were out of sight (focus, dragging, scrolling, waiting for a
    picture, saving at closing). Seven are noticed. The one that is left has nothing to do with hiding: no suite checks
    that a click on a scene in the novel's list scrolls the page to it.
*   In the six changes of 26 December, sixteen mistakes on purpose, in the unit tests or in the app. Fifteen are
    noticed. The sixteenth showed that a line for the date fields did nothing, and it was removed.
*   In a React effect, put `scrollIntoView` in braces. In this version of Electron it returns something, and React takes
    that for a clean-up function and crashes.
*   Do not work around a surprise in a test. A check in step 4 failed because the cursor was in another scene than expected
    after undo, redo and undo. A click in the test hid that for a while. It was a fault in the app.
*   After Ctrl+Shift+F, wait until the window fills the screen before the next key. A key pressed during the change got
    lost once.
*   Do not chain the suite lines with `;`. The last one then hides a failure of an earlier one.
*   In test scripts, do not use Shift+Home to select a paragraph, because lines wrap differently on Windows. Bring a
    card into view before dragging from it.
*   Do not run prettier. `links.tsx` uses double quotes and the other files single quotes. Keep each file's own style.

## Not checked, and still open

*   Nothing from steps 1 to 5 has been run on a Mac.
*   A real input method (for accents or Chinese) was not tried. The suite imitates one. Dragging text with the mouse is
    imitated too; dragging scenes and chapters in the panel uses the real mouse.
*   The spelling suggestions are the shared ones from Write. They were not checked by themselves on the novel page.
*   Not measured: novels far above 150,000 words, and a slower computer.
*   Seen in step 4, older than the novel view, and left alone: scrollbars are light in the dark app.
*   **Repaired:** the cursor after undo, redo and undo again, on the novel page. It stood in the next scene or in the next
    chapter title. See [`2026-12-26-cursor-after-undo.md`](2026-12-26-cursor-after-undo.md), also for Write and the cards.
*   Closing asked twice in about 25 runs of `e2e-closing` although nothing had been changed, while the test windows could
    still take the focus. With the windows out of sight, 24 of 24 runs passed. Before that, 228 openings by a script
    changed nothing either. A key pressed by someone at the computer would explain it, but that is not proven. If it
    fails again, the suite now shows what was changed.
*   **The user guide** is on a branch of its own, in `docs/guide`, and is not merged. It fits the app at
    `0a39f7a`. Its own chat brings it up to date. What the changes of 26 December ask of it:
    *   **Scene break** ("Formatting and spelling"): the button puts three small stars (⁂) between two parts, not one.
    *   **Adding scenes to a novel**, last paragraph: the cursor is now in the last scene that was added, so scenes that are
        added next follow it.
    *   **The details panel**: nothing in it is wrong. It could say that a date goes to its own entry when another card is
        clicked, and that half a tag is not kept.
    *   **Saving and undo**: with autosave off, Chronicle asks before it closes only when something was changed. Going to
        another scene, view or novel is not a change. Opening another tab in Write is.
    *   **Order of scenes**: to put a scene or a chapter last, it can also be dropped in the empty space below the last row.
    *   **Bible is gone.** In `index.html`: the list of types in "Your first half hour", the paragraph "New entries of type
        Bible start without a card" (every type starts with one now, until its box is unticked), the types in the details
        panel, the row in the table of types (its description fits Lore), "also hidden ones and Bible entries" under
        exporting, and "as Bible does" under "When something seems wrong". For owners of older projects: their Bible
        entries are Lore now, and nothing else about them changed.
    *   The pictures that show the buttons for the type, or the colour of a Bible card.
    *   `check-guide.mjs` clicks on "Bible" in three places, and looks for the box of its setting. It also opens windows on
        the screen until its branch has taken in `b4f7496`. Do not run it before that.
*   The checks for rescue copies and for undo in the Timeline pass, but were not run against code without those
    changes. Both faults were seen in v0.7 in separate trials.
*   The dimming check in `e2e-writing` failed once while the computer was busy. It could not be made to fail again, so
    the cause is not proven. It now waits up to 5 seconds for the fade to finish. If it fails again, look for a fault in
    the app.
*   The second step of `e2e-links`, a right-click after selecting a phrase, failed three times on 25 December, each time
    with three or four windows opening at once. Once the whole text was selected instead of the phrase, once the menu
    was gone again, and once it is only known that the suggestion was missing. One of the three was on `10c4449`, so it
    is older than the repairs after that. 74 other runs of that step in new windows passed. The same actions passed 732
    times in windows that were open already, and 84 times with the focus taken away on purpose. The cause is not known;
    a key or a click by someone at the computer could do the same. If it fails again, look for a fault in the app,
    because a selection of the whole text is dangerous: the next key replaces it.
*   Commands on the latest project: the repair was tried in the views with the commands named under "Repaired after step 6".
    The calendar editor, the tag types and the menu of a category were changed in the same way, but their new behaviour in a
    stall was not tried one by one. Their usual checks pass.
*   A slow drive was imitated by a pause of 3 seconds. The large pictures (6 of 2,000 MB) were real copies on a real disk.
*   The random tests of the calendars, in `src/core/cal/engine.test.ts`, still have the old generator. They passed in a
    trial with the new one.
*   The design was reviewed before it was built, and has taken in every finding.

## What could come next

Nothing here has been started. The author decides.

1.  The two decisions from step 4 and the three from step 5 that ask for a look.
2.  The user guide: bring it up to date with the list above, then merge its branch.
3.  An installer for version 0.8.0, once the author has tried the view.

## Starter message for a new chat

> Continue with Chronicle (`<project folder>`, branch `feature/novel-view`). Read
> `docs/handover/HANDOVER-novel-view.md` first and confirm the state with the commands in it. The novel view is built.
> I want you to do this next: …
