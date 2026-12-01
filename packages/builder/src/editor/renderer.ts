// The editor's renderer (ADR 35 *Rendering* and *Look*, #908, #930, #939): the engine's meshes
// drawn in the studio's light, each under its element's id and replaced only when an answer names
// it; what the controller shows beside the model (handles, rings, outlines, drawings) is drawn
// after it, in no shade of it. It draws one frame after a change, never more than the frame limit
// allows, and none without one, then Ultra's refining burst on the picture it settled on, but not
// while a drag runs; it holds nothing the controller needs. A scene shown parks the connected
// cars on their places (#951).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws on the canvas, and an answer's meshes are typed arrays. */
import type { Answer } from "@sunreye/scene";
import { frameOf, type Canvas } from "./camera.ts";
import { Drawings } from "./drawings.ts";
import { Handles } from "./handles.ts";
import { Lens } from "./lens.ts";
import { FlowDraw } from "./flow-draw.ts";
import { Marks, type Look } from "./marks.ts";
import { Model } from "./model.ts";
import { Parking, type Garaged } from "./parking.ts";
import { Stage } from "./stage.svelte.ts";

export type { Look };

const NONE: readonly never[] = [];

export class Renderer {
  readonly #stage: Stage;
  readonly #lens = new Lens();
  readonly #model = new Model();
  readonly #handles = new Handles();
  readonly #drawings = new Drawings();
  /** The flow lines, drawn in the editor only: the dashboard moves its own (#985). */
  readonly #flows = new FlowDraw();
  readonly #edited: boolean;
  readonly #marks = new Marks(this.#model.solids, this.#model.modules, [
    this.#drawings.group,
    this.#handles.group,
  ]);
  /** What the mode showed last: drawings are drawn again with it after an answer. */
  #traced: Look["traced"];
  #line: Look["line"];
  readonly #parking: Parking;

  /** The frame asked for, until it is drawn. */
  #asked: number | undefined;
  /** While a drag runs: its next preview is due, and the picture it stands on is not refined. */
  #dragging = false;

  /** A renderer on `canvas`: of a scene `edited`, or of one only `shown`, which is drawn under
   * the camera effects the editor leaves off (ADR 32 *Editor look*). */
  constructor(canvas: HTMLCanvasElement, use: "edited" | "shown" = "edited") {
    this.#edited = use === "edited";
    this.#stage = new Stage(
      canvas,
      this.#lens.aim(),
      use === "edited",
      () => {
        this.#ask();
      },
      () => this.#dragging,
    );
    // Over the model rather than in it: out of its shadows and its occlusion (ADR 35 Look).
    this.#stage.studio.scene.add(
      this.#model.group,
      this.#model.glow.spill,
      this.#flows.group,
      ...this.#marks.overlays,
    );
    this.#parking = new Parking(this.#stage.studio.scene, () => {
      this.#stage.studio.recast();
      this.#ask();
    });
  }

  /** Draws what an engine call changed; `dragging` while it is a drag's, which goes on. */
  show(answer: Answer, dragging = false): void {
    this.#dragging = dragging;

    if (this.#model.show(answer)) this.#stage.fit(this.#model.group);

    this.#parking.learn(answer);

    if (this.#edited) this.#flows.show(answer.lines);

    this.#drawings.learn(answer);
    this.#drawings.draw(this.#model.solids.values(), this.#traced);
    this.#marks.trace();
    this.#ask();
  }

  /** What is drawn over the model: the kept-free roof, the ghost, Wire's strings, the markers. */
  #mark(look: Look): void {
    this.#marks.shade(look.keptFree);
    this.#marks.ghost(look.ghost);
    this.#marks.wire(
      look.mode === "wire" ? look.wiring : undefined,
      look.toWireModules ?? look.toWire,
    );
    this.#marks.markDevices(
      look.devices?.optimizer?.marked ?? NONE,
      look.devices?.microInverter?.marked ?? NONE,
    );
  }

  /** Draws from where the controller's camera stands, with what its mode shows. */
  look(look: Look): void {
    const { camera, rectangle, handles = NONE } = look;
    const { eye, up, ahead } = frameOf(camera);
    const lens = this.#lens.aim(camera);

    this.#stage.aim(lens);
    this.#model.paint(look.red ?? NONE, look.face, look.hidden ?? NONE);
    this.#model.modules.lift(look.lifted ?? NONE);
    this.#model.modules.select(look.outline?.selected ?? NONE);
    this.#mark(look);
    lens.position.set(...eye);
    lens.up.set(...up);
    lens.lookAt(eye[0] + ahead[0], eye[1] + ahead[1], eye[2] + ahead[2]);
    this.#marks.rectangle(rectangle);
    this.#handles.draw(handles, look.picked);

    if (look.traced !== this.#traced) {
      this.#drawings.draw(this.#model.solids.values(), look.traced);
    }

    if (look.line !== this.#line) this.#drawings.chain(look.line);

    this.#traced = look.traced;
    this.#line = look.line;
    this.#marks.outline(look.outline);
    this.#ask();
  }

  /** Parks a car on each car place whose loadpoint device is `connected` (ADR 35 *Car places*),
   * its shadow drawn again with it. */
  park(connected: ReadonlySet<number>, garaged: Garaged): void {
    this.#parking.park(connected, garaged);
  }

  /** Fits the picture to its canvas; the studio draws at the screen's pixel ratio and its 3D
   * quality's. */
  resize({ width, height }: Canvas): void {
    this.#stage.studio.setSize(width, height);
    this.#lens.resize(width / height);
    this.#ask();
  }

  dispose(): void {
    if (this.#asked !== undefined) cancelAnimationFrame(this.#asked);

    this.#parking.dispose();
    this.#marks.dispose();
    this.#model.dispose();
    this.#handles.dispose();
    this.#drawings.dispose();
    this.#flows.dispose();
    this.#stage.dispose();
  }

  /** Asks for one frame, however many changes it draws; one the limit holds back is asked again. */
  #ask(): void {
    this.#stage.rest();
    this.#asked ??= requestAnimationFrame((now) => {
      this.#asked = undefined;

      if (!this.#stage.due(now)) {
        this.#ask();

        return;
      }

      this.#stage.draw();
    });
  }
}
