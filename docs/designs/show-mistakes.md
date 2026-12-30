# Show mistakes, do not refuse them

*   **Author:** The author of Polychronicon
*   **Status:** Approved, except for the four points under "Open Questions". All three parts are built (see "Order of building")
*   **Date:** 2026-12-29

--------------------------------------------------------------------------------

## Overview

Polychronicon is a writing app around a timeline. Up to version 1.0.1 it refuses many mistakes: a date that does not exist jumps back to the old one, and a
connection from a later card to an earlier one can't be made. This design turns that around. What the writer typed or placed stays, and the app shows
what is wrong, where, and why. Only what the app can't draw or save is still refused.

It covers point 12 of `docs/UPCOMING.md`. The table at the end of the first part has every refusal and silent correction in the app, with what becomes of it.

## Terms

| Term | Meaning |
|---|---|
| Entry, card | An entry is one item in a project, saved as one Markdown file. Its card is how it is drawn on the timeline. |
| Connection | A line from one card to the next: the second comes after the first. |
| Mistake | Something that the app can show and save, but that can't be right, or can't be read. |
| Sign | The small orange triangle with an exclamation mark that shows a mistake. |
| Meant | The writer has said that a mistake is on purpose. |
| Main calendar | The first calendar of a project. The others are matched to it. |

## The Problem

*   A writer who types "31 February 1204" gets the old date back, and has to type everything again. With a half-known date there is no way to write it down at all.
*   A story can go back in time, and a plan can be wrong for a while. Now neither can be drawn.
*   Mistakes that come up another way, for example by changing a calendar, are not shown. A card is then drawn away from its date, and nothing says so.
*   Some things are lost without a word: choosing another calendar erases a date that can't be read.
*   One damaged file keeps the whole project closed.

## Goals

1.  What was typed or placed stays, and is the same after saving and opening.
2.  Every mistake shows in the same way everywhere, with a reason in plain words.
3.  All mistakes can be found in one list, also those that are meant.
4.  A card with a date stands at that date, unless the writer dragged it away.
5.  What is still refused says why.
6.  No text is lost, and no file is written because of a mistake alone.

## Non-Goals

*   How a line finds its way around other cards (points 8 and 11), and where a card dragged off its date is kept (point 13). This design gives both their sign and their reason.
*   Which mistakes there are with eras (points 2 and 3). That design names them, and they show in the way described here.
*   Finding mistakes in the text of a scene.
*   Repairing mistakes by itself. The app never changes a date to make it fit.

## What the writer sees

### The sign

*   **On a card:** a small orange triangle at the top right, beside the date. **On a connection:** the triangle takes the place of the round dot in the middle of the line. The note of the
    connection is still there when it is clicked.
*   With the mouse on it, the reason shows. A click selects the card or the connection and opens the details panel at the reason.
*   In every list of entries, the triangle stands beside the date.
*   A dashed line that stands for hidden cards gets the sign when a connection behind it has one.
*   The shape says it as well as the colour, so it can be seen without telling orange from grey.

### The details panel

The reason stands where the mistake can be repaired: under the date, at the connection, or at the place. Below it is a link, "This is meant":

```text
When
  Year [1204]  Month [February v]  Day [31]
  /!\ February 1204 has 28 days. The card stands at February 1204.
      This is meant
```

A connection that runs back shows at both of its cards, and when the connection itself is selected:

```text
/!\ "The siege" (1300) comes before "The wedding" (1200), but its date is later.
```

### The count and the list

*   The toolbar has a button with the triangle and the number of mistakes, in all three views. It is not there when there is nothing to show.
*   It opens the list **Mistakes**, which stays open until it is closed. Each line has the entry, the reason, and "This is meant". A click goes to the card, or to the entry in the other views.
    Hidden entries are in it too.
*   The list has two parts: **To look at**, and below it **Meant**.
*   When everything is meant, the button is grey and has no number.

### "This is meant"

*   The sign goes from the card, the line and the lists, and the mistake no longer counts in the toolbar.
*   It stays in the list under **Meant**, and in the details panel as a grey line. In both places, "Show again" brings the sign back.
*   It belongs to this mistake as it is now. When the date changes and is still wrong, that is another mistake, and the sign is back.
*   When the mistake is repaired, it leaves the list.
*   A copy of an entry, also the second half of a split scene, gets a sign of its own.
*   It can be undone like any other change.

### Dates

*   What was typed is the date of the entry, also when it does not exist or can't be read. In cards and lists it shows as it was written: "31 February 1204".
*   The card stands at the part that can be read:

| Written | The card stands at | Reason |
|---|---|---|
| 31 February 1204 | February 1204 | February 1204 has 28 days. |
| 12 Fabruary 1204 | 1204 | There is no month called "Fabruary". |
| day 12, 1204 | 1204 | A day needs a month. |
| 5 March 1204, hour 30 | 5 March 1204 | A day has 24 hours (0 to 23). |
| hour 6, March 1204 | March 1204 | An hour needs a day. |
| about 1204 | no date | "about 1204" is not a year. |
| 12 March | no date | A year is needed. |
| 1204 in an era that the calendar does not have | no date | Without the era, the app does not know which year 1204 is. |
| a year of more than 12 digits | no date | The year is too large to draw. |

