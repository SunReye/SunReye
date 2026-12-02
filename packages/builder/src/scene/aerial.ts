// The aerial image under the scene (ADR 33, ADR 35 *Look*): the state's photograph laid on the
// studio floor by the true places of its four corners, for tracing a roof. It is the floor's own
// and no part of what is built: out of the model's bounds, its shadows and its picks.
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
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
const LIFT = 0.02;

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
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
  // Counter-clockwise seen from above, +y.
  geometry.setIndex([0, 3, 2, 0, 2, 1]);
  geometry.computeBoundingSphere();

  return geometry;
}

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
  #texture: Texture | undefined;
  /** Whether it is to be drawn once there is an image: the host may say so before it arrives. */
  #shown = false;

  constructor() {
    this.mesh.name = "aerial";
    this.mesh.visible = false;
    this.mesh.renderOrder = -1;
    // Nothing picks it: the model's raycasts never reach it.
    this.mesh.raycast = nothing;
  }

  /** Lays `picture` on the floor by `corners`; the last one is let go. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js holds the texture.
  set(picture: Texture, corners: Corners): void {
    this.#release();
    this.#texture = picture;
    this.mesh.geometry = aerialGeometry(corners);
    this.mesh.material = new MeshBasicMaterial({
      map: picture,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh.visible = this.#shown;
  }

  /** The image drawn, or not; none laid is never drawn. */
  show(shown: boolean): void {
    this.#shown = shown;
    this.mesh.visible = shown && this.#texture !== undefined;
  }

  /** Lets the image go. */
  clear(): void {
    this.#release();
    this.mesh.visible = false;
  }

  dispose(): void {
    this.clear();
  }

  #release(): void {
    this.mesh.geometry.dispose();

    const { material } = this.mesh;

    if (material instanceof MeshBasicMaterial) material.dispose();

    this.#texture?.dispose();
    this.#texture = undefined;
  }
}
