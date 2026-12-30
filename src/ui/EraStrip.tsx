import type { CalendarEngine } from '../core/cal/engine';
import { ERA_ROW, eraColor, eraRows, eraSpans, eraTints, stripEnd } from '../core/cal/eraSpans';

interface Props {
  eng: CalendarEngine;
  /** the local days in view */
  from: number;
  to: number;
  /** where those stand on the screen */
  x0: number;
  x1: number;
  /** the start of a local day on the screen */
  toX: (local: number) => number;
}

/** left side and width of a stretch, as far as it is in view */
function place({ from, to, x0, x1, toX }: Props, first: number, last: number): { x: number; w: number } {
  const x = first <= from ? x0 : toX(first);
  return { x, w: Math.max(0, (last + 1 >= to ? x1 : toX(last + 1)) - x) };
}

/** Soft colours over the given height, for as long as each era runs. */
export function EraTint(props: Props & { y: number; height: number }) {
  if (!(props.to > props.from)) return null;
  return (
    <g className="era-tint">
      {eraTints(props.eng, props.from, props.to).map((s) => {
        const { x, w } = place(props, s.first, s.last);
        return <rect key={`${s.era.id} ${s.first}`} x={x} y={props.y} width={w} height={props.height} fill={eraColor(props.eng.def, s.era)} data-era={s.era.name} />;
      })}
    </g>
  );
}

const widths = new Map<string, number>();
let pen: CanvasRenderingContext2D | null = null;
function textWidth(text: string): number {
  let w = widths.get(text);
  if (w === undefined) {
    pen ??= document.createElement('canvas').getContext('2d')!;
    pen.font = `600 11px ${getComputedStyle(document.body).fontFamily}`;
    if (widths.size > 2000) widths.clear();
    widths.set(text, (w = pen.measureText(text).width));
  }
  return w;
}

/** dark letters on a light colour, light ones on a dark colour */
function inkOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 120 ? '#15161a' : '#ffffff';
}

/** The eras along the line of years: each with its name for as long as it runs, and those that overlap in rows of their own. */
export function EraStrip(props: Props & { axisY: number; above: boolean }) {
  const { eng, axisY, above } = props;
  if (!(props.to > props.from)) return null;
  // An era that began later stands above the one that it overlaps, on both sides of the line. A little room stays between the strip and the cards.
  const top = (row: number) => (above ? axisY - stripEnd(row + 1) + 3 : axisY + stripEnd(eraRows(eng) - 1 - row) - 3);
  return (
    <g className="era-strip" data-testid="era-strip">
      <defs>
        <pattern id="era-gap" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} x2={0} y1={0} y2={6} className="era-gap" />
        </pattern>
      </defs>
      {eraSpans(eng, props.from, props.to).map((s) => {
        const { x, w } = place(props, s.first, s.last);
        const y = top(s.row);
        // a hair between neighbours, and never too narrow to be seen
        const rect = { x, y: y + 1, width: Math.max(2, w - 1), height: ERA_ROW - 2 };
        if (!s.era)
          return (
            <g key={`gap ${s.first}`} data-testid="era-gap">
              <title>No era</title>
              <rect {...rect} fill="url(#era-gap)" />
            </g>
          );
        const color = eraColor(eng.def, s.era);
        const text = [s.era.name, s.era.abbr].find((t) => t && textWidth(t) + 12 <= w);
        return (
          <g key={s.era.id} data-testid="era-span" data-era={s.era.name}>
            <title>{s.era.name}</title>
            <rect {...rect} fill={color} />
            {/* the name starts where the era comes into view */}
            {text && (
              <text x={x + 6} y={y + 12} fill={inkOn(color)}>
                {text}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
