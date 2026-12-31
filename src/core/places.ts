// The places of the cards on the timeline: docs/designs/free-placement.md
//
// With auto-arrange off, every card that shows has a place in `manual`. A change passes through `keepPlaces`, which gives new cards their
// place, and keeps the others where they are when dates come, go or change.

import { buildGraph } from './graph';
import { CARD_H, CARD_W, isRoom, type LayoutInput, type LayoutResult, layoutTimeline, mirrorLane, type NodePos, placeAt, placeX, roomNeeds, roomWidths, ROW_H, type Rows, rowsOf, STEP_PX, yToLane, zoomToFit } from './layout';
import { type FreePos, isTimeTag, type ManualPos, type Project, type Room } from './model';
import { dayOfFn } from './ops';
import { sideBySide } from './sideBySide';
import { topoOrder } from './graph';
import { timelineView } from './visibility';

/** The entries and connections that the timeline is drawn from. */
function graphOf(p: Project) {
  const v = timelineView(p);
  return buildGraph(v.visible, [...v.links, ...v.bridges.map((b) => ({ id: b.id, source: b.source, target: b.target, note: '' }))]);
}

/** The layout of a project without free placement. Hidden entries are left out; the cards around them stay in order through bridges. */
export function layoutOf(p: Project, opts: Partial<LayoutInput> = {}): LayoutResult {
  const input: LayoutInput = {
    graph: graphOf(p),
    room: p.room,
    dayOf: dayOfFn(p),
    pxPerDay: p.view.pxPerDay,
    autoLayout: p.view.autoLayout,
    manual: p.manual,
    scaleMode: p.view.scaleMode,
    axisAlign: p.view.axisAlign,
    ...opts,
  };
  if (input.scaleMode === 'compact' && !input.wide && !input.asBefore && !input.rows) input.rows = knownRows(p, input);
  return layoutTimeline(input);
}

/** the rows that were worked out last: they stay the same while the wheel turns or something is typed */
const lastRows: { p: Project; input: LayoutInput; rows: Rows }[] = [];
function knownRows(p: Project, input: LayoutInput): Rows {
  const at = lastRows.findIndex(
    (r) => r.input.manual === input.manual && r.input.autoLayout === input.autoLayout && r.input.axisAlign === input.axisAlign && r.input.stoodRight === input.stoodRight && sameCards(r.p, p),
  );
  const known = at < 0 ? { p, input, rows: rowsOf(input) } : lastRows.splice(at, 1)[0];
  lastRows.unshift(known);
  lastRows.length = Math.min(lastRows.length, 4);
  return known.rows;
}

/** What the layout is for: the room beside the line of years, and in the compact scale the number of rows that there is height for. */
export type Shown = Partial<LayoutInput> & { fits?: number };

/** The layout as it is drawn outside free placement: in the compact scale the cards stand side by side where they have no room. */
function drawnLayout(p: Project, { fits, ...opts }: Shown): LayoutResult {
  const graph = opts.graph ?? graphOf(p);
  const layout = layoutOf(p, { ...opts, graph });
  return layout.order ? sideBySide(layout, graph, opts.axisHalf, fits) : layout;
}

/** The layout as the writer sees it: in free placement every card is at its free place. One without stands where it does otherwise. */
export function shownLayout(p: Project, opts: Shown = {}): LayoutResult {
  const layout = drawnLayout(p, opts);
  if (!p.view.free) return layout;
  const pos = new Map<string, NodePos>();
  for (const [id, q] of layout.pos) {
    const { x, y } = p.free?.[id] ?? q;
    pos.set(id, { x, y, own: x, lane: yToLane(y, opts.axisHalf), dated: q.dated, held: true, pinned: false }); // no `dateX` and no `wrong`: nothing is off its date here
  }
  return { ...layout, pos, free: true };
}

const dateOf = (p: Project, id: string) => {
  const e = p.entries[id];
  return e && !e.hidden ? JSON.stringify(e.tags.filter(isTimeTag)) : '[]';
};

/** Has a card on the timeline another date, or is there one more or less? Not only the first or the last date counts: cards stand between them. */
function datesDiffer(a: Project, b: Project): boolean {
  if (a.calendars !== b.calendars || a.matches !== b.matches) return true;
  if (a.entries === b.entries) return false;
  for (const id in a.entries) if (a.entries[id] !== b.entries[id] && dateOf(a, id) !== dateOf(b, id)) return true;
  for (const id in b.entries) if (!a.entries[id] && dateOf(b, id) !== '[]') return true;
  return false;
}

