// The occlusion bake (ADR 35 Occlusion bake): the ambient occlusion of a scene's static meshes,
// ray-traced once in the browser into one 1024² map, 128 stratified rays a texel blurred by one
// texel, whatever the 3D quality. Ported from the ray-traced spike (notes/webgpu-gi-spike/rt).
//
// Only the map is stored, so a view lays the same UVs again from the same meshes: `atlas` is the
// one place they are laid, and depends on nothing but the meshes, their order and their places.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes and renderer. */
import {
  Box3,
  BufferGeometry,
  Group,
  HalfFloatType,
  InstancedMesh,
  Matrix4,
  Mesh,
  NearestFilter,
  PlaneGeometry,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { unwrapUVs } from "three/addons/utils/unwrapUVs.js";
import { gpuIdle } from "./prepare.ts";
import { REACH } from "./occlusion-shaders.ts";
import { into, resolve, tracer } from "./occlusion-trace.ts";

/** The map's side in texels; one byte a texel. */
export const SIDE = 1024;

/** Rays a texel, over all passes. */
const RAYS = 128;

/** Passes the rays are traced in: a pass's GPU work stays short of a watchdog, and between passes
 * the page draws its frames. */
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
}

/** Where each surface lies in the map: what a view needs to apply a bake of these meshes. */
export interface Atlas {
  /** The map's side in texels. */
  readonly side: number;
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

/** Frees the geometries `laid` holds: the caller owns them once an atlas is laid. */
export function freed({ receivers, ground }: Pick<Atlas, "receivers" | "ground">): void {
  for (const geometry of [...receivers, ground]) geometry.dispose();
}

/** How a map is laid: its side, and how far its ground reaches past the meshes, in metres. */
export interface Laying {
  readonly side: number;
  readonly margin: number;
}

/** A scene's: 1024², its ground past the meshes by the bake's reach. */
const SCENE: Laying = { side: SIDE, margin: REACH };

/** Lays the map out over `meshes` and the ground under them, three's own unwrap at its lightmap
 * setting. Throws where the charts do not fit. Reads the meshes, changes none. */
export function atlas({ receivers, occluders }: Meshes, { side, margin }: Laying = SCENE): Atlas {
  const darkening = trianglesOf([...receivers, ...occluders]);
  const ground = groundOf(darkening, margin);
  const laid = new Group();

  const copies = [...receivers, ground].map((mesh) => {
    const copy = new Mesh(mesh.geometry);

    copy.matrixAutoUpdate = false;
    copy.matrix.copy(mesh.matrixWorld);
    laid.add(copy);

    return copy;
  });

  if (unwrapUVs(laid, { attribute: "uv1", resolution: side, padding: PADDING }) === null)
    throw new Error("The occlusion bake's charts do not fit its map.");

  const places = copies.map(({ matrix }) => matrix.clone());
  const geometries = copies.map(({ geometry }) => geometry);
  const flat = geometries.pop() ?? new BufferGeometry();
  const triangles = new Float32Array([...darkening, ...trianglesOf(copies.slice(-1))]);

  ground.geometry.dispose();

  return { side, receivers: geometries, ground: flat, triangles, places };
}

/** A plane at height 0 under `triangles`, past their footprint by `margin` on each side: from the
 * corners themselves, never a bounding box three.js may have kept from before. */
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

/**
 * The sky each texel of `laid` sees, 0 (none) to 255 (all), row by row from the map's `v` = 0;
 * traced on `renderer`'s GPU a pass at a time, the page's frames between. The renderer is left as
 * it was found. Rejects where the GPU is lost on the way.
 */
export async function bake(renderer: WebGLRenderer, laid: Atlas): Promise<Uint8Array> {
  const surfaces = [...laid.receivers, laid.ground].map((geometry, i) => ({
    geometry,
    place: laid.places[i] ?? new Matrix4(),
  }));

  const trace = tracer(surfaces, laid.triangles, { rays: RAYS, passes: PASSES, side: laid.side });

  const summed = new WebGLRenderTarget(laid.side, laid.side, {
    type: HalfFloatType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
  });

  const resolved = new WebGLRenderTarget(laid.side, laid.side, { depthBuffer: false });

  try {
    into(renderer, summed, () => {
      const gl = renderer.getContext();

      // A GPU that cannot draw into half floats would leave every texel open, a map that looks baked.
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error("This GPU cannot draw the occlusion bake's sums.");

      renderer.clear();
    });

    for (let pass = 0; pass < PASSES; pass++) {
      into(renderer, summed, () => {
        trace.pass(renderer, pass);
      });
      // oxlint-disable-next-line no-await-in-loop -- one pass at a time, the page's frames between.
      await gpuIdle(renderer);

      if (renderer.getContext().isContextLost())
        throw new Error("The GPU was lost during the occlusion bake.");
    }

    into(renderer, resolved, () => {
      resolve(renderer, summed);
    });

    return await read(renderer, resolved, laid.side);
  } finally {
    trace.dispose();
    summed.dispose();
    resolved.dispose();
  }
}

/** The resolved map's red channel, read back without blocking the page. */
async function read(
  renderer: WebGLRenderer,
  resolved: WebGLRenderTarget,
  side: number,
): Promise<Uint8Array> {
  const rgba = new Uint8Array(side * side * 4);

  await renderer.readRenderTargetPixelsAsync(resolved, 0, 0, side, side, rgba);

  return Uint8Array.from({ length: side * side }, (_, i) => rgba[i * 4] ?? 0);
}
