// The parked cars in the studio (#951, ADR 35 *Car places*, *Loading*): drawn again only when a
// car comes, goes or changes, never for a live tick that leaves them as they were. Each fades in
// on its own; its shadow is drawn and is the renderer's alone, so it never shades a module. While
// the scene's occlusion bake is drawn, a car whose body has a bake of its own is drawn in it, its
// patch fading in with it (ADR 35 *Cars*); without the scene's, live occlusion darkens them both.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js adds, fades and frees the cars in place. */
import type { Answer } from "@sunreye/scene";
import { Group, type Material, type Object3D } from "three";
import { freed } from "../scene/occlusion-bake.ts";
import { carBody, parsed, placedModel, type Drawn } from "./bodies.ts";
import { carBaked, Dressed, type CarBaked } from "./car-baked.ts";
import type { Studio } from "../scene/studio.ts";
import type { Model } from "./model.ts";
import { CarPlaces, type Parked } from "./parked.ts";
import type { Reader } from "./reader.ts";

/** About how long a car takes to fade in, ms (ADR 35 *Loading*). */
const FADE = 350;

export interface Garaged {
  /** The default body, loaded once. */
  readonly template: () => Promise<Group>;
  /** An uploaded body's bytes by id; none where it cannot be read. */
  readonly body?: Reader | undefined;
  /** Whether motion is still: a car then shows at once. */
  readonly still: () => boolean;
  /** A body's occlusion bake, the default's where `body` is none; none where it has none, at
   * once where nothing reads it. */
  readonly bake?:
    | ((body: string | undefined) => Promise<ArrayBuffer | undefined> | undefined)
    | undefined;
}

/** The sky the scene's bake has at (`x`, `z`) on the ground, 0 to 1. */
export type Sky = (x: number, z: number) => number;

/** What a scene's occlusion bake reads and draws on (ADR 35): the model, the studio it is drawn
 * in, and the switch that tells the studio and the parked cars it is drawn, with its sky. */
export interface Baking {
  readonly model: Model;
  readonly studio: Studio;
  /** The browser draws in software: it bakes nothing. */
  readonly software: () => boolean;
  /** The scene's bake is drawn, with the sky it has, or no longer. */
  readonly shown: (sky?: Sky) => void;
}

/** A car parked, its body's bake, and that bake drawn on it. */
interface Standing {
  readonly car: Parked;
  readonly drawn: Drawn;
  readonly baked: CarBaked | undefined;
  dressed?: Dressed | undefined;
}

/** How far ahead and behind its middle the sky a car sees is read, metres. */
const AHEAD = 1.5;

/** The sky `car` sees: the mean of the scene's bake under its middle, nose and tail. */
function skyAt(sky: Sky, { at: [x, , z], heading }: Parked): number {
  const [ahead, aside] = [-Math.cos(heading) * AHEAD, -Math.sin(heading) * AHEAD];

  return (sky(x, z) + sky(x + aside, z + ahead) + sky(x - aside, z - ahead)) / 3;
}

/** What `loading` answers, or null where it fails. */
async function softly<T>(loading: () => Promise<T>): Promise<T | null> {
  try {
    return await loading();
  } catch {
    return null;
  }
}

export class Parking {
  readonly #group = new Group();
  readonly #places = new CarPlaces();
  readonly #changed: () => void;
  #template: Promise<Group | null> | undefined;
  readonly #bodies = new Map<string, Promise<Group | null>>();
  /** Each body's bake by its id, the default's under "". */
  readonly #baked = new Map<string, Promise<CarBaked | undefined>>();
  #standing: Standing[] = [];
  #sky: Sky | undefined;
  #key = "[]";
  /** What each car drawn owns, to free once it goes. */
  #owned: Material[] = [];

