// The aerial image under the scene (ADR 33, ADR 35 *Look*): the state's photograph laid on the
// studio floor by the true places of its four corners, for tracing a roof. It is the floor's own
// and no part of what is built: out of the model's bounds, its shadows and its picks. It is
// unlit, so the model's shadows fall on a second mesh over the same geometry (depths identical,
// so the two never fight), and the studio floor draws no colour while the image shows.
import {
  BufferAttribute,
  BufferGeometry,
  LessEqualDepth,
  Mesh,
  MeshBasicMaterial,
  ShadowMaterial,
  SRGBColorSpace,
  Texture,
} from "three";

/** The image's corners as scene metres `[x, z]` (+x east, −z true north): top left, top right,
 * bottom right, bottom left. */
export type Corners = readonly [
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
];

/** How far over the floor the image lies, in metres: far under a roof's eave and over any
 * depth buffer's rounding at the distances the editor frames. */
export const LIFT = 0.02;

/** The image as two triangles: its corners where they lie, `uv` by the picture's own frame, so
 * it is never resampled. */
export function aerialGeometry(corners: Corners): BufferGeometry {
  const geometry = new BufferGeometry();
  const [top_left, top_right, bottom_right, bottom_left] = corners;

  geometry.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array(
        [top_left, top_right, bottom_right, bottom_left].flatMap(([x, z]) => [x, LIFT, z]),
      ),
      3,
    ),
  );
  // The occlusion pass reads normals, and an image with none is drawn black; the shadow bias does too.
  geometry.setAttribute(
    "normal",
    new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3),
  );
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
  // Counter-clockwise seen from above, +y.
  geometry.setIndex([0, 3, 2, 0, 2, 1]);
  geometry.computeBoundingSphere();

  return geometry;
}

/** How dark the model's shadow is on the image, where the sun's shadow is whole: close to what it
 * is on the studio floor in the same light. */
const SHADOW = 0.6;

/** The depth offset the image and its shadow share, drawing them before what lies on the floor. */
export const OFFSET = {
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
} as const;

/** A raycast that finds nothing. */
function nothing(): void {
  // Nothing picks the image.
}

/** The texture a picture is, in the colours it was taken in and kept sharp at a slant. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js uploads the image.
export function pictureOf(image: TexImageSource): Texture {
  const texture = new Texture(image);

  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  return texture;
}

export class Aerial {
  readonly mesh = new Mesh();
  /** The model's shadow on the image: the image's own geometry, drawn right after it. */
  readonly shadow = new Mesh(
    undefined,
    new ShadowMaterial({
      opacity: SHADOW,
      transparent: true,
      depthWrite: false,
      depthFunc: LessEqualDepth,
      ...OFFSET,
    }),
  );
  #texture: Texture | undefined;
  /** Whether it is to be drawn once there is an image: the host may say so before it arrives. */
  #shown = false;

  constructor() {
    this.mesh.name = "aerial";
    this.mesh.visible = false;
    this.mesh.renderOrder = -2;
    // Nothing picks it: the model's raycasts never reach it.
    this.mesh.raycast = nothing;
    this.shadow.name = "aerial-shadow";
    this.shadow.visible = false;
    // Before anything the model draws see-through, which it lies behind.
    this.shadow.renderOrder = this.mesh.renderOrder + 1;
    this.shadow.receiveShadow = true;
    this.shadow.raycast = nothing;
  }

  /** Lays `picture` on the floor by `corners`; the last one is let go. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js holds the texture.
  set(picture: Texture, corners: Corners): void {
    this.#release();
    this.#texture = picture;
    this.mesh.geometry = aerialGeometry(corners);
    this.mesh.material = new MeshBasicMaterial({ map: picture, ...OFFSET });
    this.shadow.geometry = this.mesh.geometry;
    this.#draw();
  }

  /** The image drawn, or not; none laid is never drawn. */
  show(shown: boolean): void {
    this.#shown = shown;
    this.#draw();
  }

  /** Whether the image is drawn, so the studio floor gives way to it. */
  get drawn(): boolean {
    return this.mesh.visible;
  }

  /** Lets the image go. */
  clear(): void {
    this.#release();
    this.#draw();
  }

  dispose(): void {
    this.clear();
    this.shadow.material.dispose();
  }

  #draw(): void {
    this.mesh.visible = this.shadow.visible = this.#shown && this.#texture !== undefined;
  }

  #release(): void {
    this.mesh.geometry.dispose();

    const { material } = this.mesh;

    if (material instanceof MeshBasicMaterial) material.dispose();

    this.#texture?.dispose();
    this.#texture = undefined;
  }
}
