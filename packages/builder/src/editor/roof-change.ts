// A roof chosen or its ridge turned (ADR 30 *Reshape*, ADR 35 *The roof chooser*, #1035): one
// `reshape` as one undo step, but one that would remove modules first waits, naming how many, for
// the person's yes. The engine tells what it would remove: the operation is shown as a drag's
// preview and taken back, so the warning is the engine's and the editor works none out.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Engine, Id, Operation, ReadyRoof } from "@sunreye/scene";
import type { Settable } from "./entries.ts";

/** A building's roof changed: another ready roof, and the ridge turned a quarter. */
export interface RoofChange {
  readonly building: Id;
  readonly roof?: ReadyRoof;
  readonly turnRidge?: true;
}

/** What a building's page and chip say of its roof: the ready roof its generator makes, none
 * where no ready roof made it, and whether its ridge is turned. */
export interface Roofing {
  readonly roof?: ReadyRoof;
  readonly turned: boolean;
}

/** A reshape that waits for a yes, and how many modules it would remove. */
export interface Asked {
  readonly change: RoofChange;
  readonly modules: number;
}

/** An entry that changes a building's roof: `RoofChanging` takes it before any operation is made. */
export type Changes = { readonly roofChange: unknown } | { readonly roofAnswer: unknown };

/** What a reshape is not: a number or property set, or a type, string or wiring step. */
export type Elsewhere = Exclude<Settable, Changes>;

const isChange = (entry: Settable): entry is Extract<Settable, Changes> =>
  "roofChange" in entry || "roofAnswer" in entry;

const operationOf = ({ building, roof, turnRidge }: RoofChange): Operation => ({
  op: "reshape",
  building,
  ...(roof !== undefined && { roof }),
  ...(turnRidge !== undefined && { turnRidge }),
});

export class RoofChanging {
  readonly #engine: Pick<Engine, "begin" | "cancel">;
  #asked: Asked | undefined;

  constructor(engine: Pick<Engine, "begin" | "cancel">) {
    this.#engine = engine;
  }

  /** The reshape waiting for a yes. */
  get asked(): Asked | undefined {
    return this.#asked;
  }

  /** The operation `entry` is: a reshape runs at once or waits where it would remove modules, a
   * yes runs the one that waits, a no drops it; any other entry drops it and is `other`'s. */
  of(entry: Settable, other: (rest: Elsewhere) => Operation | undefined): Operation | undefined {
    const asked = this.#asked;

    this.#asked = undefined;

    if (!isChange(entry)) return other(entry);

    if ("roofAnswer" in entry)
      return entry.roofAnswer === "go" && asked ? operationOf(asked.change) : undefined;

    const operation = operationOf(entry.roofChange);
    const modules = this.#removals(operation);

    if (modules === 0) return operation;

    this.#asked = { change: entry.roofChange, modules };

    return undefined;
  }

  /** How many modules `operation` would remove: its warning, read from its preview. A refused
   * one removes none, and is refused when it runs. */
  #removals(operation: Operation): number {
    const shown = this.#engine.begin(operation);

    if ("refused" in shown) return 0;

    this.#engine.cancel();

    return shown.warnings.find(({ code }) => code === "modules_removed")?.ids.length ?? 0;
  }
}
