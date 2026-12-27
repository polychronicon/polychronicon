# Version history

26 December 2026, on top of `d7f2fcf`. The author asked for version history, brought as far as
possible without questions. Exporting, from the same request: `2026-12-26-export.md`.

## Two larger choices, and why they stay open to change

1.  **How versions stand on the disk.** Each version says in its first line in which form it is written (`version`). So a later app can write another form,
    and still read these.
    *   **A, taken:** each different text once, and a small file for each version. Everything can be read in a text program, two
        computers with a sync program can both add versions, and it stays small.
    *   B: a whole copy of the project for each version. The easiest to use without the app. A project of 1,000 entries (5.4 MB) then takes about
        13 GB for a year of writing two hours on 200 days.
    *   C: one file that holds all versions. The smallest, but a sync program makes two files of it when two computers write, and one damaged
        place can cost all versions.
2.  **What happens to old versions.** The app removes none, so nothing is lost by choosing later. Removing them by itself needs a word from the author.
    *   **A, taken: keep all.** Measured with 1,000 entries and 700,000 words: 15 KB on the disk and 2 files for each version. Two hours of
        writing on 200 days a year is about 37 MB and 5,200 files a year. Four hours on 300 days is about 110 MB and 15,500 files.
    *   B: thin them out by itself. For example, all versions of the last 30 days, then one for each day, and after a year one for each week. Those
        with a name always stay. Less room and fewer files for a sync program, but some versions are gone for good.
    *   C: a limit in the settings, such as 500 MB, and the oldest go first.

## What there is

*   **Project ▾ → Version history…**: the versions on the left, and on the right what is different now, with both texts beside each other. Ticking
    and "Restore what is ticked", or "Restore the whole project…", which asks once. "Keep the present version…" gives one a name.
*   **Earlier versions…** in the menu of an entry (card, lists, tab): every different text that was kept of that entry.

| File | What it does |
|---|---|
| `src/core/versionFiles.ts` | The names and the text of the files in `.history`; how many words are gone; no access to the disk |
| `electron/history.ts` | Reads and writes them, for the five calls `history:…` in `main.ts` |
| `electron/files.ts` | `inside` and `atomicWrite`, taken out of `main.ts` so that both can use them |
| `src/core/recorder.ts` | When a version is kept. One `Recorder` for each open project, made in `swap` |
| `src/core/restore.ts` | What is different, and putting some or all of it back |
| `src/ui/History.tsx` | The window. The comparison is `SideBySide` from `Conflicts.tsx`, the same as for two versions of an entry |

## In the folder

```
.history/
  entries/the-gate--e1ab--0f3c5d….md             each different text once, with a sum of the text in its name
  novels/…  project--….json  timeline--….json
  lists/9a41….txt                                the names of all texts of a project, one on each line
  versions/2026-12-26T19-40-00-000Z--k3x9.txt    one version
```

A version is a line with when, why, a name if it has one, and its list; then `+ name` and `- name` for what is different from that list; then `end`.
A new list is made when a version is so different that it saves room.

*   Files are only added. The file of the version comes last, so it never names a text that is not written yet.
*   The sum shows whether a text or a list arrived whole, and `end` does so for a version. The first version after opening also looks at the size of
    the texts that are there, because a power cut can leave an empty file.
*   `project.json` is kept without the open view and the zoom (`forHistory`), so looking around makes no version.
*   One version is written at a time (`addVersion`), so the next one sees what this one wrote.
*   Two computers: the versions of both stand beside each other, in the order of their clocks.

## When a version is kept

| Why | What it holds |
|---|---|
| `start` | the project as it was opened, kept at the first save that changed something |
| `time` | the present, every 10 minutes while something changes |
| `before` | the project right before 50 words or more went away, at once or in small steps |
| `restore` | the present, before something is put back |
| `named` | the present, when the writer asks |

