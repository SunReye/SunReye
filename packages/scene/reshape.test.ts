// `reshape` through the typed wrapper (ADR 30): a generated building made again with another
// ready roof or its ridge turned, in one answer that names what went.

/* oxlint-disable typescript/prefer-readonly-parameter-types -- an engine holds its scene. */
import { expect, test } from "bun:test";
import type { Engine, Id } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

/** An engine with a Satteldach on a 10 m by 8 m house, and its building's id. */
interface House {
  readonly engine: Engine;
  readonly building: Id;
}

function house(): House {
  const engine = openEngine(instance.exports);

  const placed = engine.apply({
    op: "placeRoof",
    roof: "satteldach",
    corner: [0, 0],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 7,
  });

  if ("refused" in placed) throw new Error(placed.refused.code);

  const building = engine.elements().find(({ kind }) => kind === "building")?.id ?? 0;

  return { engine, building };
}

/** How many roof faces the building's reading holds. */
function faces(engine: Engine, building: Id): number {
  const read = engine.read([building]);

  if ("refused" in read) throw new Error(read.refused.code);

  return [...read.derived.values()].filter(({ kind }) => kind === "face").length;
}

test("a reshape makes the building again with another ready roof, and turns its ridge", () => {
  const { engine, building } = house();

  expect(faces(engine, building)).toBe(2);

  const walm = engine.apply({ op: "reshape", building, roof: "walmdach" });

  expect("refused" in walm).toBe(false);
  expect(faces(engine, building)).toBe(4);

  const turned = engine.apply({ op: "reshape", building, roof: "satteldach", turnRidge: true });

  expect("refused" in turned).toBe(false);
  expect(faces(engine, building)).toBe(2);
});

test("a building that no ready roof made is refused with its code", () => {
  const engine = openEngine(instance.exports);

  engine.apply({
    op: "drawRectangle",
    corners: [
      [0, 0],
      [4, 3],
    ],
    eaveHeight: 3,
  });

  const building = engine.elements().find(({ kind }) => kind === "building")?.id ?? 0;
  const answer = engine.apply({ op: "reshape", building, roof: "walmdach" });

  expect(answer).toMatchObject({ refused: { code: "no_ready_roof", ids: [building] } });
});

test("a building's element names its ready roof and whether its ridge is turned", () => {
  const { engine, building } = house();
  const named = () => engine.elements().find(({ id }) => id === building);

  expect(named()).toMatchObject({ roof: "satteldach" });
  expect(named()?.turnedRidge).toBeUndefined();

  engine.apply({ op: "reshape", building, roof: "zeltdach", turnRidge: true });

  expect(named()).toMatchObject({ roof: "zeltdach", turnedRidge: true });
});
