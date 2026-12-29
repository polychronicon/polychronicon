# Years and eras

*   **Author:** The author of Polychronicon
*   **Status:** Approved
*   **Date:** 2026-12-29

--------------------------------------------------------------------------------

## Overview

Polychronicon is a writing app around a timeline. A project has one or more calendars, and a calendar can have eras, such
as "Age of Men". Up to version 1.0.1, the era decides which year number the writer sees, so the numbers on the timeline
start again at every era. This design makes one count of years the main one. It never starts again. Eras become names on top of
it: they can end or overlap, and some years can have none.

It covers points 2 and 3 of `docs/UPCOMING.md`, for the version after 1.0.1. That file lists thirteen changes, and other "points" in this text are numbers in it.

## Terms

| Term | Meaning |
|---|---|
| Entry, card | An entry is one item in a project, saved as one Markdown file. Its card is how it is drawn on the timeline. |
| Overall year | A year in the count that never starts again. This is the number the writer sees and types. |
| Era year | A year counted inside an era, such as 412 AM. AM is the short name of the Age of Men. |
| Automatic era | The era that runs on the first day of a date. If several run, the one that started last. |
| Own year | The number the app calculates with. It always has a year 0. "Years before year 1" shows how it relates to the overall year. |
| Year 0 | A calendar can have a year 0 or not. Without one, the year before year 1 is 1 BC, or whatever the writer calls it. |
| In use | A calendar can be marked as in use from or until a date. Outside that time it shows no dates. |
| Compact scale | A view of the timeline that shortens long times without entries. A label such as "≈ 1,200 years" says how much was left out. |
| Line of years | The line on the timeline with the year numbers. |
| Viewing calendar | The calendar in which the timeline and the cards show their dates. |
| Tag | A line in an entry's file with a type and a value. A date is saved as tags of the types era, year, month and day. |

## How it works now

*   Every calendar already has a count that never starts again, the own year. The app places every date with it. The writer
    meets it in the calendar settings, for example where an era "starts at the start of year …", and in leap rules and named years.
*   Everywhere else the app shows the era year: on the line of years, on cards and in lists. Without an era, it shows the
    own year. In a calendar without a year 0, it then shows "1 BC" for own year 0, "2 BC" for own year -1, and so on.
*   In the example project, the Age of Embers starts in own year -3000 and the Age of Men in own year 0. So 412 AM is own
    year 411.
*   An era has a start and no end. It lasts until the next one starts. Only the years before the first era have none.
*   An era counts up or down. It can start in the middle of a year. Its number changes at New Year or on its anniversary. An
    era that counts down needs an era after it.
*   A date is saved as it was typed: the era and the era year. A year without an era is read as an own year.
*   "5 BC" is saved in the same way, with "BC" in the place of the era. The writer can choose another word for "BC" in the settings.
*   There is one exception to reading a year without an era. In a calendar without a year 0 and without eras, a typed -5 is the fifth year before year 1. Once
    that calendar has an era, the same -5 is read one year earlier. So adding an era moves such dates in 1.0.1.
*   The settings of an era say which number its first year has (or its last year, when it counts down). In the code this is `firstYear`.
*   Lists group entries by the era in which their date falls.
*   A project is a folder with `project.json` (settings and calendars), `timeline.json` (connections and places) and a file for each entry.
*   Exported books have no dates in them.

## The Problem

*   The numbers start again at each era, so the line of years does not show how far apart two events are.
*   Adding an era to a calendar changes the year numbers that were there, and in one case it moves dates.
*   An era can't end before the next begins, and no era can run inside another. So a war of ten years can't be an era inside a long age.

## Goals

1.  The line of years shows overall years, which never start again.
2.  Adding, changing or removing an era never moves a date and never changes an overall year.
3.  The writer chooses, for each calendar, which year is year 1.
4.  The writer chooses where eras show: as a strip along the line of years, as a tint behind the cards, beside the year in a
    date, or any of these together.
5.  An era ends when the next begins, on a date, or not at all. Eras can overlap, and there can be years without one.
6.  Every date in a project from version 1.0.1 stays on the same day.

## Non-Goals

*   Jumping to a scale of months, years or centuries (point 5). This design only prepares the line of years for it.
*   Showing mistakes instead of refusing them everywhere in the app (point 12). This design only says which mistakes with
    eras there are, and what each message says.
*   Two calendars on the line of years at once.
*   Eras in a calendar that is a running count of days without years. It has none in 1.0.1 either.

## What the writer sees

### The line of years

It shows overall years at round numbers: 3300, 3400, 3500. At first a strip runs along it, with the name of each era from its
start to its end:

```text
              | Great War |
              +-----------+
| Age of Men                                |
+-------------------------------------------+
--|------|------|------|------|------|------|-
 3080   3090   3100   3110   3120   3130   3140
```

