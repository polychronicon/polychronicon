import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { systemOf } from '../core/cal/system';
import { linksBehind, timelineView } from '../core/visibility';
import { isAdditive, kbd } from './platform';
import { chooseTickScale, describeSpan, generateTicks, labelsShown, type Tick } from '../core/cal/ticks';
import { eraRows, stripEnd } from '../core/cal/eraSpans';
import { shownDate } from '../core/cal/dateLabel';
import { orderReason, type Signs, whyWrongPlace } from '../core/mistakes';
import { reasonsOf, Sign } from './Mistakes';
import { EraStrip, EraTint } from './EraStrip';
import { CARD_H, CARD_W, type LayoutResult, placeAt, placeX } from '../core/layout';
import { CATCH, dragTo, isSideBySide, lineToDate, type Move } from '../core/sideBySide';
import { aroundCards, type Curve, freePoints, type Line, lineBetween, lineTo, needsMoreBends, pathBetween, straight } from '../core/lines';
import { ENTRY_TYPES, type Entry, type EntryType, isTimeTag, type Link, type ManualPos, type Project, VIEW_ZOOM } from '../core/model';
import { checkConnect, putBetween } from '../core/ops';
import type { Settings } from './settings';
import { useAsset } from './useAsset';

/** One or more entries, or one connection. */
export type Selection = { kind: 'entries'; ids: string[] } | { kind: 'link'; id: string } | null;

export const selectedIds = (s: Selection): string[] => (s?.kind === 'entries' ? s.ids : []);
export const selectEntries = (ids: string[]): Selection => (ids.length ? { kind: 'entries', ids } : null);

export interface Viewport {
  x: number;
  y: number;
  scale: number;
}

export type ContextTarget = { kind: 'canvas' } | { kind: 'entry'; id: string } | { kind: 'link'; id: string };

/** Distance of a pinned (top/bottom) time axis from the edge of the canvas, in screen px. */
export const AXIS_EDGE = 46;
/** Room left above the highest and below the lowest card when the middle button reaches the end, in screen px. */
const PAN_EDGE = 16;
/**
 * The browser can't draw far from where `.world` begins: a line is gone from 2^23 pixels of the display, and a card stands wrong from
 * 2^25. So `.world` begins near the view, in steps of this many pixels of the timeline, and a line is drawn no further than one step
 * to either side of that.
 */
const DRAWN_STEP = 2 ** 19;

interface Props {
  root: string;
  project: Project;
  layout: LayoutResult;
  viewport: Viewport;
  setViewport: (v: Viewport | ((v: Viewport) => Viewport)) => void;
  selection: Selection;
  signs: Signs;
  settings: Settings;
  axisHalf: number;
  onSelect: (s: Selection) => void;
  onOpen: (id: string) => void;
  onConnect: (source: string, target: string) => void;
  /** the point of a connection was dropped onto a card */
  onPutBetween: (linkId: string, id: string) => void;
  onMoveMany: (moves: Move[]) => void;
  /** `zoom` gets the pixels per day as they are now, and returns the new ones; `at`: the pointer on the timeline */
  onZoomTime: (zoom: (pxPerDay: number) => number, at: { x: number; y: number }) => void;
  /** the badge with the scale was clicked; `scale` is what it says */
  onScaleMenu: (scale: string, client: { x: number; y: number }) => void;
  onCreateAt: (x: number, y: number) => void;
  onCreateFromDrop: (source: string, title: string, type: EntryType, x: number, y: number) => void;
  onContextMenu: (target: ContextTarget, client: { x: number; y: number }, world: { x: number; y: number }) => void;
  onPointerWorld: (w: { x: number; y: number }) => void;
  /** `top`: where the timeline begins on the screen */
  onResize: (size: { w: number; h: number; top: number }) => void;
  onEditLinkNote: (id: string, note: string) => void;
  onDeleteLink: (id: string) => void;
  onHint: (key: string, msg: string) => void;
}

const TYPE_LABEL: Record<Entry['type'], string> = { scene: 'Scene', lore: 'Lore', map: 'Map' };
export const MIN_PX = 1e-7;
export const MAX_PX = 300;

/**
 * What is being dragged. `cx` and `cy` say where the pointer is in the window. Where that is on the timeline is worked out when it is
 * needed, because the wheel can change the view and the zoom during the drag.
 */
type Drag = { cx: number; cy: number; startX: number; startY: number; moved: boolean } & (
  | { kind: 'pan'; clearOnClick: boolean; middle?: boolean }
  /** `from`: the moment at which the box begins, or in free placement the spot */
  | { kind: 'box'; from: Pick<ManualPos, 'tDay' | 'dx'> | number; y0: number; additive: boolean; base: string[] }
  /** `grab`: where the pointer holds the card `anchor`, from its corner */
  | { kind: 'cards'; anchor: string; ids: string[]; grab: { x: number; y: number }; collapseTo: string | null }
  | { kind: 'connect'; source: string; hover: string | null; valid: boolean; reason?: string }
  /** the point of the connection `link` is dragged, to put a card in its middle */
  | { kind: 'between'; link: Link; hover: string | null; valid: boolean; reason?: string }
);

