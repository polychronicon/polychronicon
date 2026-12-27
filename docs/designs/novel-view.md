# Novel view

*   **Author:** The author of Chronicle
*   **Status:** Proposed, revised after review
*   **Date:** 2026-12-25

--------------------------------------------------------------------------------

## Overview

Chronicle stores a story as separate scenes. Each scene is one entry on the timeline and one Markdown file on disk.
The novel view shows chosen scenes, in an order the writer sets, as one continuous text that can be read and edited
from top to bottom. The scenes stay separate entries and separate files underneath.

Chronicle's current version is v0.7. This design is for version 0.8.0.

## Terms

| Term | Meaning |
|---|---|
| Entry | One item in a project, stored as one Markdown file. Its type is Scene, Lore or Map. |
| Scene | In this document: any entry that is in a novel, whatever its type. "Of type Scene" is written out where the type matters. |
| Card | An entry as it is drawn on the timeline. A hidden entry has no card but is still in the project. |
| Date tag | A tag that gives an entry its date. An entry without one is undated. |
| Connection | A line from one entry to a later one. It can carry a note. An entry without connections is loose. |
| Branch, path | A branch is a place where more than one connection leads on. Each way on is a path. Paths can meet again. |
| Hover card | The small window that shows a linked entry when the mouse is on its link. A click pins it open. |
| Current scene | The scene that holds the cursor on the novel page. |
| Project in memory | What the app works with. Changes go there first, and are saved to the files shortly after, or when the writer saves if autosave is off. |
| Editor library | TipTap, built on ProseMirror. It provides the text page, an undo history, and a way to check a change before it is applied. |

"The author" is the author of Chronicle, who decides what is built. "The writer" is anyone who uses Chronicle.

## The Problem

Chronicle's Write view opens one entry per tab. Up to four entries can be shown side by side or stacked, each in its
own pane with its own scroll bar. That suits working on a scene. It does not suit working on a book:

*   The writer cannot read from the end of one scene into the start of the next without switching tabs or panes.
    Repeated words, uneven pacing and abrupt openings between scenes are easy to miss.
*   Text cannot be selected or copied across scenes. A passage that runs over the end of a scene cannot be rewritten in
    one go.
*   Nothing in a project says which scenes make up the book, or in what order they are told. The timeline records the
    order in which events happen. A story with flashbacks is told in a different order, and a story with branches has
    more than one possible order.
*   A project mixes scenes with lore and reference entries, so there is no word count for the book by itself.

The novel view adds the missing piece: a named, ordered list of scenes, and a page that shows them as one text.

## Goals

*   **One text.** Scenes in a novel appear on one page with one scroll bar. Typing, selecting, copying and moving the
    cursor work across the border between two scenes.
*   **Scenes stay separate.** Every edit is saved to the file of the scene it was made in. Backspace or Delete at a
    border never joins two scenes.
*   **No lost text.** An edit that touches several scenes is saved to all of them and undone in all of them in one
    step. Saving and reopening a project gives back the same text in the same scenes.
*   **Telling order.** The order of a novel is separate from the timeline. Scenes start in timeline order and can be
    dragged into another order. Reordering a novel does not change the timeline.
*   **Adding scenes in three sizes.** The writer can add one scene, several selected scenes, or everything that follows
    a scene. Each of the three can add to a chapter as well as to the novel.
*   **Branches are the writer's choice.** Where the timeline branches, the writer decides which paths go in and which
    comes first. Chronicle does not guess.
*   **Chapters.** A novel can be divided into chapters. A novel without chapters works too.
*   **Several novels.** A project can hold more than one novel, and a scene can be in more than one of them.
*   **New scenes while writing.** A new scene can be started anywhere in a novel, also in an empty one. A scene can be
    split in two at the cursor.
*   **Quiet borders.** A faint line marks where one scene ends and the next begins, with the scene title on hover. A
    setting shows the full title instead.
*   **Same tools as Write.** Formatting, the six highlight colours, entry links with their cards, spelling
    suggestions, focus mode and word counts work in the novel view.
*   **Book word count.** The view shows the word count of the novel and of each chapter.
*   **One timeline order.** The entry lists and the Markdown export sort by the same rule that novels use.
*   **Speed at book length.** In a novel of 150,000 words split over 150 scenes, a typed character appears within 50
    ms, and the novel opens within 2 seconds, on the author's Windows PC.

Some of this changes the app outside the novel view: safer saving, several entries selectable in the Write list, a
toolbar that wraps, and the order of the lists and the export.

## Non-Goals

*   **Exporting a novel as one file.** The Markdown export still holds all entries. Only their order changes.
*   **Novels that fill or sort themselves.** Changing connections, dates or positions on the timeline does not change a
    novel. Deleting or cutting an entry does take it out. Timeline order is used at the moment scenes are added. No
    command sorts an existing novel again.
*   **Version history.** Snapshots, saved earlier versions that can be restored, stay a separate milestone. The author
    chose to build the novel view first.
*   **Changing the timeline from the novel view.** Reordering scenes, adding them to a novel or taking them out does not
    touch connections or dates. There are two exceptions. A new scene gets a loose, undated card. The second half of a
    split takes its place on the timeline directly after the first half.
*   **Deleting entries from the novel view.** Scenes can be taken out of a novel there. Deleting the entry itself is
    done in the Timeline or Write view.

## Open Questions

None.

## Critical User Journeys (CUJs)

### CUJ 1: Build a novel from scenes that already exist

*   **Given**: A project with ten scenes on the timeline and no novels.
*   **When**: The writer creates a novel, selects six scenes that follow each other in the entry list or on the
    timeline, and adds them together.
*   **Then**: The novel holds those six scenes in timeline order and shows them as one page. The timeline and the
    scene files are unchanged.

### CUJ 2: Edit across a border

*   **Given**: A novel in which "The letter" is followed by "The flight".
*   **When**: The writer selects from the last paragraph of "The letter" into the first paragraph of "The flight" and
    types a replacement sentence.
