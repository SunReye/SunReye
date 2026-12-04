// The studio the editor draws in (#930, #939, ADR 35 Look): the model in white clay under the fixed
// afternoon sun, on a floor that fades into the page, in this browser's 3D quality, with tilt-shift
// and depth of field off, and Ultra's refining burst on each picture it settles on. It draws when
// told and keeps no loop; what it asks for is a redraw, which the frame limit paces.
import {
  Box3,
  Sphere,
  Vector3,
  type Group,
  type OrthographicCamera,
  type PerspectiveCamera,
} from "three";
import { cssColour } from "../scene/backdrop.ts";
import { Aerial, pictureOf, type Corners } from "../scene/aerial.ts";
import { Burst } from "../scene/burst.ts";
import { frameLimit } from "../scene/frame-limit.svelte.ts";
import { daylight, sunward, theme, type Daylight } from "../scene/light.ts";
import { EMPTY } from "../scene/plot.ts";
import { openStudio, type Opened } from "../scene/studio-look.svelte.ts";
import {
  DRY,
  editedWeather,
  sceneWeather,
  SkyGlide,
  type SceneWeather,
  type Weather,
} from "../scene/sky-glide.ts";
import { StageWeather } from "./stage-weather.svelte.ts";

export type { Weather };

/** The page's colour, which the backdrop and the floor's fade land on. */
const PAGE = "var(--background)";

function dark(): boolean {
  return document.documentElement.classList.contains("dark");
}

/** The instant's weather, and whether something is picked, which leaves out what blurs. */
export interface Weathered {
  readonly weather: Weather;
  readonly exactly: boolean;
}

export class Stage {
  readonly studio: Opened["studio"];
  readonly #opened: Opened;
  readonly #watch: MutationObserver;
  readonly #stop: () => void;
  readonly #burst: Burst;
  /** The aerial image on the studio floor (ADR 33): the studio's own, no part of what is built. */
  readonly #aerial = new Aerial();
  /** Holds every frame drawn to this browser's frame limit (ADR 21). */
  readonly #pace = frameLimit.pace();
  /** Toward the time slider's sun; none lights the fixed afternoon (ADR 35). */
  #sun: ReturnType<typeof sunward> | null = null;
  /** The instant's weather, and whether something is picked; none is clear and dry. */
  #weather: Weathered | undefined;
  /** A directly applied sky (e.g. mid-glide on the dashboard); cleared when `sun()` runs. */
  #direct: { readonly day: Daylight; readonly raw: SceneWeather } | undefined;
  /** The last drawn scene weather, filtered by the Wettereffekte switch. */
  #drawn: SceneWeather = DRY;
  /** Eases dashboard sky and weather updates smoothly (ADR 23, 35). */
  readonly #sky = new SkyGlide();
  /** True when the dashboard sky has a known plant sun (so twilight/night lamps light). */
  #hasSun = false;
  /** What falls and the lens glass, moving in the weather loop (ADR 23 "Motion"). */
  readonly #moves: StageWeather;

