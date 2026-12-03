// The occlusion bake's GPU passes (ADR 35 Occlusion bake): the receivers drawn flat into their
// charts with a fan of rays a texel against every triangle, summed over passes, then resolved.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's geometry and renderer. */
import {
  AddEquation,
  BufferGeometry,
  Camera,
  Color,
  CustomBlending,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  type Matrix4,
  Mesh,
  OneFactor,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { MeshBVH, MeshBVHUniformStruct, SAH } from "three-mesh-bvh";
import {
  RESOLVE_FRAGMENT,
  RESOLVE_VERTEX,
  TRACE_FRAGMENT,
  TRACE_VERTEX,
} from "./occlusion-shaders.ts";

/** What a pass draws: each surface in its place in the world, with `uv1` into the map. */
export interface Surface {
  readonly geometry: BufferGeometry;
  readonly place: Matrix4;
}

export interface Tracer {
  /** Draws pass `at` of `passes` into the bound target, adding to what is there. */
  pass(renderer: WebGLRenderer, at: number): void;
  dispose(): void;
}

const camera = new Camera();

/** Traces `rays` a texel over `passes` passes against `triangles` (corners in the world). */
export function tracer(
  surfaces: readonly Surface[],
  triangles: Float32Array,
  { rays, passes, side }: { rays: number; passes: number; side: number },
): Tracer {
  const bvh = bvhOf(triangles);
  const pass = { value: 0 };
  const jitter = { value: new Vector2() };

  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendEquation: AddEquation,
    defines: { RAYS: rays / passes },
    uniforms: { bvh: { value: bvh }, pass, total: { value: rays }, jitter },
    vertexShader: TRACE_VERTEX,
    fragmentShader: TRACE_FRAGMENT,
  });

  const drawn = surfaces.map((surface) => drawnAt(surface, material));
  const scene = new Scene().add(...drawn);

  return {
    pass(renderer, at) {
      pass.value = at;
      jitter.value.set(halton(at + 1, 2) - 0.5, halton(at + 1, 3) - 0.5).multiplyScalar(2 / side);
      renderer.render(scene, camera);
    },
    dispose() {
      material.dispose();
      bvh.dispose();

      for (const mesh of drawn) mesh.geometry.dispose();
    },
  };
}

function bvhOf(triangles: Float32Array): MeshBVHUniformStruct {
  const soup = new BufferGeometry().setAttribute(
    "position",
    new Float32BufferAttribute(triangles, 3),
  );

  soup.setIndex(Array.from({ length: triangles.length / 3 }, (_, i) => i));

  const bvh = new MeshBVHUniformStruct();

  bvh.updateFrom(new MeshBVH(soup, { strategy: SAH }));
  soup.dispose();

  return bvh;
}

/** `surface` drawn with `material`, its geometry a copy with normals, which the trace turns its
 * face's own to. */
function drawnAt({ geometry, place }: Surface, material: ShaderMaterial): Mesh {
  const copy = geometry.clone();

  if (!copy.hasAttribute("normal")) copy.computeVertexNormals();

  const mesh = new Mesh(copy, material);

  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(place);
  mesh.matrixWorld.copy(place);
  mesh.frustumCulled = false;

  return mesh;
}

/** Resolves the passes' sum in `summed` into the bound target. */
export function resolve(renderer: WebGLRenderer, summed: WebGLRenderTarget): void {
  const geometry = new PlaneGeometry(2, 2);

  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms: { summed: { value: summed.texture } },
    vertexShader: RESOLVE_VERTEX,
    fragmentShader: RESOLVE_FRAGMENT,
  });

  const quad = new Mesh(geometry, material);

  quad.frustumCulled = false;
  renderer.render(quad, camera);
  geometry.dispose();
  material.dispose();
}

/** Runs `draw` into `target` with the bake's state, and puts the renderer's own back after. */
export function into(renderer: WebGLRenderer, target: WebGLRenderTarget, draw: () => void): void {
  const before = {
    target: renderer.getRenderTarget(),
    autoClear: renderer.autoClear,
    colour: renderer.getClearColor(new Color()),
    alpha: renderer.getClearAlpha(),
  };

  renderer.setRenderTarget(target);
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);

  try {
    draw();
  } finally {
    renderer.setRenderTarget(before.target);
    renderer.autoClear = before.autoClear;
    renderer.setClearColor(before.colour, before.alpha);
  }
}

/** Point `index` of the Halton sequence in `base`: the passes' sub-texel offsets. */
function halton(index: number, base: number): number {
  let point = 0;
  let fraction = 1;

  for (let rest = index; rest > 0; rest = Math.floor(rest / base)) {
    fraction /= base;
    point += fraction * (rest % base);
  }

  return point;
}
