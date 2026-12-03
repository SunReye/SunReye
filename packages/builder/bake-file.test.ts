// The occlusion bake's file (ADR 35 Occlusion bake): an 8-bit grey PNG of 1024², carrying the
// fingerprint of the atlas it was baked on, so a view whose atlas differs takes none of it.
import { expect, test } from "bun:test";
import { inflateSync } from "node:zlib";
import { BoxGeometry, Mesh, Vector3 } from "three";
import { decoded, encoded, fingerprint } from "./src/scene/bake-file.ts";
import { atlas, BAKE_SIDE, type Atlas } from "./src/scene/occlusion-bake.ts";

function wall(x: number): Mesh {
  const standing = new Mesh(new BoxGeometry(4, 3, 0.3));

  standing.position.set(x, 1.5, 0);
  standing.updateMatrixWorld();

  return standing;
}

/** `laid` with one corner of its ground's `uv1` moved by `by` in u. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js geometry, cloned.
function moved(laid: Atlas, by: number): Atlas {
  const ground = laid.ground.clone();
  const uv = ground.getAttribute("uv1");

  uv.setX(0, uv.getX(0) + by);

  return { ...laid, ground };
}

interface Chunk {
  readonly type: string;
  readonly data: Uint8Array;
  readonly crc: number;
}

function chunksOf(png: Uint8Array): Chunk[] {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const chunks: Chunk[] = [];

  for (let at = 8; at < png.length;) {
    const length = view.getUint32(at);
    const type = new TextDecoder().decode(png.subarray(at + 4, at + 8));

    chunks.push({
      type,
      data: png.subarray(at + 8, at + 8 + length),
      crc: view.getUint32(at + 8 + length),
    });
    at += 12 + length;
  }

  return chunks;
}

test("the same meshes laid again give the same fingerprint", async () => {
  const walls = { receivers: [wall(0), wall(6)], occluders: [] };

  expect(await fingerprint(atlas(walls))).toBe(await fingerprint(atlas(walls)));
  expect(await fingerprint(atlas(walls))).toMatch(/^[0-9a-f]{64}$/u);
});

test("a plain-http address, which has no crypto.subtle, gives the same fingerprint", async () => {
  const laid = atlas({ receivers: [wall(0), wall(5)], occluders: [] });
  const secure = await fingerprint(laid);

  Object.defineProperty(crypto, "subtle", { value: undefined, configurable: true });

  try {
    expect(await fingerprint(laid)).toBe(secure);
  } finally {
    Reflect.deleteProperty(crypto, "subtle");
  }

  expect(crypto.subtle).toBeDefined();
});

test("a uv moved by under an eighth of a texel keeps the fingerprint, by a texel changes it", async () => {
  const laid = atlas({ receivers: [wall(0)], occluders: [] });
  const kept = await fingerprint(laid);

  expect(await fingerprint(moved(laid, 0.01 / BAKE_SIDE))).toBe(kept);
  expect(await fingerprint(moved(laid, 1 / BAKE_SIDE))).not.toBe(kept);
});

test("the map is an 8-bit grey PNG of 1024², the fingerprint in its text, its top row v = 1", async () => {
  // Each map row r reads r: row 0 is v = 0, the bottom of the picture.
  const map = Uint8Array.from(
    { length: BAKE_SIDE * BAKE_SIDE },
    (_, i) => Math.floor(i / BAKE_SIDE) % 256,
  );

  const png = await encoded(map, "ab".repeat(32));
  const chunks = chunksOf(png);
  const header = chunks[0]?.data ?? new Uint8Array();
  const sides = new DataView(header.buffer, header.byteOffset, header.byteLength);

  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(chunks.map(({ type }) => type)).toEqual(["IHDR", "tEXt", "IDAT", "IEND"]);
  // Width, height; bit depth 8, colour type 0 (grey), deflate, filtering 0, no interlace.
  expect([sides.getUint32(0), sides.getUint32(4), ...header.subarray(8)]).toEqual([
    1024, 1024, 8, 0, 0, 0, 0,
  ]);
  expect(new TextDecoder().decode(chunks[1]?.data)).toBe(`sunreye-atlas\0${"ab".repeat(32)}`);

  for (const { type, data, crc } of chunks)
    expect(crc).toBe(Bun.hash.crc32(new Uint8Array([...new TextEncoder().encode(type), ...data])));

  const rows = inflateSync(chunks[2]?.data ?? new Uint8Array());

  expect(rows).toHaveLength(BAKE_SIDE * (BAKE_SIDE + 1));
  // No filter on any row; the top row is the map's last, the bottom its first.
  expect([
    rows[0],
    rows[1],
    rows[(BAKE_SIDE - 1) * (BAKE_SIDE + 1)],
    rows[(BAKE_SIDE - 1) * (BAKE_SIDE + 1) + 1],
  ]).toEqual([0, 1023 % 256, 0, 0]);
});

test("a stored bake reads back as the map it was made of, row 0 at v = 0, with its fingerprint", async () => {
  const map = Uint8Array.from({ length: BAKE_SIDE * BAKE_SIDE }, (_, i) => (i * 7) % 251);
  const png = await encoded(map, "cd".repeat(32));

  expect(await decoded(png.buffer)).toEqual({ map, fingerprint: "cd".repeat(32) });
});

test("bytes that are no bake of ours read as none: not a PNG, a damaged one, one without a fingerprint", async () => {
  const png = await encoded(new Uint8Array(BAKE_SIDE * BAKE_SIDE), "cd".repeat(32));
  const damaged = png.slice();
  // A byte of the width: the header's checksum no longer holds.
  damaged[18] = 0x08;

  const chunks = chunksOf(png);

  const plain = new Uint8Array([
    ...png.subarray(0, 33),
    ...png.subarray(33 + 12 + (chunks[1]?.data.length ?? 0)),
  ]);

  expect(await decoded(new TextEncoder().encode("bake.none").buffer)).toBeUndefined();
  expect(await decoded(damaged.buffer)).toBeUndefined();
  expect(await decoded(plain.buffer)).toBeUndefined();
});

test("a bake of another side reads back at its own side alone: a car's is no scene's", async () => {
  const side = 512;
  const map = Uint8Array.from({ length: side * side }, (_, i) => (i * 5) % 249);
  const png = await encoded(map, "ef".repeat(32));

  expect(await decoded(png.buffer, side)).toEqual({ map, fingerprint: "ef".repeat(32) });
  expect(await decoded(png.buffer)).toBeUndefined();

  const scene = await encoded(new Uint8Array(BAKE_SIDE * BAKE_SIDE), "ef".repeat(32));

  expect(await decoded(scene.buffer, side)).toBeUndefined();
});

test("an atlas of another side and margin lays its ground past the meshes by that margin", async () => {
  const laid = atlas({ receivers: [wall(0)], occluders: [] }, { side: 512, margin: 1 });

  laid.ground.computeBoundingBox();

  expect(laid.side).toBe(512);
  expect(
    laid.ground.boundingBox
      ?.getSize(new Vector3())
      .toArray()
      .map((metres) => Math.round(metres * 100) / 100),
  ).toEqual([6, 0, 2.3]);
  expect(await fingerprint(laid)).not.toBe(
    await fingerprint(atlas({ receivers: [wall(0)], occluders: [] })),
  );
});