  /** A studio on `canvas` through `camera`, with tilt-shift and depth of field off while
   * `editing`; `changed` asks for a redraw when its look does; no picture is refined while
   * `held`. */
  constructor(
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws on it.
    canvas: HTMLCanvasElement,
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
    camera: PerspectiveCamera | OrthographicCamera,
    editing: boolean,
    changed: () => void,
    held: () => boolean,
  ) {
    this.#opened = openStudio(canvas, camera, editing);
    this.studio = this.#opened.studio;
    this.#burst = new Burst(this.studio, held);
    this.studio.scene.add(this.#aerial.mesh, this.#aerial.shadow);
    this.#moves = new StageWeather(this.studio, (now) => this.#pace.take(now), changed);
    this.#light();
    // Light and dark mode are the root element's class.
    this.#watch = new MutationObserver(() => {
      if (this.#direct === undefined) this.#light();
      else this.#applyDirect(this.#direct.day, this.#direct.raw);

      changed();
    });
    this.#watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    // The 3D quality, focus effects and Wettereffekte switch: each change draws again.
    this.#stop = $effect.root(() => {
      $effect(() => {
        this.#opened.follow();

        if (this.#direct === undefined) {
          if (this.#weather !== undefined) this.#light();
        } else this.#applyDirect(this.#direct.day, this.#direct.raw);

        changed();
      });
    });
  }

  /** Draws a frame, then refines it in Ultra's burst unless held or changed first. From the first
   * frame on the frame watch (ADR 21) judges the device, and not by the compiling that came
   * first. The editor draws on a change and runs no loop of its own, so the watch's own idle
   * frames are the evidence, and a drag that strains the device steps Auto's 3D quality down as
   * it does the dashboard's. */
  draw(): void {
    this.studio.render();
    this.#opened.settle();
    this.#burst.start();
  }

  /** Whether a frame may be drawn `now`: the frame limit holds it back otherwise. */
  due(now: number): boolean {
    return this.#pace.take(now);
  }

  /** The picture is about to change: what refined the last one is void. */
  rest(): void {
    this.#burst.rest();
  }

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
  aim(camera: PerspectiveCamera | OrthographicCamera): void {
    if (camera !== this.studio.camera) this.studio.aim(camera);
  }

  /** Fits the sun's shadow and the floor's fade to what `model` holds, an empty plot's where it
   * holds nothing, and draws the sun's shadow again: something that casts one changed. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js measures it.
  fit(model: Group): void {
    const bounds = new Box3().setFromObject(model).getBoundingSphere(new Sphere());

    if (bounds.isEmpty()) this.studio.frame(new Vector3(), EMPTY);
    else this.studio.frame(bounds.center, bounds.radius);
  }

  /** The weather loop draws the frames: a change waits for its next one. */
  get looping(): boolean {
    return this.#moves.looping;
  }

  /** An occlusion bake is drawn over the model, or no longer: live occlusion is off while it is
   * (ADR 35). */
  baked(shown: boolean): void {
    this.#opened.bake(shown);
  }

  /** The browser draws in software. */
  get software(): boolean {
    return this.#opened.software();
  }

  dispose(): void {
    this.#moves.dispose();
    this.#burst.rest();
    this.#stop();
    this.#watch.disconnect();
    this.#opened.close();
    this.#aerial.dispose();
    this.studio.dispose();
  }

  /** Lays the aerial image on the floor by its corners; none takes it up. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js uploads the image.
  lay(laid?: { readonly image: TexImageSource; readonly corners: Corners }): void {
    if (laid === undefined) this.#aerial.clear();
    else this.#aerial.set(pictureOf(laid.image), laid.corners);

    this.studio.floor(!this.#aerial.drawn);
  }

  /** The aerial image drawn or put away. */
  show(drawn: boolean): void {
    this.#aerial.show(drawn);
    this.studio.floor(!this.#aerial.drawn);
  }

  /** The weather as last drawn, filtered by this browser's Wettereffekte switch. */
  get drawn(): SceneWeather {
    return this.#drawn;
  }

  /** Whether a dashboard sky/weather ease is currently in flight. */
  get easing(): boolean {
    return this.#sky.active;
  }

  /** Current lamp strength for the model: 0 when no plant sun is known. */
  get lamps(): number {
    return this.#hasSun ? (this.#direct?.day.lamps ?? 0) : 0;
  }

  /** Eases dashboard sky and weather toward `sun` and `weather`; returns true if a frame is owed. */
  sky(
    sun: Parameters<typeof sunward>[0] | undefined,
    weather: Weather | undefined,
    share: number | null,
    now: number,
    instant: boolean,
  ): boolean {
    this.#hasSun = sun !== undefined;

    const toward = sun === undefined ? null : sunward(sun);
    const raw = weather === undefined ? DRY : sceneWeather(weather, { sun: toward, share });
    const target = { day: daylight(toward, weather?.cloud, raw.thunder), weather: raw };
    const step = this.#sky.to(target, now, instant);

    if (step === "none") return false;

    if (step === "step") {
      const at = this.#sky.at(now);

      this.#direct = { day: at.day, raw: at.weather };
      this.#applyDirect(at.day, at.weather);
    }

    return true;
  }

  /** Advances an active dashboard sky ease to `now` (ms); returns true while still easing. */
  advanceSky(now: number): boolean {
    if (!this.#sky.active) return false;

    const at = this.#sky.at(now);

    this.#direct = { day: at.day, raw: at.weather };
    this.#applyDirect(at.day, at.weather);

    return this.#sky.active;
  }

  /** Lights the studio from `sun` as pv reckons it, the time slider's, or the fixed afternoon
   * where none, under the instant's `weather` (ADR 23); answers the light, whose lamps the model
   * takes. */
  sun(sun: Parameters<typeof sunward>[0] | undefined, weather?: Weathered): Daylight {
    this.#direct = undefined;
    this.#sun = sun === undefined ? null : sunward(sun);
    this.#weather = weather;

    return this.#light();
  }

  #applyDirect(day: Daylight, raw: SceneWeather): SceneWeather {
    const drawn = this.#opened.weather(raw) ?? DRY;

    this.#drawn = drawn;
    this.studio.light(day, theme(dark()), cssColour(PAGE), drawn);
    this.#moves.set({ falling: drawn.falling, glass: drawn.glass });

    return drawn;
  }

  #light(): Daylight {
    const given = this.#weather;
    const scene = given && editedWeather(given.weather, given.exactly);
    const day = daylight(this.#sun, given?.weather.cloud, scene?.thunder);
    const drawn = this.#opened.weather(scene);

    this.#drawn = drawn ?? DRY;
    this.studio.light(day, theme(dark()), cssColour(PAGE), drawn);
    this.#moves.set({ falling: drawn?.falling ?? null, glass: drawn?.glass ?? null });

    return day;
  }
}