*   With "no date", the card is placed as one without a date, and stays where it was if nothing else decides its place.
*   An entry can have a date in two calendars. The first one that reads fully places the card, or else the first one that reads partly. The other one gets the sign.
*   A list to choose from, such as the months, shows a word that is not in it, instead of "—".
*   Choosing another calendar converts a date only when it reads fully, and when both calendars have no fault and are matched to each other. Otherwise the words stay, and only the calendar changes. Nothing is erased.
*   A count of days has no fields for a month or a year. Words that a date brings along stay in view below the count until the writer takes them out.
*   When a file holds two years for one date, the first one counts, and the reason says so.
*   A date before or after the time in which its calendar was in use is shown as written, with the sign.
*   While the writer is still in the fields of a date, the reason shows below them, but the card and the toolbar wait. So typing a month before its year does not make signs come and go.
*   A field passes on what was typed before a save, closing, undo, any command, another entry, and leaving the view, as texts already do. A field in which nothing was typed changes nothing.

### Connections

*   A connection from a later card to an earlier one can be made. While it is drawn, the reason is beside the mouse, in orange. The connection then has the sign.
*   With cards without a date in between, all connections between the two dates that clash get the sign. It is one mistake, so it counts once, and "This is meant" holds for all of them.
*   **Both cards stand at their dates.** The line joins the sides that face each other, and its arrow points left (`src/core/lines.ts` draws it so already). The two cards get different rows, so that no other card comes to stand on the line between them.
*   **In lists, and when a novel is put in timeline order, connections decide first, and dates second.** That is as it is now. So the wedding of 1200 comes after the siege of 1300 when the writer connected them so.
*   A date without a day counts from its first day, as it does now. So "March 1204" before "1204" is a mistake, and the reason says that 1204 counts from its first day.
*   Deleting an entry between two others still joins those two, also against the dates.
*   Pasted and restored connections all come along. Only one that would close a circle is left out, with a message.

### Places

*   A card without a date that is dragged before a card that it follows stays there, with the sign: "This card stands before "The siege", which it follows." The same holds for one that is dragged behind a dated card that
    comes after it. "Back to its place", in the panel and in the right-click menu, puts it beside that card, on the correct side.
*   A card with a date that is dragged off that date stays where it is dropped, with the sign: "This card does not stand at its date, 5 March 1204." The ways back are dragging it to its
    date, and "Back to its date" in the panel and in the right-click menu. When it gets another date, it stays where it is and stays marked, with the new date in the reason. This part comes with point 13.
*   In free placement, neither is a mistake. Mistakes in dates and connections still show there.

### Calendars

*   "Done" always works. When there are faults, the editor says so beside it: "2 faults. 14 entries have no place until they are repaired."
*   Such a calendar has the sign at its name in the project panel, and is in the list. Its dates keep their words.
*   A number field keeps what was typed, with the reason and the number that counts now: ""ten" is not a number. 30 counts." The words go when the window closes, because the file has no place for them. The window says so
    when it is closed with such a field.
*   When two calendars are matched by an event, and that entry has no date that reads fully, the match does not count. The reason stands at the entry and in the calendar editor, because all dates of the second
    calendar are then in the wrong place.

### Damaged files

*   A project opens without an entry or a novel whose file can't be read. A message names the file and the fault, at each opening, and the list has it as long as the project is open. It can't be "meant".
*   The file stays as it is. Connections, places, open tabs and places in novels wait for it, as they do now for a file that is missing.
*   After the file is repaired, it is there again at the next opening.
*   A version in the version history that was made while a file was damaged can't be restored as a whole, because that entry is not in it. The window says so, as it does now when a text is missing. Single entries can be restored.

### Still refused, with the reason

| What | Why |
|---|---|
| A connection that closes a circle, also from a card to itself | The timeline runs from left to right. In a circle, no card is first. |
| A second connection between the same two cards | Two lines on top of each other look like one. |
| The same tag twice on an entry | They can't be told apart. |
| A tag type called "year", "month" or another word for dates | The file would read it as a date. |
| A category, tag type or novel without a name, or a category or tag type that is there already | Entries point at them by name. |
| Opening a project when `project.json` or `timeline.json` can't be read | The next save would write down that there are no calendars or no connections. |
| Opening a project of a newer version | Saving would lose what this version does not know. |

One window that asks also stays. When a split is redone and the date of the second half no longer fits, the writer chooses another date or none, as decided earlier.

## Everything that is refused or changed back now

**Marked** means that it stays and gets the sign. "Tried" means seen by running the code of 1.0.1. Everything else was read in the code.

### A. Dates

