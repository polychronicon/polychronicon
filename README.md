<h1 align="center"><img src="images/logo.svg" alt="Polychronicon" width="340"></h1>

Polychronicon is a desktop app for writing stories and building worlds. Everything you make has a place on a
timeline that can branch, and you write in the same app.

**Status: in development.** There is no release yet, and nothing to download. This repository holds only the
project's [web page](https://polychronicon.github.io/polychronicon/), not the app or its source code.

The [user guide](https://polychronicon.github.io/polychronicon/guide/) explains how the app works, chapter by chapter.

> [!IMPORTANT]
> **This project is developed entirely by AI.** See [How it is made](#how-it-is-made).

![The timeline of a sample world. After the scene "Mira finds the letter", the story splits into two paths that meet again. A panel on the right shows the details of that scene.](images/timeline.png)

## What it does

A project is made of *entries*. An entry can be a scene, a piece of history, a person or a place. It has a title, a
text and, if you like, a date. You see the same entries in three views: **Timeline**, **Write** and **Novel**.

This works in the current development version, 0.9:

- **Timeline.** Entries are cards, from early to late, with lines between what leads to what. A story can split into
  paths that meet again. A connection that would run backwards in time is refused, and the app says why. Entries
  without a date are fine too.
- **Writing.** Open up to four texts next to each other. There is formatting, highlighting in six colours, word
  counts, and a focus mode that shows only your text.
- **Novels.** Put scenes in the order in which you want to tell them, and read and write them as one text. The order
  of a novel is separate from the timeline, so a flashback can come later. A project can have several novels, with or
  without chapters.
- **Calendars.** Make calendars with your own months, weeks, leap years, eras, moons and festivals. A project can
  have several, and the app converts dates between them.
- **Links and tags.** Link words in a text to the entry they are about, and read that entry without leaving the page.
  Tags and categories keep entries in order.

![The novel view: a list of chapters and scenes on the left, the text of the scenes as one page in the middle.](images/novel.png)

## Your files

A project is an ordinary folder on your own computer. Each entry is a text file in Markdown, which other programs can
open too. The app saves after every change, unless you choose otherwise. Files of deleted entries move to a folder
inside the project instead of being erased. All text can be exported as one Markdown file.

You do not need an account, and the app itself has no AI features.

## What to expect at release

These parts are planned and do not exist yet. Plans can change, and it is not decided which of them will be in the
first release.

- **Version history:** automatic and named snapshots of your work, to compare and restore
- **Search and replace** in the whole project
- **Statistics** about your writing over time
- **Map notes:** a picture of a map, with pins that link to entries
- **More export options**

Further away: importing Markdown folders (from Obsidian, for example) and Notion exports, and calendars with
different day lengths.

**Systems**

| System | State |
|---|---|
| Windows | The app is developed for Windows first, and tested there. |
| macOS | Builds for Apple Silicon and Intel can be made, but the app has not been run on a real Mac yet. The builds are not signed with an Apple Developer ID, so macOS blocks them until you allow them by hand. |
| Linux | The app has been tested on Linux, but no Linux download is set up. |

**Known limits**

- The app is in English only.
- Spelling suggestions depend on the spellchecker of your system.
- All calendars in a project have the same day length, 24 hours by default.
- Novels far above 150,000 words have not been tested.

**Not announced yet:** the release date, the price, the licence, and whether the source code will be published.

## How it is made

An AI writes the code, the tests and the documentation: Claude, by Anthropic. A person decides what the app should do
and makes the choices about how it works.

The app is written in TypeScript. It uses Electron for the desktop program, React for the screens and TipTap for the
text editor. Automated tests check the rules behind the app, and also operate the real app the way a user would.
