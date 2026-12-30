# Calendars

Every calendar in a project translates one shared, continuous count of days. A calendar is a
**structure** (how a year is built, plus leap rules) with **layers** on top (weeks, cycles, eras,
moons, seasons, festivals, time of day, date formats). A **reform** swaps the structure from a given
day on. **Matching** fixes where each calendar sits on the shared count.

## Several calendars

- The first calendar in the list is the **main** one. Its days are the shared count. *Make main* moves
  another calendar to the top; every date already written keeps its meaning, and dates that were
  written in the old main calendar now name it explicitly.
- The **viewing calendar** (toolbar dropdown) is the calendar dates are shown in: the axis, the cards,
  the entry list and the grouping by era. ⇄ or Ctrl+Shift+C swaps to the previous one.
- Deleting a calendar rewrites dates written only in it in the main calendar, at the same moment.
- A calendar can be marked as **in use** only from / until a date; outside that range its dates show as “—”.

## Matching

- **Same day**: a date in this calendar is the same day as a date in another calendar.
- **Shared event**: an entry dated in both calendars (use *+ date in another calendar* in its *When*
  section). The two dates are taken to be the same day.

Matches are worked through outwards from the main calendar. The first match that reaches a calendar
places it (●). Every further match is a check (✓ agrees, ✗ disagrees by N days). A calendar without a
match is flagged *not matched* and sits at a placeholder position.

A date that the writer moves to another calendar is converted only when both calendars are placed. Otherwise, and
when one of them has a fault, its words stay, and what the new calendar cannot read is shown as a mistake.

## How a year is built

| Option | What it does |
|---|---|
| Months with set lengths | Months and **days outside months** (festival / extra days) in order; each with a name, short name, length, colour and group (season or quarter) |
| Months follow a moon | Each month runs from one new moon of the chosen moon to the next (29 or 30 days for a 29.53-day moon); the year is a number of such months |
| A running count | No years: days counted in nested units (e.g. 20 days, 18 of those, 20, 20), written like 9.12.11.5.18 |
| Only in some years | Any month or festival day can exist only when a leap rule applies (leap months, leap festivals) or only when it doesn't |
| Days outside months and the week | They pause the week, or take part in it |
| A month's own week | A month can have its own week that restarts at its start |

## Leap rules

A rule picks years; in those years it can add or remove days from months, and months or festival days
can be tied to it.

- **Every N years**, counting from a year, with nested exceptions: *every 4, except every 100, but still every 400*.
- **Years in a cycle**: e.g. years 3, 6, 8, 11, 14, 17 and 19 of a 19-year cycle (year *offset + 1* is year 1 of the cycle).
- **Listed years**: one-off decrees.
- **Only from / until** a year, and **only when** other rules apply too (rules combine: a leap day every 4
  years tied to a month that exists every 5 years lands every 20th year).

Lookups stay fast however many rules are stacked: each rule becomes a repeating pattern that is
counted in one step, not year by year.

## Weeks and other cycles

- Week length and names (or numbered days), what a week is called (“tenday”), and whether it runs on
  forever or restarts each year or month. Set which weekday a known day falls on.
- **Cycles of days or years**, alongside the calendar: *wheels* turning together (13 numbers × 20 names,
  repeating every 260 days; 10 stems × 12 branches for named years) or one period split into *parts*
  (18 parts of 20 days + 5). They can restart each year or month.

## Years and eras

- Year 0 or not (without it, the year before 1 is “1 BC” or whatever you call it).
- Years shown as numbers, Roman numerals, or names; era abbreviation before or after.
- The years count on through all eras. **Year 1** is the first year of an era, or any other year you choose.
  Choosing another one gives the years other numbers, and moves no date.
- **Eras** are names for a part of the years, with a count of their own beside the year: “3412”, and
  “412 AM” for the same year. Dates can show the year only, the year of the era behind it, or its name.
- An era starts at a year or on a date. A mid-year era either follows calendar years (its first year is
  partial, and that calendar year belongs to both eras) or runs from anniversary to anniversary. An era
  can **count down** to its end, like BC.