*   **Then**: The new sentence goes where the selection began, in "The letter". The selected text is gone from both
    scenes, the border is still there, and both scenes are updated. One undo restores both.

### CUJ 3: Tell a flashback

*   **Given**: A novel in timeline order whose first scene happens years before the rest.
*   **When**: The writer drags that scene to fourth place.
*   **Then**: The page shows it fourth. Its date, its place on the timeline and its connections do not change.

### CUJ 4: Follow the timeline through a branch

*   **Given**: A scene followed by two more, after which the timeline branches into three paths. The first two meet
    again.
*   **When**: The writer chooses "Add everything that follows" on the first scene, puts the second path first and the
    first path after it, and leaves the third path out.
*   **Then**: The novel holds the starting scene, the two scenes after it, the second path, the first path, and then the
    scenes from where they meet. The button that adds them works only once the branch has an answer. Cancelling adds
    nothing.

### CUJ 5: Take a scene out

*   **Given**: A scene that is in two novels.
*   **When**: The writer takes it out of one of them.
*   **Then**: It is gone from that novel only. The entry, its file, its timeline card and the other novel are
    unchanged.

### CUJ 6: Split a scene that is in two novels

*   **Given**: "The market" is dated, leads to "The flight", and is in the novels "Book one" and "Short version".
*   **When**: The writer places the cursor in the middle of "The market" in "Book one" and splits it.
*   **Then**: The text after the cursor moves to a new scene, "The market (2)", directly below. "Short version" also
    shows it directly after "The market", so its text reads the same as before. On the timeline it has the same date,
    comes after "The market", and leads to "The flight". One undo rejoins the text, removes the new entry, and restores
    the connections with their notes and both novels.

### CUJ 7: Start from nothing

*   **Given**: A project without novels.
*   **When**: The writer creates a novel, adds a chapter, starts a scene in it, writes a paragraph, and then removes the
    chapter.
*   **Then**: The scene stays in the novel with its text and belongs to no chapter. It also exists as an entry with a
    loose card.

## Technical Plan (Architecture)

### How the parts fit together

```text
 entries/*.md and novels/*.json
        ▲ │
   save │ │ open project
        │ ▼
 Project in memory ───── list, word counts ─────► Novel panel
        ▲ │                                            │
   page │ │ open novel                                 │ commands: move, add, take out ...
   sync │ ▼                                            │
 Novel page (one editor, one scroll bar) ◄─────────────┘
```

The project in memory stays the only thing that is saved. The novel page is built from it when the novel is opened.
After that, one function, called the page sync, keeps the two in step. It compares the page as it was at the last sync
with the page as it is now, and passes the difference to the project. It runs after each pause in typing, and at every
moment listed under "Handing over typed text".

### The novel and its file

A novel is a name and an ordered list. Each item is a scene or the start of a chapter. A chapter runs until the next
chapter starts. Scenes before the first chapter belong to no chapter, which also covers a novel without chapters. Any
type of entry can be added by hand, for example a letter stored as lore.

```json
{
  "format": "chronicle-novel",
  "version": 1,
  "id": "n8f3k2",
  "name": "The Thorned Crown",
  "contents": [
    { "scene": "e1ab2c3d4e5f6g7h8" },
    { "chapter": "c41x9a", "title": "The flight" },
    { "scene": "e7d0c2pq41mzk8s0a" }
  ]
}
```

*   **Location**: `novels/<name>--<id>.json`, the same naming pattern as entries. Deleting or renaming a novel moves
    the old file to the project's `.trash` folder, as happens with entries today.
*   **Format number**: the project stays at format 2. Opening a project from v0.7 changes nothing in it, and v0.7 can
    still open a project that has novels. It ignores them and leaves their files alone, which was tested.
*   **A scene whose entry file is missing**, for example during a half-finished sync: it keeps its place in the novel
    and is not shown. When the file is back, the scene is in its place again the next time the project is opened. Until
    then its place is tied to the item before it, and moves with that item.
*   **An entry deleted in Chronicle**: it is taken out of every novel.
*   **A scene listed twice in one novel**: only the first is used. One page cannot hold two copies of the same text
    safely.
*   **Two files with the same id**, after copying a file by hand: the second gets a new id and is saved as its own
    novel. An id with anything other than letters, digits, `-` and `_` also gets a new one, so that a novel's file name
    can never point at another file.
*   **A novel file that cannot be read**, that holds an unknown item, or that a newer version wrote: the project does
    not open and the file is not changed. The message names the file and says that moving it out of the `novels` folder
    opens the project without it.

### The page

The page is one editor. Its text is a list of scene containers and chapter headings. A scene container holds the
scene's text and knows the entry's id. A chapter heading holds the chapter's id and title. The title is edited in
place, and a text selection cannot delete it.

The page also carries two lists that are not shown. One names the scenes that were created on this page. The other
names scenes with a missing file and the item each one follows. Both change in the same step as the scenes
themselves, so undo restores them too.

A scene is converted to an ordinary single entry before its text is saved, and back when it is loaded. Chronicle's
existing Markdown code accepts only single entries. A test gave the same text as saving the entry from the Write view.

The whole novel is loaded at once. The section "Speed" gives the measurements behind that.

### Scenes never merge

Two layers protect this rule.

1.  **Edits across a border are done scene by scene.** Delete, Backspace, typing, Enter, cut, paste, dropping text,
    replacing a misspelled word, and letters typed through an input method (the system tool for accents or Chinese, for
    example) all pass through one function. It removes the selected part from each scene separately. A scene whose whole
    text was selected stays as an empty scene. New text goes into the scene where the selection began. "Select all,
    Delete" empties every scene and keeps them all.
2.  **Any other change to the list of scenes and chapters is refused.** The editor checks every change before applying
    it. If that list would change, and the change is neither one of the novel view's own commands nor an undo or redo,
    it is not applied. A case nobody thought of can therefore not join, add or remove a scene. The first time this
    happens, a short message says that the edit was not possible.