| # | What happens | What the writer sees now | After | Where |
|---|---|---|---|---|
| A1 | A date that does not exist or can't be read: 31 February, "about 1204", a day without a month, a month without a year | A red line under the fields. The old date stays. When the writer goes to another card, the fields go back, with a message "was not kept" | What was typed is the date. Marked. The card stands at the part that can be read (tried: 18 odd texts came back the same from the files) | `setTags` in `core/ops.ts`; `refused`, `onDropped` in `ui/DateEditor.tsx`; `dateDropped` in `ui/App.tsx` |
| A2 | A date that is right by itself but does not fit the connections: earlier than what comes before it | The same as A1 | The card goes to the new date. The connection is marked | `canSetDay` in `core/graph.ts` |
| A3 | A year with 16 digits or more | **The app hangs** (tried, 16 and 20 digits; 14 works) | Counts as a date that can't be read, with the reason that the year is too large to draw | `parseYear` in `core/dates.ts` |
| A4 | An hour without a day | Nothing. The hour is saved, and does not count | Marked: an hour needs a day | `resolveLocal` in `core/dates.ts` |
| A5 | Choosing another calendar for a date that can't be read, or that was before or after the time that calendar was in use | **The date is erased, without a word** | The words stay. A date that can't be read keeps its words in the new calendar. One outside the time of use is converted, and marked | `switchCalendar`, `converted` in `ui/DateEditor.tsx` |
| A6 | "+ date in another calendar" in the same two cases | The button does nothing | It opens empty fields for that calendar | `addCalendar`, same file |
| A7 | A date with a month or an era that its calendar does not have (any more), after a change to the calendar, or a paste | The field shows "—", as if nothing was written. A red line below names the word | The field shows the word that was written, marked | the two lists in `ui/DateEditor.tsx` |
| A8 | A date in a calendar that the project does not have | "This date is written in a calendar that isn't in this project", without the date | The same, with what was written | same file |
| A9 | One date can be read, and a second one in another calendar can't | The whole entry counts as undated | The date that can be read places the card. The other one is marked | `resolve` in `core/cal/system.ts` |
| A10 | An entry whose date can't be read gets a tag, or loses one | **Nothing happens, without a word** (tried) | Works as for any entry | `addTag`, `removeTag` in `ui/Inspector.tsx` |
| A11 | A card with a date is before or after the time in which its calendar was in use | The card shows "—" as its date | The date as it was written, marked | `format` in `core/cal/engine.ts` |
| A12 | Two dates of one entry in two calendars do not agree | A line in the panel: "is 3 days later than" | The same, as a mark like all others | `ui/DateEditor.tsx` |
| A13 | Spaces before and after what is typed in a date | Taken off | Stays so: it changes no word | same file |

### B. Connections and cards

| # | What happens | What the writer sees now | After | Where |
|---|---|---|---|---|
| B1 | Drawing a connection from a later card to an earlier one | A red line, the reason beside the mouse, and nothing is made | It is made. While drawing, the reason shows in the colour of a mark. Then the connection is marked | `canConnect` in `core/graph.ts`; `ui/Timeline.tsx` |
| B2 | A connection against the dates that is there already, for example after a change to the calendar | **The later card is moved off its date**, to the right of the other one (tried: year 1200 stood to the right of 1300). Nothing says so afterwards | A card with a date stands at its date, unless the writer dragged it away. The line runs back, marked | the loop "never left of a predecessor" in `core/layout.ts` |
| B3 | A connection that would close a circle | Refused, "would run backwards" | **Still refused:** the timeline can't be drawn with one. The message says that it would be a circle | `canConnect` |
| B4 | A card onto itself | Nothing, without a word | **Still refused:** a circle of one | `ui/Timeline.tsx` |
| B5 | A second connection between the same two cards, in the same direction | Refused, "already connected" | **Still refused:** two lines on top of each other look like one. The same message | `canConnect` |
| B6 | Dragging a card with a date to the left or right | It moves up and down only, without a word | It stays where it is dropped, marked as not at its date. Comes with point 13 | `ui/Timeline.tsx` |
| B7 | Dragging a card without a date to the left of a card that comes before it, or to the right of a dated one that comes after it | **It jumps back** | It stays where it was put, marked | `core/layout.ts` |
| B8 | Dropping a card on top of another one | It goes to the nearest free row | Stays so: points 7 and 13 decide about places | `core/layout.ts` |
| B9 | Deleting an entry between two others, when joining those would go against the dates | They are not joined, without a word | They are joined, as always, and marked | `deleteEntry` in `core/ops.ts` |
| B10 | Pasting or restoring connections that go against the dates | Left out, and a message counts them | They are there, marked. Only a circle is left out, with the message | `pasteClip`, `withLinks` in `core/restore.ts` |
| B11 | Redoing a split when the date of the second half no longer fits | A window that has to be answered: another date, or none | Stays so | `syncPage` in `core/novelSync.ts`; `DateWindow` in `ui/NovelView.tsx` |

### C. Calendars

| # | What happens | What the writer sees now | After | Where |
|---|---|---|---|---|
| C1 | A calendar with a fault: an era without a name or a start, two eras that start on one day, a month without days, a rule that depends on itself | "2 problems to fix", and **"Done" can't be clicked**. The only way out is "Cancel", which throws all changes away | It can be saved, marked. The editor says before "Done" how many entries have no place (tried: the app stays usable with 7 kinds of faults) | `errorCount` in `ui/calendar/CalendarEditor.tsx`; `core/cal/checks.ts` |
| C2 | A number field with something that is no number, or too small, too large, or with a comma where a whole number is needed | **It changes back or is rounded, without a word** | The field keeps what was typed, with the reason and the number that counts now. The file has no place for such a text, so it goes when the window closes | `NumInput` in `ui/calendar/fields.tsx` |
| C3 | A list of numbers with a word in it | The word disappears | The same as C2 | `ListInput`, same file |
| C4 | A change to the calendar after which dates no longer exist, or connections run backwards | A count in the editor and in one message. Then nothing | The same, and every one of them is marked | `applyCalendars` in `core/cal/projectOps.ts` |
| C5 | Deleting a calendar in which an entry has its second date | That second date goes, without a word. The question only names dates "only written in it" | The question names these too | same file |
| C6 | The entry that matches two calendars gets a date that can't be read | By typing it can't happen: the date is refused. After a change to a calendar it can, and the match does not count | The match does not count until the date reads fully. This is said at the entry and in the calendar editor | `CalSystem` in `core/cal/system.ts` |
| C7 | Choosing a calendar that is matched to no other one, for a date that is there | The date is converted as if both calendars began on the same day | The words stay, and only the calendar changes | `converted` in `ui/DateEditor.tsx` |
| C8 | A number in the steps for a new calendar that is no number | Becomes 1, or is rounded, without a word | The same as C2 | `ui/calendar/NewCalendar.tsx` |