*   The name stays in view while the writer scrolls through a long era. When an era is too narrow for its name, the short name
    shows. When that does not fit either, the name shows when the pointer is on the strip.
*   Eras that overlap get strips above each other. A time without an era is an empty stretch.
*   The tint gives the whole height of the timeline a soft colour for as long as the era runs. The strip has the same colour.
    Where eras overlap, the tint is that of the era that started last.
*   Each new era gets a colour of its own, which it keeps, and the writer can change it.

### Dates on cards and in lists

Each calendar shows its dates in one of three ways:

| Eras in dates | Example |
|---|---|
| No (at first) | 14 Highsun 3412 |
| With the era year | 14 Highsun 3412 (412 AM) |
| With the name | 14 Highsun 3412, Age of Men |

### Typing a date

The writer types the overall year and chooses the era. The matching era year appears beside it:

```text
Year  [3412]  = 412 AM        Era  [Age of Men  v]
Month [Highsun v]             Day  [14]
```

*   Until the writer chooses an era, the list says "By date" and names the automatic era, or "no era". The writer can choose another, and go back to "By date". For
    an entry during the Great War, they can choose "Age of Men" instead.
*   The chosen era is the one shown in the date, and the one under which lists group the entry. It never moves the entry.
*   When the chosen era does not run on that date, the date stays as typed, and a message says: "The Great War ended in 3110."
*   In a calendar without a year 0, a year before year 1 can be typed as "5 BC" or as -5. "BC" is whatever the calendar
    calls those years.
*   A date from version 1.0.1 shows in the same fields: "412, Age of Men" becomes year 411 (or 3412, once year 1 is
    chosen) with "= 412 AM" beside it. The era that such a date names counts as chosen. Its file does not change until the writer changes the date.

### The calendar settings, "Years & eras"

For the calendar:

*   **Year 1 is:** the first year of an era that the writer picks, or a year that the writer types, by the numbers shown now. Until it is set,
    those numbers stay. Changing it changes the numbers on screen, never the day of a date. All years in the settings are overall
    years too, so the same year has the same number everywhere.
*   **Show eras:** strip along the line, tint behind the cards, and in dates (no, era year, or name).
*   **There can be years without an era:** on at first. When it is off, each stretch without an era is shown as a mistake: in
    the settings ("Years 3111 to 3119 have no era"), hatched in the strip, and beside a date that falls in it. Nothing is refused. The
    years before the first era are never a mistake.

For each era, in addition to the settings it has:

*   **Ends:** when the next era begins, on a date, or not at all. The first choice also shows what that means: "Ends in 3099, when
    the Great War begins".
*   **Year [1] of this era is overall year [3001].** The writer can fill in any pair that is known, such as "year 412 is
    overall year 3412". The settings then show the same fact for the era's first year. This replaces "Its first year is numbered". It changes the era year only, not
    when the era starts.
*   **Colour** of the strip and tint.

### Lists grouped by era

Lists stay grouped by era at first. An era is no longer the way of counting, but it is still a useful way to sort entries.
Entries in years between eras go under "Without an era", before "Undated". Those before the first era stay under "Before the
first era".

### Exports

Nothing changes, because exported books have no dates in them.

## What the author decided during the design

*   The writer picks year 1. Until then the count stays as it is.
*   Dates can show the era year or the name of the era. Each calendar has its own choice.
*   Eras show on the timeline as a strip, a tint, or both.
*   Several eras can run at the same time.
*   At first, only the strip shows.
*   The writer types the overall year and chooses the era. The era year beside it follows from the calendar settings.

## Choices made in this design

These follow from the decisions. The author approved them with the first part of this design:

1.  An era can also "not end at all". Without that, the Great War would end the Age of Men, because an era ends when the next begins
    unless the writer says otherwise.
2.  Lists stay grouped by era at first.
3.  Correcting the start of an era no longer moves the dates that were written in it. In 1.0.1 it does.
4.  Renaming an era renames it in the dates too. In 1.0.1, such dates can't be read any more, and their entries count as undated.
5.  In the example project, year 1 is the first year of the Age of Embers, so that it shows no minus years.

## Open Questions

None at the moment.

## Critical User Journeys (CUJs)

### CUJ 1: A project from version 1.0.1

*   **Given**: a project with the Age of Embers and the Age of Men, and a card dated 14 Highsun 412 AM.
*   **When**: the writer opens it in the new version.
*   **Then**: the card stands on the same day and shows 14 Highsun 411. The line counts on through both eras, with a strip for each.
    No file changes by opening.

### CUJ 2: Choosing year 1

*   **Given**: the same project.
*   **When**: the writer sets year 1 to the first year of the Age of Embers.
*   **Then**: the card shows 14 Highsun 3412, and the first year of the Age of Men is 3001. No card moves, and no entry's file changes.