/** Is timeline.json still to come? Then no card gets a place by itself: that would write another file where it belongs, without the connections. */
const waits = (p: Project) => !!p.aside?.noTimeline && !p.links.length && !Object.keys(p.manual).length && !Object.keys(p.free ?? {}).length;

/** `manual`, with a place for every card without one that shows in `p`: where it stands there. */
function whereTheyStand(p: Project, manual: Project['manual']): Project['manual'] {
  const { pos, scale } = layoutOf(p);
  const all = { ...manual };
  for (const [id, q] of pos) if (!all[id]) all[id] = { ...placeAt(scale, q.own), lane: q.lane };
  return all;
}

/**
 * The project after a change, `was` before it, with a place for every card, also in free placement once that was used. The same object
 * when there is nothing to do. `axisHalf` and `fits`: how the cards stand on the screen (`Shown`).
 */
export function keepPlaces(was: Project, now: Project, axisHalf?: number, fits?: number): Project {
  if (waits(now)) return now;
  return keepFree(was, keepManual(was, keepRoom(was, now)), { axisHalf, fits });
}

/** Do the same cards show, with the same dates and connections? Typing does. */
function sameCards(was: Project, now: Project): boolean {
  if (was.links !== now.links || datesDiffer(was, now)) return false;
  if (was.entries === now.entries) return true;
  const ids = Object.keys(now.entries);
  return ids.length === Object.keys(was.entries).length && ids.every((id) => !!was.entries[id] && !was.entries[id].hidden === !now.entries[id].hidden);
}

const given = new WeakSet<Project>();
/** A project that brings its line with it, as an earlier version that is restored: no room is written down for what changed. */
export function withItsLine(p: Project): Project {
  given.add(p);
  return p;
}

/**
 * With auto-arrange off, a connection that is made or removed, or a card that is hidden or deleted, changes no room on the line, or cards
 * and years would move. The room is written down the first time it would. A new card gets its room, as ever. Once written down, it is
 * kept up also with auto-arrange on, which does not read it.
 */
function keepRoom(was: Project, now: Project): Project {
  const kept = now.room;
  if (given.has(now) || waits(was) || (now.view.autoLayout && !kept) || (kept && !Array.isArray(kept)) || sameCards(was, now)) return now;
  const [g, day] = [graphOf(now), dayOfFn(now)];
  const needs = roomNeeds(g, topoOrder(g), day);
  const added = needs.filter((n) => !was.entries[n.card]).map((n) => n.room);
  const [before, dayWas] = [graphOf(was), dayOfFn(was)];
  const asWas = kept ?? roomNeeds(before, topoOrder(before), dayWas).map((n) => n.room);
  // an end that lost its date, is hidden or is gone: another card of that date holds the room
  const holder = (id: string) => {
    const d = day(id) === null || !g.preds.has(id) ? dayWas(id) : null;
    return d === null ? id : (g.ids.find((x) => day(x) === d) ?? id);
  };
  // each stretch once, with the most room that is asked for it
  const room: Room[] = [];
  for (const line of [...asWas, ...added]) {
    if (!isRoom(line)) {
      room.push(line);
      continue;
    }
    const [a, b, n] = [holder(line[0]), holder(line[1]), line[2]];
    const at = room.findIndex((x) => isRoom(x) && x[0] === a && x[1] === b);
    if (at < 0) room.push([a, b, n]);
    else if (room[at][2] < n) room[at] = [a, b, n];
  }
  if (kept) return JSON.stringify(room) === JSON.stringify(kept) ? now : { ...now, room };
  // Both with the dates of now, so that a change of dates alone writes nothing down; but not where a date stays and only its card goes.
  const handedOn = before.ids.some((id) => holder(id) !== id);
  const expected = handedOn ? roomWidths(room, day) : roomWidths(roomNeeds(before, topoOrder(before), day).map((n) => n.room), day);
  for (const [key, width] of roomWidths(added, day)) expected.set(key, Math.max(width, expected.get(key) ?? 0));
  const computed = roomWidths(needs.map((n) => n.room), day);
  if (computed.size === expected.size && [...computed].every(([key, width]) => expected.get(key) === width)) return now;
  return { ...now, room };
}

