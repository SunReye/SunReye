/// <reference types="bun" />
// The label rows (#908 *Labels*, #942): labels in rows round the labelled objects, each row in its
// objects' order so leaders do not cross, wrapping when too wide, never overlapping and inside the
// canvas between its zones. Ported from the dashboard's chips (ADR 35 *Labels*).
import { describe, expect, test } from "bun:test";
import {
  arrange,
  type Box,
  type Frame,
  type Placing,
} from "../../../../../../packages/builder/src/editor/label-rows.ts";

/** A phone's canvas: the bars across its top, the rail on its left, a house in its middle. */
const PHONE: Frame = {
  width: 414,
  height: 600,
  zones: { top: 64, right: 0, bottom: 76, left: 64 },
  around: { left: 150, right: 330, top: 250, bottom: 420 },
};

const label = (x: number, w = 110): Placing => ({ x, w, h: 28 });

function overlaps(a: Box, b: Box): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}

function inside(box: Box, { width, height, zones }: Frame): boolean {
  return (
    box.x - box.w / 2 >= zones.left &&
    box.x + box.w / 2 <= width - zones.right &&
    box.y - box.h / 2 >= zones.top &&
    box.y + box.h / 2 <= height - zones.bottom
  );
}

const CASES = {
  "three objects": [label(200), label(240, 130), label(300)],
  "all on one point": Array.from({ length: 7 }, () => label(240)),
  "past every edge": [label(-50), label(500, 160), label(900)],
} satisfies Record<string, readonly Placing[]>;

describe("labels at phone width", () => {
  for (const [name, labels] of Object.entries(CASES))
    test(`${name}: never overlap and stay inside the canvas`, () => {
      const boxes = arrange(labels, PHONE);

      expect(boxes).toHaveLength(labels.length);

      for (const [i, a] of boxes.entries()) {
        expect(inside(a, PHONE)).toBe(true);

        for (const b of boxes.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
      }
    });
});

test("a lone label sits over its object, clear above the labelled objects", () => {
  expect(arrange([label(240)], PHONE)).toEqual([{ x: 240, y: 226, w: 110, h: 28 }]);
});

/** A label's box beside where its object lies across the canvas. */
interface Placed {
  readonly box: Box;
  readonly object: number;
}

const byObject = (a: Placed, b: Placed): number => a.object - b.object;

test("a row runs in its objects' order, so its leaders never cross, and wraps when too wide", () => {
  const labels = [label(300), label(200), label(250), label(220)];
  const boxes = arrange(labels, PHONE);
  const placed = boxes.map((box, i): Placed => ({ box, object: labels[i]?.x ?? 0 }));

  const rows = Map.groupBy(placed, ({ box }: Placed) => box.y);

  // Four labels 110 px wide do not fit 334 px: two rows, each west to east as its objects lie.
  expect(rows.size).toBe(2);

  for (const row of rows.values()) {
    const across = row.toSorted(byObject).map(({ box }: Placed) => box.x);

    expect(across).toEqual(across.toSorted((a: number, b: number) => a - b));
  }
});

test("labels go below the labelled objects when there is no room above them", () => {
  const high = { ...PHONE, around: { ...PHONE.around, top: 90 } };
  const [box] = arrange([label(240)], high);

  expect(box?.y).toBe(420 + 10 + 14);
});