### D. Names and tags

| # | What happens | What the writer sees now | After | Where |
|---|---|---|---|---|
| D1 | A tag that the entry has already | Nothing happens, without a word | **Still refused:** two equal tags can't be told apart. A line says so | `addTag` in `ui/Inspector.tsx` |
| D2 | A tag type called "year", "month" or another word for dates | Refused, with the reason | **Still refused:** the file would read it as a date | `typeNameProblem` in `core/tagTypes.ts` |
| D3 | A category, tag type or novel without a name, or a category or tag type that is there already | Refused, with the reason, and the text stays in the field | **Still refused:** entries point at it by its name | `core/categories.ts`, `core/tagTypes.ts` |
| D4 | Capitals in the name of a tag type | Made small, without a word | Stays so: the name is what the tags are compared by | `normalizeTypeName` |
| D5 | An entry without a title | "Untitled" | Stays so | |

### E. Files that somebody or something else changed

| # | What happens | What the writer sees now | After | Where |
|---|---|---|---|---|
| E1 | **One entry file with a fault in its header** (a forgotten quote is enough) | **The whole project does not open.** The message is a line for programmers, and does not name the file (tried) | The project opens. That entry counts as missing, its file stays untouched, and a message names the file and the fault. Connections and places wait for it, as for a missing file now | `parseEntry` in `core/format.ts` |
| E2 | One novel file with a fault, or with something this version does not know | The whole project does not open. The message names the file and says to move it | The project opens without that novel. The file stays untouched, and a message names it | `parseNovel` |
| E3 | `project.json` or `timeline.json` can't be read | The project does not open, with the reason | **Still refused:** without them there are no calendars or no connections, and the next save would write that down | `parseProject` |
| E4 | A project of a newer version | Refused | **Still refused:** saving would lose what this version does not know | `parseProject` |
| E5 | Connections in a circle in the file | The oldest one is not shown, and stays in the file. No word | The same, and a message says it | `inCircles` in `core/graph.ts` |
| E6 | A connection without its ends, or a place without numbers | Dropped, without a word | Stays so: it holds nothing to show. Only a file changed by hand can have it | `parseProject` |
| E7 | The same scene twice in one novel file | The second one is dropped, without a word | Stays so: a page can't hold one text twice. Only a file changed by hand can have it | `parseNovel` |
| E8 | An entry file that starts with `---`, a line of text and `---` | **The text between the lines is dropped, without a word,** and the save that follows the opening writes the file without it (tried) | It is part of the text: only fields make a header | `parseEntry` |
| E9 | A header in which `tags` holds words instead of a list, or a list with something else than tags in it | **The words are dropped in the same way** (tried with words) | Waits for the author ("Open Questions"). Built so far: as before, the words are dropped. `TAGS_COUNT` in `format.ts` makes it count as a damaged file, as E1 | `parseEntry` |
| E10 | A type of entry that the app does not know | It becomes a scene, without a word | Stays so: new types would come with a higher format number | `readType` in `core/model.ts` |

Looked at, and left as they are because they have another reason: the page of a novel keeps scenes apart; pictures of an unknown kind; exports to a file that is open elsewhere; a new project in a folder that has one; two versions of
one entry; saves that fail. Each has its message. Exports hold no dates.

## What the author decided

*   A date that reads partly stays as typed, and its card stands at the part that can be read.
*   A small sign on the card or the line, the reason in the details panel, and a count in the toolbar that opens a list.
*   A mistake can be meant. It stays in the list, and can be brought back. A mistake that is repaired leaves the list.
*   A calendar with a fault can be saved.
*   A project opens without a damaged entry or novel.
*   The window at redoing a split stays.
*   A dated card that is dragged sideways stays where it is dropped, with the sign, also when it gets another date.
*   A card without a date that is dragged before a card that it follows stays there, with the sign.
*   A line to a card that stands further left joins the sides that face each other, and its arrow points left.
*   1.0.1 does not open a project that the new version has saved.

## Choices made in this design

These follow from the decisions, and are new to the author:

1.  "Quiet" means that the sign goes from the card, the line and the count, and that a grey line stays in the panel and the list.
2.  "Meant" ends when the date changes and is still wrong.
3.  One clash between two dates counts once, however many cards stand in between.
4.  In a date from 1.0.1, a year with an era that the calendar does not have gets no place, because its number can mean any year.
5.  Damaged files can't be meant.

## Open Questions

The review found ways in which words could get lost. Repairing four of them changes something that the writer sees. They are worked in above, and wait for the author:

1.  A date is not converted to a calendar that has a fault or is matched to no other one. Its words stay (C7).
2.  Words of a date that a count of days has no fields for stay in view below the count, and two years in one date get a sign.
3.  An entry whose list of tags holds something else than tags counts as damaged (E9). Not built: such an entry opens as before, without those words.
4.  A version that was made while a file was damaged can't be restored as a whole. This is built, because the other way loses the entry.

## Critical User Journeys (CUJs)

### CUJ 1: A date that does not exist

*   **Given**: a card dated 5 March 1204.
*   **When**: the writer changes the month to February and the day to 31, and clicks elsewhere.
*   **Then**: the card stands at February 1204, shows "31 February 1204" and has the sign. After saving, closing and opening, the fields hold the same words.

