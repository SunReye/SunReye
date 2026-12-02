// The page's results (ADR 37, #999): an instant's results follow every step, a year's results and
// the maps run again once edits pause, a new edit cancels the run, and the last answer stays,
// marked stale, until the new one lands. All of it runs in Web Workers on the scene as it stands;
// nothing is saved with the document or sent to the core.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the compiled WASM and the maps' typed arrays. */
import type {
  Instant,
  Maps,
  Neighbour,
  Powered,
  ProfileLimits,
  Refused,
  YearPart,
  YearResults,
  YearRun,
} from "@sunreye/scene";
import { Keeping } from "./keeping.ts";
import { Pool, type Channel } from "./pool.ts";
import { Solo } from "./solo.ts";
import type { Layers } from "./store.ts";

/** Time as the service reads it. */
export interface Clock {
  /** Runs `then` once `ms` have passed; what it answers stops it first. */
  readonly after: (ms: number, then: () => void) => () => void;
}

/** An answer as last given, and whether an edit has come since. */
export interface Shown<Value> {
  readonly answer: Value | Refused;
  readonly stale: boolean;
}

export interface State {
  readonly instant?: Shown<Powered>;
  readonly year?: Shown<YearResults>;
  readonly maps?: Shown<Maps>;
  /** A year's run or the maps under way. */
  readonly running: boolean;
  /** What a Worker threw, until the next run. */
  readonly failed?: string | undefined;
}

export interface Options {
  /** The engine's compiled WASM. */
  readonly module: WebAssembly.Module;
  /** How many Workers share a year's months. */
  readonly workers: number;
  readonly spawn: () => Channel;
  /** A year's parts merged on the page's engine, the scene as the parts ran it. */
  readonly merge: (
    parts: readonly YearPart[],
    warranty?: YearRun["warranty"],
  ) => YearResults | Refused;
  readonly clock: Clock;
  /** How long edits pause before a year's run, in ms. */
  readonly pause: number;
  /** Where the Workers' layers are kept between sessions; none keeps nothing (IndexedDB absent). */
  readonly layers?: Layers;
}

export type Listener = (state: State) => void;

/** A layer IndexedDB would not read or write: a cache, so the page runs as with nothing kept. */
function lost(): void {
  // Nothing to tell: the next year runs whole.
}

export class Results {
  readonly #options: Options;
  readonly #pool: Pool;
  readonly #solo: Solo;
  readonly #listeners = new Set<Listener>();
  #state: State = { running: false };
  #run: YearRun | undefined;
  #instant: Instant | undefined;
  #text = "";
  #generation = 0;
  #paused: (() => void) | undefined;
  readonly #keeping: Keeping | undefined;
  /** What a session before kept, handed to the Workers once they have a scene. */
  #restored: Promise<void> | undefined;
  /** Resolves once the layers of the last year that landed are stored. */
  kept: Promise<void> = Promise.resolve();

