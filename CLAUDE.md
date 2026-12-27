# Polychronicon

A writing app around a timeline: Electron, TypeScript, React, TipTap. Up to version 0.8 it was called Chronicle; finished
documents still have that name. "The author" is the author of Polychronicon, who decides what the app does; "the writer" is
anyone who uses it. This file is loaded in every chat.

## What to read

1.  `docs/INDEX.md`, once at the start. It names every decision, past problem and open point, and where the full text is.
2.  Then only the sections that the index names for what you will change. Do not read the handover or the design in
    full. This replaces "Start here" in the handover.
3.  Search the code first. Read a whole file only if you change it in several places. One exception: before a change to
    saving or to commands, read `src/ui/useProject.ts` and `src/ui/App.tsx` in full.

A brief for another chat says the same, and never "read in full":

> Read `docs/INDEX.md`, then only the sections it names for what you will change. Search the code first; read a whole file
> only if you change it in several places. When you finish, add your lines to the index in the same commit.

## Before you change something, look it up in the index

| You change | Heading in the index |
|---|---|
| Saving, undo, autosave, closing, any command (`useProject.ts`, `App.tsx`) | Saving and commands |
| The novel view (`NovelEditor.tsx`, `NovelView.tsx`, `novelPlugins.ts`), or a way into or out of a view | Novel view |
| Editing across scenes, the page sync (`novelDoc.ts`, `novelSync.ts`) | Rules of the page |
| Novel files, splitting, timeline order, adding scenes (`novel.ts`, `order.ts`, `AddScenes.tsx`) | Novels, order and splitting |
| How text is saved, new formatting, word counts (`markdown.ts`, `editorSchema.ts`) | Text as Markdown |
| Links, cards, right-click menus, spelling, details panel (`editor/`, `Inspector.tsx`) | Links, menus and details panel |
| The timeline, calendars, dates (`Timeline.tsx`, `core/cal/`) | Timeline and calendars |
| A test that opens the app (`scripts/e2e*.mjs`), or a test with random numbers | Tests |
| Packaging, version, README, user guide | Releases and documentation |
| What the app does, or a new feature | Decisions by the author |

If something looks odd, read "Signs" in the index before you look for the cause.

## Every new issue gets a new chat

A rule of 26 December 2026, for the main chat:

*   Whenever possible, every new issue that must be addressed gets a new chat of its own. Start it immediately, and let it
    wait until it is safe to start the work.
*   Every issue that *can* be a new chat must be one. Issues may only be grouped when they are closely related and need the
    context of an existing chat.
*   Why: a chat that is used again carries all of its earlier context along.

How: start all of them in the turn that answers the author's message. The app refuses a new chat in a turn that an automatic
notice began. The brief of a chat that has to wait says what it waits for, and that it answers with one line and does nothing
else until the main chat writes that it can start. An issue that comes up in an automatic turn gets a card that the author can click.

## Rules that nothing warns you about

*   Never make the scope smaller by yourself. Show the author the limit and the options.
*   A question is a question: answer it, and build nothing.
*   For a large feature, give options and a few numbered questions first. Build small, clear requests straight away.
*   Replies are plain and to the point, and say what was not verified. A fact from research needs a source.
*   Keep to Polychronicon: no code, formats or names from other projects.
*   The project uses npm and Vite.
*   Do not run prettier. Keep each file's own style.
*   Do not push or publish without a word from the author. Commit with
    `git -c user.name=Claude -c user.email=noreply@anthropic.com commit`, and leave the settings of Git alone.
*   This is a public project. Nothing about a person goes into a file or a commit message: no names, no words quoted from the
    author, no paths or names of a computer, no times that say when somebody was at work.
*   Unit tests: `npm test`. Never `vitest run` without `--dir src`: that counts the tests of other chats' folders too.
*   Window tests: `npm run build`, then `bash docs/handover/run-suites.sh <suites>`, with all suites in one call. It
    runs three at once, and its last line names every suite that failed.
*   Test windows may never take the focus, and never appear on the main (largest) screen. Before you start a suite or a
    script that opens the app, check that your branch and your build have `electron/outOfSight.ts`, which takes care of it.
*   Tests may overwrite the clipboard without asking. Run `e2e-interactions` only once at a time.
*   A new check must fail once on the code without the change. To prove it, break one protection at a time.
*   Do not work around a surprise in a test. It can be a fault in the app.