Pasted text that was copied across a border loses its scene containers and arrives as ordinary paragraphs. Chapter
titles in it arrive as headings.

Chapter titles follow the same two layers. Deleting or replacing a selection that crosses a border leaves every chapter
title in it unchanged. If the selection begins in a title, new text goes into the first selected scene. If it holds no
scene at all, the edit is refused. Enter in a title moves the cursor to the text below it. Text pasted into a title is
added as one line without formatting.

A prototype of these rules was tested with 8,703 random edits in two runs, with no text lost or placed in the wrong
scene. The second run, 4,170 edits, included chapters and dragged text. Select all, cut and an accented letter were
also tried across borders. Each worked, and one undo restored the text each time.

### Handing over typed text

An editor waits a moment after the last key before it passes typed text to the project. Three editors do this: the
Write editor and the novel page wait 300 ms, and a pinned hover card waits 250 ms. In v0.7, text typed just before the
window closes is lost in the Write view and in a pinned card. Both were tested, three times out of three.

One rule covers all three editors. They hand over waiting text at once before:

*   a save, closing the window or the project, and the check for unsaved changes,
*   an undo or redo on the page,
*   a change to the list of scenes or chapters,
*   leaving the view or opening another novel.

Without the second and third point, two quick undos could leave the wrong text in a file. This was reproduced with the
editor library's real history, and the rule removed it.

### Undo

There are two undo histories.

| | The page's history | The project's history |
|---|---|---|
| Used by | Ctrl+Z in the novel view, on the page and in the novel panel | Ctrl+Z and the Undo button in the Timeline |
| Covers | Text, order, chapters, and scenes added, taken out, started or split | Every change to the project, including those made on the page |
| Does not cover | Changes in the details panel. Creating, renaming or deleting a novel. An entry made with "New entry from selection": the link is undone, the entry stays, as in Write. | |
| Reaches back | 100 steps, until the view is left or another novel is opened | 200 steps, until the project is closed |

In a text field, such as a title in the details panel, Ctrl+Z works on that field.

Undo on the page only changes the page. The page sync works out what that means for the project:

*   A scene's text has changed: the entry's text is updated.
*   The order or the chapters have changed: the novel's list is updated.
*   A scene is no longer in the list of scenes created here: its creation was undone. Its entry is removed, and so is
    its place in other novels. The entry is kept in memory, with any title and tags given to it since, in case of a
    redo.
*   A scene is back in that list: its creation was redone. The entry returns with the same id, title and tags, and to
    the same places in other novels. A date that no longer fits is the exception, see "Splitting and starting scenes".
*   A scene is no longer on the page for any other reason: it has left the novel. Its entry is not touched.

All changes from one step reach the project together, as one step in the project's history. Each command of the novel
view is a step of its own and does not join the typing before it.

A scene is written back only if its part of the page changed. Opening a novel therefore never rewrites a file, even
when a file edited by hand uses another Markdown style than Chronicle's.

Undo and redo in the Timeline keep the current view. In v0.7 one Ctrl+Z there can jump back to the Write view, because
the open view is part of what is restored.

### Scenes that are also open in a card

While a novel is open, the text of its scenes is edited only on the page. In a hover card, the text of such a scene can
be read but not changed. The card says so and still offers its "Open" buttons, which go to the Write view. This also
holds for a scene that was taken out of the novel since it was opened, because undo can bring it back. The title can
still be changed in the card. Cards of all other entries stay editable.

The reason is a fault that the review found and a test confirmed: take a scene out, edit it in its card, undo, and the
old text replaces the new.

Deleting an entry in the Timeline or Write view takes it out of all novels. The project's undo brings back both.
Cutting a card on the timeline and pasting it makes a new entry, as it does today. The original is gone from its
novels, and the pasted entry is not in any.

### Splitting and starting scenes

| | New scene | Second half of a split |
|---|---|---|
| Title | "New scene" | The first half's title followed by "(2)" |
| Type and category | Scene, no category | Same as the first half |
| Tags | None | Same as the first half, including the date |
| Image and unknown header keys | None | Stay with the first half |
| Place in this novel | See "Commands" | Directly after the first half |
| Place in other novels | Not added | Directly after the first half in each novel that has it |
| Card | Shown or hidden as the project's setting for new scenes says | Shown or hidden, like the first half |
| Connections | None | Directly after the first half. The connections that led on from the first half now lead on from the second, with their notes. |

Undoing a split gives those connections back to the first half, notes included. This needs its own function, because
deleting an entry today joins its neighbours with new connections that have no notes. A trial on 3,000 random timelines
restored every one exactly, and never put a connection against the dates.

**A date that no longer fits.** After a split is undone, the first half can get another date in the details panel. When
the split is then redone, the second half returns with its own date, and that date can lie before the first half's. The
same happens when the date of a scene around the split changed. The writer then has to choose a date for the second half
before going on. (Decided by the author on 25 December 2026.)

*   A window names both halves and their dates, and says why the date does not fit. It stays open until the second half
    has a date that fits, or none. Escape and a click beside it do not close it.
*   Until then the second half has the first half's date, which always fits. The project therefore never holds a
    connection that goes against the dates, also when the app closes at that moment. The window suggests this date.
*   When the old date still fits, nothing is asked.

A split is possible only with text on both sides of the cursor. Inside a list or a quote, both halves keep the list or
the quote.

### Adding scenes

One window, "Add scenes", serves every way of adding. It shows the entries with a search box and a tick box each. At
the top it asks for the novel, or "New novel", and for the chapter if the novel has any.

| Opened from | What is ticked | Where the scenes go |
|---|---|---|
| "Add to novel…" in the right-click menu of one or more entries: in both entry lists and on the timeline | Those entries | The end of the novel, or of the chosen chapter |
| "Add everything that follows…" in the right-click menu of one entry | That entry and every entry of type Scene that its connections lead to, on all paths. Other types are passed through and not ticked. | The same |
| "Add scenes" in the novel panel | Nothing | After the current scene |
| "Add scenes here" on a chapter in the novel panel | Nothing | The end of that chapter |

