/// <reference types="bun" />
// Gebäude zeichnen on a roof face (ADR 31 *On a roof face*, #1036): on the selected house's roof
// the rectangle is a dormer, its wall along the face's eave, its depth up the face, placed as one
// undo step and selected. On a house not selected it is drawn on the ground, as ever.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, clickOn, documentOf, key } from "./editor.harness.ts";
import type { Init } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";

const RISE = Math.tan((35 * Math.PI) / 180);

/** Snapping off: each click lands where it is aimed. */
const LOOSE: Init = { held: { alt: true } };

/** The house's north face at `x`, `z`: it rises from its eave at z = 0, 3 m up, at 35°. */
const onNorth = (x: number, z: number): readonly [number, number, number] => [x, 3 + RISE * z, z];

const HOUSE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [0, 0],
  width: 6,
  depth: 8,
  eaveHeight: 3,
  pitch: 35,
  turn: 0,
};

/** `value` to a hundredth of a millimetre. */
const near = (value: number): number => Math.round(value * 1e5) / 1e5 + 0;

/** The dormer `operation` places, its sizes to a hundredth of a millimetre: a face is struck in
 * single precision. Throws for any other operation. */
function dormerOf(operation: Operation | undefined) {
  if (operation?.op !== "placeDormer") throw new TypeError(`no dormer: ${operation?.op}`);

  return {
    ...operation,
    middle: operation.middle.map((value) => near(value)),
    width: near(operation.width),
    depth: near(operation.depth),
  };
}

test("on the selected house's roof the rectangle is a dormer along the eave, selected", () => {
  const { editor, engine, calls } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0], LOOSE);
  clickOn(editor, [6, 0], LOOSE);
  clickOn(editor, [3, 8], LOOSE);
  calls.length = 0;

  // Snapping on: the first click's ground under the roof catches no wall.
  clickAt(editor, onNorth(2, 1));
  // Off the eave's line: the wall runs along the eave all the same.
  clickAt(editor, onNorth(4, 1.6), LOOSE);

  // The outline is drawn where the first click struck the roof, not under it.
  expect(editor.view.rectangle?.height).toBeCloseTo(3 + RISE, 5);

  clickAt(editor, onNorth(3, 2.5), LOOSE);

  const dormer = dormerOf(applied(calls).at(-1));
  const part = engine.elements().findLast(({ kind }) => kind === "part");

  expect(dormer).toMatchObject({
    dormer: "satteldachgaube",
    middle: [3, 1.75],
    width: 2,
    depth: 1.5,
  });
  expect(part?.standing).toEqual({ face: dormer.face });
  expect(editor.view.selection).toEqual([part?.id ?? NaN]);
  expect(editor.view).toMatchObject({ mode: "rectangle", waits: "corner" });
});

test("on a house not selected the rectangle is drawn on the ground under it", () => {
  const { editor, calls } = bench(documentOf(HOUSE));

  key(editor, "b");
  clickAt(editor, onNorth(2, 1), LOOSE);
  clickAt(editor, onNorth(4, 1), LOOSE);
  clickAt(editor, onNorth(3, 2.5), LOOSE);

  expect(applied(calls).map(({ op }) => op)).not.toContain("placeDormer");
  expect(applied(calls).at(-1)?.op).toBe("placeRoof");
});
