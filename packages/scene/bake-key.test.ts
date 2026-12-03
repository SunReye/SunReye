// The occlusion bake's key through the typed wrapper (ADR 35): the core and the browser compute it
// alike, so the WASM build gives the key the crate's own test pins for the same scene.
import { createHash } from "node:crypto";
import { expect, test } from "bun:test";
import type { Neighbour, Reading } from "./index.d.ts";
import { bakeKeyOf, openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

/** The key `crates/scene/src/tests/bake_key.rs` pins for this rectangle: 4 m by 3 m, walls 2.5 m. */
const RECTANGLE_KEY = "8ebe40f907703685e4d615ef42c2cd138c62aedf10be6eb94dff673b07db0901";

/** The key the crate pins for that rectangle with `WALL` shown around it. */
const NEIGHBOURED_KEY = "75a1cf43025b34c2ccd3cfd244c6477b947150f1b0f80816ab717ba904f88c06";

const WALL: Neighbour = {
  id: "DEHE0001",
  shown: "shown",
  faces: [
    [
      [0, 0, 11],
      [10, 0, 11],
      [10, 9, 11],
      [0, 9, 11],
    ],
  ],
};

function drawn() {
  const engine = openEngine(instance.exports);

  const answer = engine.apply({
    op: "drawRectangle",
    corners: [
      [4, -3],
      [0, 0],
    ],
    eaveHeight: 2.5,
  });

  if ("refused" in answer) throw new Error("refused");

  return { engine, drawn: answer.changed };
}

test("the browser's build gives the key the native build pins", () => {
  expect(drawn().engine.bakeKey()).toBe(RECTANGLE_KEY);
});

test("the browser's build gives the key with a shown neighbour the native build pins", () => {
  const { engine } = drawn();

  engine.surround([WALL]);

  expect(engine.bakeKey()).toBe(NEIGHBOURED_KEY);
});

test("the key, or none while the engine refuses one during a drag", () => {
  const { engine } = drawn();

  expect(bakeKeyOf(engine)).toBe(RECTANGLE_KEY);

  engine.begin({
    op: "drawRectangle",
    corners: [
      [9, -3],
      [6, 0],
    ],
    eaveHeight: 2.5,
  });

  expect(bakeKeyOf(engine)).toBeUndefined();
});

test("a neighbour shown changes the key, one deleted gives it back", () => {
  const { engine } = drawn();

  engine.surround([WALL]);
  expect(engine.bakeKey()).not.toBe(RECTANGLE_KEY);

  engine.surround([{ ...WALL, shown: "deleted" }]);
  expect(engine.bakeKey()).toBe(RECTANGLE_KEY);
});

/** A length or an id as 8 little-endian bytes, a run's count as 4. */
function number(value: number, bytes: 4 | 8): Buffer {
  const out = Buffer.alloc(bytes);

  if (bytes === 8) out.writeBigUInt64LE(BigInt(value));
  else out.writeUInt32LE(value);

  return out;
}

/** Whether a mesh is no car place's footprint, which a bake leaves out. */
const isOutside =
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Map of typed arrays, only read.
  (read: Reading) =>
    ([id]: readonly [number, unknown]): boolean =>
      read.derived.get(id)?.["kind"] !== "carPlace";

/** The layout of ADR 35's key, written out again from the meshes read, with no module and no neighbour. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Map of typed arrays, only read.
function recomputed(read: Reading): string {
  const hash = createHash("sha256");
  const meshes = [...read.meshes.entries()].filter(isOutside(read));

  hash.update("sunreye-occlusion-bake/3");
  hash.update(number(meshes.length, 8));

  for (const [id, mesh] of meshes) {
    hash.update(number(id, 8));
    hash.update(number(mesh.positions.length, 8));
    hash.update(Buffer.from(mesh.positions.buffer));
    hash.update(number(mesh.indices.length, 8));
    hash.update(Buffer.from(mesh.indices.buffer));
    hash.update(Buffer.from([mesh.tint === undefined ? 0 : 1]));

    if (mesh.tint !== undefined) {
      hash.update(number(mesh.tint.length, 8));
      hash.update(mesh.tint);
    }

    hash.update(number(mesh.finishes?.length ?? 0, 8));

    for (const { finish, count } of mesh.finishes ?? []) {
      const name = JSON.stringify(finish);

      hash.update(number(name.length, 8));
      hash.update(name);
      hash.update(number(count, 4));
    }
  }

  // No module is placed and no neighbour shown.
  hash.update(number(0, 8));
  hash.update(number(0, 8));

  return hash.digest("hex");
}

test("the key is the SHA-256 of the meshes' bytes, each list after its length", () => {
  const { engine, drawn: read } = drawn();

  expect(engine.bakeKey()).toBe(recomputed(read));
});