export function Timeline(props: Props) {
  const { root, project, layout, viewport, setViewport, selection, onSelect, axisHalf, settings } = props;
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  /** What the view is moved from: the place of the pointer, and the view at that moment. The wheel makes it begin anew. */
  const panFrom = useRef<{ x: number; y: number; view: Viewport | null }>({ x: 0, y: 0, view: null });
  const [hoverLink, setHoverLink] = useState<string | null>(null);
  const [hoverCard, setHoverCard] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<{ source: string; wx: number; wy: number } | null>(null);
  const suppressMenuUntil = useRef(0);
  const align = project.view.axisAlign;
  /** in free placement the cards do not belong to the line of years */
  const free = !!layout.free;
  const hideLine = free && !!project.view.hideLine;
  const sel = useMemo(() => new Set(selectedIds(selection)), [selection]);

  useLayoutEffect(() => {
    const el = host.current!;
    const measure = () => {
      const s = { w: el.clientWidth, h: el.clientHeight };
      setSize(s);
      props.onResize({ ...s, top: el.getBoundingClientRect().top });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const r = host.current!.getBoundingClientRect();
      return { x: (clientX - r.left - viewport.x) / viewport.scale, y: (clientY - r.top - viewport.y) / viewport.scale };
    },
    [viewport],
  );

  // Escape cancels whatever is being dragged.
  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDrag(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [drag]);

  // Wheel: time zoom (or visual zoom when nothing is dated, when the line is hidden, or with Ctrl), Shift = pan sideways.
  // Several wheel steps can arrive before the next drawing: each one starts from the newest view and zoom, never from the drawn ones.
  const wheelState = useRef({ hasDates: false });
  wheelState.current = { hasDates: layout.hasDates && !hideLine };
  useEffect(() => {
    const el = host.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      panFrom.current = { x: e.clientX, y: e.clientY, view: null };
      const { hasDates } = wheelState.current;
      const r = el.getBoundingClientRect();
      const cx = e.clientX - r.left;
      const cy = e.clientY - r.top;
      if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey && !e.metaKey)) {
        const d = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX;
        setViewport((now) => ({ ...now, x: now.x - d }));
        return;
      }
      const factor = Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.01 : 0.0015));
      // Ctrl (or ⌘, or a trackpad pinch, which arrives as Ctrl) zooms the view itself
      if (e.ctrlKey || e.metaKey || !hasDates) {
        setViewport((now) => {
          const scale = Math.min(VIEW_ZOOM.max, Math.max(VIEW_ZOOM.min, now.scale * factor));
          const k = scale / now.scale;
          return { x: cx - (cx - now.x) * k, y: cy - (cy - now.y) * k, scale };
        });
        return;
      }
      props.onZoomTime((px) => Math.min(MAX_PX, Math.max(MIN_PX, px * factor)), { x: cx, y: cy });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setViewport, props.onZoomTime]);

  const entryUnder = (clientX: number, clientY: number): string | null => {
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      const card = (el as HTMLElement).closest?.('[data-entry-id]') as HTMLElement | null;
      if (card) return card.dataset.entryId ?? null;
    }
    return null;
  };
  const linkUnder = (target: EventTarget | null): string | null => {
    const el = (target as Element | null)?.closest?.('[data-link-id]') as HTMLElement | SVGElement | null;
    return el?.getAttribute('data-link-id') ?? null;
  };

  const isLine = (d: Drag | null) => d?.kind === 'connect' || d?.kind === 'between';
  const cancelConnect = () => {
    suppressMenuUntil.current = Date.now() + 1500;
    setDrag(null);
  };

  // ---- pointer handling
  const begin = (e: React.PointerEvent) => {
    host.current!.setPointerCapture?.(e.pointerId);
    panFrom.current = { x: e.clientX, y: e.clientY, view: null };
    return { cx: e.clientX, cy: e.clientY, startX: e.clientX, startY: e.clientY, moved: false };
  };
  // The timeline itself holds the pointer: what is under it, such as an era of the strip, can be gone before the button is let go.
  const onPointerDownBg = (e: React.PointerEvent) => {
    if (prompt) setPrompt(null);
    if (e.button === 1) {
      e.preventDefault();
      setDrag({ kind: 'pan', ...begin(e), clearOnClick: false, middle: true });
      return;
    }
    if (e.button !== 0) return;
    const selectMode = (settings.emptyDrag === 'select') !== e.shiftKey;
    if (selectMode) {
      const w = toWorld(e.clientX, e.clientY);
      const additive = isAdditive(e);
      setDrag({ kind: 'box', ...begin(e), from: free ? w.x : placeAt(layout.scale, w.x), y0: w.y, additive, base: additive ? selectedIds(selection) : [] });
    } else {
      setDrag({ kind: 'pan', ...begin(e), clearOnClick: !isAdditive(e) });
    }
  };

  const onPointerDownCard = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (prompt) setPrompt(null);
    const current = selectedIds(selection);
    if (isAdditive(e)) {
      onSelect(selectEntries(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
      return;
    }
    const ids = current.includes(id) ? current : [id];
    if (!current.includes(id)) onSelect(selectEntries([id]));
    setDrag({ kind: 'cards', ...begin(e), anchor: id, ids, grab: { x: 0, y: 0 }, collapseTo: current.length > 1 && current.includes(id) ? id : null });
  };

  const onPointerDownHandle = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (prompt) setPrompt(null);
    setDrag({ kind: 'connect', ...begin(e), source: id, hover: null, valid: false });
  };
  /** the card under the end of a new connection, whether it can go there, and why not or what will be wrong with it */
  const aimedAt = (d: Drag & { kind: 'connect' }, cx: number, cy: number) => {
    const under = entryUnder(cx, cy);
    const hover = under === d.source ? null : under;
    const c = hover ? checkConnect(project, d.source, hover) : null;
    return { hover, valid: !!c?.ok, reason: !c ? undefined : c.ok ? (orderReason(project, d.source, hover!) ?? undefined) : c.reason };
  };
  // The pointer is taken only once it moves, or a click on the point would not arrive there.
  const onPointerDownDot = (e: React.PointerEvent, link: Link) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (prompt) setPrompt(null);
    setDrag({ kind: 'between', cx: e.clientX, cy: e.clientY, startX: e.clientX, startY: e.clientY, moved: false, link, hover: null, valid: false });
  };
  /** the card under the dragged point, other than the two ends; whether it can go in the middle, and why not or what will be wrong */
  const middleAt = (d: Drag & { kind: 'between' }, cx: number, cy: number) => {
    const under = entryUnder(cx, cy);
    const hover = under === d.link.source || under === d.link.target ? null : under;
    if (!hover) return { hover, valid: false, reason: undefined };
    const r = putBetween(project, d.link.id, hover);
    if (!r.ok) return { hover, valid: false, reason: r.reason };
    const wrong = [orderReason(r.project, d.link.source, hover), orderReason(r.project, hover, d.link.target)].filter(Boolean);
    return { hover, valid: true, reason: [...new Set(wrong)].join(' ') || undefined };
  };
  // the wheel moves other cards under the pointer
  useLayoutEffect(() => {
    if (drag?.kind === 'connect' && drag.moved) setDrag({ ...drag, ...aimedAt(drag, drag.cx, drag.cy) });
    if (drag?.kind === 'between' && drag.moved) setDrag({ ...drag, ...middleAt(drag, drag.cx, drag.cy) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport, layout]);

  // The middle button moves up and down only to reach cards that are out of sight, and never past the outermost ones.
  const middlePanY = ({ y: now, scale }: Viewport, want: number) => {
    if (!layout.pos.size) return now;
    const ys = [...layout.pos.values()].map((p) => p.y * scale);
    // the view with the highest card at the top edge, and with the lowest at the bottom one; a pinned axis ends its side
    const highest = align === 'top' && !free ? AXIS_EDGE : PAN_EDGE - Math.min(...ys);
    const lowest = align === 'bottom' && !free ? size.h - AXIS_EDGE : size.h - PAN_EDGE - Math.max(...ys) - CARD_H * scale;
    // all cards fit: the only way is to the nearest place that shows them all
    const [from, to] = lowest >= highest ? Array(2).fill(Math.min(lowest, Math.max(highest, now))) : [lowest, highest];
    // from further out than that, the way leads back only
    return Math.min(Math.max(to, now), Math.max(Math.min(from, now), want));
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const w = toWorld(e.clientX, e.clientY);
    props.onPointerWorld(w);
    const d = dragRef.current;
    if (!d) return;
    // Right button pressed while holding a connection: drop the line, no menu.
    if (isLine(d) && (e.buttons & 2) === 2) {
      cancelConnect();
      return;
    }
    const at = { cx: e.clientX, cy: e.clientY };
    const far = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
    if (d.kind === 'pan') {
      const from = panFrom.current;
      const [cx, cy] = [e.clientX, e.clientY];
      setViewport((now) => {
        const { x, y } = (from.view ??= now); // the newest one, also when the wheel turned just before
        return { ...now, x: x + cx - from.x, y: d.middle ? middlePanY(now, y + cy - from.y) : y + cy - from.y };
      });
      if (!d.moved && far > 3) setDrag({ ...d, ...at, moved: true });
    } else if (d.kind === 'box') {
      setDrag({ ...d, ...at, moved: d.moved || far > 4 });
    } else if (d.kind === 'cards') {
      const moved = d.moved || far / viewport.scale > 4;
      const held = layout.pos.get(d.anchor);
      const start = toWorld(d.startX, d.startY);
      const grab = d.moved || !held ? d.grab : { x: start.x - held.x, y: start.y - held.y };
      if (moved && !d.moved && project.view.autoLayout && !free)
        props.onHint('pin', 'Cards you move stop following auto-arrange. Right-click → “Follow auto-arrange” puts them back.');
      setDrag({ ...d, ...at, grab, moved });
    } else if (d.kind === 'connect') {
      setDrag({ ...d, ...at, ...aimedAt(d, e.clientX, e.clientY), moved: true });
    } else if (d.kind === 'between' && (d.moved || far > 4)) {
      if (!d.moved) host.current!.setPointerCapture?.(e.pointerId);
      setDrag({ ...d, ...at, ...middleAt(d, e.clientX, e.clientY), moved: true });
    }
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button === 2 && isLine(dragRef.current)) cancelConnect();
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (e.button === 2) return; // releasing the right button after cancelling a line
    if (d.kind === 'pan') {
      if (!d.moved && d.clearOnClick) {
        onSelect(null);
        setEditingLink(null);
      }
    } else if (d.kind === 'box') {
      if (!d.moved) {
        if (!d.additive) onSelect(null);
      } else {
        const { x0, x1, y0, y1 } = boxOf(d);
        const hits = [...layout.pos].filter(([, p]) => p.x < x1 && p.x + CARD_W > x0 && p.y < y1 && p.y + CARD_H > y0).map(([id]) => id);
        onSelect(selectEntries([...new Set([...d.base, ...hits])]));
      }
    } else if (d.kind === 'cards') {
      if (d.moved) {
        props.onMoveMany(d.ids.flatMap((id) => (layout.pos.has(id) ? [{ id, ...draggedTo(d, id) }] : [])));
      } else if (d.collapseTo) onSelect(selectEntries([d.collapseTo]));
    } else if (d.kind === 'connect') {
      const target = entryUnder(e.clientX, e.clientY);
      if (target && target !== d.source) props.onConnect(d.source, target);
      else if (!target && settings.dropToCreate && d.moved && host.current!.contains(document.elementFromPoint(e.clientX, e.clientY))) {
        const w = toWorld(e.clientX, e.clientY);
        setPrompt({ source: d.source, wx: w.x, wy: w.y });
      }
    } else if (d.kind === 'between' && d.moved) {
      const id = entryUnder(e.clientX, e.clientY);
      if (id && id !== d.link.source && id !== d.link.target) props.onPutBetween(d.link.id, id);
    }
    setDrag(null);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (Date.now() < suppressMenuUntil.current) {
      suppressMenuUntil.current = 0;
      return;
    }
    if (isLine(dragRef.current)) {
      cancelConnect();
      suppressMenuUntil.current = 0;
      return;
    }
    if (dragRef.current) return;
    if (prompt) {
      setPrompt(null);
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    const entry = entryUnder(e.clientX, e.clientY);
    const link = entry ? null : linkUnder(e.target);
    const target: ContextTarget = entry ? { kind: 'entry', id: entry } : link ? { kind: 'link', id: link } : { kind: 'canvas' };
    props.onContextMenu(target, { x: e.clientX, y: e.clientY }, w);
  };

  const onDoubleClickBg = (e: React.MouseEvent) => {
    // While a card is held the canvas owns the pointer, so look at what is actually under it.
    const onCard = entryUnder(e.clientX, e.clientY);
    if (onCard) {
      props.onOpen(onCard);
      return;
    }
    const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (under?.closest('[data-link-dot],.drop-prompt,.link-card')) return;
    const w = toWorld(e.clientX, e.clientY);
    props.onCreateAt(w.x - CARD_W / 2, w.y - CARD_H / 2);
  };

  const boxOf = (d: Drag & { kind: 'box' }) => {
    const { x, y } = toWorld(d.cx, d.cy);
    const x0 = typeof d.from === 'number' ? d.from : placeX(layout.scale, d.from);
    return { x0: Math.min(x0, x), x1: Math.max(x0, x), y0: Math.min(d.y0, y), y1: Math.max(d.y0, y) };
  };

  /** where a dragged card is */
  const draggedTo = (d: Drag & { kind: 'cards' }, id: string) => {
    const held = layout.pos.get(d.anchor) ?? layout.pos.get(id)!;
    const w = toWorld(d.cx, d.cy);
    return dragTo(layout, d, id, w.x - d.grab.x - held.x, w.y - d.grab.y - held.y, (dx) => Math.abs(dx) * viewport.scale <= CATCH);
  };

  // ---- derived geometry
  const posOf = (id: string) => {
    const p = layout.pos.get(id);
    if (!p) return p;
    if (drag?.kind === 'cards' && drag.moved && drag.ids.includes(id)) {
      const { x, y, offDate } = draggedTo(drag, id);
      return { ...p, x, y, wrong: offDate ? ({ kind: 'date' } as const) : p.wrong?.kind === 'date' ? undefined : p.wrong };
    }
    return p;
  };
  /** where `.world` begins. Near the first date that is 0, and all is drawn as the layout has it */
  const origin = Math.round(-viewport.x / viewport.scale / DRAWN_STEP) * DRAWN_STEP;
  /** the path of a line in `.world`: all that is drawn there takes `origin` off its place on the timeline */
  const drawn = (curve: Curve, ends?: Line['ends']) => {
    const here = (c: Curve) => c.map(([x, y]) => [x - origin, y]) as Curve;
    return pathBetween(here(curve), -DRAWN_STEP, DRAWN_STEP, ends && [here(ends[0]), here(ends[1])]);
  };

  // ---- lines, worked out once for each line and its point
  const routes = useMemo(() => {
    const cards = [...layout.pos.keys()].map((id) => [id, posOf(id)!] as const);
    const spots = new Map(cards);
    const run = (source: string, target: string, slot = 0) => {
      const s = spots.get(source);
      const t = spots.get(target);
      if (!s || !t) return null;
      // only a line between close cards looks out for the others
      const others = needsMoreBends(s, t) ? cards.filter(([id]) => id !== source && id !== target).map(([, p]) => p) : [];
      return lineBetween(s, t, others, slot);
    };
    // two lines between the same two cards run beside each other
    const pairs = new Map<string, string[]>();
    for (const l of project.links) {
      const key = [l.source, l.target].sort().join(' ');
      pairs.set(key, [...(pairs.get(key) ?? []), l.id]);
    }
    const links = project.links.flatMap((l) => {
      const same = pairs.get([l.source, l.target].sort().join(' '))!;
      const line = run(l.source, l.target, same.indexOf(l.id) - (same.length - 1) / 2);
      return line ? [{ l, ...line }] : [];
    });
    const bridges = timelineView(project).bridges.flatMap((b) => {
      const line = run(b.source, b.target);
      return line ? [{ b, ...line }] : [];
    });
    const marked = bridges.map((x) => ({ ...x, behind: new Set(props.signs.open.some((m) => m.links.length) ? linksBehind(project, x.b) : []) }));
    // no point lies on a card: those of the connections, and the sign of a dashed line that has one
    const signed = (x: (typeof marked)[number]) => props.signs.open.some((m) => m.links.some((id) => x.behind.has(id)));
    const at = [...spots.values()];
    // no line of a row runs behind a card between its two
    const ends = (x: { source: string; target: string }) => ({ s: spots.get(x.source)!, t: spots.get(x.target)! });
    const round = aroundCards<(typeof links)[number] | (typeof marked)[number]>([...links.map((x) => ({ line: x, ...ends(x.l) })), ...marked.map((x) => ({ line: x, ...ends(x.b) }))], at);
    const shown = { links: round.slice(0, links.length) as typeof links, bridges: round.slice(links.length) as typeof marked };
    const all: typeof round = [...shown.links, ...shown.bridges.filter(signed)];
    const points = freePoints(all, at);
    const moved = new Map(all.map((x, i) => [x, points[i]]));
    const placed = <T extends (typeof all)[number]>(x: T) => (moved.get(x) as T | undefined) ?? x;
    return { links: shown.links.map(placed), bridges: shown.bridges.map(placed) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, project, drag, drag?.kind === 'cards' && viewport, props.signs]);
  // apart from that, so that a new start of the drawing only cuts them again
  const lines = useMemo(() => {
    const there = <T extends Line>(x: T) => ({ ...x, mx: x.mx - origin, d: drawn(x.curve, x.ends) });
    return { links: routes.links.map(there), bridges: routes.bridges.map(there) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routes, origin]);

  // ---- axis ticks (screen space). With the compact scale a shortened stretch between two
  // dates has its own density, so ticks are chosen per stretch.
  const ts = layout.scale;
  const sys = systemOf(project);
  const calId = sys.pick(project.view.calendar);
  const cal = sys.engine(calId)!;
  const vs = viewport.scale;
  // In free placement the line can be moved sideways from the cards. All of the axis is drawn from here.
  const lineX = viewport.x + (free ? (project.view.lineAt ?? 0) : 0) * vs;
  const worldFrom = -lineX / vs;
  const worldTo = (size.w - lineX) / vs;
  // Undated cards before the first or after the last dated card are not at any date, so the
  // axis stops counting time where they begin (world x), instead of running on under them.
  const datedRange = useMemo(() => {
    let minD = Infinity;
    let maxD = -Infinity;
    for (const p of layout.pos.values()) if (p.dateX !== undefined) (minD = Math.min(minD, p.dateX)), (maxD = Math.max(maxD, p.dateX));
    if (minD === Infinity) return { from: -Infinity, to: Infinity, leftLabel: -Infinity, rightLabel: Infinity };
    let leftUndated = -Infinity;
    let rightUndated = Infinity;
    for (const p of layout.pos.values()) {
      if (p.dated) continue;
      // by its own place: beside a crowd it can be shown before the first date
      if (p.own < minD) leftUndated = Math.max(leftUndated, p.own);
      else if (p.own > maxD) rightUndated = Math.min(rightUndated, p.own);
    }
    // The counted stretch ends just past the last dated card's date (and starts just before the
    // first); the "undated" labels sit where the undated cards begin.
    const edge = 16;
    return {
      from: leftUndated === -Infinity ? -Infinity : Math.min(minD, Math.max(minD - edge, leftUndated + CARD_W)),
      to: rightUndated === Infinity ? Infinity : Math.max(maxD + 1, Math.min(maxD + edge, rightUndated)),
      leftLabel: leftUndated === -Infinity ? -Infinity : leftUndated + CARD_W,
      rightLabel: rightUndated,
    };
  }, [layout]);
  const { ticks, breaks } = useMemo((): { ticks: (Tick & { lead?: boolean })[]; breaks: { x0: number; x1: number; label: string }[] } => {
    const out: (Tick & { lead?: boolean })[] = [];
    const brk: { x0: number; x1: number; label: string }[] = [];
    if (!layout.hasDates) return { ticks: out, breaks: brk };
    const regions: { d0: number; d1: number; px: number }[] = [];
    const dFrom = ts.xToDay(Math.max(worldFrom, datedRange.from));
    const dTo = ts.xToDay(Math.min(worldTo, datedRange.to));
    if (!(dTo > dFrom)) return { ticks: out, breaks: brk };
    if (ts.mode === 'true' || !ts.segments.length) regions.push({ d0: dFrom, d1: dTo, px: ts.pxPerDay });
    else {
      const first = ts.segments[0];
      const last = ts.segments[ts.segments.length - 1];
      if (dFrom < first.d0) regions.push({ d0: dFrom, d1: Math.min(first.d0, dTo), px: ts.pxPerDay });
      for (const g of ts.segments) {
        if (g.x1 < worldFrom || g.x0 > worldTo) continue;
        const px = (g.x1 - g.x0) / Math.max(1e-9, g.d1 - g.d0);
        regions.push({ d0: Math.max(g.d0, dFrom), d1: Math.min(g.d1, dTo), px });
        if (g.compressed) brk.push({ x0: g.x0, x1: g.x1, label: describeSpan(cal, g.d1 - g.d0) });
      }
      if (dTo > last.d1) regions.push({ d0: Math.max(last.d1, dFrom), d1: dTo, px: ts.pxPerDay });
    }
    // The whole line is read by its zoom: no stretch gets finer marks than that, however wide it is. Stretches beside each other that
    // are read alike are marked in one go.
    const level = ts.pxPerDay;
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      if (r.px > level * (1 - 1e-6)) r.px = level;
      const before = regions[i - 1];
      if (before && before.px === r.px && before.d1 >= r.d0) {
        before.d1 = Math.max(before.d1, r.d1);
        regions.splice(i--, 1);
      }
    }
    const seen = new Set<number>();
    for (const r of regions) {
      if (!(r.d1 > r.d0)) continue;
      const sc = chooseTickScale(cal, r.px * vs);
      let first = true;
      for (const t of generateTicks(sys, calId, r.d0, r.d1, sc, 300)) {
        // a tick from beside the stretch belongs to the neighbour, with its own steps
        if (seen.has(t.day) || t.day < Math.max(dFrom, r.d0) || t.day > Math.min(dTo, r.d1)) continue;
        seen.add(t.day);
        // The first month/day tick of each stretch carries its year, so labels are never ambiguous.
        if (first && (sc.unit === 'day' || sc.unit === 'month') && !t.major)
          out.push({ ...t, label: sys.format(calId, t.day, sc.unit === 'day' ? 'day' : 'month', { plain: true }), lead: true });
        else out.push(t);
        first = false;
      }
    }
    out.sort((a, b) => a.day - b.day);
    return { ticks: out, breaks: brk };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, datedRange, cal, sys, calId, vs, Math.round(worldFrom), Math.round(worldTo)]);
  const dayToScreen = (d: number) => lineX + ts.dayToX(d) * vs;
  // Top/bottom alignment pins the axis to the edge of the canvas; cards scroll beneath it.
  // In free placement it lies below the cards, and never leaves the view.
  const sticky = align !== 'middle' && !free;
  const axisY = align === 'top' ? AXIS_EDGE : align === 'bottom' ? size.h - AXIS_EDGE : free ? Math.max(AXIS_EDGE, Math.min(size.h - AXIS_EDGE, viewport.y)) : viewport.y;
  const labelBelow = align === 'bottom';
  const scaleInfo = chooseTickScale(cal, ts.pxPerDay * vs);

  // Thin out labels that would overlap each other. All stand on the counted stretch: the first and the last can reach past its
  // end, and the "undated" markers make way for them.
  const countedFrom = lineX + datedRange.from * vs;
  const countedTo = lineX + datedRange.to * vs;
  const shown = labelsShown(ticks.map((t) => ({ x: dayToScreen(t.day), text: t.label, major: t.major, lead: t.lead })));
  const written = new Set(ticks.filter((_, i) => shown[i]));
  const reach = [...written].map((t) => ({ x: dayToScreen(t.day), half: (t.label.length * 6.5) / 2 + 4 }));
  const labelsFrom = Math.min(Infinity, ...reach.map((l) => l.x - l.half));
  const labelsTo = Math.max(-Infinity, ...reach.map((l) => l.x + l.half));
  // Side by side, a faint line goes from each card to its date
  const faint = isSideBySide(layout)
    ? [...layout.pos.keys()].flatMap((id) => {
        const line = lineToDate(posOf(id)!, viewport, axisY, size);
        return line ? [{ id, line, strong: sel.has(id) || hoverCard === id }] : [];
      })
    : [];
  const faintEls = faint.map(({ id, line: { shown, ...line }, strong }) => (
    <g key={id} className={`faint-line ${strong ? 'strong' : ''}`} opacity={shown} data-faint={id}>
      <line {...line} />
      <circle cx={line.x2} cy={line.y2} r={2.5} />
    </g>
  ));
  const tickEls = ticks.map((t, i) => {
    const sx = dayToScreen(t.day);
    return (
      <g key={i} transform={`translate(${sx},0)`}>
        <line y1={axisY - (t.major ? 9 : 5)} y2={axisY + (t.major ? 9 : 5)} className={t.major ? 'tick major' : 'tick'} />
        {written.has(t) && (
          <text y={labelBelow ? axisY + 22 : axisY - 13} className={t.major ? 'tick-label major' : 'tick-label'}>
            {t.label}
          </text>
        )}
      </g>
    );
  });
  const breakEls = breaks.map((b, i) => {
    const x0 = lineX + b.x0 * vs;
    const x1 = lineX + b.x1 * vs;
    // The words stand in the middle of what is in view: the stretch can be far wider than the window.
    const [from, to] = [Math.max(x0, 0), Math.min(x1, size.w)];
    const mid = to - from >= b.label.length * 6 ? (from + to) / 2 : (x0 + x1) / 2;
    const ly = labelBelow ? axisY - 12 : axisY + 24;
    return (
      <g key={`b${i}`} className="axis-break">
        <rect x={x0} y={axisY - 3} width={Math.max(0, x1 - x0)} height={6} className="break-band" />
        <path d={`M ${mid - 9} ${axisY + 8} l 4 -8 l 5 8 l 5 -8 l 4 8`} className="break-zigzag" />
        <text x={mid} y={ly} className="break-label">{b.label}</text>
      </g>
    );
  });

  // ---- eras: a strip on the side of the line that has no numbers, and a tint behind the cards. Like the numbers, they stop where the undated cards begin.
  const rows = eraRows(cal);
  const strip = rows ? stripEnd(rows) : 22;
  const eras = {
    eng: cal,
    from: sys.local(calId, ts.xToDay(Math.max(worldFrom, datedRange.from))),
    to: sys.local(calId, ts.xToDay(Math.min(worldTo, datedRange.to))),
    x0: Math.max(0, countedFrom),
    x1: Math.min(size.w, countedTo),
    toX: (local: number) => dayToScreen(sys.abs(calId, local)),
  };
  const tinted = layout.hasDates && !!cal.def.eraTint && !hideLine;

  const between = drag?.kind === 'between' && drag.moved ? drag : null;
  const titleOf = (id: string) => project.entries[id]?.title || 'Untitled';
  const cursorClass = drag?.kind === 'pan' && drag.moved ? 'grabbing' : drag?.kind === 'connect' || between ? 'connecting' : drag?.kind === 'box' ? 'boxing' : '';
  const box = drag?.kind === 'box' && drag.moved ? boxOf(drag) : null;
  const aim = drag?.kind === 'connect' || between ? toWorld(drag!.kind === 'connect' ? drag!.cx : between!.cx, drag!.kind === 'connect' ? drag!.cy : between!.cy) : null;
  const promptSource = prompt ? project.entries[prompt.source] : null;

  return (
    <div
      ref={host}
      className={`timeline ${cursorClass} align-${align} ${free ? 'free' : ''}`}
      // a field in the details panel hands over its value when it loses the focus: now, while the panel still shows its entry
      onPointerDownCapture={(e) => !e.currentTarget.contains(document.activeElement) && (document.activeElement as HTMLElement | null)?.blur()}
      onPointerDown={onPointerDownBg}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onMouseDown={onMouseDown}
      onContextMenu={onContextMenu}
      onDoubleClick={onDoubleClickBg}
      onScroll={(e) => {
        // Focusing an off-screen card makes the browser scroll this box; the view pans itself instead.
        const el = e.currentTarget;
        if (el.scrollLeft || el.scrollTop) {
          el.scrollLeft = 0;
          el.scrollTop = 0;
        }
      }}
      data-testid="timeline"
    >
      {tinted && (
        <svg className="axis" width={size.w} height={size.h} data-testid="era-tint">
          <EraTint {...eras} y={0} height={size.h} />
        </svg>
      )}
      {!hideLine && <svg className={`axis ${sticky ? 'sticky' : ''}`} width={size.w} height={size.h}>
        {sticky && align === 'top' && <rect x={0} y={0} width={size.w} height={axisY + strip} className="axis-cover" />}
        {sticky && align === 'bottom' && <rect x={0} y={axisY - strip} width={size.w} height={size.h - axisY + strip} className="axis-cover" />}
        <rect x={0} y={axisY - 22} width={size.w} height={44} className="axis-band" />
        {/* the cover hides the tint too */}
        {tinted && sticky && <EraTint {...eras} y={align === 'top' ? 0 : axisY - strip} height={align === 'top' ? axisY + strip : size.h - axisY + strip} />}
        {layout.hasDates && rows > 0 && <EraStrip {...eras} axisY={axisY} above={align === 'bottom'} />}
        {(() => {
          // the counted stretch is solid; beyond it, over undated cards, the line is dashed
          if (!layout.hasDates) return <line x1={0} x2={size.w} y1={axisY} y2={axisY} className="axis-line" />;
          const a = Math.max(0, Math.min(size.w, lineX + datedRange.from * vs));
          const b = Math.max(0, Math.min(size.w, lineX + datedRange.to * vs));
          const ly = labelBelow ? axisY + 22 : axisY - 13;
          const la = Math.min(a, lineX + datedRange.leftLabel * vs, labelsFrom);
          const lb = Math.max(b, lineX + datedRange.rightLabel * vs, labelsTo);
          return (
            <>
              {a > 0 && <line x1={0} x2={a} y1={axisY} y2={axisY} className="axis-line undated" />}
              {b > a && <line x1={a} x2={b} y1={axisY} y2={axisY} className="axis-line" />}
              {b < size.w && <line x1={b} x2={size.w} y1={axisY} y2={axisY} className="axis-line undated" />}
              {/* the anchor is a style: the rule for .tick-label would win over an attribute */}
              {a > 40 && la > 40 && (
                <text x={la - 2} y={ly} className="tick-label undated-label" style={{ textAnchor: 'end' }} data-testid="axis-undated-left">
                  ← undated
                </text>
              )}
              {b < size.w - 40 && lb < size.w - 40 && (
                <text x={lb + 2} y={ly} className="tick-label undated-label" style={{ textAnchor: 'start' }} data-testid="axis-undated-right">
                  undated →
                </text>
              )}
            </>
          );
        })()}
        {breakEls}
        {tickEls}
        {!layout.hasDates && (
          // text in a drawing does not wrap; this has room for two lines, which is enough in the smallest window
          <foreignObject x={16} y={labelBelow ? axisY + 8 : axisY - 39} width={Math.max(0, size.w - 16)} height={30}>
            <div className="hint-label" style={{ alignItems: labelBelow ? 'start' : 'end' }}>
              {Object.values(props.project.entries).some((e) => e.tags.some(isTimeTag)) ? 'No date can be read yet — the list of mistakes says why' : 'No dates yet — give any entry a year to start the time axis'}
            </div>
          </foreignObject>
        )}
        {/* the cover hides the last piece of each line */}
        {sticky && faint.length > 0 && (
          <>
            <clipPath id="under-cover"><rect x={0} y={align === 'top' ? 0 : axisY - strip} width={size.w} height={align === 'top' ? axisY + strip : size.h - axisY + strip} /></clipPath>
            <g clipPath="url(#under-cover)">{faintEls}</g>
          </>
        )}
      </svg>}
      {faint.length > 0 && <svg className="axis" width={size.w} height={size.h} data-testid="faint-lines">{faintEls}</svg>}

      <div className="world" style={{ transform: `translate(${viewport.x + origin * viewport.scale}px, ${viewport.y}px) scale(${viewport.scale})` }}>
        <svg className="edges" width={1} height={1}>
          {lines.bridges.map(({ b, d }) => (
            <path key={b.id} d={d} className="edge bridge" data-testid="bridge">
              <title>{b.hidden === 1 ? '1 hidden entry in between' : `${b.hidden} hidden entries in between`}</title>
            </path>
          ))}
          {lines.links.map(({ l, d }) => {
            const selected = selection?.kind === 'link' && selection.id === l.id;
            return (
              <g key={l.id} className={`edge ${selected ? 'selected' : ''} ${hoverLink === l.id ? 'hover' : ''} ${between?.link.id === l.id && between.hover && between.valid ? 'going' : ''}`}>
                <path
                  d={d}
                  className="edge-hit"
                  data-link-id={l.id}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    onSelect({ kind: 'link', id: l.id });
                  }}
                />
                <path d={d} className="edge-line" markerEnd="url(#arrow)" />
              </g>
            );
          })}
          {drag?.kind === 'connect' && aim && (() => {
            const s = posOf(drag.source);
            if (!s) return null;
            const d = drawn(lineTo(s, aim.x, aim.y).curve);
            return <path d={d} className={`edge-line pending ${drag.hover ? (!drag.valid ? 'bad' : drag.reason ? 'late' : 'ok') : ''}`} />;
          })()}
          {between && aim && (() => {
            const s = posOf(between.link.source);
            const t = posOf(between.link.target);
            const m = between.hover ? posOf(between.hover) : undefined;
            if (!s || !t) return null;
            // over a card, the two lines that there will be; elsewhere, from both ends to the pointer
            const curves = m ? [lineBetween(s, m, [], 0).curve, lineBetween(m, t, [], 0).curve] : [lineTo(s, aim.x, aim.y).curve, straight([aim.x, aim.y], [t.x, t.y + CARD_H / 2])];
            const state = m ? (!between.valid ? 'bad' : between.reason ? 'late' : 'ok') : '';
            return curves.map((c, i) => <path key={i} d={drawn(c)} className={`edge-line pending ${state}`} data-testid="between-line" />);
          })()}
          {prompt && (() => {
            const s = posOf(prompt.source);
            if (!s) return null;
            return <path d={drawn(lineTo(s, prompt.wx, prompt.wy).curve)} className="edge-line pending ok" />;
          })()}
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" className="arrow" />
            </marker>
          </defs>
        </svg>

        {lines.bridges.map(({ b, mx, my, behind }) => {
          const wrong = props.signs.open.filter((m) => m.links.some((id) => behind.has(id)));
          if (!wrong.length) return null;
          return (
            <div key={b.id} className="link-dot-wrap" style={{ left: mx, top: my, transform: `scale(${1 / viewport.scale})` }}>
              <button
                className="link-dot wrong"
                onPointerDown={(e) => e.button === 0 && e.stopPropagation()}
                onClick={() => onSelect({ kind: 'link', id: wrong[0].links.find((id) => behind.has(id))! })}
                data-testid="bridge-sign"
              >
                <Sign why={reasonsOf(wrong)} />
              </button>
            </div>
          );
        })}

        {lines.links.map(({ l, mx, my }) => {
          return (
            <LinkDot
              key={l.id}
              link={l}
              why={reasonsOf(props.signs.link(l.id))}
              zoom={viewport.scale}
              x={mx}
              y={my}
              hovered={hoverLink === l.id && !between}
              onGrab={(e) => onPointerDownDot(e, l)}
              editing={editingLink === l.id}
              onHover={(h) => setHoverLink((cur) => (h ? l.id : cur === l.id ? null : cur))}
              onEdit={() => {
                setEditingLink(l.id);
                onSelect({ kind: 'link', id: l.id });
              }}
              onDone={(note) => {
                setEditingLink(null);
                if (note !== l.note) props.onEditLinkNote(l.id, note);
              }}
              onDelete={() => {
                setEditingLink(null);
                props.onDeleteLink(l.id);
              }}
              sourceTitle={project.entries[l.source]?.title ?? ''}
              targetTitle={project.entries[l.target]?.title ?? ''}
            />
          );
        })}

        {Object.values(project.entries).map((e) => {
          const p = posOf(e.id);
          if (!p) return null;
          // while a card is dragged, its place is judged there where it is now
          const dragged = drag?.kind === 'cards' && drag.moved && drag.ids.includes(e.id);
          const wrong = props.signs.card(e.id).filter((m) => m.kind !== 'place' || !dragged);
          const why = [reasonsOf(wrong), dragged && p.wrong ? whyWrongPlace(project, e.id, p.wrong) : ''].filter(Boolean).join('\n');
          const connectState =
            (drag?.kind === 'connect' || between) && (drag as { hover: string | null }).hover === e.id
              ? (drag as { valid: boolean }).valid ? 'drop-ok' : 'drop-bad'
              : (drag?.kind === 'connect' && drag.source === e.id) || between?.link.source === e.id || between?.link.target === e.id ? 'drop-src' : '';
          return (
            <Card
              key={e.id}
              root={root}
              project={project}
              entry={e}
              x={p.x - origin}
              y={p.y}
              why={why}
              pinned={!!layout.pos.get(e.id)?.pinned && project.view.autoLayout}
              stepped={!!layout.pos.get(e.id)?.stepped}
              selected={sel.has(e.id)}
              extraClass={connectState}
              dragging={dragged}
              onHover={(h) => isSideBySide(layout) && setHoverCard((cur) => (h ? e.id : cur === e.id ? null : cur))}
              onPointerDown={(ev) => onPointerDownCard(ev, e.id)}
              onHandleDown={(ev) => onPointerDownHandle(ev, e.id)}
              onDoubleClick={() => props.onOpen(e.id)}
            />
          );
        })}

        {box && (
          <div
            className="select-box"
            style={{ left: box.x0 - origin, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 }}
          />
        )}
      </div>

      {drag?.kind === 'connect' && aim && drag.hover && drag.reason && (
        <div className={`connect-reason ${drag.valid ? 'late' : ''}`} style={{ left: viewport.x + aim.x * viewport.scale + 14, top: viewport.y + aim.y * viewport.scale + 14 }}>
          {drag.reason}
        </div>
      )}

      {between && aim && (
        <div className={`connect-reason ${between.hover && !between.valid ? '' : between.reason ? 'late' : 'plan'}`} data-testid="between-label" style={{ left: viewport.x + aim.x * viewport.scale + 14, top: viewport.y + aim.y * viewport.scale + 14 }}>
          {!between.hover ? (
            `Drop on a card to put it between “${titleOf(between.link.source)}” and “${titleOf(between.link.target)}”.`
          ) : !between.valid ? (
            between.reason
          ) : (
            <>
              <div>{[between.link.source, between.hover, between.link.target].map((id) => `“${titleOf(id)}”`).join(' → ')}</div>
              {between.reason && <div>{between.reason}</div>}
            </>
          )}
        </div>
      )}

      {prompt && promptSource && (
        <DropPrompt
          left={Math.max(8, Math.min(viewport.x + prompt.wx * viewport.scale + 10, size.w - 290))}
          top={Math.max(8, Math.min(viewport.y + prompt.wy * viewport.scale - 20, size.h - 200))}
          sourceTitle={promptSource.title}
          defaultType={promptSource.type}
          onCancel={() => setPrompt(null)}
          onCreate={(title, type) => {
            const pr = prompt;
            setPrompt(null);
            props.onCreateFromDrop(pr.source, title, type, pr.wx, pr.wy - CARD_H / 2);
          }}
        />
      )}

      {!hideLine && (
        <button
          className="zoom-badge"
          title={kbd(`${layout.hasDates ? 'Click to jump to another scale · ' : ''}Scroll to zoom time · Ctrl+scroll to zoom the view · Shift+scroll to move sideways`)}
          aria-haspopup="menu"
          data-testid="scale-badge"
          // the timeline behind it would take the button for a drag of the view, or make a card
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            if (layout.hasDates) props.onScaleMenu(scaleInfo.description, { x: r.left, y: r.top });
          }}
        >
          {layout.hasDates ? `${scaleInfo.description}${ts.mode === 'compact' ? ' · compact' : ts.mode === 'room' ? ' · room for lines' : ''}` : 'Order only'}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- drop prompt

function DropPrompt(props: {
  left: number;
  top: number;
  sourceTitle: string;
  defaultType: EntryType;
  onCancel: () => void;
  onCreate: (title: string, type: EntryType) => void;
}) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<EntryType>(props.defaultType);
  return (
    <div
      className="drop-prompt"
      style={{ left: props.left, top: props.top }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      // the timeline takes a right click for one beside the box, and closes it with what was typed
      onContextMenu={(e) => e.stopPropagation()}
      data-testid="drop-prompt"
    >
      <div className="drop-prompt-head">New entry after “{props.sourceTitle || 'Untitled'}”</div>
      <input
        autoFocus
        value={title}
        placeholder="Title"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault(); // the key must not reach what has the cursor once the box is gone
            props.onCreate(title.trim() || 'New entry', type);
          }
          if (e.key === 'Escape') props.onCancel();
        }}
        data-testid="drop-prompt-title"
      />
      {/* a click on a type leaves the cursor in the title, so that typing goes on there and Enter creates */}
      <div className="segmented">
        {ENTRY_TYPES.map((t) => (
          <button key={t.id} className={type === t.id ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => setType(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="drop-prompt-actions">
        <button onClick={props.onCancel}>Cancel</button>
        <button className="primary" onClick={() => props.onCreate(title.trim() || 'New entry', type)}>
          Create
        </button>
      </div>
    </div>
  );
}


// ---------------------------------------------------------------- card

function Card(props: {
  root: string;
  project: Project;
  entry: Entry;
  x: number;
  y: number;
  selected: boolean;
  /** it stepped aside from its place, and lies under a card that stands at its own */
  stepped?: boolean;
  pinned: boolean;
  /** what is wrong with its date or its place; '' for nothing */
  why: string;
  dragging: boolean;
  extraClass: string;
  onHover: (h: boolean) => void;
  onPointerDown: (e: React.PointerEvent) => void;
  onHandleDown: (e: React.PointerEvent) => void;
  onDoubleClick: () => void;
}) {
  const { entry: e } = props;
  const img = useAsset(props.root, e.image);
  const sys = systemOf(props.project);
  const label = shownDate(sys, props.project.view.calendar, e.tags);
  return (
    <div
      className={`card type-${e.type} ${props.stepped ? 'stepped' : ''} ${props.selected ? 'selected' : ''} ${props.dragging ? 'dragging' : ''} ${img ? 'has-image' : ''} ${props.extraClass}`}
      style={{ left: props.x, top: props.y, width: CARD_W, height: CARD_H, backgroundImage: img ? `url("${img}")` : undefined }}
      data-entry-id={e.id}
      onPointerEnter={() => props.onHover(true)}
      onPointerLeave={() => props.onHover(false)}
      onPointerDown={props.onPointerDown}
      onDoubleClick={(ev) => {
        ev.stopPropagation();
        props.onDoubleClick();
      }}
    >
      <div className="card-shade" />
      <div className="card-top">
        <span className="card-type">{TYPE_LABEL[e.type]}</span>
        {props.why && <Sign why={props.why} />}
        <span className={`card-date ${label ? '' : 'undated'}`}>
          {props.pinned && <span className="pin" title="Excluded from auto-arrange">📌</span>}
          {label ? <span title={label.title}>{label.text}</span> : 'undated'}
        </span>
      </div>
      <div className="card-title">{e.title || 'Untitled'}</div>
      <div className="handle in" />
      <div className="handle out" title="Drag to connect to a later entry" onPointerDown={props.onHandleDown} />
    </div>
  );
}

// ---------------------------------------------------------------- link info dot

function LinkDot(props: {
  link: Link;
  /** what is wrong with the connection; '' for nothing. Then the sign stands in the place of the dot. */
  why: string;
  zoom: number;
  x: number;
  y: number;
  hovered: boolean;
  editing: boolean;
  sourceTitle: string;
  targetTitle: string;
  onHover: (h: boolean) => void;
  onGrab: (e: React.PointerEvent) => void;
  onEdit: () => void;
  onDone: (note: string) => void;
  onDelete: () => void;
}) {
  const { link, x, y } = props;
  const [draft, setDraft] = useState(link.note);
  useEffect(() => setDraft(link.note), [link.note, props.editing]);
  const has = link.note.trim().length > 0;
  return (
    <div className="link-dot-wrap" style={{ left: x, top: y, transform: `scale(${1 / props.zoom})` }} data-link-dot={link.id} data-link-id={link.id}>
      <button
        className={`link-dot ${props.why ? 'wrong' : has ? 'filled' : 'empty'}`}
        onPointerDown={props.onGrab}
        onPointerEnter={() => props.onHover(true)}
        onPointerLeave={() => props.onHover(false)}
        onClick={(e) => {
          e.stopPropagation();
          props.onEdit();
        }}
        aria-label={props.why ? `Connection note. ${props.why}` : 'Connection note'}
      >
        {props.why ? <Sign why="" /> : has ? 'i' : ''}
      </button>
      {props.hovered && !props.editing && (
        <div className="link-card">
          <div className="link-card-head">
            {props.sourceTitle} → {props.targetTitle}
          </div>
          {props.why && (
            <div className="reason">
              <Sign why="" />
              <div>{props.why}</div>
            </div>
          )}
          {has ? <div className="link-card-body">{link.note}</div> : <div className="link-card-empty">No note yet — click to add why these are connected.</div>}
        </div>
      )}
      {props.editing && (
        <div className="link-card editing" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <div className="link-card-head">
            {props.sourceTitle} → {props.targetTitle}
          </div>
          <textarea
            autoFocus
            value={draft}
            placeholder="Why are these connected? (optional)"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') props.onDone(link.note);
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) props.onDone(draft);
              e.stopPropagation();
            }}
          />
          <div className="link-card-actions">
            <button className="danger" onClick={props.onDelete}>
              Remove connection
            </button>
            <span className="spacer" />
            <button onClick={() => props.onDone(link.note)}>Cancel</button>
            <button className="primary" onClick={() => props.onDone(draft)}>
              Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