The Write view's entry list gets selection of several entries with Ctrl or Shift, as on the timeline. The list beside
the timeline has it already, but a right-click there keeps only one entry. From now on, a right-click on a selected
entry keeps the whole selection.

Scenes already in the novel are skipped, and a message says how many. From inside the novel view, adding is a change to
the page, so Ctrl+Z undoes it. From anywhere else it is a change to the project and is undone in the Timeline.

### Timeline order and branches

Scenes that are added together go in by timeline order:

1.  **Connections decide first.** If one scene leads to another, directly or through other entries, it comes first.
2.  **At a branch, the writer decides.** Connections give no order between two paths. The window shows each path with
    its first scene, that scene's date, and the number of scenes until the paths meet. The writer puts the paths in
    order and can leave any of them out. A path is finished before the next one starts. A branch inside a path is asked
    about in the same way, and so are lines that start separately and meet later. The "Add" button works only when no
    branch is left without an answer.
3.  **Dates place what is not connected.** A scene, or a group of connected scenes, that has no connection to the
    others goes in by date. An undated scene counts with the date of the nearest dated scene before it along the
    connections, or else the nearest after it. A scene with neither comes last.

The entry lists and the Markdown export use the same order from now on. Today they ignore dates, and can put a scene
from year 900 before one from year 100. A list cannot ask about branches, so dates decide there too. Scenes on two
dated paths are listed by date. Where dates are equal or missing, a path is finished before the next one starts.

Rule 1 also wins over the writer's order. If the first scene of a path must wait for a scene on another path, it comes
after that scene.

These rules were tried on random timelines. In 3,000 of them, with 2,239 branches, every scene was kept, none came
before a scene it follows, and the questions always ended. In another 3,000, the writer's order was kept everywhere
except where rule 1 forbids it.

Sorting 600 entries took 12.5 ms. The lists therefore sort again only when a date, a connection or the set of entries
changes, not after every pause in typing.

### The novel view on screen

*   **Switch**: a third button, "Novel", beside Timeline and Write, with Ctrl+3. The project remembers the last novel
    and the scene the writer was in. Coming back, for example after following a link, opens the novel at that scene. If
    that novel is gone, the first one by name is shown.
*   **Left**: the novel panel. At the top is a menu to choose, create, rename or delete a novel, and three buttons: "+
    Scene", "+ Chapter" and "Add scenes". Below is the list of chapters and scenes with word counts. A click on a scene
    goes to it on the page.
*   **Middle**: the page. Borders show as a faint line with the title on hover. A setting shows the full title instead.
    Below the page, a footer shows the word count of the novel and of the selected text, as in Write.
*   **Right**: the details panel that already exists, showing the current scene. In the novel view it has no buttons
    that delete an entry, add one, or remove a connection. A click on a connected entry shows that entry until the
    writer types, clicks or moves the cursor on the page. Then the panel shows the scene with the cursor again (decided
    by the author on 25 December 2026; Write does the same). "Open in writing view" stays.
*   **Top**: the format bar that Write uses. The toolbar is already too wide for the default window, which cuts off
    Settings in the Write view. A third view button would make that worse, so the toolbar wraps onto a second row when
    it has to.
*   **Nothing there yet**: a project without novels shows a button "Create a novel". An empty novel shows "New scene"
    and "Add scenes".
*   **Links**: Ctrl+click on a link, and "Open" in a card, go to the Write view as they do today. That ends the page's
    history.

### Commands

| Command | Where | Key | What it does |
|---|---|---|---|
| New scene | "+ Scene" in the panel. Right-click on the page, or on a scene or chapter in the panel | Ctrl+Shift+Enter | Starts a scene after the current one. In a chapter title, or on a chapter, it becomes that chapter's first scene. In an empty novel, it is the first scene. |
| Split scene here | Right-click on the page | | Splits the current scene at the cursor. |
| New chapter | "+ Chapter" in the panel | | Adds an empty chapter at the end. |
| Start chapter here | Right-click on a scene, on the page or in the panel | | Starts a chapter that begins with that scene. |
| Rename chapter | Click its title on the page | | |
| Remove chapter | Right-click on a chapter in the panel | | Removes the heading. Its scenes join the chapter before it, or no chapter. |
| Take out of novel | Right-click on a scene, on the page or in the panel | | The entry stays in the project. |
| Move | Drag a scene or chapter in the panel | | A chapter moves with its scenes. |
| Create, rename, delete novel | The menu at the top of the panel | | Deleting shows a message, as for entries: the file is in `.trash`, and the Timeline can undo it. |

Delete, Ctrl+X and the timeline's single-letter keys do nothing while the panel has the focus.

### Reusing the Write editor

The editor in the Write view contains the right-click menu, entry linking, hover cards, spelling and typewriter
scrolling (which keeps the line being written at the same height) in the same component that loads and saves one entry.
These parts are moved out so both views use the same code. Apart from the changes listed at the start of the build
plan, the Write view must behave as before.

Two things that the editor does on every key press change. Word counts for the novel and its chapters add up the counts
that the app already keeps per entry, so only the edited scene is counted again. Focus mode dims everything except the
current paragraph. Its present method would treat a whole scene as one paragraph.

### Saving

*   **Rescue copies.** If a save would leave a scene without any text that had some at the last save, the previous files
    of all entries changed by that save are first copied to `.trash`. This covers "Select all" and one key press, which
    empties every scene in the novel. It works the same for a scene emptied in the Write view, because both views share
    the save.
*   **New files first.** Files are written one after another. New files go before changed ones. If the computer stops in
    the middle of saving a split, the text after the cursor is then there twice instead of missing.

### Speed

