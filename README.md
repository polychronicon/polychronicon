<h1 align="center"><img src="build/logo-on-dark.svg" alt="Polychronicon" width="340"></h1>

Polychronicon is a desktop app for writing stories and building worlds. Everything you make has a place on a
timeline that can branch, and you write in the same app.

**Version 1.0.1, for Windows:** [download the installer or the zip file](https://github.com/polychronicon/polychronicon/releases/tag/1.0.1). You can
also [run the app from its source](#running-it-windows).

- The [user guide](https://polychronicon.github.io/polychronicon/guide/) explains how the app works. This project
  has it too, for version 1.0, as one page that needs no internet: open `docs/guide/index.html` in a browser.
- The [web page](https://polychronicon.github.io/polychronicon/) introduces the app.

> [!IMPORTANT]
> **This project is developed entirely by AI.** See [How it is made](#how-it-is-made).

![The timeline of a sample world: cards from early to late, with lines between them that split and meet again. A panel on the right shows the details of one scene.](docs/guide/images/timeline.png)

![The novel view: a list of chapters and scenes on the left, the text of the scenes as one page in the middle.](docs/guide/images/novel.png)

The numbers in the pictures are explained in the user guide.

## How it is made

An AI writes the code, the tests and the documentation: Claude, by Anthropic. A person decides what the app should do
and makes the choices about how it works.

The app is written in TypeScript. It uses Electron for the desktop program, React for the screens and TipTap for the
text editor. Automated tests check the rules behind the app, and also operate the real app the way a user would.

Search and maps come next (see [the roadmap](docs/ROADMAP.md)). Up to v0.8 the app was called Chronicle. Projects and settings
from then still work: see [Projects from before v0.9](#projects-from-before-v09).

## Running it (Windows)

1. Install [Node.js](https://nodejs.org) 22.12 or newer (the LTS installer is fine).
2. Open a terminal in this folder and run:

   ```
   npm ci
   npm start
   ```

   `npm ci` gets the packages, in the versions of `package-lock.json`. `npm start` builds the app and opens it. While developing, `npm run dev` opens it
   with live reload instead. Electron itself (about 160 MB) is downloaded the first time that something needs it, so the first start takes longer.

3. To make an installer and a portable zip: `npm run dist:win` (output in `release/`).

Other commands: `npm run build` (makes the app without opening it), `npm test` (unit tests), `npm run e2e` (builds, then
drives the real app through all fourteen suites; needs a display, but its windows stay out of sight), `npm run typecheck`,
`npm run icons` (makes the icon files again from the drawings in `build/`). On a Mac the commands are the same (not tried yet);
see [macOS](#macos).

To work on the app, begin with `CLAUDE.md` and `docs/INDEX.md`: the rules, and an index of every decision and past problem.

## Using the timeline

- **New sample world…** on the start screen shows everything working straight away.
- Double-click empty space to add an entry. Select one and use **+ Next** (N), **+ Branch** (B)
  or **+ Parallel** (P) to grow the timeline. Del deletes (Ctrl+Z undoes).
- Drag from the dot on a card's right edge onto a later entry to connect them. A connection
  that would close a circle is refused, with the reason.
- What can't be right stays as you typed or placed it, and gets an orange sign: a date that does not exist, a later card
  that leads to an earlier one, a card off its date. The triangle in the toolbar lists them all. **This is meant** hides
  the sign of one; the list keeps it, and brings it back.
- Hover the dot on a connection to read why two entries are linked; click it to write the note.
- Give an entry a year (and optionally month, day and era) in the panel on the right and it
  snaps to its place on the time axis. Undated entries sit between their neighbours.
- Scroll to zoom through time, Ctrl+scroll to zoom the view, drag empty space to pan, F to fit.
- The **View** menu of the timeline's toolbar holds the choices of placement, scale and time axis, and ticks what is on.
- **Compact** squeezes long empty stretches of history (the axis shows how much time each
  squeezed gap covers), and cards that are close in time stand side by side, each with a faint line to its date; **True scale** keeps time strictly proportional.
  Where a jump to a level would put cards out of sight at the top or bottom, Compact stands in until the next level that fits.
- Drag a card to place it. A dated card that is dragged away from its date gets an orange sign, and
  **Back to its date** in the side panel or the right-click menu returns it. **Re-arrange** tidies up all cards.
- Turn **Auto-arrange** on to let the app place the cards.
- With auto-arrange on, moving a card excludes it from auto-arrange (📌). Untick **Follow
  auto-arrange** in the side panel, or use the right-click menu, to exclude or return any card.
- Turn **Free placement** on to put cards anywhere, whatever their dates: also over each other or on the time
  axis. These places are kept apart from the others, so switching changes neither. Scrolling then stretches only
  the time axis, and **Hide line** takes the axis away.
- **Right-click** the canvas, a card or a connection for its options: new entry here, paste here,
  add next/branch/parallel, copy, cut, duplicate, paste after, add to a novel, type, exclude from
  auto-arrange, insert an entry on a connection, delete.
- **Select several cards** with Ctrl/Shift+click or Shift+drag (a box), then drag one of them to
  move them all, or press Delete. Ctrl+A selects everything.
- **Copy and paste** with Ctrl+C / Ctrl+X / Ctrl+V, Ctrl+D duplicates. Connections between
  copied cards come along. Pasting works across projects (images are copied too), and plain
  text pastes as a new entry.
- **Axis top / Middle / Bottom** puts the time axis at the top (cards below it), the middle, or
  the bottom (cards above it). At top and bottom the axis stays put while you scroll.
- **Settings** (apply to every project): *Create from a dropped connection* (on as standard) — dropping a line on
  empty space asks for a new entry there; right-click while holding the line to cancel it.
  *Dragging empty space* — moves the view or box-selects (the other is on Shift+drag; the middle
  mouse button always pans).

## Writing

- Double-click a card (or select it and press Enter) to open it in the **Write** view. Ctrl+1 / Ctrl+2 /
  Ctrl+3 switch between Timeline, Write and Novel.
- The toolbar formats text: bold, italic, underline, strikethrough, three heading sizes, lists, quotes,
  scene breaks (⁂), links, and six highlight colours (Ctrl+Shift+H for yellow). Right-click
  inside the text for cut/copy/paste, highlight colours and — where Windows offers them — spelling suggestions.
- Layouts: one pane, side by side, stacked, or four panes (drag the dividers to resize). Each pane has
  tabs, which go on in a second row when they do not fit. Click an entry in the list to open it in the
  pane you last used, or drag it (or a tab) onto any pane. The same entry can be open in two panes at
  once and stays in sync.
- Each pane's footer shows the entry's words, the selection's words, reading time, the project total and
  the words added this session.
- **Focus mode** (Ctrl+Shift+F, or the Focus button) shows only the page. Esc leaves it. Settings: fill
  the screen, dim everything but the current paragraph, typewriter scrolling. Also in Settings: serif or
  sans font, text size, line width.
- The writing layout, open tabs and view are remembered per project. The app also remembers the size and place of its window.
- Right-click an entry in the list or a tab for its options: open (in any pane), find on timeline,
  rename, add next/branch/parallel, copy/cut/duplicate/paste after, add to a novel, type, category,
  delete; tabs also have close / close others / close all.
- Ctrl+click selects several entries in the list, and Shift+click takes everything in between (Ctrl+Shift+click adds it).
  Right-click one of them for what can be done with all of them, or drag them to a category together.

## Novels

The **Novel** view (Ctrl+3) shows chosen scenes, in the order you set, as one text. Each scene stays an entry
and a file of its own. A project can have several novels, and a scene can be in more than one.

- **Write across scenes.** Type, select, copy and delete as in one text. Every change is saved in the scene it
  was made in, and scenes never join, not even with Backspace at a border.
- **New scenes.** **+ Scene** (Ctrl+Shift+Enter) starts one after the current scene. Right-click in the text →
  *Split scene here* moves the text after the cursor to a new scene. On the timeline, that scene comes directly
  after the first half, with the same date.
- **Add scenes that already exist.** Use **Add scenes** in the panel on the left, or right-click entries on the
  timeline or in a list: *Add to novel…* for one entry or all selected ones, *Add everything that follows…* for
  an entry and every scene its connections lead to. They go in by timeline order (see *Timeline order*). Where the
  timeline branches, drag the paths into the order in which they are told, or leave them out. They start in the order of
  their dates. The scenes from where the paths meet stay, also when you leave out all paths. The box beside a group ticks
  the whole group.
- **Where you left off.** Each novel opens at the line where the cursor was, also after a restart.
- **Order.** Drag scenes and chapters in the panel. That changes the novel only, never the timeline: dates and
  connections stay as they are.
- **Chapters** are optional. **+ Chapter** adds one at the end, right-click a scene → *Start chapter here*. Click
  the title on the page to change it, or right-click it there: *Add scenes here* adds to that chapter, *Remove chapter*
  removes the title and keeps the scenes.
- **Take out of novel** (right-click a scene) leaves the entry in the project. Deleting an entry on the timeline
  or in the Write view takes it out of every novel.
- **A scene whose file is missing or can't be read** has a grey row in the panel, so its place is kept. The scene is back when the file is
  back and the project is opened again. Until then you can move the row or take it out.
- **Several novels.** The menu at the top of the panel creates, renames, deletes and switches novels.
- **Undo.** Ctrl+Z on the page undoes text, order, chapters and scenes, until you leave the view or open another
  novel. After that, Ctrl+Z in the Timeline still undoes them, until the project is closed.
- **Words.** The panel counts the words of the novel, each chapter and each scene.
- The toolbar, links, cards, spelling and focus mode work as in the Write view. While a novel is open, a card shows
  the text of its scenes without letting you change it; change it on the page.
- *Settings → Scene borders* shows a line between scenes, with the title when the mouse is over it, or always the title.

## Categories

The entry list in the Write view is grouped. **Group → Category** (the default) shows your own
categories first; every entry without a category is grouped by its **era** — its own date's era, or
for an undated entry the era of the nearest dated entry before it on the timeline. Years between eras are in a group of their own. Make a category
with **+ Category** or from any entry's right-click menu, drag entries onto a category (or back onto
an era to clear it), right-click a category to rename, reorder or delete it. You can also group by
Era, Type, Timeline order, or any tag type (e.g. *Tag: character*). Groups collapse with a click.

### Timeline order

The entry lists, the Markdown export and **Add scenes** use the same order. An entry comes after everything that
leads to it. Dates place what is not connected; an undated entry counts with the nearest dated entry before it on its
connections, or else after it. Entries with neither come last, in the order in which
they were made. Between two paths of a branch, the lists and the export go
by date, and **Add scenes** asks you. Before v0.8, the lists and the export ignored dates.

## Closing and saving

With autosave on *every change* (the default), closing the window or the project simply saves.
With autosave on an interval, or switched **Off** (Settings → Saving), closing asks
**Save / Don’t Save / Cancel** whenever something hasn’t been written yet. That goes for closing
the window, quitting (⌘Q on a Mac) and Project ▾ → Close project. *Don’t Save* leaves the files
exactly as they were at the last save. A save that was asked for just before that, with Ctrl+S for example, is
finished first. If that one goes wrong, the project stays open and a message says why; *Don’t Save* once
more then closes it. Going to another scene, novel or
view, opening tabs, and showing or hiding panels are not changes that it asks about.

The window never closes by itself while something is not saved:

- **Saving takes longer than 8 seconds**, for example because the project is on a network drive that does not answer. The app then asks:
  *Keep Waiting* closes it as soon as everything is saved, *Close Without Saving* closes it now, *Cancel* leaves it open. When the save
  ends while the question is there, the question goes away and the app closes.
- **Saving fails.** The badge says *Save failed* (hold the mouse on it for the reason), and closing asks first. That is also so when one
  text can't be saved: all others are. If the editor with that text is closed, its words go to `.trash`, without headings and layout,
  and a message says so.

## macOS

The Mac builds (`Polychronicon-…-arm64-mac.zip` for Apple Silicon, `Polychronicon-…-mac.zip` for Intel)
are not signed with an Apple Developer ID, so macOS needs to be told once that it may run them:

1. Unzip, and drag **Polychronicon.app** into **Applications**.
2. Open **Terminal** and run:
   ```
   xattr -dr com.apple.quarantine /Applications/Polychronicon.app
   codesign --force --deep --sign - /Applications/Polychronicon.app
   ```
   The first line removes the “downloaded from the internet” flag; the second gives the app the
   local signature Apple Silicon Macs require (both tools come with macOS).
3. Open Polychronicon from Applications as usual.

On a Mac the app has a normal menu bar (⌘, settings, ⌘S save, ⌘Q quit, the Edit menu for text),
shortcuts use ⌘ instead of Ctrl and are shown that way, ⌘+click adds to a selection (Ctrl+click is a
right-click), and pinching the trackpad zooms the view. `npm run dist:mac` builds the Mac versions
on a Mac; `.github/workflows/build.yml` builds Windows and Mac versions on GitHub.

## Hiding cards from the timeline

Untick **Show on timeline** in an entry's details (or right-click → *Hide from timeline*, or press **H**)
to keep it off the timeline, handy for background, characters and private notes. It stays in the
writing view and in its file (`timeline: hidden` in the header). If the hidden card sat in a chain,
the cards on either side are joined by a dashed line so the order is kept.

**Entries** in the timeline toolbar opens a list of every entry, grouped by category, with search
and an *All / On timeline / Hidden* filter. Click a row to find its card; tick or untick a row (or
*show all / hide all* on a group) to put cards back or take them off.

New entries of some types can start off the timeline: the project's details (click empty canvas)
have a tickbox per type under *New entries start on the timeline*. At first all of them are ticked.

After the last dated card (and before the first), the time axis turns dashed and says *undated*: cards
out there have no date, so the axis no longer counts years beneath them.

## Linking text and tags to entries

- **Link a phrase.** Select words in the text and right-click. If an entry has that title (or that
  *alias*), it's offered first: *Link to “Edith Barlow”*. *Link to entry…* opens a search for any entry,
  and *New entry from selection* makes a Scene, Lore or Map entry with that title, links the phrase
  and opens its card so you can write it straight away. Right-click a linked phrase to open it, change
  the link or remove it.
- **Read it in place.** Hover a linked phrase to see that entry's card (title, type, date, text). Click
  the phrase or the card to pin it: the title and text are then editable right there and save as you
  type. **Ctrl+click** (⌘+click on a Mac) opens the entry in a second pane.
- **Tags that point at entries.** While typing a tag value, entries with a matching name are suggested;
  picking one (or typing a name that matches exactly one entry) makes the tag point at that entry. Its
  chip becomes a link, and renaming the entry renames the tag everywhere. *Project → Point tags at matching
  entries* does this for every existing tag in one go.
- **Linked from.** An entry's details list every entry that mentions it in its text or tags it.
- **Aliases.** A tag of the built-in type *alias* gives an entry another name (“the Envoy”) for link
  suggestions.
- **Tag types.** *Project → Tag types…* (or *Manage tag types…* in the tag type dropdown) adds, renames,
  colours, reorders and deletes tag types. Renaming changes the type on every entry; renaming onto an
  existing type offers to merge them. Deleting a type that is in use asks whether to delete its tags too
  or keep them.
- If a linked entry is deleted, the phrase is underlined in red; right-click → *Remove link* clears it.

## Calendars

A project can have as many calendars as your world needs: solar, lunar, lunisolar, festival-day
calendars, running counts with day cycles, calendars that were reformed part-way through. Open
**Project → Calendars…** (or *Edit calendars…* in the details panel).

- **Viewing calendar.** The dropdown in the toolbar shows every date in the calendar you pick: the
  time axis, the cards, the entry list. **⇄** (or **Ctrl+Shift+C**) swaps back to the one before.
  Dates that only have a year or month get a “≈” when shown in another calendar, because a year in
  one calendar usually spans two in another.
- **Dating an entry.** In an entry's *When* section, pick which calendar the date is written in; switching
  converts the date between matched calendars, and otherwise leaves its words as they are.
  *+ date in another calendar* records the same moment in a second calendar (handy
  for documents written by another culture); if the two dates disagree you’ll see by how many days.
  Every entry also shows its date in all the other calendars.
- **Matching.** The first calendar is the main one. Every other calendar is matched to it, directly or
  through another calendar, by a date pair (“1 First Leaf 1 SP = 20 Highsun 2950 AE”) or by an entry
  dated in both (a shared event). One match is enough; more matches act as checks and say by how many
  days they disagree. A calendar that isn’t matched yet is flagged.
- **How they relate.** The editor's second tab compares two calendars: how fast their New Years drift
  against each other, one year of each laid side by side, and a table of New Years.
- **Building a calendar.** Start from a template, a copy, or the step-by-step builder, then edit any of:
  months and days outside months, leap rules (every N years with exceptions, positions in a cycle,
  listed years, limited to a range, depending on other rules), leap months and leap festival days,
  weeks (restarting each month or year, paused by festival days, a different week per month), day and
  year cycles, eras (starting mid-year, by anniversary, counting down, with an end of their own, several at a time), shown as a strip along the line of years or a tint behind the cards, a count of years that goes on through them, year zero or not, Roman or named
  years, moons (including erratic ones), seasons (fixed or following the sun) with weather notes,
  holidays (by date, by weekday, by moon), time of day, reforms, the date format, and when the calendar
  was in use. A live year grid and a list of checks update as you type; *Done* also works
  with a fault: dates that need the calendar then have no place until it is repaired.

See `docs/CALENDARS.md` for every option in detail.

## Saving

By default the app saves about half a second after each change. **Settings → Autosave** can instead
save every 5, 10, 15 or 30 minutes. Ctrl+S, clicking the save badge, closing the project and closing
the window always save straight away.

If a save would leave an entry empty that had text before, the earlier files of all entries in that save are first
copied to `.trash`. That covers *Select all* and Delete, for example, also after closing. A deletion that leaves some text
in every entry makes no copy there, but the version history has the text.

## Version history

The app keeps earlier versions of the whole project: entries with their details, connections and places on the timeline, calendars, tag
types and novels. Images are not in it. A version is kept

- at the first change after opening, of the project as it was opened;
- every 10 minutes while something changes;
- of the project right before 50 words or more went away, at once or bit by bit;
- of the present, before an earlier version is put back;
- when you ask for it, with a name.

**Project ▾ → Version history…** lists them. For each one you see what is different now, with both texts beside each other. Tick entries,
novels, *Connections and places on the timeline* or *Name, calendars, tag types and categories* to put back only those, or put back the
whole project. **Earlier versions…**, in the menu of an entry, does the same for that entry alone. Undo in the timeline takes a restore back.

- A deleted entry comes back with its connections, its place and its places in novels; a novel, with its deleted scenes.
- What was made since stays, except when the whole project goes back. A connection that the dates or the order no longer allow is left out,
  and the message counts those.
- Saving does not wait for the history. When it can't be written, a message says so, and it is tried again.

The versions are plain files in `.history`: each different text once, a list of the names of all texts, and a small file for each version
with what is different from that list. Files are only added, never written over, so two computers with a sync program can both add versions.
The app does not remove old versions. You can delete the folder while the project is closed.

## How text is stored

Each entry's text is ordinary Markdown in its `entries/*.md` file:

```
**bold**  *italic*  ~~struck~~  <u>underlined</u>  `code`  [link](https://…)
<mark data-color="green">highlighted</mark>   # Heading   > quote   - list   ---
[Edith](entry:e1ab2c…)   a phrase linked to another entry (by its id, so renames don't break it)
```

Highlights and underline are inline HTML, so other Markdown apps still show them. The app checks every
paragraph as it saves: if Markdown's `*`/`**` rules can't express a paragraph exactly (some punctuation
next to bold/italic), that paragraph uses `<strong>`/`<em>` tags instead, so nothing is ever lost. The only
normalisation is invisible: a space at the very edge of a bold/italic/struck run is stored just outside it.

## Exporting

**Project ▾ → Export…** makes one file of your text. The same entry is in the menu of a card, an entry in a list, a tab, several selected
entries, and in the menu with the novel's name.

| What | |
|---|---|
| One entry, or the selected entries | in timeline order, each with its title |
| A novel | its name, chapters and scenes in the novel's order. Between two scenes come three stars (⁂), or the titles of the scenes. In a Word file, a chapter starts on a new page |
| Everything | all entries in timeline order, also hidden ones |

| As | Good for |
|---|---|
| Word document (.docx) | Word, Google Docs, LibreOffice, Pages. Keeps the whole layout |
| Web page (.html) | every browser; Word and Google Docs read it too |
| Markdown (.md) | note programs, and to keep |
| Plain text (.txt) | only the words |

A link to an entry that is also in the file leads there. Any other link to an entry becomes ordinary text. Web links stay links. Dates,
tags, images and the timeline are not in the file.

## The project folder

```
My World/
  project.json      name, calendars and how they match, tag types and colours,
                    which entry types start on the timeline, view settings
  timeline.json     connections (with their notes), hand placements, and free ones once you used those
  entries/*.md      one Markdown file per entry, details in a small YAML header
  novels/*.json     one file per novel: its name, chapters and the order of its scenes (not their text)
  assets/           background images
  .history/         earlier versions of all of this, except the images
  .trash/           deleted entries and novels are moved here, never destroyed; also copies of emptied entries,
                    versions of an entry that you did not keep, and files that another program changed (see below)
```

Everything is plain text. Entry files open in any Markdown editor, and anything the app
doesn't recognise in a header is kept when it saves. Saving is automatic (and on Ctrl+S).

If the file of an entry is missing when you open the project, for example because a sync was late, nothing
shows of that entry. Its connections and its hand placement stay in `timeline.json`, and are back when the file is
back and the project is opened again.

An entry or a novel whose file can't be read does not keep the project closed. It opens without it, and a message at each opening
and the list of mistakes name the file and what is wrong: it is empty or cut off, its header can't be read, it holds zero bytes or
two versions at once, or it is no text in UTF-8. The app never writes to such a file, renames it or takes it away. What belongs to it
waits: connections, places, open tabs, and its place in novels. If the entry is put back from the version history in the meantime, that gets a file
of its own, such as `the-siege (2)--k3f9.md`. Only `project.json` and `timeline.json` have to be readable.

The app never shows connections that run in a circle: if one that comes back
would close a circle with those you made in the meantime, yours are shown, and the older one stays in the file.

### Two versions of one entry

A sync program (Dropbox, OneDrive, Syncthing) can leave two or more files for one entry, when it was changed on two
computers. A window then shows them beside each other before the project opens, with the dates and with what differs
marked: the words, or the title, tags, type, category and image.

- **Keep version 1 / 2** keeps that one. The others go to `.trash`.
- **Keep both** makes an entry of its own of the second version, with “(copy)” behind its title. The first one, which is
  the file under the app's own name, keeps its connections, its place and its place in novels.
- **Cancel** leaves the project closed. No file is changed before the last question is answered.

Files that say the same are no question: the extra one goes to `.trash` at the next save.

The app also looks before every save. If the file of an entry was changed by another program since the app last read or
wrote it, the same window comes up before anything is written over it. Both texts go to `.trash` before it asks.

A file name that differs only in capitals from the one the app gives it is the same file. A byte order mark, which some
programs put at the start of a text file, does no harm.

### The other files, changed on another computer

- **While the project is open**, another program can change `project.json`, `timeline.json` or the file of a novel. The app keeps its own
  version, without a question. Right before it writes over the file, it puts the other version in `.trash`, with “(in the file)” in its
  name, and a message says so. The message stays until *OK*. If that copy can't be made, the file is left alone and the save fails. Other
  tabs, another view or another zoom in `project.json` do not count.
- **When you open a project** with a second `project.json` or `timeline.json` in its folder, like
  `timeline.sync-conflict-20261226-101500-ABCDEFG.json` or `timeline - Copy.json`, a message names it at each opening. The app does not read,
  change or move that file. Connections, places of cards, calendars or tag types that are only in there do not show. To get the message away,
  move the file out of the folder. There is no message when it says the same as the file that is open.

### Projects from v1.0.1

They open with every date on the same day. Opening one and looking around in it changes no file. **After the first change, v1.0.1 can't open the
project any more.** Make a copy of the folder first if you still want to use that version.

### Projects from before v0.9

Every project from an older version opens. The old name of the app stands at the top of `project.json`,
`timeline.json` and each novel (`"format": "chronicle-project"`), and is read for good.

- Opening an older project and looking around in it changes no file. Which tabs are open, and where
  you were in a novel, is not kept until you change something.
- The first save after a change writes the new name in all of those files.
- **After that, v0.8 and older can't open the project any more.** Make a copy of the folder first if
  you still want to use an older version.

Entries that were copied in an older version can be pasted. The settings, the recent projects, the place
of the window and the words added to the dictionary are copied from the old settings folder
(`%APPDATA%\chronicle` on Windows) at the first start. That folder stays as it is.

## Code map

- `src/core/` — no UI: date tags, ordering rules, layout, file format, editing operations (all unit-tested)
- `src/core/cal/` — the calendar engine: rule counters, year structures and reforms, layers (weeks, eras, moons, …), checks, templates, several calendars and matching
- `src/ui/` — React interface: timeline canvas, inspector, app shell; `src/ui/calendar/` is the calendar editor
- `electron/` — the desktop shell: file access, dialogs, saving on close
- `scripts/e2e*.mjs` — end-to-end tests that drive the real app (`npm run e2e` runs all fourteen)
- `build/` — the logo, and the icon files and the picture of the installer made from it with `npm run icons`; and `installer.nsh`, what the installer for Windows does before it installs
- `scripts/licenses.mjs` — collects the license texts of the packages in the app, each time that it is packed
- `website/` — the web page and the guide on the web; the app does not use it

## License

Copyright (C) 2026 the author of Polychronicon

Polychronicon is under the [Sustainable Use License, version 1.0](LICENSE) (`SUL-1.0`).
The source is open to see and to change. In plain words:

- Everybody may use the app, and see and change its source, for themselves or inside their own business.
- Whoever passes it on, changed or not, does so free of charge and for non-commercial purposes, gives these terms along, and says clearly
  if it was changed.
- Nobody may sell it.
- There is no warranty.

The text in [LICENSE](LICENSE) is what counts, not this summary.

The author of Polychronicon is the licensor, and states: **Books and other texts that you write with Polychronicon are yours, and you may sell them. Nobody may sell Polychronicon itself.**

The app contains packages of others, which keep their own licenses. Their texts are in `LICENSES.packages.txt` beside the program, and those of Electron and
Chromium in `LICENSE.electron.txt` and `LICENSES.chromium.html`.
