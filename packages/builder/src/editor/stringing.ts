// The Strings level as the controller holds it (ADR 35 *The Strings group*, #959, #960): read
// again only once the scene's elements or the string picked changed, never while a drag runs,
// and the string or AC circuit a row clicked picks, which Wire offers first.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's picks change in place. */
import type { Engine, Id } from "@sunreye/scene";
import type { Level } from "./levels.ts";
import type { Picks } from "./picks.ts";
import { limitsOf, wiringOf, type Inverter, type Wiring } from "./strings.ts";

/** What the Strings level reads its strings from, and the host's inverters. */
export interface Strings {
  readonly engine: Pick<Engine, "read" | "inputs" | "hand" | "check">;
  readonly devices: readonly Inverter[];
}

export class Stringing {
  readonly #picks: Picks;
  readonly #running: () => boolean;
  readonly #strings: Strings;
  #picked: Id | undefined;
  #wiring: Wiring | undefined;
  #of: readonly unknown[] = [];

  /** `running` holds while a drag runs: the engine reads nothing then. The engine is handed the
   * profile limits of the host's inverters, which the level lists and auto-stringing cuts by. */
  constructor(picks: Picks, running: () => boolean, strings: Strings) {
    this.#picks = picks;
    this.#running = running;
    this.#strings = strings;
    strings.engine.hand(limitsOf(strings.devices));
  }

  /** The string or AC circuit picked, while the scene holds it. */
  get picked(): Id | undefined {
    const picked = this.#picked;

    return picked !== undefined && this.#wires(picked) ? picked : undefined;
  }

  /** Whether `id` is a string's or an AC circuit's. */
  #wires(id: Id): boolean {
    const kind = this.#picks.known.elementOf(id)?.kind;

    return kind === "string" || kind === "acCircuit";
  }

  /** A row of string or AC circuit `id` clicked: it is picked, or let go where it was. False for
   * an id that is neither's. */
  pick(id: Id): boolean {
    if (!this.#wires(id)) return false;

    this.#picked = this.picked === id ? undefined : id;

    return true;
  }

  /** The Strings level: on it, and wherever the filter offers Wire, which draws it. */
  shown(level: Level | undefined): Wiring | undefined {
    if (level !== "strings" && !this.#picks.filter.modes.includes("wire")) return undefined;

    if (this.#running() && this.#wiring !== undefined) return this.#wiring;

    const of = [this.#picks.known.elements, this.picked] as const;

    if (this.#wiring === undefined || of.some((each, at) => each !== this.#of[at])) {
      const [elements, picked] = of;

      this.#of = of;
      this.#wiring = {
        ...wiringOf(this.#strings.engine, elements, this.#strings.devices),
        ...(picked !== undefined && { picked }),
      };
    }

    return this.#wiring;
  }
}
