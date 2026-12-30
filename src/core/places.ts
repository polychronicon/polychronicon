// The places of the cards on the timeline: docs/designs/free-placement.md
//
// With auto-arrange off, every card that shows has a place in `manual`. A change passes through `keepPlaces`, which gives new cards their
// place, and keeps the others where they are when dates come, go or change.

import { buildGraph } from './graph';
import { type LayoutInput, type LayoutResult, layoutTimeline, mirrorLane, placeAt, placeX, zoomToFit } from './layout';
import { isTimeTag, type ManualPos, type Project } from './model';
import { dayOfFn } from './ops';
import { timelineView } from './visibility';

/** The layout of a project. Hidden entries are left out; the cards around them stay in order through bridges. */
export function layoutOf(p: Project, opts: Partial<LayoutInput> = {}): LayoutResult {
  const v = timelineView(p);
  return layoutTimeline({
    graph: buildGraph(v.visible, [...v.links, ...v.bridges.map((b) => ({ id: b.id, source: b.source, target: b.target, note: '' }))]),
    dayOf: dayOfFn(p),
    pxPerDay: p.view.pxPerDay,
    autoLayout: p.view.autoLayout,
    manual: p.manual,
    scaleMode: p.view.scaleMode,
    axisAlign: p.view.axisAlign,
    ...opts,
  });
}

/** Has a card on the timeline another date, or is there one more or less? Not only the first or the last date counts: cards stand between them. */
function datesDiffer(a: Project, b: Project): boolean {
  if (a.calendars !== b.calendars || a.matches !== b.matches) return true;
  if (a.entries === b.entries) return false;
  const dateOf = (p: Project, id: string) => {
    const e = p.entries[id];
    return e && !e.hidden ? JSON.stringify(e.tags.filter(isTimeTag)) : '[]';
  };
  for (const id in a.entries) if (a.entries[id] !== b.entries[id] && dateOf(a, id) !== dateOf(b, id)) return true;
  for (const id in b.entries) if (!a.entries[id] && dateOf(b, id) !== '[]') return true;
  return false;
}

/** Is timeline.json still to come? Then no card gets a place by itself: that would write another file where it belongs, without the connections. */
const waits = (p: Project) => !!p.aside?.noTimeline && !p.links.length && !Object.keys(p.manual).length;

/** `manual`, with a place for every card without one that shows in `p`: where it stands there. */
function whereTheyStand(p: Project, manual: Project['manual']): Project['manual'] {
  const { pos, scale } = layoutOf(p);
  const all = { ...manual };
  for (const [id, q] of pos) if (!all[id]) all[id] = { ...placeAt(scale, q.own), lane: q.lane };
  return all;
}

/** The project after a change, `was` before it, with a place for every card. The same object when there is nothing to do. */
export function keepPlaces(was: Project, now: Project): Project {
  const auto = now.view.autoLayout;
  if (was.entries === now.entries && was.links === now.links && was.manual === now.manual && was.calendars === now.calendars && was.matches === now.matches && was.view.autoLayout === auto) return now;
  if (waits(now)) return now;
  if (waits(was) && !auto) now = { ...now, manual: Object.fromEntries(Object.entries(whereTheyStand(was, now.manual)).filter(([id]) => now.entries[id])) };
  const dates = datesDiffer(was, now);
  const lacks = () => !auto && timelineView(now).visible.some((id) => !now.manual[id]);
  if (!dates && !lacks()) return now;

  let p = now;
  let stoodRight: Set<string> | undefined;
  if (dates) {
    const before = layoutOf(was);
    p = { ...now, manual: afterDates(was, now, before) };
    stoodRight = new Set([...before.pos].filter(([id, q]) => !q.wrong && was.manual[id] === now.manual[id]).map(([id]) => id));
  }
  const layout = layoutOf(p, { stoodRight });
  const manual = { ...p.manual };
  let changed = p.manual !== now.manual;
  for (const [id, q] of layout.pos) {
    const m = manual[id];
    if (m ? !q.moved : auto) continue;
    manual[id] = { ...placeAt(layout.scale, q.own), lane: m?.lane ?? q.lane, ...(m?.pinned ? { pinned: true } : {}) };
    changed = true;
  }
  return changed ? { ...p, manual } : now;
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
  for (const [id, q] of layoutOf(next, zoom ? { pxPerDay: zoom } : {}).pos) {
    const x = pos.get(id)!.x;
    if (!q.dated && Math.abs(q.x - x) > 0.5) manual[id] = tidy({ ...manual[id], dx: undefined, ...placeAt(scale, x) });
  }
  return next;
}
