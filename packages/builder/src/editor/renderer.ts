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
  EdgesGeometry,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { BACK, FOV, frameOf, type Camera, type Canvas } from "./camera.ts";
import type { Outline } from "./picks.ts";
import type { Shown } from "./tool.ts";

/** What the renderer draws from: the camera, what the mode shows, what picking outlines, and the
 * roof view's face, the others drawn at half opacity. */
export type Look = {
  readonly camera: Camera;
  readonly outline?: Outline;
  readonly face?: Id;
} & Shown;

const NO_OUTLINE: Outline = { selected: [], hovered: [] };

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
  readonly #perspective = new PerspectiveCamera(FOV, 1, 0.1, 2000);
  /** The Plan camera's and the roof view's: its eye stands `BACK` from what it looks at. */
  readonly #orthographic = new OrthographicCamera(-1, 1, 1, -1, 1, BACK + 2000);
  #camera: PerspectiveCamera | OrthographicCamera = this.#perspective;
  #aspect = 1;
  /** The roof view's face; none outside it. */
  #face: Id | undefined;
  /** The camera last looked through, for a resize to fit again. */
  #seen: Camera | undefined;
  /** The engine's meshes by element id. */
  readonly #solids = new Map<Id, Mesh>();

  readonly #clay = new MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
    // A wall is seen from inside too, through a roof not yet drawn.
    side: DoubleSide,
  });

  /** The roof view's other faces and walls: at half opacity. */
  readonly #faded = new MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
    side: DoubleSide,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });

  /** Rectangle's outline on the ground, drawn after the model and through it. */
  readonly #outline = new LineLoop(
    new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(12), 3)),
    new LineBasicMaterial({ color: 0x2563eb, depthTest: false }),
  );

  /** The outlines over the model, drawn through it: the selection's, and the hovered faintly. */
  readonly #outlines = new Group();
  readonly #lines: LineSegments<EdgesGeometry, LineBasicMaterial>[] = [];
  #outlined = NO_OUTLINE;
  readonly #selected = new LineBasicMaterial({ color: 0x2563eb, depthTest: false });
  readonly #hovered = new LineBasicMaterial({
    color: 0x2563eb,
    depthTest: false,
    transparent: true,
    opacity: 0.35,
  });

  /** The frame asked for, until it is drawn. */
  #asked: number | undefined;

  constructor(canvas: HTMLCanvasElement) {
    this.#renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });

    const sun = new DirectionalLight(0xffffff, 2.2);

    sun.position.set(30, 50, 20);
    this.#outline.visible = false;
    this.#outline.renderOrder = 1;
    this.#outlines.renderOrder = 2;
    this.#scene.add(
      new HemisphereLight(0xffffff, 0xb8b8b0, 1.6),
      sun,
      floor(),
      this.#outline,
      this.#outlines,
    );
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

        const solid = new Mesh(geometry, this.#materialOf(id));

        this.#solids.set(id, solid);
        this.#scene.add(solid);
      }
    }

    this.#traceOutlines();
    this.#ask();
  }

  /** Draws from where the controller's camera stands, with what its mode shows. */
  look({ camera, rectangle, outline = NO_OUTLINE, face }: Look): void {
    const { eye, up, ahead } = frameOf(camera);

    this.#project(camera);
    this.#fade(face);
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

    if (outline !== this.#outlined) {
      this.#outlined = outline;
      this.#traceOutlines();
    }

    this.#ask();
  }

  /** Fits the picture to its canvas, `ratio` device pixels to a CSS pixel. */
  resize({ width, height }: Canvas, ratio: number): void {
    this.#renderer.setPixelRatio(ratio);
    this.#renderer.setSize(width, height, false);
    this.#aspect = width / height;
    this.#perspective.aspect = this.#aspect;
    this.#perspective.updateProjectionMatrix();

    if (this.#seen !== undefined) this.#project(this.#seen);

    this.#ask();
  }

  /** Draws through the camera `camera` is seen with: orthographic as high as a perspective
   * view is at its target. */
  #project(camera: Camera): void {
    const { orthographic, distance } = camera;

    this.#seen = camera;

    if (orthographic !== true) {
      this.#camera = this.#perspective;

      return;
    }

    const half = distance * Math.tan((FOV / 2) * (Math.PI / 180));

    this.#orthographic.top = half;
    this.#orthographic.bottom = -half;
    this.#orthographic.left = -half * this.#aspect;
    this.#orthographic.right = half * this.#aspect;
    this.#orthographic.updateProjectionMatrix();
    this.#camera = this.#orthographic;
  }

  /** In the roof view every mesh but its face's at half opacity. */
  #fade(face: Id | undefined): void {
    if (face === this.#face) return;

    this.#face = face;

    for (const [id, solid] of this.#solids) solid.material = this.#materialOf(id);
  }

  #materialOf(id: Id): MeshLambertMaterial {
    return this.#face === undefined || id === this.#face ? this.#clay : this.#faded;
  }

  dispose(): void {
    if (this.#asked !== undefined) cancelAnimationFrame(this.#asked);

    for (const id of this.#solids.keys()) this.#drop(id);

    this.#outlined = NO_OUTLINE;
    this.#traceOutlines();
    this.#clay.dispose();
    this.#faded.dispose();
    this.#selected.dispose();
    this.#hovered.dispose();
    this.#renderer.dispose();
  }

  /** Outlines the meshes picking names, each drawn without an index so no mesh count grows. */
  #traceOutlines(): void {
    for (const line of this.#lines) line.geometry.dispose();

    this.#lines.length = 0;
    this.#outlines.clear();

    const { selected, hovered } = this.#outlined;

    for (const [ids, material] of [
      [hovered, this.#hovered],
      [selected, this.#selected],
    ] as const)
      for (const id of ids) {
        const solid = this.#solids.get(id);

        if (solid === undefined) continue;

        const line = new LineSegments(new EdgesGeometry(solid.geometry), material);

        line.renderOrder = 2;
        this.#lines.push(line);
        this.#outlines.add(line);
      }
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
