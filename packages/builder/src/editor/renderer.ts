// The editor's renderer (ADR 35 *Rendering* and *Look*, #908, #930, #939): the engine's meshes
// drawn in the studio's light, each under its element's id and replaced only when an answer names
// it; what the controller shows beside the model (handles, rings, outlines, drawings) is drawn
// after it, in no shade of it. It draws one frame after a change, never more than the frame limit
// allows, and none without one, then Ultra's refining burst on the picture it settled on, but not
// while a drag runs; it holds nothing the controller needs. A scene shown parks the connected
// cars on their places (#951).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws on the canvas, and an answer's meshes are typed arrays. */
import type { Answer, Id } from "@sunreye/scene";
import { frameOf, type Canvas, type Corners, type Vec3 } from "./camera.ts";
import { Drawings } from "./drawings.ts";
import { Handles } from "./handles.ts";
import { Lens } from "./lens.ts";
import { FlowDraw, type Flowing, type Pacer } from "./flow-draw.ts";
import { Marks, type Look, type Mapped } from "./marks.ts";
import { Model } from "./model.ts";
import { Parking, type Garaged, type Sky } from "./parking.ts";
import { Stage } from "./stage.svelte.ts";

export type { Corners, Flowing, Look };

export { fannedAerial, type Aerials } from "./aerials.ts";

const NONE: readonly never[] = [];

/** A refusal's ids and the modules past a Wire drag's limit, and both together. */
interface Reds {
  readonly red: readonly Id[];
  readonly past: readonly Id[];
  readonly both: readonly Id[];
}

