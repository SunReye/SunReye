// The parked cars in the studio (#951, ADR 35 *Car places*, *Loading*): drawn again only when a
// car comes, goes or changes, never for a live tick that leaves them as they were. Each fades in
// on its own; its shadow is drawn and is the renderer's alone, so it never shades a module.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js adds, fades and frees the cars in place. */
import type { Answer } from "@sunreye/scene";
import { Group, type Material, type Object3D } from "three";
import { carBody, parsed, placedModel, type Drawn } from "./bodies.ts";
import { CarPlaces, type Parked } from "./parked.ts";

/** About how long a car takes to fade in, ms (ADR 35 *Loading*). */
const FADE = 350;

export interface Garaged {
  /** The default body, loaded once. */
  readonly template: () => Promise<Group>;
  /** An uploaded body's bytes by id; none where it cannot be read. */
  readonly body?: ((id: string) => Promise<ArrayBuffer | undefined>) | undefined;
  /** Whether motion is still: a car then shows at once. */
  readonly still: () => boolean;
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

  dispose(): void {
    this.#group.removeFromParent();
    this.#free();
  }

  async #draw(cars: readonly Parked[], key: string, garaged: Garaged): Promise<void> {
    const drawn = await Promise.all(cars.map((car) => this.#car(car, garaged)));

    // Another park came while the bodies loaded: it draws.
    if (key !== this.#key) return;

    this.#group.clear();
    this.#free();

    const parked = drawn.filter((car) => car !== null);

    for (const { car } of parked) this.#group.add(car);

    this.#owned = parked.flatMap(({ materials }) => materials);
    this.#fade(this.#owned, garaged.still());
  }

  /** The car on its place, in its upload's body where one is named and can be read. */
  async #car(car: Parked, { template, body }: Garaged): Promise<Drawn | null> {
    const model = car.body === undefined ? null : await this.#upload(car.body, body);

    if (model !== null) return placedModel(model, car);

    const loaded = await (this.#template ??= softly(template));

    return loaded && carBody(car, loaded);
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
   * is `still`. */
  #fade(materials: readonly Material[], still: boolean): void {
    this.#changed();

    if (still || materials.length === 0) return;

    const start = performance.now();
    // Each to its own opacity: an upload's glass stays as see-through as it came.
    const own = materials.map(({ opacity, transparent }) => ({ opacity, transparent }));

    const shown = (share: number) => {
      for (const [at, material] of materials.entries()) {
        const { opacity, transparent } = own[at] ?? { opacity: 1, transparent: false };

        material.transparent = transparent || share < 1;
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
    for (const material of this.#owned) material.dispose();

    this.#owned = [];
  }
}
