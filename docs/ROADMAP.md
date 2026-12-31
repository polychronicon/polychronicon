# Roadmap

## M0 — timeline + file format (done, v0.1.0)
- Branching left-to-right timeline: cards with title, type and optional background image
- Drag-to-connect, with backwards links (by order or by date) blocked and explained
- Info dot on every connection: hover to read, click to write why entries are linked
- Central time axis that changes granularity with zoom (days → months → years → centuries)
- Compact scale (squeezes long empty stretches, labels them) and True scale
- Calendar engine: custom months, weekdays, eras, additive leap rules, multiple moons
- Typed tags (era / year / month / day place entries in time; any other type is free)
- Auto-arrange with a switch to manual placement, plus Re-arrange
- Undo/redo, autosave, save on close, deleted entries kept in .trash
- Project folder of plain files that round-trips losslessly; Markdown export

## v0.2 — timeline interactions (done)
- Right-click menus for canvas, cards and connections
- Copy / cut / paste / duplicate entries (with inner connections), across projects too
- Multi-select (Ctrl/Shift+click, Shift+drag box) to move or delete groups
- Per-card "Follow auto-arrange" switch; moving a card under auto-arrange pins it
- Axis alignment: top, middle, bottom
- Settings: create an entry by dropping a connection on empty space (right-click cancels the line); empty-space drag pans or selects

## M1 — writing view (done, v0.3)
- Rich-text editor (TipTap 3) for entry text, saved as lossless Markdown (self-checking; fuzz-tested)
- Timeline / Write views; open entries from the timeline into 1, 2 (side by side / stacked) or 4 resizable panes with tabs
- Entry list with search; drag entries and tabs between panes; same entry in two panes stays in sync
- Formatting bar, six highlight colours, links, scene breaks; editor right-click menu with spelling suggestions
- Focus mode (full screen, dim other paragraphs, typewriter scrolling); font, size and line-width settings
- Word counts: entry, selection, reading time, project total, this session

## v0.4 — organising (done)
- Entry right-click menu in the Write view (list and tabs), shared with timeline cards
- Categories: user categories, default grouping by era (inferred for undated entries); group by era/type/tag
- Autosave every change (default) or every 5/10/15/30 minutes; Ctrl+S / badge saves now
- Fix: cards that keep their own spot (moved, loose, hand-placed) no longer overlap when the axis is at the top or bottom

## v0.5 — calendars (done)
- Several calendars per project; the first is the main one, the others are matched to it by a date pair or a shared event; extra matches are checks
- Viewing calendar in the toolbar; ⇄ / Ctrl+Shift+C swaps back; dates converted everywhere (≈ when less precise than a day)
- Entries dated in any calendar, or in several at once (disagreements flagged); every date shown in all calendars
- Calendar kinds: solar, lunar by rule, lunar following a moon, lunisolar, festival-day calendars, running counts with day cycles, reformed calendars
- Calendar editor: templates, step-by-step builder, copy; sections for every option; live year grid; errors / warnings / facts; Done blocked while broken
- How calendars relate: drift between New Years, one year side by side, New Year table
- Project format v2 (older projects open and convert automatically)

## v0.5.1 — hiding cards (done)
- Per-entry “Show on timeline” tickbox, H shortcut and menu item; saved in the entry file
- Hidden entries in a chain are bridged with a dashed line so the order is kept
- Entry list beside the timeline: search, All / On timeline / Hidden filter, per-group show/hide all, click to find a card

## v0.6 — closing and macOS (done)
- Save / Don’t Save / Cancel when closing with unsaved changes (window, quit, close project); autosave can be switched off
- macOS: application menu (Edit roles so ⌘C/⌘V/⌘Z work in text, ⌘, settings, ⌘S, ⌘Q), app stays open without windows like Mac apps do, ⌘ shortcuts and labels, ⌘+click selection, pinch/⌘+scroll zoom
- Mac builds (Apple Silicon + Intel zip; dmg when built on a Mac); GitHub Actions workflow for signed-ad-hoc Mac and Windows builds
- Not yet run on a real Mac

## v0.7 — M2: linking, Bible and tags (done)
- Select text → right-click: link to a suggested entry (title or alias match), search for any entry, or create a new entry of any type from the selection
- Linked phrases saved as `[text](entry:ID)`; hover shows the entry's card; click pins it with live-editable title and text; Ctrl/⌘+click opens it beside
- Missing links marked; links between copied entries follow the copies on paste; Markdown export links to headings
- Tags can point at entries (suggested while typing; renames follow); “Point tags at matching entries”; “Linked from” in entry details
- Tag types: add, rename everywhere, merge, colour, reorder, delete (with or without their tags); built-in *alias* type
- Per-type setting for whether new entries start on the timeline (Bible off by default)
- Axis: stops counting time where undated cards begin before the first / after the last dated card (dashed, “undated”)
- Fix: focusing an off-screen card no longer scrolls the timeline canvas out of line with its axis

