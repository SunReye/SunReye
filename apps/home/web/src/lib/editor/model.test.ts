/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// The model the editor draws (#930, ADR 35 Look): the engine's meshes in white clay, walls
// off-white and roofs a cooler grey, shading and shaded, with the trim drawn only; replaced under
// their ids; red for a refusal, half opacity round the roof view's face.
import { expect, test } from "bun:test";
import {
  openEngine,
  type Answer,
  type Engine,
  type Id,
  type Operation,
  type Refused,
} from "@sunreye/scene";
import { Box3, Mesh, MeshStandardMaterial, Sphere, type InstancedMesh } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { TONE } from "../../../../../../packages/builder/src/scene/materials.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

const SATTELDACH: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [0, 0],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 5,
};

const FLAT: Operation = {
  op: "drawRectangle",
  corners: [
    [0, 0],
    [4, 3],
  ],
  eaveHeight: 3,
};

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A model that has drawn `operation`'s answer, and that answer. */
function drawn(operation: Operation) {
  const answer = done(openEngine(instance.exports).apply(operation));
  const model = new Model();

  model.show(answer);

  return { model, answer };
}

const solids = (model: Model): Mesh[] =>
  model.group.children.filter(
    (child): child is Mesh => child instanceof Mesh && !("isInstancedMesh" in child),
  );

const trims = (model: Model): InstancedMesh[] =>
  model.group.children.filter((child): child is InstancedMesh => "isInstancedMesh" in child);

function colour(solid: Mesh | undefined): number {
  return solid?.material instanceof MeshStandardMaterial ? solid.material.color.getHex() : -1;
}

test("walls are drawn in the clay, roof faces in the cooler grey, and all of it shades and is shaded", () => {
  const { model, answer } = drawn(SATTELDACH);
  const all = solids(model);

  // Four walls and two roof faces.
  expect(all).toHaveLength(answer.changed.meshes.size);
  expect(all.filter((solid) => colour(solid) === TONE.clay)).toHaveLength(4);
  expect(all.filter((solid) => colour(solid) === TONE.roof)).toHaveLength(2);
  expect(all.every((solid) => solid.castShadow && solid.receiveShadow)).toBe(true);
});

test("a mesh is drawn from both sides, with the normal of the side seen", () => {
  const { model } = drawn(FLAT);

  for (const solid of solids(model)) {
    // The grid object's pillar and door are two materials.
    for (const material of [solid.material].flat())
      expect(material).toMatchObject({ side: 2, flatShading: true });
  }
});

test("a gable roof is trimmed, with caps and gutters drawn only; a flat one is not", () => {
  const gabled = trims(drawn(SATTELDACH).model);

  expect(gabled).toHaveLength(2);
  expect(gabled.every((run) => !run.castShadow && !run.receiveShadow)).toBe(true);
  expect(trims(drawn(FLAT).model)).toHaveLength(0);
});

test("an answered mesh is drawn in place of the one of its id, and the trim follows the roof", () => {
  const { model, answer } = drawn(SATTELDACH);
  const before = model.group.children.length;

  expect(model.show(answer)).toBe(true);
  expect(model.group.children).toHaveLength(before);
  expect(model.solids.size).toBe(answer.changed.meshes.size);

  // Every roof face went: the trim with it.
  const faces = [...model.solids.keys()].filter((id) => colour(model.solids.get(id)) === TONE.roof);

  model.show({ ...answer, changed: { ...answer.changed, meshes: new Map() }, deleted: faces });

  expect(trims(model)).toHaveLength(0);
  // The four walls and the grid object.
  expect(solids(model)).toHaveLength(5);
});

/** The spheres the renderer culls the model's meshes and trim by: each worked out once, and kept
 * until cleared. */
function spheres(model: Model): Sphere[] {
  for (const solid of solids(model))
    if (solid.geometry.boundingSphere === null) solid.geometry.computeBoundingSphere();

  for (const run of trims(model)) if (run.boundingSphere === null) run.computeBoundingSphere();

  return [
    ...solids(model).map((solid) => solid.geometry.boundingSphere),
    ...trims(model).map((run) => run.boundingSphere),
  ].map((sphere) => sphere ?? new Sphere());
}

test("a mesh moved by a drag is drawn where it went, and is seen there and not where it was", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(done(engine.apply(SATTELDACH)));

  const building = engine.elements().find((element) => element.kind === "building")?.id ?? 0;
  const bounds = (): Box3 => new Box3().setFromObject(model.group);
  const before = bounds();

  spheres(model);
  done(engine.begin({ op: "move", ids: [building], offset: [0, 0] }));

  // Further each time than the house is wide: nothing of where it stood is where it went.
  for (const east of [30, 60]) {
    model.show(done(engine.preview({ op: "move", ids: [building], offset: [east, 0] })));

    const after = bounds();

    expect(after.min.x).toBeCloseTo(before.min.x + east, 3);
    expect(after.max.x).toBeCloseTo(before.max.x + east, 3);
    expect(
      spheres(model).every(({ center }) => center.x > after.min.x && center.x < after.max.x),
    ).toBe(true);
  }

  engine.commit();
});

