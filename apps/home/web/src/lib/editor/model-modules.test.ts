/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// Modules drawn (ADR 34, #957): every module of the scene in one instanced draw, each from its
// place alone, red where a refusal names it or it needs a new place, glowing where selected
// (#966); none drawn, no draw.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { Color, LineLoop, Matrix4, Vector3 } from "three";
import { Marks } from "../../../../../../packages/builder/src/editor/marks.ts";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A model that has drawn a roof with a row of two modules, 15 and 16, and its engine. */
function laid() {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of [ROOF, TYPED, row([2, 6.5], [3.5, 6.5])])
    model.show(done(engine.apply(operation)));

  return { engine, model };
}

/** Where instance `index` puts the corner `[across, up]` of its module, to the millimetre. */
function cornerOf(model: Model, index: number, [across, up]: readonly [number, number]): number[] {
  const matrix = new Matrix4();

  model.modules.mesh.getMatrixAt(index, matrix);

  return new Vector3(across, up, 0)
    .applyMatrix4(matrix)
    .toArray()
    .map((at) => Math.round(at * 1000) / 1000);
}

test("the modules are one instanced draw, each instance from its module's place", () => {
  const { model } = laid();

  expect(model.modules.mesh.count).toBe(2);
  expect(model.group.children.filter((child) => child === model.modules.mesh)).toHaveLength(1);
  // Module 15 lies 1.73 m across and 1.95 m up the face from its overhang's corner, 2 cm over
  // the roof; its side runs 1.134 m across, its other 1.757 m up the 45° slope.
  expect(cornerOf(model, 0, [0, 0])).toEqual([1.43, 3.899, 7.121]);
  expect(cornerOf(model, 0, [1, 0])).toEqual([2.564, 3.899, 7.121]);
  expect(cornerOf(model, 0, [0, 1])).toEqual([1.43, 5.141, 5.879]);
});

test("a module deleted is drawn no more, and with none left there is no draw", () => {
  const { engine, model } = laid();

  model.show(done(engine.apply({ op: "delete", ids: [15] })));

  expect(model.modules.mesh.count).toBe(1);

  model.show(done(engine.apply({ op: "delete", ids: [16] })));

  expect(model.modules.mesh.count).toBe(0);
  expect(model.group.children).not.toContain(model.modules.mesh);
});

test("a module a refusal names is drawn red, the others as they were", () => {
  const { model } = laid();

  const colour = (index: number): string => {
    const seen = new Color();

    model.modules.mesh.getColorAt(index, seen);

    return seen.getHexString();
  };

  const drawn = colour(1);

  expect(model.paint([16])).toBe(true);
  expect(colour(1)).toBe("ef4444");
  expect(colour(0)).toBe(drawn);
});

test("a selected module glows in the selection's colour, red over it, and lets go when deselected", () => {
  const { model } = laid();

  const colour = (index: number): string => {
    const seen = new Color();

    model.modules.mesh.getColorAt(index, seen);

    return seen.getHexString();
  };

  const drawn = colour(0);

  model.modules.select([15, 16]);

  expect([colour(0), colour(1)]).toEqual(["3b82f6", "3b82f6"]);

  model.paint([16]);

  expect(colour(1)).toBe("ef4444");

  model.modules.select([]);

  expect(colour(0)).toBe(drawn);
});

test("a row's previews draw it as it grows and shrinks, and a cancel draws none of it", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of [ROOF, TYPED]) model.show(done(engine.apply(operation)));

  model.show(done(engine.begin(row([2, 6.5], [4.8, 6.5]))));

  expect(model.modules.mesh.count).toBe(3);

  model.show(done(engine.preview(row([2, 6.5]))));

  expect(model.modules.mesh.count).toBe(1);

  model.show(done(engine.cancel()));

  expect(model.modules.mesh.count).toBe(0);
});

test("a picked module is outlined round its panel, as other picked objects are", () => {
  const { model } = laid();
  const marks = new Marks(model.solids, model.modules, []);

  const loops = (): LineLoop[] =>
    marks.overlays.flatMap((overlay) =>
      overlay.children.filter((child): child is LineLoop => child instanceof LineLoop),
    );

  marks.outline({ selected: [15], hovered: [16] });

  const at = loops().map((loop) => loop.geometry.getAttribute("position"));

  // The hovered faintly first, then the selected: each through its panel's four corners, over
  // its top, a little off the roof along the face's normal from module 15's corner.
  expect(at.map((corners) => corners.count)).toEqual([4, 4]);
  expect(
    [at[1]?.getX(0), at[1]?.getY(0), at[1]?.getZ(0)].map((v) => Math.round((v ?? 0) * 100) / 100),
  ).toEqual([1.43, 3.93, 7.15]);

  marks.outline();

  expect(loops()).toEqual([]);
});
