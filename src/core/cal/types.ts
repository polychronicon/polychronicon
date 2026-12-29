// Calendar definitions.
//
// Every calendar translates one shared, continuous count of days. A calendar's own
// "local" day 0 is the first day of its year 0 (or the zero of its running count);
// matching calendars to each other fixes how far apart their local day 0s are.
//
// A calendar is a structure (how a year is built, plus leap rules) with layers on
// top: weeks and other day cycles, eras and year names, moons, seasons, festivals,
// time of day and date formats. Reforms swap the structure from a given date on.
//
// (All days are the same length for now. If calendars with other day lengths are
// added later, conversion gains a ratio next to the epoch; nothing here assumes
// otherwise outside system.ts.)

export type CalendarKind = 'solar' | 'lunar' | 'lunisolar' | 'count' | 'custom';

/** How a year is built. */
export type StructureMode =
  /** fixed month lengths plus leap rules */
  | 'year'
  /** each month runs from one new moon of a chosen moon to the next */
  | 'moon'
  /** no years at all: a running count of days in nested units */
  | 'count';

export interface YearItem {
  id: string;
  /** a month, or days that belong to no month (festival / epagomenal days) */
  kind: 'month' | 'intercalary';
  name: string;
  short?: string;
  /** base length in days (ignored when months follow a moon) */
  days: number;
  color?: string;
  /** month group: consecutive items sharing a group name form a season / quarter */
  group?: string;
  /** days outside months: do they take part in the week? (default: no, the week pauses) */
  inWeek?: boolean;
  /** the item only exists in years where `rule` fires (or, with `not`, where it doesn't) */
  when?: { rule: string; not?: boolean };
  /** a month with its own week, restarting at the start of the month */
  week?: string[];
}

export interface LeapCondition {
  /** every N years / positions inside an N-year cycle / an explicit list of years */
  kind: 'every' | 'cycle' | 'years';
  /** 'every': the interval. 'cycle': the cycle length */
  every: number;
  /** shifts which years count: a year counts when (year - offset) is a multiple */
  offset: number;
  /** 'every' only: "except every M, but still every P, ..." — each step nests in the one before */
  except: { every: number; offset: number }[];
  /** 'cycle' only: 1-based positions in the cycle; year (offset + 1) is position 1 */
  positions: number[];
  /** 'years' only: absolute years */
  years: number[];
  /** the rule only applies from / until these absolute years (inclusive) */
  from?: number;
  until?: number;
  /** the rule only fires when these other rules fire too */
  also: string[];
}

export interface LeapRule extends LeapCondition {
  id: string;
  name: string;
  /** days added to (or removed from) items in years where the rule fires */
  effects: { item: string; days: number }[];
}

export interface CountUnit {
  name: string;
  /** how many of the previous (smaller) unit make one of this; the first unit is 1 day */
  size: number;
}

export interface Structure {
  mode: StructureMode;
  items: YearItem[];
  rules: LeapRule[];
  /** 'moon' mode: which moon the months follow */
  moon?: string;
  /** 'moon' mode: which new moon (counted from the moon's epoch) starts year 0 */
  lunationOffset?: number;
  /** 'count' mode, smallest unit first */
  units?: CountUnit[];
}

/** A date written in a calendar's own terms. `item` indexes structure.items. */
export interface DateParts {
  year: number;
  item: number;
  day: number;
}

export interface Reform {
  id: string;
  name: string;
  /** the last date under the rules before this reform */
  after: DateParts;
  /** the first date under the new rules (the day after `after`) */
  from: DateParts;
  structure: Structure;
}

export interface Week {
  /** what a week is called: "week", "tenday", ... */
  name: string;
  /** weekday names; when empty, `length` days numbered 1..length */
  names: string[];
  length: number;
  /** whether the week runs on forever, or restarts with every year / month */
  reset: 'never' | 'year' | 'month';
  /** which weekday (0-based) the first counted day falls on */
  offset: number;
}

export interface Era {
  id: string;
  name: string;
  abbr: string;
  /** when the era begins; null = from the beginning of time (only for counting down) */
  start: { year: number; item?: number; day?: number } | null;
  /** the number of the era's first year (usually 1) */
  firstYear: number;
  /** 'down' eras count down towards the start of the next era (like BC) */
  direction: 'up' | 'down';
  /** 'calendar': era years follow calendar years, so the first one can be partial.
   *  'anniversary': era years run from the start date to its anniversary. */
  mode: 'calendar' | 'anniversary';
  /** The last day; a year or month alone means its last day. Without it, the era ends when the next one begins. */
  end?: { year: number; item?: number; day?: number } | 'never';
  /** of the strip and the tint */
  color?: string;
}