export class Renderer {
  readonly #stage: Stage;
  readonly #lens = new Lens();
  readonly #model = new Model();
  readonly #handles = new Handles();
  /** The irradiance maps as last given (ADR 37, #1001), drawn again with each answer. */
  #sighted: Mapped | undefined;
  readonly #drawings = new Drawings();
  /** The flow lines: as they stand in the editor, moving with the live power on a scene shown. */
  readonly #flows: FlowDraw;
  readonly #marks = new Marks(this.#model.solids, this.#model.modules, [
    this.#drawings.group,
    this.#handles.group,
  ]);
  /** What the mode showed last: drawings are drawn again with it after an answer. */
  #traced: Look["traced"];
  /** The time slider's sun the studio was last lit from. */
  #sun: NonNullable<Look["time"]>["sun"] | undefined;
  /** The weather and whether anything was selected, as last lit. */
  #weathered: readonly [Look["weather"], boolean] | undefined;
  #line: Look["line"];
  /** A refusal's ids and the modules a Wire drag crossed past the limit, red together. */
  #reds: Reds = { red: NONE, past: NONE, both: NONE };
  readonly #parking: Parking;

  /** The frame asked for, until it is drawn. */
  #asked: number | undefined;
  /** While a drag runs: its next preview is due, and the picture it stands on is not refined. */
  #dragging = false;

  /** A renderer on `canvas`: of a scene `edited`, or of one only shown, which is drawn under
   * the camera effects the editor leaves off (ADR 32 *Editor look*), its flow lines moving with
   * the live power at the pace of `use`, what judges their loop. */
  constructor(canvas: HTMLCanvasElement, use: "edited" | Pacer = "edited") {
    const edited = use === "edited";

    this.#flows = edited ? new FlowDraw() : new FlowDraw(undefined, use);

    // Shown, a line rests until the first live tick says otherwise.
    if (!edited) this.#flows.live(new Map(), false);

    this.#stage = new Stage(
      canvas,
      this.#lens.aim(),
      edited,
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

    // A roof face this answer drew first carries its map from here on.
    this.#marks.maps(this.#sighted);

    this.#parking.learn(answer);

    this.#flows.show(answer.lines);

    this.#drawings.learn(answer);
    this.#drawings.draw(this.#model.solids.values(), this.#traced);
    this.#marks.trace();
    this.#ask();
  }

  /** What an occlusion bake reads and draws on (ADR 35): the model, the studio it is drawn in,
   * and the switch that tells the studio a bake is drawn and asks for a frame. */
  // oxlint-disable-next-line typescript/explicit-function-return-type -- the model and the studio's own renderer, as they are.
  baking() {
    return {
      model: this.#model,
      studio: this.#stage.studio,
      /** The scene's bake is drawn, with the sky it has, or no longer. */
      shown: (sky?: Sky) => {
        this.#stage.baked(sky !== undefined);
        this.#parking.sky(sky);
        this.#ask();
      },
    };
  }

  /** The irradiance maps as the page's sight of them stands, drawn on the roof faces the model
   * draws; none clears them. A change nothing in them draws asks for no frame. */
  maps(sighted: Mapped | undefined): void {
    this.#sighted = sighted;
    this.#marks.maps(sighted);
    this.#ask();
  }

  /** Lays the aerial image on the floor by its corners (scene metres, `[x, z]`); none takes it up. */
  aerial(laid?: { readonly image: TexImageSource; readonly corners: Corners }): void {
    this.#stage.lay(laid);

    this.#ask();
  }

  /** The aerial image drawn or put away. */
  aerialShown(shown: boolean): void {
    this.#stage.show(shown);
    this.#ask();
  }

  /** What `look` draws red: a refusal's ids, and the modules past a Wire drag's limit (#1024);
   * the same list while both are the same. */
  #redOf({ red = NONE, pastLimit = NONE }: Look): readonly Id[] {
    if (pastLimit.length === 0) return red;

    if (red !== this.#reds.red || pastLimit !== this.#reds.past)
      this.#reds = { red, past: pastLimit, both: [...red, ...pastLimit] };

    return this.#reds.both;
  }

  /** The model drawn at `share` of its opacity, 0 to 1. */
  fade(share: number): void {
    this.#model.fade(share);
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
    this.#marks.losses(look);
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
    this.#daylit(look);
    this.#marks.mapped(look.mapped === true);
    this.#model.paint(this.#redOf(look), look.face, look.hidden ?? NONE);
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

  /** Each flow line's live state by what it runs from; `still`: nothing travels. A tick that
   * changes no line draws nothing. */
  flow(states: ReadonlyMap<number, Flowing>, still: boolean): void {
    if (this.#flows.live(states, still)) this.#ask();
  }

  /** Lights each module of `lit` in the solar colour by its light, 0 to 1, over the body's own;
   * a module it leaves out is the body's own. */
  glow(lit: ReadonlyMap<Id, number>): void {
    this.#model.modules.light(lit);
    this.#ask();
  }

  /** The corners of the box round what the model draws; none while it draws nothing. */
  extent(): readonly Vec3[] | undefined {
    return this.#stage.extent(this.#model.group);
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

  /** Lights the studio from the time slider's sun under the instant's weather, once it lights the
   * studio, else from the fixed afternoon; picking leaves out what blurs. A light that did not
   * change is not set again. */
  #daylit({ time, weather, selection = NONE }: Look): void {
    const sun = time?.lit === true ? time.sun : undefined;
    const exactly = selection.length > 0;
    const [was, wasExact] = this.#weathered ?? [];

    if (sun === this.#sun && weather === was && exactly === wasExact) return;

    this.#sun = sun;
    this.#weathered = [weather, exactly];

    const day = this.#stage.sun(sun, weather && { weather: weather.weather, exactly });

    this.#model.light(sun === undefined ? 0 : day.lamps);
  }

  /** Asks for one frame, however many changes it draws; one the limit holds back is asked again. */
  #ask(): void {
    this.#stage.rest();

    // The weather loop draws every frame while it runs, a change with it.
    if (this.#stage.looping) return;

    this.#asked ??= requestAnimationFrame((now) => {
      this.#asked = undefined;

      if (!this.#stage.due(now)) {
        this.#ask();

        return;
      }

      const moving = this.#flows.advance(now);

      this.#stage.draw();

      if (moving) this.#ask();
    });
  }
}
