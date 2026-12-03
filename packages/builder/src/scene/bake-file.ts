// The occlusion bake's file (ADR 35 Occlusion bake, #1051): the map(s) as an 8-bit grey PNG, a
// scene's 2048×2560 (2048² buildings above a 2048×512 band holding the 512² ground) and a car
// body's 512², with the fingerprint of the atlas(es) it was baked on in a `tEXt` chunk
// `sunreye-atlas`. A view lays its own atlas from the same meshes and takes the bake only where
// the fingerprints agree: another three.js or JS engine may pack the charts otherwise for the same
// key.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- typed arrays and three.js geometry. */
import type { BufferGeometry, WebGLRenderer } from "three";
import {
  bake,
  freed,
  SCENE,
  type Atlas,
  type Baked,
  type BakeOptions,
  type Laying,
} from "./occlusion-bake.ts";
import { sha256 } from "./sha256.ts";

/** The `tEXt` keyword the fingerprint is stored under. */
const ATLAS_TEXT = "sunreye-atlas";

/** The bytes every PNG starts with. */
const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Steps a texel a uv is told in: a difference under an eighth of a texel is none. */
const STEPS = 8;

/** The hex SHA-256 of the atlas's `uv1`, the receivers' in order (at `side`) and then the ground's
 * (at `groundSide`, or `side` when shared), each corner rounded to an eighth of a texel, each
 * geometry led by its corner count. */
export function fingerprint({
  side,
  groundSide,
  receivers,
  ground,
}: Pick<Atlas, "side" | "groundSide" | "receivers" | "ground">): Promise<string> {
  const told = [
    ...receivers.flatMap((geometry) => corners(geometry, side * STEPS)),
    ...corners(ground, (groundSide ?? side) * STEPS),
  ];

  const ints = new Int32Array(told);

  return Promise.resolve(sha256(new Uint8Array(ints.buffer)));
}

function corners(geometry: BufferGeometry, steps: number): number[] {
  const uv = geometry.getAttribute("uv1");

  return [
    uv.count,
    ...Array.from({ length: uv.count * 2 }, (_, i) =>
      Math.round((i % 2 === 0 ? uv.getX(i / 2) : uv.getY((i - 1) / 2)) * steps),
    ),
  ];
}

/** A bake as stored: its map (and the ground's own, where split) in `bake`'s order and the
 * fingerprint of its atlas(es). */
export interface Stored extends Baked {
  readonly fingerprint: string;
}

/** `stored` (each map a square with row 0 at v = 0, `bake`'s order) as the PNG stored: rows
 * top-down so each section's top is v = 1; where split, the ground sits in the first columns of
 * the band below the buildings. */
export async function encoded({
  map,
  ground,
  fingerprint: atlas,
}: Stored): Promise<Uint8Array<ArrayBuffer>> {
  const side = Math.round(Math.sqrt(map.length));
  const groundSide = ground === undefined ? 0 : Math.round(Math.sqrt(ground.length));
  const height = side + groundSide;
  const stride = side + 1;
  const rows = new Uint8Array(height * stride);

  for (let row = 0; row < side; row++)
    rows.set(map.subarray((side - 1 - row) * side, (side - row) * side), row * stride + 1);

  if (ground !== undefined)
    for (let row = 0; row < groundSide; row++)
      rows.set(
        ground.subarray((groundSide - 1 - row) * groundSide, (groundSide - row) * groundSide),
        (side + row) * stride + 1,
      );

  return joined([
    SIGNATURE,
    chunk("IHDR", header(side, height)),
    chunk("tEXt", new TextEncoder().encode(`${ATLAS_TEXT}\0${atlas}`)),
    chunk("IDAT", await deflated(rows)),
    chunk("IEND", new Uint8Array()),
  ]);
}

