// Where the labels sit (#908 *Labels*, ADR 35 *Labels*): in rows above the labelled objects, or
// below them where there is no room above, each row in its objects' order across the canvas, so
// leaders do not cross, wrapping when too wide, never overlapping and inside the canvas between
// its zones. Ported from the dashboard's chips. Pure: pixels in, pixels out.
import type { Zones } from "./camera.ts";
import type { Around } from "./labels.ts";

/** A label's centre and size, in canvas pixels. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A label to place: its size, and where its object lies across the canvas. */
export interface Placing {
  readonly w: number;
  readonly h: number;
  readonly x: number;
}

/** The canvas the labels share with their objects. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly zones: Zones;
  /** The labelled objects on the canvas: the rows go round them. */
  readonly around: Around;
}

/** Pixels between two labels. */
const GAP = 6;

/** Pixels between a label and the canvas's edge or zone. */
const EDGE = 8;

/** Pixels between the labelled objects and the nearest row. */
const CLEAR = 10;

/** A label and where it lies among the labels. */
type Seat = Placing & { readonly at: number };

interface Item {
  readonly ideal: number;
  readonly size: number;
}

const byX = (a: Seat, b: Seat): number => a.x - b.x;

/** Each label's box, by position in `labels`. */
export function arrange(labels: readonly Placing[], frame: Frame): Box[] {
  const { width, height, zones, around } = frame;
  const seats = labels.map((label, at): Seat => ({ ...label, at })).toSorted(byX);
  const rows = wrap(seats, width - zones.left - zones.right - 2 * EDGE);
  const heights = rows.map((row) => Math.max(...row.map(({ h }) => h)));
  const tall = heights.reduce((sum, h) => sum + h + GAP, CLEAR - GAP);
  const above = tall <= around.top - zones.top - EDGE;
  let offset = CLEAR;

  // Nearest the objects first.
  const ideals = heights.map((h) => {
    const y = above ? around.top - offset - h / 2 : around.bottom + offset + h / 2;

    offset += h + GAP;

    return { ideal: y, size: h };
  });

  const order = above ? ideals.toReversed() : ideals;
  const down = line(order, zones.top + EDGE, height - zones.bottom - EDGE);
  const ys = above ? down.toReversed() : down;
  const boxes: Box[] = [];

  for (const [i, row] of rows.entries()) {
    const across = line(
      row.map(({ x, w }) => ({ ideal: x, size: w })),
      zones.left + EDGE,
      width - zones.right - EDGE,
    );

    for (const [j, { at, w, h }] of row.entries())
      boxes[at] = { x: across[j] ?? 0, y: ys[i] ?? 0, w, h };
  }

  return boxes;
}

/** The fewest rows of neighbours, evenly filled, that each fit `room`. */
function wrap(seats: readonly Seat[], room: number): (readonly Seat[])[] {
  for (let count = 1; count < seats.length; count++) {
    const size = Math.ceil(seats.length / count);

    const rows = Array.from({ length: count }, (_, row): readonly Seat[] =>
      seats.slice(row * size, (row + 1) * size),
    ).filter((row) => row.length > 0);

    if (rows.every((row) => row.reduce((sum, { w }) => sum + w + GAP, -GAP) <= room)) return rows;
  }

  return seats.map((seat) => [seat]);
}

/** Centres for `items` in their order along one axis: each as near its ideal as its neighbours
 * and the bounds allow, `GAP` apart. */
function line(items: readonly Item[], low: number, high: number): number[] {
  const forth = pushed(items, low, high);

  // The same from the far end, mirrored: the mean of the two leans to neither end.
  const back = pushed(
    items.toReversed().map(({ ideal, size }) => ({ ideal: -ideal, size })),
    -high,
    -low,
  )
    .toReversed()
    .map((centre) => -centre);

  return forth.map((centre, i) => (centre + (back[i] ?? centre)) / 2);
}

/** Pushes each item past the one before it, then back inside the far bound. */
function pushed(items: readonly Item[], low: number, high: number): number[] {
  const centres: number[] = [];
  let edge = low;

  for (const { ideal, size } of items) {
    const centre = Math.max(ideal, edge + size / 2);

    centres.push(centre);
    edge = centre + size / 2 + GAP;
  }

  edge = high;

  for (let i = items.length - 1; i >= 0; i--) {
    const size = items[i]?.size ?? 0;
    const centre = Math.min(centres[i] ?? 0, edge - size / 2);

    centres[i] = centre;
    edge = centre - size / 2 - GAP;
  }

  return centres;
}
