/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// A part's own colours in the model the editor draws (ADR 35 Look, #944): a flat matte tint on
// its roof faces or walls in place of the clay, the clay again once cleared; an open part's posts
// in the walls' clay.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { Color, Mesh, MeshStandardMaterial, type InstancedMesh } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { TONE } from "../../../../../../packages/builder/src/scene/materials.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** A Satteldach: building 1, part 2, walls 7 to 10, roof faces 11 and 12. */
const SATTELDACH: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [0, 0],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 5,
};

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** An engine with a Satteldach and a model that drew it. */
function drawn() {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(done(engine.apply(SATTELDACH)));

  return { engine, model };
}

function material(model: Model, id: number): MeshStandardMaterial | undefined {
  const solid = model.solids.get(id);

  return solid?.material instanceof MeshStandardMaterial ? solid.material : undefined;
}

const colour = (model: Model, id: number): number => material(model, id)?.color.getHex() ?? -1;

test("a part's roof colour tints its roof faces, its wall colour its walls, matte as the clay", () => {
  const { engine, model } = drawn();

  expect(
    model.show(
      done(engine.apply({ op: "set", ids: [2], property: "roofColour", value: "#a5452c" })),
    ),
  ).toBe(true);
  model.show(done(engine.apply({ op: "set", ids: [2], property: "wallColour", value: "#ede3c8" })));

  expect([colour(model, 11), colour(model, 12)]).toEqual([0xa5452c, 0xa5452c]);
  expect([7, 8, 9, 10].map((wall) => colour(model, wall))).toEqual([
    0xede3c8, 0xede3c8, 0xede3c8, 0xede3c8,
  ]);
  expect(material(model, 11)?.roughness).toBe(material(model, 7)?.roughness);
  // One material for both faces of one colour, kept across answers.
  expect(material(model, 11)).toBe(material(model, 12));
});

/** The instance colours of `run`, as hex, without repeats. */
function tintsOf(run: InstancedMesh): number[] {
  const found = new Set<number>();
  const read = new Color();

  for (let at = 0; at < run.count; at += 1) {
    run.getColorAt(at, read);
    found.add(read.getHex());
  }

  return Array.from(found);
}

/** Each trim run's instance colours. */
const trimColours = (model: Model): number[][] =>
  model.group.children
    .filter((child): child is InstancedMesh => "isInstancedMesh" in child)
    .map((run) => tintsOf(run));

test("a tinted roof's ridge caps and verge rounds take its colour; its gutters stay the roofs' grey", () => {
  const { engine, model } = drawn();

  model.show(done(engine.apply({ op: "set", ids: [2], property: "roofColour", value: "#a5452c" })));

  expect(trimColours(model)).toEqual([[0xa5452c], [TONE.roof]]);
});

test("a colour cleared draws the clay again", () => {
  const { engine, model } = drawn();

  model.show(done(engine.apply({ op: "set", ids: [2], property: "roofColour", value: "#383e42" })));
  model.show(done(engine.apply({ op: "set", ids: [2], property: "roofColour" })));

  expect(colour(model, 11)).toBe(TONE.roof);
});

test("an open part's walls go and its posts are drawn in the walls' clay", () => {
  const { engine, model } = drawn();

  model.show(done(engine.apply({ op: "set", ids: [2], property: "open", value: true })));

  const posts = [3, 4, 5, 6].map((point) => model.solids.get(point));

  expect([7, 8, 9, 10].map((wall) => model.solids.has(wall))).toEqual([false, false, false, false]);
  expect(posts.every((post) => post instanceof Mesh && post.castShadow)).toBe(true);
  expect([3, 4, 5, 6].map((point) => colour(model, point))).toEqual([
    TONE.clay,
    TONE.clay,
    TONE.clay,
    TONE.clay,
  ]);
});