/** The bake of `laid` on `renderer`'s GPU as it is stored, `laid` freed after. */
export async function storedBake(
  renderer: WebGLRenderer,
  laid: Atlas,
  options?: BakeOptions,
): Promise<Stored> {
  try {
    return { ...(await bake(renderer, laid, options)), fingerprint: await fingerprint(laid) };
  } finally {
    freed(laid);
  }
}

/** The bake of `layout` `png` holds, as `encoded` wrote it; none for bytes that are not one. */
export async function decoded(
  png: ArrayBuffer,
  layout: Pick<Laying, "side" | "ground"> = SCENE,
): Promise<Stored | undefined> {
  const width = layout.side;
  const groundSide = layout.ground ?? 0;
  const height = width + groundSide;
  const chunks = chunksOf(new Uint8Array(png));
  const told = chunks && toldOf(chunks, width, height);

  if (chunks === undefined || told === undefined) return undefined;

  const rows = await inflated(
    joined(chunks.filter(({ type }) => type === "IDAT").map(({ data }) => data)),
  );

  const maps = rows && unfiltered(rows, width, groundSide);

  return maps && { ...maps, fingerprint: told };
}

/** The fingerprint `chunks` tell under a bake's header; none where they are no bake of ours. */
function toldOf(chunks: readonly Chunk[], width: number, height: number): string | undefined {
  const text = chunks.find(({ type }) => type === "tEXt")?.data;
  const [keyword, told] = text === undefined ? [] : new TextDecoder().decode(text).split("\0");

  return chunks[0]?.type === "IHDR" &&
    same(chunks[0].data, header(width, height)) &&
    keyword === ATLAS_TEXT
    ? (told ?? "")
    : undefined;
}

/** The map(s) of a bake's inflated `rows`, row 0 at v 0; none where they are no bake of ours. */
function unfiltered(rows: Uint8Array, side: number, groundSide: number): Baked | undefined {
  const height = side + groundSide;
  const stride = side + 1;

  if (rows.length !== height * stride) return undefined;

  // Each row unfiltered, as `encoded` writes it: another filter is no bake of ours.
  for (let row = 0; row < height; row++) if (rows[row * stride] !== 0) return undefined;

  const map = new Uint8Array(side * side);

  for (let row = 0; row < side; row++)
    map.set(rows.subarray(row * stride + 1, (row + 1) * stride), (side - 1 - row) * side);

  if (groundSide === 0) return { map };

  const ground = new Uint8Array(groundSide * groundSide);

  for (let row = 0; row < groundSide; row++) {
    const start = (side + row) * stride + 1;

    ground.set(rows.subarray(start, start + groundSide), (groundSide - 1 - row) * groundSide);
  }

  return { map, ground };
}

interface Chunk {
  readonly type: string;
  readonly data: Uint8Array;
}

/** `png`'s chunks, each whose checksum holds; none where it is no PNG or one does not. */
function chunksOf(png: Uint8Array): Chunk[] | undefined {
  if (!same(png.subarray(0, 8), SIGNATURE)) return undefined;

  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const chunks: Chunk[] = [];

  for (let at = 8; at + 12 <= png.length;) {
    const length = view.getUint32(at);
    const typed = png.subarray(at + 4, at + 8 + length);

    if (at + 12 + length > png.length || view.getUint32(at + 8 + length) !== crc32(typed))
      return undefined;

    chunks.push({ type: new TextDecoder().decode(typed.subarray(0, 4)), data: typed.subarray(4) });
    at += 12 + length;
  }

  return chunks;
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** `bytes` inflated; none where they are no deflate stream. */
async function inflated(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array | undefined> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));

  try {
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return undefined;
  }
}

async function deflated(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));

  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The header of a bake of `width` by `height`: 8-bit grey, deflated, no interlace. */
function header(width: number, height: number): Uint8Array {
  const made = new Uint8Array(13);
  const sides = new DataView(made.buffer);

  sides.setUint32(0, width);
  sides.setUint32(4, height);
  // Bit depth 8, colour type 0 (grey); deflate, filtering 0 and no interlace stay 0.
  made[8] = 8;

  return made;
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

function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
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