### CUJ 3: A war inside an age

*   **Given**: the Age of Men, set to not end, and an entry in 3105.
*   **When**: the writer adds the Great War, from 3100 up to and including 3110.
*   **Then**: the strip shows the war above the age. The entry keeps its day and its year. If no era was chosen for it, it is now under
    Great War in the list, and the writer can choose Age of Men. If its date names the Age of Men, it stays there.

### CUJ 4: Years without an era

*   **Given**: an era that ends in 3110 and another that starts in 3120.
*   **When**: the writer turns off "There can be years without an era".
*   **Then**: the settings say that the years 3111 to 3119 have no era, and the strip is hatched there. All dates stay.

## Technical Plan (Architecture)

### The idea

The own year stays the only thing the app calculates with. It is what `CalendarEngine` in `src/core/cal/engine.ts` already
uses for months, leap rules and days. Two layers go on top of it, and both only change what is shown:

```text
 entry file            engine                       screen
 year: "411"   --->    own year 411   --year 1-->   overall year 3412   (line, cards, fields, settings)
 era: Age of Men         |
                         +------------era------->   era year 412 AM     (beside the year, never on the line)
```

Because files hold no overall years, choosing another year 1 changes `project.json` and no entry.

### What is saved

**A date.** The year tag holds the own year, as version 1.0.1 writes a year without an era. There is one exception, for years before year 1, shown in
"Years before year 1". The tag can also name the chosen era. One pair of functions
translates between the file and the own year, and everything that reads or writes a date uses it.

```yaml
tags:
  - type: year
    value: "411"
    era: Age of Men
```

*   `era` is a new, optional field of the year tag. It is saved only when the writer has chosen an era.
*   The form of version 1.0.1, an `era` tag and a `year` tag with the era year, is still read, with the same result. Opening a
    project does not rewrite it. When the writer changes anything in the date, also
    only the era, the whole date is saved in the new form, with the same own year, month and day. So a date never mixes the two forms, and a year tag without `era` always means "By date".
*   Choosing an era never moves an entry. To keep that true, one rare kind of date is saved with a month and a day that the writer did not type: a date with only a year, from 1.0.1, in an era that runs from
    anniversary to anniversary. It stands on the anniversary, so that day is written when only its era is changed.
*   The name of the era is saved and not its id, as in 1.0.1, so that a file can be read without the app, and a copied entry finds
    the era with the same name in another project.

**A calendar.** `CalendarDef` gets these optional fields. A field that has its default value is not written, so a project that uses none of
them keeps exactly the files it has:

| Field | Meaning | Without it |
|---|---|---|
| `yearOne` | the own year that is overall year 1 | 1 |
| `eraStrip`, `eraTint` | where eras show on the timeline | strip on, tint off |
| `eraInDates` | `'year'` or `'name'` | not shown |
| `eraGaps` | `false`: years without an era are a mistake | allowed |
| `erasAtFirst` | the eras by which the saved dates are read, see "Dates do not depend on eras" | the eras of the calendar. It is written whenever it is there, also when it is empty |

`Era` gets these:

| Field | Meaning | Without it |
|---|---|---|
| `end` | the last day (year, and optionally month and day; a year alone means the last day of that year, a year and month the last day of that month; the year is an own year), or `'never'` | ends when the next era begins |
| `color` | colour of the strip and tint; a new era gets one at once | for eras from 1.0.1: one from a fixed row of colours, by its place in the list |

### Projects from 1.0.1, and going back to it

*   A project from 1.0.1 has none of the new fields. Every date in it is read by the same rules as before, so it stays on its day.
*   The format version, `FORMAT_VERSION` in `src/core/model.ts`, goes from 2 to 3, once for all thirteen points of `docs/UPCOMING.md`. Version 1.0.1 then refuses the project with the message
    it already has: "This project was saved by a newer version of the app."
*   A project gets version 3 with its first real change, and not by being opened. Version 1.0.1 compares the files with how it would write them, and saves at once when they
    differ. In the new version, a project with a lower version is an exception, as a project under the app's old name already is in 1.0.1.
*   What counts as a real change is also as it is for a project under the old name: everything that the writer changes, also the zoom of the timeline. Which panels, tabs or
    groups are open does not count. When two versions of an entry are found while opening and the writer chooses one, that counts too.

### Dates do not depend on eras

In 1.0.1, the day of two kinds of saved dates depends on the eras of the calendar: "412, Age of Men", and a minus year in a calendar without a
year 0. If an era changes, such a date moves.

*   The first change of the eras: when the writer changes the eras of a calendar that was in the project already, and `erasAtFirst` is not there yet, the app keeps the eras from before the change in
    `erasAtFirst`. That is an empty list if there were none. It does not matter whether any entry has a date at that moment, because one can still come from the
    version history or from a sync program. A change means any field of an era that 1.0.1 knows, or an era that is added or removed.
