// The page's results Workers (ADR 37, #999): each runs its share of a year's months on its own
// engine, the same months from run to run, and answers each month as a part the page merges.
// A newer run stops the one before between months; a stopped run answers nothing. Each traces its
// share of the scene's shading table too, which the page joins (#1009).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a Worker is sent the compiled WASM, which is no readonly type. */
import type { Kept, Neighbour, ProfileLimits, Refused, TablePart, YearPart } from "@sunreye/scene";
import { shares, type Lit } from "./months.ts";
import { NO_YEARS, type FromWorker, type ToWorker } from "./protocol.ts";

/** One Worker as the page reaches it. */
export interface Channel {
  readonly send: (message: ToWorker) => void;
  readonly heard: (listener: (message: FromWorker) => void) => void;
  readonly end: () => void;
}

/** A year's run of the parts' months, or why the engine refused it, or none where a newer run
 * stopped it. */
export type PoolOutcome =
  | { readonly parts: readonly YearPart[] }
  | Refused
  | { readonly failed: string }
  | undefined;

/** The scene's shading table of the Workers' shares, joined, or why an engine refused it, or
 * none where a newer trace came first. */
export type Shared = TablePart | Refused | { readonly failed: string } | undefined;

interface Tracing {
  readonly generation: number;
  readonly parts: TablePart[];
  readonly done: (shared?: Shared) => void;
}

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
  readonly done: (ran?: PoolOutcome) => void;
}

export class Pool {
  readonly #channels: readonly Channel[];
  readonly #memory: number[];
  #scene: Scene | undefined;
  /** Each Worker's months' run texts, as last sent. */
  readonly #sent: Map<number, string>[] = [];
  #running: Running | undefined;
  #tracing: Tracing | undefined;
  /** Each Worker's export asked and not yet answered. */
  readonly #exports: ((kept: Kept) => void)[] = [];
  #latest = 0;

  /** `workers` Workers, each from `spawn`, on the engine's compiled WASM. */
  constructor(module: WebAssembly.Module, workers: number, spawn: () => Channel) {
    this.#channels = Array.from({ length: Math.max(1, Math.min(workers, 12)) }, spawn);
    this.#memory = this.#channels.map(() => 0);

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

  /** A year's run over every month, `runs` its text cut by month (`cut`) and `lit` its weather:
   * each Worker's share, each month a part, and each Worker sent its own months' texts alone,
   * where they changed. A run before it stops between months and answers none. */
  year(runs: readonly string[], lit: Lit): Promise<PoolOutcome> {
    this.#latest += 1;

    const generation = this.#latest;
    const shared = shares(lit, this.#channels.length);

    this.#running?.done();

    const { promise, resolve } = Promise.withResolvers<PoolOutcome>();

    this.#running = { generation, parts: [], waiting: this.#channels.length, done: resolve };

    for (const [k, channel] of this.#channels.entries()) {
      const months = shared[k] ?? [];

      channel.send({ kind: "run", generation, months, runs: this.#unsent(k, months, runs) });
    }

    return promise;
  }

  /** The texts of `months` that Worker `k` does not hold as they stand in `runs`, by month; they
   * count as sent. */
  #unsent(k: number, months: readonly number[], runs: readonly string[]) {
    const sent = this.#sent[k] ?? new Map<number, string>();
    const changed = months.filter((month) => sent.get(month) !== runs[month]);

    for (const month of changed) sent.set(month, runs[month] ?? "");

    this.#sent[k] = sent;

    return Object.fromEntries(changed.map((month) => [month, runs[month] ?? ""]));
  }

  /** The scene's shading table, each Worker tracing its share of the sky's nodes (#1009). A
   * trace before it answers none; a year's run neither stops it nor is stopped by it. */
  // fallow-ignore-next-line unused-class-member -- `Table` calls it through its private field.
  trace(): Promise<Shared> {
    this.#latest += 1;

    const generation = this.#latest;
    const { promise, resolve } = Promise.withResolvers<Shared>();

    this.#tracing?.done();
    this.#tracing = { generation, parts: [], done: resolve };

    for (const [share, channel] of this.#channels.entries())
      channel.send({ kind: "trace", generation, share, shares: this.#channels.length });

    return promise;
  }

  /** Hands every Worker the scene's table, sent after the scene. */
  // fallow-ignore-next-line unused-class-member -- `Table` calls it through its private field.
  hand(table: Uint8Array): void {
    for (const channel of this.#channels)
      channel.send({ kind: "keep", kept: { table, years: NO_YEARS } });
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
    this.#tracing?.done();

    for (const channel of this.#channels) channel.end();
  }

  #traced(tracing: Tracing, message: FromWorker): void {
    const shared = ended(tracing, message, this.#channels.length);

    if (shared === undefined) return;

    this.#tracing = undefined;
    tracing.done(shared);
  }

  /** What Worker `k` tells of itself: its memory, and what it keeps where that was asked. */
  #noted(k: number, message: FromWorker): void {
    if (message.kind === "done" || message.kind === "traced") this.#memory[k] = message.memory;

    if (message.kind === "kept") this.#exports[k]?.(message.kept);
  }

  #heard(k: number, message: FromWorker): void {
    this.#noted(k, message);

    if (!("generation" in message)) return;

    if (this.#tracing?.generation === message.generation) this.#traced(this.#tracing, message);

    if (this.#running?.generation === message.generation) this.#ran(this.#running, message);
  }

  /** `message` of the run under way: its year once every Worker is done. */
  #ran(running: Running, message: FromWorker): void {
    tally(running, message);

    if (running.waiting > 0) return;

    this.#running = undefined;
    running.done(ranOf(running));
  }
}

/** The shares joined: the table, whether any engine's own table was of another scene, and the
 * cells they traced together. */
function joined(parts: readonly TablePart[]): TablePart {
  const table = new Uint8Array(parts.reduce((sum, part) => sum + part.table.length, 0));
  let at = 0;

  for (const part of parts) {
    table.set(part.table, at);
    at += part.table.length;
  }

  return {
    table,
    traced: parts.some(({ traced }) => traced),
    cells: parts.reduce((sum, { cells }) => sum + cells, 0),
  };
}

/** What `message` ends a trace with, if it does: the Workers' shares joined once all are in, a
 * refusal or a failure at once; a share past a limit never comes, since none was set. */
function ended(tracing: Tracing, message: FromWorker, count: number): Shared {
  if (message.kind === "failed") return { failed: message.message };

  if (message.kind !== "traced" || message.part === undefined) return undefined;

  if ("refused" in message.part) return message.part;

  tracing.parts.push(message.part);

  return tracing.parts.length === count ? joined(tracing.parts) : undefined;
}

/** What `message` adds to the run it belongs to. */
function tally(running: Running, message: FromWorker): void {
  if (message.kind === "part") running.parts.push(message.part);
  else if (message.kind === "refused") running.refused = message.refused;
  else if (message.kind === "failed") running.failed = message.message;
  else if (message.kind === "done") running.waiting -= 1;
}

/** What a run whose Workers are all done answers: a failure first, then a refusal. */
function ranOf({ failed, refused, parts }: Running): PoolOutcome {
  if (failed !== undefined) return { failed };

  return refused ?? { parts };
}