Three setups were measured with 156,750 words in 150 scenes. All of them were prototypes of the editor alone, outside
the app.

| Setup | Opening | Slowest key press |
|---|---|---|
| Whole novel loaded, with everything Chronicle does today on each key press | 181 ms | 22 ms |
| Whole novel loaded, without that work | 146 ms | 9 ms |
| The same, with off-screen scenes not drawn | 34 ms | 2 ms |

Preparing a save of 150 scenes (849 KB) took 3.9 ms, and 7.6 ms at worst, not counting the write to disk.

These figures support loading the whole novel at once. They do not show that the speed goal is met, because the app was
not running. Step 4 ends with that measurement. If the goal is missed, the cause is measured first. Not drawing
off-screen scenes is the first remedy to try. If that is not enough, the question goes back to the author.

**Measured in the app at the end of step 4**, with 150,000 words in 150 scenes: opening 118 ms, slowest key press 15
ms. The goal is met, so off-screen scenes are drawn like all others.

### Risks

| Risk | What is done about it | What remains |
|---|---|---|
| Text is deleted by accident and the project is closed. | The Timeline's undo works until the project is closed. Emptied scenes leave rescue copies in `.trash`. | A deletion that leaves some text in every scene makes no copy. Examples are a cut across two scenes, and "Select all" and one key press in a novel with a single scene. Snapshots would close this gap. |
| The computer stops during a save that covers several files. | Each file is written safely by itself, and new files go first. | Some scenes can be saved and others not. |
| Moving code out of the Write editor breaks the Write view. | The move is made first and by itself, and the existing tests run on it. | The existing tests do not cover typewriter scrolling, spelling suggestions and dimming. Step 1 adds checks for them. |
| The view is too slow inside the app. | Measured at the end of step 4, with a remedy ready. | Novels far above 150,000 words are not measured. |
| The new order of the lists surprises the writer. | The README describes it. | |

The view opens no new route to the outside. It reads one more kind of file from the project folder.

## Alternatives Considered

Unless noted otherwise, the author made these choices. The reasons are the trade-offs that were on the table when each
choice was made.

### Alternative A: Separate editors stacked on one page

*   **Pros**: Each scene keeps the editor that the Write view already has. Scenes cannot merge, because no editor
    holds more than one.
*   **Cons**: Text cannot be selected across scenes. Every editor has its own undo.
*   **Reason for Rejection**: Rejected by author: it does not read or behave as one text, which is the purpose of the
    view.

### Alternative B: Order locked to the timeline

*   **Pros**: No order to store or maintain.
*   **Cons**: The timeline records when events happen, not when the reader learns of them. Where it branches, it has no
    single order.
*   **Reason for Rejection**: Rejected by author: a story with flashbacks or branches could not be told in its own
    order.

### Alternative C: A novel that follows a timeline path by itself

*   **Pros**: New scenes on the path appear in the novel without any work.
*   **Cons**: A branch leaves more than one possible path. A change to the timeline would change the book.
*   **Reason for Rejection**: Rejected by author: scenes are added by hand. "Add everything that follows" gives the
    same quick start once, and asks at each branch.

### Alternative D: One plain list of scenes without chapters

*   **Pros**: Moving a scene is the only way to restructure the novel, so there is less to build.
*   **Cons**: No word count per chapter, and no way to move a chapter as a whole.
*   **Reason for Rejection**: Rejected by author: chapters are wanted, as an option.

### Alternative E: Load only the scenes near the cursor

*   **Pros**: The size of the novel would no longer affect typing speed.
*   **Cons**: Selecting, searching and undoing would have to reach text that is not loaded.
*   **Reason for Rejection**: Set aside because of the prototype figures under "Speed". The author was not asked.

### Alternative F: One page on which an edit across a border is refused

*   **Pros**: Reading, selecting, copying and one undo would all work. The scene-by-scene editing, the most expensive
    part of the design, would not be needed.
*   **Cons**: A selection that touches two scenes could be copied but not replaced, cut or deleted.
*   **Reason for Rejection**: Not discussed before the review. The author had already approved journey 2, which needs
    such an edit.

### Smaller choices

| Question | Chosen | Not chosen | Why not |
|---|---|---|---|
| Where novels are stored | One file per novel | A section in `project.json` | That file also holds view settings, so it is rewritten for reasons unrelated to the novels. |
| | | One `novels.json` | Less to build, but a change to one novel rewrites the file that holds all of them. |
| | | A section in `timeline.json` | v0.7 rewrites that file and would erase the novels. |
| Format number | Stays at 2 | 3 for every project | Opening a project would convert it for good, also without novels. v0.7 does no harm to novels, so nothing is gained. The author left this choice open. |
| | | 3 only for projects with a novel | The number would depend on the content, with the same lack of gain. |
| A scene whose whole text is deleted | Stays, empty | Leaves the novel and keeps its text | The text the writer deleted would still be in the project. |
| | | Ask each time | Long selections would trigger the question often. |
| Protection against emptied scenes | Copy when a save empties a scene | Copy each changed scene once per session | The `.trash` folder would grow with every session. |
| | | No copy | After closing, the text would be gone. |
| What can be added | Any type by hand, type Scene when following | Type Scene only | A letter or prologue stored as lore would have to change type first. |
| | | Any type, always | "Add everything that follows" would bring in reference text. |
| Following a branch | One or more paths, in an order the writer sets | One path only | Paths that happen at the same time all belong in the book. |
| Order of the lists and the export | Same as for novels | Unchanged | The list called "Timeline order" would show another order than the novel gets. |
| New scenes in the view | New scene, and split at the cursor | Not in this view | Writing would stop for every new scene. |
| | | New scene only | Dividing a scene would take a cut and a paste. |
| Second half of a split | Directly after the first on the timeline, same date | Loose card | "Add everything that follows" would miss it, and the export printed it before the first half in a test. |
| | | Loose card that keeps the date | "Add everything that follows" would still miss it. |
| What Ctrl+Z uses | The editor's undo | The project's undo | One undo would remove a long stretch of typing, because the project records typing only after a pause. |
| | | Both, side by side | A split belongs to both, and undoing in the wrong order can duplicate text. |
| A scene of the open novel in a hover card | Read-only | Editable | The page would need extra rules for a scene that changed while it was away. |
| A scene with a missing file | Keeps its place | Dropped, as connections are today | The text would come back after a sync, but not its place in the book. |
| Border style | Line or title | Also ⁂ | It already marks a break inside a scene, so the two would look the same. |