*   From then on, all saved dates in that calendar are read by `erasAtFirst`, exactly as 1.0.1 would read them. The eras that the writer sees decide only what is
    shown. Later changes do not touch `erasAtFirst`.
*   Setting only an `end` or a colour is not a change of this kind, because 1.0.1 does not know them. Reading a saved date never looks at `end`.
*   So no year, month or day in an entry is rewritten when eras change. An entry that is put back from the version history, or that a sync program brings late, also lands
    on its own day.
*   The era that an old-form date names is looked up in `erasAtFirst` and counts as chosen. The list that the writer sees has the same era with the same id, so a new name
    shows there and in the date. When the era was removed, the date shows the automatic era.
*   "BC" in the place of the era is no era. "5 BC" in the old form is own year -4, in every calendar, and has no chosen era. It shows as an overall year like any other date: "5 BC" as long as
    year 1 is not chosen, and 2997 when year 1 is own year -3000. When the writer changes the word "BC", such dates are written in the new form, because they could not be read any more otherwise.

### Dates that come from elsewhere

**Copy and paste.** The calendar in another project can read years in another way. So a copied date carries its own year along, for each calendar in which it is written. When it is pasted, the tags stay as they are if the calendar there
reads the same own year from them. If not, the date is written in the new form for that calendar, with the same own year and the same chosen era. So 1 BC stays 1 BC, and "412 AM" keeps its overall
count, also in a project whose eras differ. A copy made in 1.0.1 has no own year, and is pasted
as in 1.0.1. The same holds for a date that could not be read, and for one whose calendar is not in the other project.

**Version history.** When the writer puts back old calendar settings, the present `erasAtFirst` stays. If there is none yet and the eras differ, that counts as the first change of the eras. An old
entry needs nothing special, because `erasAtFirst` reads it as before. When a whole project is put back, its settings and entries come from the same moment and fit together.

### Years before year 1

In a calendar with a year 0, the overall years go 2, 1, 0, -1. Without one they go 2, 1, 1 BC, 2 BC. This follows the overall count, so it also holds
when the writer has chosen another year 1. The own year always has a 0. An example without a year 0, with year 1 not chosen:

| Shown | Own year | In the file, read without eras | In the file, read with eras |
|---|---|---|---|
| 2 | 2 | 2 | 2 |
| 1 | 1 | 1 | 1 |
| 1 BC | 0 | -1 | 0 |
| 2 BC | -1 | -2 | -1 |

The last two columns are the two ways in which 1.0.1 reads such a year. Which one holds for a calendar follows from `erasAtFirst`, or from its eras as long as
`erasAtFirst` is not there. So it never changes, whatever the writer does with the eras later. In a calendar with a year 0, the file always holds the own year.

### When eras run

The engine works out one range for each era: its first day and its last day.

*   With a date as `end`: up to and including that day. With `'never'`: no last day. Without either: the day before the first later start of any
    other era, or no last day when there is none.
*   All eras that run on a day are known. The automatic era is the one that started last. When two started on the same day, it is the
    one lower in the list. Version 1.0.1 refuses two eras with the same start; now that is allowed, because a reign can begin together with an age. Neither ends the other.
*   An era that counts down ends its count in the year of its last day. For eras without `end` that is the same year as in 1.0.1. If it has no
    last day, it can't be counted, and the settings say so, as in 1.0.1.
*   The pair "year 412 of this era is overall year 3412" is not saved as such. It is turned into `firstYear`. The
    settings then show the same fact as "year 1 of this era is overall year 3001". For an era that counts down, they give its last year.

### The era of an entry

The era of an entry is the chosen one, or else the automatic era on the first day of its date. A card shows only one era,
and it stands on the first day of its date. A date with only a year or a month covers a stretch of
days. A chosen era fits such a date when it runs on at least one of those days, so "3100, Great War" is no mistake when the war began in March.
The era year is that of the first of those days.

When the chosen era does not fit, the date stands, the era stays chosen, and the message names its start or its end. There is no era year then: the field shows the message in the place of
"= 412 AM", a date on a card shows only the name, as in "3115 (Great War)", and `{y}` is the overall year.

Changing the chosen era never moves an entry. When a year tag names an era that the calendar does not have, for example after it was removed, the automatic era is used.
The name stays in the file, and the date fields say: "There is no era called Great War." When two eras have the same name, the one that runs on that date is meant, and the
settings warn about it.

Lists use the chosen era only when the date is written in the viewing calendar. In another calendar, they use the automatic era.
An undated entry goes under the era of the entry it is connected to, as in 1.0.1, also when that era was chosen. Two eras with the same name share one group.

### Changing the calendar settings