test("an answer that names no mesh leaves the model as it is", () => {
  const { model, answer } = drawn(FLAT);

  expect(model.show({ ...answer, changed: { ...answer.changed, meshes: new Map() } })).toBe(false);
});

test("a refusal's meshes are red, and the roof view's other meshes are at half opacity", () => {
  const { model } = drawn(SATTELDACH);
  const ids: Id[] = [...model.solids.keys()];

  const [face = 0, wall = 0] = [
    ids.find((id) => colour(model.solids.get(id)) === TONE.roof),
    ids.find((id) => colour(model.solids.get(id)) === TONE.clay),
  ];

  const refused = [wall];

  expect(model.paint(refused)).toBe(true);
  expect(colour(model.solids.get(wall))).toBe(0xef4444);

  // The same again changes nothing: the view hands over the same list until it changes.
  expect(model.paint(refused)).toBe(false);

  model.paint([], face);

  const opacity = (id: Id): number => {
    const material = model.solids.get(id)?.material;

    return material instanceof MeshStandardMaterial ? material.opacity : -1;
  };

  expect(opacity(face)).toBe(1);
  expect(opacity(wall)).toBe(0.5);
});

const ROOFS = [
  "satteldach",
  "pultdach",
  "flachdach",
  "walmdach",
  "zeltdach",
  "mansarddach",
  "mansardwalmdach",
  "tonnendach",
  "versetztesPultdach",
  "sheddach",
  "schmetterlingsdach",
  "schleppdach",
  "flachdachMitAttika",
  "krueppelwalmdach",
] as const;

const TEMPLATES = ["detachedHouse", "bungalow", "hipRoofHouse", "lHouse", "terraceEnd"] as const;

const DORMERS = [
  "schleppgaube",
  "satteldachgaube",
  "walmgaube",
  "flachdachgaube",
  "zwerchhaus",
] as const;

/** Whether the model draws each of the answer's meshes in the clay of what the engine says it is:
 * a face is a roof, a wall-line edge's mesh a wall. A mismatch is the elements it names. An
 * opening is drawn run by run in its own finishes. */
function mismatched(engine: Engine, answer: Answer): string[] {
  const kinds = new Map(engine.elements().map((element) => [element.id, element.kind]));
  const model = new Model();

  model.show(answer);

  // A dormer's back has a wall of no triangles: nothing is drawn for it. The grid object is no
  // building's.
  const solid = [...answer.changed.meshes].filter(
    ([id, mesh]) => mesh.indices.length > 0 && !["opening", "grid"].includes(kinds.get(id) ?? ""),
  );

  return solid.flatMap(([id]) => {
    const kind = kinds.get(id);
    const clayed = colour(model.solids.get(id));
    const wanted = kind === "face" ? TONE.roof : TONE.clay;

    return clayed === wanted ? [] : [`${id} is a ${kind}`];
  });
}

test("every ready roof and template is drawn in the clay of what the engine says each mesh is", () => {
  for (const roof of ROOFS) {
    const engine = openEngine(instance.exports);

    const answer = done(
      engine.apply({ ...SATTELDACH, op: "placeRoof", roof, top: roof === "flachdach" ? 3 : 6 }),
    );

    expect([roof, mismatched(engine, answer)]).toEqual([roof, []]);
  }

  for (const template of TEMPLATES) {
    const engine = openEngine(instance.exports);
    const answer = done(engine.apply({ op: "placeTemplate", template, corner: [0, 0] }));

    expect([template, mismatched(engine, answer)]).toEqual([template, []]);
  }
});

test("every ready dormer, on a roof face, is drawn in the clay of what the engine says each mesh is", () => {
  for (const dormer of DORMERS) {
    const engine = openEngine(instance.exports);
    const house = done(engine.apply(SATTELDACH));

    const face = [...house.changed.meshes].find(([id]) =>
      engine.elements().some((element) => element.id === id && element.kind === "face"),
    );

    const places = face?.[1].positions ?? new Float32Array(0);
    const corners = places.length / 3;

    const [east, south] = [0, 2].map((axis) =>
      Array.from({ length: corners }, (_, i) => places[3 * i + axis] ?? 0).reduce(
        (sum, value) => sum + value / corners,
        0,
      ),
    );

    const answer = done(
      engine.apply({
        op: "placeDormer",
        dormer,
        face: face?.[0] ?? 0,
        middle: [east ?? 0, south ?? 0],
        width: 2,
        depth: 2,
      }),
    );

    expect([dormer, mismatched(engine, answer)]).toEqual([dormer, []]);
  }
});