## Detailed Implementation Plan

The work is done in six steps on the branch `feature/novel-view`. At the end of each step the app must build, and the
unit tests and end-to-end tests that exist at that point must pass. Unit tests check single rules without starting the
app. End-to-end tests run the real app and look at the files on disk.

One existing end-to-end suite, `e2e-interactions`, overwrites the clipboard. The author allowed this for testing on
25 December 2026, so it is run with the others from step 3 on, without asking. Only one run of it at a time gives a reliable result.

Until step 5 the Write view works as it does today, with these exceptions:

*   Text typed just before closing is no longer lost (step 1).
*   Emptying an entry leaves a rescue copy in `.trash` (step 1).
*   Undo in the Timeline no longer jumps back to the Write view (step 1).
*   Right-clicking a misspelled word shows suggestions (step 1). The menu was built for this in v0.3, but building step 1
    showed that they never appeared, because the app cancelled the event that reports the word.
*   A change that is still waiting to be saved when the autosave setting changes is saved at once (step 1). Otherwise
    that late save would also write text typed under the new setting.
*   Right-clicking a linked phrase right after pointing at it no longer opens its card over the menu (step 1).
*   The toolbar has a third view button and wraps when the window is too narrow (step 4).

### Definition of done

*   All seven user journeys pass in an end-to-end test that runs the real app and checks the files on disk.
*   The random-edit tests report no lost or misplaced text.
*   The speed goal is met in the app on the author's Windows PC.
*   All 94 existing unit tests and all eight existing end-to-end suites pass on Windows. Two of those suites fail there
    today because of assumptions in the test scripts, and step 1 repairs them. No check is made less strict.

### Step 1: Prepare the editor and make saving safer

The test scripts are repaired first, so that the existing tests can be trusted when code is moved.

| File | Change | Why |
|---|---|---|
| [`scripts/e2e.mjs`](../../scripts/e2e.mjs) | Scrolls until both cards are on screen before connecting them. Makes its own small image. | The test fails on Windows when a card is out of view. The image it expects is not in the project. |
| [`scripts/e2e-writing.mjs`](../../scripts/e2e-writing.mjs) | Selects the paragraph in a way that does not depend on where the line wraps. New checks: typing and closing at once, typewriter scrolling, dimming, and a spelling suggestion. | The sentence wraps on Windows, so the test fails there. The moved code has no checks today. |
| [`scripts/e2e-closing.mjs`](../../scripts/e2e-closing.mjs) | New checks: typing in a pinned card and closing at once. With autosave off, typing and closing at once asks whether to save. | The first proves the card is covered. The second proves the check for unsaved changes is. |
| `src/ui/editor/useTextTools.tsx` (new) | Takes over the right-click menu, entry links, hover cards, spelling and typewriter scrolling from `RichEditor.tsx`. | Both views need them. |
| [`src/ui/editor/RichEditor.tsx`](../../src/ui/editor/RichEditor.tsx) | Uses the new file. Hands over waiting text when asked. | |
| [`src/ui/editor/links.tsx`](../../src/ui/editor/links.tsx) | `LinkApi` gets `onHandOver`, with which an editor registers a function that hands over its waiting text. The card's editor uses it too. | The Write editor and the card already receive `LinkApi`, and the novel page will too. |
| [`src/ui/useProject.ts`](../../src/ui/useProject.ts) | Calls the registered functions before each save, before closing, and before the check for unsaved changes. Undo and redo keep the open view. Adds the rescue copies to a save. | |
| [`src/ui/App.tsx`](../../src/ui/App.tsx) | Connects `useProject` and `LinkApi`. | |
| [`src/core/format.ts`](../../src/core/format.ts), [`src/core/format.test.ts`](../../src/core/format.test.ts) | `diffFiles` lists new files first. A new function finds emptied entries and returns the rescue copies. Tests for both. | |

**Check**: each new closing check is also run once without the change it covers, and must fail then.

### Step 2: Novels in the project and on disk

| File | Change | Why |
|---|---|---|
| `src/core/order.ts` (new) | Timeline order, branches, and following connections. | Used by novels, the lists and the export. |
| `src/core/novel.ts` (new) | Adding to, taking out of and dividing a novel, and the second half of a split. | No screen code, so it can be tested alone. |
| [`src/core/model.ts`](../../src/core/model.ts) | The types below. `Project.novels` is a list. The view mode `novel`. Two optional fields in `WorkspaceState`: `novel` and `novelScene`, the last novel and scene. | The fields are left out of the file until they are used, so opening an older project does not rewrite it. |
| [`src/core/format.ts`](../../src/core/format.ts) | Reads and writes `novels/*.json`, with the same file naming and error messages as entries. `parseWorkspace` keeps the new view mode and fields. | It drops everything it does not know today. |
| [`src/core/ops.ts`](../../src/core/ops.ts) | Deleting an entry also takes it out of all novels. | One place covers every way to delete. |
| [`electron/main.ts`](../../electron/main.ts) | Reads the `novels` folder when a project opens. | Only reading is missing. Writing and `.trash` already work for any file. |
| `src/core/order.test.ts`, `src/core/novel.test.ts` (new) | See the check below. | |

