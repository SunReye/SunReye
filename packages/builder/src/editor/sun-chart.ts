// Where the sun path's marks fall in its chart (ADR 37 *Sun path*, #1002): azimuth across, from the
// west edge to the east one with south at 0, elevation up from the horizon, in the chart's own
// units. The frame fits the year's paths; the silhouette's nodes are merged into runs.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a silhouette's shade is a typed array. */
import type { HorizonProfile, Silhouette } from "@sunreye/scene";
import type { Paths, Sample } from "./sun-path.ts";

/** The chart's view box and the plot inside it, which leaves room for the axes' labels. */
export const CHART = { width: 300, height: 190 } as const;
export const PLOT = { left: 30, top: 8, width: 262, height: 156 } as const;

/** The azimuths and elevations the plot spans, in degrees. */
export interface Frame {
  /** Azimuth at the plot's left edge, a multiple of 30. */
  readonly west: number;
  readonly east: number;
  /** Elevation at the plot's top, a multiple of 10. */
  readonly top: number;
}

/** A run of silhouette nodes alike, in chart units, with the share of the place they shade. */
export interface Run {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** In per cent. */
  readonly share: number;
}

const WHOLE_SKY: Frame = { west: -180, east: 180, top: 90 };

/** The silhouette's code for a sun behind the place's plane. */
const BEHIND = 255;

/** Degrees between a silhouette's nodes. */
const STEP = 2;

/** The frame the paths fit, a margin off the farthest sun; the whole sky where there are none. */
export function frameOf(paths: Paths | undefined): Frame {
  const all: readonly Sample[] = paths?.months.flatMap(({ points }) => points) ?? [];

  if (all.length === 0) return WHOLE_SKY;

  const azimuths = all.map(({ azimuth }) => azimuth);
  const peak = Math.max(...all.map(({ elevation }) => elevation));

  return {
    west: Math.max(-180, Math.floor((Math.min(...azimuths) - 5) / 30) * 30),
    east: Math.min(180, Math.ceil((Math.max(...azimuths) + 5) / 30) * 30),
    top: Math.min(90, Math.ceil((peak + 5) / 10) * 10),
  };
}

export const xOf = (frame: Frame, azimuth: number): number =>
  PLOT.left + ((azimuth - frame.west) / (frame.east - frame.west)) * PLOT.width;

export const yOf = (frame: Frame, elevation: number): number =>
  PLOT.top + PLOT.height * (1 - elevation / frame.top);

/** The path through `points`, as an SVG path's data. */
export const curveOf = (frame: Frame, points: readonly Sample[]): string =>
  points
    .map(
      ({ azimuth, elevation }, at) =>
        `${at === 0 ? "M" : "L"}${xOf(frame, azimuth).toFixed(1)} ${yOf(frame, elevation).toFixed(1)}`,
    )
    .join(" ");

/** The horizon profile as a closed outline up from the plot's foot; none without one. */
export function hillOf(frame: Frame, horizon: HorizonProfile | undefined): string {
  const inside = (horizon ?? []).filter(
    ([azimuth]) => azimuth >= frame.west && azimuth <= frame.east,
  );

  if (inside.length === 0) return "";

  const foot = yOf(frame, 0).toFixed(1);

  const line = inside.map(
    ([azimuth, elevation]) =>
      `L${xOf(frame, azimuth).toFixed(1)} ${yOf(frame, Math.min(frame.top, elevation)).toFixed(1)}`,
  );

  return `M${xOf(frame, frame.west).toFixed(1)} ${foot} ${line.join(" ")} L${xOf(frame, frame.east).toFixed(1)} ${foot} Z`;
}

/** Neighbouring nodes of one row that the scene shades alike, `column` to `end`. */
interface Span {
  readonly column: number;
  readonly end: number;
  readonly share: number;
}

/** The shaded spans of `row`: its nodes the scene shades, alike neighbours merged. */
function spansOf(silhouette: Silhouette, row: number): readonly Span[] {
  const spans: Span[] = [];
  const at = (column: number) => silhouette.shade[row * silhouette.columns + column];
  let column = 0;

  while (column < silhouette.columns) {
    const share = at(column) ?? 0;
    let end = column;

    while (at(end + 1) === share) end += 1;

    if (share > 0 && share < BEHIND) spans.push({ column, end, share });

    column = end + 1;
  }

  return spans;
}

/** `span` of `row` in chart units, cut to the frame; none where it lies outside it. */
function runOf(frame: Frame, row: number, { column, end, share }: Span): Run | undefined {
  const half = STEP / 2;
  const [low, high] = [Math.max(0, row * STEP - half), Math.min(frame.top, row * STEP + half)];
  const west = Math.max(frame.west, column * STEP - 180 - half);
  const east = Math.min(frame.east, end * STEP - 180 + half);

  if (low >= high || west >= east) return undefined;

  return {
    x: xOf(frame, west),
    y: yOf(frame, high),
    width: xOf(frame, east) - xOf(frame, west),
    height: yOf(frame, low) - yOf(frame, high),
    share,
  };
}

/** The nodes the scene shades, each row's alike neighbours merged, within the frame. */
export function shadedRuns(frame: Frame, silhouette: Silhouette | undefined): readonly Run[] {
  if (silhouette === undefined) return [];

  return Array.from({ length: silhouette.rows }, (_, row) => row).flatMap((row) =>
    spansOf(silhouette, row).flatMap((span) => runOf(frame, row, span) ?? []),
  );
}