`applyCalendars` in `src/core/cal/projectOps.ts` puts changed settings into the project. It gets two more steps:

1.  It fills `erasAtFirst` at the first change of the eras, and writes old "BC" dates anew when that word changes, as described above.
2.  An era that has the same id and another name keeps its id and gets a new name in the year tags that chose it. All names are replaced in one go, so two eras can swap names. An old version of an entry that comes back later still has the old
    name. Its day is right, and it falls back to the automatic era.

Changes to months, leap rules and the year 0 still move dates as they do in 1.0.1.

### The line of years

`generateTicks` in `src/core/cal/ticks.ts` puts its marks at round own years in 1.0.1. It will put them at round overall years, and write only
overall years. Two functions of the engine translate between the two, and no other code converts between them:

*   `overallOf(ownYear)` gives own year - `yearOne` + 1, and `ownOf(overallYear)` goes the other way. These numbers always have a 0. Only labels and fields know the rule for the year 0: without
    one, overall year 0 is written as "1 BC" and -4 as "5 BC". With one, they are 0 and -4.
*   A `TickScale` is still a unit and a step, such as year and 100. Jumping to a scale (point 5) only has to choose a
    `TickScale` and a zoom. This design decides the marks and numbers for each scale, also for steps like 25 years.

### Strip and tint

*   A new function gives the stretches to draw: era, first day, last day and row. Eras that overlap get different rows. The number of rows
    comes from the whole calendar and not from the part in view, so the height does not jump while scrolling.
*   The strip is on the side of the line that has no numbers: below it when the line is at the top or in the middle, above it when the line is at
    the bottom. It leaves room for the label of a shortened stretch, such as "≈ 1,200 years".
*   A row is 16 pixels high at every zoom, like the numbers. The room beside the line, `axisHalf` in `src/ui/App.tsx`, is at least 40 pixels in 1.0.1. With the strip on, it is 36 + 16 × the number of
    rows: 22 for the band with the numbers, 14 for the label of a shortened stretch, and the rows. So no card covers the strip. One row costs about 10 pixels above and below the line.
*   The tint is drawn first, below cards and lines, at a tenth of the full strength of the colour.
*   There are eight colours, soft enough for the dark background. A new era gets the first one that no other era in the calendar has, and after eight they start again.
*   Like the numbers, both stop where the undated cards begin, and outside the time that the calendar is in use.

### Date formats

A calendar can have its own date formats, with placeholders. `{Y}` becomes the overall year, with the era beside it if eras show in dates. `{y}`, `{E}` and `{e}`
stay the era year, name and short name, so a format that the writer made with them still shows what it asks for. When the date has no era, `{y}` is the overall year.
Without an own format, "3412 (412 AM)" and "3412, Age of Men" stand where the year stands.

## Risks and limits

*   **An old date with only a year, in an era that runs from anniversary to anniversary**, such as "year 3 of the reign", stands on the anniversary. When the writer types another year, it
    goes to the start of that year, like every date with only a year. Accepted: the writer moves it then.
*   **Going back to 1.0.1** is refused after the first change. Accepted: otherwise 1.0.1 would drop the ends of eras without a word.
*   **A calendar keeps a second list of eras** that the writer never sees. Accepted: that is the price for dates that never move.
*   **Turning the year 0 on or off** still moves dates before year 1, as in 1.0.1. Accepted: it changes the calendar itself, and the settings already say when dates no longer fit.
*   **An old version with the old word for "BC"**, put back after the writer changed that word, can't be read, as in 1.0.1. Accepted: it is rare, and the message says which word is unknown.
*   **A file edited by hand** holds a year that differs from the number on screen when the writer has chosen another year 1. `docs/CALENDARS.md` will say so.
*   **A new era cuts off an era that has no end of its own.** For an era that counts down, that changes its era years too. The settings show at once when such an era ends, and why.
*   **Many overlapping eras** take height: five rows cost about 75 pixels above and below the line. The writer can turn off the strip.
*   **Damaged settings in a file**: an `end`, `color` or `erasAtFirst` that can't be read is left out, like other settings now. A colour is only used when it is a plain colour code. There are
    no other concerns about security: nothing leaves the computer, and nothing new is opened.

## Alternatives Considered

### Alternative A: Save the overall year in the files

*   **Pros**: the number in the file is the number on screen.
*   **Cons**: choosing another year 1 rewrites every dated entry. An old version of one entry that is put back would then land in the wrong year.
*   **Reason for Rejection**: a setting about numbers must not touch texts.

### Alternative B: Keep saving the era and the era year

*   **Pros**: no new form, and 1.0.1 reads every date.
*   **Cons**: a date depends on its era. Correcting or removing the era moves it.
*   **Reason for Rejection**: it does not meet goal 2.

### Alternative C: Convert all old dates when a project opens

