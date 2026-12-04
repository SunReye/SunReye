// The occlusion bake (ADR 35 Occlusion bake, #1051): the ambient occlusion of a scene's static
// meshes, ray-traced once in the browser into a 2048² map for buildings and a 512² map for the
// ground (or one 512² map for a car body), 128 stratified rays a texel blurred by one texel,
// whatever the 3D quality.
//
// Only the PNG is stored, so a view lays the same UVs again from the same meshes: `atlas` is the
// one place they are laid, and depends on nothing but the meshes, their order and their places.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes and renderer. */
import {
  Box3,
  BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Vector3,
  type WebGLRenderer,
} from "three";
import { unwrapUVs } from "three/addons/utils/unwrapUVs.js";
import { REACH } from "./occlusion-shaders.ts";
import { bvhOf, traceMap } from "./occlusion-trace.ts";

/** The buildings' map side in texels; one byte a texel. */
export const BAKE_SIDE = 2048;

/** The ground's own map side in texels; one byte a texel. */
export const GROUND_SIDE = 512;

/** Rays a texel, over all passes. */
const RAYS = 128;

/** Passes for a map up to 1024²: a pass's GPU work stays short of a watchdog, and between passes
 * the page draws its frames. A 2048² map has 4× the texels and splits into 4× as many passes. */
const PASSES = 16;

/** The chart gutter, in texels. */
const PADDING = 4;

/** What a bake covers. */
export interface Meshes {
  /** The surfaces that take the bake, each a plain mesh in its place in the world, in an order
   * that is the same wherever the same scene is drawn (the engine's element ids). */
  readonly receivers: readonly Mesh[];
  /** What darkens the receivers and takes no bake of its own: the modules, the trim. */
  readonly occluders: readonly Mesh[];
  /** Receivers that lie flat on the ground and never darken it (ground surfaces, car places). */
  readonly unoccluding?: ReadonlySet<Mesh>;
}

/** Where each surface lies in the map(s): what a view needs to apply a bake of these meshes. */
export interface Atlas {
  /** The receivers' map side in texels. */
  readonly side: number;
  /** The ground's own map side in texels when laid apart from the receivers; none when shared. */
  readonly groundSide?: number;
  /** Each receiver's geometry in its own space, with `uv1` into the map, in `receivers`' order:
   * it may hold more corners than the receiver's own, split along its charts. */
  readonly receivers: readonly BufferGeometry[];
  /** The ground the bake darkens, in the world at height 0, with `uv1`: the meshes' footprint
   * widened by the bake's reach, under which a view lays it on the floor or the aerial image. */
  readonly ground: BufferGeometry;
  /** Every triangle that darkens, in the world. */
  readonly triangles: Float32Array;
  /** Each receiver's place in the world, then the ground's (none), as the atlas was laid. */
  readonly places: readonly Matrix4[];
}

/** The sky each texel sees, 0 (none) to 255 (all), row 0 at v = 0. */
export interface Baked {
  readonly map: Uint8Array;
  /** The ground's own map, when laid apart from the receivers. */
  readonly ground?: Uint8Array;
}

/** Progress across a bake's GPU passes, buildings then ground. */
export interface BakeProgress {
  readonly done: number;
  readonly total: number;
}

/** Cancellation and pass progress for a bake (ADR 35 *Who bakes*, #1052). */
export interface BakeOptions {
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((progress: BakeProgress) => void) | undefined;
}

/** Frees the geometries `laid` holds: the caller owns them once an atlas is laid. */
export function freed({ receivers, ground }: Pick<Atlas, "receivers" | "ground">): void {
  for (const geometry of [...receivers, ground]) geometry.dispose();
}

/** How a bake is laid: the receivers' side, the ground's own side (if split), and how far the
 * ground reaches past the meshes, in metres. */
export interface Laying {
  readonly side: number;
  readonly ground?: number;
  readonly margin: number;
}

/** A scene's: 2048² buildings and 512² ground, the ground past the meshes by the bake's reach. */
export const SCENE: Laying = { side: BAKE_SIDE, ground: GROUND_SIDE, margin: REACH };

/** Lays the map(s) out over `meshes` and the ground under them, three's own unwrap at its lightmap
 * setting. Throws where the charts do not fit. Reads the meshes, changes none. */
function occluding({ receivers, occluders, unoccluding }: Meshes, footprint: Float32Array) {
  if (unoccluding === undefined || unoccluding.size === 0) return footprint;

  return trianglesOf([...receivers.filter((mesh) => !unoccluding.has(mesh)), ...occluders]);
}

export function atlas(meshes: Meshes, { side, ground: groundSide, margin }: Laying = SCENE): Atlas {
  const { receivers, occluders } = meshes;
  const footprint = trianglesOf([...receivers, ...occluders]);
  const ground = groundOf(footprint, margin);
  const triangles = new Float32Array([...occluding(meshes, footprint), ...trianglesOf([ground])]);

  try {
    if (groundSide !== undefined) {
      const buildings = unwrap(receivers, side);
      const flat = unwrap([ground], groundSide);

      return {
        side,
        groundSide,
        receivers: buildings.geometries,
        ground: flat.geometries[0] ?? new BufferGeometry(),
        triangles,
        places: [...buildings.places, ...flat.places],
      };
    }

    const all = unwrap([...receivers, ground], side);
    const flat = all.geometries.pop() ?? new BufferGeometry();

    return { side, receivers: all.geometries, ground: flat, triangles, places: all.places };
  } finally {
    ground.geometry.dispose();
  }
}