### CUJ 2: A story that goes back

*   **Given**: "The siege" in 1300 and "The wedding" in 1200.
*   **When**: the writer draws a connection from the siege to the wedding.
*   **Then**: it is made, with the sign. Both cards stay at their dates. The toolbar shows 1.

### CUJ 3: Meant, and back

*   **Given**: that connection.
*   **When**: the writer clicks "This is meant".
*   **Then**: the sign and the number go. The list has it under Meant, also after opening the project again. "Show again" brings the sign and the number back.

### CUJ 4: A mistake far away

*   **Given**: 300 entries, and a change to the calendar after which three dates no longer exist.
*   **When**: the writer clicks the count.
*   **Then**: the list has those three. A click on one goes to its card.

### CUJ 5: A damaged file

*   **Given**: a project in which one entry file lacks a quote in its header.
*   **When**: the writer opens it.
*   **Then**: it opens without that entry, and a message names the file. The file is not changed, also after other entries are saved. Once it is repaired, the entry is back at the next opening, with its connections and its place.

### CUJ 6: A half-made calendar

*   **Given**: a new calendar with a month that has no days yet.
*   **When**: the writer clicks "Done".
*   **Then**: it is saved. The list names the fault, and dates written in it keep their words.

## Technical Plan (Architecture)

### One place that finds all mistakes

A new file, `src/core/mistakes.ts`, looks at a project and gives all its mistakes. Nothing else in the app decides what is wrong, and nothing about a mistake is saved except that it is meant. So
finding mistakes changes no file, and a mistake is gone at the moment that it is repaired.

```text
 entries, connections, calendars, places          project.json: meant
              |                                          |
              v                                          v
        mistakesOf(project)  ------------------->  open  |  meant
                                                     |
      +-----------+------------+-------------+-------+------+
      v           v            v             v              v
    card      connection   details panel   lists      toolbar + list
```

```ts
type MistakeKind = 'date' | 'disagree' | 'match' | 'order' | 'place' | 'calendar' | 'file';

interface Mistake {
  kind: MistakeKind;
  /** ids of what it is about: entries, a calendar; for 'file' the path */
  on: string[];
  /** which of several: the calendar of the date, the match, or the text of a fault */
  part?: string;
  /** the words that make it this mistake: "31 February 1204" */
  words: string[];
  reason: string;
  /** entries whose cards and rows get the sign */
  cards: string[];
  /** connections that get the sign, for 'order' */
  links: string[];
  meant: boolean;
}

mistakesOf(project: Project, places: Map<string, NodePos>): Mistake[]
```

`places` are the cards as the layout has them: only the layout knows whether one is at the wrong place.

The result, without the places, is kept until the entries, connections, calendars, matches, places or `meant` change, so drawing, or opening another tab, does not work it out again. A second function,
`orderReason(project, source, target)`, gives the reason for a connection that is not made yet, for the box beside the mouse.

### Reading a date

`resolveLocal` in `src/core/dates.ts` now gives a date or an error. It will give the best date that can be read, or none, and a list of problems:

```ts
interface LocalResult { date: LocalDate | null; problems: { code: string; text: string }[] }
```

*   It reads year, month, day and time in that order, and stops at the first that can't be read. What came before gives the date and its precision.
*   A year or a count has at most 12 digits. With 16 the app hangs (tried), and with 14 it works.
*   `CalSystem.resolve` in `src/core/cal/system.ts` picks the date that places the card: the first that reads fully, or else the first that reads partly.
*   Everything that places or compares, `dayOfFn`, the order and the groups, keeps calling the same function. So a date that reads partly counts there without further changes.
*   Matching two calendars only uses a date without problems.
*   One function, `convertDate`, converts a date to another calendar, for the date fields and for deleting a calendar. It needs a date without problems, and two calendars without a fault that are matched to each other. Without those it gives nothing,
    and the caller keeps the words.
*   `resolve` always gives the written words and the problems, also when there is no date. `dateLabel` uses the words when there is a problem or when the date is outside the time in use, and then does not convert them to the viewing calendar.
    Every place that shows a date goes through it, also those that now write "undated" by themselves.
*   `format` keeps giving "—" outside the time in use, because three places look for it.

### Connections against the dates

For each connection, one pass forward gives the latest date at or before its start, and one pass back gives the earliest date at or after its end. Both stop at the nearest entry with a date. The connection has a mistake when the first is later than the second.
So with 1300, 1100 and 1200 in a row, only the first connection has the sign, because 1100 to 1200 is right.
Connections with the same two entries at the ends form one mistake. This takes time in proportion to the number of connections, however many cards meet in one.

`canConnect` in `src/core/graph.ts` keeps its checks for circles and doubles. Its check of dates, and the whole of `canSetDay`, move out of `setTags` and `connect`. `canSetDay` stays for one caller, the redoing of a split. There it does
not ask about a clash that the first half has already, nor when the date did not fit before the undo either: the writer gave it so, and a redo that asks would not give back the same project.

### Where cards stand

In `src/core/layout.ts`:

*   A card pushes the one after it to the right when that one has no date. It pushes a card with a date only when the latest date at or before the pushing card is not later than that date, and there is too little room between them. A card
    without a date that the writer placed never pushes a card with a date.
