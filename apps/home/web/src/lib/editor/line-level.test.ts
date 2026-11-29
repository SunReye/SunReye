/// <reference types="bun" />
// Line's levels and directions (ADR 31 *Drawing*, *Snapping*, #926): a chain on a face of the
// part selected snaps to its eave, one elsewhere is on the ground, the Plan camera draws as the 3D
// one does, and a line snaps parallel and square to an edge nearby.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimed, aimedAt, bench, clickAt, clickOn, documentOf, key } from "./editor.harness.ts";
import { asked, lastNearby, pointsOf } from "./line.harness.ts";
import { GABLED, ON_GABLED, gabled } from "./shapes.harness.ts";

/** A place on the gabled house's south face 0.2 m in from its eave, its height there. */
const BY_THE_EAVE = [2, 3 + 0.2 * 0.75, 3.8] as const;

test("in Line a chain started on a face of the part selected is drawn on it, snapping to its eave", () => {
  const { editor, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "l");
  aimedAt(editor, "move", BY_THE_EAVE);

  expect(editor.view.snap?.name).toBe("eave");
  expect(lastNearby(calls)).toMatchObject({
    level: { face: GABLED.faces[0] },
  });

  clickAt(editor, BY_THE_EAVE);
  // Straight up the face from the eave: square to it.
  clickAt(editor, [2.1, 4.5, 2]);

  expect(asked(calls)).toEqual([
    [
      {
        op: "drawLine",
        points: [
          [expect.closeTo(2, 9), 4],
          [expect.closeTo(2, 9), expect.closeTo(2, 2)],
        ],
      },
    ],
  ]);
  const [start, end] = pointsOf(calls, 0);

  expect(end?.[0]).toBe(start?.[0]);
});

test("in Line nothing selected, a chain over a house is drawn on the ground", () => {
  const { editor, calls } = bench(gabled());

  key(editor, "l");
  aimedAt(editor, "move", ON_GABLED);

  expect(lastNearby(calls)).toMatchObject({
    level: "ground",
  });
});

test("in Line the Plan camera draws as the 3D one does, snapping to a ground angle", () => {
  const { editor, calls, later } = bench();

  editor.look("plan");
  later(600);
  key(editor, "l");
  clickOn(editor, [0, 0]);
  // 1° off north.
  clickOn(editor, [0.07, -4]);

  expect(asked(calls)).toEqual([
    [{ op: "drawLine", points: [[expect.closeTo(0, 9), expect.closeTo(0, 9)], expect.anything()] }],
  ]);

  const [start, end] = pointsOf(calls, 0);

  expect(end?.[0]).toBe(start?.[0]);
  expect(end?.[1]).toBeCloseTo(-4, 2);
});

/** The plan direction `degrees` anticlockwise from east, `length` long. */
const toward = (degrees: number, length: number): readonly [number, number] => [
  Math.cos((degrees * Math.PI) / 180) * length,
  -Math.sin((degrees * Math.PI) / 180) * length,
];

test("in Line a line from the last point snaps parallel and square to an edge nearby, named so", () => {
  // A closed triangle whose long side runs at 20°, so neither snap is a ground angle.
  const [ex, ez] = toward(20, 4);

  const { editor } = bench(
    documentOf({
      op: "drawLine",
      points: [
        [0, 0],
        [ex, ez],
        [0, -5],
        [0, 0],
      ],
    }),
  );

  editor.act("line");
  // South of the long side, 1.6 m off it: further than a snap's reach, near enough to align.
  clickOn(editor, [2, 1]);

  const [px, pz] = toward(21, 1);

  aimed(editor, "move", [2 + px, 1 + pz]);

  expect(editor.view.snap?.name).toBe("parallel");

  const [qx, qz] = toward(111, 0.8);

  aimed(editor, "move", [2 + qx, 1 + qz]);

  expect(editor.view.snap?.name).toBe("perpendicular");
});
