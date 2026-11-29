/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// Openings in the model the editor draws (#945, ADR 35 *Look*): each run of an opening's mesh in
// what the engine names it, frame in clay, pane in dark glass, a door's leaf in a darker grey;
// red for a refusal and at half opacity round the roof view's face like every mesh.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { MeshStandardMaterial, type Material } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { GROUND, TONE } from "../../../../../../packages/builder/src/scene/materials.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

const HOUSE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** An opening on the house's south wall, edge 8 of part 2: element 13. */
const opening = (kind: "window" | "frontDoor"): Operation => ({
  op: "add",
  object: { kind: "opening", opening: kind },
  place: { part: 2, edge: 8, offset: 4 },
});

const GLASS = 0x151b22;

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A model that has drawn the house and `added`, and the answer that added it. */
function drawn(added: Operation) {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(done(engine.apply(HOUSE)));

  const trim = model.group.children.length;
  const answer = done(engine.apply(added));

  model.show(answer);

  return { model, answer, engine, trim };
}

const hex = (material: Material | undefined): number =>
  material instanceof MeshStandardMaterial ? material.color.getHex() : -1;

/** The colour each run of the solid of `id` is drawn in, in the mesh's order, and how many of
 * its indices the runs take. */
function runsOf(model: Model, id: number) {
  const solid = model.solids.get(id);
  const materials = solid === undefined || !Array.isArray(solid.material) ? [] : solid.material;
  const groups = solid?.geometry.groups ?? [];

  return {
    colours: groups.map(({ materialIndex = -1 }) => hex(materials[materialIndex])),
    taken: groups.reduce((sum, { count }) => sum + count, 0),
    starts: groups.map(({ start }) => start),
  };
}

test("a window is drawn with its frame in clay and its pane in dark glass, and trims nothing", () => {
  const { model, answer, trim } = drawn(opening("window"));
  const mesh = answer.changed.meshes.get(13);
  const { colours, taken, starts } = runsOf(model, 13);

  expect(mesh?.finishes?.map(({ finish }) => finish)).toEqual(["frame", "glass"]);
  expect(colours).toEqual([TONE.clay, GLASS]);
  // The runs take every index, one after the other.
  expect(taken).toBe(mesh?.indices.length ?? -1);
  expect(starts).toEqual([0, mesh?.finishes?.[0]?.count ?? -1]);
  // One more solid, and no trim along its sill.
  expect(model.group.children).toHaveLength(trim + 1);
  expect(model.solids.get(13)?.castShadow).toBe(true);
});

test("a front door is drawn with its leaf in the darker grey", () => {
  const { model, answer } = drawn(opening("frontDoor"));
  const finishes = answer.changed.meshes.get(13)?.finishes?.map(({ finish }) => finish) ?? [];

  const tones = {
    frame: TONE.clay,
    glass: GLASS,
    // By day a lit pane is glass as any other.
    lit: GLASS,
    leaf: TONE.metal,
    crown: TONE.foliage,
    trunk: TONE.wood,
    module: 0x0d1218,
    ...GROUND,
  };

  expect(finishes).toContain("leaf");
  expect(runsOf(model, 13).colours).toEqual(finishes.map((finish) => tones[finish]));
});

test("a tree is drawn with its trunk in wood and its crown in green clay, a hedge in green", () => {
  const tree = drawn({
    op: "add",
    object: { kind: "obstacle", obstacle: { kind: "tree" } },
    place: { ground: [10, 10] },
  });

  const hedge = drawn({
    op: "add",
    object: { kind: "obstacle", obstacle: { kind: "hedge" } },
    place: { ground: [10, 10] },
  });

  expect(runsOf(tree.model, 13).colours).toEqual([TONE.wood, TONE.foliage]);
  expect(runsOf(hedge.model, 13).colours).toEqual([TONE.foliage]);
  expect(tree.model.solids.get(13)?.castShadow).toBe(true);
});

test("an opening is red in a refusal and at half opacity round the roof view's face", () => {
  const { model } = drawn(opening("window"));
  const solid = model.solids.get(13);

  model.paint([13]);

  expect(hex(Array.isArray(solid?.material) ? undefined : solid?.material)).toBe(0xef4444);

  model.paint([], 9);

  const faded = Array.isArray(solid?.material) ? undefined : solid?.material;

  expect([faded?.transparent, faded?.opacity]).toEqual([true, 0.5]);

  model.paint([]);

  expect(runsOf(model, 13).colours).toEqual([TONE.clay, GLASS]);
});

test("an opening sized by a drag is drawn in place, its runs kept", () => {
  const { model, engine } = drawn(opening("window"));
  const solid = model.solids.get(13);

  model.show(done(engine.apply({ op: "resize", id: 13, handle: "width", value: 2 })));

  expect(model.solids.get(13)).toBe(solid);
  expect(runsOf(model, 13).colours).toEqual([TONE.clay, GLASS]);
});