*   A card without a date that the writer placed is no longer moved by what comes before or after it (built with point 13). Between two dates that clash it is never at the wrong side: there is no right one, and the connection has the sign.
*   A card without a date that the app places looks for the date after it only among those that are not earlier than the one before it. Without that it came to stand past a card that follows it.
*   A card with a date, and a card before it from which a connection against the dates arrives, get different rows, whichever of them is placed first. Otherwise other cards of that row could stand on the line.
*   Where both are in one row all the same, for example placed by hand, the stretch between them counts as a line from the left one to the right one, so loose cards stay off it.

A trial copy of the layout with these rules ran on 1,500 random projects with many connections against the dates. No two cards covered each other, no card without a date
that was placed by hand was moved, and it took as long as before. Of 6,290 connections against the dates, 18 between cards that the app placed still had both in one row, because there was no room elsewhere close by. They have the sign too.

### What is saved

**Dates:** nothing new. The header of an entry holds the words of a date as text, and 18 odd texts came back the same (tried).

**Meant:** a new field in `project.json`:

```json
"meant": [
  { "kind": "date", "on": ["e_k3f9"], "part": "standard", "words": ["1204", "February", "31"] },
  { "kind": "order", "on": ["e_a1b2", "e_c3d4"], "words": ["1300", "1200"] }
]
```

*   `part` says which of several: the calendar in which the date is written, or the text of the fault in a calendar. The checks of a calendar have no codes, and their texts name the month, rule or era. The price: after renaming that, the sign is back.
*   A mistake is meant when kind, `on`, `part` and `words` are the same. The words are those of the dates and not the days, so a change to the calendar that leaves the mistake as it is does not bring the sign back.
*   For a place, `on` has the card, and also the one it clashes with when it has no date. `words` has the date, or on which side of the other card it stands. The place itself is not in it: `keepPlaces` writes that anew when dates around the card change.
    So the command that moves a card takes out what was meant about its place, and another date ends it too.
*   For one kind, `on` and `part`, only the latest is kept, so the list can't grow without end. Deleting the entry or the calendar removes it, and undo brings it back.
*   Lines of a kind that the app does not know are kept as they are.
*   It is written only when there is something in it, so other projects keep the files they have.
*   It is a change by the writer: it can be undone, and it counts as not saved. It is not part of the version history, because an older version of an entry has its own words, and those decide.
    Restoring a whole project keeps what is meant now.

**Places:** nothing new here. Point 13 saves `offDate` beside the place of a card in `timeline.json`. A dated card has a `place` mistake exactly when it has that sign and free placement is off.

### Damaged files

*   `parseProject` puts the damaged files in `Project.damaged`, which is never saved, instead of an error that stops everything. `parseEntry` and `parseNovel` still throw, and their callers catch. `mistakesOf` finds them there.
*   An entry file that is empty, or cut off in its header, counted as missing without a word. It is a damaged file now, so there is a message. Every such file is kept out of the files that the app counts as saved. A save compares with that list, so it never moves the file to `.trash`.
*   **The app never writes to the path of a damaged file.** For a novel, a save would copy it to `.trash` and write over it without a question. So when the same entry or novel is there from a second file, it keeps the name of that file. When it is restored from the
    version history, it gets a free name beside the damaged one, such as `the-siege (2)--k3f9.md`. The id stays at the end, because the app reads it there. After the repair there are two files of one entry, and the app asks, as it does now; of a novel, both open.
*   A file that the system can't read counts as damaged too, so `project:readAll` in `electron/main.ts` gives the reason for that file instead of an error for all.
*   The version history gets the text of a damaged file as it is. When a version is read, damaged files count as missing in it, so "Restore the whole project" is not offered and the current entry is not taken away.
*   A date without the name of a calendar belongs to the main one. When the main calendar changes while a file is damaged, `project.json` notes for that file (`mainWas`, by its path) which calendar was the main one. At the opening after the repair, its dates get that calendar, and
    the note goes.
*   `findVersions` leaves damaged files out, so a good second version of the same entry opens.
*   The place in a damaged novel, and that it was the last one shown, are set aside in `Project.aside`, like open tabs. Without that, opening the project would write `project.json`.
*   A header counts only when it holds fields. Otherwise the whole file is text (E8). A known field of the wrong kind makes a file damaged, and so would an item in `tags` without a readable type and value (E9, see "Open Questions"). An empty `tags:` is fine.
*   What else counts as damaged: zero bytes, a file that is no text in UTF-8, a header of which the first or the last line is gone, and two versions one below the other in a header or a novel, as Git leaves them.

### Projects from 1.0.1, and going back to it

*   **From 1.0.1:** nothing is converted. Mistakes that were there without a word now show. A card that stood off its date because of a connection goes to its date.
*   **Back to 1.0.1:** the author decided that 1.0.1 does not open a project that the new version has saved. It says that the project is from a newer version. So nothing of this design can be lost there.
*   `FORMAT_VERSION` goes up once for all points of this version together. "Years and eras" does that, and this design does not raise it again. A project gets the new number with its first real change, and not by being opened.

### With the other designs of this version

| Design | What it brings | What this design does with it |
|---|---|---|
| Years and eras (2, 3) | An era that does not run on a date, and years without an era | They are kinds of `date` and `calendar` mistakes. In the new form of a date, the year stands without its era, so an unknown era no longer takes its place away. A chosen era that does not fit never moves a card |
| Free placement (1, 13) | Which card is off its date, and where that is saved | `place` mistakes, when free placement is off |
| Lines (8) | `lineBetween` in `src/core/lines.ts` gives the line and where its point is | The sign takes the place of that point |
| A card in the middle of a connection (11) | A connection that is split in two | Each half is looked at by itself. A date that does not fit is a mistake, and no reason to refuse |