  constructor(options: Options) {
    this.#options = options;
    this.#pool = new Pool(options.module, options.workers, options.spawn);
    this.#solo = new Solo(options.module, options.spawn());
    this.#keeping =
      options.layers && new Keeping(options.layers, this.#pool, Math.min(options.workers, 12));
  }

  get state(): State {
    return this.#state;
  }

  /** Tells `listener` each new state; what it answers stops it. */
  listen(listener: Listener): () => void {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** A step landed: the scene as it now stands, the buildings around it and the profile limits
   * the host hands. */
  // fallow-ignore-next-line unused-class-member -- the views of #1000 and #1001 call it; its tests do now.
  scene(
    document: string,
    neighbours: readonly Neighbour[],
    limits: Readonly<Record<number, ProfileLimits>>,
  ): void {
    this.#pool.scene(document, neighbours, limits);
    this.#solo.scene(document, neighbours, limits);
    this.#restored ??= this.#keeping?.restore(this.#solo).catch(lost);
    this.#edited();
    void this.#powered();
  }

  /** A drag began or moved: no step yet, so no Worker can read it (ADR 37). Every answer stays,
   * stale, and nothing runs until the step lands. */
  // fallow-ignore-next-line unused-class-member -- the views of #1000 and #1001 call it; its tests do now.
  editing(): void {
    this.#generation += 1;
    this.#pool.cancel();
    this.#paused?.();
    this.#paused = undefined;
    this.#stale("instant");
  }

  /** The instant whose results the page shows, asked at once. */
  // fallow-ignore-next-line unused-class-member -- the views of #1000 and #1001 call it; its tests do now.
  at(instant: Instant): void {
    this.#instant = instant;
    void this.#powered();
  }

  /** The year's run the plant takes: the typical year, the losses and cables, the warranty. */
  // fallow-ignore-next-line unused-class-member -- the views of #1000 and #1001 call it; its tests do now.
  run(run: YearRun): void {
    this.#run = run;
    this.#text = JSON.stringify(run);
    this.#edited();
  }

  /** Stops every run; the service answers nothing more. */
  // fallow-ignore-next-line unused-class-member -- the views of #1000 and #1001 call it; its tests do now.
  end(): void {
    this.#paused?.();
    this.#pool.end();
    this.#solo.end();
    this.#listeners.clear();
  }

  #edited(): void {
    this.#generation += 1;
    this.#pool.cancel();
    this.#paused?.();
    this.#paused = this.#options.clock.after(this.#options.pause, () => {
      this.#ran();
    });

    this.#stale();
  }

  /** Marks the answers shown stale, the instant's too where named: nothing runs meanwhile. */
  #stale(instant?: "instant"): void {
    const { year, maps } = this.#state;
    const powered = instant && this.#state.instant;

    this.#tell({
      running: false,
      ...(year && { year: { ...year, stale: true } }),
      ...(maps && { maps: { ...maps, stale: true } }),
      ...(powered && { instant: { ...powered, stale: true } }),
    });
  }

  /** Edits paused: the year and the maps run on the scene as it stands. */
  #ran(): void {
    const run = this.#run;

    if (run === undefined) return;

    const generation = this.#generation;
    const current = () => generation === this.#generation;

    this.#tell({ running: true, failed: undefined });
    void this.#both(run, current);
  }

  async #both(run: YearRun, current: () => boolean): Promise<void> {
    await this.#restored;
    await Promise.all([this.#year(run, current), this.#maps(run, current)]);

    if (current()) this.#tell({ running: false });
  }

  async #year(run: YearRun, current: () => boolean): Promise<void> {
    const ran = await this.#pool.year(this.#text, run.weather);

    // An edit since may have changed the page's scene, which the merge reads.
    if (!current() || ran === undefined) return;

    if ("failed" in ran) {
      this.#tell({ failed: ran.failed });

      return;
    }

    const answer = "parts" in ran ? this.#options.merge(ran.parts, run.warranty) : ran;

    if ("parts" in ran && this.#keeping) this.kept = this.#keeping.store().catch(lost);

    this.#tell({ year: { answer, stale: false } });
  }

  async #maps(
    { latitude, longitude, weather, horizon }: YearRun,
    current: () => boolean,
  ): Promise<void> {
    const maps = await this.#solo.maps({
      latitude,
      longitude,
      weather,
      ...(horizon && { horizon }),
    });

    if (!current() || maps === undefined) return;

    if ("failed" in maps) this.#tell({ failed: maps.failed });
    else this.#tell({ maps: { answer: maps, stale: false } });
  }

  async #powered(): Promise<void> {
    const instant = this.#instant;

    if (instant === undefined) return;

    await this.#restored;

    const generation = this.#generation;
    const powered = await this.#solo.instant(instant);

    if (powered === undefined || generation !== this.#generation) return;

    if ("failed" in powered) this.#tell({ failed: powered.failed });
    else this.#tell({ instant: { answer: powered, stale: false } });
  }

  #tell(change: Partial<State>): void {
    this.#state = { ...this.#state, ...change };

    for (const listener of this.#listeners) listener(this.#state);
  }
}