export interface Moon {
  id: string;
  name: string;
  /** average length of a full cycle in days */
  cycle: number;
  /** local day of a new moon */
  offset: number;
  color?: string;
  /** 0..0.9: how far each new moon may wander from its average time, as a share of the cycle */
  erratic?: number;
  seed?: number;
}

export interface Wheel {
  name?: string;
  length: number;
  /** names for each position; when absent, numbers from `first` */
  names?: string[];
  first: number;
  /** position on day / year 0 */
  offset: number;
}

/** Parallel cycles of days or years: market days, sacred counts, named year cycles. */
export interface Cycle {
  id: string;
  name: string;
  unit: 'day' | 'year';
  /** 'wheels': several wheels turning together (13 numbers × 20 names).
   *  'segments': one period split into named parts (18 parts of 20 days + 5). */
  type: 'wheels' | 'segments';
  wheels: Wheel[];
  segments: { name: string; days: number }[];
  /** number of the first day inside a segment (0 or 1) */
  segFirst: number;
  offset: number;
  /** day cycles: run on forever, or restart each year / month */
  reset: 'never' | 'year' | 'month';
}

export interface Season {
  id: string;
  name: string;
  color?: string;
  /** calendar seasons: first day */
  start: { item: number; day: number };
  /** solar seasons: where in the solar year it starts, 0..1 */
  startFraction: number;
  sunrise?: string;
  sunset?: string;
  temperature?: string;
  /** chance of rain or snow, percent */
  precipitation?: number;
}

export type FestivalRule =
  | { kind: 'date'; item: number; day: number }
  /** the nth (1..5, or -1 = last) given weekday of an item */
  | { kind: 'weekday'; item: number; weekday: number; nth: number }
  /** the first new / full moon on or after a date */
  | { kind: 'moon'; moon: string; phase: 'new' | 'full'; item: number; day: number };

export interface Festival {
  id: string;
  name: string;
  color?: string;
  rule: FestivalRule;
  /** held every N years (1 = yearly) counting from `offset` */
  every: number;
  offset: number;
  from?: number;
  until?: number;
}

export interface TimeOfDay {
  hours: number;
  minutes: number;
  /** 'daynight': the first half of the hours belong to the day, the rest to the night */
  scheme: 'equal' | 'daynight';
  hourNames: string[];
}

export interface DateFormats {
  date: string;
  month: string;
  year: string;
  /** a day outside months */
  intercalary: string;
}

export interface CalendarDef {
  id: string;
  name: string;
  kind: CalendarKind;
  notes?: string;
  structure: Structure;
  reforms: Reform[];
  week: Week;
  cycles: Cycle[];
  /** whether year 0 exists; without it the year before 1 is "1 <beforeLabel>" */
  yearZero: boolean;
  beforeLabel: string;
  yearStyle: 'number' | 'roman' | 'name';
  eraPosition: 'after' | 'before';
  eras: Era[];
  /** the own year that the writer sees as year 1; missing = 1 */
  yearOne?: number;
  /** where eras show: along the line of years (on unless false), behind the cards, and beside the year in a date */
  eraStrip?: boolean;
  eraTint?: boolean;
  eraInDates?: 'year' | 'name';
  /** false: a year without an era is a mistake */
  eraGaps?: boolean;
  /** The eras from before their first change. Saved dates are read by these, so that no later change of an era moves a date. */
  erasAtFirst?: Era[];
  yearNames: { year: number; name: string }[];
  moons: Moon[];
  /** length of the sun's year in days, for drift checks and solar seasons */
  solarYear?: number;
  seasonMode: 'calendar' | 'solar';
  /** solar seasons: local day on which a solar year begins */
  solarOffset: number;
  seasons: Season[];
  festivals: Festival[];
  time: TimeOfDay;
  formats: DateFormats;
  /** dates outside this range show as "—" (the calendar wasn't in use) */
  inUse: { from?: DateParts; until?: DateParts };
}

/** How two calendars line up: a date pair, or one entry dated in both. */
export interface CalendarMatch {
  id: string;
  a: string;
  b: string;
  kind: 'dates' | 'event';
  aDate?: DateParts;
  bDate?: DateParts;
  /** for 'count' calendars the date is a day count instead */
  aCount?: number;
  bCount?: number;
  entry?: string;
}

export const DEFAULT_FORMATS: DateFormats = {
  date: '{d} {M} {Y}',
  month: '{M} {Y}',
  year: '{Y}',
  intercalary: '{M} {Y}',
};
