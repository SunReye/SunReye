// The occlusion bake queue (ADR 35 Occlusion bake, #1052): checks whether a GPU browser needs to
// bake a key, runs one bake at a time on the shared GPU queue with optional pass progress and
// cancellation, and drops failures silently so views fall back to live ambient occlusion.
import { encoded, type Stored } from "../scene/bake-file.ts";
import type { BakeOptions } from "../scene/occlusion-bake.ts";

/** Where the host keeps the bakes: Home's core (ADR 9). */
export interface Bakes {
  /** Whether a bake is stored for `key`. */
  readonly has: (key: string) => Promise<boolean>;
  /** Stores `png` as the bake of `key`. */
  readonly put: (key: string, png: Uint8Array) => Promise<void>;
}

/** What draws the scene, as a bake asks it. */
export interface Baking {
  /** The browser draws in software. */
  readonly software: () => boolean;
  /** The scene's bake key now; none where the engine gives none (a drag runs). */
  readonly key: () => string | undefined;
  /** Holds the frame watch until the release: a bake's frames are no evidence of the scene's cost. */
  readonly hold: () => () => void;
  /** The map of the scene as it stands, and the fingerprint of the atlas it was baked on. */
  readonly bake: (options?: BakeOptions) => Promise<Stored>;
}

/** A queue: each task runs once the one before has settled; a failure is dropped. */
function queue(): (task: () => Promise<void>) => Promise<void> {
  let last: Promise<unknown> = Promise.resolve();

  return async (task) => {
    const run = last.then(task).catch(() => null);

    last = run;
    await run;
  };
}

/** The bakes, a scene's or a car body's, whichever Baker asks: one GPU and one upload at a time. */
const onGpu = queue();

export class Baker {
  readonly #bakes: Bakes;
  readonly #baking: Baking;

  constructor(bakes: Bakes, baking: Baking) {
    this.#bakes = bakes;
    this.#baking = baking;
  }

  /** Whether `key` should be baked: a GPU browser, no bake on the core yet, and nothing edited
   * since. A failed check answers false. */
  async needs(key: string): Promise<boolean> {
    if (this.#baking.software()) return false;

    try {
      if (await this.#bakes.has(key)) return false;
    } catch {
      return false;
    }

    // Edited while the core was asked: what stands is a later Save's.
    return this.#baking.key() === key;
  }

  /** Bakes `key` on the shared GPU queue with optional pass progress and cancellation; resolves
   * once done, aborted or dropped. */
  async run(key: string, options?: BakeOptions): Promise<void> {
    await onGpu(() => this.#execute(key, options));
  }

  /** Silent check-and-bake (used for car body uploads): resolves once done or dropped. */
  async bake(key: string): Promise<void> {
    // A failure is dropped: the version keeps the fallback until a later Save.
    await onGpu(async () => {
      if (await this.needs(key)) await this.#execute(key);
    });
  }

  async #execute(key: string, options?: BakeOptions): Promise<void> {
    const signal = options?.signal;

    if (signal?.aborted === true || this.#baking.key() !== key) return;

    const release = this.#baking.hold();
    let baked: Stored;

    try {
      baked = await this.#baking.bake(options);
    } finally {
      release();
    }

    if (signal?.aborted === true) return;

    const png = await encoded(baked);

    if (signal?.aborted === true) return;

    await this.#bakes.put(key, png);
  }
}
