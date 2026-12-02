// A face's map as the colours it is drawn in (ADR 37, #1001): one RGBA byte quad per sample, row
// by row from the eave, as a texture reads them. A sample's middle lying off the face leaves it
// empty, though the face's last sliver may be in it, so an empty sample next to a drawn one takes
// the mean of what it touches, a pass or two over, and the face's own outline clips the drawing.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a map's values are a typed array. */
import type { FaceMap } from "@sunreye/scene";
import { rampAt } from "../editor/ramp.ts";
import { shareOf, type Scale } from "./scale.ts";

/** How many samples out from a drawn one an empty sample is filled: a face's last row or column is
 * partly empty, never more. */
const REACH = 2;

type Cell = readonly [number, number, number] | undefined;

/** The shared ramp's colour at `share`, as bytes. */
const byteRamp = (share: number): Cell => {
  const [r, g, b] = rampAt(Number.isNaN(share) ? 0 : share);

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
};

/** The mean colour of the `cells` that have one. */
function meanOf(cells: readonly Cell[]): Cell {
  const drawn = cells.filter((cell) => cell !== undefined);

  if (drawn.length === 0) return undefined;

  const mean = (channel: 0 | 1 | 2): number =>
    Math.round(drawn.reduce((sum, cell) => sum + cell[channel], 0) / drawn.length);

  return [mean(0), mean(1), mean(2)];
}

/** `cells` with each empty one next to a drawn one filled, once. */
function filled(cells: readonly Cell[], columns: number, rows: number): Cell[] {
  return cells.map((cell, at) => {
    if (cell !== undefined) return cell;

    const [row, column] = [Math.floor(at / columns), at % columns];
    const near: Cell[] = [];

    for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r += 1)
      for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c += 1)
        near.push(cells[r * columns + c]);

    return meanOf(near);
  });
}

/** `map`'s samples as RGBA bytes under `scale`; an empty sample no pass reaches is clear. */
export function colours(map: FaceMap, scale: Scale): Uint8Array<ArrayBuffer> {
  const { columns, rows, values } = map;

  let cells: Cell[] = Array.from(values, (value) =>
    Number.isNaN(value) ? undefined : byteRamp(shareOf(value, scale)),
  );

  for (let pass = 0; pass < REACH; pass += 1) cells = filled(cells, columns, rows);

  const bytes = new Uint8Array(columns * rows * 4);

  for (const [at, cell] of cells.entries()) {
    if (cell === undefined) continue;

    bytes.set([...cell, 255], at * 4);
  }

  return bytes;
}