```ts
// model.ts
type NovelItem = { scene: string } | { chapter: string; title: string };
interface Novel { id: string; name: string; contents: NovelItem[] }

// order.ts
interface Branch {
  key: string;                                   // names this branch in Choices
  after: string | null;                          // the scene before the branch; null when lines start separately
  paths: { first: string; scenes: string[] }[];  // scenes until the paths meet
}
type Choices = Record<string, string[]>;         // for each branch: the first scene of each path, in the chosen order
timelineOrder(project: Project, ids: string[], choices?: Choices): string[]
nextBranch(project: Project, ids: string[], choices: Choices): Branch | null   // null: every branch has an answer
follow(project: Project, from: string): string[]                               // `from` and all that follows of type Scene

// novel.ts
type At = { after: string } | { chapter: string } | 'end';
insertScenes(contents: NovelItem[], ids: string[], at: At): { contents: NovelItem[]; skipped: number }
removeFromNovels(novels: Novel[], ids: string[]): Novel[]
splitEntry(project: Project, first: string, second: Entry): Project     // connections move to the second half
undoSplit(project: Project, first: string, second: string): Project     // and back, with their notes
```

`timelineOrder` builds on `graphOf`, `dayOfFn`, `latestUpstream` and `earliestDownstream`, which exist. With `choices`,
each connected group first gets the order the writer chose. Dates then place the groups. Without `choices`, dates
decide between paths. Leaving a path out means calling both functions without the scenes that only that path has.

| Example | Result |
|---|---|
| Unconnected scenes from years 900, 100 and 450 | 100, 450, 900 |
| Undated U leads to D (year 500). E (year 100) and an undated scene are loose. | E, U, D, the undated scene |
| S leads to A1, A2 and to B1, B2. Both paths lead to J. The writer puts B first. | S, B1, B2, A1, A2, J |
| The same in a list, without dates | S, A1, A2, B1, B2, J |
| S (100) leads to A1 (200), A2 (400) and to B1 (150), B2 (300), in a list | S, B1, A1, B2, A2 |
| A leads to C only through a lore entry | A, C |
| S leads to A and also straight to C. A leads to C. | S, A, C, without a question |

**Check**: unit tests for

*   a novel that is saved and reopened unchanged, and each special case under "The novel and its file",
*   a project in format 1 or 2 without novels: no `novels` folder, and no file of a format 2 project changes on opening,
*   the last novel, the last scene and the view after reopening, also when that novel is gone,
*   every example above, equal dates, and random timelines compared with the rules,
*   `insertScenes` at its three places, with scenes that are already there,
*   deleting an entry that is in two novels, and undoing that,
*   splitting and undoing a split on random timelines: connections, notes and dates.

One end-to-end check in the new suite `scripts/e2e-novel.mjs` opens a folder that holds a novel, saves, and compares the
novel's file. The suite joins the `e2e` script in [`package.json`](../../package.json) in this step.

### Step 3: The rules of the page

| File | Change | Why |
|---|---|---|
| `src/core/novelDoc.ts` (new) | The page's structure below, building it from a project, editing across borders, refusing other structure changes, and the commands: new scene, split, take out, add scenes, move, and add, start, rename or remove a chapter. | Runs without a window, so random tests are fast. |
| `src/core/novelSync.ts` (new) | The page sync. | The one place where the page reaches the project. |
| [`src/core/editorSchema.ts`](../../src/core/editorSchema.ts) | Offers the text formats (bold, headings, highlights and so on) without the single-entry document they are defined for today. | The page has another outer structure and the same formats. |
| [`src/core/markdown.test.ts`](../../src/core/markdown.test.ts) | An existing test makes up random text, saves it as Markdown and checks that it reads back the same. It now also does this for text inside a scene on the page. | No format may be lost when a scene is saved from the page. |
| [`src/core/perf.test.ts`](../../src/core/perf.test.ts) | Builds a page of 150,000 words from Markdown, and fails above 500 ms. | A trial took 50 ms. Catches a large slowdown without starting the app. |
| `src/core/novelDoc.test.ts` (new) | See the check below. | |

```ts
// Structure of the page, in the editor library's terms
doc      content: (scene | chapter)*   attributes: made: Made[], missing: Missing[]
scene    content: block+               attributes: id      isolating
chapter  content: text*, no formats    attributes: id      isolating

interface Made { id: string; splitFrom?: string }        // scenes created on this page
interface Missing { id: string; after: string | null }   // missing files, and the item each one follows

// novelSync.ts
interface Undone { entry: Entry; places: { novel: string; after: string | null }[] }
type Memory = Map<string, Undone>;                       // scenes whose creation was undone, kept for a redo
interface DateConflict { id: string; splitFrom: string; was: Tag[]; reason: string }  // second halves that need a date
syncPage(project: Project, novelId: string, before: Page, after: Page, memory: Memory):
  { project: Project; memory: Memory; conflicts: DateConflict[] }
```

*   `NovelEditor.tsx` keeps `memory` and the page of the last sync for as long as the novel is open.
*   `docToMarkdown` and `markdownToDoc` stay as they are. `novelDoc.ts` converts a scene to a single entry and back.
*   When an item is taken out, the missing scenes that followed it follow the item before it.
*   Each command closes the current undo step before it and after it. Undo and redo are recognised by the mark that the
    library's history puts on them, and are never refused.
*   The page sync sets an entry's `updated` time, as an edit in Write does.

**Check**: at least 5,000 random edits, in runs of up to 80 steps, because the page keeps 100 undo steps.

*   **Text**: chapters, lists, quotes, headings, links and highlights, in a project with several novels that share
    scenes and one novel with missing scenes.
*   **Edits**: typing, deleting, replacing and pasting inside a scene and across borders, dropped text, every command
    from `novelDoc.ts`, undo, redo, and title changes from outside.
*   **Syncs**: at random moments, so that several edits often lie between two of them. The hand-over rule applies.
*   **After each step**: every scene is compared with a separate model that holds each scene as a plain list of
    paragraphs. After each sync, the project and all novels are compared with it as well.
*   **After each run**: undoing everything gives back the project as it was, and redoing everything gives the end result
    again. `updated` times are left out of this comparison.
