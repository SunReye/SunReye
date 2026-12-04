// Fixed rows in viewport pixels (ADR 35). Scene projections only position leader lines.
import type { Chip } from "./labels.ts";

export interface Size {
  readonly w: number;
  readonly h: number;
}

export interface Box extends Size {
  readonly x: number;
  readonly y: number;
}

export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly top: number;
}

export const CHIP_EDGE = 8;
const GAP = 6;
const HEIGHT = 28;

const WIDTH: Readonly<Record<Chip["kind"], number>> = {
  string: 112,
  inverter: 112,
  battery: 144,
  grid: 104,
  house: 104,
  ev: 136,
};

function lane(kind: Chip["kind"]): number {
  if (kind === "string") return 0;

  return kind === "inverter" || kind === "battery" ? 1 : 2;
}

interface Seat extends Size {
  readonly at: number;
}

interface Row {
  readonly seats: readonly Seat[];
  readonly width: number;
}

function wrap(seats: readonly Seat[], room: number): readonly Row[] {
  const rows: Row[] = [];
  let row: { seats: Seat[]; width: number } | undefined;

  for (const seat of seats) {
    if (row === undefined || row.width + GAP + seat.w > room) {
      row = { seats: [seat], width: seat.w };
      rows.push(row);
    } else {
      row.seats.push(seat);
      row.width += GAP + seat.w;
    }
  }

  return rows;
}

function placedRows(
  rows: readonly Row[],
  canvasWidth: number,
  start: number,
  step: number,
): (readonly [number, Box])[] {
  let edge = start;

  return rows.flatMap(({ seats, width }) => {
    let left = (canvasWidth - width) / 2;
    const height = Math.max(...seats.map(({ h }) => h));
    const y = edge + (step * height) / 2;

    edge += step * (height + GAP);

    return seats.map(({ at, w, h }) => {
      const x = left + w / 2;

      left += w + GAP;

      return [at, { x, y, w, h }] as const;
    });
  });
}

/** One box per chip, in input order. Rows wrap in that same order. */
export function arrange(
  chips: readonly Readonly<Pick<Chip, "kind"> & { size?: Size | undefined }>[],
  frame: Frame,
): Box[] {
  const members = chips.map(
    ({ kind, size }, at) =>
      ({
        at,
        w: size?.w ?? WIDTH[kind],
        h: size?.h ?? HEIGHT,
        lane: lane(kind),
      }) as const,
  );

  const lanes = Map.groupBy(members, (member) => member.lane);
  const room = frame.width - 2 * CHIP_EDGE;
  const above = wrap(lanes.get(0) ?? [], room);
  // Bottom rows stack inward from the edge, so start with the outer group there.
  const below = [...wrap(lanes.get(2) ?? [], room), ...wrap(lanes.get(1) ?? [], room)];
  const boxes: Box[] = [];

  for (const [at, box] of placedRows(above, frame.width, frame.top + CHIP_EDGE, 1)) boxes[at] = box;

  for (const [at, box] of placedRows(below, frame.width, frame.height - CHIP_EDGE, -1))
    boxes[at] = box;

  return boxes;
}
