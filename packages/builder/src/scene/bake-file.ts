// The occlusion bake's file (ADR 35 Occlusion bake): the map as an 8-bit grey PNG of 1024², with
// the fingerprint of the atlas it was baked on in a `tEXt` chunk `sunreye-atlas`. A view lays its
// own atlas from the same meshes and takes the bake only where the fingerprints agree: another
// three.js or JS engine may pack the charts otherwise for the same key.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- typed arrays and three.js geometry. */
import type { BufferGeometry } from "three";
import { SIDE, type Atlas } from "./occlusion-bake.ts";

/** The `tEXt` keyword the fingerprint is stored under. */
const ATLAS_TEXT = "sunreye-atlas";

/** Steps a texel a uv is told in: a difference under an eighth of a texel is none. */
const STEPS = SIDE * 8;

/** The hex SHA-256 of the atlas's `uv1`, the receivers' in order and then the ground's, each
 * corner rounded to an eighth of a texel, each geometry led by its corner count. */
export async function fingerprint({
  receivers,
  ground,
}: Pick<Atlas, "receivers" | "ground">): Promise<string> {
  const told = [...receivers, ground].flatMap((geometry) => corners(geometry));
  const digest = await crypto.subtle.digest("SHA-256", new Int32Array(told));

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function corners(geometry: BufferGeometry): number[] {
  const uv = geometry.getAttribute("uv1");

  return [
    uv.count,
    ...Array.from({ length: uv.count * 2 }, (_, i) =>
      Math.round((i % 2 === 0 ? uv.getX(i / 2) : uv.getY((i - 1) / 2)) * STEPS),
    ),
  ];
}

/** `map` (row 0 at v = 0, `bake`'s order) as the PNG stored: rows top-down, so its top is v = 1. */
export async function encoded(map: Uint8Array, atlas: string): Promise<Uint8Array> {
  const rows = new Uint8Array(SIDE * (SIDE + 1));

  for (let row = 0; row < SIDE; row++)
    rows.set(map.subarray((SIDE - 1 - row) * SIDE, (SIDE - row) * SIDE), row * (SIDE + 1) + 1);

  const header = new Uint8Array(13);
  const sides = new DataView(header.buffer);

  sides.setUint32(0, SIDE);
  sides.setUint32(4, SIDE);
  // Bit depth 8, colour type 0 (grey); deflate, filtering 0 and no interlace stay 0.
  header[8] = 8;

  return joined([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("tEXt", new TextEncoder().encode(`${ATLAS_TEXT}\0${atlas}`)),
    chunk("IDAT", await deflated(rows)),
    chunk("IEND", new Uint8Array()),
  ]);
}

async function deflated(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));

  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const typed = joined([new TextEncoder().encode(type), data]);
  const framed = new Uint8Array(12 + data.length);
  const view = new DataView(framed.buffer);

  view.setUint32(0, data.length);
  framed.set(typed, 4);
  view.setUint32(8 + data.length, crc32(typed));

  return framed;
}

function joined(parts: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;

  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }

  return whole;
}

/** The CRC-32 table of PNG's polynomial. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;

  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;

  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;

  for (const byte of bytes) c = (TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);

  return (c ^ 0xffffffff) >>> 0;
}