  /** Parks into `scene`; `changed` draws the picture and its shadows again. */
  constructor(scene: Object3D, changed: () => void) {
    this.#changed = changed;
    scene.add(this.#group);
  }

  /** Learns the car places an engine's answer read or deleted. */
  learn(answer: Answer): void {
    this.#places.learn(answer);
  }

  /** Parks a car on each place whose device is `connected`, where the cars differ from those
   * drawn; one whose body cannot be read is left out. */
  park(connected: ReadonlySet<number>, garaged: Garaged): void {
    const cars = this.#places.parked(connected);
    const key = JSON.stringify(cars);

    if (key === this.#key) return;

    this.#key = key;
    void this.#draw(cars, key, garaged);
  }

  /** The scene's bake is drawn, with the sky it has, or no longer: the cars are drawn in their
   * bodies' bakes while it is, at once. */
  sky(sky?: Sky): void {
    this.#sky = sky;
    this.#dress();
    this.#changed();
  }

  dispose(): void {
    this.#group.removeFromParent();
    this.#free();

    void freedAll(this.#baked.values());
  }

  async #draw(cars: readonly Parked[], key: string, garaged: Garaged): Promise<void> {
    const drawn = await Promise.all(cars.map((car) => this.#car(car, garaged)));

    // Another park came while the bodies loaded: it draws.
    if (key !== this.#key) return;

    this.#group.clear();
    this.#free();

    this.#standing = drawn.filter((standing) => standing !== null);

    for (const { drawn: car } of this.#standing) this.#group.add(car.car);

    this.#dress();

    const patches = new Set(this.#standing.flatMap(({ dressed }) => dressed?.materials ?? []));

    this.#owned = [...this.#standing.flatMap(({ drawn: car }) => car.materials), ...patches];
    this.#fade(this.#owned, garaged.still(), patches);
  }

  /** Each car in its body's bake while the scene's is drawn; as it came otherwise. */
  #dress(): void {
    const sky = this.#sky;

    for (const standing of this.#standing) {
      standing.dressed?.undress();
      standing.dressed =
        sky &&
        standing.baked &&
        new Dressed(standing.drawn, standing.baked, skyAt(sky, standing.car));
    }
  }

  /** The car on its place, in its upload's body where one is named and can be read. */
  async #car(car: Parked, garaged: Garaged): Promise<Standing | null> {
    const model = car.body === undefined ? null : await this.#upload(car.body, garaged.body);

    if (model !== null)
      return {
        car,
        drawn: placedModel(model, car),
        baked: await this.#bakeOf(car.body, model, garaged.bake),
      };

    const loaded = await (this.#template ??= softly(garaged.template));

    return (
      loaded && {
        car,
        drawn: carBody(car, loaded),
        baked: await this.#bakeOf(undefined, loaded, garaged.bake),
      }
    );
  }

  /** The bake of `body`, `model` its model; none where it has none that fits. */
  #bakeOf(
    body: string | undefined,
    model: Group,
    read: Garaged["bake"],
  ): Promise<CarBaked | undefined> {
    let baking = this.#baked.get(body ?? "");

    if (baking === undefined) {
      baking = softly(async () => {
        const png = await read?.(body);

        return png && carBaked(model, png);
      }).then((baked) => baked ?? undefined);
      this.#baked.set(body ?? "", baking);
    }

    return baking;
  }

  #upload(id: string, read: Garaged["body"]): Promise<Group | null> {
    let loading = this.#bodies.get(id);

    if (loading === undefined) {
      loading = softly(async () => {
        const glb = await read?.(id);

        return glb === undefined ? null : parsed(glb);
      });
      this.#bodies.set(id, loading);
    }

    return loading;
  }

  /** Shows `materials` over about 350 ms from nothing to their own opacity, at once while motion
   * is `still`. Of `patches` only the opacity changes: a patch keeps its place in the drawing
   * order, the one on the aerial image before what lies on the ground. */
  #fade(materials: readonly Material[], still: boolean, patches: ReadonlySet<Material>): void {
    this.#changed();

    if (still || materials.length === 0) return;

    const start = performance.now();
    // Each to its own opacity: an upload's glass stays as see-through as it came.
    const own = materials.map(({ opacity, transparent }) => ({ opacity, transparent }));

    const shown = (share: number) => {
      for (const [at, material] of materials.entries()) {
        const { opacity, transparent } = own[at] ?? { opacity: 1, transparent: false };

        material.transparent = transparent || (share < 1 && !patches.has(material));
        material.opacity = opacity * share;
        material.needsUpdate = true;
      }
    };

    const step = (now: number) => {
      // Gone while it faded: what drew it is freed.
      if (this.#owned !== materials) return;

      const opacity = Math.min((now - start) / FADE, 1);

      shown(opacity);
      this.#changed();

      if (opacity < 1) requestAnimationFrame(step);
    };

    shown(0);
    requestAnimationFrame(step);
  }

  #free(): void {
    for (const { dressed } of this.#standing) dressed?.undress();

    this.#standing = [];

    for (const material of this.#owned) material.dispose();

    this.#owned = [];
  }
}

/** Frees each body's atlas once read. */
async function freedAll(bakes: Iterable<Promise<CarBaked | undefined>>): Promise<void> {
  for (const baked of await Promise.all(bakes)) if (baked !== undefined) freed(baked);
}