function keepManual(was: Project, now: Project): Project {
  const auto = now.view.autoLayout;
  if (!waits(was) && was.entries === now.entries && was.links === now.links && was.manual === now.manual && was.calendars === now.calendars && was.matches === now.matches && was.view.autoLayout === auto) return now;
  if (waits(was) && !auto) now = { ...now, manual: Object.fromEntries(Object.entries(whereTheyStand(was, now.manual)).filter(([id]) => now.entries[id])) };
  const dates = datesDiffer(was, now);
  const lacks = () => !auto && timelineView(now).visible.some((id) => !now.manual[id]);
  if (!dates && !lacks()) return now;
  // A card that showed without a place, as one whose file came before timeline.json, gets the one where it stood, not where the change puts it.
  const unplaced = !auto && !waits(was) ? timelineView(was).visible.filter((id) => !was.manual[id] && !now.manual[id] && now.entries[id]) : [];
  if (unplaced.length) {
    const all = whereTheyStand(was, was.manual);
    const stood = Object.fromEntries(unplaced.map((id) => [id, all[id]]));
    was = { ...was, manual: { ...was.manual, ...stood } };
    now = { ...now, manual: { ...now.manual, ...stood } };
  }

  let p = now;
  let stoodRight: Set<string> | undefined;
  if (dates) {
    const before = layoutOf(was);
    p = { ...now, manual: afterDates(was, now, before) };
    stoodRight = new Set([...before.pos].filter(([id, q]) => !q.wrong && was.manual[id] === now.manual[id]).map(([id]) => id));
  }
  const layout = layoutOf(p, { stoodRight });
  const manual = { ...p.manual };
  let changed = p.manual !== now.manual || !!unplaced.length;
  for (const [id, q] of layout.pos) {
    const m = manual[id];
    if (m ? !q.moved : auto) continue;
    manual[id] = { ...placeAt(layout.scale, q.own), lane: m?.lane ?? q.lane, ...(m?.pinned ? { pinned: true } : {}) };
    changed = true;
  }
  return changed ? { ...p, manual } : now;
}

/** The free places after a change: one for each card without one, and where the line is when dates change. */
function keepFree(was: Project, now: Project, screen: Shown): Project {
  if (!now.free && !now.view.free) return now;
  if (was.entries === now.entries && was.free === now.free && was.view.free === now.view.free && was.calendars === now.calendars && was.matches === now.matches) return now;
  const { visible } = timelineView(now);
  const free: Record<string, FreePos> = Object.fromEntries(Object.entries(now.free ?? {}).filter(([id]) => now.entries[id]));
  let todo = visible.filter((id) => !free[id]);
  const dates = datesDiffer(was, now);
  const same = now.free && Object.keys(free).length === Object.keys(now.free).length;
  if (same && !todo.length && !dates) return now;

  if (todo.length) {
    const stood = shownLayout(was, screen).pos;
    const { pos, scale } = drawnLayout(now, screen);
    const spot = ({ x, y }: FreePos) => ({ x: Math.round(x), y: Math.round(y) });
    // the first time each card starts where it stands
    for (const id of todo) if (stood.has(id)) free[id] = spot(stood.get(id)!);
    todo = todo.filter((id) => !free[id]);
    // A new card starts at the same spot as in the other way. When the card that it is connected with stands elsewhere here, it goes beside that.
    const beside = (id: string) =>
      now.links.flatMap((l) => (l.target === id ? [l.source] : [])).find((n) => free[n]) ?? now.links.flatMap((l) => (l.source === id ? [l.target] : [])).find((n) => free[n]);
    while (todo.length) {
      const id = todo.find((x) => beside(x)) ?? todo[0];
      todo = todo.filter((x) => x !== id);
      const n = beside(id);
      const q = pos.get(id)!;
      const [there, here] = n ? [pos.get(n), free[n]] : [];
      const at = spot(q);
      if (here && !(there && Math.abs(there.x - here.x) <= 1 && Math.abs(there.y - here.y) <= 1)) {
        const near = (d: number, most: number) => Math.max(-most, Math.min(most, d));
        const after = now.links.some((l) => l.source === n && l.target === id);
        at.x = Math.round(here.x + (there ? near(q.x - there.x, STEP_PX) : after ? STEP_PX : -STEP_PX));
        at.y = Math.round(here.y + (there ? near(q.y - there.y, ROW_H) : 0));
      }
      const covers = () => Object.values(free).some((f) => Math.abs(f.x - at.x) < CARD_W && Math.abs(f.y - at.y) < CARD_H);
      if (here) for (let i = 0; i < 50 && covers(); i++) at.y += ROW_H;
      // One without a date and a connection stays in its row, and goes further along it: free places can differ from the others.
      else if (!q.dated && !now.links.some((l) => l.source === id || l.target === id)) while (covers()) at.x += scale.lastDay === null ? STEP_PX : -STEP_PX;
      free[id] = at;
    }
  }

  const view = { ...now.view };
  if (dates) {
    // The line starts at the first date. When that changes, the years on it stay where they were, seen from the first card whose date is
    // the same. The first date of all is written at its card.
    const [a, b] = [layoutOf({ ...was, view: { ...was.view, pxPerDay: now.view.pxPerDay } }).scale, layoutOf(now).scale];
    const [dayWas, day] = [dayOfFn(was), dayOfFn(now)];
    const dated = visible.filter((id) => day(id) !== null).sort((m, n) => day(m)! - day(n)!);
    const both = dated.filter((id) => dateOf(was, id) !== '[]' && dayWas(id) !== null);
    const fixed = both.find((id) => dateOf(was, id) === dateOf(now, id)) ?? both[0];
    if (fixed) view.lineAt = (view.lineAt ?? 0) + a.dayToX(dayWas(fixed)!) - b.dayToX(day(fixed)!);
    else if (dated.length && a.lastDay === null) view.lineAt = free[dated[0]].x;
    if (Math.abs(view.lineAt ?? 0) < 1e-6) delete view.lineAt;
  }
  return { ...now, free, view };
}

