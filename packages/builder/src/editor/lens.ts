// The renderer's lens (ADR 32): three.js's perspective camera for the 3D camera and its
// orthographic one for the Plan camera and the roof view, as high as a perspective view is at its
// target, fitted to the canvas.
import { OrthographicCamera, PerspectiveCamera } from "three";
import { BACK, FOV, type Camera } from "./camera.ts";

export class Lens {
  readonly #perspective = new PerspectiveCamera(FOV, 1, 0.1, 2000);
  /** Its eye stands `BACK` from what it looks at. */
  readonly #orthographic = new OrthographicCamera(-1, 1, 1, -1, 1, BACK + 2000);
  #aspect = 1;
  /** The camera last aimed with, for a resize to fit again. */
  #seen: Camera | undefined;

  /** Fits both to a canvas `aspect` times as wide as high. */
  resize(aspect: number): void {
    this.#aspect = aspect;
    this.#perspective.aspect = aspect;
    this.#perspective.updateProjectionMatrix();
    this.aim(this.#seen);
  }

  /** The three.js camera `camera` is seen through, its frustum fitted; perspective for none. */
  aim(camera?: Camera): PerspectiveCamera | OrthographicCamera {
    this.#seen = camera;

    if (camera?.orthographic !== true) return this.#perspective;

    const half = camera.distance * Math.tan((FOV / 2) * (Math.PI / 180));

    this.#orthographic.top = half;
    this.#orthographic.bottom = -half;
    this.#orthographic.left = -half * this.#aspect;
    this.#orthographic.right = half * this.#aspect;
    this.#orthographic.updateProjectionMatrix();

    return this.#orthographic;
  }
}