*   A text that moved to another entry is not gone. Names in the timeline and in novels count as words, so a list that is cleared is noticed.
*   A version that says the same as the last one is not written again, unless it gets a name.
*   No save waits for it. When it fails there is one message, and it is tried again after a minute, and once more before the app closes. The closing app
    waits for it 3 seconds at most. A version that is cut off then is not in the list, and does no harm.

## Measured

A made-up project of 1,000 entries, 700,000 words, 5.4 MB, on this computer.

| | |
|---|---|
| What a save waits for because of the history | 3 ms, 5 ms at the first save, 46 ms when 300 entries are deleted at once |
| Until "Saved" in the app, without and with a version | 45 to 54 ms, 47 to 49 ms; the first save, with the first version, 74 ms |
| The first version, in the background | 0.3 s |
| A later version, in the background | 14 ms; 16 ms after 800 versions |
| The list of 40 versions, and opening the oldest one | 0.07 s, 0.2 s |
| 400 versions of one entry of 2,000 words | 0.2 s |

Each version keeps the whole text of the entries that changed. The numbers for a year are for scenes of up to 1,500 words; with entries of 10,000 words it
is several times as much.

## Small choices

*   "Restore the whole project" asks once, because what was made since goes away. Other restores do not ask. The present is always kept first, and Ctrl+Z in
    the Timeline takes a restore back.
*   What the writer looks at does not come back: view, tabs, panels, zoom.
*   When only some things are ticked, what was made since stays. It is shown, but can't be ticked.
*   A deleted entry comes back with its connections, its place and its places in novels. The connection that was made in its stead goes, unless it has a note.
    A novel comes back with its deleted scenes, but the texts of its other scenes stay as they are.
*   A connection that the dates or the order do not allow now is left out, and the message counts those.
*   A calendar that was made later stays while a date is written in it.
*   A restored entry gets the present as its date of change, so a sync program sees that it is newer.
*   The window for one entry shows its different texts by the date in the text, not by version.
*   The settings are shown as lines with the words of the file.
*   Nothing in `.history` says on which computer or by whom a version was made. `e2e-history` checks this.
*   Times are those of this computer, in the same form as elsewhere in the app.
*   **Images are not in the history.** The app never deletes one from `assets`, so an entry that comes back finds its image.
*   Less than 50 words that are typed and taken away again within the same 10 minutes are not kept.
*   When an editor holds a text that it can't pass on, nothing is restored and no version gets a name, because that text would be missing.
*   When it has failed for long, the project as it was opened and the last four versions are still tried, not all.

## Tests

*   `src/core/history.test.ts` (21) with real folders, and `src/core/restore.test.ts` (11).
*   A new suite `e2e-history` (11 steps), stops in `e2e-layout` at 900 by 600 with very long names, and the part `history` of `docs/guide/check-guide.mjs`.
*   44 protections in the code were taken away one at a time, and a unit test noticed each. Five more in the window, with a build of its own for each, and
    `e2e-history` noticed those.
*   `e2e-visibility` and `e2e-sync` leave `.history` out where they count or search the files of a project, or an old text in there would pass for a
    saved one. That looking around writes nothing is still checked with it.
*   On the way the checks found: a version file that was cut off after its first line passed for a whole version (hence `end`), and after a small deletion
    the version "before" was of too early a moment.

## Repaired afterwards

A save that ended late, after "Don't Save", could make a first version in the project that was opened next. Repaired later the same day:
`2026-12-26-history-export-repairs.md`.

## Not checked

*   A real sync program, a network drive, a drive that is full (a file in the way of the folder stands for all of these), a real power cut.
*   A Mac. Two computers whose clocks differ much: their versions then stand in the wrong order, but none is lost.
*   A year of real writing. 800 versions were made, and the rest is calculated.
*   No test fails without `store.handOver()` in `openHistory`: a click on the menu already makes the editor pass its text on. It stays, because every
    command has it.
