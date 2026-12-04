/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// The night light in the model the editor draws (#946, ADR 35 *Night*): a lit pane is dark glass by
// day and glows warm as the lamps come on across dusk; the light the lit panes spill is one decal
// on the floor or the roof below them. No light source is added and nothing animates.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { MeshStandardMaterial, type Material, type Mesh, type Object3D } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** The gabled house round the origin: its south wall, edge 8, runs east along z = 4 from x = -5,
 * 3 m high; its south roof face is 11. */
const HOUSE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** A front door on the south wall from x = -1 to x = 0: element 13, its fanlight lit on auto. */
const DOOR: Operation = {
  op: "add",
  object: { kind: "opening", opening: "frontDoor" },
  place: { part: 2, edge: 8, offset: 4 },
};

/** A window on the south wall from x = 2 to x = 3.2, 0.9 m up: element 14, set lit. */
const WINDOW: readonly Operation[] = [
  {
    op: "add",
    object: { kind: "opening", opening: "window" },
    place: { part: 2, edge: 8, offset: 7 },
  },
  { op: "set", ids: [14], property: "light", value: "on" },
];

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A model that has drawn each answer to `operations`. */
function drawn(...operations: readonly Operation[]): Model {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of operations) model.show(done(engine.apply(operation)));

  return model;
}

/** The material each run of the solid of `id` is drawn in, in the mesh's order. */
function runsOf(model: Model, id: number): Material[] {
  const solid = model.solids.get(id);
  const materials = solid === undefined || !Array.isArray(solid.material) ? [] : solid.material;

  return (solid?.geometry.groups ?? []).flatMap(({ materialIndex = -1 }) => {
    const material = materials[materialIndex];

    return material === undefined ? [] : [material];
  });
}

/** How strongly `material` glows, and in what colour. */
const glowOf = (material: Material | undefined): [number, number] =>
  material instanceof MeshStandardMaterial
    ? [material.emissiveIntensity, material.emissive.getHex()]
    : [-1, -1];

/** The spill decal's corners, x, y and z, to the centimetre. */
function cornersOf(spill: Mesh): number[][] {
  const position = spill.geometry.getAttribute("position");
  const corners: number[][] = [];

  for (let at = 0; at < (position?.count ?? 0); at += 1) {
    corners.push(
      [position.getX(at), position.getY(at), position.getZ(at)].map((value) => centi(value)),
    );
  }

  return corners;
}

const centi = (value: number): number => Math.round(value * 100) / 100;

test("a lit pane is glass by day, glows warm at night and between across dusk; an unlit one never", () => {
  const model = drawn(HOUSE, DOOR, ...WINDOW, {
    op: "set",
    ids: [14],
    property: "light",
    value: "off",
  });

  const [, fanlight] = runsOf(model, 13);
  const [, pane] = runsOf(model, 14);

  expect(glowOf(fanlight)[0]).toBe(0);
  expect(model.light(0)).toBe(false);
  expect(model.light(1)).toBe(true);

  const [night, warm] = glowOf(fanlight);

  expect(night).toBeGreaterThan(0);
  // Warm: more red than blue.
  expect(warm >> 16).toBeGreaterThan(warm & 0xff);
  // Its emissive colour is black.
  expect(glowOf(pane)[1]).toBe(0);

  model.light(0.5);

  expect(glowOf(fanlight)[0]).toBeCloseTo(night / 2, 6);
  // The same lamps again change nothing, so nothing is drawn again.
  expect(model.light(0.5)).toBe(false);
});

test("the light the lit panes spill is one decal on the floor before them, shown as the lamps come on", () => {
  const model = drawn(HOUSE, DOOR, ...WINDOW);
  const { spill } = model.glow;

  // Beside the model, not in it: it casts no shadow and takes none.
  expect(model.group.children).not.toContain(spill);
  expect(spill.visible).toBe(false);
  expect(spill.castShadow).toBe(false);

  model.light(1);

  expect(spill.visible).toBe(true);

  // A quad before each lit pane, on the floor, out from the south wall (higher fanlight farther out).
  const corners = cornersOf(spill);

  expect(corners).toHaveLength(8);
  expect(corners.every(([, y = NaN, z = NaN]) => y > 0 && y < 0.05 && z > 4 && z < 10)).toBe(true);

  const [door, window] = [corners.slice(0, 4), corners.slice(4)].map((quad) =>
    quad.reduce((sum, [x = NaN]) => sum + x / 4, 0),
  );

  expect([centi(door ?? NaN), centi(window ?? NaN)]).toEqual([-0.5, 2.6]);
});

test("a lit pane in a dormer spills its light on the roof below it", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(done(engine.apply(HOUSE)));
  model.show(
    done(
      engine.apply({
        op: "placeDormer",
        dormer: "schleppgaube",
        face: 11,
        middle: [0, 2],
        width: 2,
        depth: 1.5,
      }),
    ),
  );

  const added = done(
    engine.apply({
      op: "add",
      object: { kind: "opening", opening: "window", width: 0.6, height: 0.4, sill: 0.1 },
      place: { on: 13 },
    }),
  );

  model.show(added);
  model.show(done(engine.apply({ op: "set", ids: added.created, property: "light", value: "on" })));
  model.light(1);

  const corners = cornersOf(model.glow.spill);

  expect(corners).toHaveLength(4);
  // On the south roof face (whose 0.5 m overhang dips to 2.625 m at the eave), never on the floor.
  expect(corners.every(([, y = NaN]) => y > 2.5)).toBe(true);
});

test("night adds no light source", () => {
  const model = drawn(HOUSE, DOOR);
  const lights: Object3D[] = [];

  model.light(1);

  for (const shown of [model.group, model.glow.spill]) {
    shown.traverse((object) => {
      if ("isLight" in object) lights.push(object);
    });
  }

  expect(lights).toEqual([]);
});

test("by day no spill is laid, so a drag's answers cast no rays for it; the lamps coming on lay it", () => {
  const model = drawn(HOUSE, DOOR, ...WINDOW);

  expect(cornersOf(model.glow.spill)).toEqual([]);

  model.light(0.3);

  expect(cornersOf(model.glow.spill)).toHaveLength(8);
});
