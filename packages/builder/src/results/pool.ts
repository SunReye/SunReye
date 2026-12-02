// The page's results Workers (ADR 37, #999): each runs its share of a year's months on its own
// engine, the same months from run to run, and answers each month as a part the page merges.
// A newer run stops the one before between months; a stopped run answers nothing.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a Worker is sent the compiled WASM, which is no readonly type. */
import type { Kept, Neighbour, ProfileLimits, Refused, YearPart } from "@sunreye/scene";
import { shares, type Lit } from "./months.ts";
import type { FromWorker, ToWorker } from "./protocol.ts";

/** One Worker as the page reaches it. */
export interface Channel {
  readonly send: (message: ToWorker) => void;
  readonly heard: (listener: (message: FromWorker) => void) => void;
  readonly end: () => void;
}

/** A year's run of the parts' months, or why the engine refused it, or none where a newer run
 * stopped it. */
export type Ran =
  | { readonly parts: readonly YearPart[] }
  | Refused
  | { readonly failed: string }
  | undefined;

interface Scene {
  readonly document: string;
  readonly neighbours: readonly Neighbour[];
  readonly limits: Readonly<Record<number, ProfileLimits>>;
}

interface Running {
  readonly generation: number;
  readonly parts: YearPart[];
  waiting: number;
  refused?: Refused;
  failed?: string;
  readonly done: (ran?: Ran) => void;
}

export class Pool {
  readonly #channels: readonly Channel[];
  readonly #memory: number[];
  #scene: Scene | undefined;
  #runs: (string | undefined)[];
  #running: Running | undefined;
  /** Each Worker's export asked and not yet answered. */
  readonly #exports: ((kept: Kept) => void)[] = [];
  #latest = 0;

  /** `workers` Workers, each from `spawn`, on the engine's compiled WASM. */
  constructor(module: WebAssembly.Module, workers: number, spawn: () => Channel) {
    this.#channels = Array.from({ length: Math.max(1, Math.min(workers, 12)) }, spawn);
    this.#memory = this.#channels.map(() => 0);
    this.#runs = this.#channels.map((): string | undefined => undefined);

    for (const [k, channel] of this.#channels.entries()) {
      channel.heard((message) => {
        this.#heard(k, message);
      });
      channel.send({ kind: "open", module });
    }
  }

  /** The bytes the Workers' WASM memories held when each last finished a run. */
  get memory(): number {
    return this.#memory.reduce((sum, bytes) => sum + bytes, 0);
  }

  /** The scene as it stands, the buildings around it and the profile limits handed, sent where
   * any of them changed. */
  scene(
    document: string,
    neighbours: readonly Neighbour[],
    limits: Readonly<Record<number, ProfileLimits>>,
  ): void {
    const kept = this.#scene;

    if (kept?.document === document && kept.neighbours === neighbours && kept.limits === limits)
      return;

    this.#scene = { document, neighbours, limits };

    for (const channel of this.#channels)
      channel.send({ kind: "scene", document, neighbours, limits });
  }

  /** A year's run, `run` its text and `lit` its weather, over every month: each Worker's share,
   * each month a part. A run before it stops between months and answers none. */
  year(run: string, lit: Lit): Promise<Ran> {
    this.#latest += 1;

    const generation = this.#latest;
    const shared = shares(lit, this.#channels.length);

    this.#running?.done();

    const { promise, resolve } = Promise.withResolvers<Ran>();

    this.#running = { generation, parts: [], waiting: this.#channels.length, done: resolve };

    for (const [k, channel] of this.#channels.entries()) {
      const changed = this.#runs[k] !== run;

      this.#runs[k] = run;
      channel.send({
        kind: "run",
        generation,
        months: shared[k] ?? [],
        ...(changed && { run }),
      });
    }

    return promise;
  }

  /** What a session before kept, for Worker `k`'s months: sent after the scene. */
  // fallow-ignore-next-line unused-class-member -- `Keeping` calls it through its private field.
  keep(k: number, kept: Kept): void {
    this.#channels[k]?.send({ kind: "keep", kept });
  }

  /** What each Worker keeps, in their order. */
  // fallow-ignore-next-line unused-class-member -- `Keeping` calls it through its private field.
  kept(): Promise<readonly Kept[]> {
    return Promise.all(
      this.#channels.map((channel, k) => {
        const { promise, resolve } = Promise.withResolvers<Kept>();

        this.#exports[k] = resolve;
        channel.send({ kind: "export" });

        return promise;
      }),
    );
  }

  /** Stops the run under way between months: it answers none. */
  cancel(): void {
    this.#latest += 1;

    for (const channel of this.#channels)
      channel.send({ kind: "cancel", generation: this.#latest });

    this.#running?.done();
    this.#running = undefined;
  }

  end(): void {
    this.cancel();

    for (const channel of this.#channels) channel.end();
  }

  #heard(k: number, message: FromWorker): void {
    const running = this.#running;

    if (message.kind === "done") this.#memory[k] = message.memory;

    if (message.kind === "kept") this.#exports[k]?.(message.kept);

    if (!("generation" in message)) return;

    if (running?.generation !== message.generation) return;

    tally(running, message);

    if (running.waiting > 0) return;

    this.#running = undefined;
    running.done(ranOf(running));
  }
}

/** What `message` adds to the run it belongs to. */
function tally(running: Running, message: FromWorker): void {
  if (message.kind === "part") running.parts.push(message.part);
  else if (message.kind === "refused") running.refused = message.refused;
  else if (message.kind === "failed") running.failed = message.message;
  else if (message.kind === "done") running.waiting -= 1;
}

/** What a run whose Workers are all done answers: a failure first, then a refusal. */
function ranOf({ failed, refused, parts }: Running): Ran {
  if (failed !== undefined) return { failed };

  return refused ?? { parts };
}