/** Free placement on or off. `keepPlaces` gives the cards their places the first time. */
export function placeFreely(p: Project, on: boolean): Project {
  const { free: _, ...view } = p.view;
  return { ...p, view: on ? { ...view, free: true } : view };
}

/** Free places as auto-arrange would have the cards. The places of the other way stay. The room on the line is worked out anew. */
export function arrangeFree(p: Project, axisHalf?: number, fits?: number): Project {
  const { lineAt: _, ...view } = p.view;
  const { room: __, ...rest } = p;
  const { pos } = drawnLayout({ ...rest, manual: {} }, { autoLayout: true, axisHalf, fits });
  return { ...rest, view, free: { ...p.free, ...Object.fromEntries([...pos].map(([id, q]) => [id, { x: Math.round(q.x), y: Math.round(q.y) }])) } };
}

/** The places after a change of dates: each card stays where it is among the others. */
function afterDates(was: Project, now: Project, before: LayoutResult): Project['manual'] {
  const [a, b] = [before.scale, layoutOf(now).scale];
  const [dayWas, day] = [dayOfFn(was), dayOfFn(now)];
  const { visible } = timelineView(now);
  const xWas = (id: string) => before.pos.get(id)?.own ?? (now.manual[id] ? placeX(a, now.manual[id]) : 0);

  // The first date of a project: its card is where the drawing starts from now on.
  let start = 0;
  if (a.lastDay === null && b.lastDay !== null) {
    const first = visible.filter((id) => day(id) === b.originDay);
    start = xWas(first.find((id) => before.pos.has(id)) ?? first[0]);
  }
  // The first or the last date itself moved, and is still that: what has its distance to it goes along.
  const wentTo = (end: number | null, to: number | null) =>
    end !== null && to !== null && end !== to && !visible.some((id) => day(id) === end) && visible.some((id) => day(id) === to && dayWas(id) === end) ? to : null;
  const last = wentTo(a.lastDay, b.lastDay);
  const first = a.lastDay === null ? null : wentTo(a.originDay, b.originDay);

  const carry = (x: number): Pick<ManualPos, 'tDay' | 'dx'> => {
    if (b.lastDay === null) return { tDay: 0, dx: x };
    const d = a.xToDay(x);
    if (d >= b.originDay && d <= b.lastDay && x >= 0 && x <= a.dayToX(a.lastDay!)) return { tDay: d };
    const end = d > b.lastDay ? b.lastDay : b.originDay;
    return placeAt(b, b.dayToX(end) + x - a.dayToX(end));
  };
  const placed = (m: ManualPos): Pick<ManualPos, 'tDay' | 'dx'> => {
    if (a.lastDay === null) return b.lastDay === null ? m : placeAt(b, placeX(a, m) - start);
    if (b.lastDay === null) return carry(placeX(a, m));
    if (m.dx !== undefined && m.dx > 0 && m.tDay === a.lastDay && last !== null) return { tDay: last, dx: m.dx };
    if (m.dx !== undefined && m.dx < 0 && m.tDay === a.originDay && first !== null) return { tDay: first, dx: m.dx };
    if (m.tDay < b.originDay || m.tDay > b.lastDay) return carry(placeX(a, m));
    return m.dx === undefined ? m : placeAt(b, placeX(b, m)); // with a later date than the last one was, it can stand between two now
  };

  const manual = { ...now.manual };
  for (const id of visible) {
    const m = manual[id];
    const dated = day(id) !== null;
    if (dated && !m?.offDate) continue; // it stands at its date
    const old = before.pos.get(id);
    // a date that was taken away: the card stays where it was
    const at = old?.dated && !dated && !old.wrong ? carry(old.x) : m && placed(m);
    if (!at) continue;
    const next: ManualPos = { ...at, lane: m?.lane ?? old!.lane };
    if (at.dx === undefined) delete next.dx;
    if (m?.pinned) next.pinned = true;
    // Without a date nothing is off it. A calendar with a fault takes no date away, only its place.
    if (m?.offDate && (dated || now.entries[id].tags.some(isTimeTag))) next.offDate = true;
    if (JSON.stringify([m?.tDay, m?.dx, m?.offDate]) !== JSON.stringify([next.tDay, next.dx, next.offDate])) manual[id] = tidy(next);
  }
  return manual;
}

