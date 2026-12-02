// The results Worker apart from a year's months (ADR 37, #999): it answers an instant's results
// after each step and the maps once edits pause, on its own engine, so the page never freezes
// while the shading table traces. It traces the table itself where an edit leaves little to
// trace, and then waits behind no month; an edit with more to trace waits for the year's Workers'
// shares (#1009). Each answer is for the latest ask alone; an older one answers none.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the compiled WASM and the maps' typed arrays. */
import type {
  Instant,
  Kept,
  MapRun,
  Maps,
  Neighbour,
  Powered,
  ProfileLimits,
  Refused,
  TablePart,
} from "@sunreye/scene";
import type { Channel } from "./pool.ts";
import type { FromWorker, ToWorker } from "./protocol.ts";

/** What the Worker threw. */
export interface Failed {
  readonly failed: string;
}

interface Asked {
  readonly generation: number;
  readonly done: (answer?: FromWorker) => void;
}

/** The scene's whole table, or that it has more to trace than the Worker was let. */
export type Alone = TablePart | { readonly over: true };

type Slot = "instant" | "maps" | "trace";

export class Solo {
  readonly #channel: Channel;
  readonly #asked = new Map<Slot, Asked>();
  #generation = 0;

  constructor(module: WebAssembly.Module, channel: Channel) {
    this.#channel = channel;
    channel.heard((message) => {
      this.#heard(message);
    });
    channel.send({ kind: "open", module });
  }

  scene(
    document: string,
    neighbours: readonly Neighbour[],
    limits: Readonly<Record<number, ProfileLimits>>,
  ): void {
    this.#channel.send({ kind: "scene", document, neighbours, limits });
  }

  /** What a session before kept on this scene: the table, so the instant traces nothing. */
  // fallow-ignore-next-line unused-class-member -- `Keeping` calls it through its private field.
  keep(kept: Kept): void {
    this.#channel.send({ kind: "keep", kept });
  }

  /** The plant's results at `instant`; none where a later ask came first. */
  async instant(instant: Instant): Promise<Powered | Refused | Failed | undefined> {
    const answer = await this.#ask("instant", (generation) => ({
      kind: "instant",
      generation,
      instant,
    }));

    if (answer?.kind === "powered") return answer.powered;

    return answer?.kind === "failed" ? { failed: answer.message } : undefined;
  }

  /** The scene's shading table traced here alone, `atMost` cells of it, which the Worker's
   * engine then keeps (#1009); none where a later ask came first. */
  // fallow-ignore-next-line unused-class-member -- `Table` calls it through its private field.
  async trace(atMost: number): Promise<Alone | Refused | Failed | undefined> {
    const answer = await this.#ask("trace", (generation) => ({
      kind: "trace",
      generation,
      share: 0,
      shares: 1,
      atMost,
    }));

    if (answer?.kind === "traced") return answer.part ?? { over: true };

    return answer?.kind === "failed" ? { failed: answer.message } : undefined;
  }

  /** Every roof face's map under `run`; none where a later ask came first. */
  async maps(run: MapRun): Promise<Maps | Refused | Failed | undefined> {
    const answer = await this.#ask("maps", (generation) => ({ kind: "maps", generation, run }));

    if (answer?.kind === "mapped") return answer.maps;

    return answer?.kind === "failed" ? { failed: answer.message } : undefined;
  }

  end(): void {
    for (const asked of this.#asked.values()) asked.done();

    this.#asked.clear();
    this.#channel.end();
  }

  #ask(slot: Slot, message: (generation: number) => ToWorker): Promise<FromWorker | undefined> {
    this.#generation += 1;

    const generation = this.#generation;
    const { promise, resolve } = Promise.withResolvers<FromWorker | undefined>();

    this.#asked.get(slot)?.done();
    this.#asked.set(slot, { generation, done: resolve });
    this.#channel.send(message(generation));

    return promise;
  }

  #heard(message: FromWorker): void {
    if (!("generation" in message)) return;

    for (const [slot, asked] of this.#asked) {
      if (asked.generation !== message.generation) continue;

      this.#asked.delete(slot);
      asked.done(message);
    }
  }
}
