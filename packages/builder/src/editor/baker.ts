// The bake after a Save (ADR 35 Occlusion bake): the browser that saved bakes the kept scene on
// its GPU and uploads it under the scene's key. Nothing waits for it and nothing shows: a browser
// that draws in software, a key the core holds already or a scene edited since bakes nothing, and
// a failure is dropped, leaving the fallback until a later Save.
import { encoded, type Stored } from "../scene/bake-file.ts";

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
  readonly bake: () => Promise<Stored>;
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

  /** Bakes the scene kept under `key`, after any bake under way; resolves once done or dropped. */
  async bake(key: string): Promise<void> {
    // A failure is dropped: the version keeps the fallback until a later Save.
    await onGpu(() => this.#run(key));
  }

  async #run(key: string): Promise<void> {
    if (this.#baking.software() || (await this.#bakes.has(key))) return;

    // Edited while the core was asked: what stands is a later Save's.
    if (this.#baking.key() !== key) return;

    const release = this.#baking.hold();
    let baked: Stored;

    try {
      baked = await this.#baking.bake();
    } finally {
      release();
    }

    await this.#bakes.put(key, await encoded(baked.map, baked.fingerprint));
  }
}
