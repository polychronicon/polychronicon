import type { Put } from './aside';
import { standardCalendar } from './cal/templates';
import type { CalendarDef, CalendarMatch } from './cal/types';
import { makeId } from './id';

export { makeId };

export type EntryType = 'scene' | 'lore' | 'map';

export const ENTRY_TYPES: { id: EntryType; label: string }[] = [
  { id: 'scene', label: 'Scene' },
  { id: 'lore', label: 'Lore' },
  { id: 'map', label: 'Map' },
];

/** The type as a file or the clipboard gives it. "bible" is Lore since version 0.8; anything unknown is a scene. */
export const readType = (v: unknown): EntryType => (v === 'bible' ? 'lore' : (ENTRY_TYPES.find((t) => t.id === v)?.id ?? 'scene'));

export interface Tag {
  type: string;
  value: string;
  /** time tags: the calendar the date is written in (missing = the main calendar) */
  calendar?: string;
  /** the entry this tag refers to (its value follows the entry's title) */
  entry?: string;
  /** a year tag: the era that the writer chose for the date (missing = by date) */
  era?: string;
  /** a year tag: the calendar has no such year, as with 0, so `value` is what the writer typed and not the calendar's own year */
  typed?: true;
}

/** Built-in time tag types. Any other tag type is free text (character, place, thread...). */
export const TIME_TAG_TYPES = ['era', 'year', 'month', 'day', 'hour', 'minute', 'count'] as const;
export type TimeTagType = (typeof TIME_TAG_TYPES)[number];
export const isTimeTag = (t: Tag) => (TIME_TAG_TYPES as readonly string[]).includes(t.type);

export interface Entry {
  id: string;
  title: string;
  type: EntryType;
  /** project-relative path of the background image, e.g. assets/abc.png */
  image?: string;
  tags: Tag[];
  /** Markdown body */
  body: string;
  /** user category; when unset the entry is grouped by its era */
  category?: string;
  /** left off the timeline (still in the entry list, the writing view and the files) */
  hidden?: boolean;
  created: string;
  updated: string;
  /** header keys this app doesn't know about, preserved on save */
  extra?: Record<string, unknown>;
}

export interface Link {
  id: string;
  source: string;
  target: string;
  /** why these entries are connected; may be empty */
  note: string;
}

/**
 * The place of a card: a row, and a moment on the line of years. A card with a date stands at its date all the same, unless it is off it.
 * docs/designs/free-placement.md
 */
export interface ManualPos {
  /** a (fractional) day number */
  tDay: number;
  /**
   * Before the first date or after the last one: the distance to that date (`tDay`) in canvas pixels, the same at every zoom. Without any date
   * in the project: the distance to where the drawing starts. Missing: the place is at `tDay` itself.
   */
  dx?: number;
  lane: number;
  /** excluded from auto-arrange: keeps this spot even when auto-arrange is on */
  pinned?: boolean;
  /** a card with a date that the writer dragged away from it. A `tDay` beside the date says nothing without this: older files are full of those. */
  offDate?: boolean;
}

/** One item of a novel: a scene (any entry), or the start of a chapter that runs until the next one. */
export type NovelItem = { scene: string } | { chapter: string; title: string };

/** A named, ordered list of scenes. A scene whose entry file is missing keeps its place in `contents`. */
export interface Novel {
  id: string;
  name: string;
  contents: NovelItem[];
}

/** Where the writer was in a novel: the scene or chapter, and how far into it (0 = its start). The text can have changed since. */
export interface Place {
  item: string;
  at: number;
}

export type PaneLayout = 'single' | 'columns' | 'rows' | 'grid';

export interface PaneState {
  tabs: string[];
  active: string | null;
}

/** The writing workspace: which view is showing, how the panes are split, what is open where. */
export interface WorkspaceState {
  mode: 'timeline' | 'write' | 'novel';
  layout: PaneLayout;
  /** always four panes; the layout decides how many are visible */
  panes: PaneState[];
  focused: number;
  /** split ratios, 0.15–0.85 */
  split: { x: number; y: number };
  sidebar: boolean;
  details: boolean;
  /** how the entry list is grouped: 'category' | 'era' | 'type' | 'none' | 'tag:<type>' */
  listGroup: string;
  /** collapsed group keys in the entry list */
  collapsed: string[];
  /** the entry list next to the timeline is open */
  timelineList: boolean;
  /** the last novel shown */
  novel?: string;
  /** the place in each novel, by its id */
  places?: Record<string, Place>;
  /** only in projects that were saved before there were places: the scene of the last novel. It goes when that novel gets a place. */
  novelScene?: string;
}

export const VISIBLE_PANES: Record<PaneLayout, number[]> = { single: [0], columns: [0, 1], rows: [0, 1], grid: [0, 1, 2, 3] };

export function defaultWorkspace(): WorkspaceState {
  return {
    mode: 'timeline',
    layout: 'single',
    panes: [0, 1, 2, 3].map(() => ({ tabs: [], active: null })),
    focused: 0,
    split: { x: 0.5, y: 0.5 },
    sidebar: true,
    details: true,
    listGroup: 'category',
    collapsed: [],
    timelineList: false,
  };
}

/** how far the whole view can be zoomed out and in */
export const VIEW_ZOOM = { min: 0.2, max: 2.5 };

