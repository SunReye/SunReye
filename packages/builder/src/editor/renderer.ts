// The editor's renderer (ADR 35 *Rendering*, #908): three.js draws the meshes the engine answers,
// each under its element's id, replacing only those an answer names; what the controller shows
// beside the model is drawn after it. It draws one frame after a change and none without one, and
// holds nothing the controller needs.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws on the canvas, and an answer's meshes are typed arrays. */
import type { Answer, Id } from "@sunreye/scene";
import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { FOV, frameOf, type Camera, type Canvas } from "./camera.ts";
import type { Shown } from "./tool.ts";

/** Metres of floor around the origin. */
const FLOOR = 60;

/** Metres a helper lies over the ground, so the floor does not cut it. */
const OVER = 0.02;

/** The floor under the model: no indexed mesh, so only the engine's meshes are. */
function floor(): Mesh {
  const disc = new Mesh(
    new CircleGeometry(FLOOR, 96).toNonIndexed(),
    new MeshBasicMaterial({ color: 0xe9e9e6 }),
  );

  disc.rotation.x = -Math.PI / 2;
  // Under the ground a hair, so a wall's foot does not fight it.
  disc.position.y = -OVER;

  return disc;
}

export class Renderer {
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(FOV, 1, 0.1, 2000);
  /** The engine's meshes by element id. */
  readonly #solids = new Map<Id, Mesh>();

  readonly #clay = new MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
    // A wall is seen from inside too, through a roof not yet drawn.
    side: DoubleSide,
  });

  /** Rectangle's outline on the ground, drawn after the model and through it. */
  readonly #outline = new LineLoop(
    new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(12), 3)),
    new LineBasicMaterial({ color: 0x2563eb, depthTest: false }),
  );

  /** The frame asked for, until it is drawn. */
  #asked: number | undefined;

  constructor(canvas: HTMLCanvasElement) {
    this.#renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });

    const sun = new DirectionalLight(0xffffff, 2.2);

    sun.position.set(30, 50, 20);
    this.#outline.visible = false;
    this.#outline.renderOrder = 1;
    this.#scene.add(new HemisphereLight(0xffffff, 0xb8b8b0, 1.6), sun, floor(), this.#outline);
  }

  /** Draws what an engine call changed: each changed mesh in place of the one of its id, and
   * none for an element that went or whose mesh is empty. */
  show({ changed, deleted }: Answer): void {
    for (const id of deleted) this.#drop(id);

    for (const [id, { positions, indices }] of changed.meshes) {
      this.#drop(id);

      if (indices.length > 0) {
        const geometry = new BufferGeometry()
          .setAttribute("position", new BufferAttribute(positions, 3))
          .setIndex(new BufferAttribute(indices, 1));

        const solid = new Mesh(geometry, this.#clay);

        this.#solids.set(id, solid);
        this.#scene.add(solid);
      }
    }

    this.#ask();
  }

  /** Draws from where the controller's camera stands, with what its mode shows. */
  look({ camera, rectangle }: { readonly camera: Camera } & Shown): void {
    const { eye, up, ahead } = frameOf(camera);

    this.#camera.position.set(...eye);
    this.#camera.up.set(...up);
    this.#camera.lookAt(eye[0] + ahead[0], eye[1] + ahead[1], eye[2] + ahead[2]);
    this.#outline.visible = rectangle !== undefined;

    if (rectangle !== undefined) {
      const { from, to } = rectangle;
      const corners = this.#outline.geometry.getAttribute("position");

      corners.setXYZ(0, from[0], OVER, from[1]);
      corners.setXYZ(1, to[0], OVER, from[1]);
      corners.setXYZ(2, to[0], OVER, to[1]);
      corners.setXYZ(3, from[0], OVER, to[1]);
      corners.needsUpdate = true;
    }

    this.#ask();
  }

  /** Fits the picture to its canvas, `ratio` device pixels to a CSS pixel. */
  resize({ width, height }: Canvas, ratio: number): void {
    this.#renderer.setPixelRatio(ratio);
    this.#renderer.setSize(width, height, false);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#ask();
  }

  dispose(): void {
    if (this.#asked !== undefined) cancelAnimationFrame(this.#asked);

    for (const id of this.#solids.keys()) this.#drop(id);

    this.#clay.dispose();
    this.#renderer.dispose();
  }

  #drop(id: Id): void {
    const solid = this.#solids.get(id);

    if (solid === undefined) return;

    this.#scene.remove(solid);
    solid.geometry.dispose();
    this.#solids.delete(id);
  }

  /** Asks for one frame, however many changes it draws. */
  #ask(): void {
    this.#asked ??= requestAnimationFrame(() => {
      this.#asked = undefined;
      this.#renderer.render(this.#scene, this.#camera);
    });
  }
}
