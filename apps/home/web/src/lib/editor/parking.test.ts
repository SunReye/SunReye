/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// The parked cars in the studio (#951, ADR 35 *Car places*): one on each car place the engine
// read whose device is connected, at its stand, the default body in its place's colour or an
// upload scaled to the place's length, casting a shadow; drawn again only when the cars change.
import { expect, test } from "bun:test";
import {
  openEngine,
  type AddedCarPlace,
  type Answer,
  type Operation,
  type Refused,
} from "@sunreye/scene";
import { Box3, BoxGeometry, Group, Mesh, MeshPhysicalMaterial, Object3D, Vector3 } from "three";
import { Parking } from "../../../../../../packages/builder/src/editor/parking.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

const place = (ground: [number, number], given: Omit<AddedCarPlace, "kind">): Operation => ({
  op: "add",
  object: { kind: "carPlace", ...given },
  place: { ground },
});

/** To the micrometre. */
const micro = (runs: readonly number[]): number[] =>
  runs.map((run) => Math.round(run * 1e6) / 1e6 + 0);

/** A body 2 m wide, 1.5 m high and 4 m long, its nose along +z, the paint marked as the
 * default body's is. */
function body(): Group {
  const paint = new MeshPhysicalMaterial();
  const group = new Group();

  paint.userData["paint"] = true;
  group.add(new Mesh(new BoxGeometry(2, 1.5, 4), paint));

  return group;
}

/** Waits for a turn of the event loop. */
const settled = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/** Waits until `ready`, a turn of the event loop at a time, for at most 100. */
async function until(ready: () => boolean, turns = 100): Promise<void> {
  if (ready() || turns === 0) return;

  await settled();

  return until(ready, turns - 1);
}

/** The cars standing in `scene`. */
const cars = (scene: Object3D): Object3D[] => scene.getObjectsByProperty("name", "car");

/** Parking on the car places `operations` add, uploads read by `read`. */
function parking(
  operations: readonly Operation[],
  read?: (id: string) => Promise<ArrayBuffer | undefined>,
) {
  const engine = openEngine(instance.exports);
  const scene = new Object3D();
  let changes = 0;

  const parked = new Parking(scene, () => {
    changes += 1;
  });

  for (const operation of operations) parked.learn(done(engine.apply(operation)));

  const garaged = { template: () => Promise.resolve(body()), body: read, still: () => true };

  return {
    scene,
    park: (connected: readonly number[]) => {
      parked.park(new Set(connected), garaged);
    },
    changes: () => changes,
  };
}

test("a car stands on a connected place in the default body in its colour, casting a shadow", async () => {
  const { scene, park } = parking([
    place([3, -2], { device: 4, colour: "#336699" }),
    place([9, 9], { device: 5 }),
    { op: "rotate", ids: [1], centre: [3, -2], angle: 90 },
  ]);

  park([4]);
  await until(() => cars(scene).length > 0);

  const [car, other] = cars(scene);
  const [mesh] = car?.getObjectsByProperty("isMesh", true) ?? [];
  const material: unknown = mesh instanceof Mesh ? mesh.material : undefined;
  const nose = new Vector3(0, 0, -1).applyEuler(car?.rotation ?? new Object3D().rotation);

  expect(other).toBeUndefined();
  expect(micro(car?.position.toArray() ?? [])).toEqual([3, 0, -2]);
  expect(micro(nose.toArray())).toEqual([1, 0, 0]);
  expect(material instanceof MeshPhysicalMaterial && material.color.getHexString()).toBe("336699");
  expect(mesh?.castShadow).toBe(true);
  expect(new Box3().setFromObject(scene).min.y).toBeCloseTo(0);
});

test("the same cars parked again draw nothing; a car gone is taken away", async () => {
  const { scene, park, changes } = parking([place([0, 0], { device: 4 })]);

  park([4]);
  await until(() => cars(scene).length > 0);

  const drawn = changes();

  park([4]);
  await settled();

  expect(changes()).toBe(drawn);

  park([]);
  await until(() => cars(scene).length === 0);

  expect(cars(scene)).toEqual([]);
});

test("an uploaded body is scaled so its longer side is the place's length; one unread falls back", async () => {
  const glb = await Bun.file(
    new URL("../../../../../../packages/builder/src/editor/car.glb", import.meta.url),
  ).arrayBuffer();

  const { scene, park } = parking(
    [
      place([0, 0], { device: 4, length: 6, body: "a".repeat(64) }),
      place([9, 0], { device: 4, body: "b".repeat(64) }),
    ],
    (id) => Promise.resolve(id === "a".repeat(64) ? glb : undefined),
  );

  park([4]);
  // The upload decodes over a few turns of the event loop.
  await until(() => cars(scene).length === 2);

  const [uploaded, fallen] = cars(scene).map((car) =>
    new Box3().setFromObject(car).getSize(new Vector3()),
  );

  expect(Math.max(uploaded?.x ?? 0, uploaded?.z ?? 0)).toBeCloseTo(6);
  expect(Math.max(fallen?.x ?? 0, fallen?.z ?? 0)).toBeCloseTo(4);
});

test("a stored document loaded parks its connected car, as the dashboard opens one", async () => {
  const drawn = openEngine(instance.exports);

  done(drawn.apply(place([2, 2], { device: 4 })));

  const saved = drawn.save();

  if (saved instanceof Object) throw new TypeError(saved.refused.code);

  const scene = new Object3D();
  const parked = new Parking(scene, () => {});

  parked.learn(done(openEngine(instance.exports).load(saved)));
  parked.park(new Set([4]), { template: () => Promise.resolve(body()), still: () => true });
  await until(() => cars(scene).length > 0);

  expect(micro(cars(scene)[0]?.position.toArray() ?? [])).toEqual([2, 0, 2]);
});