*   **Pros**: one form in all files.
*   **Cons**: opening a project changes many files, and the versions in the history keep the old form, so both forms must be read anyway.
*   **Reason for Rejection**: more risk, and nothing gets simpler.

### Alternative D: Rewrite the dates that an era change would move

*   **Pros**: no second list of eras.
*   **Cons**: it needs every entry at hand. One that is put back from the history or comes in late is read by the changed eras and lands in another year.
*   **Reason for Rejection**: it does not meet goal 2.

### Alternative E: Save the chosen era as a tag of its own type

*   **Pros**: it passes through the code that copies tags without changes there.
*   **Cons**: the name of that type can already be one of the writer's own tag types, and their tags would then be read as dates.
*   **Reason for Rejection**: a clash of names would turn a writer's tags into dates. A new field only has to be added in the five places that copy or compare tags: `format.ts`,
    `projectOps.ts`, `clipboard.ts`, `conflicts.ts` and `DateEditor.tsx`.

### Alternative F: Let 1.0.1 open projects that use nothing new

*   **Pros**: nobody has to update to open such a project.
*   **Cons**: rules are needed for which setting raises the version, and 1.0.1 drops the other new settings without a word.
*   **Reason for Rejection**: Rejected by author: one version number for all changes is simpler, and nothing gets lost.

### Alternative G: Keep the count that exists, without a choice of year 1

*   **Pros**: nothing to set or explain.
*   **Cons**: earlier ages get minus years.
*   **Reason for Rejection**: Rejected by author: minus years for a whole age are hard to read, and one setting solves it.

### Alternative H: One era at a time

*   **Pros**: one strip, one era per date, no rows.
*   **Cons**: a war or a reign cuts an age in two.
*   **Reason for Rejection**: Rejected by author: a war inside an age has to be possible without cutting the age.

### Alternative I: Type the year inside the era

*   **Pros**: whoever thinks in reigns types what they know.
*   **Cons**: the same day can be written in two ways.
*   **Reason for Rejection**: Rejected by author: one way to type a year is clearer, and the era year is shown beside it.

## Non-Functional Requirements

*   **Speed**: ranges are worked out once per calendar, when the engine is made. Drawing looks only at eras in view.
*   **Safety of dates**: see the first tests in the verification plan. They compare every date with 1.0.1.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Building starts after approval. `Timeline.tsx`, `App.tsx` and `DateEditor.tsx` are also
changed by other points.

It is built in five steps, and the unit tests pass after each one:

1.  Data, engine, and reading and writing files (items 1, 2, 5 to 11). The days of dates from 1.0.1 are recorded before anything else changes.
2.  Changing eras, pasting, comparing and putting back (items 12 to 14).
3.  Labels, line of years, lists, date fields and settings (items 3, 15 to 18).
4.  Strip and tint (items 4 and 19).
5.  Documentation and all window suites (items 20 and 21).

### Target Files to Create/Modify

#### 1. `src/core/cal/types.ts` (Modify)

*   The new fields of `CalendarDef` and `Era`, as in "What is saved".

#### 2. `src/core/cal/engine.ts` (Modify)

*   `overallOf`, `ownOf`, and `overallLabel(ownYear)`, which adds the year 0 rule, the word for years before 1, Roman numerals and year names.
*   `eraRanges`: era, first day and last day, in the order in which they start. `eraAt(day)` gives the running era that started last.  `runsIn(era, from, to)` says whether an era runs on one of those days.
*   `gaps(from, to)`: the stretches without an era that are a mistake. Strip, checks and date fields all use it.
*   The last year of an era that counts down comes from its range.
*   `eraYearLabel(era, date)`: "412 AM" or "AM 412".
*   `yearLabel` and `yearLabelOfYear` give the overall year, with the era beside it if `eraInDates` says so. `format` and the placeholders accept the
    chosen era, and an option to leave eras out.
*   `readerOf(def)`: a second engine that reads saved dates as 1.0.1 does. It is compiled from the calendar with `erasAtFirst` in the place of `eras` (or with `eras` when `erasAtFirst` is not there), without any
    `end`, and is kept in a `WeakMap` like `compile`. `absoluteYear` and the last year of an era that counts down are asked of this engine for old-form dates.

#### 3. `src/core/cal/ticks.ts` (Modify)

*   Marks at round overall years. In a calendar without a year 0, the mark for 0 stands at year 1. All labels without eras.

#### 4. `src/core/cal/eraSpans.ts` (Create)

*   `eraSpans(engine, from, to)`: takes `eraRanges` and `gaps` from the engine and only adds the row. `eraRows(engine)`: the number of rows of
    the whole calendar.

#### 5. `src/core/cal/checks.ts` (Modify)

