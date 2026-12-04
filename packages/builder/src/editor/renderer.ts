// Draws the engine's meshes and then the editor's overlays (ADR 35). Changes ask for a frame,
// with Ultra's refining burst once the picture settles. The renderer holds no editor state.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws on the canvas, and an answer's meshes are typed arrays. */
import type { Answer, Id, Sun } from "@sunreye/scene";
import { frameOf, type Canvas, type Corners, type Vec3 } from "./camera.ts";
import { Drawings } from "./drawings.ts";
import { Handles } from "./handles.ts";
import { Lens } from "./lens.ts";
import { FlowDraw, type Flowing, type Pacer } from "./flow-draw.ts";
import { Marks, type Look, type Mapped } from "./marks.ts";
import { Model } from "./model.ts";
import { Parking, type Baking, type Garaged } from "./parking.ts";
import { Stage, type Weather } from "./stage.svelte.ts";

export type { Corners, Flowing, Look, Weather };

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
  #sighted: Mapped | undefined;
  readonly #drawings = new Drawings();
  readonly #flows: FlowDraw;
  readonly #marks = new Marks(this.#model.solids, this.#model.modules, [
    this.#drawings.group,
    this.#handles.group,
  ]);
  #traced: Look["traced"];
  #sun: NonNullable<Look["time"]>["sun"] | undefined;
  #weathered: readonly [Look["weather"], boolean] | undefined;
  #line: Look["line"];
  #reds: Reds = { red: NONE, past: NONE, both: NONE };
  readonly #parking: Parking;
  readonly #edited: boolean;
  #pinnedSky = false;
  #asked: number | undefined;
  #dragging = false;

  /** A renderer on `canvas`: of a scene `edited`, or of one only shown, under camera effects. */
  constructor(canvas: HTMLCanvasElement, use: "edited" | Pacer = "edited") {
    this.#edited = use === "edited";
    this.#flows = use === "edited" ? new FlowDraw() : new FlowDraw(undefined, use);

    if (!this.#edited) this.#flows.live(new Map(), false);

    this.#stage = new Stage(
      canvas,
      this.#lens.aim(),
      this.#edited,
      () => {
        if (this.#stage !== undefined) this.#model.weather(this.#stage.drawn);

        this.#ask();
      },
      () => this.#dragging,
    );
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

  subject(corners: readonly Vec3[]): void {
    this.#stage.studio.subject(corners);
  }

  /** What an occlusion bake reads and draws on (ADR 35); `shown` says a bake is drawn, or not. */
  baking(): Baking {
    return {
      model: this.#model,
      studio: this.#stage.studio,
      software: () => this.#stage.software,
      shown: (sky) => {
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

    if (!this.#pinnedSky) this.#daylit(look);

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

  /** Lights each module of `lit` in solar amber; eases over 400 ms on the dashboard unless `instant`. */
  glow(lit: ReadonlyMap<Id, number>, instant = false): void {
    if (this.#model.modules.ease(lit, performance.now(), instant || this.#edited)) this.#ask();
  }

  /** Lights a read-only scene for `sun` and `weather`, easing between updates unless `instant`. */
  sky(sun: Sun | undefined, weather?: Weather, share: number | null = null, instant = false): void {
    this.#pinnedSky = true;

    if (!this.#stage.sky(sun, weather, share, performance.now(), instant || this.#edited)) return;

    this.#syncModelSky();
    this.#ask();
  }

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

  #daylit({ time, weather, selection = NONE }: Look): void {
    const sun = time?.lit === true ? time.sun : undefined;
    const exactly = selection.length > 0;
    const [was, wasExact] = this.#weathered ?? [];

    if (sun === this.#sun && weather === was && exactly === wasExact) return;

    this.#sun = sun;
    this.#weathered = [weather, exactly];

    const day = this.#stage.sun(sun, weather && { weather: weather.weather, exactly });

    this.#model.light(sun === undefined ? 0 : day.lamps);
    this.#model.weather(this.#stage.drawn);
  }

  #syncModelSky(): void {
    this.#model.light(this.#stage.lamps);
    this.#model.weather(this.#stage.drawn);
  }

  #ask(): void {
    this.#stage.rest();

    if (this.#stage.looping && !this.#model.modules.easing && !this.#stage.easing) return;

    this.#asked ??= requestAnimationFrame((now) => {
      this.#asked = undefined;

      if (!this.#stage.due(now)) {
        this.#ask();

        return;
      }

      const moving = this.#flows.advance(now);
      const glowing = this.#model.modules.advance(now);
      const wasEasingSky = this.#stage.easing;
      const easingSky = this.#stage.advanceSky(now);

      if (wasEasingSky) this.#syncModelSky();

      if (!this.#stage.looping) this.#stage.draw();

      if (moving || glowing || easingSky) this.#ask();
    });
  }
}
