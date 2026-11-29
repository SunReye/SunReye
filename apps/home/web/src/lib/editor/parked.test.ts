/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine's answers, read in place. */
// Which cars the scene parks (#951, ADR 35 *Car places*): one on each car place whose loadpoint
// device reports a connected vehicle, at the place's centre, its nose along the place's −z, in
// the place's colour or the plain paint, in its uploaded body where it names one.
import { expect, test } from "bun:test";
import {
  openEngine,
  type AddedCarPlace,
  type Answer,
  type Operation,
  type Refused,
} from "@sunreye/scene";
import { Euler, Vector3 } from "three";
import { CarPlaces, PLAIN } from "../../../../../../packages/builder/src/editor/parked.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

const BODY = "ab".repeat(32);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

const place = (ground: [number, number], given: Omit<AddedCarPlace, "kind">): Operation => ({
  op: "add",
  object: { kind: "carPlace", ...given },
  place: { ground },
});

const round = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

/** Where a car turned by `heading` points its nose, x, y and z. */
const nose = (heading: number): number[] =>
  new Vector3(0, 0, -1)
    .applyEuler(new Euler(0, heading, 0))
    .toArray()
    .map((run) => round(run));

/** Car places 1 to 4: device 4 in blue, device 4 bare in its body turned a quarter, device 9,
 * none. */
function places() {
  const engine = openEngine(instance.exports);
  const cars = new CarPlaces();

  for (const operation of [
    place([0, 0], { device: 4, colour: "#336699" }),
    place([10, 0], { device: 4, body: BODY }),
    place([20, 0], { device: 9 }),
    place([30, 0], {}),
    { op: "rotate", ids: [2], centre: [10, 0], angle: 90 } as const,
  ]) {
    cars.learn(done(engine.apply(operation)));
  }

  return { engine, cars };
}

test("a car parks on each place whose device is connected, at its centre, nose along its −z", () => {
  const { cars } = places();
  const parked = cars.parked(new Set([4]));

  expect(
    parked.map(({ id, at, length, colour, body }) => ({ id, at, length, colour, body })),
  ).toEqual([
    { id: 1, at: [0, 0, 0], length: 5, colour: "#336699", body: undefined },
    { id: 2, at: [10, 0, 0], length: 5, colour: PLAIN, body: BODY },
  ]);
  expect(parked.map(({ heading }) => nose(heading))).toEqual([
    [0, 0, -1],
    [1, 0, 0],
  ]);
});

test("no car parks while no device is connected, nor on a place gone", () => {
  const { engine, cars } = places();

  expect(cars.parked(new Set())).toEqual([]);

  cars.learn(done(engine.apply({ op: "delete", ids: [1] })));

  expect(cars.parked(new Set([4, 9])).map(({ id }) => id)).toEqual([2, 3]);
});