*   New warnings: an era that ends before it starts, and each stretch without an era when that is not allowed. The writer can still close the settings with "Done".
*   The error for two eras with the same start goes. The error for an era that counts down stays only when it has no last day.
*   Messages that name a year, such as "for example in year 12", name the overall year.

#### 6. `src/core/cal/migrate.ts` (Modify)

*   `cleanCalendar` reads the new fields, and writes only those that differ from their default, in a fixed order. `erasAtFirst` is written whenever it is there.

#### 7. `src/core/model.ts` (Modify)

*   `Tag` gets `era?: string`. `FORMAT_VERSION` becomes 3, unless another of the thirteen points has raised it already.

#### 8. `src/core/format.ts` (Modify)

*   Entries: read and write `era` on a year tag. Files are written with `FORMAT_VERSION`, and versions up to 3 are read.
*   `savedByOlderVersion(files)`: the `version` in `project.json` is lower than `FORMAT_VERSION`. `timeline.json` does not count, because `project.json` is always there.

#### 9. `src/ui/useProject.ts` (Modify)

*   Opening a project with a lower version saves nothing until the writer changes something. `asFound` does this already for projects that were saved under the old name of the app. It also becomes
    true for `savedByOlderVersion`. The rest stays: it is off when the writer had to choose between two versions, and quiet changes, such as an open panel, leave it on.

#### 10. `src/core/dates.ts` (Modify)

*   `resolveLocal` reads both forms with `readerOf`, and returns `chosen?: { name, id? }`. For an old-form date, the id found in `erasAtFirst` leads to the era that the writer sees. For a new-form date, the era is
    looked up by name or short name in the list that the writer sees. Without an id, there is no such era. Old-form "BC" gives no `chosen`.
*   `carryDate(tags, own, target)`: the rule for pasting in "Dates that come from elsewhere".
*   `yearToFile` and `yearFromFile`: the pair of functions between file and own year. `tagsForLocal` uses `yearToFile`, and writes no `era` tag or field.
*   `yearToField(engine, tags)` gives what a label without eras gives: a number, "5 BC", a Roman numeral or a year name, as the calendar is set. When there is no word for "BC", it gives -5.
*   `yearFromField(engine, text)` accepts each of these in every calendar. A year name gives its own year; all other numbers are overall years. 0 is refused without a year 0, as in 1.0.1. Text that is no year goes
    through unchanged both ways, and the date is refused with the message of 1.0.1.

#### 11. `src/core/cal/system.ts` (Modify)

*   `ResolvedDate` and each of its `others` get the chosen era. `format` passes it on, and gets an option to leave eras out.

#### 12. `src/core/cal/projectOps.ts` (Modify)

*   The two steps in "Changing the calendar settings". Tags that are written anew keep their `era`.

#### 13. `src/core/clipboard.ts` (Modify)

*   `ClipEntry` gets `own?: Record<string, { year: number; month?: string; day?: string }>`, by calendar id, and '' for the main calendar. Only dates that can be read are in it. `month` and `day` are filled only
    for the rare kind of date in "What is saved" that stands on an anniversary.
*   `remapCalendar` keeps the `era` of a year tag. After it has run, `carryDate` runs once for each calendar in the date. Without a value in `own`, or without that calendar, the tags stay as they are.

#### 14. `src/core/conflicts.ts`, `src/core/restore.ts`, `src/core/cal/templates.ts` (Modify)

*   `conflicts.ts`: two versions of an entry that differ only in the chosen era are different, and the window that compares them names that era.
*   `restore.ts`: the rule for old settings in "Dates that come from elsewhere". `settingsOf` leaves out `erasAtFirst`, so that the writer never sees it in the version history, and it is no difference between
    two versions. All years of a calendar are shown there as overall years, and `yearOne` as "Year 1: year -3000 of the first count".
*   `templates.ts`: a copy of a calendar has no `erasAtFirst`, because no date is written in it yet.

#### 15. `src/core/categories.ts` (Modify)

*   Group by the era of an entry as defined above. A new group, "Without an era", for dates between or after eras, with a mark of its own in `EraInfo`, so that no era name can clash with it.
*   Groups stay keyed by name, so groups that the writer had closed stay closed. Eras with the same name give one group, once.

#### 16. `src/core/sample.ts` (Modify)

*   `yearOne` of the example calendar becomes -3000.

#### 17. `src/ui/DateEditor.tsx` (Modify)

*   Year first, with the era year beside it, then Era. The era list shows the automatic era until one is chosen. "BC" is no longer in that list.
*   What is in the fields: `year` comes from `yearToField`, and `era` is the chosen name. Writing them gives one `year` tag with the own year and `era`, and never an `era` tag. All tags that are written anew keep their `era`.
*   Leaving a field without a change writes nothing. In 1.0.1, leaving a field writes the date again, which would turn old dates into the new form without a reason.
*   The messages for a chosen era that does not run then, and for a date in a stretch without an era.