## Risks and limits

*   **More signs than wanted** in a project with loose dates, such as "1204" after "March 1204". "This is meant" helps for each of them. It is the same comparison that refused them until now.
*   **A line that runs back can still pass behind other cards.** Point 8 is about that.
*   **Typed words in a number field of a calendar** are not saved.
*   **Changing the main calendar to one that is matched to no other** leaves cards placed by hand at the same number of days, which is another place. That is so now.
*   **Two computers with the project open:** what is meant is saved in `project.json`, and the last save wins. The other file goes to `.trash`, with the message that is there now. Only signs come back by that.
*   **A damaged file that is repaired while the project is open** is read at the next opening only.

## Alternatives Considered

### Alternative A: Save mistakes in the files

*   **Pros**: other programs can see them.
*   **Cons**: they can be out of date, and every change to a calendar would write many entries.
*   **Reason for Rejection**: what can be worked out does not have to be saved.

### Alternative B: Save "meant" in the entry's own file

*   **Pros**: it goes along with a copy.
*   **Cons**: a click changes the file of a text, which can then clash with another computer. A connection has no file of its own.
*   **Reason for Rejection**: it touches texts for something that says nothing about them.

### Alternative C: "Meant" for as long as anything is wrong at that place

*   **Pros**: fewer clicks.
*   **Cons**: a new typing mistake in a date that was once meant would never show.
*   **Reason for Rejection**: it hides mistakes that nobody has seen.

### Alternative D: Put a card with a wrong date among those without one

*   **Pros**: simple.
*   **Cons**: one wrong digit in the day sends the card far away.
*   **Reason for Rejection**: Rejected by author: the card stands at the part that can be read.

### Alternative E: Read "about 1204" as 1204

*   **Pros**: more dates get a place.
*   **Cons**: the app would guess, in every language, and "before 1204" would stand in 1204 as well.
*   **Reason for Rejection**: a wrong guess looks like a fact.

### Alternative F: Let dates decide the order, and not connections

*   **Pros**: lists always run by year.
*   **Cons**: a connection against the dates would mean nothing, and entries without a date would lose their place between others.
*   **Reason for Rejection**: the connection is what the writer made on purpose.

## Non-Functional Requirements

*   **Speed**: with 2,000 entries and 3,000 connections, finding all mistakes takes less than 20 ms, and nothing is worked out while a card is dragged.
*   **No lost text**: the rules in `docs/INDEX.md` under "Saving and commands" hold without exception. The tests below check them for damaged files.
*   **Without a mouse**: the button, the list, "This is meant" and "Show again" can be reached with the Tab key. The sign has its reason as its name for screen readers.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Building starts when the main chat has said that the files are free. Years and eras is built first, because it changes `dates.ts`, `system.ts`, `DateEditor.tsx` and `projectOps.ts` too. Free placement is built after that, and changes `layout.ts`, `Timeline.tsx` and what is kept about places. Check this
plan against both before starting.

### Target Files to Create/Modify

#### 1. `src/core/mistakes.ts` (Create)

*   `mistakesOf`, `setMeant(project, mistake, on)`, and `orderReason`, and small helpers that pick the mistakes of one entry or one connection.

#### 2. `src/core/dates.ts`, `src/core/cal/system.ts`, `src/core/cal/engine.ts`, `src/core/cal/dateLabel.ts` (Modify; it was in `src/ui`)

*   `resolveLocal` and `resolve` as in "Reading a date", with a code for each problem. The limit of 12 digits. `convertDate`. Event matches use only dates without problems.

#### 3. `src/core/graph.ts`, `src/core/ops.ts` (Modify)

*   `canConnect` without dates, with messages that say "circle". `setTags` accepts every date. `deleteEntry` always joins, and drops what was meant about the entry. The comment at the top of `graph.ts`, that connections never run back in time, is rewritten, and so is the one at `latestUpstream`.
*   When a date stops placing a card, by typing or by a change to a calendar, the caller passes on where the card stands, because only the layout knows that. The rule is the one that point 13 sets for a date that is taken away.

#### 4. `src/core/layout.ts` (Modify)

*   The rules in "Where cards stand". The room between dates for cards without one is worked out only when the dates run forward.

#### 5. `src/core/model.ts`, `src/core/format.ts`, `src/core/aside.ts`, `src/core/versionFiles.ts`, `electron/main.ts` (Modify)

*   `Project.meant`; reading and writing it; damaged files; the places in novels that are set aside. `forHistory` leaves `meant` out. Names of files that keep off damaged ones. The note about the main calendar.

#### 6. `src/core/clipboard.ts`, `src/core/restore.ts` (Modify)

*   Connections against the dates come along. The messages only speak of circles. `restoreAll` keeps `meant` and the places set aside from now. `projectThen` names damaged files as missing.

#### 7. `src/core/novelSync.ts`, `src/ui/NovelView.tsx` (Modify)

*   The window at redoing a split makes its own check with `canSetDay`, because `setTags` no longer does.

#### 8. `src/core/cal/projectOps.ts`, `src/core/cal/checks.ts` (Modify)

*   Dates with problems keep their words when a calendar is deleted, and the question also names second dates (C5). Each fault gets a short code, for `part`. What a change of calendars does to dates and connections is counted
    with `mistakesOf` before and after, so all numbers agree. What was meant about a deleted calendar goes.