export interface ViewSettings {
  /** the zoom through time */
  pxPerDay: number;
  /** The zoom of the whole view. Together with `pxPerDay` it makes the level that is shown, so both come back. Not there until the writer has zoomed. */
  zoom?: number;
  /** auto-arrange, which only the writer turns on. In `project.json` it is `arrange`; the `autoLayout` of older files says nothing. */
  autoLayout: boolean;
  /** the view: 'compact' squeezes long empty stretches of time; 'true' keeps time strictly to scale; 'room' keeps it too, but no two dates closer than a card needs */
  scaleMode: 'compact' | 'true' | 'room';
  /** The view that the writer chose, only while Compact stands in for it (`scaleMode` is 'compact' then): at this level its cards would be out of sight. See `chosenView`. */
  chosen?: 'true' | 'room';
  /** where the time axis sits: entries only below it (top), around it (middle) or above it (bottom) */
  axisAlign: 'top' | 'middle' | 'bottom';
  /** free placement: cards stand at their places in `Project.free`, and auto-arrange has no effect */
  free?: true;
  /** in free placement: the line of years is hidden */
  hideLine?: true;
  /** in free placement: how far the line of years is moved sideways from where it is otherwise, in px. Like the zoom, it only says how the window looks. */
  lineAt?: number;
  workspace: WorkspaceState;
  /** the calendar dates are shown in (the viewing calendar) */
  calendar: string;
  /** the calendar viewed before, for quick swapping */
  prevCalendar?: string;
}

/** The view that the writer chose, which is not the one that is shown while Compact stands in for it. */
export const chosenView = (v: Pick<ViewSettings, 'scaleMode' | 'chosen'>): ViewSettings['scaleMode'] => (v.scaleMode === 'compact' ? (v.chosen ?? 'compact') : v.scaleMode);

export interface Project {
  name: string;
  /** the first calendar is the main one; the others are matched to it */
  calendars: CalendarDef[];
  matches: CalendarMatch[];
  /** custom (non-time) tag types the user has created */
  tagTypes: string[];
  /** colour per tag type */
  tagColors: Record<string, string>;
  /** per entry type: do new entries start on the timeline? (missing = yes) */
  typeDefaults: Partial<Record<EntryType, { timeline: boolean }>>;
  /** user categories for entries, in display order */
  categories: string[];
  entries: Record<string, Entry>;
  links: Link[];
  manual: Record<string, ManualPos>;
  /** The places in free placement: the top left corner of each card, in px. Missing until the writer first turns that on. */
  free?: Record<string, FreePos>;
  /** The room on the line by hand, as it was when connections last would have changed it (`keepRoom` in places.ts). Missing until then. */
  room?: Room[];
  /** The mistakes that the writer said are on purpose: `setMeant` in mistakes.ts. Missing when there is none. */
  meant?: Meant[];
  /** what the files hold and the app can't show; missing when there is nothing. See aside.ts. */
  aside?: Aside;
  /** The files of entries and novels that can't be read. Missing when there is none, and never saved: they are looked for at each opening. See damaged.ts. */
  damaged?: Damaged[];
  /** By the path of a damaged file: the calendar that was the main one when it was last read, when that is another one now. See `noteMain`. */
  mainWas?: Record<string, string>;
  novels: Novel[];
  view: ViewSettings;
}

/** Names one mistake as it is now: with other words it is another one. A `kind` that this version does not know is kept as it is. */
export interface Meant {
  kind: string;
  /** the entries that it is about, or the calendar */
  on: string[];
  /** which of several */
  part?: string;
  words: string[];
}

/** Room on the line: the dated entries at both ends of a stretch, and for how many cards without a date it is made. */
export type Room = [from: string, to: string, cards: number];

export interface FreePos {
  x: number;
  y: number;
}

export interface Aside {
  links: Put<Link>[];
  manual: Put<[id: string, ManualPos]>[];
  free?: Put<[id: string, FreePos]>[];
  /** the open tabs as the file has them, with those of missing entries; counts as long as `shown` is what is open */
  tabs?: { shown: WorkspaceState['panes']; inFile: WorkspaceState['panes'] };
  /** timeline.json was not there. It can still come, so nothing is written in its place until the writer connects or places a card. */
  noTimeline?: true;
  /** of novels whose files are damaged: the places in them, and that one of them was shown last */
  novels?: { places: Put<[id: string, Place]>[]; last?: { novel: string; novelScene?: string } };
}

export interface Damaged {
  path: string;
  /** of the entry or the novel, as far as the file and its name say */
  id: string;
  /** what is wrong with it, for the writer */
  reason: string;
  /** what is in it; '' when the system could not read it */
  text: string;
  /** another file of the same entry or novel, which can be read, and which would get the name of this one */
  beside?: string;
}

export const FORMAT_ID = 'polychronicon-project';
/** 3: after version 1.0.1. It counts once for all changes since then (docs/UPCOMING.md), so do not raise it again before the next release. */
export const FORMAT_VERSION = 3;

export function newProject(name: string): Project {
  const cal = standardCalendar();
  return {
    name,
    calendars: [cal],
    matches: [],
    tagTypes: ['character', 'location', 'thread'],
    tagColors: {},
    typeDefaults: {},
    categories: [],
    entries: {},
    links: [],
    manual: {},
    novels: [],
    view: { pxPerDay: 0.5, autoLayout: false, scaleMode: 'compact', axisAlign: 'middle', workspace: defaultWorkspace(), calendar: cal.id },
  };
}

/** whether a new entry of this type starts on the timeline */
export function startsOnTimeline(p: Pick<Project, 'typeDefaults'>, type: EntryType): boolean {
  return p.typeDefaults?.[type]?.timeline !== false;
}

export function newEntry(title = 'Untitled', type: EntryType = 'scene'): Entry {
  const now = new Date().toISOString();
  return { id: makeId('e'), title, type, tags: [], body: '', created: now, updated: now };
}
