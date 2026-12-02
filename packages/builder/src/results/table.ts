// One shading table for every results Worker (ADR 37, #1009): after each step it is traced once
// and handed to all of them, so no Worker traces it for itself or holds more of it than its
// packed bytes. The instant's Worker traces it alone where the step left little to trace, so an
// instant waits for no month under way; past that, each of the year's Workers traces its share
// of the sky's nodes and the page joins them.
import type { Pool } from "./pool.ts";
import type { Solo } from "./solo.ts";

/** The most cells, a module at a sky node, the instant's Worker traces alone: four modules at
 * every node, some tens of milliseconds on the profile's plant and a quarter of a second at
 * #991's cap. */
export const ALONE = 4 * 8280;

export class Table {
  readonly #pool: Readonly<Pool>;
  readonly #solo: Readonly<Solo>;
  readonly #alone: number;
  #traced = false;

  constructor(pool: Readonly<Pool>, solo: Readonly<Solo>, alone: number) {
    this.#pool = pool;
    this.#solo = solo;
    this.#alone = alone;
  }

  /** The scene every Worker was just sent has its table traced and handed to each of them. It
   * resolves once all hold it; at once where a newer scene came first, or where an engine
   * refused the scene or failed, which each ask then answers itself. */
  async trace(): Promise<void> {
    const alone = await this.#solo.trace(this.#alone);

    if (alone === undefined || "refused" in alone || "failed" in alone) return;

    if ("table" in alone) {
      this.#traced ||= alone.traced;
      this.#pool.hand(alone.table);

      return;
    }

    const shared = await this.#pool.trace();

    if (shared === undefined || !("table" in shared)) return;

    this.#traced ||= shared.traced;
    this.#pool.hand(shared.table);
    this.#solo.keep({ table: shared.table, years: new Uint8Array() });
  }

  /** Whether a trace since the last ask found the table of another scene than its engine
   * held: what a year's answer tells as `traced`. */
  taken(): boolean {
    const traced = this.#traced;

    this.#traced = false;

    return traced;
  }
}
