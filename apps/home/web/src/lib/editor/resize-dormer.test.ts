/// <reference types="bun" />
// Resize on a dormer (ADR 31 *Handles per mode*, #955): a part on a roof face shows only its pitch
// and eave-height handles, which size it alone; its wall line is no handle of the house's size.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, pointer } from "./editor.harness.ts";
import { dragHandle, faceOf, heightsOf, lengthOf, standing } from "./resize.harness.ts";
import { dormered, GABLED } from "./shapes.harness.ts";

/** The dormer's part and its roof face, placed after the gabled house's twelve ids. */
const DORMER = { part: 13, face: 22 } as const;

const ON_DORMER = [0, 4.8, 2] as const;

test("in Resize a selected dormer shows only its pitch and eave height, which leave the house's size", () => {
  const { editor, engine } = bench(dormered());

  clickAt(editor, ON_DORMER);
  key(editor, "s");

  expect(editor.view.selection).toEqual([DORMER.part]);
  expect(editor.view.measured?.length).toBeUndefined();
  expect(editor.view.measured?.width).toBeUndefined();
  expect(standing(editor)).toEqual([
    ["pitch", DORMER.face],
    ["eaveHeight", DORMER.part],
  ]);

  const house = () => [
    lengthOf(engine, GABLED.south),
    lengthOf(engine, GABLED.east),
    heightsOf(engine, GABLED.part),
    ...GABLED.faces.map((face) => faceOf(engine, face)),
  ];

  const before = house();

  for (const [kind, id, read] of [
    ["pitch", DORMER.face, faceOf],
    ["eaveHeight", DORMER.part, heightsOf],
  ] as const) {
    const [original] = read(engine, id);

    pointer(editor, "up", dragHandle(editor, kind, id, [[0.5, 0.2, 0.3]]));

    expect(read(engine, id)[0]).toBeLessThan(original ?? NaN);
    expect(house()).toEqual(before);
  }
});
