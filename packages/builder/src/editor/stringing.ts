// The Strings level as the controller holds it (ADR 35 *The Strings group*, #959, #960): read
// again only once the scene's elements or the string picked changed, never while a drag runs,
// and the string or AC circuit a row clicked picks, which Wire offers first.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's picks change in place. */
import type { Engine, Id } from "@sunreye/scene";
import type { Level } from "./levels.ts";
import { cellOf, corrected, learnedOf, type Learned, type StoredCorrection } from "./corrected.ts";
import type { Picks } from "./picks.ts";
import { stringPageOf } from "./string-page.ts";
import { limitsOf, wiringOf, type Inverter, type Wiring } from "./strings.ts";

export type { Learned };

/** What the Strings level reads its strings from, the host's inverters, and each MPPT input's
 * correction with the plant's clock that picks its month and hour. */
export interface Strings {
  readonly engine: Pick<Engine, "read" | "inputs" | "hand" | "check" | "fit">;
  readonly devices: readonly Inverter[];
  readonly corrections?: readonly StoredCorrection[] | undefined;
  /** The plant's IANA zone; UTC where none. */
  readonly zone?: string | undefined;
  readonly now: () => number;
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

  /** Lets the string or AC circuit picked go: Back from its page. */
  release(): void {
    this.#picked = undefined;
  }

  /** The Strings and Ertrag levels: on them, and wherever the filter offers Wire, which draws it. */
  shown(level: Level | undefined): Wiring | undefined {
    if (level !== "strings" && level !== "ertrag" && !this.#picks.filter.modes.includes("wire"))
      return undefined;

    if (this.#running() && this.#wiring !== undefined) return this.#wiring;

    const { month, hour } = cellOf(this.#strings.zone ?? "UTC", this.#strings.now());
    const of = [this.#picks.known.elements, this.picked, month, hour] as const;

    if (this.#wiring === undefined || of.some((each, at) => each !== this.#of[at])) {
      this.#of = of;
      this.#wiring = this.#read(of[0], of[1], { month, hour });
    }

    return this.#wiring;
  }

  /** The Ertrag level: each input's correction now; none on any other level. */
  learned(level: Level | undefined): readonly Learned[] | undefined {
    const { corrections = [], zone, now } = this.#strings;

    return level === "ertrag" ? learnedOf(corrections, cellOf(zone ?? "UTC", now())) : undefined;
  }

  #read(
    elements: Picks["known"]["elements"],
    picked: Id | undefined,
    cell: Parameters<typeof corrected>[2],
  ): Wiring {
    const { engine, devices, corrections = [] } = this.#strings;
    const wiring = wiringOf(engine, elements, devices);

    const string = wiring.strings.find(({ id }) => id === picked);

    return {
      ...wiring,
      inverters: corrected(wiring.inverters, corrections, cell),
      ...(picked !== undefined && { picked }),
      ...(string !== undefined && {
        page: stringPageOf(engine, elements, string.id, string.values.modules),
      }),
    };
  }
}