## v0.8 — novel view (done)
- Third view: chosen scenes as one continuous text, in their own order; each stays an entry and a file of its own, and scenes never merge
- Several novels per project (one file each in `novels/`), optional chapters, word counts per novel, chapter and scene
- New scenes while writing; split a scene at the cursor (the second half follows the first on the timeline, with the same date)
- Add scenes: one, several selected, or everything that follows an entry; the writer orders the paths of each branch or leaves them out
- One timeline order (connections first, then dates) for the entry lists, the Markdown export and adding scenes
- Several entries can be selected in the Write list; the toolbar wraps when the window is too narrow
- Safer saving: typed text is passed on before every save and before closing; emptied entries leave a copy in `.trash`
- Fix: text in very deeply nested lists and quotes, a line with only a line break, and "#" at the end of a heading survive reopening
- Fix: spelling suggestions appear in the right-click menu; undo in the Timeline no longer changes the open view
- Entry types are Scene, Lore and Map: “Bible” became part of Lore, and older projects are read that way

## v0.9 — the new name, and changes after the novel view (done)
- The app is called Polychronicon. It was called Chronicle up to v0.8; projects, copied entries and settings from then are read for good
- The logo: icon of the program and the window, and the full logo on the start screen
- Adding scenes: paths of a branch are put in order by dragging, starting by date; whole groups can be ticked
- Lists: Shift+click takes everything in between, and dragging moves all selected entries
- Each novel opens at the line that was left; a scene with a missing file keeps a grey row; a chapter title on the page has its own menu
- Undo and redo put the cursor or selection back
- The app remembers the size and place of its window
- One style for all scroll bars, and wrapping before scrolling sideways
- A date that is dropped and a paste that is not finished give a message
- Looking around (tabs, panels, another scene, fitting the scale at opening) is no unsaved change
- The connections and the hand placement of an entry are kept while its file is missing or empty
- The date fields never save the date of the entry that was shown before
- Two or more versions of one entry, from a sync or because its file changed while the project was open: the writer sees them beside each other and chooses, before anything is written
- `project.json`, `timeline.json` and novels that another program changed while the project was open are copied to `.trash` before the app writes over them, with a message
- A second `project.json` or `timeline.json`, from a sync, is named at each opening
- The app never closes by itself while something is not saved: it asks when a save takes longer than 8 seconds, and a text that can't be saved counts as a save that failed
- A file name that differs only in capitals, and a byte order mark at the start of a file, do no harm to an entry

## v1.0 — version history, exporting, and an installer (done)
- Exporting one entry, the selected entries, a novel, or everything: as a Word document, a web page, Markdown or plain text
- A Word document keeps the whole layout: headings, lists, quotes, highlights, and links between the entries in it; a chapter starts on a new page
- In Markdown, links to entries with the same title lead to each of them
- Version history: earlier versions of the whole project, kept by itself while writing and before a larger deletion, or with a name
- Version history: what is different now, with both texts beside each other
- Version history: putting back entries, novels, the timeline, the settings, or everything; the present is kept first
- “Don’t Save” drops exactly what was typed after the last save that was asked for, also when the drive is slow, and never cuts off a save that still runs. If that save fails, the project stays open once and says why
- While the question about saving is open, autosave waits for the answer
- A save that ends late changes nothing in the project that is open by then
- A project that takes long to open does not come in the place of another one that was opened meanwhile
- An installer for Windows, and the license texts of all packages in the packed app

## v1.0.1 — the installer asks first (done)
- The installer asks whether to install Polychronicon, and shows the license with a box to tick, before it writes anything
- The logo on the pages of the installer, and on those that remove the app
- Fix: the line “No dates yet” on an empty timeline is no longer cut off on the left, and wraps when the timeline is narrow

## v1.1 — placing cards, years that count on, and mistakes that are shown (done)
- Auto-arrange is off in every project until the writer turns it on; a card can stand off its date, with a sign and “Back to its date”
- Free placement: cards stand anywhere, with places of their own, and the line of years can be hidden
- Years count on; an era is a name for a part of them, can have an end, and shows as a strip along the line or a tint behind the cards
- Mistakes are shown and not refused: a sign with the reason, a list, and “This is meant”; a project opens without a damaged entry or novel
- Jump straight to a scale, such as months, years or centuries; the level is kept when the project is opened again
- Compact, True scale and Room for the lines are three views, and the chosen one stays; placement, scale and axis are in one View menu
- Compact: cards that don’t fit at their dates stand side by side, with faint lines to their dates; a jump puts no card out of sight at the top or bottom
- Dragging the point of a connection onto a card puts that card in the middle of it
- A line that is dropped on an empty spot makes a new card, on as standard; what is typed in the box of a new card is its title
- Cards without a date and a connection stand side by side before the first date
- Cleaner lines between connected cards, also round a card that stands between them; auto-arrange places cards by fixed rules
- The middle mouse button drags sideways only, unless the cards don’t fit the height
- Fix: zooming quickly no longer ends at the wrong place; cards far from the first date are drawn right at a close zoom
- Closing asks first when the calendar editor has changes that are not confirmed; a restored entry brings back the calendar of its date
- Project format v3: older projects open as they are, and after the first change 1.0.1 and older can’t open them

## M3 — search, stats, maps
- Project-wide search & replace
- Writing stats over time
- Map notes: an image with pins linked to entries (kept simple; not a map editor)

## Backlog
- Import compatibility: bring in existing Markdown folders (e.g. Obsidian) and Notion exports

## Known limits
- All calendars share the same day length (24 hours by default); different day lengths per calendar are planned for later
- Moons belong to a calendar: two calendars that watch the same moon each describe it (the sample world shows how to keep them in step)
- Spelling suggestions depend on the operating system's spellchecker (untested on Windows so far)
- Built and tested on Windows and Linux in Electron; not yet run on a real Mac