#### 18. `src/ui/calendar/fields.tsx`, `sections.tsx`, `CalendarEditor.tsx`, `Relationships.tsx` (Modify)

*   A `YearInput` that shows overall years and passes on own years, with the same translation as the year field of an entry. It replaces every field that holds a year of the calendar: the start of an era, named years,
    `DatePartsInput` (in use, reforms, matching), "counting from year" and "from/until year" of leap rules and festivals, the first year of a cycle, the list "Applies in these years" of a leap rule (each year in it), and the
    preview years. The years inside a cycle ("3, 6, 8") are places in it and stay as they are.
*   The hint "Years here count from the calendar's year 0" goes, because it is no longer true.
*   `ErasSection`: the settings for the calendar and for each era, as in "What the writer sees". The text at the top, "Eras renumber the years", is rewritten.
*   The list of placeholders gets the new meaning of `{Y}`.

#### 19. `src/ui/EraStrip.tsx` (Create), `src/ui/Timeline.tsx`, `src/ui/App.tsx`, `src/ui/styles.css` (Modify)

*   `EraStrip.tsx` draws strip, tint and hatching from `eraSpans`. `Timeline.tsx` places them, and `App.tsx` makes `axisHalf` depend on `eraRows`:
    `Math.max(AXIS_HALF, room / viewport.scale)`, with `room` = 40 without the strip and 36 + 16 × rows with it. Where `App.tsx` fits everything in the window, it uses the same with scale 1 in the place of `AXIS_HALF`.
*   `axis-cover`, which hides cards behind a line at the top or bottom, grows by 14 + 16 × rows on the side of the strip. The band with the numbers stays 22 pixels.
*   The first label of a stretch on the line, made in `Timeline.tsx`, leaves out eras too.

#### 20. Documentation (Modify)

*   `docs/CALENDARS.md` ("Years and eras", "Date formats", "Checks", "In the files"), `README.md`, the user guide in `docs/guide`, `docs/INDEX.md`, and a new
    file in `docs/handover`.

#### 21. Tests (Modify, Create)

*   `src/core/cal/eras.test.ts` (Create) for ranges, overlaps, gaps and year 1. Additions to the tests of `dates`, `format`, `categories`, `clipboard`, `conflicts`, `restore` and `system`.
*   Tests that expect what this design changes: `engine.test.ts` and `system.test.ts` (labels with an era), `format.test.ts`, `novel.test.ts` and `scripts/e2e-calendars.mjs` (version 2). They get the new
    values. No other expectation may change without a reason in the handover.
*   `scripts/e2e-calendars.mjs`, `e2e-novel.mjs`, `e2e-organise.mjs`, `e2e.mjs`: labels like "1 Thaw 1 AM" change, because eras no longer show in dates at first.

### Verification Plan

Each new check must fail once without the change it is for. "Dates stay" and "Files stay" are different: they guard what works already, so they pass before the change and must still pass after it. To prove
them, break one reading rule at a time.

*   **Dates stay**: before the first change to the code, save the day of thousands of dates, as 1.0.1 reads them, in a file for the tests. They cover every template calendar, eras up, down,
    by anniversary and from the middle of a year, with and without a year 0, minus years, and "5 BC". The new code must read each one on the same day.
*   **Files stay**: opening a project from 1.0.1 writes nothing. After one change, the file of the changed item differs. Any other
    file that is written again (`project.json`, `timeline.json`) differs only in its version number.
*   **Eras never move a date**: with random calendars, add, change, rename, end and remove eras. All days stay, also of entries that are put back from before the change. The calendars
    hold old-form "412 AM" dates, "5 BC", and minus years without a year 0, and the changes go through `applyCalendars`.
*   **Copies and old versions**: paste dates between calendars with and without a year 0 and eras, and put back entries, settings and whole projects from before and after a change of
    eras. The own year stays.
*   **Two versions of an entry** that differ only in the chosen era are reported as different.
*   **Year 1**: with `yearOne` -3000, a year saved as "411" shows as 3412, on the card, in the field and on the line. Changing year 1 changes no entry file, and no day.
*   **The word for BC**: changing it, or making it empty, moves no date.
*   **There and back**: every year typed in the field is saved and shown again as the same year.
*   **Version**: a project that was changed is refused by the check of 1.0.1, and one that was only opened is not.
*   **On screen**, in a new part of `scripts/e2e-calendars.mjs`: the four journeys, strip and tint with the line at the top, in the middle and at the bottom, with the compact and the true scale, and no card over the
    strip. The check first makes sure that there is a strip with the expected number of rows.
*   `npm test`, `npm run build`, and all window suites with `docs/handover/run-suites.sh`.

--------------------------------------------------------------------------------

*Drafted with EGM*