*   **Known faults**: two quick undos after adding a scene and editing it. The test is also run once without the
    hand-over rule, and must fail then.

Opening a novel and closing it again must change no entry and no novel file.

### Step 4: The view

| File | Change | Why |
|---|---|---|
| `src/ui/editor/NovelEditor.tsx` (new) | The page: one editor. Runs the page sync after a pause in typing, whenever text is handed over, and at once after an undo or redo. | |
| `src/ui/editor/novelPlugins.ts` (new) | Connects keys, paste, cut, drag, input methods and undo to the rules from step 3. Draws the borders. | |
| `src/ui/NovelView.tsx` (new) | The novel panel, the page, the footer, and what is shown when there is no novel or no scene. Also the window that asks for the date of a second half. | See "A date that no longer fits". |
| [`src/ui/editor/links.tsx`](../../src/ui/editor/links.tsx) | A card can be read-only, with a line that says why. | See "Scenes that are also open in a card". |
| [`src/ui/editor/extensions.ts`](../../src/ui/editor/extensions.ts) | On the novel page only: focus mode marks the paragraph inside a scene, and an empty scene shows "Start writing…". | Both look only at the outermost level today. |
| [`src/ui/App.tsx`](../../src/ui/App.tsx) | The third button with Ctrl+3, and the table below. | |
| [`src/ui/Inspector.tsx`](../../src/ui/Inspector.tsx) | In the novel view, no "Delete entry", "+ Next", "+ Branch", "+ Parallel", "Insert entry on this connection" or "Remove connection". Ctrl+3 joins the shortcut help. | They change the timeline, and Ctrl+Z on the page could not undo them. |
| [`src/ui/settings.ts`](../../src/ui/settings.ts) | `sceneBorder`: line or title. | |
| [`src/ui/styles.css`](../../src/ui/styles.css) | The panel, borders and chapter titles, dimming inside scenes, hiding the panel in focus mode, and a toolbar that wraps. | |

Every new button, menu item and window gets a `data-testid`, so the tests can find it.

`App.tsx` asks today only whether the Write view is open, and treats everything else as the Timeline. With a third view,
each of those places has to name the view it means:

| Place in `App.tsx` | In the novel view |
|---|---|
| Keys | Ctrl+1, 2 and 3, Ctrl+S, Ctrl+Shift+C, Ctrl+Shift+F and Escape work. Ctrl+Z and redo with the focus in the panel go to the page. All timeline keys do nothing. |
| Toolbar | As in Write, without the pane layouts. "List" shows or hides the novel panel. |
| Main area | The novel view |
| Entry list beside the timeline | Not shown |
| Details panel | Shown or hidden with the same switch as in Write, and hidden in focus mode |
| Focus mode | Can be started from the novel view |
| Settings window | Gets the choice of border |

**Check**: `scripts/e2e-novel.mjs`, on a project that already has novels, covers

*   journeys 2, 3, 5, 6 and 7,
*   Backspace and Delete at a border, and typing, cut, paste, a dropped text and an imitated input method across one,
*   Delete and Ctrl+X with the focus in the panel, which must remove nothing,
*   every row of the table under "Commands", with undo, and creating, renaming and deleting a novel,
*   typing and closing at once, and leaving the view right after typing,
*   redoing a split after the first half got a later date: the window cannot be left without a date that fits,
*   a read-only card for a scene on the page and for one just taken out, and an editable card for a lore entry,
*   "Select all" and one key press, then the rescue copies in `.trash`,
*   leaving through a link and coming back to the same scene, and the last novel after reopening the project,
*   both border styles, word counts and focus mode,
*   Settings and the Project menu, which must be reachable at the default window size in all three views.

**Speed**: the same suite opens a generated novel of 150,000 words in 150 scenes, and measures the time until the page
can be typed in, and the slowest of 200 key presses. The section "Speed" says what happens if the goal is missed.

### Step 5: Adding scenes, and one timeline order

| File | Change | Why |
|---|---|---|
| `src/ui/AddScenes.tsx` (new) | The "Add scenes" window with the questions about branches. | Groups its rows with `groupEntries`, like the existing lists. |
| `src/ui/NovelView.tsx` | "Add scenes" and "Add scenes here". | These go through the page, so that Ctrl+Z works. |
| [`src/ui/WritingView.tsx`](../../src/ui/WritingView.tsx) | Several entries can be selected in the entry list. A plain click still opens the entry. | |
| [`src/ui/App.tsx`](../../src/ui/App.tsx) | "Add to novel…" and "Add everything that follows…" in the entry menu. A right-click on a selected entry keeps the selection, except on a tab. The lists and the export use `timelineOrder`. | The list beside the timeline (`TimelineEntryList.tsx`) uses the same menu and needs no change. |

**Check**: `scripts/e2e-novel.mjs` covers

*   journeys 1 and 4, a branch inside a path, and lines that start separately and meet later,
*   adding from both lists, from the timeline and from the novel view, to a novel and to a chapter,
*   scenes that are already in the novel, and cancelling,
*   the order of both lists and of the export, with the examples from step 2.

### Step 6: Documentation and version

| File | Change |
|---|---|
| [`README.md`](../../README.md) | The novel view, its keys, the `novels` folder, rescue copies, the new order of the lists and the export, the number of test suites, and that v0.7 opens such a project but ignores the novels. |
| [`docs/ROADMAP.md`](../ROADMAP.md) | The novel view as done. |
| [`package.json`](../../package.json), [`package-lock.json`](../../package-lock.json) | Version 0.8.0. |

**Check**: the definition of done, including `e2e-interactions`, once the author agrees to the run.

### Not covered by these tests

*   **macOS.** Chronicle has not been run on a Mac so far, and this plan does not change that.
*   **Real input methods.** The test imitates their signals and does not use a real one.
*   **The system clipboard.** The new suite sends cut and paste events directly, so it does not check the real
    clipboard.
