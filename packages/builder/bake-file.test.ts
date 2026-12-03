// The occlusion bake's file (ADR 35 Occlusion bake, #1051): an 8-bit grey PNG of 2048×2560 for a
// scene (2048² buildings above a 2048×512 band holding the 512² ground) and 512² for a car body,
// carrying the fingerprint of both atlases it was baked on, so a view whose atlas differs takes none.
import { expect, test } from "bun:test";
import { inflateSync } from "node:zlib";
import { BoxGeometry, Mesh, Vector3 } from "three";
import { decoded, encoded, fingerprint } from "./src/scene/bake-file.ts";
import { atlas, BAKE_SIDE, GROUND_SIDE, type Atlas } from "./src/scene/occlusion-bake.ts";

function wall(x: number): Mesh {
  const standing = new Mesh(new BoxGeometry(4, 3, 0.3));

  standing.position.set(x, 1.5, 0);
  standing.updateMatrixWorld();

  return standing;
}

/** `laid` with one corner of its `part`'s `uv1` moved by `by` in u. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js geometry, cloned.
function moved(laid: Atlas, part: "receiver" | "ground", by: number): Atlas {
  if (part === "ground") {
    const ground = laid.ground.clone();
    const uv = ground.getAttribute("uv1");

    uv.setX(0, uv.getX(0) + by);

    return { ...laid, ground };
  }

  const [first, ...rest] = laid.receivers;
  const receiver = first!.clone();
  const uv = receiver.getAttribute("uv1");

  uv.setX(0, uv.getX(0) + by);

  return { ...laid, receivers: [receiver, ...rest] };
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

test("the fingerprint covers both atlases: under an eighth of a texel keeps it, a texel changes it", async () => {
  const laid = atlas({ receivers: [wall(0)], occluders: [] });
  const kept = await fingerprint(laid);

  expect(laid.side).toBe(2048);
  expect(laid.groundSide).toBe(512);
  expect(await fingerprint(moved(laid, "receiver", 0.01 / BAKE_SIDE))).toBe(kept);
  expect(await fingerprint(moved(laid, "receiver", 1 / BAKE_SIDE))).not.toBe(kept);
  expect(await fingerprint(moved(laid, "ground", 0.01 / GROUND_SIDE))).toBe(kept);
  expect(await fingerprint(moved(laid, "ground", 1 / GROUND_SIDE))).not.toBe(kept);
});

test("a scene bake is a 2048×2560 grey PNG: 2048² buildings above a 512² ground band, each top row v = 1", async () => {
  // Each row r reads r (mod 256) for buildings and (r + 5) (mod 256) for ground: row 0 is v = 0.
  const map = Uint8Array.from(
    { length: BAKE_SIDE * BAKE_SIDE },
    (_, i) => Math.floor(i / BAKE_SIDE) % 256,
  );

  const ground = Uint8Array.from(
    { length: GROUND_SIDE * GROUND_SIDE },
    (_, i) => (Math.floor(i / GROUND_SIDE) + 5) % 256,
  );

  const png = await encoded({ map, ground, fingerprint: "ab".repeat(32) });
  const chunks = chunksOf(png);
  const header = chunks[0]?.data ?? new Uint8Array();
  const sides = new DataView(header.buffer, header.byteOffset, header.byteLength);

  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(chunks.map(({ type }) => type)).toEqual(["IHDR", "tEXt", "IDAT", "IEND"]);
  // Width, height; bit depth 8, colour type 0 (grey), deflate, filtering 0, no interlace.
  expect([sides.getUint32(0), sides.getUint32(4), ...header.subarray(8)]).toEqual([
    2048, 2560, 8, 0, 0, 0, 0,
  ]);
  expect(new TextDecoder().decode(chunks[1]?.data)).toBe(`sunreye-atlas\0${"ab".repeat(32)}`);

  for (const { type, data, crc } of chunks)
    expect(crc).toBe(Bun.hash.crc32(new Uint8Array([...new TextEncoder().encode(type), ...data])));

  const rows = inflateSync(chunks[2]?.data ?? new Uint8Array());
  const stride = BAKE_SIDE + 1;
  const height = BAKE_SIDE + GROUND_SIDE;

  expect(rows).toHaveLength(height * stride);
  // No filter on any row; each section's top row is its map's last, its bottom its first.
  expect([
    rows[0],
    rows[1],
    rows[(BAKE_SIDE - 1) * stride],
    rows[(BAKE_SIDE - 1) * stride + 1],
    rows[BAKE_SIDE * stride],
    rows[BAKE_SIDE * stride + 1],
    rows[BAKE_SIDE * stride + 1 + GROUND_SIDE],
    rows[(height - 1) * stride],
    rows[(height - 1) * stride + 1],
  ]).toEqual([0, 2047 % 256, 0, 0, 0, (511 + 5) % 256, 0, 0, 5]);
});

test("a stored scene bake reads back as both maps, row 0 at v = 0, with its fingerprint", async () => {
  const map = Uint8Array.from({ length: BAKE_SIDE * BAKE_SIDE }, (_, i) => (i * 7) % 251);
  const ground = Uint8Array.from({ length: GROUND_SIDE * GROUND_SIDE }, (_, i) => (i * 11) % 241);
  const stored = { map, ground, fingerprint: "cd".repeat(32) };
  const png = await encoded(stored);

  expect(await decoded(png.buffer)).toEqual(stored);
});

test("bytes that are no scene bake read as none: not a PNG, damaged, no fingerprint, or an old 1024² bake", async () => {
  const png = await encoded({
    map: new Uint8Array(BAKE_SIDE * BAKE_SIDE),
    ground: new Uint8Array(GROUND_SIDE * GROUND_SIDE),
    fingerprint: "cd".repeat(32),
  });

  const damaged = png.slice();
  // A byte of the width: the header's checksum no longer holds.
  damaged[18] = 0x04;

  const chunks = chunksOf(png);

  const plain = new Uint8Array([
    ...png.subarray(0, 33),
    ...png.subarray(33 + 12 + (chunks[1]?.data.length ?? 0)),
  ]);

  const old1024 = await encoded({ map: new Uint8Array(1024 * 1024), fingerprint: "cd".repeat(32) });

  expect(await decoded(new TextEncoder().encode("bake.none").buffer)).toBeUndefined();
  expect(await decoded(damaged.buffer)).toBeUndefined();
  expect(await decoded(plain.buffer)).toBeUndefined();
  expect(await decoded(old1024.buffer)).toBeUndefined();
});

test("a car body's 512² bake reads back at its own layout alone: a car's is no scene's", async () => {
  const side = 512;
  const map = Uint8Array.from({ length: side * side }, (_, i) => (i * 5) % 249);
  const png = await encoded({ map, fingerprint: "ef".repeat(32) });

  expect(await decoded(png.buffer, { side })).toEqual({ map, fingerprint: "ef".repeat(32) });
  expect(await decoded(png.buffer)).toBeUndefined();

  const scene = await encoded({
    map: new Uint8Array(BAKE_SIDE * BAKE_SIDE),
    ground: new Uint8Array(GROUND_SIDE * GROUND_SIDE),
    fingerprint: "ef".repeat(32),
  });

  expect(await decoded(scene.buffer, { side })).toBeUndefined();
});

test("an atlas of another side and margin lays its ground past the meshes by that margin", async () => {
  const laid = atlas({ receivers: [wall(0)], occluders: [] }, { side: 512, margin: 1 });

  laid.ground.computeBoundingBox();

  expect(laid.side).toBe(512);
  expect(laid.groundSide).toBeUndefined();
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
