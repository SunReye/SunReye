// A results Worker's side (ADR 37, #999), apart from where it runs: a browser's Worker, or the
// page's own thread in a test. It opens one engine, loads each scene it is sent, and runs each of
// a run's months alone, yielding between months so a cancel or a newer run is read.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the compiled WASM and the engine are driven, not read. */
import { openEngine, type Engine, type Refused } from "@sunreye/scene";
import type { FromWorker, ToWorker } from "./protocol.ts";

/** Where a Worker hears and answers. */
export interface Port {
  readonly post: (message: FromWorker) => void;
  readonly listen: (heard: (message: ToWorker) => void) => void;
  /** Lets what was sent meanwhile be heard. */
  readonly yield: () => Promise<void>;
}

interface Opened {
  readonly engine: Engine;
  readonly memory: WebAssembly.Memory;
}

type Of<Kind extends ToWorker["kind"]> = Extract<ToWorker, { kind: Kind }>;

const NONE = new Uint8Array();

class Served {
  readonly #port: Port;
  #opened: Promise<Opened> | undefined;
  /** The newest run or cancel heard: an older run stops between months. */
  latest = 0;
  /** The newest trace heard: an older one is not begun. */
  tracing = 0;
  /** Each of its months' runs, as last sent: the run's text with that month's weather alone. */
  readonly #runs = new Map<number, string>();
  /** A scene the engine refused: every ask answers that until a scene it takes. */
  #unloaded: Refused | undefined;
  /** What a scene's load threw: every ask fails with it until a scene loads. */
  #broken: string | undefined;

  constructor(port: Port) {
    this.#port = port;
  }

  /** What `message` asks; what throws is told for its generation. */
  async handle(message: ToWorker): Promise<void> {
    try {
      await this.#handled(message);
    } catch (error) {
      this.#port.post({
        kind: "failed",
        generation: "generation" in message ? message.generation : this.latest,
        message: String(error),
      });
    }
  }

  async #handled(message: ToWorker): Promise<void> {
    if (message.kind === "open") this.#open(message);
    else if (message.kind === "scene") await this.#scene(message);
    else if (message.kind === "run") await this.#year(message);
    else if (message.kind === "instant") await this.#instant(message);
    else if (message.kind === "maps") await this.#maps(message);
    else if (message.kind === "trace") await this.#trace(message);
    else if (message.kind === "keep") (await this.#engine()).engine.keep(message.kept);
    else if (message.kind === "export")
      this.#port.post({ kind: "kept", kept: (await this.#engine()).engine.kept() });
  }

  #open({ module }: Of<"open">): void {
    this.#opened = WebAssembly.instantiate(module).then((instance) => {
      const memory = instance.exports["memory"];

      if (!(memory instanceof WebAssembly.Memory)) throw new TypeError("pv WASM lacks memory");

      return { engine: openEngine(instance.exports), memory };
    });
  }

  #engine(): Promise<Opened> {
    if (this.#broken !== undefined) return Promise.reject(new Error(this.#broken));

    return this.#opened ?? Promise.reject(new Error("a results Worker was asked before its WASM"));
  }

  async #scene({ document, neighbours, limits }: Of<"scene">): Promise<void> {
    this.#broken = undefined;

    try {
      const { engine } = await this.#engine();
      const loaded = engine.load(document);

      this.#unloaded = "refused" in loaded ? loaded : undefined;
      engine.surround(neighbours);
      engine.hand(limits);
    } catch (error) {
      this.#broken = String(error);
      throw error;
    }
  }

  async #instant({ generation, instant }: Of<"instant">): Promise<void> {
    const { engine, memory } = await this.#engine();
    const powered = this.#unloaded ?? engine.results(instant);

    this.#port.post({ kind: "powered", generation, powered, memory: memory.buffer.byteLength });
  }

  /** A share of the scene's table. The one share of one is the whole table: the engine keeps
   * it, so its next ask traces nothing. */
  async #trace({ generation, share, shares, atMost }: Of<"trace">): Promise<void> {
    if (generation < this.tracing) return;

    const { engine, memory } = await this.#engine();
    const part = this.#unloaded ?? engine.tracePart(share, shares, atMost);

    if (shares === 1 && part !== undefined && "table" in part)
      engine.keep({ table: part.table, years: NONE });

    this.#port.post({ kind: "traced", generation, part, memory: memory.buffer.byteLength });
  }

  async #maps({ generation, run }: Of<"maps">): Promise<void> {
    const { engine } = await this.#engine();

    this.#port.post({ kind: "mapped", generation, maps: this.#unloaded ?? engine.maps(run) });
  }

  async #year({ generation, runs, months }: Of<"run">): Promise<void> {
    // Kept whether or not this run is still the newest: the page sends a text once.
    for (const [month, text] of Object.entries(runs ?? {})) this.#runs.set(Number(month), text);

    try {
      await this.#months(generation, months, await this.#engine());
    } catch (error) {
      // The page counts a run's Workers by their `done`.
      this.#port.post({ kind: "failed", generation, message: String(error) });
      this.#port.post({ kind: "done", generation, memory: 0 });
    }
  }

  async #months(
    generation: number,
    months: readonly number[],
    { engine, memory }: Opened,
  ): Promise<void> {
    if (this.#unloaded === undefined) {
      for (const month of months) {
        if (generation < this.latest || !this.#part(generation, engine, month)) break;

        // oxlint-disable-next-line no-await-in-loop -- a cancel is heard between months.
        await this.#port.yield();
      }
    } else this.#port.post({ kind: "refused", generation, refused: this.#unloaded });

    this.#port.post({ kind: "done", generation, memory: memory.buffer.byteLength });
  }

  /** Runs `month` and tells its part, or the refusal; false where refused. */
  #part(generation: number, engine: Engine, month: number): boolean {
    const run = this.#runs.get(month);

    if (run === undefined)
      throw new Error(`a results Worker was never sent month ${String(month)}`);

    const part = engine.yearPart(run, [month]);

    if ("refused" in part) {
      this.#port.post({ kind: "refused", generation, refused: part });

      return false;
    }

    this.#port.post({ kind: "part", generation, part });

    return true;
  }
}

/** Serves the page on `port` until the Worker ends. */
export function serve(port: Port): void {
  const served = new Served(port);
  // Each message waits for the one before, so a scene lands before the run sent after it.
  let queue = Promise.resolve();

  port.listen((message) => {
    // A newer run or a cancel is read at once; the work itself waits its turn.
    if (message.kind === "run" || message.kind === "cancel")
      served.latest = Math.max(served.latest, message.generation);

    if (message.kind === "trace") served.tracing = Math.max(served.tracing, message.generation);

    queue = queue.then(() => served.handle(message));
  });
}
