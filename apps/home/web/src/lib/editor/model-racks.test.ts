/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// A rack field's and a railing row's modules drawn through the WASM engine (ADR 35, #993): each an
// instance of the one module draw, a rack's tilted 15° off its level roof, a railing's upright.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { Color, Line, Matrix4, Vector3, type Object3D } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { WireDraw } from "../../../../../../packages/builder/src/editor/wire-draw.ts";
import { balconied } from "./balconies.harness.ts";
import { DATASHEET } from "./modules.harness.ts";
import { flat, racked } from "./racks.harness.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A model that has drawn `document` and the operations `more` after it. */
function drawn(document: string, ...more: readonly Operation[]): Model {
  const engine = openEngine(instance.exports);
  const model = new Model();
  const loaded = engine.load(document);

  if ("refused" in loaded) throw new TypeError(loaded.refused.code);

  model.show(loaded);

  for (const operation of more) model.show(done(engine.apply(operation)));

  return model;
}

/** Where the corner `[across, up]` of instance `index`'s module lies. */
function cornerOf(model: Model, index: number, [across, up]: readonly [number, number]): Vector3 {
  const matrix = new Matrix4();

  model.modules.mesh.getMatrixAt(index, matrix);

  return new Vector3(across, up, 0).applyMatrix4(matrix);
}

test("a rack field's modules are instances of the one draw, each tilted 15° off the level roof", () => {
  const model = drawn(racked());

  expect(model.modules.mesh.count).toBe(8);

  const [low, high] = [cornerOf(model, 0, [0, 0]), cornerOf(model, 0, [0, 1])];

  // Its 1.757 m side runs up a slope of 15°.
  expect(high.y - low.y).toBeCloseTo(1.757 * Math.sin((15 * Math.PI) / 180), 3);
});

test("a railing row's modules are instances of the one draw, standing upright", () => {
  const small = {
    op: "addType",
    type: { kind: "module", ...DATASHEET, width: 0.4, height: 0.8 },
  } as const;

  const model = drawn(balconied(small), { op: "fillFace", face: 13, side: "front" });

  expect(model.modules.mesh.count).toBe(7);

  const [low, high] = [cornerOf(model, 0, [0, 0]), cornerOf(model, 0, [0, 1])];

  expect(high.y - low.y).toBeCloseTo(0.8, 3);
});

test("a roof without a rack field draws no module", () => {
  expect(drawn(flat()).modules.mesh.count).toBe(0);
});

const isLine = (object: Object3D | undefined): object is Line => object instanceof Line;

/** The points of the line `object`. */
function pointsOf(object: Object3D | undefined): Vector3[] {
  const at = isLine(object) ? object.geometry.getAttribute("position") : undefined;

  return Array.from(
    { length: at?.count ?? 0 },
    (_, index) => new Vector3(at?.getX(index) ?? 0, at?.getY(index) ?? 0, at?.getZ(index) ?? 0),
  );
}

test("in Wire racked modules are tinted, outlined and run through by the order line as any module", () => {
  const green = new Color(0x00ff00);
  const model = drawn(racked(), { op: "wire", ids: [15, 14], into: "new" });
  const wires = new WireDraw(model.modules, () => green);
  const strings = [{ colour: "var(--chart-1)", values: { modules: [15, 14] } }];

  const colourOf = (index: number): string => {
    const seen = new Color();

    model.modules.mesh.getColorAt(index, seen);

    return seen.getHexString();
  };

  wires.draw(strings, [21, 14]);

  // Instances run by id: 14 and 15 are the string's, 16 to 21 are in none.
  expect([0, 1, 2, 7].map((index) => colourOf(index))).toEqual([
    "00ff00",
    "00ff00",
    "6b7280",
    "6b7280",
  ]);

  const [order, toWire] = wires.group.children.filter((child) => child.name === "order");

  // The string's line runs from module 15's middle to module 14's, on their tilted panels, each
  // within 6 cm of the panel's middle (the line sits just over its glass; the next module is over a metre off).
  for (const [point, index] of [
    [pointsOf(order)[0], 1],
    [pointsOf(order)[1], 0],
  ] as const) {
    expect(point?.distanceTo(cornerOf(model, index, [0.5, 0.5]))).toBeLessThan(0.06);
  }

  expect(pointsOf(toWire)).toHaveLength(2);
  expect(wires.group.children.filter((child) => child.name === "outline")).toHaveLength(2);
});
