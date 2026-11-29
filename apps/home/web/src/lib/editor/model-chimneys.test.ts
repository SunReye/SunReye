/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// Roof chimneys in the model the editor draws (#948, ADR 35 *Roof chimneys*): in the roof view a
// chimney on the viewed face shows whole with it, one on another face at half opacity.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** A gabled house whose south roof face is element 11, its north 12. */
const HOUSE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** A chimney in the free place nearest the south face's middle: element 13. */
const CHIMNEY: Operation = { op: "add", object: { kind: "roofChimney" }, place: { on: 11 } };

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** The opacity the chimney is drawn at. */
function opacityOf(model: Model): number | undefined {
  const material = model.solids.get(13)?.material;
  const one = Array.isArray(material) ? material[0] : material;

  return one?.transparent === true ? one.opacity : 1;
}

test("in the roof view a chimney on the viewed face shows whole, on another at half opacity", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(done(engine.apply(HOUSE)));
  model.show(done(engine.apply(CHIMNEY)));

  model.paint([], 11);

  expect(opacityOf(model)).toBe(1);

  model.paint([], 12);

  expect(opacityOf(model)).toBe(0.5);

  model.paint([]);

  expect(opacityOf(model)).toBe(1);
});