interface Unwrapped {
  readonly geometries: BufferGeometry[];
  readonly places: Matrix4[];
}

function unwrap(meshes: readonly Mesh[], resolution: number): Unwrapped {
  if (meshes.length === 0) return { geometries: [], places: [] };

  const laid = new Group();

  const copies = meshes.map((mesh) => {
    const copy = new Mesh(mesh.geometry);

    copy.matrixAutoUpdate = false;
    copy.matrix.copy(mesh.matrixWorld);
    laid.add(copy);

    return copy;
  });

  if (unwrapUVs(laid, { attribute: "uv1", resolution, padding: PADDING }) === null)
    throw new Error("The occlusion bake's charts do not fit its map.");

  return {
    geometries: copies.map(({ geometry }) => geometry),
    places: copies.map(({ matrix }) => matrix.clone()),
  };
}

/** A plane at height 0 under `triangles`, past their footprint by `margin` on each side. */
function groundOf(triangles: Float32Array, margin: number): Mesh {
  const box = new Box3().setFromArray(triangles);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());

  return new Mesh(
    new PlaneGeometry(size.x + 2 * margin, size.z + 2 * margin)
      .rotateX(-Math.PI / 2)
      .translate(centre.x, 0, centre.z),
  );
}

/** Each triangle of `meshes` in the world, an instanced mesh's once per instance. */
function trianglesOf(meshes: readonly Mesh[]): Float32Array {
  const corners: number[] = [];
  const corner = new Vector3();

  for (const mesh of meshes)
    for (const place of placesOf(mesh)) {
      const { index } = mesh.geometry;
      const position = mesh.geometry.getAttribute("position");
      const count = index?.count ?? position.count;

      for (let i = 0; i < count; i++) {
        corner.fromBufferAttribute(position, index?.getX(i) ?? i).applyMatrix4(place);
        corners.push(corner.x, corner.y, corner.z);
      }
    }

  return new Float32Array(corners);
}

function placesOf(mesh: Mesh): Matrix4[] {
  const world = mesh.matrixWorld;

  if (!(mesh instanceof InstancedMesh)) return [world];

  return Array.from({ length: mesh.count }, (_, i) => {
    const place = new Matrix4();

    mesh.getMatrixAt(i, place);

    return place.premultiply(world);
  });
}

const passesOf = (side: number): number => (side > 1024 ? PASSES * 4 : PASSES);

function tracker(total: number, onProgress?: (progress: BakeProgress) => void): () => void {
  let done = 0;

  onProgress?.({ done: 0, total });

  return () => {
    done += 1;
    onProgress?.({ done, total });
  };
}

function surfacesOf(geometries: readonly BufferGeometry[], places: readonly Matrix4[]) {
  return geometries.map((geometry, i) => ({ geometry, place: places[i] ?? new Matrix4() }));
}

async function bakeSplit(
  renderer: WebGLRenderer,
  laid: Atlas,
  bvh: ReturnType<typeof bvhOf>,
  groundSide: number,
  options?: BakeOptions,
): Promise<Baked> {
  const buildingPasses = laid.receivers.length > 0 ? passesOf(laid.side) : 0;
  const groundPasses = passesOf(groundSide);
  const onPass = tracker(buildingPasses + groundPasses, options?.onProgress);
  const signal = options?.signal;
  const groundPlace = laid.places[laid.receivers.length] ?? new Matrix4();
  const base = { rays: RAYS, signal, onPass };
  const buildingOpts = { ...base, passes: passesOf(laid.side), side: laid.side };
  const groundOpts = { ...base, passes: groundPasses, side: groundSide };
  const map = await traceMap(renderer, surfacesOf(laid.receivers, laid.places), bvh, buildingOpts);

  const ground = await traceMap(
    renderer,
    [{ geometry: laid.ground, place: groundPlace }],
    bvh,
    groundOpts,
  );

  return { map, ground };
}

/**
 * The sky each texel of `laid` sees, 0 (none) to 255 (all), row by row from each map's `v` = 0;
 * traced on `renderer`'s GPU a pass at a time, the page's frames between. The renderer is left as
 * it was found. Rejects where the GPU is lost or `options.signal` aborts on the way.
 */
export async function bake(
  renderer: WebGLRenderer,
  laid: Atlas,
  options?: BakeOptions,
): Promise<Baked> {
  options?.signal?.throwIfAborted();

  const bvh = bvhOf(laid.triangles);

  try {
    if (laid.groundSide !== undefined)
      return await bakeSplit(renderer, laid, bvh, laid.groundSide, options);

    const total = passesOf(laid.side);
    const surfaces = surfacesOf([...laid.receivers, laid.ground], laid.places);
    const onPass = tracker(total, options?.onProgress);

    return {
      map: await traceMap(renderer, surfaces, bvh, {
        rays: RAYS,
        passes: total,
        side: laid.side,
        signal: options?.signal,
        onPass,
      }),
    };
  } finally {
    bvh.dispose();
  }
}