const tidy = ({ tDay, dx, lane, pinned, offDate }: ManualPos): ManualPos => ({
  tDay,
  ...(dx === undefined ? {} : { dx }),
  lane,
  ...(pinned ? { pinned } : {}),
  ...(offDate ? { offDate } : {}),
});

/** Turn auto-arrange off: a card without a place gets the one where it stands. */
export function arrangeByHand(p: Project): Project {
  return { ...p, manual: waits(p) ? p.manual : whereTheyStand(p, p.manual), view: { ...p.view, autoLayout: false } };
}

/** Put a card back where it belongs: at its date, or beside the cards that it is connected with. */
export function backToPlace(p: Project, ids: string[]): Project {
  const manual = { ...p.manual };
  const { pos } = layoutOf(p);
  const beside = new Set<string>();
  for (const id of ids) {
    const wrong = pos.get(id)?.wrong;
    if (!wrong) continue;
    if (wrong.kind === 'date') {
      const { offDate: _, dx: __, ...m } = manual[id];
      manual[id] = { ...m, tDay: dayOfFn(p)(id)! };
    } else beside.add(id);
  }
  if (beside.size) {
    const { pos: now, scale } = layoutOf({ ...p, manual }, { stoodRight: beside });
    for (const id of beside) manual[id] = tidy({ ...manual[id], dx: undefined, ...placeAt(scale, now.get(id)!.own) });
  }
  return { ...p, manual };
}

/** The width of the timeline that the places of an older project are taken over for: opening one in the true scale zooms to fit. */
const WIDTH = 1000;

/**
 * A project from up to 1.0.1, where auto-arrange was on unless it was turned off. It is off from now on, and each card stays where it stood.
 * The places of cards that auto-arrange placed were not in sight: they are from an earlier time, and go.
 */
export function takeOverPlaces(p: Project, auto: boolean): Project {
  const dayOf = dayOfFn(p);
  const days = timelineView(p).visible.map(dayOf).filter((d): d is number => d !== null);
  const zoom = p.view.scaleMode === 'true' ? zoomToFit(days, WIDTH) : null;
  const { pos, scale } = layoutOf(p, { autoLayout: auto, asBefore: true, ...(zoom ? { pxPerDay: zoom } : {}) });
  const linked = new Set(p.links.flatMap((l) => [l.source, l.target]));
  const manual: Project['manual'] = {};
  for (const id of new Set([...Object.keys(p.manual), ...pos.keys()])) {
    const m = p.manual[id];
    const q = pos.get(id);
    if (!q) {
      // hidden: it had this place, or auto-arrange would have given it another one
      if (!auto || m.pinned || !linked.has(id)) manual[id] = m;
      continue;
    }
    // a row on the other side of the line of years comes back when the line is moved
    const lane = m && q.held && mirrorLane(m.lane, p.view.axisAlign) === q.lane ? m.lane : q.lane;
    const day = dayOf(id);
    manual[id] = tidy({ ...(day === null ? placeAt(scale, q.own) : { tDay: day }), lane, pinned: m?.pinned });
  }
  const next = { ...p, manual, view: { ...p.view, autoLayout: false } };
  // An out-of-date place was not where the card stood: then it is where it did.
  for (const [id, q] of layoutOf(next, { wide: true, ...(zoom ? { pxPerDay: zoom } : {}) }).pos) {
    const x = pos.get(id)!.x;
    if (!q.dated && Math.abs(q.x - x) > 0.5) manual[id] = tidy({ ...manual[id], dx: undefined, ...placeAt(scale, x) });
  }
  return next;
}
