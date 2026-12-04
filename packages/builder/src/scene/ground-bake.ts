// The occlusion bake on the ground (ADR 35 Occlusion bake, ADR 33): the bake's ground, laid twice
// and multiplying what is drawn under it by the bake. Once on the aerial image, drawn right after
// it and before anything else that is opaque; once on the studio floor, drawn right after it.
// What lies on the ground (a path, a terrace) and the model are drawn over both, so a surface
// that covers the ground shows its own bake, never the dark ground under it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js geometry and textures. */
import {
  AddEquation,
  type BufferGeometry,
  CustomBlending,
  LessEqualDepth,
  Mesh,
  MeshBasicMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type Texture,
} from "three";
import { LIFT, OFFSET } from "./aerial.ts";
import { FLOOR_Y } from "./backdrop.ts";

/** The order the aerial image draws in: its own is -2, its shadow's -1. */
const ON_IMAGE = -1;

/** After the floor, before the light a lit pane spills over it (1). */
const ON_FLOOR = 0.5;

/** Pulled nearer than the aerial image's own `OFFSET` (`-2, -2`), drawn before opaque meshes:
 * on the studio floor no negative offset is used (the floor itself sits pushed back in depth),
 * so the floor's bake never jumps ahead of flat surfaces like a car place at y = 0.02. */
const ON_AERIAL = {
  polygonOffset: true,
  polygonOffsetFactor: OFFSET.polygonOffsetFactor * 2,
  polygonOffsetUnits: OFFSET.polygonOffsetUnits * 2,
} as const;

const FOGGED_AO = `
  float dark = gl_FragColor.a * ( 1.0 - gl_FragColor.r );
  #ifdef USE_FOG
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    gl_FragColor = vec4( fogColor * fogFactor * dark, dark );
  #else
    gl_FragColor = vec4( vec3( 0.0 ), dark );
  #endif
`;

function laid(
  ground: BufferGeometry,
  map: Texture,
  height: number,
  {
    transparent,
    order,
    offset,
  }: { readonly transparent: boolean; readonly order: number; readonly offset: boolean },
): Mesh {
  const material = new MeshBasicMaterial({
    // As occlusion, which darkens every channel alike: a grey map's red alone would tint.
    aoMap: map,
    // Exact fog-aware premultiplied blend: out = fog * f * dark + dst * (1 - dark).
    // With dst = surface * (1 - f) + fog * f, out = surface * (1 - f) * (1 - dark) + fog * f,
    // darkening only the surface share and never the fog itself (ADR 23).
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    premultipliedAlpha: false,
    transparent,
    depthWrite: false,
    depthFunc: LessEqualDepth,
    fog: true,
    toneMapped: false,
  });

  if (offset) Object.assign(material, ON_AERIAL);

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js patches it in place.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>", FOGGED_AO);
  };

  material.customProgramCacheKey = () => "ground-bake-fog";

  const mesh = new Mesh(ground.clone().translate(0, height, 0), material);

  mesh.renderOrder = order;
  mesh.raycast = () => {
    // Nothing picks it.
  };

  return mesh;
}

/** The bake `map` (read through `uv1`) laid on the aerial image and on the floor by `ground`. */
export function groundBake(ground: BufferGeometry, map: Texture): readonly [Mesh, Mesh] {
  map.channel = 1;

  return [
    laid(ground, map, LIFT, { transparent: false, order: ON_IMAGE, offset: true }),
    laid(ground, map, FLOOR_Y, { transparent: true, order: ON_FLOOR, offset: false }),
  ];
}