- An era **ends** when the next one begins, at the end of a year, on a date, or not at all. So eras can
  overlap, like a war within an age, and there can be years without one. A date has the era that started
  last, unless you choose another one for that entry. If every year must have an era, turn off *There can
  be years without an era*, and the checks name the ones that have none.
- The timeline shows eras as a **strip** along the line of years, as a **tint** behind the cards, or both.
  Each era has a colour. Eras that overlap get rows of their own in the strip; the tint is that of the era
  that started last. A stretch that must have an era and has none is hatched. The marks on the line stand at
  round years as you count them.
- To set the count of an era, fill in one year of it and the same year of the calendar.
- Adding, changing or removing an era never moves a date.
- **Named years**: give single years a name.

## Moons, seasons, festivals, time

- Any number of moons: average cycle, a known new moon, colour; **erratic** moons wander around their
  average by a fixed pattern (so the sky is the same every time).
- Seasons on fixed dates, or following the sun (they drift when the calendar does); sunrise, sunset,
  weather notes and chance of rain.
- Holidays on a date, on the nth (or last) weekday of a month, or on the first new / full moon after a
  date; every N years, within a range of years.
- Hours per day, minutes per hour, round-the-clock or day/night hours, hour names. Entries can be given
  an hour and minute.

## Reforms

A reform names the last day under the old rules and the first day under the new ones. Dates in
between are skipped (and a mistake when typed: the words stay, with a sign); weekdays keep running. Each reform has its own months and
leap rules (edit them by switching *Rules in force* in the Year and Leap rules sections).

## Date formats

Templates with placeholders: `{d}` day, `{D}` 5th, `{M}` month, `{Ms}` short month, `{m}` month number,
`{Y}` year (with the era, if dates show it), `{y}` year of the era, `{E}`/`{e}` era name/abbreviation, `{w}` weekday, `{wd}` 3rd day
of the week, `{wk}` second (week of the month), `{W}` what a week is called, `{G}` month group, `{S}`
season, `{yn}` year name, `{c:Name}` a cycle, `{d?}` day only for multi-day festivals. Separate templates
for a day, a month, a year and a day outside months.

## Checks

- **Faults** are counted beside *Done*, and do not stop it. Until they are repaired, the entries whose dates
  need that calendar have no place in time; their words stay. Such a fault is: a month with no days, rules that make a month shorter than 0 days, a rule that
  depends on itself, a cycle position outside its cycle, a reform before the one before it, an era
  counting down without an end, a use range that ends before it starts, …
- **Warnings**: seasons drifting against the sun’s year, lunar months that drift from their moon,
  duplicate names, rules that do nothing yet, an era that ends before it starts, years without an era
  where every year must have one.
- **Facts**: average year, shortest and longest year, how often the leap pattern repeats, how often
  dates fall on the same weekdays again, the next years each rule applies, the weekday of the next New
  Year, how often each cycle repeats.

A field that can't use what is typed, such as “ten” for a number of days, keeps the text and says which value
counts. The file has no place for such a text, so *Done*, *Cancel* and Escape ask before it is gone.

## In the files

`project.json` holds `calendars` (main first) and `matches`; the viewing calendar is `view.calendar`.
A date tag written in a calendar other than the main one carries `calendar: <id>` in the entry’s
header. Projects from earlier versions convert on opening.

The year in an entry’s file is counted from the calendar’s first count, not from the year that you chose as
year 1: with year 1 at −3000, the file says 411 where the app shows 3412. So choosing another year 1 changes
`project.json` (`yearOne`) and no entry. An era that you chose for a date stands with its year, as `era`.

A year that the calendar does not have, such as 0 or “0 BC”, stands there as you typed it, with `typed: true`.
When the calendar gets that year (*There is a year 0*), it becomes an ordinary one.

## Later

All calendars share one day length (24 hours by default). The engine converts through a single
offset per calendar, so calendars with a different day length can be added later by adding a ratio
next to it.