#### 9. `src/ui/Mistakes.tsx` (Create)

*   The sign, the reason with "This is meant" or "Show again", the button in the toolbar, and the list.

#### 10. `src/ui/DateEditor.tsx` (Modify)

*   Fields that keep what was typed, lists that show an unknown word, changing calendars without erasing, and passing on through `useHandOver`. Only a date in which something was typed is written. `onDropped` and its message go.
*   It tells `App.tsx` which entry's date is being typed, so that its signs wait.

#### 11. `src/ui/Timeline.tsx`, `src/ui/Inspector.tsx`, `src/ui/App.tsx`, `src/ui/useProject.ts`, `src/ui/styles.css` (Modify)

*   The sign on cards, connections and dashed lines; the orange reason while connecting; reasons in the panel; the button and the list; the message about damaged files. `addTag` says that a tag is there already.

#### 12. `src/ui/TimelineEntryList.tsx`, `src/ui/WritingView.tsx`, `src/ui/AddScenes.tsx`, `src/ui/NovelView.tsx`, `src/ui/History.tsx`, `src/core/visibility.ts` (Modify)

*   The sign beside the date, and the date through `dateLabel`. `History.tsx`: the message about connections that are left out. `visibility.ts`: a dashed line knows all connections behind it.

#### 13. `src/ui/calendar/CalendarEditor.tsx`, `src/ui/calendar/NewCalendar.tsx`, `src/ui/calendar/fields.tsx`, `src/ui/calendar/Matching.tsx` (Modify)

*   "Done" with faults, the number of entries without a place, fields that keep what was typed, and the reason at a match that does not count. The editor keeps those texts, not the field, because
    fields go away when another section opens. They count when the window asks before closing.

#### 14. Documentation (Modify, Create)

*   `docs/guide/index.html` ("When Polychronicon says no" becomes "When something is not right") and `docs/guide/check-guide.mjs`, `README.md` (connecting, and dragging dated cards), `docs/CALENDARS.md` ("Checks" and "Reforms"), the part "I cannot connect two cards" of the guide, `docs/INDEX.md` with the lines that become untrue, and a new file in `docs/handover`.

#### 15. Tests (Create, Modify)

*   `src/core/mistakes.test.ts` (Create). In `graph`, `ops`, `novelDoc`, `clipboard`, `restore`, `format`, `dates`, `system` and `layout`, tests that expect a refusal now expect a mistake.
*   `novel`, `emptyFile` and `oldName` expect that a project with a damaged novel does not open: that changes. The random tests of `order`, `aside`, `novel` and `novelDoc` get connections against the dates.
*   `scripts/e2e-mistakes.mjs` (Create), and it is added to the suites of `docs/handover/run-suites.sh`. Changes in `e2e.mjs`, `e2e-calendars.mjs`, `e2e-layout.mjs`, `e2e-links.mjs` and `e2e-novel.mjs`, where they expect a refusal.

### Order of building

It is built in three parts, each complete by itself: **A** is steps 1 to 3, **B** steps 4 and 6, and **C** step 5. The documentation goes with each. In part A choosing another calendar keeps the words of a date that can't be read (A5): with
such dates in the project, erasing them would lose something. Part B gives the file a way to say that a year is one that the calendar does not have: `typed: true` beside a year 0 or a “0 BC”. What the calendar editor can't save, it keeps while it is open, and asks before it is gone.

1.  Reading dates, mistakes, and `meant` in the files. 2. Layout and connections. 3. Sign, panel, button and list. 4. Date fields. 5. Damaged files. 6. Calendar editor. 7. Documentation.

Refusing stops only in the same commit in which the sign appears, so there is no moment at which a mistake is accepted without being shown.

### Verification Plan

Each new check must fail once without the change it is for.

*   **Words stay:** random texts in every date field, saved and opened, come back the same, also after changing calendars to and fro, copying, and restoring a version.
*   **Dates that read fully** give the same day as before, for every template calendar.
*   **Every reason in the table of dates** has a test for its place and its words.
*   **Random projects** with connections against the dates: a connection has the sign exactly when the nearest dates on both sides of it clash, compared with a slow and simple check. Cards with a date stand at it, except for the small shift beside a card close by.
*   **Meant:** survives saving, opening and undo; ends when the date changes; stays when only the calendar changes; unknown kinds stay in the file; stays after restoring a whole project; two faults in one calendar are meant apart.
*   **Damaged files:** for each kind of fault, open, change another entry, save, and compare the damaged file byte for byte. Repair it, open again, and compare connections, places, tabs and novels with the start. Opening such a project alone writes nothing.
    The same with a good second file of the same entry or novel, with a restored one, with another main calendar in between, and with versions made meanwhile.
*   **Faulty and unmatched calendars:** choosing one, deleting one and changing the main one keep the words of every date.
*   **Date fields:** what is typed is there after every way out of a field; a save with an untouched field keeps redo and changes no file.
*   **1.0.1:** its code refuses a project in which something was marked as meant, and still opens one with mistakes that was only opened in the new version.
*   **Speed:** 2,000 entries and 3,000 connections, and one card in the middle of 1,000 others.
*   **On screen**, in `scripts/e2e-mistakes.mjs`: the six journeys, a sign on a hidden card's dashed line, and the list in all three views.
*   `npm test`, `npm run build`, and all window suites with `docs/handover/run-suites.sh`.

--------------------------------------------------------------------------------

*Drafted with EGM*
