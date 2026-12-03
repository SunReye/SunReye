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
  DstColorFactor,
  LessEqualDepth,
  Mesh,
  MeshBasicMaterial,
  OneMinusSrcAlphaFactor,
  type Texture,
} from "three";
import { LIFT, OFFSET } from "./aerial.ts";
import { FLOOR_Y } from "./backdrop.ts";

/** The order the aerial image draws in: its own is -2, its shadow's -1. */
const ON_IMAGE = -1;

/** After the floor, before the light a lit pane spills over it (1). */
const ON_FLOOR = 0.5;

/** Pulled nearer than the floor and than the aerial image's own `OFFSET`: a layer lying on the
 * ground must win the depth test, or at a grazing angle it flickers in stripes as the camera
 * moves. */
const ONTOP = {
  polygonOffset: true,
  polygonOffsetFactor: OFFSET.polygonOffsetFactor * 2,
  polygonOffsetUnits: OFFSET.polygonOffsetUnits * 2,
} as const;

function laid(
  ground: BufferGeometry,
  map: Texture,
  height: number,
  { transparent, order }: { readonly transparent: boolean; readonly order: number },
): Mesh {
  const mesh = new Mesh(
    ground.clone().translate(0, height, 0),
    new MeshBasicMaterial({
      // As occlusion, which darkens every channel alike: a grey map's red alone would tint.
      aoMap: map,
      // What is under it, times the bake weighed by the opacity, so it fades as a car does:
      // under × bake × opacity + under × (1 − opacity). No colour of its own, no fog, no tone.
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: DstColorFactor,
      blendDst: OneMinusSrcAlphaFactor,
      premultipliedAlpha: true,
      transparent,
      depthWrite: false,
      depthFunc: LessEqualDepth,
      fog: false,
      toneMapped: false,
      ...ONTOP,
    }),
  );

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
    laid(ground, map, LIFT, { transparent: false, order: ON_IMAGE }),
    laid(ground, map, FLOOR_Y, { transparent: true, order: ON_FLOOR }),
  ];
}
